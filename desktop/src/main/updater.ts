/**
 * CogniTara Studio: Small Differential In-App Auto-Updater
 *
 * Updates CogniTara Studio like a normal desktop app without re-downloading the
 * entire ~116 MB Electron + Python native installer:
 *
 * 1. Primary Fast Path (Delta Patch, ~4 to 7 MB):
 *    Fetches `patch-manifest.json` from GitHub Releases and verifies that the local
 *    `resources/runtime-fingerprint.json` matches the release's Electron + Python ABI.
 *    Downloads ONLY `CogniTara-Studio-Patch-<ver>-x64.zip` (app.asar + compiled
 *    cognitara_app.zip + templates + static), verifies SHA-256 against both the
 *    manifest and `SHA256SUMS.txt`, safely stops the local LAN exam server, swaps
 *    files in-place with automatic rollback protection, and relaunches Studio silently.
 *
 * 2. Secondary Path (Silent Blockmap Differential via electron-updater):
 *    Whenever the native Electron/Python runtime ABI changes (or when upgrading from
 *    a legacy pre-delta build), uses `electron-updater` with `.blockmap` HTTP Range
 *    differential downloading and runs `autoUpdater.quitAndInstall(true, true)` so the
 *    update still applies silently in-place without launching a setup wizard.
 */

import { app, shell } from "electron";
import { autoUpdater, ProgressInfo, UpdateInfo } from "electron-updater";
import { spawn } from "child_process";
import * as crypto from "crypto";
import * as fs from "fs";
import * as http from "http";
import * as https from "https";
import * as path from "path";
import { DesktopReleaseNoteItem, UpdatePolicyInfo, UpdateStatusState } from "./types";

const GITHUB_OWNER = "Emmaco08";
const GITHUB_REPO = "cognitarapp";

interface RuntimeFingerprintMeta {
  runtime_fingerprint: string;
  electron_version?: string;
  engine_runtime_abi?: string;
  app_version?: string;
}

interface DeltaPatchManifest {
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

export interface UpdaterCallbacks {
  onStatusChanged: (state: UpdateStatusState) => void;
  onBeforeQuitAndInstall: () => Promise<boolean>;
  getAutoUpdateEnabled: () => boolean;
  getCloudUrl: () => string;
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
  private cachedManifestByVersion = new Map<string, DeltaPatchManifest | null>();
  private activeDownloadReq: http.ClientRequest | null = null;
  private autoDownloadTriggeredForVersion: string | null = null;
  private autoUpdaterUpdateAvailable = false;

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

  public isForceUpdateBlocking(): boolean {
    if (!this.state.forced) return false;
    const target = this.state.availableVersion || this.state.minRequiredVersion;
    if (!target) return false;
    return semverLt(this.state.currentVersion, target);
  }

  public syncAutoUpdateSetting(): void {
    const enabled = this.callbacks.getAutoUpdateEnabled();
    this.setState({ autoUpdateEnabled: enabled });
    if (
      enabled &&
      app.isPackaged &&
      this.state.status === "available" &&
      this.state.availableVersion &&
      this.autoDownloadTriggeredForVersion !== this.state.availableVersion
    ) {
      this.autoDownloadTriggeredForVersion = this.state.availableVersion;
      this.setState({ autoUpdating: true });
      this.downloadUpdate().catch(() => {});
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

  private readLocalRuntimeFingerprint(): RuntimeFingerprintMeta | null {
    try {
      const fpPath = path.join(process.resourcesPath, "runtime-fingerprint.json");
      if (!fs.existsSync(fpPath)) return null;
      const parsed = JSON.parse(fs.readFileSync(fpPath, "utf8"));
      if (parsed && typeof parsed.runtime_fingerprint === "string" && parsed.runtime_fingerprint.trim()) {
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
      const keepSet = new Set(keepPaths.filter(Boolean).map((p) => path.resolve(p).toLowerCase()));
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

  private fetchTextWithRedirects(urlStr: string, maxHops = 6, maxBytes = 1_500_000): Promise<string | null> {
    return new Promise((resolve) => {
      const visit = (currentUrl: string, hops: number) => {
        if (hops <= 0) return resolve(null);
        let parsed: URL;
        try {
          parsed = new URL(currentUrl);
        } catch {
          return resolve(null);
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
              return resolve(null);
            }
            let body = "";
            res.setEncoding("utf8");
            res.on("data", (chunk) => {
              body += chunk;
              if (body.length > maxBytes) {
                req.destroy();
                resolve(null);
              }
            });
            res.on("end", () => resolve(body));
            res.on("error", () => resolve(null));
          }
        );
        req.on("timeout", () => {
          req.destroy();
          resolve(null);
        });
        req.on("error", () => resolve(null));
      };
      visit(urlStr, maxHops);
    });
  }

  private async fetchDeltaManifest(version: string): Promise<DeltaPatchManifest | null> {
    const cleanVer = version.replace(/^v/i, "").trim();
    if (!cleanVer) return null;
    const cached = this.cachedManifestByVersion.get(cleanVer);
    if (cached) {
      return cached;
    }
    const url = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/v${cleanVer}/patch-manifest.json`;
    const raw = await this.fetchTextWithRedirects(url, 6, 2_000_000);
    if (!raw) {
      return null;
    }
    try {
      const parsed = JSON.parse(raw) as DeltaPatchManifest;
      if (
        !parsed ||
        typeof parsed.runtime_fingerprint !== "string" ||
        typeof parsed.patch_filename !== "string" ||
        typeof parsed.patch_sha256 !== "string" ||
        !Array.isArray(parsed.files) ||
        parsed.files.length === 0
      ) {
        return null;
      }
      this.cachedManifestByVersion.set(cleanVer, parsed);
      return parsed;
    } catch {
      return null;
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
        htmlUrl: String(parsed?.html_url || `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/tag/v${tag}`),
      };
    } catch {
      return null;
    }
  }

  private async probeDeltaCompatibility(version: string): Promise<DeltaPatchManifest | null> {
    if (process.platform !== "win32" || !app.isPackaged) return null;
    const localFp = this.readLocalRuntimeFingerprint();
    if (!localFp) return null;
    const manifest = await this.fetchDeltaManifest(version);
    if (!manifest) return null;
    if (manifest.runtime_fingerprint !== localFp.runtime_fingerprint) {
      return null;
    }
    return manifest;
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
                rawTag === "new" || rawTag === "fixed" || rawTag === "improved" ? rawTag : "improved";
              return {
                tag,
                text: String(x.text).trim(),
              };
            })
        : [];
      const info: UpdatePolicyInfo = {
        latest_version: String(parsed.latest_version || this.state.currentVersion).replace(/^v/i, ""),
        min_desktop_version: String(parsed.min_desktop_version || "2.0.0").replace(/^v/i, ""),
        force_update: Boolean(parsed.force_update),
        update_message: String(parsed.update_message || parsed.force_message || ""),
        release_title: String(parsed.release_title || `CogniTara Studio ${parsed.latest_version || ""}`),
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
    const belowMin = Boolean(policy.min_desktop_version && semverLt(cur, policy.min_desktop_version));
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
      const alreadyActive = this.state.status === "downloading" || this.state.status === "downloaded";
      this.setState({
        status: alreadyActive ? this.state.status : "available",
        availableVersion: targetVer,
        releaseTitle: policy.release_title || this.state.releaseTitle || `CogniTara Studio v${targetVer}`,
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

      // Best-effort probe of delta patch size so UI displays the small download size immediately
      this.probeDeltaCompatibility(targetVer)
        .then((manifest) => {
          if (manifest && this.state.availableVersion === targetVer && this.state.status !== "downloaded") {
            this.setState({
              updateMode: "delta",
              patchSizeBytes: manifest.patch_size_bytes,
            });
          }
        })
        .catch(() => {});

      const autoOn = this.callbacks.getAutoUpdateEnabled();
      if (
        !alreadyActive &&
        app.isPackaged &&
        autoOn &&
        !forced &&
        this.autoDownloadTriggeredForVersion !== targetVer
      ) {
        this.autoDownloadTriggeredForVersion = targetVer;
        this.setState({ autoUpdating: true });
        this.downloadUpdate().catch(() => {});
      }
    } else {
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

            const failAndClean = (err: Error) => {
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
              transferred += chunk.length;
              hash.update(chunk);
              const now = Date.now();
              if (now - lastEmit >= 140 || (total > 0 && transferred >= total)) {
                const elapsedSec = Math.max(0.05, (now - lastTick) / 1000);
                const bytesPerSecond = Math.round((transferred - lastBytes) / elapsedSec);
                const percent =
                  total > 0 ? Math.max(0, Math.min(99.5, Math.round((transferred / total) * 1000) / 10)) : 0;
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
              this.activeDownloadReq = null;
              out.close(() => {
                try {
                  const stat = fs.statSync(partPath);
                  if (stat.size < minBytes) {
                    fs.unlinkSync(partPath);
                    return reject(new Error("Downloaded update package is incomplete."));
                  }
                  const sha256 = hash.digest("hex").toLowerCase();
                  if (fs.existsSync(destPath)) {
                    fs.unlinkSync(destPath);
                  }
                  fs.renameSync(partPath, destPath);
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

  private writeDeltaApplyScript(scriptPath: string): void {
    const psScript = [
      "param(",
      "  [Parameter(Mandatory=$true)][int]$ParentPid,",
      "  [Parameter(Mandatory=$true)][string]$InstallDir,",
      "  [Parameter(Mandatory=$true)][string]$ZipPath,",
      "  [Parameter(Mandatory=$true)][string]$ManifestPath,",
      "  [Parameter(Mandatory=$true)][string]$AppExe,",
      "  [Parameter(Mandatory=$true)][string]$TargetVersion,",
      "  [Parameter(Mandatory=$true)][string]$LogPath",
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
      "  Start-Sleep -Milliseconds 200",
      "}",
      "Start-Sleep -Milliseconds 300",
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
      "Start-Sleep -Milliseconds 250",
      "$manifest = Get-Content -Path $ManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json",
      "$stageDir = Join-Path ([System.IO.Path]::GetTempPath()) (\"ct-delta-stage-\" + [Guid]::NewGuid().ToString('N'))",
      "$backupDir = Join-Path ([System.IO.Path]::GetTempPath()) (\"ct-delta-backup-\" + [Guid]::NewGuid().ToString('N'))",
      "try {",
      "  New-Item -ItemType Directory -Path $stageDir -Force | Out-Null",
      "  New-Item -ItemType Directory -Path $backupDir -Force | Out-Null",
      "  [System.IO.Compression.ZipFile]::ExtractToDirectory($ZipPath, $stageDir)",
      "  # 2. Verify SHA-256 of EVERY staged file before modifying $InstallDir",
      "  $expectedRel = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)",
      "  foreach ($f in $manifest.files) {",
      "    $relWin = ($f.path -replace '/', '\\')",
      "    [void]$expectedRel.Add($relWin)",
      "    $stagedFile = Join-Path $stageDir $relWin",
      "    if (-not (Test-Path $stagedFile)) { throw \"Missing staged file: $($f.path)\" }",
      "    $actual = (Get-FileHash -Path $stagedFile -Algorithm SHA256).Hash.ToLowerInvariant()",
      "    if ($actual -ne $f.sha256.ToLowerInvariant()) {",
      "      throw \"Checksum mismatch for $($f.path)\"",
      "    }",
      "  }",
      "  Write-Log \"Verified $($manifest.files.Count) delta files cleanly.\"",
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
      "    $copied = $false",
      "    for ($attempt = 1; $attempt -le 6; $attempt++) {",
      "      try {",
      "        Copy-Item -Path $src -Destination $dst -Force",
      "        $copied = $true",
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
      if (this.state.status !== "downloading" && this.state.status !== "downloaded") {
        this.setState({
          status: "checking",
          error: null,
          checkedAt: Date.now(),
        });
      }
    });

    autoUpdater.on("update-available", (info: UpdateInfo) => {
      const targetVer = String(info?.version || "").replace(/^v/i, "").trim();
      if (!targetVer || !semverLt(this.state.currentVersion, targetVer)) {
        // Already running this version (e.g. after a Tier 1 delta patch updated app.asar without rebuilding the .exe)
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
      this.stagedDeltaZipPath = null;
      this.stagedDeltaManifestPath = null;
      this.stagedDeltaVersion = null;
      const notesStr = this.normalizeReleaseNotes(info);
      const parsedHighlights =
        this.policy && this.policy.release_notes.length > 0
          ? this.policy.release_notes
          : parseNotesToHighlights(notesStr);
      const forced = Boolean(
        this.policy &&
          ((this.policy.force_update && semverLt(this.state.currentVersion, targetVer)) ||
            (this.policy.min_desktop_version && semverLt(this.state.currentVersion, this.policy.min_desktop_version)))
      );
      this.setState({
        status: "available",
        availableVersion: targetVer,
        releaseNotes: notesStr,
        releaseTitle: this.policy?.release_title || `CogniTara Studio v${targetVer}`,
        releaseHighlights: parsedHighlights,
        forced,
        forceReason: forced ? this.policy?.update_message || `CogniTara HQ requires updating to v${targetVer}.` : null,
        percent: 0,
        bytesPerSecond: 0,
        transferred: 0,
        total: 0,
        error: null,
        checkedAt: Date.now(),
      });

      this.probeDeltaCompatibility(targetVer)
        .then((manifest) => {
          if (manifest && this.state.availableVersion === targetVer && this.state.status !== "downloaded") {
            this.setState({
              updateMode: "delta",
              patchSizeBytes: manifest.patch_size_bytes,
            });
          } else if (this.state.availableVersion === targetVer && !this.state.updateMode) {
            this.setState({ updateMode: "differential" });
          }
        })
        .catch(() => {});

      const autoOn = this.callbacks.getAutoUpdateEnabled();
      if (app.isPackaged && autoOn && !forced && this.autoDownloadTriggeredForVersion !== targetVer) {
        this.autoDownloadTriggeredForVersion = targetVer;
        this.setState({ autoUpdating: true });
        this.downloadUpdate().catch(() => {});
      }
    });

    autoUpdater.on("update-not-available", (info: UpdateInfo) => {
      this.autoUpdaterUpdateAvailable = false;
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
      this.setState({
        status: "downloading",
        updateMode: this.state.updateMode || "differential",
        percent: Math.max(0, Math.min(100, Math.round(prog.percent * 10) / 10)),
        bytesPerSecond: Math.round(prog.bytesPerSecond || 0),
        transferred: Math.round(prog.transferred || 0),
        total: Math.round(prog.total || 0),
        error: null,
      });
    });

    autoUpdater.on("update-downloaded", (info: UpdateInfo) => {
      this.setState({
        status: "downloaded",
        availableVersion: info.version,
        releaseNotes: this.normalizeReleaseNotes(info) || this.state.releaseNotes,
        updateMode: this.state.updateMode || "differential",
        percent: 100,
        error: null,
      });
    });

    autoUpdater.on("error", (err: Error) => {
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
      this.fetchUpdatePolicy().catch(() => {});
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

  private applyGithubFallbackIfNewer(gh: { version: string; title: string; notes: string | null; htmlUrl: string } | null): boolean {
    if (!gh || !semverLt(this.state.currentVersion, gh.version)) {
      return false;
    }
    const alreadyActive = this.state.status === "downloading" || this.state.status === "downloaded";
    const highlights =
      this.policy && this.policy.release_notes.length > 0
        ? this.policy.release_notes
        : parseNotesToHighlights(gh.notes);
    this.setState({
      status: alreadyActive ? this.state.status : "available",
      availableVersion: gh.version,
      releaseTitle: gh.title || `CogniTara Studio v${gh.version}`,
      releaseNotes: gh.notes || this.state.releaseNotes,
      releaseHighlights: highlights,
      downloadUrl: `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/v${gh.version}/CogniTara-Studio-Setup-${gh.version}-x64.exe`,
      error: null,
      checkedAt: Date.now(),
    });
    this.probeDeltaCompatibility(gh.version)
      .then((manifest) => {
        if (manifest && this.state.availableVersion === gh.version && this.state.status !== "downloaded") {
          this.setState({
            updateMode: "delta",
            patchSizeBytes: manifest.patch_size_bytes,
          });
        } else if (this.state.availableVersion === gh.version && !this.state.updateMode) {
          this.setState({ updateMode: "differential" });
        }
      })
      .catch(() => {});
    return true;
  }

  public async checkForUpdates(): Promise<UpdateStatusState> {
    this.cachedManifestByVersion.clear();
    await this.fetchUpdatePolicy().catch(() => null);

    if (!app.isPackaged) {
      if (this.policy && semverLt(this.state.currentVersion, this.policy.latest_version)) {
        this.reconcilePolicyIntoState(this.policy);
        return this.getState();
      }
      const gh = await this.fetchLatestGithubRelease().catch(() => null);
      if (this.applyGithubFallbackIfNewer(gh)) {
        return this.getState();
      }
      this.setState({
        status: "not-available",
        availableVersion: this.state.currentVersion,
        error: null,
        checkedAt: Date.now(),
      });
      return this.getState();
    }

    try {
      if (this.state.status !== "downloading" && this.state.status !== "downloaded") {
        this.setState({ status: "checking", error: null });
      }
      await autoUpdater.checkForUpdates();
      // If electron-updater returned not-available, verify directly against GitHub Releases latest API
      if (this.state.status === "not-available") {
        const gh = await this.fetchLatestGithubRelease().catch(() => null);
        this.applyGithubFallbackIfNewer(gh);
      }
    } catch (err) {
      if (this.policy && semverLt(this.state.currentVersion, this.policy.latest_version)) {
        this.reconcilePolicyIntoState(this.policy);
        return this.getState();
      }
      const gh = await this.fetchLatestGithubRelease().catch(() => null);
      if (this.applyGithubFallbackIfNewer(gh)) {
        return this.getState();
      }
      const msg = err instanceof Error ? err.message : String(err);
      const isOffline = /ERR_INTERNET_DISCONNECTED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|net::/i.test(msg);
      this.setState({
        status: isOffline ? "offline" : "error",
        error: isOffline ? "Offline. Connect to the internet to check for updates." : msg,
        checkedAt: Date.now(),
      });
    }
    return this.getState();
  }

  public async downloadUpdate(): Promise<{ ok: boolean; state: UpdateStatusState }> {
    const targetVer = this.state.availableVersion || this.policy?.latest_version || null;
    if (!app.isPackaged) {
      if (this.state.downloadUrl) {
        shell.openExternal(this.state.downloadUrl).catch(() => {});
      }
      return { ok: false, state: this.getState() };
    }

    // Tier 1 (Primary Fast Path): Small ~4-7 MB Delta Patch ZIP when runtime ABI matches
    if (process.platform === "win32" && targetVer) {
      const cleanVer = targetVer.replace(/^v/i, "").trim();
      const manifest = await this.probeDeltaCompatibility(cleanVer).catch(() => null);
      if (manifest) {
        const assetName = path.basename(manifest.patch_filename);
        const patchUrl = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/v${cleanVer}/${assetName}`;
        const sumsUrl = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/v${cleanVer}/SHA256SUMS.txt`;
        const updatesDir = this.getUpdatesDir();
        const destZip = path.join(updatesDir, assetName);
        const destManifest = path.join(updatesDir, `patch-manifest-${cleanVer}.json`);

        try {
          this.stagedDeltaZipPath = null;
          this.stagedDeltaManifestPath = null;
          this.stagedDeltaVersion = null;
          this.setState({
            status: "downloading",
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

          if (downloaded.sha256 !== manifest.patch_sha256.toLowerCase()) {
            try {
              fs.unlinkSync(downloaded.path);
            } catch {
              // ignore
            }
            throw new Error("Delta patch checksum verification failed against manifest. Please retry.");
          }

          const expectedFromSums = this.parseExpectedSha256(sumsText, assetName);
          if (expectedFromSums && expectedFromSums !== downloaded.sha256) {
            try {
              fs.unlinkSync(downloaded.path);
            } catch {
              // ignore
            }
            throw new Error("Delta patch checksum verification failed against SHA256SUMS. Please retry.");
          }

          fs.writeFileSync(destManifest, JSON.stringify(manifest, null, 2), "utf8");
          this.stagedDeltaZipPath = downloaded.path;
          this.stagedDeltaManifestPath = destManifest;
          this.stagedDeltaVersion = cleanVer;
          this.cleanupStaleUpdates([downloaded.path, destManifest]);

          this.setState({
            status: "downloaded",
            availableVersion: cleanVer,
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
          if (msg !== "ASSET_NOT_FOUND") {
            const isOffline = /ERR_INTERNET_DISCONNECTED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET/i.test(msg);
            this.setState({
              status: isOffline ? "offline" : "error",
              autoUpdating: false,
              error: isOffline ? "Connection interrupted while downloading delta update. Please retry." : msg,
            });
            return { ok: false, state: this.getState() };
          }
          // Fall through cleanly to Tier 2 blockmap differential if patch asset is absent
        }
      }
    }

    // Tier 2 (Secondary Path): Silent blockmap differential via electron-updater (zero setup wizard)
    try {
      this.stagedDeltaZipPath = null;
      this.stagedDeltaManifestPath = null;
      this.stagedDeltaVersion = null;
      this.setState({
        status: "downloading",
        updateMode: "differential",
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
      const isOffline = /ERR_INTERNET_DISCONNECTED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|net::/i.test(msg);
      this.setState({
        status: isOffline ? "offline" : "error",
        autoUpdating: false,
        error: isOffline ? "Connection interrupted while downloading update. Please retry." : msg,
      });
      return { ok: false, state: this.getState() };
    }
  }

  public async installUpdateNow(): Promise<{ ok: boolean; canceled?: boolean; error?: string }> {
    if (this.state.status !== "downloaded") {
      return { ok: false, error: "no_downloaded_update" };
    }
    const allowed = await this.callbacks.onBeforeQuitAndInstall();
    if (!allowed) {
      return { ok: false, canceled: true };
    }

    // Tier 1: Apply small delta patch silently in-place and relaunch Studio immediately
    if (
      process.platform === "win32" &&
      this.stagedDeltaZipPath &&
      this.stagedDeltaManifestPath &&
      fs.existsSync(this.stagedDeltaZipPath) &&
      fs.existsSync(this.stagedDeltaManifestPath)
    ) {
      const updatesDir = this.getUpdatesDir();
      const scriptPath = path.join(updatesDir, "apply_delta_patch.ps1");
      const logPath = path.join(updatesDir, "delta_update.log");
      const installDir = path.dirname(process.execPath);
      const appExe = process.execPath;
      const targetVer = this.stagedDeltaVersion || this.state.availableVersion || this.state.currentVersion;
      const zipPath = this.stagedDeltaZipPath;
      const manifestPath = this.stagedDeltaManifestPath;

      this.writeDeltaApplyScript(scriptPath);
      const directWrite = this.canWriteToInstallDir(installDir);

      setTimeout(() => {
        try {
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
              ],
              {
                detached: true,
                stdio: "ignore",
                windowsHide: true,
              }
            );
            child.unref();
          } else {
            // Program Files install: encode the inner script invocation as Base64 UTF-16LE so
            // PowerShell 5.1 Start-Process -ArgumentList receives zero spaced tokens and never
            // splits "C:\Program Files\CogniTara Studio" into "C:\Program".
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
        } catch {
          // Best effort
        }
        setTimeout(() => {
          app.exit(0);
        }, 280);
      }, 220);
      return { ok: true };
    }

    // Tier 2: Silent in-place install + automatic relaunch via electron-updater (zero installer wizard)
    setTimeout(() => {
      autoUpdater.quitAndInstall(true, true);
    }, 250);
    return { ok: true };
  }
}
