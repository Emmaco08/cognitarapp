/**
 * CogniTara v2: Packaged Python Engine Process Supervisor
 *
 * Manages:
 *  1. Loopback-only Control Engine (`127.0.0.1:<controlPort>`): serves authenticated
 *     `/api/internal/*` APIs (HWID, 5-layer license vault, backups, setup) even when
 *     the LAN exam server is stopped.
 *  2. LAN Exam Server (`0.0.0.0:<examPort>`): started/stopped on demand by the Super
 *     Admin ONLY after Layer 5 dual-process license verification passes.
 *
 * Spawns `cognitara-engine.exe` when packaged (with `windowsHide: true`, zero console
 * windows ever) or `python wsgi.py` in local development.
 */

import { ChildProcess, spawn } from "child_process";
import crypto from "crypto";
import fs from "fs";
import http from "http";
import net from "net";
import path from "path";
import { app } from "electron";
import { getDefaultDataDir } from "./settings";
import { LicenseStatus, ServerLifecycleState, StudioSettings } from "./types";

function findFreeLoopbackPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const address = srv.address();
      const port = typeof address === "object" && address ? address.port : 5199;
      srv.close(() => resolve(port));
    });
  });
}

function httpJsonRequest<T = any>(
  port: number,
  method: "GET" | "POST",
  urlPath: string,
  token: string,
  body?: unknown,
  timeoutMs = 15000
): Promise<{ status: number; data: T }> {
  return new Promise((resolve, reject) => {
    const payload = body !== undefined ? Buffer.from(JSON.stringify(body), "utf-8") : undefined;
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: urlPath,
        method,
        timeout: timeoutMs,
        headers: {
          Accept: "application/json",
          "X-CogniTara-Desktop-Token": token,
          ...(payload
            ? {
                "Content-Type": "application/json",
                "Content-Length": payload.length,
              }
            : {}),
        },
      },
      (res) => {
        res.on("aborted", () => reject(new Error("The local server closed the connection.")));
        res.on("error", reject);
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf-8");
          try {
            const parsed = text ? (JSON.parse(text) as T) : ({} as T);
            resolve({ status: res.statusCode || 500, data: parsed });
          } catch {
            resolve({ status: res.statusCode || 500, data: { raw: text } as unknown as T });
          }
        });
      }
    );
    req.on("timeout", () => {
      req.destroy(new Error(`Engine request timed out: ${urlPath}`));
    });
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function waitForHealth(port: number, instance: string, current: () => boolean, timeoutMs = 20000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (current() && Date.now() < deadline) {
    try {
      // Never treat another local web server on the selected port as Studio.
      const res = await httpJsonRequest(port, "GET", "/health", "", undefined, 1500);
      if (res.status === 200 && res.data?.instance === instance && current()) return true;
    } catch {
      // The process is still booting.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

export class EngineManager {
  private readonly desktopToken: string;
  private readonly dataDir: string;
  private readonly dbPath: string;
  private controlProc: ChildProcess | null = null;
  private controlPort: number = 0;
  private suspended = false;
  private startingControl?: Promise<boolean>;
  private startingLan?: ReturnType<EngineManager["launchLan"]>;
  private stoppingLan?: Promise<{ok: boolean}>;
  private controlInstance = "";
  private lanPort = 0;
  private lanProc: ChildProcess | null = null;
  private lanState: ServerLifecycleState = "stopped";
  private lanStartedAt: number = 0;
  private settings: StudioSettings;
  private onStateChange?: (state: ServerLifecycleState) => void;
  private getCloudBearer?: () => string;

  constructor(
    settings: StudioSettings,
    onStateChange?: (state: ServerLifecycleState) => void,
    getCloudBearer?: () => string
  ) {
    this.desktopToken = crypto.randomBytes(32).toString("hex");
    this.dataDir = getDefaultDataDir();
    this.dbPath = path.join(this.dataDir, "exam.db");
    this.settings = settings;
    this.onStateChange = onStateChange;
    this.getCloudBearer = getCloudBearer;
  }

  public updateSettings(next: StudioSettings): void {
    this.settings = next;
  }

  public getLanState(): ServerLifecycleState {
    return this.lanState;
  }

  public getLanStartedAt(): number {
    return this.lanStartedAt;
  }

  private setLanState(next: ServerLifecycleState): void {
    this.lanState = next;
    if (this.onStateChange) this.onStateChange(next);
  }

  private resolveEngineCommand(): { command: string; args: string[]; cwd: string } {
    if (app.isPackaged) {
      const exeName = process.platform === "win32" ? "cognitara-engine.exe" : "cognitara-engine";
      const engineDir = path.join(process.resourcesPath, "engine");
      const exePath = path.join(engineDir, exeName);
      return { command: exePath, args: [], cwd: engineDir };
    }

    const repoRoot = path.resolve(__dirname, "..", "..", "..");
    const venvPyWin = path.join(repoRoot, "venv", "Scripts", "python.exe");
    const venvPyPosix = path.join(repoRoot, "venv", "bin", "python");
    const pythonCmd = fs.existsSync(venvPyWin)
      ? venvPyWin
      : fs.existsSync(venvPyPosix)
      ? venvPyPosix
      : process.platform === "win32"
      ? "python"
      : "python3";
    return {
      command: pythonCmd,
      args: [path.join(repoRoot, "wsgi.py")],
      cwd: repoRoot,
    };
  }

  private buildEnv(
    host: string,
    port: number,
    threads: number,
    extraEnv: Record<string, string> = {}
  ): NodeJS.ProcessEnv {
    const cloudBearer = (this.getCloudBearer?.() || "").trim();
    return {
      ...process.env,
      COGNITARA_HOST: host,
      COGNITARA_PORT: String(port),
      COGNITARA_LAN_ONLY: this.settings.lanOnly ? "1" : "0",
      COGNITARA_THREADS: String(threads),
      COGNITARA_DB_NAME: this.dbPath,
      COGNITARA_DATA_DIR: this.dataDir,
      COGNITARA_BACKUP_DIR: this.settings.backupDir,
      COGNITARA_DESKTOP_TOKEN: this.desktopToken,
      COGNITARA_DESKTOP_MANAGED: "1",
      COGNITARA_ENFORCE_LICENSE: "1",
      COGNITARA_CLOUD_URL: process.env.COGNITARA_CLOUD_URL || "https://cognitara.net",
      ...(cloudBearer ? { COGNITARA_CLOUD_BEARER: cloudBearer } : {}),
      PYTHONUNBUFFERED: "1",
      ...extraEnv,
    };
  }

  public async syncCloudContext(bearerToken: string, cloudUrl?: string): Promise<void> {
    const payload: Record<string, string> = { cloud_bearer: (bearerToken || "").trim() };
    if (cloudUrl && /^https?:\/\//i.test(cloudUrl)) {
      payload.cloud_url = cloudUrl.replace(/\/+$/, "");
    }
    const jobs: Array<Promise<unknown>> = [];
    if (this.controlProc && !this.controlProc.killed && this.controlPort > 0) {
      jobs.push(
        httpJsonRequest(this.controlPort, "POST", "/api/internal/cloud-context", this.desktopToken, payload, 4000).catch(
          () => {}
        )
      );
    }
    if (this.lanProc && !this.lanProc.killed && this.lanState === "running" && this.lanPort > 0) {
      jobs.push(
        httpJsonRequest(this.lanPort, "POST", "/api/internal/cloud-context", this.desktopToken, payload, 4000).catch(
          () => {}
        )
      );
    }
    if (jobs.length) {
      await Promise.all(jobs);
    }
  }

  private attachChildOutputDrain(child: ChildProcess, _label: string): void {
    const drain = (stream: NodeJS.ReadableStream | null | undefined) => {
      if (!stream) return;
      stream.on("data", () => {
        // Actively drain pipe chunks so Windows 4 KB anonymous pipes never block or close on write()
      });
      stream.on("error", () => {
        // Ignore pipe teardown errors during shutdown
      });
    };
    drain(child.stdout);
    drain(child.stderr);
    child.on("error", () => {
      // Prevent uncaught EventEmitter errors if engine binary exits abnormally
    });
  }

  public async ensureControlEngine(): Promise<boolean> {
    if (this.suspended) return false;
    if (this.startingControl) return this.startingControl;
    this.startingControl = this.launchControl();
    try {
      return await this.startingControl;
    } finally {
      this.startingControl = undefined;
    }
  }

  private async launchControl(): Promise<boolean> {
    if (this.controlProc && !this.controlProc.killed && this.controlPort > 0) {
      const current = this.controlProc;
      // A busy SQLite operation must never cause a second writer to spawn.
      return waitForHealth(this.controlPort, this.controlInstance,
        () => !this.suspended && this.controlProc === current, 1800);
    }
    this.controlPort = await findFreeLoopbackPort();
    if (this.suspended) return false;
    this.controlInstance = crypto.randomUUID();
    const { command, args, cwd } = this.resolveEngineCommand();
    const child = spawn(command, args, {
      cwd,
      env: this.buildEnv("127.0.0.1", this.controlPort, 4, {COGNITARA_ENGINE_INSTANCE: this.controlInstance}),
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    this.controlProc = child;
    this.attachChildOutputDrain(child, "control");
    child.on("close", () => {
      if (this.controlProc === child) {
        this.controlProc = null;
      }
    });

    const ready = await waitForHealth(this.controlPort, this.controlInstance,
      () => !this.suspended && child === this.controlProc, 45000);
    if (!ready && this.controlProc === child) {
      await this.terminateChild(child);
      this.controlProc = null;
    }
    return ready;
  }

  public async callInternal<T = any>(
    method: "GET" | "POST",
    subPath: string,
    body?: unknown
  ): Promise<{ status: number; data: T }> {
    const ready = await this.ensureControlEngine();
    if (!ready) {
      return {
        status: 503,
        data: { ok: false, error: "control_engine_unavailable" } as unknown as T,
      };
    }
    return httpJsonRequest<T>(this.controlPort, method, `/api/internal${subPath}`, this.desktopToken, body,
      subPath.startsWith("/backups") || subPath === "/hot-backup" || subPath === "/portal/merge-online" ? 180000 : 15000);
  }

  public async getLicenseStatus(): Promise<LicenseStatus | null> {
    const res = await this.callInternal<{ ok: boolean; license?: LicenseStatus }>("GET", "/license-status");
    if (res.status === 200 && res.data?.license) {
      return res.data.license;
    }
    return null;
  }

  public async activity() {
    if (this.lanState !== "running" || !this.lanProc || !this.lanPort) return null;
    const res = await httpJsonRequest(this.lanPort, "GET", "/api/internal/activity", this.desktopToken, undefined, 1500).catch(() => null);
    return res?.data?.ok ? res.data : null;
  }

  public async startLanServer(): Promise<{ok:boolean; error?:string; port?:number; license?:LicenseStatus|null}> {
    if (this.suspended || this.stoppingLan) return {ok:false, error:"server_busy"};
    if (this.startingLan) return this.startingLan;
    this.startingLan = this.launchLan();
    try { return await this.startingLan; }
    finally { this.startingLan = undefined; }
  }

  private async launchLan(): Promise<{ ok: boolean; error?: string; port?: number; license?: LicenseStatus | null }> {
    if (this.lanState === "running" && this.lanProc && !this.lanProc.killed) {
      return { ok: true, port: this.lanPort };
    }

    // Layer 5 dual-process enforcement: verify licence is ACTIVE before spawning LAN server
    this.setLanState("starting");
    const lic = await this.getLicenseStatus().catch(() => null);
    if (this.suspended || this.lanState !== "starting") return {ok:false, error:"server_start_cancelled"};
    if (!lic || lic.lock_state !== "ACTIVE") {
      this.setLanState("locked");
      return {
        ok: false,
        error: lic ? `licence_${lic.lock_state.toLowerCase()}` : "licence_unavailable",
        license: lic,
      };
    }

    const instance = crypto.randomUUID();
    const host = "0.0.0.0";
    const port = this.settings.port || 5000;
    const { command, args, cwd } = this.resolveEngineCommand();

    const child = spawn(command, args, {
      cwd,
      env: this.buildEnv(host, port, 24, { COGNITARA_VAULT_READONLY_WATCHDOG: "1", COGNITARA_ENGINE_INSTANCE: instance }),
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    this.lanProc = child;
    this.lanPort = port;
    this.attachChildOutputDrain(child, "lan");
    child.on("close", () => {
      if (this.lanProc === child) {
        this.lanProc = null;
        if (this.lanState !== "stopping" && this.lanState !== "locked") {
          this.setLanState("stopped");
        }
      }
    });

    const healthy = await waitForHealth(port, instance, () => !this.suspended && this.lanProc === child);
    if (!healthy) {
      if (this.lanProc === child) await this.stopLanServer();
      return { ok: false, error: "server_failed_to_bind_port" };
    }

    this.lanStartedAt = Date.now();
    this.setLanState("running");
    return { ok: true, port, license: lic };
  }

  private terminateChild(proc: ChildProcess | null): Promise<void> {
    return new Promise((resolve) => {
      if (!proc || proc.killed || proc.exitCode !== null) {
        resolve();
        return;
      }
      const timer = setTimeout(() => {
        try {
          proc.kill("SIGKILL");
        } catch {
          // ignore
        }
        resolve();
      }, 4500);

      proc.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });

      try {
        proc.kill("SIGTERM");
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });
  }

  public async stopLanServer(): Promise<{ ok: boolean }> {
    if (this.stoppingLan) return this.stoppingLan;
    this.stoppingLan = this.stopProcess();
    try { return await this.stoppingLan; }
    finally { this.stoppingLan = undefined; }
  }

  private async stopProcess(): Promise<{ok:boolean}> {
    if (!this.lanProc) {
      this.setLanState("stopped");
      return { ok: true };
    }
    this.setLanState("stopping");
    const proc = this.lanProc;
    this.lanProc = null;
    await this.terminateChild(proc);
    this.lanStartedAt = 0;
    this.setLanState("stopped");
    return { ok: true };
  }

  public clearLockStateIfStopped(): void {
    if (this.lanState === "locked" && !this.lanProc) {
      this.setLanState("stopped");
    }
  }

  public async resumeControl(): Promise<boolean> {
    this.suspended = false;
    return this.ensureControlEngine();
  }

  public async shutdownAll(): Promise<void> {
    this.suspended = true;
    await this.stopLanServer();
    const ctrl = this.controlProc;
    this.controlProc = null;
    await this.terminateChild(ctrl);
  }

  public forceKillAllSync(): void {
    this.suspended = true;
    for (const proc of [this.lanProc, this.controlProc]) {
      if (proc && !proc.killed && proc.exitCode === null) {
        try {
          proc.kill("SIGKILL");
        } catch {
          // ignore
        }
      }
    }
    this.lanProc = null;
    this.controlProc = null;
  }
}
