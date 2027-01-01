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
import { autoUpdater, CancellationToken, ProgressInfo, UpdateInfo } from "electron-updater";
import { execFile, spawn } from "child_process";
import * as crypto from "crypto";
import * as fs from "fs";
import * as http from "http";
import * as https from "https";
import * as path from "path";
import * as zlib from "zlib";
import { computeRawFileSha256, fastDownloadFile, rawFs } from "./fast-downloader";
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
 * Uses Electron's `original-fs` (via `rawFs`) so extracting `resources/app.asar`
 * never triggers Electron's ASAR virtual-archive interceptor ("Invalid package ...app.asar").
 * Spawns zero external processes and enforces strict Zip-Slip path containment.
 */
export function extractZipNative(zipPath: string, stageDir: string): number {
  const data = rawFs.readFileSync(zipPath);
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

  rawFs.mkdirSync(stageDir, { recursive: true });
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
      rawFs.mkdirSync(dirTarget, { recursive: true });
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

    rawFs.mkdirSync(path.dirname(outPath), { recursive: true });
    if (rawFs.existsSync(outPath)) {
      try {
        rawFs.chmodSync(outPath, 0o666);
      } catch {
        // ignore
      }
    }
    rawFs.writeFileSync(outPath, outBuf);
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

export function computeFileSha256(filePath: string): Promise<string> {
  return computeRawFileSha256(filePath);
}

type InstallResult = { ok: boolean; canceled?: boolean; error?: string };

function setupUrl(version: string): string {
  return `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/v${version}/CogniTara-Studio-Setup-${version}-x64.exe`;
}

export interface UpdaterCallbacks {
  onStatusChanged: (state: UpdateStatusState) => void;
  onConfirmBeforeInstall: () => Promise<boolean>;
  onShutdownServicesForInstall: () => Promise<void>;
  onInstallFailed?: () => Promise<void>;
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
  private stagedDigest: string | null = null;
  private stagedManifest: string | null = null;
  private stagedFullInstallerPath: string | null = null;
  private stagedFullInstallerVersion: string | null = null;
  private cachedManifestByVersion = new Map<string, DeltaPatchManifest>();
  private activeDownloadAbort: AbortController | null = null;
  private activeAutoUpdaterCancel: CancellationToken | null = null;
  private downloadInFlight: Promise<{ ok: boolean; state: UpdateStatusState }> | null = null;
  private downloadCancelRequested = false;
  private installInProgress = false;
  private checking?: Promise<UpdateStatusState>;
  private installing?: Promise<InstallResult>;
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
    rawFs.mkdirSync(dir, { recursive: true });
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
      candidates.push(path.join(dataDir, "updates", "full-update-result.json"));
    }
    candidates.push(path.join(this.getUpdatesDir(), "delta-result.json"));
    candidates.push(path.join(this.getUpdatesDir(), "full-update-result.json"));

    let latest: {
      ok: boolean;
      toVersion?: string;
      error?: string;
      finishedAt?: number;
    } | null = null;

    for (const candidate of candidates) {
      try {
        if (!rawFs.existsSync(candidate)) continue;
        const raw = rawFs.readFileSync(candidate, "utf8").replace(/^\uFEFF/, "");
        const parsed = JSON.parse(raw);
        try {
          rawFs.unlinkSync(candidate);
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
          rawFs.unlinkSync(candidate);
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
    if (!rawFs.existsSync(markerPath)) {
      if (deltaResult && !deltaResult.ok && deltaResult.error) {
        this.state.error = `Previous update could not finish: ${sanitizeUpdateError(deltaResult.error)}`;
      }
      return null;
    }
    try {
      const raw = rawFs.readFileSync(markerPath, "utf8");
      const parsed = JSON.parse(raw) as RecentUpdateCompletionInfo;
      rawFs.unlinkSync(markerPath);
      const now = Date.now();
      const installed = getInstalledAppVersion();
      const ageMs = now - Number(parsed?.completedAt || 0);
      const isFresh = ageMs >= 0 && ageMs < 20 * 60 * 1000;
      const versionMatches =
        parsed &&
        typeof parsed.toVersion === "string" &&
        parsed.toVersion.replace(/^v/i, "") === installed;
      if (isFresh && versionMatches && deltaResult?.ok !== false) {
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
        rawFs.unlinkSync(markerPath);
      } catch {
        // ignore
      }
      return null;
    }
  }

  private writePendingCompletionMarker(info: RecentUpdateCompletionInfo): void {
    try {
      rawFs.writeFileSync(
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
      if (!rawFs.existsSync(fpPath)) return null;
      const parsed = JSON.parse(rawFs.readFileSync(fpPath, "utf8"));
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
      for (const entry of rawFs.readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (keepSet.has(path.resolve(full).toLowerCase())) continue;
        try {
          const stat = rawFs.lstatSync(full);
          if (stat.isDirectory()) {
            rawFs.rmSync(full, { recursive: true, force: true });
          } else {
            rawFs.unlinkSync(full);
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
            res.on("error", () => resolve({ ok:false, status:0, body:null, networkError:true }));
            res.on("aborted", () => resolve({ ok:false, status:0, body:null, networkError:true }));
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
      const parsed = JSON.parse(res.body.replace(/^\uFEFF/, "")) as DeltaPatchManifest;
      if (
        !parsed ||
        typeof parsed.runtime_fingerprint !== "string" ||
        parsed.version !== cleanVer || parsed.schema_version !== 1 ||
        !["Patch","Delta"].some(kind => parsed.patch_filename === `CogniTara-Studio-${kind}-${cleanVer}-x64.zip`) ||
        !/^[0-9a-f]{64}$/i.test(parsed.patch_sha256 || "") ||
        !Number.isSafeInteger(parsed.patch_size_bytes) || parsed.patch_size_bytes <= 0 ||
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
      if (fetched.networkError || fetched.status !== 404) {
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
      if (!rawFs.existsSync(destZip)) return false;
      const stat = rawFs.statSync(destZip);
      if (stat.size < 64 * 1024) return false;
      const actualSha = await computeFileSha256(destZip);
      if (actualSha !== manifest.patch_sha256.toLowerCase()) {
        return false;
      }
      rawFs.writeFileSync(destManifest, JSON.stringify(manifest, null, 2), "utf8");
      this.stagedDigest = actualSha;
      this.stagedManifest = JSON.stringify(manifest);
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
      if (!/^\d+\.\d+\.\d+$/.test(tag) || parsed.draft || parsed.prerelease ||
          !Array.isArray(parsed.assets) ||
          !parsed.assets.some((a: any) => a.name === `CogniTara-Studio-Setup-${tag}-x64.exe`) ||
          !parsed.assets.some((a: any) => a.name === "SHA256SUMS.txt")) return null;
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
    const primary = this.callbacks.getCloudUrl().replace(/\/+$/, "");
    if (!primary) return null;
    const officialHosts = [
      "https://cognitara.net",
      "https://portal.cognitara.net",
      "https://cognitara-cloud.vercel.app",
    ];
    const normalizedPrimary = primary.toLowerCase();
    const candidates = officialHosts.includes(normalizedPrimary)
      ? [primary, ...officialHosts.filter((h) => h !== normalizedPrimary)]
      : [primary];
    let raw: string | null = null;
    for (const cloudBase of candidates) {
      raw = await this.fetchTextWithRedirects(`${cloudBase}/api/v1/updates/policy`);
      if (raw) break;
    }
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed?.ok || !/^v?\d+\.\d+\.\d+$/i.test(String(parsed.latest_version))) return null;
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
      if (!this.checking && !this.downloadInFlight && !this.installing && this.state.status !== "downloaded") {
        this.reconcilePolicyIntoState(info);
      }
      return info;
    } catch {
      return null;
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
      policy.latest_version === targetVer && policy.release_notes.length > 0
        ? policy.release_notes
        : this.state.releaseHighlights && this.state.releaseHighlights.length > 0
        ? this.state.releaseHighlights
        : parseNotesToHighlights(this.state.releaseNotes);

    const downloadUrl = setupUrl(targetVer);

    if (belowLatest) {
      const keepActiveStatus = this.isBusyOrReadyFor(targetVer);
      this.setState({
        status: keepActiveStatus ? this.state.status : "available",
        availableVersion: targetVer,
        releaseTitle:
          (policy.latest_version === targetVer && policy.release_title) || this.state.releaseTitle || `CogniTara Studio v${targetVer}`,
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
        releaseTitle: (policy.latest_version === targetVer && policy.release_title) || this.state.releaseTitle,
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

  private async downloadFileAsset(
    downloadUrl: string,
    destPath: string,
    minBytes = 64 * 1024
  ): Promise<{ path: string; sha256: string; size: number }> {
    const abortCtrl = new AbortController();
    this.activeDownloadAbort = abortCtrl;
    if (this.downloadCancelRequested) {
      abortCtrl.abort();
      this.activeDownloadAbort = null;
      throw new Error("DOWNLOAD_CANCELED");
    }

    try {
      const res = await fastDownloadFile({
        url: downloadUrl,
        destPath,
        userAgent: `CogniTara-Studio-Updater/${this.state.currentVersion}`,
        minBytes,
        signal: abortCtrl.signal,
        onProgress: (prog) => {
          if (this.downloadCancelRequested) return;
          this.setState({
            status: "downloading",
            percent: prog.percent,
            bytesPerSecond: Math.max(0, prog.bytesPerSecond),
            transferred: prog.transferred,
            total: prog.total,
            error: null,
          });
        },
      });
      return { path: res.path, sha256: res.sha256, size: res.size };
    } finally {
      if (this.activeDownloadAbort === abortCtrl) {
        this.activeDownloadAbort = null;
      }
    }
  }

  private canWriteToInstallDir(installDir: string): boolean {
    const probeDir = path.join(installDir, "resources");
    const probeFile = path.join(probeDir, `.ct-write-probe-${process.pid}-${Date.now()}`);
    try {
      rawFs.writeFileSync(probeFile, "ok", "utf8");
      rawFs.unlinkSync(probeFile);
      return true;
    } catch {
      return false;
    }
  }

  private isPerMachineInstallDir(installDir: string): boolean {
    if (process.platform !== "win32") return false;
    const norm = path.resolve(installDir).toLowerCase().replace(/\\+$/, "");
    const userRoots = [process.env.LOCALAPPDATA, process.env.APPDATA, process.env.USERPROFILE]
      .filter((p): p is string => Boolean(p && p.trim()))
      .map((p) => path.resolve(p).toLowerCase().replace(/\\+$/, ""));
    const isUserScoped = userRoots.some((root) => norm === root || norm.startsWith(root + "\\"));
    return !isUserScoped;
  }

  private async extractZipToStageDir(zipPath: string, stageDir: string): Promise<void> {
    extractZipNative(zipPath, stageDir);
  }

  private resolveDeltaWorkDir(dataDir: string): string {
    // Prefer shared C:\ProgramData\CogniTara\updates when writable so cross-user UAC accounts can access staged files
    if (process.platform === "win32" && dataDir) {
      const candidate = path.join(dataDir, "updates");
      try {
        rawFs.mkdirSync(candidate, { recursive: true });
        const probe = path.join(candidate, `.probe-${process.pid}-${Date.now()}`);
        rawFs.writeFileSync(probe, "ok", "utf8");
        rawFs.unlinkSync(probe);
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
        if (rawFs.existsSync(candidate) && rawFs.statSync(candidate).isFile()) {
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
    rawFs.mkdirSync(workDir, { recursive: true });
    rawFs.copyFileSync(srcExe, runnerPath);
    try {
      rawFs.chmodSync(runnerPath, 0o755);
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
            if (elevateResultPath && rawFs.existsSync(elevateResultPath)) {
              parsedElev = JSON.parse(rawFs.readFileSync(elevateResultPath, "utf8"));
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

  private spawnRelaunchWatcher(runnerExe: string, jobFilePath: string): boolean {
    try {
      const watcher = spawn(runnerExe, ["--relaunch-when-done", "--job", jobFilePath], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
      if (!watcher || !watcher.pid) return false;
      watcher.unref();
      return true;
    } catch {
      return false;
    }
  }

  private async waitForReadySignal(
    readyFilePath: string,
    timeoutMs = 15_000
  ): Promise<{ ok: boolean; error?: string }> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        if (rawFs.existsSync(readyFilePath)) {
          const content = rawFs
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
      if (!rawFs.existsSync(logPath)) return "";
      const lines = rawFs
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
      const hasNewerKnown = Boolean(
        this.state.availableVersion &&
          semverLt(this.state.currentVersion, this.state.availableVersion)
      );
      if (
        this.installInProgress ||
        this.state.updateMode === "delta" ||
        this.stagedDeltaZipPath ||
        hasNewerKnown
      ) {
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
        if (
          this.state.availableVersion &&
          semverLt(this.state.currentVersion, this.state.availableVersion)
        ) {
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
      const hasNewerKnown = Boolean(
        this.state.availableVersion &&
          semverLt(this.state.currentVersion, this.state.availableVersion)
      );
      if (
        this.installInProgress ||
        this.state.status === "downloading" ||
        this.state.status === "downloaded" ||
        this.state.updateMode === "delta" ||
        this.stagedDeltaZipPath !== null ||
        hasNewerKnown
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
      const hasNewerKnown = Boolean(
        this.state.availableVersion &&
          semverLt(this.state.currentVersion, this.state.availableVersion)
      );
      if (
        this.installInProgress ||
        this.state.status === "downloading" ||
        this.state.status === "downloaded" ||
        this.state.updateMode === "delta" ||
        this.stagedDeltaZipPath !== null ||
        hasNewerKnown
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
    if (this.activeDownloadAbort) {
      try {
        this.activeDownloadAbort.abort();
      } catch {
        // ignore
      }
      this.activeDownloadAbort = null;
    }
    if (this.activeAutoUpdaterCancel) {
      try {
        this.activeAutoUpdaterCancel.cancel();
      } catch {
        // ignore
      }
      this.activeAutoUpdaterCancel = null;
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
    if (this.activeDownloadAbort) {
      try {
        this.activeDownloadAbort.abort();
      } catch {
        // ignore
      }
      this.activeDownloadAbort = null;
    }
    if (this.activeAutoUpdaterCancel) {
      try {
        this.activeAutoUpdaterCancel.cancel();
      } catch {
        // ignore
      }
      this.activeAutoUpdaterCancel = null;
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
    if (this.installing) return this.getState();
    if (this.checking) return this.checking;
    this.checking = this.checkRelease();
    try { return await this.checking; }
    finally { this.checking = undefined; }
  }

  private async checkRelease(): Promise<UpdateStatusState> {
    if (this.installInProgress || this.state.status === "installing") {
      return this.getState();
    }
    if (this.downloadInFlight || this.state.status === "downloading") {
      return this.getState();
    }

    // If a verified delta or full update is already staged for the latest version, preserve it!
    const hasStagedDelta = Boolean(
      this.state.status === "downloaded" &&
        this.stagedDeltaZipPath &&
        rawFs.existsSync(this.stagedDeltaZipPath) &&
        this.stagedDeltaVersion &&
        semverLt(this.state.currentVersion, this.stagedDeltaVersion)
    );
    const hasStagedFull = Boolean(
      this.state.status === "downloaded" &&
        this.stagedFullInstallerPath &&
        rawFs.existsSync(this.stagedFullInstallerPath) &&
        this.stagedFullInstallerVersion &&
        semverLt(this.state.currentVersion, this.stagedFullInstallerVersion)
    );
    if (hasStagedDelta || hasStagedFull) {
      const stagedVer = hasStagedDelta ? this.stagedDeltaVersion : this.stagedFullInstallerVersion;
      const pending = await this.fetchUpdatePolicy().catch(() => null);
      if (this.installing || this.downloadInFlight || !pending || !stagedVer || !semverLt(stagedVer, pending.latest_version)) {
        if (pending?.latest_version === stagedVer && !this.installing) this.reconcilePolicyIntoState(pending);

        return this.getState();
      }
      // Superseded by an even newer release: clear stale staged pointers
      this.stagedDeltaZipPath = null;
      this.stagedDeltaManifestPath = null;
      this.stagedDeltaVersion = null;
      this.stagedFullInstallerPath = null;
      this.stagedFullInstallerVersion = null;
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

    // Never pair an older HQ release with the selected GitHub installer.
    const matching = policy?.latest_version === targetVer ? policy : null;
    const github = gh?.version === targetVer ? gh : null;
    const highlights =
      matching && matching.release_notes.length > 0
        ? matching.release_notes
        : parseNotesToHighlights(github?.notes || null);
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
    const downloadUrl = setupUrl(targetVer);

    this.setState({
      status: "available",
      availableVersion: targetVer,
      releaseTitle: matching?.release_title || github?.title || `CogniTara Studio v${targetVer}`,
      releaseNotes: github?.notes || highlights.map((h) => `[${h.tag.toUpperCase()}] ${h.text}`).join("\n") || null,
      releaseHighlights: highlights,
      forced,
      forceReason,
      minRequiredVersion: policy?.min_desktop_version || null,
      downloadUrl,
      percent: 0,
      patchSizeBytes: null,
      installError: null,
      bytesPerSecond: 0,
      transferred: 0,
      total: 0,
      error: null,
      checkedAt: Date.now(),
    });

    // Probe Tier 1 Delta Patch compatibility FIRST so electron-updater is completely skipped when delta matches!
    const probe = await this.probeDeltaCompatibilityDetailed(targetVer);
    if (this.downloadInFlight || this.installing || this.state.status === "downloaded") return this.getState();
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
    if (this.installing || this.installInProgress || this.state.status === "installing") {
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

    if (!targetVer || !semverLt(this.state.currentVersion, targetVer)) {
      return { ok: false, state: this.getState() };
    }

    // Never re-download if already verified and staged for this exact version!
    if (
      this.state.status === "downloaded" &&
      this.state.availableVersion === targetVer &&
      ((this.stagedDeltaZipPath && rawFs.existsSync(this.stagedDeltaZipPath) && this.stagedDeltaVersion === targetVer) ||
        (this.stagedFullInstallerPath &&
          rawFs.existsSync(this.stagedFullInstallerPath) &&
          this.stagedFullInstallerVersion === targetVer) ||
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

    // Tier 1 (Primary Fast Path): Small ~4 to 7 MB Delta Patch ZIP via parallel Range downloader
    if (process.platform === "win32") {
      const probe = await this.probeDeltaCompatibilityDetailed(targetVer);
      if (this.downloadCancelRequested) return {ok:false, state:this.getState()};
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
          this.stagedFullInstallerPath = null;
          this.stagedFullInstallerVersion = null;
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
              if (rawFs.existsSync(downloaded.path)) rawFs.unlinkSync(downloaded.path);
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
              rawFs.unlinkSync(downloaded.path);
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
              rawFs.unlinkSync(downloaded.path);
            } catch {
              // ignore
            }
            throw new Error(
              "Delta patch checksum verification failed against SHA256SUMS. Please retry."
            );
          }

          rawFs.writeFileSync(destManifest, JSON.stringify(manifest, null, 2), "utf8");
          this.stagedDigest = downloaded.sha256;
          this.stagedManifest = JSON.stringify(manifest);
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
          status: "error",
          autoUpdating: false,
          error: "Could not reach GitHub Releases. Check your connection and retry.",
        });
        return { ok: false, state: this.getState() };
      }
    }

    // Tier 2 (When native runtime ABI genuinely changed): Accelerated parallel multi-connection full update
    if (process.platform === "win32") {
      const updateAssetName = `CogniTara-Studio-Update-${targetVer}-x64.exe`;
      const updateUrl = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/v${targetVer}/${updateAssetName}`;
      const sumsUrl = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/v${targetVer}/SHA256SUMS.txt`;
      const updatesDir = this.getUpdatesDir();
      const destExe = path.join(updatesDir, updateAssetName);

      try {
        this.stagedDeltaZipPath = null;
        this.stagedDeltaManifestPath = null;
        this.stagedDeltaVersion = null;
        this.stagedFullInstallerPath = null;
        this.stagedFullInstallerVersion = null;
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

        const sumsText = await this.fetchTextWithRedirects(sumsUrl);
        if (this.downloadCancelRequested) throw new Error("DOWNLOAD_CANCELED");
        const expectedSha = this.parseExpectedSha256(sumsText, updateAssetName);
        if (!expectedSha) throw new Error("Could not verify the Windows download. Reconnect and retry.");

        let downloadedPath = destExe;
        let downloadedSize = 0;
        let reused = false;

        if (rawFs.existsSync(destExe)) {
          try {
            const st = rawFs.statSync(destExe);
            if (st.size >= 1024 * 1024) {
              const existingSha = await computeFileSha256(destExe);
              if (existingSha === expectedSha) {
                downloadedSize = st.size;
                reused = true;
              }
            }
          } catch {
            // Re-download cleanly
          }
        }

        if (!reused) {
          const downloaded = await this.downloadFileAsset(updateUrl, destExe, 1024 * 1024);
          if (this.downloadCancelRequested) {
            try {
              if (rawFs.existsSync(downloaded.path)) rawFs.unlinkSync(downloaded.path);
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
          if (downloaded.sha256 !== expectedSha) {
            try {
              rawFs.unlinkSync(downloaded.path);
            } catch {
              // ignore
            }
            throw new Error("Full update package failed SHA-256 verification. Please retry.");
          }
          downloadedPath = downloaded.path;
          downloadedSize = downloaded.size;
        }

        this.stagedDigest = expectedSha;
        this.stagedFullInstallerPath = downloadedPath;
        this.stagedFullInstallerVersion = targetVer;
        this.cleanupStaleUpdates([downloadedPath]);
        this.setState({
          status: "downloaded",
          availableVersion: targetVer,
          updateMode: "full",
          patchSizeBytes: downloadedSize,
          transferred: downloadedSize,
          total: downloadedSize,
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
        // Only fall back to electron-updater if direct asset name was not found
        if (msg !== "ASSET_NOT_FOUND") {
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
    }

    // Legacy fallback via electron-updater
    try {
      this.stagedDeltaZipPath = null;
      this.stagedDeltaManifestPath = null;
      this.stagedDeltaVersion = null;
      this.stagedFullInstallerPath = null;
      this.stagedFullInstallerVersion = null;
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
      const cancelToken = new CancellationToken();
      this.activeAutoUpdaterCancel = cancelToken;
      try {
        await autoUpdater.downloadUpdate(cancelToken);
      } finally {
        if (this.activeAutoUpdaterCancel === cancelToken) {
          this.activeAutoUpdaterCancel = null;
        }
      }
      return { ok: true, state: this.getState() };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (this.downloadCancelRequested || /cancel/i.test(msg)) {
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

  public installUpdateNow(): Promise<InstallResult> {
    return this.runInstaller(false);
  }

  public installViaSetup(): Promise<InstallResult> {
    return this.runInstaller(true);
  }

  private async runInstaller(setup: boolean): Promise<InstallResult> {
    if (this.installing) return this.installing;
    if (this.checking) await this.checking;
    if (this.installing) return this.installing;
    if (this.installInProgress || this.downloadInFlight || this.state.status === "downloading") {
      return {ok:false, error:"Wait for the current update operation to finish."};
    }
    const prior = this.state.status;
    this.installing = (async () => {
      let result: InstallResult;
      try {
        result = await (setup ? this.launchSetup() : this.launchUpdate());
      } catch (err) {
        result = {ok:false, error:sanitizeUpdateError(err)};
      }
      if (!result.ok && !result.canceled) {
        let error = result.error || "The update did not start.";
        try {
          await this.callbacks.onInstallFailed?.();
        } catch {
          error += " Reopen Studio to reconnect the exam server.";
        }
        this.installInProgress = false;
        if (this.state.status !== "error") {
          this.setState({status: prior === "downloaded" ? "downloaded" : "error",
            installError:error, installPercent:0, installStage:null, installDetail:null,
            ...(prior === "downloaded" ? {} : {error})});
        }
        return {ok:false,error};
      }
      return result;
    })();
    try { return await this.installing; }
    finally { this.installing = undefined; }
  }

  private async launchUpdate(): Promise<InstallResult> {
    if (this.state.status !== "downloaded") {
      return { ok: false, error: "no_downloaded_update" };
    }

    // Electron verifies its own provider downloads. Re-check files staged by our
    // downloader after any idle period, before stopping the school server.
    const staged = this.stagedDeltaZipPath || this.stagedFullInstallerPath;
    if (staged) {
      this.installInProgress = true;
      try {
        if (!this.stagedDigest || (await computeFileSha256(staged)) !== this.stagedDigest ||
            (this.stagedDeltaZipPath && (!this.stagedDeltaManifestPath ||
              JSON.stringify(JSON.parse(rawFs.readFileSync(this.stagedDeltaManifestPath, "utf8"))) !== this.stagedManifest))) {
          throw new Error("Invalid staged update");
        }
      } catch {
        this.stagedDeltaZipPath = this.stagedDeltaManifestPath = this.stagedDeltaVersion = null;
        this.stagedFullInstallerPath = this.stagedFullInstallerVersion = null;
        const error = "Update files changed or are missing. Download the update again.";
        this.setState({ status: "error", error });
        return { ok: false, error };
      } finally {
        this.installInProgress = false;
      }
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
      this.stagedDeltaVersion ||
      this.stagedFullInstallerVersion ||
      this.state.availableVersion ||
      this.state.currentVersion;
    const fromVer = this.state.currentVersion;
    const isDelta = Boolean(
      process.platform === "win32" &&
        this.stagedDeltaZipPath &&
        this.stagedDeltaManifestPath &&
        rawFs.existsSync(this.stagedDeltaZipPath) &&
        rawFs.existsSync(this.stagedDeltaManifestPath)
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
      installStage: "Checking exams and making a safety backup…",
      installDetail: "Installation waits until all exams are finished.",
    });
    await this.callbacks.onShutdownServicesForInstall();

    this.setState({
      status: "installing",
      installPercent: 28,
      installStage: "Exam records safely saved",
      installDetail: `Data in ${dataDir} stays untouched`,
    });
    await sleep(180);

    // Tier 1: Zero-shell in-process ZIP extraction (via original-fs) + SHA-256 verification + native Rust swap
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

      const noWatcherSentinel = `${resultFilePath}.no-watcher`;
      for (const stale of [readyFilePath, resultFilePath, elevateResultPath, noWatcherSentinel]) {
        try {
          if (rawFs.existsSync(stale)) rawFs.unlinkSync(stale);
        } catch {
          // ignore
        }
      }

      try {
        // 3. Extract verified ZIP in-process via Node zlib + original-fs (never intercepted by Electron ASAR!)
        this.setState({
          status: "installing",
          installPercent: 35,
          installStage: "Extracting update package…",
          installDetail: `Unpacking v${targetVer} delta files${sizeText ? ` (${sizeText})` : ""}`,
        });
        await this.extractZipToStageDir(zipPath, stageDir);

        // 4. Verify SHA-256 of EVERY file in patch-manifest.json with live ring progress (48% -> 80%)
        const manifest = JSON.parse(
          rawFs.readFileSync(manifestPath, "utf8")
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
          if (!rawFs.existsSync(stagedFile)) {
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
          perMachine: this.isPerMachineInstallDir(installDir),
          readyFilePath,
          resultFilePath,
          elevateResultPath,
          logPath,
          skipRelaunch,
          relaunchDelegated: delegateRelaunchToUserSession,
        };
        rawFs.writeFileSync(jobFilePath, JSON.stringify(jobPayload, null, 2), "utf8");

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
          const watcherStarted = this.spawnRelaunchWatcher(runnerExe, jobFilePath);
          if (!watcherStarted) {
            try {
              rawFs.writeFileSync(noWatcherSentinel, "fallback", "utf8");
            } catch {
              // ignore
            }
          }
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
          rawFs.rmSync(stageDir, { recursive: true, force: true });
        } catch {
          // ignore
        }
        try {
          if (rawFs.existsSync(readyFilePath)) rawFs.unlinkSync(readyFilePath);
        } catch {
          // ignore
        }
        try {
          if (rawFs.existsSync(this.getPendingCompletionMarkerPath())) {
            rawFs.unlinkSync(this.getPendingCompletionMarkerPath());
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

    // Tier 2: Full runtime update via native Rust helper (handles both direct parallel-downloaded installer & electron-updater cache)
    const directWriteFull = this.canWriteToInstallDir(installDir);
    const fullInstallerPath: string | null =
      (this.stagedFullInstallerPath && rawFs.existsSync(this.stagedFullInstallerPath)
        ? this.stagedFullInstallerPath
        : null) ||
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
      fullInstallerPath &&
      rawFs.existsSync(fullInstallerPath) &&
      (!directWriteFull || Boolean(this.stagedFullInstallerPath))
    ) {
      const workDir = this.resolveDeltaWorkDir(dataDir);
      const jobFilePath = path.join(workDir, "full-update-job.json");
      const readyFilePath = path.join(workDir, "full-update-ready.txt");
      const resultFilePath = path.join(workDir, "full-update-result.json");
      const elevateResultPath = path.join(workDir, "full-elevate-result.json");
      const logPath = path.join(workDir, "full_update.log");
      const noWatcherSentinelFull = `${resultFilePath}.no-watcher`;

      for (const stale of [readyFilePath, resultFilePath, elevateResultPath, noWatcherSentinelFull]) {
        try {
          if (rawFs.existsSync(stale)) rawFs.unlinkSync(stale);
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
        const delegateRelaunch = !directWriteFull && !skipRelaunch;

        rawFs.writeFileSync(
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
              perMachine: this.isPerMachineInstallDir(installDir),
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

        if (!directWriteFull) {
          this.setState({
            status: "installing",
            installPercent: 84,
            installStage: "Waiting for administrator approval…",
            installDetail: "Click Yes on the Windows prompt to install the full update",
            requiresElevation: true,
          });
          await sleep(140);
          await this.launchElevatedNativeJob(runnerExe, jobFilePath, elevateResultPath);
        } else {
          this.setState({
            status: "installing",
            installPercent: 86,
            installStage: "Launching update installer…",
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
          const watcherStarted = this.spawnRelaunchWatcher(runnerExe, jobFilePath);
          if (!watcherStarted) {
            try {
              rawFs.writeFileSync(noWatcherSentinelFull, "fallback", "utf8");
            } catch {
              // ignore
            }
          }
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
          if (rawFs.existsSync(readyFilePath)) rawFs.unlinkSync(readyFilePath);
        } catch {
          // ignore
        }
        try {
          if (rawFs.existsSync(this.getPendingCompletionMarkerPath())) {
            rawFs.unlinkSync(this.getPendingCompletionMarkerPath());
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
   * installer via our parallel multi-connection downloader, verifies SHA-256 when
   * `SHA256SUMS.txt` is available, saves exam records & stops the LAN server, and
   * opens the Setup wizard directly via Electron's native C++ `shell.openPath(...)`.
   */
  private async launchSetup(): Promise<InstallResult> {
    if (this.installInProgress) {
      return { ok: true };
    }
    const targetVer = (
      this.state.availableVersion ||
      this.stagedDeltaVersion ||
      this.stagedFullInstallerVersion ||
      this.policy?.latest_version ||
      ""
    )
      .replace(/^v/i, "")
      .trim();

    if (!targetVer || !semverLt(this.state.currentVersion, targetVer)) {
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
    const directSetupUrl = setupUrl(targetVer);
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
      if (!expectedSha) throw new Error("Could not verify the Windows download. Reconnect and retry.");

      let needDownload = true;
      if (rawFs.existsSync(destSetup)) {
        const st = rawFs.statSync(destSetup);
        if (st.size >= 64 * 1024) {
          needDownload = (await computeFileSha256(destSetup)) !== expectedSha;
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
        if (dl.sha256 !== expectedSha) {
          try {
            rawFs.unlinkSync(dl.path);
          } catch {
            // ignore
          }
          throw new Error("Downloaded Setup installer failed SHA-256 verification. Please retry.");
        }
      }

      this.setState({
        status: "installing",
        installPercent: 85,
        installStage: "Checking exams and making a safety backup…",
        installDetail: "Saving exam records before launching Setup",
      });
      await this.callbacks.onShutdownServicesForInstall();

      this.writePendingCompletionMarker({
        fromVersion: this.state.currentVersion,
        toVersion: targetVer,
        installDir,
        dataDir,
        updateMode: "full",
        patchSizeBytes: rawFs.statSync(destSetup).size,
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
      try {
        if (rawFs.existsSync(this.getPendingCompletionMarkerPath())) {
          rawFs.unlinkSync(this.getPendingCompletionMarkerPath());
        }
      } catch {
        // ignore
      }
      const msg = sanitizeUpdateError(err);
      this.installInProgress = false;
      const hasStagedUpdate = Boolean(
        this.stagedDeltaZipPath ||
          this.stagedFullInstallerPath ||
          this.autoUpdaterDownloadedVersion
      );
      this.setState({
        status: hasStagedUpdate ? "downloaded" : "available",
        installPercent: 0,
        installStage: null,
        installDetail: null,
        installError: msg,
      });
      return { ok: false, error: msg };
    }
  }

  private async downloadFileWithInstallProgress(
    downloadUrl: string,
    destPath: string,
    targetVer: string,
    startPct: number,
    endPct: number,
    minBytes = 64 * 1024
  ): Promise<{ path: string; sha256: string; size: number }> {
    const abortCtrl = new AbortController();
    this.activeDownloadAbort = abortCtrl;
    try {
      const res = await fastDownloadFile({
        url: downloadUrl,
        destPath,
        userAgent: `CogniTara-Studio-Updater/${this.state.currentVersion}`,
        minBytes,
        signal: abortCtrl.signal,
        onProgress: (prog) => {
          const frac = prog.total > 0 ? Math.min(1, prog.transferred / prog.total) : 0.4;
          const mappedPct = Math.round(startPct + frac * (endPct - startPct));
          const speedTxt = prog.bytesPerSecond > 0 ? ` · ${fmtSizeShort(prog.bytesPerSecond)}/s` : "";
          const detail =
            prog.total > 0
              ? `${fmtSizeShort(prog.transferred)} / ${fmtSizeShort(prog.total)}${speedTxt}`
              : `${fmtSizeShort(prog.transferred)} downloaded${speedTxt}`;
          this.setState({
            status: "installing",
            installPercent: mappedPct,
            installStage: `Downloading Setup v${targetVer}…`,
            installDetail: detail,
          });
        },
      });
      return { path: res.path, sha256: res.sha256, size: res.size };
    } finally {
      if (this.activeDownloadAbort === abortCtrl) {
        this.activeDownloadAbort = null;
      }
    }
  }
}
