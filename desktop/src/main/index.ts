/**
 * CogniTara Studio: Electron Main Process Entrypoint
 *
 * Security & architecture invariants:
 * - Single-instance lock (`app.requestSingleInstanceLock()`).
 * - Frameless window with Windows 11 Mica backdrop (`backgroundMaterial: "mica"`).
 * - Hardened BrowserWindow (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`).
 * - Supervises packaged `cognitara-engine.exe` with `windowsHide: true` (zero console windows).
 * - Layer 5 dual-process license enforcement: independently verifies Ed25519 `.cgnlic` envelopes
 *   and gates LAN exam server startup/watchdog against the 5-layer Python vault.
 */

import dns from "dns";
import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";
import { app, BrowserWindow, dialog, ipcMain, Menu, screen, shell } from "electron";

try {
  dns.setDefaultResultOrder?.("ipv4first");
} catch {
  // Ignore if unsupported by runtime
}
import { CloudAuthManager } from "./cloud-auth";
import { EngineManager } from "./engine";
import { allowWindowsFirewall, checkWindowsFirewall } from "./firewall";
import {
  isLockStateBlockingStart,
  mapLockStateToScreenKind,
  verifyEd25519LeaseInElectron,
} from "./license-bridge";
import {
  listNetworkAdaptersLive,
  loadSettings,
  resolveBestLanIp,
  saveSettings,
} from "./settings";
import { StudioTray } from "./tray";
import {
  LicenseStatus,
  RecentUpdateCompletionInfo,
  ServerLifecycleState,
  StudioSettings,
  UpdateStatusState,
} from "./types";
import { getInstalledAppVersion, StudioUpdater } from "./updater";

let mainWindow: BrowserWindow | null = null;
let tray: StudioTray | null = null;
let engine: EngineManager | null = null;
let updater: StudioUpdater | null = null;
let cloudAuth: CloudAuthManager | null = null;
let settings: StudioSettings;
let isQuitting = false;
let currentWindowMode: "boot" | "studio" = "boot";
let licenseWatchdogTimer: NodeJS.Timeout | null = null;
let autoBackupTimer: NodeJS.Timeout | null = null;
let lastNotifiedLockState: string | null = null;
let recentUpdateSuccess: RecentUpdateCompletionInfo | null = null;

// Enforce single instance across Windows
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function getAssetPath(...segments: string[]): string {
  const base = app.isPackaged
    ? path.join(app.getAppPath(), "assets")
    : path.resolve(__dirname, "..", "..", "assets");
  return path.join(base, ...segments);
}

function getRendererEntry(): string {
  return path.resolve(__dirname, "..", "renderer", "index.html");
}

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "mailto:";
  } catch {
    return false;
  }
}

function broadcastServerState(state: ServerLifecycleState): void {
  tray?.refresh();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("server:stateChanged", state);
  }
}

function notifyLicenseLock(lic: LicenseStatus): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("license:locked", lic);
  }
}

function applyStartupLoginItem(): void {
  if (process.platform === "win32" && app.isPackaged) {
    try {
      app.setLoginItemSettings({
        openAtLogin: Boolean(settings.startWithWindows),
        path: process.execPath,
      });
    } catch {
      // Non-fatal on restricted Windows policies
    }
  }
}

let backupWarning = false;
function configureAutoBackupTimer(): void {
  if (autoBackupTimer) {
    clearInterval(autoBackupTimer);
    autoBackupTimer = null;
  }
  const mode = settings.backupSchedule;
  if (mode === "off") return;

  const intervalMs =
    mode === "30m"
      ? 30 * 60 * 1000
      : mode === "60m"
      ? 60 * 60 * 1000
      : 24 * 60 * 60 * 1000;

  autoBackupTimer = setInterval(async () => {
    if (maintenance || !engine || updater?.isInstalling()) return;
    if (mode === "30m") {
      // Only run 30-min backups while server is running or exams are active
      if (engine.getLanState() !== "running") return;
    }
    try {
      const saved = await engine.callInternal("POST", "/hot-backup", { type: "auto" });
      backupWarning = !saved.data?.backup?.verified;
    } catch {
      backupWarning = true;
    }
  }, intervalMs);
}

function startLicenseWatchdog(): void {
  if (licenseWatchdogTimer) {
    clearInterval(licenseWatchdogTimer);
  }
  licenseWatchdogTimer = setInterval(async () => {
    if (!engine || updater?.isInstalling()) return;
    try {
      const lic = await engine.getLicenseStatus();
      if (!lic) return;

      const lockKind = mapLockStateToScreenKind(lic.lock_state);
      if (lockKind) {
        // If actively draining, keep LAN server alive until drain completes so students can submit
        if (lic.lock_state !== "DRAINING" && engine.getLanState() === "running") {
          await engine.stopLanServer();
        }
        if (lastNotifiedLockState !== lic.lock_state) {
          lastNotifiedLockState = lic.lock_state;
          notifyLicenseLock(lic);
        }
      } else {
        lastNotifiedLockState = null;
      }
    } catch {
      // Retry next cycle
    }
  }, 30_000);
}

async function requestSafeQuit(): Promise<void> {
  if (isQuitting) return;
  if (engine && engine.getLanState() === "running") {
    try {
      const tel = await engine.callInternal<{ ok: boolean; live?: { total_writing?: number } }>(
        "GET",
        "/telemetry"
      );
      const writing = tel.data?.live?.total_writing || 0;
      if (writing > 0 && mainWindow) {
        const res = await dialog.showMessageBox(mainWindow, {
          type: "warning",
          buttons: ["Keep running", "Stop server and quit"],
          defaultId: 0,
          cancelId: 0,
          title: "Students are currently writing",
          message: `${writing} student${writing === 1 ? " is" : "s are"} currently writing an exam.`,
          detail:
            "Stopping CogniTara will safely save every submitted answer so students can resume when you start again.",
        });
        if (res.response !== 1) return;
      }
    } catch {
      // Proceed to clean shutdown
    }
  }

  isQuitting = true;
  if (licenseWatchdogTimer) clearInterval(licenseWatchdogTimer);
  if (autoBackupTimer) clearInterval(autoBackupTimer);
  if (engine) {
    await engine.shutdownAll();
  }
  tray?.destroy();
  app.quit();
}

let closeDialogOpen = false;

async function handleWindowCloseRequest(): Promise<void> {
  if (isQuitting || closeDialogOpen) return;
  if (updater?.isInstalling()) {
    return;
  }

  // When the LAN exam server is NOT running, close cleanly and exit the app
  if (!engine || engine.getLanState() !== "running") {
    await requestSafeQuit();
    return;
  }

  // When the LAN exam server IS actively serving exams, let the admin decide cleanly
  if (!mainWindow || mainWindow.isDestroyed()) {
    await requestSafeQuit();
    return;
  }

  closeDialogOpen = true;
  try {
    let writing = 0;
    try {
      const tel = await engine.callInternal<{ ok: boolean; live?: { total_writing?: number } }>(
        "GET",
        "/telemetry"
      );
      writing = tel.data?.live?.total_writing || 0;
    } catch {
      writing = 0;
    }

    const detail =
      writing > 0
        ? `${writing} student${writing === 1 ? " is" : "s are"} currently writing an exam. Keeping CogniTara in the system tray leaves the exam server online without interrupting students.`
        : "The school exam server is currently running. Keep it running quietly in the Windows system tray, or stop the server and quit completely.";

    const res = await dialog.showMessageBox(mainWindow, {
      type: "question",
      buttons: ["Keep running in tray", "Stop server and quit", "Cancel"],
      defaultId: 0,
      cancelId: 2,
      title: "Exam server is running",
      message: writing > 0 ? `${writing} student${writing === 1 ? " is" : "s are"} writing right now` : "Close CogniTara Studio?",
      detail,
    });

    if (res.response === 0) {
      mainWindow.hide();
    } else if (res.response === 1) {
      await requestSafeQuit();
    }
  } finally {
    closeDialogOpen = false;
  }
}

function broadcastMaximizedState(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("window:maximizedChanged", mainWindow.isMaximized());
  }
}

function createWindow(): void {
  const iconFile =
    process.platform === "win32"
      ? getAssetPath("cognitara-favicon.ico")
      : getAssetPath("cognitara-app-icon.png");

  // Standard opaque frameless window with thickFrame so Windows DWM assigns native
  // WS_THICKFRAME, WS_MINIMIZEBOX, and WS_MAXIMIZEBOX without Mica thin-frame maximize bugs.
  const winOptions: Electron.BrowserWindowConstructorOptions = {
    width: 640,
    height: 400,
    minWidth: 640,
    minHeight: 400,
    frame: false,
    thickFrame: true,
    transparent: false,
    resizable: true,
    minimizable: true,
    maximizable: true,
    fullscreenable: true,
    closable: true,
    center: true,
    show: false,
    backgroundColor: settings.theme === "dark" ? "#111112" : "#EFEFEF",
    icon: fs.existsSync(iconFile) ? iconFile : undefined,
    webPreferences: {
      preload: path.resolve(__dirname, "..", "preload", "index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      webSecurity: true,
      devTools: !app.isPackaged,
      spellcheck: false,
    },
  };

  if (app.isPackaged) {
    Menu.setApplicationMenu(null);
  }

  mainWindow = new BrowserWindow(winOptions);

  // Anti-tamper & reverse-engineering hardening in packaged builds
  if (app.isPackaged) {
    mainWindow.webContents.on("devtools-opened", () => {
      mainWindow?.webContents.closeDevTools();
    });
    mainWindow.webContents.on("before-input-event", (event, input) => {
      const k = String(input.key || "").toLowerCase();
      const ctrlOrMeta = Boolean(input.control || input.meta);
      if (
        k === "f12" ||
        k === "f5" ||
        (ctrlOrMeta && input.shift && (k === "i" || k === "j" || k === "c")) ||
        (ctrlOrMeta && (k === "u" || k === "r"))
      ) {
        event.preventDefault();
      }
    });
    mainWindow.webContents.on("context-menu", (event) => {
      event.preventDefault();
    });
  }

  // Enforce strict navigation & popup boundaries: route safe external links to OS browser.
  const expectedRendererHref = pathToFileURL(getRendererEntry()).href.toLowerCase();
  mainWindow.webContents.setWindowOpenHandler((details) => {
    const targetUrl = String(details.url || "");
    if (isSafeExternalUrl(targetUrl)) {
      shell.openExternal(targetUrl).catch(() => {});
    }
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
    const cleanTarget = String(targetUrl || "").split("#")[0].split("?")[0].toLowerCase();
    if (cleanTarget !== expectedRendererHref) {
      event.preventDefault();
      if (isSafeExternalUrl(targetUrl)) {
        shell.openExternal(targetUrl).catch(() => {});
      }
    }
  });

  mainWindow.on("maximize", broadcastMaximizedState);
  mainWindow.on("unmaximize", broadcastMaximizedState);
  mainWindow.on("restore", broadcastMaximizedState);
  mainWindow.on("resized", broadcastMaximizedState);

  mainWindow.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      void handleWindowCloseRequest();
    }
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
    broadcastMaximizedState();
  });

  mainWindow.loadFile(getRendererEntry()).catch((err) => {
    console.error("Failed to load CogniTara Studio renderer:", err);
  });
}

function setWindowMode(mode: "boot" | "studio"): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (currentWindowMode === mode) return;
  currentWindowMode = mode;

  if (mode === "boot") {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    mainWindow.setMinimumSize(640, 400);
    mainWindow.setSize(640, 400, false);
    mainWindow.center();
  } else {
    const display = screen.getDisplayMatching(mainWindow.getBounds());
    const workArea = display?.workAreaSize || { width: 1366, height: 768 };
    const safeMinW = Math.min(960, Math.max(640, workArea.width - 48));
    const safeMinH = Math.min(600, Math.max(400, workArea.height - 48));
    const targetW = Math.min(1280, Math.max(safeMinW, workArea.width - 48));
    const targetH = Math.min(800, Math.max(safeMinH, workArea.height - 48));

    if (!mainWindow.isResizable()) mainWindow.setResizable(true);
    if (!mainWindow.isMinimizable()) mainWindow.setMinimizable(true);
    if (!mainWindow.isMaximizable()) mainWindow.setMaximizable(true);
    mainWindow.setMinimumSize(safeMinW, safeMinH);
    if (!mainWindow.isMaximized()) {
      mainWindow.setSize(targetW, targetH, false);
      mainWindow.center();
    }
    broadcastMaximizedState();
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle("studio:bootstrap", async () => {
    const engineReady = await engine!.ensureControlEngine();
    const [setupRes, telRes] = await Promise.all([
      engine!.callInternal("GET", "/setup/status"),
      engine!.callInternal("GET", "/telemetry"),
    ]);

    const [adapters, firewall] = await Promise.all([
      listNetworkAdaptersLive(true),
      checkWindowsFirewall(settings.port),
    ]);
    const healedIp = resolveBestLanIp(settings.selectedLanIp, adapters);
    if (healedIp && healedIp !== settings.selectedLanIp) {
      settings.selectedLanIp = healedIp;
      saveSettings(settings);
    }

    const license: LicenseStatus | null = setupRes.data?.license || telRes.data?.license || null;
    const onboardingComplete = Boolean(
      settings.onboardingComplete || setupRes.data?.onboarding_complete
    );

    // Optional auto-start LAN server on boot if configured, licensed, and not blocked by mandatory update
    if (
      onboardingComplete &&
      settings.autoStartServer &&
      license &&
      !isLockStateBlockingStart(license) &&
      !updater?.isForceUpdateBlocking() &&
      engine!.getLanState() === "stopped"
    ) {
      engine!.startLanServer().catch(() => {});
    }

    return {
      ok: engineReady,
      version: getInstalledAppVersion(),
      settings,
      adapters,
      firewall,
      serverState: engine!.getLanState(),
      serverStartedAt: engine!.getLanStartedAt(),
      onboardingComplete,
      school: setupRes.data?.school || {
        school_name: telRes.data?.telemetry?.school_name || "CogniTara School",
        school_motto: "Knowledge, Discipline, Excellence",
        academic_session: telRes.data?.telemetry?.academic_session || "2026/2027",
        current_term: telRes.data?.telemetry?.current_term || "First Term",
      },
      network: {
        hostname: telRes.data?.telemetry?.hostname || "cognitara",
        port: settings.port,
        selectedLanIp: settings.selectedLanIp,
        hasRealNetwork: adapters.some((a) => !a.muted),
      },
      telemetry: telRes.data?.telemetry || {},
      live: telRes.data?.live || { active_exams: [], attention: [], total_writing: 0 },
      license,
      backups: [], // Verify snapshots on demand, off the startup path.
      backupDir: settings.backupDir,
      cloudAccount: cloudAuth ? cloudAuth.getSession() : null,
      updateState: updater ? updater.getState() : null,
      updatePolicy: updater ? updater.getPolicy() : null,
      recentUpdateSuccess: (() => {
        const consumed = recentUpdateSuccess;
        recentUpdateSuccess = null;
        return consumed;
      })(),
      isMaximized: mainWindow && !mainWindow.isDestroyed() ? mainWindow.isMaximized() : false,
    };
  });

  ipcMain.handle("studio:telemetry", async () => {
    const [res, adapters, activity] = await Promise.all([
      engine!.callInternal("GET", "/telemetry"),
      listNetworkAdaptersLive(false),
      engine!.activity(),
    ]);
    const healedIp = resolveBestLanIp(settings.selectedLanIp, adapters);
    if (healedIp && healedIp !== settings.selectedLanIp) {
      settings.selectedLanIp = healedIp;
      saveSettings(settings);
    }
    return {
      ok: res.status === 200 && Boolean(res.data?.ok),
      serverState: engine!.getLanState(),
      serverStartedAt: engine!.getLanStartedAt(),
      adapters,
      network: {
        selectedLanIp: settings.selectedLanIp,
        hasRealNetwork: adapters.some((a) => !a.muted),
      },
      activity,
      backupWarning,
      telemetry: res.data?.telemetry || {},
      live: res.data?.live || { active_exams: [], attention: [], total_writing: 0 },
      license: res.data?.license || null,
      backupDir: res.data?.backup_dir || settings.backupDir,
    };
  });

  ipcMain.handle("network:refresh", async () => {
    const [adapters, firewall] = await Promise.all([
      listNetworkAdaptersLive(true),
      checkWindowsFirewall(settings.port),
    ]);
    const healedIp = resolveBestLanIp(settings.selectedLanIp, adapters);
    if (healedIp && healedIp !== settings.selectedLanIp) {
      settings.selectedLanIp = healedIp;
      saveSettings(settings);
    }
    return {
      ok: true,
      adapters,
      selectedLanIp: settings.selectedLanIp,
      hasRealNetwork: adapters.some((a) => !a.muted),
      firewall,
    };
  });

  ipcMain.handle("network:selectIp", async (_evt, ip: string) => {
    const clean = String(ip || "").trim();
    const adapters = await listNetworkAdaptersLive(false);
    const match = adapters.find((a) => a.ip === clean);
    if (match) {
      settings.selectedLanIp = match.ip;
      saveSettings(settings);
    }
    return {
      ok: Boolean(match),
      adapters,
      selectedLanIp: settings.selectedLanIp,
      hasRealNetwork: adapters.some((a) => !a.muted),
    };
  });

  ipcMain.handle("network:allowFirewall", async () => {
    return allowWindowsFirewall(settings.port);
  });

  const maybeClearEngineLock = (statusObj: any) => {
    const licStatus = statusObj?.status || statusObj?.license || statusObj;
    if (licStatus && licStatus.lock_state === "ACTIVE") {
      engine?.clearLockStateIfStopped();
    }
  };

  ipcMain.handle("license:status", async () => {
    const res = await engine!.callInternal("GET", "/license-status");
    maybeClearEngineLock(res.data);
    return res.data;
  });

  ipcMain.handle("license:activateKey", async (_evt, licenseKey: string) => {
    const res = await engine!.callInternal("POST", "/license/activate", {
      license_key: String(licenseKey || "").trim(),
      cloud_url: cloudAuth?.getCloudUrl(),
    });
    maybeClearEngineLock(res.data);
    return res.data;
  });

  ipcMain.handle("license:importFile", async () => {
    if (!mainWindow) return { ok: false, error: "no_window" };
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: "Select CogniTara Licence File",
      filters: [
        { name: "CogniTara Licence Files", extensions: ["cgnlic", "json"] },
        { name: "All Files", extensions: ["*"] },
      ],
      properties: ["openFile"],
    });
    if (picked.canceled || picked.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }

    try {
      const raw = fs.readFileSync(picked.filePaths[0], "utf-8");
      const parsed = JSON.parse(raw) as Record<string, unknown>;

      // Layer 5 independent Electron Ed25519 signature verification before passing to engine
      const electronCheck = verifyEd25519LeaseInElectron(parsed);
      if (!electronCheck.ok) {
        return {
          ok: false,
          error: electronCheck.reason,
          message: "Licence signature verification failed in CogniTara Studio.",
        };
      }

      const res = await engine!.callInternal("POST", "/license/activate", { lease: parsed });
      maybeClearEngineLock(res.data);
      return res.data;
    } catch (err) {
      return {
        ok: false,
        error: "invalid_licence_file",
        message: err instanceof Error ? err.message : "Could not read licence file.",
      };
    }
  });

  ipcMain.handle("license:checkIn", async () => {
    const res = await engine!.callInternal("POST", "/license/checkin", {
      cloud_url: cloudAuth?.getCloudUrl(),
    });
    maybeClearEngineLock(res.data);
    return res.data;
  });

  ipcMain.handle("license:recheck", async () => {
    const res = await engine!.callInternal("POST", "/license/recheck", {});
    maybeClearEngineLock(res.data);
    return res.data;
  });

  async function claimSingleUseHqTrial(schoolName?: string): Promise<any> {
    if (!cloudAuth) {
      return { ok: false, error: "cloud_unavailable", message: "CogniTara Cloud service is unavailable." };
    }
    const lic = await engine!.getLicenseStatus().catch(() => null);
    if (!lic || !lic.hwid_hash) {
      return { ok: false, error: "hwid_unavailable", message: "Could not read this computer's hardware ID." };
    }
    if (lic.trial_used_locally) {
      return {
        ok: false,
        error: "trial_already_used",
        message: "A free trial has already been used on this computer. Enter a licence key or redeem code to continue.",
      };
    }
    const claimRes = await cloudAuth.claimTrial({
      hwid_hash: lic.hwid_hash,
      display_hwid: lic.display_hwid,
      hw_component_hashes: lic.component_hashes,
      machine_hostname: lic.hostname,
      os_version: lic.os_version,
      school_name: schoolName || undefined,
    });
    if (!claimRes?.ok || !claimRes.signed_lease) {
      return {
        ok: false,
        error: claimRes?.error || "trial_rejected",
        message: claimRes?.message || "Free trial is not available on this computer.",
      };
    }
    const electronCheck = verifyEd25519LeaseInElectron(claimRes.signed_lease);
    if (!electronCheck.ok) {
      return {
        ok: false,
        error: electronCheck.reason,
        message: "Signed trial lease failed signature verification.",
      };
    }
    const actRes = await engine!.callInternal("POST", "/license/activate", {
      lease: claimRes.signed_lease,
    });
    if (actRes.data?.ok) {
      maybeClearEngineLock(actRes.data);
      return {
        ok: true,
        status: actRes.data.status,
        free_trial_days: claimRes.free_trial_days,
        license: claimRes.license,
        message: claimRes.message,
      };
    }
    return {
      ok: false,
      error: actRes.data?.error || "vault_seal_failed",
      message: actRes.data?.message || "Could not seal trial licence on this computer.",
    };
  }

  ipcMain.handle("license:startTrial", async (_evt, schoolName?: string) => {
    return claimSingleUseHqTrial(schoolName);
  });

  ipcMain.handle("cloud:checkTrial", async () => {
    if (!cloudAuth) {
      return { ok: false, allow_trial_activation: false, free_trial_days: 0, eligible: false, reason: "cloud_unavailable" };
    }
    const lic = await engine!.getLicenseStatus().catch(() => null);
    const localUsed = Boolean(lic?.trial_used_locally);
    const res = await cloudAuth.checkTrialEligibility(lic?.hwid_hash || undefined);
    if (localUsed) {
      return {
        ...res,
        ok: true,
        eligible: false,
        already_used: true,
        reason: "trial_already_used",
        message: "A free trial has already been used on this computer. Enter a licence key or redeem code.",
      };
    }
    return res;
  });

  ipcMain.handle("cloud:claimTrial", async (_evt, schoolName?: string) => {
    return claimSingleUseHqTrial(schoolName);
  });

  ipcMain.handle("license:repairVault", async () => {
    const res = await engine!.callInternal("POST", "/license/repair-vault", {});
    maybeClearEngineLock(res.data);
    return res.data;
  });

  ipcMain.handle("server:start", async () => {
    if (maintenance) return { ok: false, message: "Please wait for maintenance to finish." };
    if (updater?.isForceUpdateBlocking()) {
      return {
        ok: false,
        error: "update_required",
        message:
          updater.getState().forceReason ||
          "A mandatory CogniTara Studio update is required by CogniTara HQ before starting the exam server.",
      };
    }
    return engine!.startLanServer();
  });

  ipcMain.handle("server:stop", async () => {
    return engine!.stopLanServer();
  });

  ipcMain.handle(
    "live:extend",
    async (_evt, payload: { exam_id: number; exam_type: string; minutes: number }) => {
      const res = await engine!.callInternal("POST", "/live-exams/extend", payload);
      return res.data;
    }
  );

  ipcMain.handle("live:pauseAll", async () => {
    const res = await engine!.callInternal("POST", "/live-exams/pause-all", {});
    return res.data;
  });

  ipcMain.handle(
    "live:resume",
    async (_evt, payload: { attempt_id: number; exam_type: string }) => {
      const res = await engine!.callInternal("POST", "/live-exams/resume", payload);
      return res.data;
    }
  );

  ipcMain.handle("backups:list", async () => {
    const res = await engine!.callInternal("GET", "/backups");
    return res.data;
  });

  ipcMain.handle("backups:create", async (_evt, kind: string) => {
    const res = await engine!.callInternal("POST", "/hot-backup", { type: kind || "manual" });
    if (res.data?.backup?.verified) backupWarning = false;
    return res.data;
  });

  ipcMain.handle("backups:restore", async (_evt, filename: string) => {
    return restoreSchoolData("/backups/restore", { filename });
  });

  ipcMain.handle("backups:delete", async (_evt, filename: string) => {
    const res = await engine!.callInternal("POST", "/backups/delete", { filename });
    return res.data;
  });

  ipcMain.handle("backups:chooseDir", async () => {
    if (!mainWindow) return { ok: false, canceled: true };
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: "Choose Backup Folder",
      defaultPath: settings.backupDir,
      properties: ["openDirectory", "createDirectory"],
    });
    if (picked.canceled || picked.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    const changed = await engine!.callInternal("POST", "/backups/set-dir", { backup_dir: picked.filePaths[0] }).catch(() => null);
    if (!changed?.data?.ok) return {ok:false,message:"Choose a writable backup folder."};
    settings = saveSettings({ ...settings, backupDir: picked.filePaths[0] });
    engine!.updateSettings(settings);

    return { ok: true, backupDir: settings.backupDir };
  });

  ipcMain.handle("backups:exportAndOpen", async () => {
    const res = await engine!.callInternal("POST", "/hot-backup", { type: "manual" });
    const targetDir = res.data?.backup?.path ? path.dirname(res.data.backup.path) : settings.backupDir;
    if (targetDir && fs.existsSync(targetDir)) {
      shell.openPath(targetDir).catch(() => {});
    }
    return res.data;
  });

  // ---- Cloud Exam Database Backups (Upload, List, Restore, Delete) ----
  ipcMain.handle("cloudBackups:list", async () => {
    if (!cloudAuth) return { ok: false, message: "Cloud service unavailable." };
    return cloudAuth.listCloudBackups();
  });

  function backupProgress(stage:string) {
    if(mainWindow && !mainWindow.isDestroyed())mainWindow.webContents.send("cloudBackups:stage",stage);
  }
  ipcMain.handle("cloudBackups:uploadNow", async (_evt, label?: string) => {
    if (!cloudAuth) return { ok: false, message: "Cloud service unavailable." };
    const sess = cloudAuth.getSession();
    if (!sess.signedIn) {
      return { ok: false, error: "unauthorized", message: "Sign in to your CogniTara Cloud account first to back up online." };
    }
    const accountToken = cloudAuth.getAccessToken();
    backupProgress("Preparing a verified snapshot");
    const snap = await engine!.callInternal<any>("POST", "/backups/export-cloud-snapshot", {});
    if(accountToken!==cloudAuth.getAccessToken())return {ok:false,message:"Account changed. Please try again."};
    if (!snap.data?.ok || !snap.data?.payload_b64) {
      return { ok: false, error: snap.data?.error || "snapshot_failed", message: snap.data?.message || "Could not create exam database snapshot." };
    }
    const up = await cloudAuth.uploadCloudBackup({
      filename: snap.data.filename,
      label: label || `Exam Backup (${new Date().toLocaleDateString()})`,
      raw_size_bytes: snap.data.raw_size_bytes,
      stats: snap.data.stats || {},
      payload_b64: snap.data.payload_b64,
      sha256: snap.data.sha256,
    }, backupProgress);
    if (up.ok && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("cloud:sessionChanged", cloudAuth.getSession());
    }
    return up;
  });

  ipcMain.handle("cloudBackups:restore", async (_evt, backupId: string) => {
    if (!cloudAuth) return { ok: false, message: "Cloud service unavailable." };
    const dl = await cloudAuth.downloadCloudBackup(String(backupId || "").trim(), backupProgress);
    if (!dl.ok || !dl.backup?.payload_b64) {
      return { ok: false, message: dl.message || "Could not download cloud backup." };
    }
    return restoreSchoolData("/backups/restore-cloud-snapshot", {
      payload_b64: dl.backup.payload_b64, sha256: dl.backup.sha256,
    });
  });

  ipcMain.handle("cloudBackups:delete", async (_evt, backupId: string) => {
    if (!cloudAuth) return { ok: false, message: "Cloud service unavailable." };
    return cloudAuth.deleteCloudBackup(String(backupId || "").trim());
  });

  // ---- Online Exam Portal (portal.cognitara.net) Controls & Two-Way Sync ----
  ipcMain.handle("portal:getStatus", async () => {
    if (!cloudAuth) return { ok: false, message: "Cloud service unavailable." };
    return cloudAuth.getOnlinePortalStatus();
  });

  ipcMain.handle("portal:setToggles", async (_evt, patch: Record<string, unknown>) => {
    if (!cloudAuth) return { ok: false, message: "Cloud service unavailable." };
    const res = await cloudAuth.updateOnlinePortalToggles(patch || {});
    if (res.ok && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("cloud:sessionChanged", cloudAuth.getSession());
    }
    return res;
  });

  ipcMain.handle("portal:syncNow", async () => {
    if (!cloudAuth) return { ok: false, message: "Cloud service unavailable." };
    // Best-effort non-blocking push of privacy-safe offline usage rollups for HQ + School Admin insights
    if (engine) {
      engine
        .callInternal<any>("GET", "/usage-telemetry-export?days=30")
        .then((exp) => {
          if (exp?.data?.ok && Array.isArray(exp.data.rows) && exp.data.rows.length > 0) {
            return cloudAuth!.pushUsageTelemetry({
              source_instance_id: String(exp.data.source_instance_id || "local"),
              rows: exp.data.rows,
            });
          }
          return null;
        })
        .catch(() => {});
    }
    return cloudAuth.syncOnlinePortalNow();
  });

  ipcMain.handle("portal:pullOnlineToDesktop", async () => {
    if (!cloudAuth) return { ok: false, message: "Cloud service unavailable." };
    const initialToken = cloudAuth.getAccessToken();
    const sess = cloudAuth.getSession();
    if (!sess.signedIn || !initialToken) {
      return { ok: false, error: "unauthorized", message: "Sign in to CogniTara Cloud first." };
    }
    const deltaRes = await cloudAuth.fetchOnlinePortalDelta();
    if (!deltaRes?.ok || !deltaRes?.delta) {
      return { ok: false, message: deltaRes?.message || "Could not download online portal changes." };
    }
    if (cloudAuth.getAccessToken() !== initialToken) {
      return { ok: false, error: "session_changed", message: "Cloud account changed during sync. Retry pull from the active account." };
    }
    if (maintenance || updater?.isInstalling()) return {ok:false, message:"Maintenance is in progress. Retry in a moment."};
    maintenance = "sync";
    let mergeRes;
    try {
      // Always protect local exam.db with a quick hot safety copy before importing cloud updates
      const safety = await engine!.callInternal("POST", "/hot-backup", { type: "pre_cloud_import" }).catch(() => null);
      if (!safety?.data?.backup?.verified) return { ok:false, message:"Import paused. Verify your local backup folder and free space first." };
      if (cloudAuth.getAccessToken() !== initialToken) {
        return { ok: false, error: "session_changed", message: "Cloud account changed before merge. Local database was not modified." };
      }
      mergeRes = await engine!.callInternal<any>("POST", "/portal/merge-online", {
        delta: deltaRes.delta,
      });
      if (!mergeRes.data?.ok) {
        return { ok: false, message: mergeRes.data?.message || "Could not merge online data into this PC's exam database." };
      }
    } finally {
      maintenance = null;
    }
    if (cloudAuth.getAccessToken() !== initialToken) {
      return {
        ...mergeRes.data,
        cloud_acknowledged: false,
      };
    }
    const ackAttemptIds: string[] = Array.isArray(mergeRes.data.acknowledged_attempt_ids)
      ? mergeRes.data.acknowledged_attempt_ids
      : [];
    const ackExamIds: number[] = Array.isArray(mergeRes.data.acknowledged_exam_ids)
      ? mergeRes.data.acknowledged_exam_ids
      : [];
    const ackQuestionIds: number[] = Array.isArray(mergeRes.data.acknowledged_question_ids)
      ? mergeRes.data.acknowledged_question_ids
      : [];
    const ackTeacherIds: number[] = Array.isArray(mergeRes.data.acknowledged_teacher_ids)
      ? mergeRes.data.acknowledged_teacher_ids
      : [];
    const ackStudentIds: number[] = Array.isArray(mergeRes.data.acknowledged_student_ids)
      ? mergeRes.data.acknowledged_student_ids
      : [];
    const ackRes = await cloudAuth
      .acknowledgeOnlinePortalDelta({
        attempt_ids: ackAttemptIds,
        exam_local_ids: ackExamIds,
        question_local_ids: ackQuestionIds,
        teacher_local_ids: ackTeacherIds,
        student_local_ids: ackStudentIds,
        exported_at: deltaRes.exported_at || null,
        mark_all_delta: true,
      })
      .catch(() => ({ ok: false }));
    return {
      ...mergeRes.data,
      cloud_acknowledged: Boolean(ackRes?.ok),
    };
  });

  // ---- Legacy School Database (exam.db) Inspection & Atomic Migration ----
  ipcMain.handle("legacyDb:pickAndInspect", async () => {
    if (!mainWindow) return { ok: false, message: "Window not ready." };
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: "Select former CogniTara database (exam.db)",
      buttonLabel: "Inspect Database",
      properties: ["openFile"],
      filters: [
        { name: "CogniTara SQLite Database", extensions: ["db", "sqlite", "sqlite3"] },
        { name: "All Files", extensions: ["*"] },
      ],
    });
    if (picked.canceled || !picked.filePaths[0]) {
      return { ok: false, canceled: true };
    }
    const filePath = picked.filePaths[0];
    const res = await engine!.callInternal<any>("POST", "/backups/inspect-legacy", {
      file_path: filePath,
    });
    if (!res.data?.ok) {
      return {
        ok: false,
        file_path: filePath,
        error: res.data?.error || "inspection_failed",
        message: res.data?.message || "Selected file is not a valid CogniTara database.",
      };
    }
    return { ...res.data, file_path: filePath };
  });

  ipcMain.handle("legacyDb:import", async (_evt, payload: { file_path: string; preserve_current_admin?: boolean; force?: boolean }) => {
    const filePath = String(payload?.file_path || "").trim();
    if (!filePath) {
      return { ok: false, error: "missing_file_path", message: "No database file selected." };
    }
    return restoreSchoolData("/backups/import-legacy", {
      file_path: filePath,
      preserve_current_admin: payload?.preserve_current_admin !== false,
      force: false,
    });
  });

  ipcMain.handle("setup:school", async (_evt, payload) => {
    const res = await engine!.callInternal<any>("POST", "/setup/school", payload);
    if (!res.data?.ok) return res.data;

    let cloudSynced = false;
    let cloudSyncMessage = "";
    if (cloudAuth && cloudAuth.getSession().signedIn) {
      const lic = await engine?.getLicenseStatus().catch(() => null);
      const syncRes = await cloudAuth
        .syncSchoolProfileToCloud({
          school_name: res.data.school?.school_name || payload?.school_name,
          school_motto: res.data.school?.school_motto ?? payload?.school_motto,
          academic_session: res.data.school?.academic_session || payload?.academic_session,
          current_term: res.data.school?.current_term || payload?.current_term,
          logo_data_url: payload?.remove_logo ? null : (res.data.school?.logo_data_url || payload?.logo_data_url || undefined),
          remove_logo: Boolean(payload?.remove_logo),
          last_lan_ip: settings.selectedLanIp || undefined,
          display_hwid: lic?.display_hwid || undefined,
        })
        .catch(() => ({ ok: false, message: "Offline. Saved locally." }));
      cloudSynced = Boolean(syncRes?.ok);
      cloudSyncMessage = syncRes?.message || "";
      if (cloudSynced && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("cloud:sessionChanged", cloudAuth.getSession());
      }
    }
    return {
      ...res.data,
      cloud_synced: cloudSynced,
      cloud_message: cloudSyncMessage,
    };
  });

  ipcMain.handle("setup:superadmin", async (_evt, payload) => {
    const res = await engine!.callInternal<any>("POST", "/setup/superadmin", payload);
    if (res.data?.ok) {
      settings = saveSettings({
        ...settings,
        adminFullName: String(payload?.full_name || settings.adminFullName || ""),
        adminUsername: String(payload?.username || settings.adminUsername || "superadmin"),
      });
      if (cloudAuth && cloudAuth.getSession().signedIn) {
        const lic = await engine?.getLicenseStatus().catch(() => null);
        await cloudAuth
          .syncSchoolProfileToCloud({
            admin_full_name: settings.adminFullName || undefined,
            admin_username: settings.adminUsername || undefined,
            last_lan_ip: settings.selectedLanIp || undefined,
            display_hwid: lic?.display_hwid || undefined,
          })
          .catch(() => {});
      }
    }
    return res.data;
  });

  ipcMain.handle("setup:complete", async (_evt, payload?: { selectedLanIp?: string }) => {
    // Enforce fully online school onboarding so account + all details appear in CogniTara HQ!
    const sess = cloudAuth?.getSession();
    if (!sess || !sess.signedIn || !sess.user) {
      return {
        ok: false,
        error: "cloud_account_required",
        message: "Connect to the internet and sign in (or register your school) before finishing first-time setup.",
      };
    }
    if (sess.user.email_verified === false) {
      return {
        ok: false,
        error: "email_verification_required",
        message: "Verify your 6-digit email OTP code before completing onboarding.",
      };
    }

    const chosenLanIp = payload?.selectedLanIp || settings.selectedLanIp || undefined;
    const setupRes = await engine?.callInternal<any>("GET", "/setup/status").catch(() => null);
    const school = setupRes?.data?.school || {};
    const lic = await engine?.getLicenseStatus().catch(() => null);

    const cloudSync = await cloudAuth!.syncSchoolProfileToCloud({
      school_name: school.school_name || sess.school?.school_name || undefined,
      school_motto: school.school_motto ?? undefined,
      academic_session: school.academic_session || undefined,
      current_term: school.current_term || undefined,
      logo_data_url: school.logo_data_url || undefined,
      admin_full_name: settings.adminFullName || sess.user.full_name || undefined,
      admin_username: settings.adminUsername || "superadmin",
      onboarding_completed: true,
      last_lan_ip: chosenLanIp || setupRes?.data?.network?.primary_lan_ip || undefined,
      display_hwid: lic?.display_hwid || undefined,
    });

    if (!cloudSync.ok) {
      return {
        ok: false,
        error: cloudSync.error || "onboarding_sync_required",
        message:
          cloudSync.message ||
          "An active internet connection is required to finish onboarding and register your school profile with CogniTara Cloud.",
      };
    }

    settings = saveSettings({
      ...settings,
      onboardingComplete: true,
      selectedLanIp: chosenLanIp || settings.selectedLanIp,
    });
    engine!.updateSettings(settings);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("cloud:sessionChanged", cloudAuth!.getSession());
    }
    return { ok: true, settings, cloud_synced: true };
  });

  ipcMain.handle("settings:get", async () => {
    return settings;
  });

  ipcMain.handle("settings:update", async (_evt, partial: Partial<StudioSettings>) => {
    const nextPort =
      typeof partial.port === "number" && partial.port >= 1024 && partial.port <= 65535
        ? Math.floor(partial.port)
        : settings.port;

    if ((nextPort !== settings.port || (partial.lanOnly !== undefined && partial.lanOnly !== settings.lanOnly))
        && ["starting","running","stopping"].includes(engine!.getLanState())) {
      return {ok:false, message:"Stop the server before changing network settings."};
    }
    settings = saveSettings({
      ...settings,
      ...partial,
      port: nextPort,
    });
    engine!.updateSettings(settings);
    applyStartupLoginItem();
    if (partial.backupSchedule !== undefined) configureAutoBackupTimer();
    if (typeof partial.autoUpdate === "boolean") {
      updater?.syncAutoUpdateSetting();
    }
    tray?.refresh();

    if (mainWindow && !mainWindow.isDestroyed() && partial.theme) {
      mainWindow.setBackgroundColor(partial.theme === "dark" ? "#111112" : "#EFEFEF");
    }
    return { ok: true, settings };
  });

  ipcMain.handle("window:action", async (_evt, action: "minimize" | "maximize" | "close") => {
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false };
    if (action === "minimize") {
      if (!mainWindow.isMinimizable()) mainWindow.setMinimizable(true);
      mainWindow.minimize();
      return { ok: true };
    }
    if (action === "maximize") {
      if (currentWindowMode === "boot") {
        setWindowMode("studio");
      }
      if (!mainWindow.isResizable()) mainWindow.setResizable(true);
      if (!mainWindow.isMaximizable()) mainWindow.setMaximizable(true);
      const wasMaximized = mainWindow.isMaximized();
      if (wasMaximized) {
        mainWindow.unmaximize();
        if (mainWindow.isMaximized()) {
          mainWindow.restore();
        }
      } else {
        mainWindow.maximize();
      }
      broadcastMaximizedState();
      setTimeout(broadcastMaximizedState, 60);
      return { ok: true, maximized: !wasMaximized };
    }
    if (action === "close") {
      await handleWindowCloseRequest();
      return { ok: true };
    }
    return { ok: false };
  });

  ipcMain.handle("window:setMode", (_evt, mode: "boot" | "studio") => {
    setWindowMode(mode);
  });

  ipcMain.handle("shell:openExternal", (_evt, url: string) => {
    if (isSafeExternalUrl(url)) {
      return shell.openExternal(url);
    }
    return Promise.resolve();
  });

  ipcMain.handle("shell:dateSettings", () => {
    if (process.platform === "win32") {
      return shell.openExternal("ms-settings:dateandtime");
    }
    return Promise.resolve();
  });

  // ---- Direct In-App Auto-Updater (Delta Patch + HQ Update Policy) ----
  ipcMain.handle("updater:getState", () => {
    return updater ? updater.getState() : null;
  });

  ipcMain.handle("updater:getPolicy", async () => {
    if (!updater) return null;
    return updater.fetchUpdatePolicy().catch(() => updater!.getPolicy());
  });

  ipcMain.handle("updater:check", async () => {
    return updater ? updater.checkForUpdates() : null;
  });

  ipcMain.handle("updater:download", async () => {
    return updater ? updater.downloadUpdate() : { ok: false };
  });

  ipcMain.handle("updater:cancel", () => {
    return updater ? updater.cancelDownload() : { ok: false };
  });

  ipcMain.handle("updater:install", async () => {
    return updater ? updater.installUpdateNow() : { ok: false };
  });

  ipcMain.handle("updater:installViaSetup", async () => {
    return updater ? updater.installViaSetup() : { ok: false };
  });

  // ---- CogniTara Cloud Account (Neon Postgres + Vercel + Offline Cache) ----
  ipcMain.handle("cloud:getSession", () => {
    return cloudAuth ? cloudAuth.getSession() : null;
  });

  ipcMain.handle("cloud:signUp", async (_evt, payload) => {
    if (!cloudAuth) return { ok: false, error: "cloud_unavailable" };
    const lic = await engine?.getLicenseStatus().catch(() => null);
    const res = await cloudAuth.signUp({
      ...payload,
      display_hwid: lic?.display_hwid || undefined,
    });
    if (res.ok) {
      engine?.syncCloudContext(cloudAuth.getActiveBearerToken(), cloudAuth.getCloudUrl()).catch(() => {});
    }
    if (res.ok && res.session && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("cloud:sessionChanged", res.session);
    }
    return res;
  });

  ipcMain.handle("cloud:requestReset", (_event, email) =>
    cloudAuth?.resetPassword(email) ?? { ok: false, message: "Cloud is unavailable." });
  ipcMain.handle("cloud:confirmReset", (_event, { email, code, new_password }) =>
    cloudAuth?.resetPassword(email, { code, new_password }) ?? { ok: false, message: "Cloud is unavailable." });

  ipcMain.handle("cloud:signIn", async (_evt, payload) => {
    if (!cloudAuth) return { ok: false, error: "cloud_unavailable" };
    const lic = await engine?.getLicenseStatus().catch(() => null);
    const res = await cloudAuth.signIn({
      ...payload,
      display_hwid: lic?.display_hwid || undefined,
    });
    if (res.ok) {
      engine?.syncCloudContext(cloudAuth.getActiveBearerToken(), cloudAuth.getCloudUrl()).catch(() => {});
    }
    if (res.ok && res.session && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("cloud:sessionChanged", res.session);
    }
    return res;
  });

  ipcMain.handle("cloud:verifyOtp", async (_evt, payload) => {
    if (!cloudAuth) return { ok: false, error: "cloud_unavailable" };
    const lic = await engine?.getLicenseStatus().catch(() => null);
    const res = await cloudAuth.verifyOtp({
      ...payload,
      display_hwid: lic?.display_hwid || undefined,
    });
    if (res.ok) {
      engine?.syncCloudContext(cloudAuth.getActiveBearerToken(), cloudAuth.getCloudUrl()).catch(() => {});
    }
    if (res.ok && res.session && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("cloud:sessionChanged", res.session);
    }
    return res;
  });

  ipcMain.handle("cloud:resendOtp", async (_evt, payload) => {
    if (!cloudAuth) return { ok: false, error: "cloud_unavailable" };
    return cloudAuth.resendOtp(payload);
  });

  ipcMain.handle("cloud:sync", async () => {
    if (!cloudAuth) return { ok: false, error: "cloud_unavailable" };
    const res = await cloudAuth.syncProfile();
    engine?.syncCloudContext(cloudAuth.getActiveBearerToken(), cloudAuth.getCloudUrl()).catch(() => {});
    if (res.session && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("cloud:sessionChanged", res.session);
    }
    return res;
  });

  ipcMain.handle("cloud:signOut", async () => {
    if (!cloudAuth) return { ok: false };
    const res = await cloudAuth.signOut();
    engine?.syncCloudContext("", cloudAuth.getCloudUrl()).catch(() => {});
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("cloud:sessionChanged", res.session);
    }
    return res;
  });

  // ---- Cloud Licence Activation (Key / Redeem Code / Signed Lease) ----
  async function activateSignedLeaseLocally(
    signedLease: Record<string, unknown> | null | undefined,
    fallbackLicenseKey?: string | null
  ): Promise<any> {
    if (signedLease && typeof signedLease === "object" && signedLease.payload && signedLease.ed25519_sig) {
      const electronCheck = verifyEd25519LeaseInElectron(signedLease);
      if (electronCheck.ok) {
        const actRes = await engine!.callInternal("POST", "/license/activate", { lease: signedLease });
        if (actRes.data?.ok) return actRes.data;
      }
    }
    if (fallbackLicenseKey) {
      const actRes = await engine!.callInternal("POST", "/license/activate", {
        license_key: fallbackLicenseKey,
        cloud_url: cloudAuth?.getCloudUrl(),
      });
      return actRes.data;
    }
    return { ok: false, error: "no_activatable_lease" };
  }

  ipcMain.handle("cloud:activateLicense", async (_evt, licenseKey?: string) => {
    if (!cloudAuth) return { ok: false, message: "Cloud service unavailable." };
    const syncRes = await cloudAuth.syncProfile().catch(() => null);
    const session = syncRes?.session || cloudAuth.getSession();
    const list = Array.isArray(session.licenses) ? session.licenses : [];
    const target = licenseKey
      ? list.find((l) => l.license_key === licenseKey)
      : list.find((l) => String(l.status || "").toLowerCase() === "active") || list[0];
    if (!target) {
      return { ok: false, error: "no_cloud_license", message: "No active licence found on this CogniTara Cloud account yet." };
    }
    const act = await activateSignedLeaseLocally(target.signed_lease_json, target.license_key);
    if (act && act.ok) {
      maybeClearEngineLock(act);
      return { ok: true, status: act.status, license_key: target.license_key };
    }
    return {
      ok: false,
      error: act?.error || "activation_failed",
      message: act?.message || "Could not activate the cloud licence on this computer.",
    };
  });

  ipcMain.handle(
    "cloud:redeemCode",
    async (_evt, payload: string | { code: string; school_name?: string; email?: string }) => {
      if (!cloudAuth) return { ok: false, message: "Cloud service unavailable." };
      const normalized =
        typeof payload === "string"
          ? { code: payload }
          : payload && typeof payload === "object"
          ? payload
          : { code: "" };
      const cleanCode = String(normalized.code || "").trim().toUpperCase();
      if (!cleanCode) {
        return { ok: false, error: "missing_code", message: "Enter a redeem code first." };
      }
      const sess = cloudAuth.getSession();
      const lic = await engine!.getLicenseStatus().catch(() => null);
      const redeemRes = await cloudAuth.redeemCode({
        code: cleanCode,
        school_name: normalized.school_name || sess?.school?.school_name || undefined,
        email: normalized.email || sess?.user?.email || undefined,
        hwid_hash: lic?.hwid_hash || undefined,
        display_hwid: lic?.display_hwid || undefined,
        hw_component_hashes: lic?.component_hashes || undefined,
        machine_hostname: lic?.hostname || undefined,
        os_version: lic?.os_version || undefined,
      });
      if (!redeemRes?.ok) {
        return redeemRes;
      }
      const act = await activateSignedLeaseLocally(
        redeemRes.signed_lease || redeemRes.license?.signed_lease_json,
        redeemRes.license?.license_key
      );
      if (act && act.ok) {
        maybeClearEngineLock(act);
        if (sess?.signedIn) {
          cloudAuth
            .syncProfile()
            .then((syncR) => {
              if (syncR?.session && mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send("cloud:sessionChanged", syncR.session);
              }
            })
            .catch(() => {});
        }
        return {
          ok: true,
          status: act.status,
          license: redeemRes.license,
          duration_label: redeemRes.duration_label,
          message: redeemRes.message || "Redeem code activated on this computer.",
        };
      }
      return {
        ok: false,
        error: act?.error || "activation_failed",
        message: act?.message || "Redeem code accepted, but sealing the local licence vault failed.",
      };
    }
  );

  // ---- Desktop Error Reporting to CogniTara HQ (/hq) ----
  ipcMain.handle(
    "support:reportError",
    async (
      _evt,
      payload: {
        category?: string;
        subject: string;
        description: string;
        include_diagnostics?: boolean;
      }
    ) => {
      if (!cloudAuth) return { ok: false, message: "Cloud service unavailable." };
      const sess = cloudAuth.getSession();
      const lic = await engine?.getLicenseStatus().catch(() => null);
      const setupRes = await engine?.callInternal<any>("GET", "/setup/status").catch(() => null);
      const diagnostics: Record<string, unknown> = payload?.include_diagnostics === false
        ? {}
        : {
            app_version: getInstalledAppVersion(),
            platform: process.platform,
            arch: process.arch,
            server_state: engine?.getLanState() || "stopped",
            port: settings.port,
            selected_lan_ip: settings.selectedLanIp,
            auto_update: settings.autoUpdate,
            lock_state: lic?.lock_state || "UNKNOWN",
            plan_tier: lic?.plan_tier || null,
            display_hwid: lic?.display_hwid || null,
            update_status: updater?.getState()?.status || "idle",
          };

      return cloudAuth.submitErrorReport({
        category: payload?.category || "bug",
        subject: String(payload?.subject || "").trim(),
        description: String(payload?.description || "").trim(),
        school_name: setupRes?.data?.school?.school_name || sess?.school?.school_name || undefined,
        school_email: sess?.user?.email || sess?.school?.contact_email || undefined,
        display_hwid: lic?.display_hwid || undefined,
        diagnostics,
      });
    }
  );

  // ---- In-App School Reviews & Post-Stop Improvement Feedback ----
  const getFeedbackStateSafe = () => ({
    hasRated: Boolean(settings.feedbackState?.hasRated),
    lastPromptAt: Number(settings.feedbackState?.lastPromptAt || 0),
    totalStops: Number(settings.feedbackState?.totalStops || 0),
    stopsSincePrompt: Number(settings.feedbackState?.stopsSincePrompt || 0),
    lastImproveAt: Number(settings.feedbackState?.lastImproveAt || 0),
  });

  const patchFeedbackState = (patch: Partial<NonNullable<StudioSettings["feedbackState"]>>) => {
    const nextFb = { ...getFeedbackStateSafe(), ...patch };
    settings = saveSettings({ ...settings, feedbackState: nextFb });
    return nextFb;
  };

  ipcMain.handle("reviews:mine", async () => {
    if (!cloudAuth) return { ok: false, message: "Cloud service unavailable." };
    const res = await cloudAuth.getMySchoolReview();
    if (res?.ok && res?.review) {
      patchFeedbackState({ hasRated: true });
    }
    return res;
  });

  ipcMain.handle("reviews:submit", async (_evt, payload) => {
    if (!cloudAuth) return { ok: false, message: "Cloud service unavailable." };
    const res = await cloudAuth.submitSchoolReview(payload);
    if (res?.ok) {
      patchFeedbackState({
        hasRated: true,
        lastPromptAt: Date.now(),
        stopsSincePrompt: 0,
      });
    }
    return res;
  });

  ipcMain.handle("feedback:getState", async () => {
    return { ok: true, state: getFeedbackStateSafe() };
  });

  ipcMain.handle("feedback:updateState", async (_evt, patch) => {
    if (!patch || typeof patch !== "object") {
      return { ok: true, state: getFeedbackStateSafe() };
    }
    const next = patchFeedbackState(patch);
    return { ok: true, state: next };
  });

  ipcMain.handle("feedback:submit", async (_evt, payload) => {
    if (!cloudAuth) return { ok: false, message: "Cloud service unavailable." };
    const res = await cloudAuth.submitAppFeedback(payload || {});
    if (res?.ok) {
      patchFeedbackState({
        lastImproveAt: Date.now(),
        lastPromptAt: Date.now(),
        stopsSincePrompt: 0,
      });
    }
    return res;
  });
}

function broadcastUpdateState(nextState: UpdateStatusState): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("updater:statusChanged", nextState);
  }
}

// Database swaps and installer handoff share one maintenance lock. A busy
// or unreachable control process is never interpreted as an empty exam hall.
let maintenance: "restore" | "update" | "sync" | null = null;
let restartAfterUpdate = false;

async function checkExamActivity(): Promise<void> {
  if (!engine || ["starting","stopping"].includes(engine.getLanState())) {
    throw new Error("Wait for the exam server to finish starting or stopping.");
  }
  const status = await engine.callInternal("GET", "/maintenance-status").catch(() => null);
  if (!status?.data?.ok || !Number.isInteger(status.data.attempts)) {
    throw new Error("Studio could not verify exam activity. Reconnect to the server and retry.");
  }
  const n = status.data.attempts;
  if (n > 0) throw new Error(`${n} unfinished exam attempt${n === 1 ? "" : "s"}. Finish or submit all attempts, including paused exams, before continuing.`);
}

async function restoreSchoolData(route: string, payload: object) {
  if (!engine || maintenance || updater?.isInstalling()) return {ok:false, message:"Maintenance is already in progress."};
  maintenance = "restore";
  let resume = false;
  let result;
  try {
    await checkExamActivity();
    resume = engine.getLanState() === "running";
    if (resume) await engine.stopLanServer();
    await checkExamActivity();
    result = (await engine.callInternal("POST", route, payload)).data;
  } catch (err) {
    result = {ok:false, message: err instanceof Error ? err.message : "Could not restore this database."};
  } finally {
    try {
      if (resume && !(await engine.startLanServer().catch(() => null))?.ok) {
        result = {...result, restartRequired:true};
      }
    } finally { maintenance = null; }
  }
  return result;
}

async function confirmBeforeUpdateInstall(): Promise<boolean> {
  if (maintenance) throw new Error("Wait for the current maintenance operation to finish.");
  await checkExamActivity();
  return true;
}

async function shutdownServicesForUpdate(): Promise<void> {
  if (!engine || maintenance) throw new Error("Wait for school maintenance to finish.");
  maintenance = "update";
  restartAfterUpdate = false;
  await checkExamActivity();
  restartAfterUpdate = engine.getLanState() === "running";
  if (restartAfterUpdate) await engine.stopLanServer();
  await checkExamActivity();
  const copy = await engine.callInternal("POST", "/hot-backup", {type:"pre_update"});
  if (!copy.data?.ok || !copy.data.backup?.verified) {
    throw new Error("The safety backup failed. Check the backup folder and free space before updating.");
  }
  await engine.shutdownAll();
}

async function recoverAfterUpdateFailure(): Promise<void> {
  if (!engine || maintenance !== "update") return;
  try {
    if (!await engine.resumeControl() || (restartAfterUpdate && !(await engine.startLanServer()).ok)) {
      throw new Error("Reopen Studio to restart the exam server.");
    }
  } finally {
    restartAfterUpdate = false;
    maintenance = null;
  }
}

function finalizeExitForUpdate(): void {
  isQuitting = true;
  if (licenseWatchdogTimer) clearInterval(licenseWatchdogTimer);
  if (autoBackupTimer) clearInterval(autoBackupTimer);
  updater?.dispose();
  tray?.destroy();
}

app.whenReady().then(async () => {
  if (!gotLock) return;
  settings = loadSettings();
  applyStartupLoginItem();

  cloudAuth = new CloudAuthManager();
  engine = new EngineManager(
    settings,
    (nextState) => {
      broadcastServerState(nextState);
    },
    () => cloudAuth?.getActiveBearerToken() || ""
  );
  updater = new StudioUpdater({
    onStatusChanged: (st) => broadcastUpdateState(st),
    onConfirmBeforeInstall: () => confirmBeforeUpdateInstall(),
    onShutdownServicesForInstall: shutdownServicesForUpdate,
    onInstallFailed: recoverAfterUpdateFailure,
    onFinalizeExitForInstall: () => finalizeExitForUpdate(),
    getAutoUpdateEnabled: () => settings.autoUpdate !== false,
    getCloudUrl: () => cloudAuth?.getCloudUrl() || "https://cognitara.net",
    getDataDir: () =>
      process.platform === "win32"
        ? path.join(process.env.PROGRAMDATA || "C:\\ProgramData", "CogniTara")
        : app.getPath("userData"),
  });
  recentUpdateSuccess = updater.consumeRecentUpdateCompletion();

  registerIpcHandlers();
  createWindow();

  tray = new StudioTray({
    getWindow: () => mainWindow,
    getServerState: () => engine?.getLanState() || "stopped",
    getPort: () => settings.port,
    onToggleServer: () => {
      if (!engine) return;
      if (engine.getLanState() === "running") {
        engine.stopLanServer().catch(() => {});
      } else if (!maintenance && !updater?.isForceUpdateBlocking()) {
        engine.startLanServer().catch(() => {});
      } else if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
    },
    onRequestQuit: () => {
      requestSafeQuit().catch(() => {});
    },
  });
  tray.init();

  updater.init();
  configureAutoBackupTimer();
  startLicenseWatchdog();

  // Opportunistic silent cloud sync in background (never blocks offline launch)
  if (cloudAuth.getSession().signedIn) {
    cloudAuth
      .syncProfile()
      .then((res) => {
        if (res.session && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send("cloud:sessionChanged", res.session);
        }
      })
      .catch(() => {});
  }
});

app.on("before-quit", () => {
  isQuitting = true;
  if (licenseWatchdogTimer) {
    clearInterval(licenseWatchdogTimer);
    licenseWatchdogTimer = null;
  }
  if (autoBackupTimer) {
    clearInterval(autoBackupTimer);
    autoBackupTimer = null;
  }
  updater?.dispose();
  engine?.shutdownAll().catch(() => {});
});

app.on("will-quit", () => {
  engine?.forceKillAllSync();
});

app.on("window-all-closed", () => {
  // Keep alive in Windows System Tray unless explicitly quitting
  if (isQuitting) {
    app.quit();
  }
});
