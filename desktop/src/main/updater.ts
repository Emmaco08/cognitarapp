/**
 * CogniTara Studio: Zero-Shell Native Differential In-App Auto-Updater
 *
 * Architecture guarantees:
 * 1. Zero double-downloads:
 *    - Single-flight mutex prevents concurrent downloads from overlapping.
 *    - When a compatible Tier 1 delta patch (~4 to 7 MB) exists, `electron-updater`
 *      is completely bypassed so it can never wipe staged patch state or silently
 *      re-download the full ~113 MB installer.
 *    - Reuses an already-downloaded, SHA-256-verified delta ZIP on disk if present.
 *    - Distinguishes transient network errors from true native ABI mismatches so a
 *      network hiccup never triggers an unwanted full-app download.
 *
 * 2. Zero external shell scripts:
 *    - Extracts delta ZIP archives in-process via Node.js `zlib` with strict Zip-Slip
 *      protection and per-file SHA-256 verification.
 *    - Applies updates via the compiled native Rust Win32 helper (`cognitara-updater.exe`)
 *      with transactional rollback and a self-healing `installViaSetup()` fallback.
 */

import { app, shell } from "electron";
import { autoUpdater, ProgressInfo, UpdateInfo } from "electron-updater";
import { execFile, spawn } from "child_process";
import * as crypto from "crypto";
import * as fs from "fs";
import * as http from "http";
import * as https from "https";
import * as path from "path";
import * as zlib from "zlib";
import {
  DesktopReleaseNoteItem,
  RecentUpdateCompletionInfo,
  UpdatePolicyInfo,
  UpdateStatusState,
} from "./types";

const GITHUB_OWNER = "Emmaco08";
const GITHUB_REPO = "cognitarapp";

interface RuntimeFingerprintMeta {
  runtime_fingerprint: string;
  electron_version?: string;
  engine_runtime_abi?: string;
  app_version?: string;
}

export interface DeltaPatchManifest {
  schema_version: number;
  version: string;
  runtime_fingerprint: string;
  electron_version?: string;
  engine_runtime_abi?: string;
  patch_filename: string;
  patch_size_bytes: number;
  patch_sha256: string;
  raw_total_bytes?: number;
  file_count?: number;
  managed_dirs: string[];
  files: Array<{
    path: string;
    sha256: string;
    size: number;
  }>;
}

type DeltaProbeResult =
  | { kind: "compatible"; manifest: DeltaPatchManifest }
  | { kind: "abi_mismatch"; manifest?: DeltaPatchManifest; reason: string }
  | { kind: "unavailable"; reason: string }
  | { kind: "network_error"; reason: string };

export function sanitizeUpdateError(raw: unknown): string {
  const input =
    raw instanceof Error
      ? raw.message || String(raw)
      : typeof raw === "string"
      ? raw
      : String(raw ?? "");
  let text = input
    .replace(/^\uFEFF/, "")
    .replace(/_x000[dDaA]_/g, "\n")
    .replace(/_x0009_/g, " ");

  // Extract structured XML error lines if any external OS component ever emitted CLIXML
  const sMatches: string[] = [];
  const sRe = /<S\s+S="(?:Error|Warning|Message)"[^>]*>([\s\S]*?)<\/S>/gi;
  let m: RegExpExecArray | null;
  while ((m = sRe.exec(text)) !== null) {
    const seg = m[1]
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();
    if (seg) sMatches.push(seg);
  }
  if (sMatches.length > 0) {
    text = sMatches.join(" ");
  }

  text = text
    .replace(/#<\s*CLIXML\b/gi, "")
    .replace(/<Objs[\s\S]*?<\/Objs>/gi, "")
    .replace(/<\/?[A-Za-z][A-Za-z0-9:_-]*(?:\s[^>]*)?>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) {
    return "Windows blocked the background update helper. Click Install via Setup to complete the update cleanly.";
  }
  return text.slice(0, 480);
}

function resolveSafeZipEntryPath(baseDir: string, rawEntryName: string): string {
  const trimmed = String(rawEntryName || "").trim();
  if (
    !trimmed ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("\\") ||
    trimmed.includes(":") ||
    trimmed.includes("\0")
  ) {
    throw new Error(`Unsafe archive path in update package: ${rawEntryName}`);
  }
  const normalized = trimmed.replace(/\\/g, "/");
  const segments = normalized.split("/");
  const cleanParts: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      throw new Error(`Unsafe path traversal entry in update package: ${rawEntryName}`);
    }
    cleanParts.push(seg);
  }
  if (cleanParts.length === 0) {
    throw new Error(`Unsafe degenerate path in update package: ${rawEntryName}`);
  }
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...cleanParts);
  const rel = path.relative(resolvedBase, resolvedTarget);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Unsafe archive target outside stage folder: ${rawEntryName}`);
  }
  return resolvedTarget;
}

/**
 * Pure in-process PKZIP Central Directory extractor (Method 0 Stored + Method 8 Deflate).
 * Spawns zero external processes and enforces strict Zip-Slip path containment.
 */
export function extractZipNative(zipPath: string, stageDir: string): number {
  const data = fs.readFileSync(zipPath);
  if (data.length < 22) {
    throw new Error("Update archive is too small to be a valid ZIP file.");
  }

  const maxSearch = Math.min(data.length, 65_557);
  let eocdOffset = -1;
  for (let pos = data.length - 22; pos >= data.length - maxSearch; pos--) {
    if (data.readUInt32LE(pos) === 0x06054b50) {
      eocdOffset = pos;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error("Corrupt update package: ZIP End-of-Central-Directory missing.");
  }

  const totalEntries = data.readUInt16LE(eocdOffset + 10);
  const cdSize = data.readUInt32LE(eocdOffset + 12);
  const cdOffset = data.readUInt32LE(eocdOffset + 16);
  if (cdOffset + cdSize > data.length) {
    throw new Error("Corrupt update package: ZIP Central Directory truncated.");
  }

  fs.mkdirSync(stageDir, { recursive: true });
  let cursor = cdOffset;
  let extractedFiles = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > data.length || data.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error("Corrupt update package: invalid ZIP Central Directory header.");
    }
    const method = data.readUInt16LE(cursor + 10);
    const compSize = data.readUInt32LE(cursor + 20);
    const uncompSize = data.readUInt32LE(cursor + 24);
    const nameLen = data.readUInt16LE(cursor + 28);
    const extraLen = data.readUInt16LE(cursor + 30);
    const commentLen = data.readUInt16LE(cursor + 32);
    const localOffset = data.readUInt32LE(cursor + 42);

    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > data.length) {
      throw new Error("Corrupt update package: truncated entry filename.");
    }
    const rawName = data.subarray(nameStart, nameEnd).toString("utf8");
    cursor = nameEnd + extraLen + commentLen;

    if (rawName.endsWith("/") || rawName.endsWith("\\")) {
      const dirTarget = resolveSafeZipEntryPath(stageDir, rawName);
      fs.mkdirSync(dirTarget, { recursive: true });
      continue;
    }

    const outPath = resolveSafeZipEntryPath(stageDir, rawName);
    if (localOffset + 30 > data.length || data.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error(`Corrupt update package: invalid Local Header for ${rawName}.`);
    }
    const localNameLen = data.readUInt16LE(localOffset + 26);
    const localExtraLen = data.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > data.length) {
      throw new Error(`Corrupt update package: truncated data stream for ${rawName}.`);
    }

    const compSlice = data.subarray(dataStart, dataEnd);
    let outBuf: Buffer;
    if (method === 0) {
      outBuf = compSlice;
    } else if (method === 8) {
      outBuf = zlib.inflateRawSync(compSlice);
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} for ${rawName}.`);
    }

    if (outBuf.length !== uncompSize) {
      throw new Error(
        `Decompressed size mismatch for ${rawName} (expected ${uncompSize}, got ${outBuf.length}).`
      );
    }

    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    if (fs.existsSync(outPath)) {
      try {
        fs.chmodSync(outPath, 0o666);
      } catch {
        // ignore
      }
    }
    fs.writeFileSync(outPath, outBuf);
    extractedFiles++;
  }

  return extractedFiles;
}

export function getInstalledAppVersion(): string {
  try {
    const pkgPath = path.join(app.getAppPath(), "package.json");
    if (fs.existsSync(pkgPath)) {
      const parsed = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      if (parsed && typeof parsed.version === "string" && parsed.version.trim()) {
        return parsed.version.trim().replace(/^v/i, "");
      }
    }
  } catch {
    // Fall back to Electron's app.getVersion()
  }
  return String(app.getVersion() || "0.0.0").replace(/^v/i, "");
}

function parseSemver(v: string | null | undefined): [number, number, number] {
  const clean = String(v || "")
    .trim()
    .replace(/^v/i, "")
    .split("-")[0];
  const parts = clean.split(".").map((n) => parseInt(n, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

export function semverLt(a: string | null | undefined, b: string | null | undefined): boolean {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i];
  }
  return false;
}

function parseNotesToHighlights(rawText: string | null): DesktopReleaseNoteItem[] {
  if (!rawText) return [];
  const out: DesktopReleaseNoteItem[] = [];
  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.replace(/^[-*•\s]+/, "").trim();
    if (!line || line.length < 4 || /^#/.test(line)) continue;
    const lower = line.toLowerCase();
    let tag: "new" | "improved" | "fixed" = "improved";
    if (/\bfix(ed|es)?\b|\bbug\b|\brepair|\bresolv/.test(lower)) tag = "fixed";
    else if (/\bnew\b|\badd(ed|s)?\b|\bintroduc/.test(lower)) tag = "new";
    out.push({ tag, text: line.slice(0, 200) });
    if (out.length >= 8) break;
  }
  return out;
}

function fmtSizeShort(bytes: number | null | undefined): string {
  const v = Math.max(0, Number(bytes || 0));
  if (!v) return "";
  if (v < 1024 * 1024) return `${Math.round(v / 1024)} KB`;
  return `${(v / (1024 * 1024)).toFixed(1)} MB`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex").toLowerCase()));
    stream.on("error", reject);
  });
}

export interface UpdaterCallbacks {
  onStatusChanged: (state: UpdateStatusState) => void;
  onConfirmBeforeInstall: () => Promise<boolean>;
  onShutdownServicesForInstall: () => Promise<void>;
  onFinalizeExitForInstall?: () => void;
  getAutoUpdateEnabled: () => boolean;
  getCloudUrl: () => string;
  getDataDir?: () => string;
}

export class StudioUpdater {
  private state: UpdateStatusState;
  private policy: UpdatePolicyInfo | null = null;
  private readonly callbacks: UpdaterCallbacks;
  private initialized = false;
  private startupTimer: NodeJS.Timeout | null = null;
  private periodicTimer: NodeJS.Timeout | null = null;
  private stagedDeltaZipPath: string | null = null;
  private stagedDeltaManifestPath: string | null = null;
  private stagedDeltaVersion: string | null = null;
  private cachedManifestByVersion = new Map<string, DeltaPatchManifest>();
  private activeDownloadReq: http.ClientRequest | null = null;
  private downloadInFlight: Promise<{ ok: boolean; state: UpdateStatusState }> | null = null;
  private downloadCancelRequested = false;
  private installInProgress = false;
  private autoDownloadTriggeredForVersion: string | null = null;
  private autoDownloadDismissedForVersion: string | null = null;
  private autoUpdaterUpdateAvailable = false;
  private autoUpdaterDownloadedVersion: string | null = null;

  constructor(callbacks: UpdaterCallbacks) {
    this.callbacks = callbacks;
    this.state = {
      status: "idle",
      currentVersion: getInstalledAppVersion(),
      availableVersion: null,
      releaseNotes: null,
      releaseTitle: null,
      releaseHighlights: [],
      forced: false,
      forceReason: null,
      minRequiredVersion: null,
      autoUpdateEnabled: callbacks.getAutoUpdateEnabled(),
      autoUpdating: false,
      updateMode: null,
      patchSizeBytes: null,
      downloadUrl: null,
      percent: 0,
      bytesPerSecond: 0,
      transferred: 0,
      total: 0,
      installPercent: 0,
      installStage: null,
      installDetail: null,
      installError: null,
      installDir: null,
      dataDir: null,
      requiresElevation: false,
      error: null,
      checkedAt: null,
    };
  }

  public getState(): UpdateStatusState {
    return {
      ...this.state,
      autoUpdateEnabled: this.callbacks.getAutoUpdateEnabled(),
    };
  }

  public getPolicy(): UpdatePolicyInfo | null {
    return this.policy ? { ...this.policy } : null;
  }

  public isInstalling(): boolean {
    return this.installInProgress || this.state.status === "installing";
  }

  public isForceUpdateBlocking(): boolean {
    if (!this.state.forced) return false;
    const target = this.state.availableVersion || this.state.minRequiredVersion;
    if (!target) return false;
    return semverLt(this.state.currentVersion, target);
  }

  public syncAutoUpdateSetting(): void {
    const enabled = this.callbacks.getAutoUpdateEnabled();
    this.setState({ autoUpdateEnabled: enabled });
    if (enabled && this.state.availableVersion) {
      this.autoDownloadDismissedForVersion = null;
      this.maybeTriggerAutoDownload(this.state.availableVersion);
    }
  }

  private setState(partial: Partial<UpdateStatusState>): void {
    this.state = {
      ...this.state,
      ...partial,
      autoUpdateEnabled: this.callbacks.getAutoUpdateEnabled(),
    };
    this.callbacks.onStatusChanged(this.getState());
  }

  private isBusyOrReadyFor(targetVer: string | null | undefined): boolean {
    if (this.installInProgress || this.state.status === "installing") return true;
    if (this.state.status === "downloading") return true;
    if (
      this.state.status === "downloaded" &&
      targetVer &&
      this.state.availableVersion === targetVer
    ) {
      return true;
    }
    return false;
  }

  private maybeTriggerAutoDownload(targetVer: string): void {
    if (!app.isPackaged) return;
    if (!this.callbacks.getAutoUpdateEnabled()) return;
    if (this.state.forced) return;
    if (this.state.status !== "available") return;
    if (this.downloadInFlight || this.installInProgress) return;
    if (this.autoDownloadDismissedForVersion === targetVer) return;
    if (this.autoDownloadTriggeredForVersion === targetVer) return;

    this.autoDownloadTriggeredForVersion = targetVer;
    this.setState({ autoUpdating: true });
    this.downloadUpdate().catch(() => {});
  }

  private normalizeReleaseNotes(info: UpdateInfo): string | null {
    if (!info.releaseNotes) return null;
    if (typeof info.releaseNotes === "string") {
      return info.releaseNotes.replace(/<[^>]+>/g, "").trim().slice(0, 900);
    }
    if (Array.isArray(info.releaseNotes)) {
      return info.releaseNotes
        .map((n) => (typeof n === "string" ? n : n.note || ""))
        .join("\n")
        .replace(/<[^>]+>/g, "")
        .trim()
        .slice(0, 900);
    }
    return null;
  }

  private getUpdatesDir(): string {
    const dir = path.join(app.getPath("userData"), "updates");
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  private getPendingCompletionMarkerPath(): string {
    return path.join(this.getUpdatesDir(), "pending-update-complete.json");
  }

  private readAndClearDeltaResult(): {
    ok: boolean;
    toVersion?: string;
    error?: string;
    finishedAt?: number;
  } | null {
    const candidates: string[] = [];
    const dataDir =
      this.callbacks.getDataDir?.() ||
      (process.platform === "win32"
        ? path.join(process.env.PROGRAMDATA || "C:\\ProgramData", "CogniTara")
        : app.getPath("userData"));
    if (dataDir) {
      candidates.push(path.join(dataDir, "updates", "delta-result.json"));
    }
    candidates.push(path.join(this.getUpdatesDir(), "delta-result.json"));

    let latest: {
      ok: boolean;
      toVersion?: string;
      error?: string;
      finishedAt?: number;
    } | null = null;

    for (const candidate of candidates) {
      try {
        if (!fs.existsSync(candidate)) continue;
        const raw = fs.readFileSync(candidate, "utf8").replace(/^\uFEFF/, "");
        const parsed = JSON.parse(raw);
        try {
          fs.unlinkSync(candidate);
        } catch {
          // ignore
        }
        if (parsed && typeof parsed.ok === "boolean") {
          const ts = Number(parsed.finishedAt || 0);
          const ageMs = Date.now() - ts;
          if (ageMs >= -60_000 && ageMs < 20 * 60 * 1000) {
            if (!latest || ts > Number(latest.finishedAt || 0)) {
              latest = parsed;
            }
          }
        }
      } catch {
        try {
          fs.unlinkSync(candidate);
        } catch {
          // ignore
        }
      }
    }
    return latest;
  }

  public consumeRecentUpdateCompletion(): RecentUpdateCompletionInfo | null {
    const deltaResult = this.readAndClearDeltaResult();
    const markerPath = this.getPendingCompletionMarkerPath();
    if (!fs.existsSync(markerPath)) {
      if (deltaResult && !deltaResult.ok && deltaResult.error) {
        this.state.error = `Previous update could not finish: ${sanitizeUpdateError(deltaResult.error)}`;
      }
      return null;
    }
    try {
      const raw = fs.readFileSync(markerPath, "utf8");
      const parsed = JSON.parse(raw) as RecentUpdateCompletionInfo;
      fs.unlinkSync(markerPath);
      const now = Date.now();
      const installed = getInstalledAppVersion();
      const ageMs = now - Number(parsed?.completedAt || 0);
      const isFresh = ageMs >= 0 && ageMs < 20 * 60 * 1000;
      const versionMatches =
        parsed &&
        typeof parsed.toVersion === "string" &&
        parsed.toVersion.replace(/^v/i, "") === installed;
      if (isFresh && versionMatches) {
        return {
          ...parsed,
          toVersion: installed,
        };
      }
      if (deltaResult && !deltaResult.ok && deltaResult.error) {
        this.state.error = `Previous update to v${parsed?.toVersion || deltaResult.toVersion || "latest"} rolled back: ${sanitizeUpdateError(deltaResult.error)}`;
      }
      return null;
    } catch {
      try {
        fs.unlinkSync(markerPath);
      } catch {
        // ignore
      }
      return null;
    }
  }

  private writePendingCompletionMarker(info: RecentUpdateCompletionInfo): void {
    try {
      fs.writeFileSync(
        this.getPendingCompletionMarkerPath(),
        JSON.stringify(info, null, 2),
        "utf8"
      );
    } catch {
      // Non-fatal
    }
  }

  private readLocalRuntimeFingerprint(): RuntimeFingerprintMeta | null {
    try {
      const fpPath = path.join(process.resourcesPath, "runtime-fingerprint.json");
      if (!fs.existsSync(fpPath)) return null;
      const parsed = JSON.parse(fs.readFileSync(fpPath, "utf8"));
      if (
        parsed &&
        typeof parsed.runtime_fingerprint === "string" &&
        parsed.runtime_fingerprint.trim()
      ) {
        return parsed as RuntimeFingerprintMeta;
      }
      return null;
    } catch {
      return null;
    }
  }

  private cleanupStaleUpdates(keepPaths: string[] = []): void {
    try {
      const dir = this.getUpdatesDir();
      const keepSet = new Set(
        [...keepPaths, this.getPendingCompletionMarkerPath()]
          .filter(Boolean)
          .map((p) => path.resolve(p).toLowerCase())
      );
      for (const entry of fs.readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (keepSet.has(path.resolve(full).toLowerCase())) continue;
        try {
          const stat = fs.lstatSync(full);
          if (stat.isDirectory()) {
            fs.rmSync(full, { recursive: true, force: true });
          } else {
            fs.unlinkSync(full);
          }
        } catch {
          // Ignore locked files
        }
      }
    } catch {
      // Non-critical cleanup
    }
  }

  private fetchTextDetailed(
    urlStr: string,
    maxHops = 6,
    maxBytes = 1_500_000
  ): Promise<{ ok: boolean; status: number; body: string | null; networkError?: boolean }> {
    return new Promise((resolve) => {
      const visit = (currentUrl: string, hops: number) => {
        if (hops <= 0) return resolve({ ok: false, status: 0, body: null, networkError: true });
        let parsed: URL;
        try {
          parsed = new URL(currentUrl);
        } catch {
          return resolve({ ok: false, status: 0, body: null });
        }
        const transport = parsed.protocol === "http:" ? http : https;
        const req = transport.get(
          parsed,
          {
            headers: {
              "User-Agent": `CogniTara-Studio-Updater/${this.state.currentVersion}`,
              Accept: "application/json, text/plain, */*",
            },
            timeout: 15_000,
          },
          (res) => {
            const status = res.statusCode || 0;
            if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
              res.resume();
              const nextUrl = new URL(res.headers.location, currentUrl).toString();
              return visit(nextUrl, hops - 1);
            }
            if (status !== 200) {
              res.resume();
              return resolve({ ok: false, status, body: null });
            }
            let body = "";
            res.setEncoding("utf8");
            res.on("data", (chunk) => {
              body += chunk;
              if (body.length > maxBytes) {
                req.destroy();
                resolve({ ok: false, status: 0, body: null, networkError: true });
              }
            });
            res.on("end", () => resolve({ ok: true, status: 200, body }));
            res.on("error", () => resolve({ ok: false, status: 0, body: null, networkError: true }));
          }
        );
        req.on("timeout", () => {
          req.destroy();
          resolve({ ok: false, status: 0, body: null, networkError: true });
        });
        req.on("error", () => resolve({ ok: false, status: 0, body: null, networkError: true }));
      };
      visit(urlStr, maxHops);
    });
  }

  private async fetchTextWithRedirects(
    urlStr: string,
    maxHops = 6,
    maxBytes = 1_500_000
  ): Promise<string | null> {
    const res = await this.fetchTextDetailed(urlStr, maxHops, maxBytes);
    return res.ok ? res.body : null;
  }

  private async fetchDeltaManifestDetailed(version: string): Promise<{
    manifest: DeltaPatchManifest | null;
    status: number;
    networkError?: boolean;
  }> {
    const cleanVer = version.replace(/^v/i, "").trim();
    if (!cleanVer) return { manifest: null, status: 0 };
    const cached = this.cachedManifestByVersion.get(cleanVer);
    if (cached) {
      return { manifest: cached, status: 200 };
    }
    const url = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/v${cleanVer}/patch-manifest.json`;
    let res = await this.fetchTextDetailed(url, 6, 2_000_000);
    if (!res.ok && res.networkError) {
      await sleep(450);
      res = await this.fetchTextDetailed(url, 6, 2_000_000);
    }
    if (!res.ok || !res.body) {
      return { manifest: null, status: res.status, networkError: res.networkError };
    }
    try {
      const parsed = JSON.parse(res.body) as DeltaPatchManifest;
      if (
        !parsed ||
        typeof parsed.runtime_fingerprint !== "string" ||
        typeof parsed.patch_filename !== "string" ||
        typeof parsed.patch_sha256 !== "string" ||
        !Array.isArray(parsed.files) ||
        parsed.files.length === 0
      ) {
        return { manifest: null, status: 200 };
      }
      this.cachedManifestByVersion.set(cleanVer, parsed);
      return { manifest: parsed, status: 200 };
    } catch {
      return { manifest: null, status: 200 };
    }
  }

  private async probeDeltaCompatibilityDetailed(version: string): Promise<DeltaProbeResult> {
    if (process.platform !== "win32" || !app.isPackaged) {
      return { kind: "unavailable", reason: "Delta patches run on packaged Windows installs." };
    }
    const localFp = this.readLocalRuntimeFingerprint();
    if (!localFp) {
      return {
        kind: "abi_mismatch",
        reason: "This older installation requires a one-time full runtime upgrade.",
      };
    }
    const fetched = await this.fetchDeltaManifestDetailed(version);
    if (!fetched.manifest) {
      if (fetched.networkError) {
        return {
          kind: "network_error",
          reason: "Could not reach GitHub Releases to check update package metadata.",
        };
      }
      return {
        kind: "unavailable",
        reason: "No delta patch manifest is attached to this release.",
      };
    }
    if (fetched.manifest.runtime_fingerprint !== localFp.runtime_fingerprint) {
      return {
        kind: "abi_mismatch",
        manifest: fetched.manifest,
        reason: "This release upgrades the native exam engine runtime.",
      };
    }
    return { kind: "compatible", manifest: fetched.manifest };
  }

  private async tryAdoptCachedDelta(
    cleanVer: string,
    manifest: DeltaPatchManifest
  ): Promise<boolean> {
    try {
      const updatesDir = this.getUpdatesDir();
      const assetName = path.basename(manifest.patch_filename);
      const destZip = path.join(updatesDir, assetName);
      const destManifest = path.join(updatesDir, `patch-manifest-${cleanVer}.json`);
      if (!fs.existsSync(destZip)) return false;
      const stat = fs.statSync(destZip);
      if (stat.size < 64 * 1024) return false;
      const actualSha = await computeFileSha256(destZip);
      if (actualSha !== manifest.patch_sha256.toLowerCase()) {
        return false;
      }
      fs.writeFileSync(destManifest, JSON.stringify(manifest, null, 2), "utf8");
      this.stagedDeltaZipPath = destZip;
      this.stagedDeltaManifestPath = destManifest;
      this.stagedDeltaVersion = cleanVer;
      this.setState({
        status: "downloaded",
        availableVersion: cleanVer,
        updateMode: "delta",
        patchSizeBytes: stat.size,
        transferred: stat.size,
        total: stat.size,
        percent: 100,
        bytesPerSecond: 0,
        error: null,
      });
      return true;
    } catch {
      return false;
    }
  }

  private async fetchLatestGithubRelease(): Promise<{
    version: string;
    title: string;
    notes: string | null;
    htmlUrl: string;
  } | null> {
    const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
    const raw = await this.fetchTextWithRedirects(apiUrl, 4, 1_500_000);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      const tag = String(parsed?.tag_name || "").replace(/^v/i, "").trim();
      if (!tag || !/^\d+\.\d+\.\d+/.test(tag)) return null;
      return {
        version: tag,
        title: String(parsed?.name || `CogniTara Studio v${tag}`),
        notes: typeof parsed?.body === "string" ? parsed.body.slice(0, 900) : null,
        htmlUrl: String(
          parsed?.html_url ||
            `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/tag/v${tag}`
        ),
      };
    } catch {
      return null;
    }
  }

  public async fetchUpdatePolicy(): Promise<UpdatePolicyInfo | null> {
    const cloudBase = this.callbacks.getCloudUrl().replace(/\/+$/, "");
    const raw = await this.fetchTextWithRedirects(`${cloudBase}/api/v1/updates/policy`);
    if (!raw) return this.policy;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.ok) return this.policy;
      const highlights: DesktopReleaseNoteItem[] = Array.isArray(parsed.release_notes)
        ? parsed.release_notes
            .filter((x: any) => x && typeof x.text === "string" && x.text.trim())
            .map((x: any) => {
              const rawTag = String(x.tag || x.type || "improved").toLowerCase();
              const tag: "new" | "improved" | "fixed" =
                rawTag === "new" || rawTag === "fixed" || rawTag === "improved"
                  ? rawTag
                  : "improved";
              return {
                tag,
                text: String(x.text).trim(),
              };
            })
        : [];
      const info: UpdatePolicyInfo = {
        latest_version: String(parsed.latest_version || this.state.currentVersion).replace(
          /^v/i,
          ""
        ),
        min_desktop_version: String(parsed.min_desktop_version || "2.0.0").replace(/^v/i, ""),
        force_update: Boolean(parsed.force_update),
        update_message: String(parsed.update_message || parsed.force_message || ""),
        release_title: String(
          parsed.release_title || `CogniTara Studio ${parsed.latest_version || ""}`
        ),
        release_date: String(parsed.release_date || ""),
        release_notes: highlights,
        download_url: String(parsed.download_url || ""),
        release_page_url: String(parsed.release_page_url || parsed.release_url || ""),
        allow_trial_activation: parsed.allow_trial_activation !== false,
        free_trial_days: Math.max(0, Number(parsed.free_trial_days ?? 14)),
      };
      this.policy = info;
      this.reconcilePolicyIntoState(info);
      return info;
    } catch {
      return this.policy;
    }
  }

  private reconcilePolicyIntoState(policy: UpdatePolicyInfo): void {
    const cur = this.state.currentVersion;
    const targetVer =
      this.state.availableVersion && semverLt(policy.latest_version, this.state.availableVersion)
        ? this.state.availableVersion
        : policy.latest_version;

    const belowLatest = semverLt(cur, targetVer);
    const belowMin = Boolean(
      policy.min_desktop_version && semverLt(cur, policy.min_desktop_version)
    );
    const forced = Boolean((policy.force_update && belowLatest) || belowMin);
    const forceReason = forced
      ? policy.update_message ||
        (belowMin
          ? `CogniTara Studio v${policy.min_desktop_version} or newer is required by CogniTara HQ.`
          : `CogniTara HQ requires updating to CogniTara Studio v${targetVer} before continuing.`)
      : policy.update_message || null;

    const highlights =
      policy.release_notes.length > 0
        ? policy.release_notes
        : this.state.releaseHighlights && this.state.releaseHighlights.length > 0
        ? this.state.releaseHighlights
        : parseNotesToHighlights(this.state.releaseNotes);

    const downloadUrl =
      policy.download_url ||
      `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/v${targetVer}/CogniTara-Studio-Setup-${targetVer}-x64.exe`;

    if (belowLatest) {
      const keepActiveStatus = this.isBusyOrReadyFor(targetVer);
      this.setState({
        status: keepActiveStatus ? this.state.status : "available",
        availableVersion: targetVer,
        releaseTitle:
          policy.release_title || this.state.releaseTitle || `CogniTara Studio v${targetVer}`,
        releaseHighlights: highlights,
        releaseNotes:
          this.state.releaseNotes ||
          highlights.map((h) => `[${h.tag.toUpperCase()}] ${h.text}`).join("\n") ||
          null,
        forced,
        forceReason,
        minRequiredVersion: policy.min_desktop_version,
        downloadUrl,
        checkedAt: Date.now(),
      });
    } else if (!this.installInProgress) {
      this.setState({
        forced: false,
        forceReason: null,
        minRequiredVersion: policy.min_desktop_version,
        releaseTitle: policy.release_title || this.state.releaseTitle,
        releaseHighlights: highlights,
        downloadUrl,
      });
    }
  }

  private parseExpectedSha256(sumsText: string | null, assetName: string): string | null {
    if (!sumsText) return null;
    const targetLower = assetName.toLowerCase();
    for (const rawLine of sumsText.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const match = line.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
      if (match && path.basename(match[2].trim()).toLowerCase() === targetLower) {
        return match[1].toLowerCase();
      }
    }
    return null;
  }

  private downloadFileAsset(
    downloadUrl: string,
    destPath: string,
    minBytes = 64 * 1024
  ): Promise<{ path: string; sha256: string; size: number }> {
    const partPath = `${destPath}.part`;

    return new Promise((resolve, reject) => {
      const visit = (currentUrl: string, hops: number) => {
        if (this.downloadCancelRequested) {
          return reject(new Error("DOWNLOAD_CANCELED"));
        }
        if (hops <= 0) {
          return reject(new Error("Too many redirects while downloading update package."));
        }
        let parsed: URL;
        try {
          parsed = new URL(currentUrl);
        } catch (err) {
          return reject(err);
        }

        const transport = parsed.protocol === "http:" ? http : https;
        const req = transport.get(
          parsed,
          {
            headers: {
              "User-Agent": `CogniTara-Studio-Updater/${this.state.currentVersion}`,
              Accept: "application/octet-stream, */*",
            },
          },
          (res) => {
            const status = res.statusCode || 0;
            if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
              res.resume();
              const nextUrl = new URL(res.headers.location, currentUrl).toString();
              return visit(nextUrl, hops - 1);
            }
            if (status === 404) {
              res.resume();
              return reject(new Error("ASSET_NOT_FOUND"));
            }
            if (status < 200 || status >= 300) {
              res.resume();
              return reject(new Error(`Update download failed with HTTP ${status}.`));
            }

            const total = parseInt(String(res.headers["content-length"] || "0"), 10) || 0;
            const hash = crypto.createHash("sha256");
            const out = fs.createWriteStream(partPath);
            let transferred = 0;
            let lastEmit = 0;
            let lastBytes = 0;
            let lastTick = Date.now();
            let settled = false;

            const failAndClean = (err: Error) => {
              if (settled) return;
              settled = true;
              this.activeDownloadReq = null;
              try {
                out.destroy();
              } catch {
                // ignore
              }
              try {
                if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
              } catch {
                // ignore
              }
              reject(err);
            };

            res.on("data", (chunk: Buffer) => {
              if (this.downloadCancelRequested) {
                req.destroy(new Error("DOWNLOAD_CANCELED"));
                return;
              }
              transferred += chunk.length;
              hash.update(chunk);
              const now = Date.now();
              if (now - lastEmit >= 120 || (total > 0 && transferred >= total)) {
                const elapsedSec = Math.max(0.05, (now - lastTick) / 1000);
                const bytesPerSecond = Math.round((transferred - lastBytes) / elapsedSec);
                const percent =
                  total > 0
                    ? Math.max(0, Math.min(99.5, Math.round((transferred / total) * 1000) / 10))
                    : 0;
                this.setState({
                  status: "downloading",
                  percent,
                  bytesPerSecond: Math.max(0, bytesPerSecond),
                  transferred,
                  total,
                  error: null,
                });
                lastEmit = now;
                lastBytes = transferred;
                lastTick = now;
              }
            });

            res.on("error", (err) => failAndClean(err));
            out.on("error", (err) => failAndClean(err));

            out.on("finish", () => {
              if (settled) return;
              if (this.downloadCancelRequested) {
                return failAndClean(new Error("DOWNLOAD_CANCELED"));
              }
              this.activeDownloadReq = null;
              out.close(() => {
                if (settled) return;
                try {
                  const stat = fs.statSync(partPath);
                  if (stat.size < minBytes) {
                    fs.unlinkSync(partPath);
                    return failAndClean(new Error("Downloaded update package is incomplete."));
                  }
                  const sha256 = hash.digest("hex").toLowerCase();
                  if (fs.existsSync(destPath)) {
                    fs.unlinkSync(destPath);
                  }
                  fs.renameSync(partPath, destPath);
                  settled = true;
                  resolve({ path: destPath, sha256, size: stat.size });
                } catch (err) {
                  failAndClean(err instanceof Error ? err : new Error(String(err)));
                }
              });
            });

            res.pipe(out);
          }
        );

        this.activeDownloadReq = req;
        req.setTimeout(45_000, () => {
          req.destroy(new Error("Download timed out while connecting to GitHub Releases."));
        });
        req.on("error", (err) => {
          this.activeDownloadReq = null;
          if (this.downloadCancelRequested) {
            return reject(new Error("DOWNLOAD_CANCELED"));
          }
          reject(err);
        });
      };

      visit(downloadUrl, 8);
    });
  }

  private canWriteToInstallDir(installDir: string): boolean {
    const probeDir = path.join(installDir, "resources");
    const probeFile = path.join(probeDir, `.ct-write-probe-${process.pid}-${Date.now()}`);
    try {
      fs.writeFileSync(probeFile, "ok", "utf8");
      fs.unlinkSync(probeFile);
      return true;
    } catch {
      return false;
    }
  }

  private async extractZipToStageDir(zipPath: string, stageDir: string): Promise<void> {
    extractZipNative(zipPath, stageDir);
  }

  private resolveDeltaWorkDir(dataDir: string): string {
    // Prefer shared C:\ProgramData\CogniTara\updates when writable so cross-user UAC accounts can access staged files
    if (process.platform === "win32" && dataDir) {
      const candidate = path.join(dataDir, "updates");
      try {
        fs.mkdirSync(candidate, { recursive: true });
        const probe = path.join(candidate, `.probe-${process.pid}-${Date.now()}`);
        fs.writeFileSync(probe, "ok", "utf8");
        fs.unlinkSync(probe);
        return candidate;
      } catch {
        // Fall back cleanly to Electron userData updates directory
      }
    }
    return this.getUpdatesDir();
  }

  public resolveBundledUpdaterExe(): string {
    const candidates = [
      path.join(process.resourcesPath, "updater", "cognitara-updater.exe"),
      path.join(process.resourcesPath, "updater", "cognitara-updater"),
      path.join(app.getAppPath(), "..", "resources", "updater", "cognitara-updater.exe"),
      path.join(app.getAppPath(), "..", "updater", "target", "release", "cognitara-updater.exe"),
      path.join(app.getAppPath(), "..", "updater", "target", "release", "cognitara-updater"),
      path.join(app.getAppPath(), "..", "updater", "target", "debug", "cognitara-updater"),
    ];
    for (const candidate of candidates) {
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return candidate;
        }
      } catch {
        // continue
      }
    }
    throw new Error(
      "Update helper binary (cognitara-updater.exe) is missing from installation. Click Install via Setup to complete the update."
    );
  }

  private stageUpdaterRunnerBinary(workDir: string): string {
    const srcExe = this.resolveBundledUpdaterExe();
    const ext = srcExe.toLowerCase().endsWith(".exe") ? ".exe" : "";
    const runnerPath = path.join(workDir, `cognitara-updater-run-${process.pid}${ext}`);
    fs.mkdirSync(workDir, { recursive: true });
    fs.copyFileSync(srcExe, runnerPath);
    try {
      fs.chmodSync(runnerPath, 0o755);
    } catch {
      // ignore on Windows
    }
    return runnerPath;
  }

  private launchElevatedNativeJob(
    runnerExe: string,
    jobFilePath: string,
    elevateResultPath: string
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      execFile(
        runnerExe,
        ["--elevate", "--job", jobFilePath],
        { windowsHide: true, timeout: 120_000 },
        (err, stdout, stderr) => {
          let parsedElev: {
            ok?: boolean;
            code?: number;
            error?: string;
            detail?: string;
          } | null = null;
          try {
            if (elevateResultPath && fs.existsSync(elevateResultPath)) {
              parsedElev = JSON.parse(fs.readFileSync(elevateResultPath, "utf8"));
            } else if (stdout && stdout.trim().startsWith("{")) {
              parsedElev = JSON.parse(stdout.trim());
            }
          } catch {
            // ignore parse noise
          }

          const exitCode = typeof (err as any)?.code === "number" ? (err as any).code : 0;
          if (
            exitCode === 2 ||
            parsedElev?.code === 1223 ||
            parsedElev?.error === "UAC_CANCELED"
          ) {
            return reject(
              new Error(
                "Administrator approval was canceled. Click Try again and choose Yes on the Windows prompt."
              )
            );
          }

          if (err || (parsedElev && parsedElev.ok === false)) {
            const rawDetail =
              parsedElev?.detail ||
              stderr?.trim() ||
              stdout?.trim() ||
              err?.message ||
              "Could not start the elevated Windows update helper.";
            return reject(new Error(sanitizeUpdateError(rawDetail)));
          }

          resolve();
        }
      );
    });
  }

  private spawnRelaunchWatcher(runnerExe: string, jobFilePath: string): void {
    try {
      const watcher = spawn(runnerExe, ["--relaunch-when-done", "--job", jobFilePath], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
      watcher.unref();
    } catch {
      // Non-fatal; helper has explorer.exe fallback if not delegated
    }
  }

  private async waitForReadySignal(
    readyFilePath: string,
    timeoutMs = 15_000
  ): Promise<{ ok: boolean; error?: string }> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        if (fs.existsSync(readyFilePath)) {
          const content = fs
            .readFileSync(readyFilePath, "utf8")
            .replace(/^\uFEFF/, "")
            .trim();
          if (content.startsWith("READY:")) {
            return { ok: true };
          }
          if (content.startsWith("FAILED:")) {
            return {
              ok: false,
              error: sanitizeUpdateError(
                content.slice("FAILED:".length).trim() || "Update helper failed to initialize."
              ),
            };
          }
        }
      } catch {
        // retry while file is being written
      }
      await sleep(90);
    }
    return { ok: false };
  }

  private readTailOfLog(logPath: string): string {
    try {
      if (!fs.existsSync(logPath)) return "";
      const lines = fs
        .readFileSync(logPath, "utf8")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      return sanitizeUpdateError(lines.slice(-3).join(" | ")).slice(0, 320);
    } catch {
      return "";
    }
  }

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;

    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.allowPrerelease = false;
    autoUpdater.allowDowngrade = false;

    autoUpdater.on("checking-for-update", () => {
      if (this.installInProgress || this.state.updateMode === "delta" || this.stagedDeltaZipPath) {
        return;
      }
      if (this.state.status !== "downloading" && this.state.status !== "downloaded") {
        this.setState({
          status: "checking",
          error: null,
          checkedAt: Date.now(),
        });
      }
    });

    autoUpdater.on("update-available", (info: UpdateInfo) => {
      // Never allow electron-updater to wipe an active or staged delta update!
      if (
        this.installInProgress ||
        this.state.status === "downloading" ||
        this.state.status === "downloaded" ||
        this.state.status === "installing" ||
        this.state.updateMode === "delta" ||
        this.stagedDeltaZipPath !== null
      ) {
        return;
      }

      const targetVer = String(info?.version || "").replace(/^v/i, "").trim();
      if (!targetVer || !semverLt(this.state.currentVersion, targetVer)) {
        this.autoUpdaterUpdateAvailable = false;
        if (this.policy && semverLt(this.state.currentVersion, this.policy.latest_version)) {
          this.reconcilePolicyIntoState(this.policy);
          return;
        }
        this.setState({
          status: "not-available",
          availableVersion: this.state.currentVersion,
          forced: false,
          autoUpdating: false,
          percent: 0,
          error: null,
          checkedAt: Date.now(),
        });
        return;
      }

      this.autoUpdaterUpdateAvailable = true;
      const notesStr = this.normalizeReleaseNotes(info);
      const parsedHighlights =
        this.policy && this.policy.release_notes.length > 0
          ? this.policy.release_notes
          : parseNotesToHighlights(notesStr);
      const forced = Boolean(
        this.policy &&
          ((this.policy.force_update && semverLt(this.state.currentVersion, targetVer)) ||
            (this.policy.min_desktop_version &&
              semverLt(this.state.currentVersion, this.policy.min_desktop_version)))
      );

      this.setState({
        status: "available",
        availableVersion: targetVer,
        releaseNotes: notesStr || this.state.releaseNotes,
        releaseTitle: this.policy?.release_title || `CogniTara Studio v${targetVer}`,
        releaseHighlights: parsedHighlights,
        updateMode: this.state.updateMode || "full",
        forced,
        forceReason: forced
          ? this.policy?.update_message || `CogniTara HQ requires updating to v${targetVer}.`
          : null,
        percent: 0,
        bytesPerSecond: 0,
        transferred: 0,
        total: 0,
        error: null,
        checkedAt: Date.now(),
      });
    });

    autoUpdater.on("update-not-available", (info: UpdateInfo) => {
      this.autoUpdaterUpdateAvailable = false;
      if (
        this.installInProgress ||
        this.state.status === "downloading" ||
        this.state.status === "downloaded" ||
        this.state.updateMode === "delta" ||
        this.stagedDeltaZipPath !== null
      ) {
        return;
      }
      if (this.policy && semverLt(this.state.currentVersion, this.policy.latest_version)) {
        this.reconcilePolicyIntoState(this.policy);
        return;
      }
      this.setState({
        status: "not-available",
        availableVersion: info?.version || this.state.currentVersion,
        forced: false,
        autoUpdating: false,
        percent: 0,
        error: null,
        checkedAt: Date.now(),
      });
    });

    autoUpdater.on("download-progress", (prog: ProgressInfo) => {
      if (this.installInProgress || this.state.updateMode === "delta" || this.stagedDeltaZipPath) {
        return;
      }
      this.setState({
        status: "downloading",
        updateMode: "full",
        percent: Math.max(0, Math.min(100, Math.round(prog.percent * 10) / 10)),
        bytesPerSecond: Math.round(prog.bytesPerSecond || 0),
        transferred: Math.round(prog.transferred || 0),
        total: Math.round(prog.total || 0),
        error: null,
      });
    });

    autoUpdater.on("update-downloaded", (info: UpdateInfo) => {
      if (this.installInProgress || this.state.updateMode === "delta" || this.stagedDeltaZipPath) {
        return;
      }
      const cleanVer = String(info?.version || this.state.availableVersion || "").replace(/^v/i, "");
      this.autoUpdaterDownloadedVersion = cleanVer || null;
      this.setState({
        status: "downloaded",
        availableVersion: cleanVer || this.state.availableVersion,
        releaseNotes: this.normalizeReleaseNotes(info) || this.state.releaseNotes,
        updateMode: "full",
        percent: 100,
        bytesPerSecond: 0,
        error: null,
      });
    });

    autoUpdater.on("error", (err: Error) => {
      if (
        this.installInProgress ||
        this.state.status === "downloading" ||
        this.state.status === "downloaded" ||
        this.state.updateMode === "delta" ||
        this.stagedDeltaZipPath !== null
      ) {
        return;
      }
      const msg = err?.message || "Update check failed";
      const isOffline =
        /ERR_INTERNET_DISCONNECTED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|net::/i.test(msg);
      if (this.policy && semverLt(this.state.currentVersion, this.policy.latest_version)) {
        this.reconcilePolicyIntoState(this.policy);
        return;
      }
      this.setState({
        status: isOffline ? "offline" : "error",
        autoUpdating: false,
        error: isOffline ? "Offline. Will check automatically when internet is available." : msg,
        checkedAt: Date.now(),
      });
    });

    // Silent background update + HQ policy check 6 seconds after launch, then every 30 minutes
    this.startupTimer = setTimeout(() => {
      this.checkForUpdates().catch(() => {});
    }, 6_000);

    this.periodicTimer = setInterval(() => {
      if (!this.downloadInFlight && !this.installInProgress) {
        this.checkForUpdates().catch(() => {});
      }
    }, 30 * 60 * 1000);
  }

  public dispose(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.periodicTimer) {
      clearInterval(this.periodicTimer);
      this.periodicTimer = null;
    }
    if (this.activeDownloadReq) {
      try {
        this.activeDownloadReq.destroy();
      } catch {
        // ignore
      }
      this.activeDownloadReq = null;
    }
  }

  public cancelDownload(): { ok: boolean; state: UpdateStatusState } {
    if (this.installInProgress) {
      return { ok: false, state: this.getState() };
    }
    this.downloadCancelRequested = true;
    if (this.state.availableVersion) {
      this.autoDownloadDismissedForVersion = this.state.availableVersion;
    }
    if (this.activeDownloadReq) {
      try {
        this.activeDownloadReq.destroy(new Error("DOWNLOAD_CANCELED"));
      } catch {
        // ignore
      }
      this.activeDownloadReq = null;
    }
    if (this.state.status === "downloading") {
      this.setState({
        status: "available",
        autoUpdating: false,
        percent: 0,
        bytesPerSecond: 0,
        transferred: 0,
        error: null,
      });
    }
    return { ok: true, state: this.getState() };
  }

  public async checkForUpdates(): Promise<UpdateStatusState> {
    if (this.installInProgress || this.state.status === "installing") {
      return this.getState();
    }
    if (this.downloadInFlight || this.state.status === "downloading") {
      return this.getState();
    }

    // If a verified delta update is already staged for the latest version, preserve it!
    if (
      this.state.status === "downloaded" &&
      this.stagedDeltaZipPath &&
      fs.existsSync(this.stagedDeltaZipPath) &&
      this.stagedDeltaVersion &&
      semverLt(this.state.currentVersion, this.stagedDeltaVersion)
    ) {
      await this.fetchUpdatePolicy().catch(() => null);
      if (
        !this.policy ||
        !semverLt(this.stagedDeltaVersion, this.policy.latest_version)
      ) {
        return this.getState();
      }
      // Superseded by an even newer release: clear stale staged delta pointers
      this.stagedDeltaZipPath = null;
      this.stagedDeltaManifestPath = null;
      this.stagedDeltaVersion = null;
    }

    this.cachedManifestByVersion.clear();
    this.setState({ status: "checking", error: null });

    const [policy, gh] = await Promise.all([
      this.fetchUpdatePolicy().catch(() => null),
      this.fetchLatestGithubRelease().catch(() => null),
    ]);

    let targetVer: string | null = null;
    if (policy?.latest_version && semverLt(this.state.currentVersion, policy.latest_version)) {
      targetVer = policy.latest_version;
    }
    if (gh?.version && semverLt(this.state.currentVersion, gh.version)) {
      if (!targetVer || semverLt(targetVer, gh.version)) {
        targetVer = gh.version;
      }
    }

    if (!targetVer) {
      this.stagedDeltaZipPath = null;
      this.stagedDeltaManifestPath = null;
      this.stagedDeltaVersion = null;
      if (!policy && !gh) {
        this.setState({
          status: "offline",
          autoUpdating: false,
          error: "Offline. Connect to the internet to check for updates.",
          checkedAt: Date.now(),
        });
        return this.getState();
      }
      this.setState({
        status: "not-available",
        availableVersion: this.state.currentVersion,
        forced: false,
        autoUpdating: false,
        percent: 0,
        error: null,
        checkedAt: Date.now(),
      });
      return this.getState();
    }

    if (this.stagedDeltaVersion && this.stagedDeltaVersion !== targetVer) {
      this.stagedDeltaZipPath = null;
      this.stagedDeltaManifestPath = null;
      this.stagedDeltaVersion = null;
    }

    // Populate metadata from HQ policy + GitHub Release
    const highlights =
      policy && policy.release_notes.length > 0
        ? policy.release_notes
        : parseNotesToHighlights(gh?.notes || null);
    const belowMin = Boolean(
      policy?.min_desktop_version && semverLt(this.state.currentVersion, policy.min_desktop_version)
    );
    const forced = Boolean((policy?.force_update && semverLt(this.state.currentVersion, targetVer)) || belowMin);
    const forceReason = forced
      ? policy?.update_message ||
        (belowMin
          ? `CogniTara Studio v${policy?.min_desktop_version} or newer is required by CogniTara HQ.`
          : `CogniTara HQ requires updating to CogniTara Studio v${targetVer} before continuing.`)
      : policy?.update_message || null;
    const downloadUrl =
      policy?.download_url ||
      `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/v${targetVer}/CogniTara-Studio-Setup-${targetVer}-x64.exe`;

    this.setState({
      status: "available",
      availableVersion: targetVer,
      releaseTitle: policy?.release_title || gh?.title || `CogniTara Studio v${targetVer}`,
      releaseNotes: gh?.notes || highlights.map((h) => `[${h.tag.toUpperCase()}] ${h.text}`).join("\n") || null,
      releaseHighlights: highlights,
      forced,
      forceReason,
      minRequiredVersion: policy?.min_desktop_version || null,
      downloadUrl,
      percent: 0,
      bytesPerSecond: 0,
      transferred: 0,
      total: 0,
      error: null,
      checkedAt: Date.now(),
    });

    // Probe Tier 1 Delta Patch compatibility FIRST so electron-updater is completely skipped when delta matches!
    const probe = await this.probeDeltaCompatibilityDetailed(targetVer);
    if (probe.kind === "compatible") {
      const adopted = await this.tryAdoptCachedDelta(targetVer, probe.manifest);
      if (adopted) {
        return this.getState();
      }
      this.setState({
        status: "available",
        updateMode: "delta",
        patchSizeBytes: probe.manifest.patch_size_bytes,
      });
      this.maybeTriggerAutoDownload(targetVer);
      return this.getState();
    }

    if (probe.kind === "network_error") {
      this.setState({
        status: "available",
        updateMode: "delta",
        error: null,
      });
      return this.getState();
    }

    // Tier 2: Genuine native runtime ABI change or legacy install without fingerprint
    this.setState({
      status: "available",
      updateMode: "full",
      patchSizeBytes: null,
    });

    if (app.isPackaged) {
      try {
        await autoUpdater.checkForUpdates();
      } catch {
        // Keep policy-discovered available state cleanly
      }
      this.maybeTriggerAutoDownload(targetVer);
    }

    return this.getState();
  }

  public async downloadUpdate(): Promise<{ ok: boolean; state: UpdateStatusState }> {
    if (this.installInProgress || this.state.status === "installing") {
      return { ok: false, state: this.getState() };
    }
    if (this.downloadInFlight) {
      return this.downloadInFlight;
    }

    const run = this.executeDownloadInternal();
    this.downloadInFlight = run;
    try {
      return await run;
    } finally {
      if (this.downloadInFlight === run) {
        this.downloadInFlight = null;
      }
    }
  }

  private async executeDownloadInternal(): Promise<{ ok: boolean; state: UpdateStatusState }> {
    this.downloadCancelRequested = false;
    const targetVer = (this.state.availableVersion || this.policy?.latest_version || "")
      .replace(/^v/i, "")
      .trim();

    if (!targetVer) {
      return { ok: false, state: this.getState() };
    }

    // Never re-download if already verified and staged for this exact version!
    if (
      this.state.status === "downloaded" &&
      this.state.availableVersion === targetVer &&
      ((this.stagedDeltaZipPath && fs.existsSync(this.stagedDeltaZipPath) && this.stagedDeltaVersion === targetVer) ||
        this.autoUpdaterDownloadedVersion === targetVer)
    ) {
      return { ok: true, state: this.getState() };
    }

    if (!app.isPackaged) {
      if (this.state.downloadUrl) {
        shell.openExternal(this.state.downloadUrl).catch(() => {});
      }
      return { ok: false, state: this.getState() };
    }

    // Tier 1 (Primary Fast Path): Small ~4 to 7 MB Delta Patch ZIP
    if (process.platform === "win32") {
      const probe = await this.probeDeltaCompatibilityDetailed(targetVer);
      if (probe.kind === "compatible") {
        const manifest = probe.manifest;

        // Reuse valid already-downloaded delta ZIP on disk (zero redundant transfer!)
        if (await this.tryAdoptCachedDelta(targetVer, manifest)) {
          return { ok: true, state: this.getState() };
        }

        const assetName = path.basename(manifest.patch_filename);
        const patchUrl = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/v${targetVer}/${assetName}`;
        const sumsUrl = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/v${targetVer}/SHA256SUMS.txt`;
        const updatesDir = this.getUpdatesDir();
        const destZip = path.join(updatesDir, assetName);
        const destManifest = path.join(updatesDir, `patch-manifest-${targetVer}.json`);

        try {
          this.stagedDeltaZipPath = null;
          this.stagedDeltaManifestPath = null;
          this.stagedDeltaVersion = null;
          this.setState({
            status: "downloading",
            availableVersion: targetVer,
            updateMode: "delta",
            patchSizeBytes: manifest.patch_size_bytes,
            percent: 0,
            bytesPerSecond: 0,
            transferred: 0,
            total: manifest.patch_size_bytes,
            error: null,
          });

          const [downloaded, sumsText] = await Promise.all([
            this.downloadFileAsset(patchUrl, destZip, 64 * 1024),
            this.fetchTextWithRedirects(sumsUrl),
          ]);

          if (this.downloadCancelRequested) {
            try {
              if (fs.existsSync(downloaded.path)) fs.unlinkSync(downloaded.path);
            } catch {
              // ignore
            }
            this.setState({
              status: "available",
              autoUpdating: false,
              percent: 0,
              bytesPerSecond: 0,
              transferred: 0,
              error: null,
            });
            return { ok: false, state: this.getState() };
          }

          if (downloaded.sha256 !== manifest.patch_sha256.toLowerCase()) {
            try {
              fs.unlinkSync(downloaded.path);
            } catch {
              // ignore
            }
            throw new Error(
              "Delta patch checksum verification failed against manifest. Please retry."
            );
          }

          const expectedFromSums = this.parseExpectedSha256(sumsText, assetName);
          if (expectedFromSums && expectedFromSums !== downloaded.sha256) {
            try {
              fs.unlinkSync(downloaded.path);
            } catch {
              // ignore
            }
            throw new Error(
              "Delta patch checksum verification failed against SHA256SUMS. Please retry."
            );
          }

          fs.writeFileSync(destManifest, JSON.stringify(manifest, null, 2), "utf8");
          this.stagedDeltaZipPath = downloaded.path;
          this.stagedDeltaManifestPath = destManifest;
          this.stagedDeltaVersion = targetVer;
          this.cleanupStaleUpdates([downloaded.path, destManifest]);

          this.setState({
            status: "downloaded",
            availableVersion: targetVer,
            updateMode: "delta",
            patchSizeBytes: downloaded.size,
            transferred: downloaded.size,
            total: downloaded.size,
            percent: 100,
            bytesPerSecond: 0,
            error: null,
          });
          return { ok: true, state: this.getState() };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg === "DOWNLOAD_CANCELED") {
            this.setState({
              status: "available",
              autoUpdating: false,
              percent: 0,
              bytesPerSecond: 0,
              transferred: 0,
              error: null,
            });
            return { ok: false, state: this.getState() };
          }
          // NEVER silently fall back to downloading the 113 MB full app on a transient error!
          const isOffline =
            /ERR_INTERNET_DISCONNECTED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET/i.test(msg);
          this.setState({
            status: isOffline ? "offline" : "error",
            autoUpdating: false,
            error: isOffline
              ? "Connection interrupted while downloading the update patch. Please retry."
              : msg === "ASSET_NOT_FOUND"
              ? "Update patch file is still publishing on GitHub Releases. Please try again in a moment."
              : msg,
          });
          return { ok: false, state: this.getState() };
        }
      }

      if (probe.kind === "network_error") {
        this.setState({
          status: "offline",
          autoUpdating: false,
          error: "Could not reach GitHub Releases. Check your connection and retry.",
        });
        return { ok: false, state: this.getState() };
      }
    }

    // Tier 2 (Only when native runtime ABI genuinely changed): Full runtime update via electron-updater
    try {
      this.stagedDeltaZipPath = null;
      this.stagedDeltaManifestPath = null;
      this.stagedDeltaVersion = null;
      this.setState({
        status: "downloading",
        availableVersion: targetVer,
        updateMode: "full",
        patchSizeBytes: null,
        percent: 0,
        bytesPerSecond: 0,
        transferred: 0,
        total: 0,
        error: null,
      });
      if (!this.autoUpdaterUpdateAvailable) {
        await autoUpdater.checkForUpdates();
      }
      await autoUpdater.downloadUpdate();
      return { ok: true, state: this.getState() };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isOffline =
        /ERR_INTERNET_DISCONNECTED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|net::/i.test(msg);
      this.setState({
        status: isOffline ? "offline" : "error",
        autoUpdating: false,
        error: isOffline
          ? "Connection interrupted while downloading update. Please retry."
          : msg,
      });
      return { ok: false, state: this.getState() };
    }
  }

  public skipHelperRelaunchForTests = false;

  public async installUpdateNow(): Promise<{ ok: boolean; canceled?: boolean; error?: string }> {
    if (this.installInProgress) {
      return { ok: true };
    }
    if (this.state.status !== "downloaded") {
      return { ok: false, error: "no_downloaded_update" };
    }

    const allowed = await this.callbacks.onConfirmBeforeInstall();
    if (!allowed) {
      return { ok: false, canceled: true };
    }

    this.installInProgress = true;
    const installDir = path.dirname(process.execPath);
    const dataDir =
      this.callbacks.getDataDir?.() ||
      (process.platform === "win32" ? "C:\\ProgramData\\CogniTara" : app.getPath("userData"));
    const targetVer =
      this.stagedDeltaVersion || this.state.availableVersion || this.state.currentVersion;
    const fromVer = this.state.currentVersion;
    const isDelta = Boolean(
      process.platform === "win32" &&
        this.stagedDeltaZipPath &&
        this.stagedDeltaManifestPath &&
        fs.existsSync(this.stagedDeltaZipPath) &&
        fs.existsSync(this.stagedDeltaManifestPath)
    );
    const patchSize = this.state.patchSizeBytes || this.state.total || null;
    const sizeText = fmtSizeShort(patchSize);
    const skipRelaunch = Boolean(this.skipHelperRelaunchForTests);

    // 1. Present Portrait Installation Card UI
    this.setState({
      status: "installing",
      installPercent: 8,
      installStage: "Preparing update…",
      installDetail: `Updating CogniTara Studio to v${targetVer}${sizeText ? ` (${sizeText})` : ""}`,
      installError: null,
      installDir,
      dataDir,
      requiresElevation: false,
    });
    await sleep(220);

    // 2. Safely stop local exam server & flush SQLite WAL
    this.setState({
      status: "installing",
      installPercent: 18,
      installStage: "Stopping local exam server…",
      installDetail: "Saving exam records and closing local connections",
    });
    await this.callbacks.onShutdownServicesForInstall();

    this.setState({
      status: "installing",
      installPercent: 28,
      installStage: "Exam records safely saved",
      installDetail: `Data in ${dataDir} stays untouched`,
    });
    await sleep(180);

    // Tier 1: Zero-shell in-process ZIP extraction + SHA-256 verification + native Rust swap
    if (isDelta && this.stagedDeltaZipPath && this.stagedDeltaManifestPath) {
      const workDir = this.resolveDeltaWorkDir(dataDir);
      const jobFilePath = path.join(workDir, "delta-job.json");
      const readyFilePath = path.join(workDir, "delta-ready.txt");
      const resultFilePath = path.join(workDir, "delta-result.json");
      const elevateResultPath = path.join(workDir, "elevate-result.json");
      const logPath = path.join(workDir, "delta_update.log");
      const appExe = process.execPath;
      const zipPath = this.stagedDeltaZipPath;
      const manifestPath = this.stagedDeltaManifestPath;
      // Stage inside shared workDir (C:\ProgramData\CogniTara\updates) so cross-account UAC admins have full access
      const stageDir = path.join(
        workDir,
        `stage-${targetVer}-${crypto.randomBytes(4).toString("hex")}`
      );

      for (const stale of [readyFilePath, resultFilePath, elevateResultPath]) {
        try {
          if (fs.existsSync(stale)) fs.unlinkSync(stale);
        } catch {
          // ignore
        }
      }

      try {
        // 3. Extract verified ZIP in-process via Node zlib (zero child processes)
        this.setState({
          status: "installing",
          installPercent: 35,
          installStage: "Extracting update package…",
          installDetail: `Unpacking v${targetVer} delta files${sizeText ? ` (${sizeText})` : ""}`,
        });
        await this.extractZipToStageDir(zipPath, stageDir);

        // 4. Verify SHA-256 of EVERY file in patch-manifest.json with live ring progress (48% -> 80%)
        const manifest = JSON.parse(
          fs.readFileSync(manifestPath, "utf8")
        ) as DeltaPatchManifest;
        const totalFiles = Math.max(1, manifest.files.length);

        this.setState({
          status: "installing",
          installPercent: 48,
          installStage: "Verifying package integrity…",
          installDetail: `Checking SHA-256 signatures across ${totalFiles} files`,
        });

        let verified = 0;
        let lastUiEmit = Date.now();
        for (const entry of manifest.files) {
          const stagedFile = resolveSafeZipEntryPath(stageDir, entry.path);
          if (!fs.existsSync(stagedFile)) {
            throw new Error(`Missing staged update file: ${entry.path}`);
          }
          const actualSha = await computeFileSha256(stagedFile);
          if (actualSha !== entry.sha256.toLowerCase()) {
            throw new Error(`Integrity check failed for ${entry.path}`);
          }
          verified++;
          const now = Date.now();
          if (verified === totalFiles || now - lastUiEmit >= 75) {
            const pct = Math.round(48 + (verified / totalFiles) * 32);
            this.setState({
              status: "installing",
              installPercent: pct,
              installStage: `Verifying update files (${verified} / ${totalFiles})…`,
              installDetail: entry.path,
            });
            lastUiEmit = now;
          }
        }

        // 5. Stage a copy of cognitara-updater.exe outside installDir so resources\updater\cognitara-updater.exe is never locked
        const runnerExe = this.stageUpdaterRunnerBinary(workDir);
        const directWrite = this.canWriteToInstallDir(installDir);
        const delegateRelaunchToUserSession = !directWrite && !skipRelaunch;

        // 6. Write completion marker so relaunched Studio displays the Finish Celebration Card
        this.writePendingCompletionMarker({
          fromVersion: fromVer,
          toVersion: targetVer,
          installDir,
          dataDir,
          updateMode: "delta",
          patchSizeBytes: patchSize,
          completedAt: Date.now(),
        });

        const jobPayload = {
          mode: "delta",
          parentPid: process.pid,
          installDir,
          appExe,
          targetVersion: targetVer,
          zipPath,
          manifestPath,
          preStagedDir: stageDir,
          setupExePath: "",
          perMachine: !directWrite,
          readyFilePath,
          resultFilePath,
          elevateResultPath,
          logPath,
          skipRelaunch,
          relaunchDelegated: delegateRelaunchToUserSession,
        };
        fs.writeFileSync(jobFilePath, JSON.stringify(jobPayload, null, 2), "utf8");

        if (!directWrite) {
          this.setState({
            status: "installing",
            installPercent: 86,
            installStage: "Waiting for administrator approval…",
            installDetail: "Click Yes on the Windows prompt to finish updating",
            requiresElevation: true,
          });
          await sleep(140);
          await this.launchElevatedNativeJob(runnerExe, jobFilePath, elevateResultPath);
        } else {
          this.setState({
            status: "installing",
            installPercent: 88,
            installStage: "Applying updated files…",
            installDetail: `Installing to ${installDir}`,
            requiresElevation: false,
          });
          await sleep(100);
          const child = spawn(runnerExe, ["--apply", "--job", jobFilePath], {
            detached: true,
            stdio: "ignore",
            windowsHide: true,
          });
          child.unref();
        }

        // 7. Confirm native helper process is alive and ready BEFORE quitting Electron
        this.setState({
          status: "installing",
          installPercent: 91,
          installStage: "Confirming update helper…",
          installDetail: "Handing off cleanly before restart",
        });
        const ready = await this.waitForReadySignal(readyFilePath, 15_000);
        if (!ready.ok) {
          const logTail = this.readTailOfLog(logPath);
          throw new Error(
            ready.error ||
              (logTail
                ? `Windows update helper failed to start: ${logTail}`
                : "Windows update helper did not respond in time. Click Install via Setup to complete the update.")
          );
        }

        if (delegateRelaunchToUserSession) {
          this.spawnRelaunchWatcher(runnerExe, jobFilePath);
        }

        this.setState({
          status: "installing",
          installPercent: 95,
          installStage: "Applying update & relaunching…",
          installDetail: `Starting version ${targetVer}`,
        });

        this.callbacks.onFinalizeExitForInstall?.();
        setTimeout(() => {
          app.exit(0);
        }, 250);
        return { ok: true };
      } catch (err) {
        try {
          fs.rmSync(stageDir, { recursive: true, force: true });
        } catch {
          // ignore
        }
        try {
          if (fs.existsSync(readyFilePath)) fs.unlinkSync(readyFilePath);
        } catch {
          // ignore
        }
        try {
          if (fs.existsSync(this.getPendingCompletionMarkerPath())) {
            fs.unlinkSync(this.getPendingCompletionMarkerPath());
          }
        } catch {
          // ignore
        }
        const msg = sanitizeUpdateError(err);
        this.installInProgress = false;
        this.setState({
          status: "downloaded",
          installPercent: 0,
          installStage: null,
          installDetail: null,
          installError: msg,
        });
        return { ok: false, error: msg };
      }
    }

    // Tier 2: Full runtime update via electron-updater (elevated native Rust helper for Program Files)
    const directWriteFull = this.canWriteToInstallDir(installDir);
    const fullInstallerPath: string | null =
      (autoUpdater as any).installerPath ||
      (autoUpdater as any).downloadedUpdateHelper?.file ||
      null;

    this.writePendingCompletionMarker({
      fromVersion: fromVer,
      toVersion: targetVer,
      installDir,
      dataDir,
      updateMode: "full",
      patchSizeBytes: patchSize,
      completedAt: Date.now(),
    });

    if (
      process.platform === "win32" &&
      !directWriteFull &&
      fullInstallerPath &&
      fs.existsSync(fullInstallerPath)
    ) {
      const workDir = this.resolveDeltaWorkDir(dataDir);
      const jobFilePath = path.join(workDir, "full-update-job.json");
      const readyFilePath = path.join(workDir, "full-update-ready.txt");
      const resultFilePath = path.join(workDir, "full-update-result.json");
      const elevateResultPath = path.join(workDir, "full-elevate-result.json");
      const logPath = path.join(workDir, "full_update.log");

      for (const stale of [readyFilePath, resultFilePath, elevateResultPath]) {
        try {
          if (fs.existsSync(stale)) fs.unlinkSync(stale);
        } catch {
          // ignore
        }
      }

      try {
        this.setState({
          status: "installing",
          installPercent: 60,
          installStage: "Preparing runtime update…",
          installDetail: `Updating CogniTara Studio to v${targetVer}`,
        });
        await sleep(160);

        const runnerExe = this.stageUpdaterRunnerBinary(workDir);
        const delegateRelaunch = !skipRelaunch;

        fs.writeFileSync(
          jobFilePath,
          JSON.stringify(
            {
              mode: "full",
              parentPid: process.pid,
              installDir,
              appExe: process.execPath,
              targetVersion: targetVer,
              zipPath: "",
              manifestPath: "",
              preStagedDir: "",
              setupExePath: fullInstallerPath,
              perMachine: true,
              readyFilePath,
              resultFilePath,
              elevateResultPath,
              logPath,
              skipRelaunch,
              relaunchDelegated: delegateRelaunch,
            },
            null,
            2
          ),
          "utf8"
        );

        this.setState({
          status: "installing",
          installPercent: 84,
          installStage: "Waiting for administrator approval…",
          installDetail: "Click Yes on the Windows prompt to install the full update",
          requiresElevation: true,
        });
        await sleep(140);
        await this.launchElevatedNativeJob(runnerExe, jobFilePath, elevateResultPath);

        this.setState({
          status: "installing",
          installPercent: 91,
          installStage: "Confirming update installer…",
          installDetail: "Handing off cleanly before restart",
        });
        const ready = await this.waitForReadySignal(readyFilePath, 15_000);
        if (!ready.ok) {
          const logTail = this.readTailOfLog(logPath);
          throw new Error(
            ready.error ||
              (logTail
                ? `Full update helper failed to start: ${logTail}`
                : "Windows update installer did not respond in time. Click Install via Setup to complete the update.")
          );
        }

        if (delegateRelaunch) {
          this.spawnRelaunchWatcher(runnerExe, jobFilePath);
        }

        this.setState({
          status: "installing",
          installPercent: 95,
          installStage: "Applying update & relaunching…",
          installDetail: "CogniTara Studio will reopen automatically",
        });
        this.callbacks.onFinalizeExitForInstall?.();
        setTimeout(() => {
          app.exit(0);
        }, 250);
        return { ok: true };
      } catch (err) {
        try {
          if (fs.existsSync(readyFilePath)) fs.unlinkSync(readyFilePath);
        } catch {
          // ignore
        }
        try {
          if (fs.existsSync(this.getPendingCompletionMarkerPath())) {
            fs.unlinkSync(this.getPendingCompletionMarkerPath());
          }
        } catch {
          // ignore
        }
        const msg = sanitizeUpdateError(err);
        this.installInProgress = false;
        this.setState({
          status: "downloaded",
          installPercent: 0,
          installStage: null,
          installDetail: null,
          installError: msg,
        });
        return { ok: false, error: msg };
      }
    }

    this.setState({
      status: "installing",
      installPercent: 60,
      installStage: "Preparing runtime update…",
      installDetail: `Updating CogniTara Studio to v${targetVer}`,
    });
    await sleep(300);

    this.setState({
      status: "installing",
      installPercent: 90,
      installStage: "Applying update & relaunching…",
      installDetail: "CogniTara Studio will reopen automatically",
    });

    if (process.platform === "win32") {
      try {
        (autoUpdater as any).installDirectory = installDir;
      } catch {
        // ignore
      }
    }
    this.callbacks.onFinalizeExitForInstall?.();
    setTimeout(() => {
      autoUpdater.quitAndInstall(true, true);
    }, 350);
    return { ok: true };
  }

  /**
   * Tier 3 Self-Healing Escape Hatch ("Install via Setup"):
   * Downloads the standalone signed/verified `CogniTara-Studio-Setup-<ver>-x64.exe`
   * installer directly from GitHub Releases, verifies SHA-256 when `SHA256SUMS.txt` is
   * available, saves exam records & stops the LAN server, and opens the Setup wizard
   * directly via Electron's native C++ `shell.openPath(...)`.
   */
  public async installViaSetup(): Promise<{ ok: boolean; canceled?: boolean; error?: string }> {
    if (this.installInProgress) {
      return { ok: true };
    }
    const targetVer = (
      this.state.availableVersion ||
      this.stagedDeltaVersion ||
      this.policy?.latest_version ||
      ""
    )
      .replace(/^v/i, "")
      .trim();

    if (!targetVer) {
      return { ok: false, error: "No target update version available." };
    }

    const allowed = await this.callbacks.onConfirmBeforeInstall();
    if (!allowed) {
      return { ok: false, canceled: true };
    }

    this.installInProgress = true;
    this.downloadCancelRequested = false;
    const installDir = path.dirname(process.execPath);
    const dataDir =
      this.callbacks.getDataDir?.() ||
      (process.platform === "win32" ? "C:\\ProgramData\\CogniTara" : app.getPath("userData"));
    const workDir = this.resolveDeltaWorkDir(dataDir);
    const setupAssetName = `CogniTara-Studio-Setup-${targetVer}-x64.exe`;
    const candidatePolicyUrl = String(
      this.state.downloadUrl || this.policy?.download_url || ""
    ).trim();
    const directSetupUrl =
      candidatePolicyUrl && /\.exe(\?|$)/i.test(candidatePolicyUrl)
        ? candidatePolicyUrl
        : `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/v${targetVer}/${setupAssetName}`;
    const sumsUrl = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/v${targetVer}/SHA256SUMS.txt`;
    const destSetup = path.join(workDir, setupAssetName);

    try {
      this.setState({
        status: "installing",
        installPercent: 10,
        installStage: "Preparing Setup installer…",
        installDetail: `Fetching CogniTara Studio v${targetVer} Setup`,
        installError: null,
        installDir,
        dataDir,
        requiresElevation: false,
      });

      const sumsText = await this.fetchTextWithRedirects(sumsUrl);
      const expectedSha = this.parseExpectedSha256(sumsText, setupAssetName);

      let needDownload = true;
      if (fs.existsSync(destSetup)) {
        const st = fs.statSync(destSetup);
        if (st.size >= 64 * 1024) {
          if (expectedSha) {
            const existingSha = await computeFileSha256(destSetup);
            if (existingSha === expectedSha) {
              needDownload = false;
            }
          } else {
            needDownload = false;
          }
        }
      }

      if (needDownload) {
        const dl = await this.downloadFileWithInstallProgress(
          directSetupUrl,
          destSetup,
          targetVer,
          12,
          78,
          64 * 1024
        );
        if (expectedSha && dl.sha256 !== expectedSha) {
          try {
            fs.unlinkSync(dl.path);
          } catch {
            // ignore
          }
          throw new Error("Downloaded Setup installer failed SHA-256 verification. Please retry.");
        }
      }

      this.setState({
        status: "installing",
        installPercent: 85,
        installStage: "Stopping local exam server…",
        installDetail: "Saving exam records before launching Setup",
      });
      await this.callbacks.onShutdownServicesForInstall();

      this.writePendingCompletionMarker({
        fromVersion: this.state.currentVersion,
        toVersion: targetVer,
        installDir,
        dataDir,
        updateMode: "full",
        patchSizeBytes: fs.statSync(destSetup).size,
        completedAt: Date.now(),
      });

      this.setState({
        status: "installing",
        installPercent: 95,
        installStage: "Opening CogniTara Studio Setup…",
        installDetail: "Follow the Setup window to complete your update",
      });

      const openErr = await shell.openPath(destSetup);
      if (openErr && openErr.trim()) {
        throw new Error(`Windows could not open Setup installer: ${openErr}`);
      }

      this.callbacks.onFinalizeExitForInstall?.();
      setTimeout(() => {
        app.exit(0);
      }, 300);
      return { ok: true };
    } catch (err) {
      const msg = sanitizeUpdateError(err);
      this.installInProgress = false;
      this.setState({
        status: "downloaded",
        installPercent: 0,
        installStage: null,
        installDetail: null,
        installError: msg,
      });
      return { ok: false, error: msg };
    }
  }

  private downloadFileWithInstallProgress(
    downloadUrl: string,
    destPath: string,
    targetVer: string,
    startPct: number,
    endPct: number,
    minBytes = 64 * 1024
  ): Promise<{ path: string; sha256: string; size: number }> {
    const partPath = `${destPath}.part`;
    fs.mkdirSync(path.dirname(destPath), { recursive: true });

    return new Promise((resolve, reject) => {
      const visit = (currentUrl: string, hops: number) => {
        if (hops <= 0) {
          return reject(new Error("Too many redirects while downloading Setup installer."));
        }
        let parsed: URL;
        try {
          parsed = new URL(currentUrl);
        } catch (err) {
          return reject(err);
        }
        const transport = parsed.protocol === "http:" ? http : https;
        const req = transport.get(
          parsed,
          {
            headers: {
              "User-Agent": `CogniTara-Studio-Updater/${this.state.currentVersion}`,
              Accept: "application/octet-stream, */*",
            },
          },
          (res) => {
            const status = res.statusCode || 0;
            if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
              res.resume();
              return visit(new URL(res.headers.location, currentUrl).toString(), hops - 1);
            }
            if (status < 200 || status >= 300) {
              res.resume();
              return reject(new Error(`Setup download failed with HTTP ${status}.`));
            }

            const total = parseInt(String(res.headers["content-length"] || "0"), 10) || 0;
            const hash = crypto.createHash("sha256");
            const out = fs.createWriteStream(partPath);
            let transferred = 0;
            let lastEmit = 0;
            let settled = false;

            const failAndClean = (err: Error) => {
              if (settled) return;
              settled = true;
              try {
                out.destroy();
              } catch {
                // ignore
              }
              try {
                if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
              } catch {
                // ignore
              }
              reject(err);
            };

            res.on("data", (chunk: Buffer) => {
              transferred += chunk.length;
              hash.update(chunk);
              const now = Date.now();
              if (now - lastEmit >= 120 || (total > 0 && transferred >= total)) {
                const frac = total > 0 ? Math.min(1, transferred / total) : 0.4;
                const mappedPct = Math.round(startPct + frac * (endPct - startPct));
                const detail =
                  total > 0
                    ? `${fmtSizeShort(transferred)} / ${fmtSizeShort(total)}`
                    : `${fmtSizeShort(transferred)} downloaded`;
                this.setState({
                  status: "installing",
                  installPercent: mappedPct,
                  installStage: `Downloading Setup v${targetVer}…`,
                  installDetail: detail,
                });
                lastEmit = now;
              }
            });

            res.on("error", (err) => failAndClean(err));
            out.on("error", (err) => failAndClean(err));

            out.on("finish", () => {
              if (settled) return;
              out.close(() => {
                if (settled) return;
                try {
                  const stat = fs.statSync(partPath);
                  if (stat.size < minBytes) {
                    fs.unlinkSync(partPath);
                    return failAndClean(new Error("Downloaded Setup installer is incomplete."));
                  }
                  const sha256 = hash.digest("hex").toLowerCase();
                  if (fs.existsSync(destPath)) {
                    fs.unlinkSync(destPath);
                  }
                  fs.renameSync(partPath, destPath);
                  settled = true;
                  resolve({ path: destPath, sha256, size: stat.size });
                } catch (err) {
                  failAndClean(err instanceof Error ? err : new Error(String(err)));
                }
              });
            });

            res.pipe(out);
          }
        );

        req.setTimeout(60_000, () => {
          req.destroy(new Error("Connection timed out while downloading Setup installer."));
        });
        req.on("error", (err) => reject(err));
      };

      visit(downloadUrl, 8);
    });
  }
}
