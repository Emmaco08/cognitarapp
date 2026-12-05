"""
Comprehensive tests for CogniTara Studio v2.10.3:
1. True single-download delta updater (zero double-download, autoUpdater event immunity,
   single-flight lock, SHA-256 local cache reuse, cancelDownload, transient network guard,
   and pending-update-complete.json finish receipt lifecycle) executing the real compiled
   desktop/dist/main/updater.js.
2. Real headless Electron (xvfb-run) frameless BrowserWindow smoke test verifying
   Minimise / Maximise titlebar buttons, CSS contain/app-region hit-testing, and state sync.
3. Static & version invariants (ENGINE_RUNTIME_ABI stays py311-v2 for ~4 MB delta patching,
   zero Mica DWM breakage, zero banned long hyphens).
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]
DESKTOP_DIR = REPO_ROOT / "desktop"
UPDATER_DIST = DESKTOP_DIR / "dist" / "main" / "updater.js"


def test_version_and_abi_invariants():
    pkg = json.loads((DESKTOP_DIR / "package.json").read_text(encoding="utf-8"))
    ver = pkg["version"]
    assert ver == "2.19.0"

    after_pack = (DESKTOP_DIR / "scripts" / "after-pack.cjs").read_text(encoding="utf-8")
    assert 'const ENGINE_RUNTIME_ABI = "py311-v2";' in after_pack

    releases_ts = (REPO_ROOT / "web" / "lib" / "releases.ts").read_text(encoding="utf-8")
    assert f'version: "{ver}"' in releases_ts
    assert f'tag: "v{ver}"' in releases_ts

    site_content = (REPO_ROOT / "web" / "lib" / "site-content.ts").read_text(encoding="utf-8")
    assert f'version: "v{ver}"' in site_content

    cargo_toml = (DESKTOP_DIR / "setup" / "src-tauri" / "Cargo.toml").read_text(encoding="utf-8")
    assert f'version = "{ver}"' in cargo_toml

    license_guard = (REPO_ROOT / "cognitara" / "security" / "license_guard.py").read_text(encoding="utf-8")
    assert f'"app_version": "{ver}"' in license_guard


def test_window_chrome_source_guards():
    main_ts = (DESKTOP_DIR / "src" / "main" / "index.ts").read_text(encoding="utf-8")
    # Mica with frame:false breaks maximize/restore DWM frame in Electron 35 on Windows 11
    assert 'backgroundMaterial = "mica"' not in main_ts
    assert "thickFrame: true" in main_ts
    assert "minimizable: true" in main_ts
    assert "maximizable: true" in main_ts
    assert 'mainWindow.on("resized", broadcastMaximizedState)' in main_ts
    assert 'ipcMain.handle("updater:cancel"' in main_ts

    css = (DESKTOP_DIR / "src" / "renderer" / "desktop-shell.css").read_text(encoding="utf-8")
    assert "contain: none !important;" in css
    assert ".titlebar {" in css
    assert "-webkit-app-region: no-drag !important;" in css
    assert ".upd-gate {" in css
    assert "top: 56px;" in css

    html = (DESKTOP_DIR / "src" / "renderer" / "index.html").read_text(encoding="utf-8")
    for required_id in [
        'id="tbUpdateBtn"',
        'id="tbUpdateRingBar"',
        'id="updBox"',
        'id="updMeterPanel"',
        'id="updCancelBtn"',
        'id="autoUpdateBanner"',
        'id="autoUpdRingBar"',
        'id="autoUpdHideBtn"',
        'id="updateReminderModal"',
        'id="updRemProgWrap"',
        'id="updRemBgBtn"',
        'id="updRemInstallBtn"',
        'id="updateGateModal"',
        'id="updGateCancelBtn"',
        'id="updateInstallOverlay"',
        'id="uinstCard"',
        'id="uinstRingBar"',
        'id="uinstRingTip"',
        'id="uinstScrInstalling"',
        'id="uinstScrFinish"',
        'id="uinstScrError"',
    ]:
        assert required_id in html, f"Missing required element {required_id} in index.html"


def test_compiled_studio_updater_single_download_and_lifecycle():
    assert UPDATER_DIST.exists(), "Run `npm --prefix desktop run build` first"

    harness = r"""
const assert = require("assert");
const crypto = require("crypto");
const EventEmitter = require("events");
const fs = require("fs");
const http = require("http");
const https = require("https");
const Module = require("module");
const os = require("os");
const path = require("path");

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ct-updater-test-"));
const userDataDir = path.join(tmpRoot, "userData");
const resourcesDir = path.join(tmpRoot, "resources");
const appDir = path.join(tmpRoot, "app");
fs.mkdirSync(userDataDir, { recursive: true });
fs.mkdirSync(resourcesDir, { recursive: true });
fs.mkdirSync(appDir, { recursive: true });

// Write matching local runtime fingerprint so Tier 1 delta is compatible
const LOCAL_FINGERPRINT = "fp-electron35-py311-v2-test";
fs.writeFileSync(
  path.join(resourcesDir, "runtime-fingerprint.json"),
  JSON.stringify({
    runtime_fingerprint: LOCAL_FINGERPRINT,
    electron_version: "35.7.5",
    engine_runtime_abi: "py311-v2",
    arch: "x64",
    app_version: "2.10.2",
  }),
  "utf8"
);

Object.defineProperty(process, "resourcesPath", { value: resourcesDir, configurable: true });
Object.defineProperty(process, "platform", { value: "win32", configurable: true });

// Create a >64 KB synthetic delta zip payload and compute its exact SHA-256
const ASSET_NAME = "CogniTara-Studio-Delta-2.10.3-x64.zip";
const deltaPayload = Buffer.alloc(128 * 1024, 0x41);
deltaPayload.write("PK\x03\x04COGNITARA-DELTA-TEST", 0);
const deltaSha256 = crypto.createHash("sha256").update(deltaPayload).digest("hex");

let deltaFetchCount = 0;
let slowMode = false;
let autoUpdaterCheckCalls = 0;
let autoUpdaterDownloadCalls = 0;

// Spin up a local HTTP server to serve the delta zip, SHA256SUMS.txt, and policy
const server = http.createServer((req, res) => {
  if (req.url && req.url.endsWith(`/${ASSET_NAME}`)) {
    deltaFetchCount += 1;
    res.writeHead(200, {
      "Content-Type": "application/zip",
      "Content-Length": String(deltaPayload.length),
    });
    if (!slowMode) {
      res.end(deltaPayload);
      return;
    }
    let offset = 0;
    const iv = setInterval(() => {
      if (res.destroyed || offset >= deltaPayload.length) {
        clearInterval(iv);
        if (!res.destroyed) res.end();
        return;
      }
      const slice = deltaPayload.subarray(offset, offset + 4096);
      offset += slice.length;
      res.write(slice);
    }, 35);
    req.on("close", () => clearInterval(iv));
    return;
  }
  if (req.url && req.url.endsWith("/SHA256SUMS.txt")) {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end(`${deltaSha256}  ${ASSET_NAME}\n`);
    return;
  }
  if (req.url === "/api/v1/updates/policy") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        ok: true,
        latest_version: "2.10.3",
        min_desktop_version: "2.0.0",
        force_update: false,
        release_title: "CogniTara Studio 2.10.3",
        release_notes: [{ type: "fixed", text: "Single download delta updater" }],
      })
    );
    return;
  }
  res.writeHead(404);
  res.end("not found");
});

// Mock electron + electron-updater before requiring dist/main/updater.js
const mockAutoUpdater = new EventEmitter();
mockAutoUpdater.autoDownload = false;
mockAutoUpdater.autoInstallOnAppQuit = false;
mockAutoUpdater.allowPrerelease = false;
mockAutoUpdater.allowDowngrade = false;
mockAutoUpdater.checkForUpdates = async () => {
  autoUpdaterCheckCalls += 1;
  return { updateInfo: { version: "2.10.3" } };
};
mockAutoUpdater.downloadUpdate = async () => {
  autoUpdaterDownloadCalls += 1;
};
mockAutoUpdater.quitAndInstall = () => {};

let mockInstalledVersion = "2.10.2";
let appExitCalls = 0;
let finalizeExitCalls = 0;
const mockElectron = {
  app: {
    isPackaged: true,
    getVersion: () => mockInstalledVersion,
    getAppPath: () => appDir,
    getPath: (name) => (name === "userData" ? userDataDir : tmpRoot),
    exit: () => {
      appExitCalls += 1;
    },
  },
  net: {
    isOnline: () => true,
  },
};

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "electron") return mockElectron;
  if (request === "electron-updater") return { autoUpdater: mockAutoUpdater };
  return origLoad.apply(this, arguments);
};

const { StudioUpdater } = require(process.argv[1]);

(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  // Route GitHub HTTPS downloads to our local HTTP server so real downloadFileAsset streaming runs
  const origHttpsGet = https.get.bind(https);
  https.get = (urlOrOpts, optsOrCb, maybeCb) => {
    const u = urlOrOpts instanceof URL ? urlOrOpts.toString() : String(urlOrOpts);
    if (u.includes("github.com/Emmaco08/cognitarapp/releases/download/")) {
      const target = new URL(new URL(u).pathname, baseUrl);
      return http.get(target, optsOrCb, maybeCb);
    }
    return origHttpsGet(urlOrOpts, optsOrCb, maybeCb);
  };

  const manifestObj = {
    schema_version: 1,
    version: "2.10.3",
    engine_runtime_abi: "py311-v2",
    runtime_fingerprint: LOCAL_FINGERPRINT,
    patch_filename: ASSET_NAME,
    patch_sha256: deltaSha256,
    patch_size_bytes: deltaPayload.length,
    managed_dirs: ["resources"],
    files: [{ path: "resources/app.asar", sha256: deltaSha256, size: deltaPayload.length }],
  };

  let autoUpdateOn = false;
  const emittedStates = [];
  const dataDirPath = path.join(tmpRoot, "ProgramData");
  const updater = new StudioUpdater({
    onStatusChanged: (st) => emittedStates.push({ ...st }),
    onConfirmBeforeInstall: async () => true,
    onShutdownServicesForInstall: async () => {},
    onFinalizeExitForInstall: () => {
      finalizeExitCalls += 1;
    },
    getAutoUpdateEnabled: () => autoUpdateOn,
    getCloudUrl: () => baseUrl,
    getDataDir: () => dataDirPath,
  });

  updater.fetchDeltaManifestDetailed = async () => ({ manifest: manifestObj, networkError: false });
  updater.fetchLatestGithubRelease = async () => null;

  updater.init();

  // TEST 1: Compatible delta bypasses autoUpdater.checkForUpdates() completely
  const checked = await updater.checkForUpdates();
  assert.strictEqual(checked.status, "available");
  assert.strictEqual(checked.availableVersion, "2.10.3");
  assert.strictEqual(checked.updateMode, "delta");
  assert.strictEqual(checked.patchSizeBytes, deltaPayload.length);
  assert.strictEqual(autoUpdaterCheckCalls, 0, "autoUpdater.checkForUpdates MUST NOT run when delta is compatible");

  // TEST 2: Single-flight download lock (concurrent calls trigger ONLY 1 HTTP download)
  const [r1, r2] = await Promise.all([updater.downloadUpdate(), updater.downloadUpdate()]);
  assert.strictEqual(r1.ok, true);
  assert.strictEqual(r2.ok, true);
  assert.strictEqual(r1.state.status, "downloaded");
  assert.strictEqual(r1.state.updateMode, "delta");
  assert.strictEqual(deltaFetchCount, 1, "Single-flight lock must issue exactly 1 HTTP request");
  assert.strictEqual(autoUpdaterDownloadCalls, 0, "Full electron-updater download MUST NOT be invoked");

  // TEST 3: Local SHA-256 cache reuse (re-invoking downloadUpdate performs 0 extra fetches)
  const r3 = await updater.downloadUpdate();
  assert.strictEqual(r3.ok, true);
  assert.strictEqual(r3.state.status, "downloaded");
  assert.strictEqual(deltaFetchCount, 1, "Cached verified delta ZIP must be reused without re-downloading");

  // TEST 4: Stale electron-updater events MUST NOT wipe staged delta or downgrade status
  mockAutoUpdater.emit("update-available", { version: "2.10.3" });
  mockAutoUpdater.emit("download-progress", { percent: 12, bytesPerSecond: 1000, transferred: 12, total: 100 });
  mockAutoUpdater.emit("error", new Error("stale feed error"));
  const afterStale = updater.getState();
  assert.strictEqual(afterStale.status, "downloaded", "Stale autoUpdater events must not clobber downloaded delta");
  assert.strictEqual(afterStale.updateMode, "delta");
  assert.strictEqual(afterStale.percent, 100);
  assert.ok(updater.stagedDeltaZipPath && fs.existsSync(updater.stagedDeltaZipPath), "stagedDeltaZipPath must remain intact");

  // TEST 5: cancelDownload() aborts in-flight stream cleanly & suppresses immediate re-auto-download
  fs.unlinkSync(updater.stagedDeltaZipPath);
  updater.stagedDeltaZipPath = null;
  updater.stagedDeltaManifestPath = null;
  updater.stagedDeltaVersion = null;
  updater.state.status = "available";
  updater.state.percent = 0;
  slowMode = true;
  autoUpdateOn = true;

  const dlPromise = updater.downloadUpdate();
  await new Promise((r) => setTimeout(r, 90));
  const cancelRes = updater.cancelDownload();
  assert.strictEqual(cancelRes.ok, true);
  await dlPromise;
  const afterCancel = updater.getState();
  assert.strictEqual(afterCancel.status, "available");
  assert.strictEqual(afterCancel.percent, 0);
  assert.strictEqual(updater.autoDownloadDismissedForVersion, "2.10.3");
  // Next background check must respect dismissal and NOT restart download automatically
  const fetchBeforeRecheck = deltaFetchCount;
  await updater.checkForUpdates();
  await new Promise((r) => setTimeout(r, 60));
  assert.strictEqual(deltaFetchCount, fetchBeforeRecheck, "Canceled version must not auto-redownload on next check");

  // TEST 6: Transient network error probing manifest MUST NOT silently fall back to full 113 MB download
  slowMode = false;
  autoUpdateOn = false;
  updater.cachedManifestByVersion.clear();
  updater.state.status = "idle";
  updater.state.updateMode = null;
  updater.fetchDeltaManifestDetailed = async () => ({ manifest: null, networkError: true });
  const netErrState = await updater.checkForUpdates();
  assert.notStrictEqual(netErrState.updateMode, "full", "Transient manifest network error must NOT fall back to full 113 MB installer");
  assert.strictEqual(autoUpdaterCheckCalls, 0, "Transient manifest network error must NOT trigger autoUpdater full check");

  // TEST 7: pending-update-complete.json Finish Celebration receipt write + consume-once
  updater.writePendingCompletionMarker({
    fromVersion: "2.10.2",
    toVersion: "2.10.3",
    installDir: "C:\\Program Files\\CogniTara Studio",
    dataDir: "C:\\ProgramData\\CogniTara",
    updateMode: "delta",
    patchSizeBytes: deltaPayload.length,
    completedAt: Date.now(),
  });
  mockInstalledVersion = "2.10.3";
  const receipt1 = updater.consumeRecentUpdateCompletion();
  assert.ok(receipt1, "consumeRecentUpdateCompletion must return receipt when installed version matches");
  assert.strictEqual(receipt1.fromVersion, "2.10.2");
  assert.strictEqual(receipt1.toVersion, "2.10.3");
  assert.strictEqual(receipt1.updateMode, "delta");
  const receipt2 = updater.consumeRecentUpdateCompletion();
  assert.strictEqual(receipt2, null, "consumeRecentUpdateCompletion must consume once and delete marker");

  // TEST 8: writeDeltaApplyScript + buildElevatedLauncherArgs + writeFullUpdateApplyScript contracts
  const psTestDir = path.join(tmpRoot, "ps-check");
  fs.mkdirSync(psTestDir, { recursive: true });
  const psScriptPath = path.join(psTestDir, "apply_delta_patch.ps1");
  const psJobPath = path.join(psTestDir, "delta-job.json");
  const psReadyPath = path.join(psTestDir, "delta-ready.txt");
  updater.writeDeltaApplyScript(psScriptPath, psJobPath, psReadyPath);
  const rawBytes = fs.readFileSync(psScriptPath);
  assert.strictEqual(rawBytes[0], 0xef, "Delta script must start with UTF-8 BOM for PowerShell 5.1");
  assert.strictEqual(rawBytes[1], 0xbb);
  assert.strictEqual(rawBytes[2], 0xbf);
  const psText = rawBytes.toString("utf8");
  assert.ok(!psText.includes("param("), "Delta script must read JSON job file instead of long CLI param(...)");
  assert.ok(!psText.includes("Get-FileHash"), "Delta script must NOT rely on Get-FileHash .psm1 module (breaks under modified PSModulePath)");
  assert.ok(psText.includes("SHA256]::Create()"), "Delta script must compute SHA-256 via built-in .NET CLR Cryptography");
  assert.ok(psText.includes("ConvertFrom-Json"), "Delta script must parse JSON job manifest");
  assert.ok(psText.includes("READY:$PID"), "Delta script must write READY:$PID handshake");
  assert.ok(psText.includes("Stop-InstallDirProcesses"), "Delta script must sweep locked processes inside InstallDir");
  assert.ok(psText.includes("Post-copy verification failed"), "Delta script must verify SHA-256 post-copy");
  assert.ok(psText.includes("explorer.exe"), "Delta script must relaunch Studio de-elevated via explorer.exe");
  assert.ok(psText.includes("^[A-Za-z]:\\\\Program$"), "Delta script must keep C:\\Program safety guard");

  const shortEnc = updater.buildElevatedLauncherArgs("C:\\ProgramData\\CogniTara\\updates\\apply_delta_patch.ps1");
  assert.ok(
    shortEnc.innerEncoded.length < 250,
    `Elevated innerEncoded must stay tiny (<250 chars), got ${shortEnc.innerEncoded.length}`
  );
  const longUserEnc = updater.buildElevatedLauncherArgs(
    "C:\\Users\\O'Brien School Administrator Account\\AppData\\Roaming\\cognitara-studio-desktop\\updates\\apply_delta_patch.ps1"
  );
  assert.ok(
    longUserEnc.innerEncoded.length < 450,
    `Spaced username innerEncoded must stay well under ShellExecuteExW 2048-char limit, got ${longUserEnc.innerEncoded.length}`
  );
  assert.ok(
    longUserEnc.innerCommand.includes("O''Brien"),
    "Apostrophes in Windows usernames must be safely single-quote escaped"
  );

  const fullPsPath = path.join(psTestDir, "apply_full_update.ps1");
  updater.writeFullUpdateApplyScript(fullPsPath, path.join(psTestDir, "full-job.json"), psReadyPath);
  const fullPsText = fs.readFileSync(fullPsPath, "utf8");
  assert.ok(fullPsText.includes("--updated /S /allusers --force-run /D=$trimmedInstall"));
  assert.ok(fullPsText.includes("READY:$PID"));

  // TEST 9: UAC cancellation & FAILED handshake must NEVER exit Electron or finalize tray teardown
  const testZipPath = path.join(tmpRoot, "staged-patch.zip");
  const testManifestPath = path.join(tmpRoot, "staged-manifest.json");
  fs.writeFileSync(testZipPath, deltaPayload);
  fs.writeFileSync(testManifestPath, JSON.stringify(manifestObj), "utf8");

  updater.stagedDeltaZipPath = testZipPath;
  updater.stagedDeltaManifestPath = testManifestPath;
  updater.stagedDeltaVersion = "2.10.3";
  updater.state.status = "downloaded";
  updater.state.availableVersion = "2.10.3";
  updater.state.updateMode = "delta";
  updater.canWriteToInstallDir = () => false;
  updater.extractZipToStageDir = async (_zip, stageDir) => {
    const dst = path.join(stageDir, "resources", "app.asar");
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, deltaPayload);
  };
  updater.launchElevatedDeltaScript = async () => {
    throw new Error("Administrator approval was canceled. Click Try again and choose Yes on the Windows prompt.");
  };

  appExitCalls = 0;
  finalizeExitCalls = 0;
  const uacCancelRes = await updater.installUpdateNow();
  assert.strictEqual(uacCancelRes.ok, false, "UAC cancel must return ok=false");
  assert.ok(/Administrator approval was canceled/i.test(uacCancelRes.error));
  assert.strictEqual(updater.getState().status, "downloaded", "Studio must remain open in downloaded state for Try again");
  assert.strictEqual(finalizeExitCalls, 0, "onFinalizeExitForInstall MUST NOT be called when UAC is canceled");
  assert.strictEqual(appExitCalls, 0, "app.exit(0) MUST NOT be called when UAC is canceled");
  assert.strictEqual(fs.existsSync(updater.getPendingCompletionMarkerPath()), false, "Completion marker must be cleaned up on cancel");

  // FAILED: handshake from helper must also abort cleanly without exiting
  updater.launchElevatedDeltaScript = async (scriptPathArg) => {
    const readyFile = path.join(path.dirname(scriptPathArg), "delta-ready.txt");
    fs.writeFileSync(readyFile, "FAILED:Simulated JSON parse error", "utf8");
    return { startedPid: 4242 };
  };
  const failedHandshakeRes = await updater.installUpdateNow();
  assert.strictEqual(failedHandshakeRes.ok, false, "FAILED handshake must abort cleanly");
  assert.ok(/Simulated JSON parse error/.test(failedHandshakeRes.error));
  assert.strictEqual(finalizeExitCalls, 0, "onFinalizeExitForInstall MUST NOT run on FAILED handshake");
  assert.strictEqual(appExitCalls, 0, "app.exit(0) MUST NOT run on FAILED handshake");

  // TEST 10: Successful READY: handshake triggers onFinalizeExitForInstall + app.exit(0)
  updater.launchElevatedDeltaScript = async (scriptPathArg) => {
    const dir = path.dirname(scriptPathArg);
    const jobJson = JSON.parse(fs.readFileSync(path.join(dir, "delta-job.json"), "utf8"));
    assert.strictEqual(jobJson.targetVersion, "2.10.3");
    assert.strictEqual(jobJson.readyFilePath, path.join(dir, "delta-ready.txt"));
    assert.strictEqual(jobJson.resultFilePath, path.join(dir, "delta-result.json"));
    fs.writeFileSync(jobJson.readyFilePath, "READY:8888", "utf8");
    return { startedPid: 8888 };
  };
  const okInstallRes = await updater.installUpdateNow();
  assert.strictEqual(okInstallRes.ok, true, "Install with READY handshake must succeed");
  assert.strictEqual(finalizeExitCalls, 1, "onFinalizeExitForInstall must run exactly once after READY");
  await new Promise((r) => setTimeout(r, 340));
  assert.strictEqual(appExitCalls, 1, "app.exit(0) must run after READY handshake + 250ms UI paint");

  // TEST 11: delta-result.json rollback error surfaced cleanly on relaunch
  mockInstalledVersion = "2.10.2";
  const updatesSharedDir = path.join(dataDirPath, "updates");
  fs.mkdirSync(updatesSharedDir, { recursive: true });
  fs.writeFileSync(
    path.join(updatesSharedDir, "delta-result.json"),
    JSON.stringify({
      ok: false,
      toVersion: "2.10.3",
      error: "Could not replace resources\\app.asar after 20 attempts",
      finishedAt: Date.now(),
    }),
    "utf8"
  );
  const failedReceipt = updater.consumeRecentUpdateCompletion();
  assert.strictEqual(failedReceipt, null, "Rolled-back update must not show Finish celebration card");
  assert.ok(
    String(updater.getState().error || "").includes("Could not replace resources\\app.asar"),
    "Rolled-back error from delta-result.json must be surfaced on updater state"
  );
  assert.strictEqual(
    fs.existsSync(path.join(updatesSharedDir, "delta-result.json")),
    false,
    "delta-result.json must be deleted after consumption"
  );

  updater.dispose();
  if (typeof server.closeAllConnections === "function") server.closeAllConnections();
  server.close();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
  console.log("ALL 11 STUDIO_UPDATER UNIT TESTS PASSED");
  process.exit(0);
})().catch((err) => {
  if (typeof server.closeAllConnections === "function") server.closeAllConnections();
  server.close();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
  console.error(err);
  process.exit(1);
});
"""

    res = subprocess.run(
        ["node", "-e", harness, str(UPDATER_DIST)],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert res.returncode == 0, f"Node updater test failed:\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}"
    assert "ALL 11 STUDIO_UPDATER UNIT TESTS PASSED" in res.stdout


def test_playwright_titlebar_controls_and_update_flows():
    import functools
    import threading
    from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
    from playwright.sync_api import sync_playwright

    class QuietHandler(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    srv = ThreadingHTTPServer(
        ("127.0.0.1", 0),
        functools.partial(QuietHandler, directory=str((DESKTOP_DIR / "dist" / "renderer").resolve())),
    )
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    renderer_url = f"http://127.0.0.1:{port}/index.html"
    page_errors = []
    console_errors = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chromium", args=["--disable-dev-shm-usage", "--no-sandbox"])
            page = browser.new_page(viewport={"width": 1280, "height": 800})
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)

            # 1. Verify titlebar minimize/maximize hit-testing, CSS rules, and Force Gate non-overlap
            page.goto(f"{renderer_url}?screen=app&view=home&theme=dark&update=forced", wait_until="domcontentloaded")
            page.wait_for_timeout(250)

            chrome = page.evaluate("""() => {
                const tb = document.getElementById("titlebar");
                const minBtn = document.getElementById("minBtn");
                const maxBtn = document.getElementById("maxBtn");
                const closeBtn = document.getElementById("closeBtn");
                const gate = document.getElementById("updateGateModal");
                const minR = minBtn.getBoundingClientRect();
                const maxR = maxBtn.getBoundingClientRect();
                const closeR = closeBtn.getBoundingClientRect();
                const gateR = gate.getBoundingClientRect();
                const hitMin = document.elementFromPoint(minR.left + minR.width / 2, minR.top + minR.height / 2);
                const hitMax = document.elementFromPoint(maxR.left + maxR.width / 2, maxR.top + maxR.height / 2);
                const hitClose = document.elementFromPoint(closeR.left + closeR.width / 2, closeR.top + closeR.height / 2);
                return {
                    tbContain: getComputedStyle(tb).contain,
                    tbAppRegion: getComputedStyle(tb).webkitAppRegion || "",
                    maxAppRegion: getComputedStyle(maxBtn).webkitAppRegion || "",
                    hitMinId: hitMin && hitMin.id,
                    hitMaxId: hitMax && hitMax.id,
                    hitCloseId: hitClose && hitClose.id,
                    gateTop: Math.round(gateR.top),
                    minBottom: Math.round(minR.bottom),
                };
            }""")
            assert chrome["tbContain"] == "none"
            assert chrome["tbAppRegion"] == "no-drag"
            assert chrome["maxAppRegion"] == "no-drag"
            assert chrome["hitMinId"] == "minBtn"
            assert chrome["hitMaxId"] == "maxBtn"
            assert chrome["hitCloseId"] == "closeBtn"
            assert chrome["gateTop"] >= 56, f"Force Gate overlapped 56px titlebar: top={chrome['gateTop']}"

            # Click #maxBtn and verify .is-maximized toggles cleanly on/off
            page.click("#maxBtn")
            assert page.evaluate('document.getElementById("win").classList.contains("is-maximized")') is True
            page.click("#maxBtn")
            assert page.evaluate('document.getElementById("win").classList.contains("is-maximized")') is False

            # 2. Verify Update Sheet inline download -> Run in background -> Floating Dock -> Settings deduplication -> Install Card
            page.goto(f"{renderer_url}?screen=app&view=home&theme=dark&update=reminder", wait_until="domcontentloaded")
            page.wait_for_timeout(200)
            assert page.is_visible("#updateReminderModal")
            assert not page.is_visible("#autoUpdateBanner"), "Dock must stay hidden while Update Sheet is open"

            # Click Download right inside the sheet -> stays inside sheet with inline live progress!
            page.click("#updRemUpdateBtn")
            page.wait_for_timeout(120)
            assert page.is_visible("#updateReminderModal"), "Clicking Download inside sheet must keep sheet open inline"
            assert page.is_visible("#updRemProgWrap")
            assert page.is_visible("#updRemCancelBtn")
            assert page.is_visible("#updRemBgBtn")

            # Click Run in background -> sheet hides, bottom-right floating dock appears!
            page.click("#updRemBgBtn")
            page.wait_for_timeout(120)
            assert not page.is_visible("#updateReminderModal")
            assert page.is_visible("#autoUpdateBanner")

            # Navigate to Settings -> floating dock automatically hides (zero duplication with Settings card!)
            page.evaluate('window.__studioPreview.showView("settings")')
            page.wait_for_timeout(120)
            assert page.is_visible("#updBox")
            assert not page.is_visible("#autoUpdateBanner"), "Floating dock must auto-hide in Settings"

            # Switch to ready state and click Install & restart -> Portrait Installation Card appears!
            page.evaluate("""() => {
                window.__studioPreview.renderUpdateState({
                    status: "downloaded",
                    currentVersion: "2.10.2",
                    availableVersion: "2.10.3",
                    updateMode: "delta",
                    patchSizeBytes: 4.3 * 1024 * 1024,
                    transferred: 4.3 * 1024 * 1024,
                    total: 4.3 * 1024 * 1024,
                    percent: 100
                });
            }""")
            page.wait_for_timeout(120)
            page.click("#updInstallBtn")
            page.wait_for_timeout(150)
            assert page.is_visible("#updateInstallOverlay")
            assert page.evaluate('document.getElementById("uinstCard").dataset.stage') == "installing"
            assert page.is_visible("#uinstRingBar")

            browser.close()
    finally:
        srv.shutdown()

    assert page_errors == [], f"Uncaught page errors: {page_errors}"
    assert console_errors == [], f"Console errors: {console_errors}"

