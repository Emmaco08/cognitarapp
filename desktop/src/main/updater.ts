/**
 * CogniTara Studio: Single-Flight Differential In-App Auto-Updater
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
 * 2. Real installation progress & portrait Installation Card UI:
 *    - Emits live `"installing"` progress milestones (0% -> 95%) while stopping the
 *      LAN exam server, extracting the delta ZIP to %TEMP%, verifying every single
 *      file's SHA-256 checksum, backing up existing files, and launching the atomic
 *      in-place swap script (with safe UTF-16LE Base64 elevation for Program Files).
 *    - Persists `pending-update-complete.json` so on relaunch Studio presents the
 *      finish celebration card confirming the version upgrade and preserved exam data.
 */

import { app, shell } from "electron";
import { autoUpdater, ProgressInfo, UpdateInfo } from "electron-updater";
import { execFile, spawn } from "child_process";
import * as crypto from "crypto";
import * as fs from "fs";
import * as http from "http";
import * as https from "https";
import * as os from "os";
import * as path from "path";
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

function psSingleQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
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

  public consumeRecentUpdateCompletion(): RecentUpdateCompletionInfo | null {
    const markerPath = this.getPendingCompletionMarkerPath();
    if (!fs.existsSync(markerPath)) return null;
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

  private extractZipToStageDir(zipPath: string, stageDir: string): Promise<void> {
    return new Promise((resolve, reject) => {
      fs.mkdirSync(stageDir, { recursive: true });
      const cmd = [
        "Add-Type -AssemblyName System.IO.Compression.FileSystem;",
        `[System.IO.Compression.ZipFile]::ExtractToDirectory(${psSingleQuote(zipPath)}, ${psSingleQuote(stageDir)});`,
      ].join(" ");
      const encoded = Buffer.from(cmd, "utf16le").toString("base64");
      execFile(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-EncodedCommand", encoded],
        { windowsHide: true, timeout: 60_000 },
        (err, _stdout, stderr) => {
          if (err) {
            return reject(new Error(stderr?.trim() || err.message || "Failed to extract update package."));
          }
          resolve();
        }
      );
    });
  }

  private writeDeltaApplyScript(scriptPath: string): void {
    const psScript = [
      "param(",
      "  [Parameter(Mandatory=$true)][int]$ParentPid,",
      "  [Parameter(Mandatory=$true)][string]$InstallDir,",
      "  [Parameter(Mandatory=$true)][string]$ZipPath,",
      "  [Parameter(Mandatory=$true)][string]$ManifestPath,",
      "  [Parameter(Mandatory=$true)][string]$AppExe,",
      "  [Parameter(Mandatory=$true)][string]$TargetVersion,",
      "  [Parameter(Mandatory=$true)][string]$LogPath,",
      "  [string]$PreStagedDir = ''",
      ")",
      "$ErrorActionPreference = 'Stop'",
      "Add-Type -AssemblyName System.IO.Compression.FileSystem",
      "function Write-Log([string]$msg) {",
      "  $ts = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')",
      "  Add-Content -Path $LogPath -Value \"[$ts] $msg\" -ErrorAction SilentlyContinue",
      "}",
      "function Relaunch-App {",
      "  try {",
      "    if (Test-Path $AppExe) {",
      "      Start-Process -FilePath $AppExe -ArgumentList '--updated' -WorkingDirectory $InstallDir | Out-Null",
      "    }",
      "  } catch {",
      "    Write-Log \"Relaunch error: $($_.Exception.Message)\"",
      "  }",
      "}",
      "Write-Log \"Starting delta update to v$TargetVersion in $InstallDir\"",
      "# Safety guard: refuse to run if $InstallDir was truncated to C:\\Program or lacks CogniTara Studio.exe",
      "$trimmedInstall = $InstallDir.TrimEnd('\\')",
      "if ($trimmedInstall -match '^[A-Za-z]:\\\\Program$' -or -not (Test-Path (Join-Path $trimmedInstall 'CogniTara Studio.exe'))) {",
      "  Write-Log \"ABORT: Refusing unsafe InstallDir '$InstallDir' (missing CogniTara Studio.exe).\"",
      "  Relaunch-App",
      "  exit 1",
      "}",
      "# 1. Wait for Electron main process to exit cleanly",
      "$deadline = (Get-Date).AddSeconds(20)",
      "while ((Get-Date) -lt $deadline) {",
      "  if (-not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) { break }",
      "  Start-Sleep -Milliseconds 150",
      "}",
      "Start-Sleep -Milliseconds 250",
      "# Stop any stray cognitara-engine.exe inside $InstallDir so files are never locked",
      "$normInstall = $InstallDir.TrimEnd('\\').ToLowerInvariant()",
      "Get-Process -Name 'cognitara-engine' -ErrorAction SilentlyContinue | ForEach-Object {",
      "  try {",
      "    $p = $_.Path",
      "    if ($p -and $p.ToLowerInvariant().StartsWith($normInstall)) {",
      "      Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue",
      "    }",
      "  } catch {}",
      "}",
      "Start-Sleep -Milliseconds 200",
      "$manifest = Get-Content -Path $ManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json",
      "$usingPreStage = ($PreStagedDir -and (Test-Path $PreStagedDir -PathType Container))",
      "$stageDir = if ($usingPreStage) { $PreStagedDir } else { Join-Path ([System.IO.Path]::GetTempPath()) (\"ct-delta-stage-\" + [Guid]::NewGuid().ToString('N')) }",
      "$backupDir = Join-Path ([System.IO.Path]::GetTempPath()) (\"ct-delta-backup-\" + [Guid]::NewGuid().ToString('N'))",
      "try {",
      "  if (-not $usingPreStage) {",
      "    New-Item -ItemType Directory -Path $stageDir -Force | Out-Null",
      "    [System.IO.Compression.ZipFile]::ExtractToDirectory($ZipPath, $stageDir)",
      "  }",
      "  New-Item -ItemType Directory -Path $backupDir -Force | Out-Null",
      "  # 2. Verify every staged file exists (and hash if not pre-verified)",
      "  $expectedRel = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)",
      "  foreach ($f in $manifest.files) {",
      "    $relWin = ($f.path -replace '/', '\\')",
      "    [void]$expectedRel.Add($relWin)",
      "    $stagedFile = Join-Path $stageDir $relWin",
      "    if (-not (Test-Path $stagedFile)) { throw \"Missing staged file: $($f.path)\" }",
      "    if (-not $usingPreStage) {",
      "      $actual = (Get-FileHash -Path $stagedFile -Algorithm SHA256).Hash.ToLowerInvariant()",
      "      if ($actual -ne $f.sha256.ToLowerInvariant()) {",
      "        throw \"Checksum mismatch for $($f.path)\"",
      "      }",
      "    }",
      "  }",
      "  Write-Log \"Verified $($manifest.files.Count) delta files cleanly (preStaged=$usingPreStage).\"",
      "  # 3. Backup existing targets for atomic rollback on failure",
      "  $backupTargets = @('resources\\app.asar', 'resources\\runtime-fingerprint.json', 'resources\\engine\\cognitara_app.zip')",
      "  foreach ($md in $manifest.managed_dirs) { $backupTargets += ($md -replace '/', '\\') }",
      "  foreach ($rel in $backupTargets) {",
      "    $src = Join-Path $InstallDir $rel",
      "    if (Test-Path $src) {",
      "      $dst = Join-Path $backupDir $rel",
      "      $dstParent = Split-Path -Parent $dst",
      "      if (-not (Test-Path $dstParent)) { New-Item -ItemType Directory -Path $dstParent -Force | Out-Null }",
      "      Copy-Item -Path $src -Destination $dst -Recurse -Force",
      "    }",
      "  }",
      "  # 4. Copy verified delta files into $InstallDir with retry for AV locks",
      "  foreach ($f in $manifest.files) {",
      "    $relWin = ($f.path -replace '/', '\\')",
      "    $src = Join-Path $stageDir $relWin",
      "    $dst = Join-Path $InstallDir $relWin",
      "    $dstParent = Split-Path -Parent $dst",
      "    if (-not (Test-Path $dstParent)) { New-Item -ItemType Directory -Path $dstParent -Force | Out-Null }",
      "    for ($attempt = 1; $attempt -le 6; $attempt++) {",
      "      try {",
      "        Copy-Item -Path $src -Destination $dst -Force",
      "        break",
      "      } catch {",
      "        if ($attempt -eq 6) { throw }",
      "        Start-Sleep -Milliseconds 350",
      "      }",
      "    }",
      "  }",
      "  # 5. Remove stale files inside managed_dirs (templates, static)",
      "  foreach ($md in $manifest.managed_dirs) {",
      "    $mdWin = ($md -replace '/', '\\')",
      "    $absDir = Join-Path $InstallDir $mdWin",
      "    if (Test-Path $absDir) {",
      "      Get-ChildItem -Path $absDir -File -Recurse -ErrorAction SilentlyContinue | ForEach-Object {",
      "        $relItem = $_.FullName.Substring($InstallDir.TrimEnd('\\').Length + 1)",
      "        if (-not $expectedRel.Contains($relItem)) {",
      "          Remove-Item -Path $_.FullName -Force -ErrorAction SilentlyContinue",
      "        }",
      "      }",
      "    }",
      "  }",
      "  # 6. Best-effort sync of Windows Uninstall DisplayVersion",
      "  foreach ($regRoot in @('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall')) {",
      "    try {",
      "      Get-ChildItem $regRoot -ErrorAction SilentlyContinue | ForEach-Object {",
      "        $props = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue",
      "        if ($props.DisplayName -and $props.DisplayName.StartsWith('CogniTara Studio')) {",
      "          Set-ItemProperty -Path $_.PSPath -Name 'DisplayVersion' -Value $TargetVersion -ErrorAction SilentlyContinue",
      "        }",
      "      }",
      "    } catch {}",
      "  }",
      "  # 7. Self-heal stray C:\\Program created by v2.10.0 space-splitting bug (strictly CogniTara-only)",
      "  try {",
      "    $strayProg = 'C:\\Program'",
      "    if ((Test-Path $strayProg -PathType Container) -and ((Test-Path 'C:\\Program\\resources\\runtime-fingerprint.json') -or (Test-Path 'C:\\Program\\resources\\engine\\cognitara_app.zip'))) {",
      "      Remove-Item -Path 'C:\\Program\\resources\\app.asar','C:\\Program\\resources\\runtime-fingerprint.json','C:\\Program\\resources\\engine\\cognitara_app.zip' -Force -ErrorAction SilentlyContinue",
      "      Remove-Item -Path 'C:\\Program\\resources\\engine\\_internal\\templates','C:\\Program\\resources\\engine\\_internal\\static' -Recurse -Force -ErrorAction SilentlyContinue",
      "      foreach ($d in @('C:\\Program\\resources\\engine\\_internal','C:\\Program\\resources\\engine','C:\\Program\\resources','C:\\Program')) {",
      "        if ((Test-Path $d -PathType Container) -and (@(Get-ChildItem -Path $d -Force -ErrorAction SilentlyContinue).Count -eq 0)) {",
      "          Remove-Item -Path $d -Force -ErrorAction SilentlyContinue",
      "        }",
      "      }",
      "    }",
      "  } catch {}",
      "  Write-Log \"Delta update v$TargetVersion applied cleanly. Relaunching Studio.\"",
      "  Remove-Item -Path $ZipPath -Force -ErrorAction SilentlyContinue",
      "  Remove-Item -Path $ManifestPath -Force -ErrorAction SilentlyContinue",
      "} catch {",
      "  Write-Log \"ERROR applying delta update: $($_.Exception.Message). Rolling back.\"",
      "  try {",
      "    if (Test-Path $backupDir) {",
      "      Get-ChildItem -Path $backupDir -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object {",
      "        $relBack = $_.FullName.Substring($backupDir.TrimEnd('\\').Length + 1)",
      "        $restoreDst = Join-Path $InstallDir $relBack",
      "        $rp = Split-Path -Parent $restoreDst",
      "        if (-not (Test-Path $rp)) { New-Item -ItemType Directory -Path $rp -Force | Out-Null }",
      "        Copy-Item -Path $_.FullName -Destination $restoreDst -Force -ErrorAction SilentlyContinue",
      "      }",
      "    }",
      "  } catch {}",
      "} finally {",
      "  Remove-Item -Path $stageDir -Recurse -Force -ErrorAction SilentlyContinue",
      "  Remove-Item -Path $backupDir -Recurse -Force -ErrorAction SilentlyContinue",
      "  Relaunch-App",
      "}",
      "",
    ].join("\r\n");

    fs.writeFileSync(scriptPath, psScript, "utf8");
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

    // If a verified delta update is already staged for a newer version, preserve it!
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

    // 1. Immediately present the beloved Portrait Installation Card UI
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
    await sleep(240);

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
    await sleep(200);

    // Tier 1: Delta Patch pre-staged extraction + per-file SHA-256 verification + atomic swap
    if (isDelta && this.stagedDeltaZipPath && this.stagedDeltaManifestPath) {
      const updatesDir = this.getUpdatesDir();
      const scriptPath = path.join(updatesDir, "apply_delta_patch.ps1");
      const logPath = path.join(updatesDir, "delta_update.log");
      const appExe = process.execPath;
      const zipPath = this.stagedDeltaZipPath;
      const manifestPath = this.stagedDeltaManifestPath;
      const stageDir = path.join(
        os.tmpdir(),
        `ct-delta-stage-${crypto.randomBytes(6).toString("hex")}`
      );

      try {
        // 3. Extract verified ZIP into temp staging folder (never needs elevation)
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
          const relWin = entry.path.replace(/\//g, path.sep);
          const stagedFile = path.join(stageDir, relWin);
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

        // 5. Write completion marker so relaunched Studio displays the Finish Celebration Card
        this.writePendingCompletionMarker({
          fromVersion: fromVer,
          toVersion: targetVer,
          installDir,
          dataDir,
          updateMode: "delta",
          patchSizeBytes: patchSize,
          completedAt: Date.now(),
        });

        this.writeDeltaApplyScript(scriptPath);
        const directWrite = this.canWriteToInstallDir(installDir);

        if (!directWrite) {
          this.setState({
            status: "installing",
            installPercent: 86,
            installStage: "Waiting for administrator approval…",
            installDetail: "Click Yes on the Windows prompt to finish updating",
            requiresElevation: true,
          });
        } else {
          this.setState({
            status: "installing",
            installPercent: 88,
            installStage: "Applying updated files…",
            installDetail: `Installing to ${installDir}`,
            requiresElevation: false,
          });
        }

        await sleep(240);

        if (directWrite) {
          const child = spawn(
            "powershell.exe",
            [
              "-NoProfile",
              "-NonInteractive",
              "-ExecutionPolicy",
              "Bypass",
              "-WindowStyle",
              "Hidden",
              "-File",
              scriptPath,
              "-ParentPid",
              String(process.pid),
              "-InstallDir",
              installDir,
              "-ZipPath",
              zipPath,
              "-ManifestPath",
              manifestPath,
              "-AppExe",
              appExe,
              "-TargetVersion",
              targetVer,
              "-LogPath",
              logPath,
              "-PreStagedDir",
              stageDir,
            ],
            {
              detached: true,
              stdio: "ignore",
              windowsHide: true,
            }
          );
          child.unref();
        } else {
          // Program Files install: nested Base64 UTF-16LE -EncodedCommand avoids PowerShell
          // space-splitting "C:\Program Files\CogniTara Studio" into "C:\Program".
          const innerCommand = [
            "&",
            psSingleQuote(scriptPath),
            "-ParentPid",
            String(process.pid),
            "-InstallDir",
            psSingleQuote(installDir),
            "-ZipPath",
            psSingleQuote(zipPath),
            "-ManifestPath",
            psSingleQuote(manifestPath),
            "-AppExe",
            psSingleQuote(appExe),
            "-TargetVersion",
            psSingleQuote(targetVer),
            "-LogPath",
            psSingleQuote(logPath),
            "-PreStagedDir",
            psSingleQuote(stageDir),
          ].join(" ");
          const innerEncoded = Buffer.from(innerCommand, "utf16le").toString("base64");
          const elevateCmd = `Start-Process -FilePath 'powershell.exe' -Verb RunAs -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-EncodedCommand','${innerEncoded}'`;
          const outerEncoded = Buffer.from(elevateCmd, "utf16le").toString("base64");
          const child = spawn(
            "powershell.exe",
            ["-NoProfile", "-WindowStyle", "Hidden", "-EncodedCommand", outerEncoded],
            {
              detached: true,
              stdio: "ignore",
              windowsHide: true,
            }
          );
          child.unref();
        }

        this.setState({
          status: "installing",
          installPercent: 95,
          installStage: "Relaunching CogniTara Studio…",
          installDetail: `Starting version ${targetVer}`,
        });

        setTimeout(() => {
          app.exit(0);
        }, 420);
        return { ok: true };
      } catch (err) {
        try {
          fs.rmSync(stageDir, { recursive: true, force: true });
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
        const msg = err instanceof Error ? err.message : String(err);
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

    // Tier 2: Full runtime update via electron-updater
    this.writePendingCompletionMarker({
      fromVersion: fromVer,
      toVersion: targetVer,
      installDir,
      dataDir,
      updateMode: "full",
      patchSizeBytes: patchSize,
      completedAt: Date.now(),
    });

    this.setState({
      status: "installing",
      installPercent: 60,
      installStage: "Preparing runtime update…",
      installDetail: `Updating CogniTara Studio to v${targetVer}`,
    });
    await sleep(320);

    this.setState({
      status: "installing",
      installPercent: 90,
      installStage: "Applying update & relaunching…",
      installDetail: "CogniTara Studio will reopen automatically",
    });

    setTimeout(() => {
      autoUpdater.quitAndInstall(true, true);
    }, 450);
    return { ok: true };
  }
}
