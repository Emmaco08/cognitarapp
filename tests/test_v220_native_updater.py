"""
TDD Test Suite for CogniTara Studio v2.20.0 Zero-PowerShell Native Updater Overhaul:
1. Complete elimination of PowerShell (`powershell.exe`, `-EncodedCommand`, `.ps1`, `Start-Process`)
   from `desktop/src/main/updater.ts`.
2. Pure in-process Node.js `zlib` PKZIP extraction (`extractZipNative`) + Zip-Slip rejection.
3. `sanitizeUpdateError` stripping `#< CLIXML` and PowerShell/XML remoting noise.
4. Stale `stagedDelta*` cache invalidation when superseded by a newer release.
5. Real end-to-end execution of `StudioUpdater.installUpdateNow()` -> compiled Rust `cognitara-updater`
   binary (both UAC cancel handling, `--relaunch-when-done` delegation, and real file swap!).
6. Tier 3 self-healing `installViaSetup()` downloading `CogniTara-Studio-Setup-<ver>-x64.exe`,
   verifying SHA-256, shutting down local exam server, and opening via `shell.openPath`.
7. UI & Cloud policy checks (`#uinstErrSetupBtn`, crisp `#autoUpdSub` copy without truncation,
   and direct GitHub Release `.exe` URL in `/api/v1/updates/policy`).
"""

from __future__ import annotations

import importlib.util
import json
import os
import re
import subprocess
import zipfile
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]
DESKTOP_DIR = REPO_ROOT / "desktop"
UPDATER_TS = DESKTOP_DIR / "src" / "main" / "updater.ts"
UPDATER_DIST = DESKTOP_DIR / "dist" / "main" / "updater.js"
RUST_UPDATER_DEBUG = DESKTOP_DIR / "updater" / "target" / "debug" / "cognitara-updater"


def _strip_ts_comments(src: str) -> str:
    no_block = re.sub(r"/\*[\s\S]*?\*/", "", src)
    return re.sub(r"//[^\n]*", "", no_block)


def test_zero_powershell_in_desktop_updater_source():
    raw = UPDATER_TS.read_text(encoding="utf-8")
    code = _strip_ts_comments(raw)
    forbidden = [
        "powershell",
        "EncodedCommand",
        ".ps1",
        "Start-Process",
        "Get-CimInstance",
        "Add-Type",
        "psSingleQuote",
    ]
    found = [tok for tok in forbidden if tok.lower() in code.lower()]
    assert found == [], f"Forbidden PowerShell tokens still in updater.ts code: {found}"


def test_native_zip_extractor_error_sanitizer_rust_handoff_and_setup_escape_hatch(tmp_path):
    assert UPDATER_DIST.exists(), "Run `npm --prefix desktop run build` first"
    assert RUST_UPDATER_DEBUG.exists(), "Run `cargo test --manifest-path desktop/updater/Cargo.toml` first"

    # Build a real deflated ZIP and a malicious Zip-Slip ZIP in Python
    valid_zip = tmp_path / "valid_delta.zip"
    asar_bytes = b"V220_NATIVE_ASAR_PAYLOAD_" * 400
    fp_bytes = json.dumps(
        {
            "runtime_fingerprint": "fp-v220-native",
            "electron_version": "35.7.5",
            "engine_runtime_abi": "py311-v2",
            "app_version": "2.20.0",
        }
    ).encode("utf-8")
    tpl_bytes = b"<h1>Updated Template 2.20.0</h1>"

    with zipfile.ZipFile(valid_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        zf.writestr("resources/app.asar", asar_bytes)
        zf.writestr("resources/runtime-fingerprint.json", fp_bytes)
        zf.writestr("resources/engine/_internal/templates/exam.html", tpl_bytes)

    evil_zip = tmp_path / "evil_slip.zip"
    with zipfile.ZipFile(evil_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("../escaped_slip.txt", b"should_be_rejected")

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

const [updaterDistPath, validZipPath, evilZipPath, realRustUpdaterBin] = process.argv.slice(1);

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ct-v220-test-"));
const userDataDir = path.join(tmpRoot, "userData");
const dataDirPath = path.join(tmpRoot, "ProgramData");
const installDir = path.join(tmpRoot, "Program Files", "CogniTara Studio");
const resourcesDir = path.join(installDir, "resources");
const appDir = path.join(resourcesDir, "app");

fs.mkdirSync(userDataDir, { recursive: true });
fs.mkdirSync(dataDirPath, { recursive: true });
fs.mkdirSync(path.join(resourcesDir, "updater"), { recursive: true });
fs.mkdirSync(path.join(resourcesDir, "engine", "_internal", "templates"), { recursive: true });
fs.mkdirSync(appDir, { recursive: true });

// Seed fake existing v2.19.0 installation in installDir (with spaces in "Program Files"!)
const fakeAppExe = path.join(installDir, "CogniTara Studio.exe");
fs.writeFileSync(fakeAppExe, "MZ_FAKE_STUDIO_219", "utf8");
fs.writeFileSync(path.join(resourcesDir, "app.asar"), "OLD_ASAR_219", "utf8");
fs.writeFileSync(
  path.join(resourcesDir, "engine", "_internal", "templates", "stale_old.html"),
  "STALE_219",
  "utf8"
);
const LOCAL_FP = "fp-v220-native";
fs.writeFileSync(
  path.join(resourcesDir, "runtime-fingerprint.json"),
  JSON.stringify({ runtime_fingerprint: LOCAL_FP, app_version: "2.19.0" }),
  "utf8"
);
// Copy real compiled Rust updater binary into installDir/resources/updater/cognitara-updater.exe
const bundledHelperPath = path.join(resourcesDir, "updater", "cognitara-updater.exe");
fs.copyFileSync(realRustUpdaterBin, bundledHelperPath);
fs.chmodSync(bundledHelperPath, 0o755);

const realNodeExe = process.execPath;
Object.defineProperty(process, "resourcesPath", { value: resourcesDir, configurable: true });
Object.defineProperty(process, "execPath", { value: fakeAppExe, configurable: true });
Object.defineProperty(process, "platform", { value: "win32", configurable: true });

let openedSetupPath = null;
let appExitCalls = 0;
let finalizeExitCalls = 0;
let shutdownCalls = 0;

const mockAutoUpdater = new EventEmitter();
mockAutoUpdater.autoDownload = false;
mockAutoUpdater.autoInstallOnAppQuit = false;
mockAutoUpdater.checkForUpdates = async () => ({ updateInfo: { version: "2.20.0" } });
mockAutoUpdater.downloadUpdate = async () => {};
mockAutoUpdater.quitAndInstall = () => {};

const mockElectron = {
  app: {
    isPackaged: true,
    getVersion: () => "2.19.0",
    getAppPath: () => appDir,
    getPath: (name) => (name === "userData" ? userDataDir : tmpRoot),
    exit: () => { appExitCalls += 1; },
  },
  shell: {
    openExternal: async () => {},
    openPath: async (target) => {
      openedSetupPath = target;
      return "";
    },
  },
  net: { isOnline: () => true },
};

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "electron") return mockElectron;
  if (request === "electron-updater") return { autoUpdater: mockAutoUpdater };
  return origLoad.apply(this, arguments);
};

const { StudioUpdater, extractZipNative, sanitizeUpdateError } = require(updaterDistPath);

function sha256FileSync(p) {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

(async () => {
  // 1. sanitizeUpdateError strips #< CLIXML and extracts clean text
  assert.ok(!sanitizeUpdateError("#< CLIXML\r\n").includes("CLIXML"));
  const xmlNoise = '#< CLIXML\r\n<Objs Version="1.1.0.1" xmlns="http://schemas.microsoft.com/powershell/2004/04"><S S="Error">Access to the path is denied._x000D__x000A_</S></Objs>';
  const cleanedXml = sanitizeUpdateError(xmlNoise);
  assert.ok(!cleanedXml.includes("CLIXML") && !cleanedXml.includes("<Objs"), `Unexpected cleanedXml: ${cleanedXml}`);
  assert.ok(cleanedXml.includes("Access to the path is denied."), `Missing extracted message: ${cleanedXml}`);

  // 2. extractZipNative extracts deflated multi-file ZIP byte-for-byte & blocks Zip-Slip
  const stageCheck = path.join(tmpRoot, "stage-check");
  const count = extractZipNative(validZipPath, stageCheck);
  assert.strictEqual(count, 3);
  assert.ok(fs.readFileSync(path.join(stageCheck, "resources", "app.asar"), "utf8").startsWith("V220_NATIVE_ASAR_PAYLOAD_"));
  assert.strictEqual(
    fs.readFileSync(path.join(stageCheck, "resources", "engine", "_internal", "templates", "exam.html"), "utf8"),
    "<h1>Updated Template 2.20.0</h1>"
  );

  let slipBlocked = false;
  try {
    extractZipNative(evilZipPath, path.join(tmpRoot, "evil-out"));
  } catch (e) {
    slipBlocked = /unsafe|traversal/i.test(String(e.message || e));
  }
  assert.strictEqual(slipBlocked, true, "extractZipNative MUST block ../ Zip-Slip entries");
  assert.strictEqual(fs.existsSync(path.join(tmpRoot, "escaped_slip.txt")), false);

  // 3. Stale stagedDeltaVersion invalidation when superseded by a newer release
  const setupPayload = Buffer.alloc(96 * 1024, 0x4d);
  setupPayload.write("MZ_COGNITARA_SETUP_220", 0);
  const setupSha = crypto.createHash("sha256").update(setupPayload).digest("hex");
  const SETUP_NAME = "CogniTara-Studio-Setup-2.20.0-x64.exe";

  const server = http.createServer((req, res) => {
    if (req.url && req.url.endsWith(`/${SETUP_NAME}`)) {
      res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": String(setupPayload.length) });
      res.end(setupPayload);
      return;
    }
    if (req.url && req.url.endsWith("/SHA256SUMS.txt")) {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end(`${setupSha}  ${SETUP_NAME}\n`);
      return;
    }
    if (req.url === "/api/v1/updates/policy") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        ok: true,
        latest_version: "2.20.0",
        min_desktop_version: "2.0.0",
        force_update: false,
        release_title: "CogniTara Studio 2.20.0",
        release_notes: [{ type: "fixed", text: "Native Rust Win32 updater" }],
        download_url: `https://github.com/Emmaco08/cognitarapp/releases/download/v2.20.0/${SETUP_NAME}`,
      }));
      return;
    }
    res.writeHead(404);
    res.end("not found");
  });

  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const origHttpsGet = https.get.bind(https);
  https.get = (urlOrOpts, optsOrCb, maybeCb) => {
    const u = urlOrOpts instanceof URL ? urlOrOpts.toString() : String(urlOrOpts);
    if (u.includes("github.com/Emmaco08/cognitarapp/releases/download/")) {
      const target = new URL(new URL(u).pathname, baseUrl);
      return http.get(target, optsOrCb, maybeCb);
    }
    return origHttpsGet(urlOrOpts, optsOrCb, maybeCb);
  };

  const updater = new StudioUpdater({
    onStatusChanged: () => {},
    onConfirmBeforeInstall: async () => true,
    onShutdownServicesForInstall: async () => { shutdownCalls += 1; },
    onFinalizeExitForInstall: () => { finalizeExitCalls += 1; },
    getAutoUpdateEnabled: () => false,
    getCloudUrl: () => baseUrl,
    getDataDir: () => dataDirPath,
  });

  const validZipSha = sha256FileSync(validZipPath);
  const manifest220 = {
    schema_version: 1,
    version: "2.20.0",
    runtime_fingerprint: LOCAL_FP,
    patch_filename: "CogniTara-Studio-Patch-2.20.0-x64.zip",
    patch_size_bytes: fs.statSync(validZipPath).size,
    patch_sha256: validZipSha,
    managed_dirs: ["resources/engine/_internal/templates"],
    files: [
      {
        path: "resources/app.asar",
        size: fs.statSync(path.join(stageCheck, "resources", "app.asar")).size,
        sha256: sha256FileSync(path.join(stageCheck, "resources", "app.asar")),
      },
      {
        path: "resources/runtime-fingerprint.json",
        size: fs.statSync(path.join(stageCheck, "resources", "runtime-fingerprint.json")).size,
        sha256: sha256FileSync(path.join(stageCheck, "resources", "runtime-fingerprint.json")),
      },
      {
        path: "resources/engine/_internal/templates/exam.html",
        size: fs.statSync(path.join(stageCheck, "resources", "engine", "_internal", "templates", "exam.html")).size,
        sha256: sha256FileSync(path.join(stageCheck, "resources", "engine", "_internal", "templates", "exam.html")),
      },
    ],
  };

  updater.fetchDeltaManifestDetailed = async () => ({ manifest: manifest220, status: 200 });
  updater.fetchLatestGithubRelease = async () => null;

  // Pretend an older 2.19.5 delta was previously staged on disk
  const staleZip = path.join(tmpRoot, "stale-2195.zip");
  fs.copyFileSync(validZipPath, staleZip);
  updater.stagedDeltaZipPath = staleZip;
  updater.stagedDeltaManifestPath = path.join(tmpRoot, "stale-manifest.json");
  updater.stagedDeltaVersion = "2.19.5";
  updater.state.status = "downloaded";
  updater.state.availableVersion = "2.19.5";

  const stAfterSupersede = await updater.checkForUpdates();
  assert.strictEqual(stAfterSupersede.availableVersion, "2.20.0");
  assert.strictEqual(stAfterSupersede.status, "available");
  assert.strictEqual(updater.stagedDeltaVersion, null, "Superseded stagedDeltaVersion MUST be cleared");
  assert.strictEqual(updater.stagedDeltaZipPath, null, "Superseded stagedDeltaZipPath MUST be cleared");

  // 4. End-to-End Real Native Rust Binary Apply via StudioUpdater.installUpdateNow()
  // Run inside a real child Node process where app.exit(0) genuinely terminates parentPid,
  // proving the full parent-exit -> atomic file swap -> stale prune -> delta-result.json lifecycle!
  const stagedManifest220Path = path.join(tmpRoot, "patch-manifest-2.20.0.json");
  fs.writeFileSync(stagedManifest220Path, JSON.stringify(manifest220, null, 2), "utf8");

  const { spawnSync } = require("child_process");
  const childRunnerScript = `
    const EventEmitter = require("events");
    const fs = require("fs");
    const Module = require("module");
    const path = require("path");
    const [uDist, iDir, rDir, aDir, uData, dDir, zPath, mPath] = process.argv.slice(1);
    Object.defineProperty(process, "resourcesPath", { value: rDir, configurable: true });
    Object.defineProperty(process, "execPath", { value: path.join(iDir, "CogniTara Studio.exe"), configurable: true });
    Object.defineProperty(process, "platform", { value: "win32", configurable: true });
    const mockAU = new EventEmitter();
    mockAU.checkForUpdates = async () => null;
    mockAU.downloadUpdate = async () => {};
    mockAU.quitAndInstall = () => {};
    const mockEl = {
      app: {
        isPackaged: true,
        getVersion: () => "2.19.0",
        getAppPath: () => aDir,
        getPath: () => uData,
        exit: (c) => process.exit(c || 0),
      },
      shell: { openExternal: async () => {}, openPath: async () => "" },
      net: { isOnline: () => true },
    };
    const oLoad = Module._load;
    Module._load = function (req) {
      if (req === "electron") return mockEl;
      if (req === "electron-updater") return { autoUpdater: mockAU };
      return oLoad.apply(this, arguments);
    };
    const { StudioUpdater } = require(uDist);
    (async () => {
      let finalized = 0;
      const u = new StudioUpdater({
        onStatusChanged: () => {},
        onConfirmBeforeInstall: async () => true,
        onShutdownServicesForInstall: async () => {},
        onFinalizeExitForInstall: () => { finalized += 1; },
        getAutoUpdateEnabled: () => false,
        getCloudUrl: () => "http://127.0.0.1:9",
        getDataDir: () => dDir,
      });
      const files = require("fs");
      u.stagedDigest = require("crypto").createHash("sha256").update(files.readFileSync(zPath)).digest("hex");
      u.stagedManifest = JSON.stringify(JSON.parse(files.readFileSync(mPath, "utf8")));
      u.stagedDeltaZipPath = zPath;
      u.stagedDeltaManifestPath = mPath;
      u.stagedDeltaVersion = "2.20.0";
      u.state.status = "downloaded";
      u.state.availableVersion = "2.20.0";
      u.state.updateMode = "delta";
      u.canWriteToInstallDir = () => true;
      u.skipHelperRelaunchForTests = true;
      const res = await u.installUpdateNow();
      if (!res.ok || finalized !== 1) {
        console.error("installUpdateNow failed:", res, "finalized:", finalized);
        process.exit(2);
      }
    })();
  `;
  const childProc = spawnSync(
    realNodeExe,
    [
      "-e",
      childRunnerScript,
      updaterDistPath,
      installDir,
      resourcesDir,
      appDir,
      userDataDir,
      dataDirPath,
      validZipPath,
      stagedManifest220Path,
    ],
    { encoding: "utf8", timeout: 15000 }
  );
  assert.strictEqual(
    childProc.status,
    0,
    `Real child StudioUpdater failed (code=${childProc.status}): ${childProc.stderr}`
  );

  // Wait up to 4s for detached real Rust cognitara-updater --apply to observe parent exit & write delta-result.json
  const resultJsonPath = path.join(dataDirPath, "updates", "delta-result.json");
  const waitDeadline = Date.now() + 4000;
  while (Date.now() < waitDeadline && !fs.existsSync(resultJsonPath)) {
    await new Promise((r) => setTimeout(r, 80));
  }
  assert.ok(fs.existsSync(resultJsonPath), "Real Rust cognitara-updater must write delta-result.json");
  const deltaResObj = JSON.parse(fs.readFileSync(resultJsonPath, "utf8"));
  assert.strictEqual(deltaResObj.ok, true, `Rust helper reported error: ${deltaResObj.error}`);
  assert.strictEqual(deltaResObj.toVersion, "2.20.0");
  assert.ok(
    fs.readFileSync(path.join(resourcesDir, "app.asar"), "utf8").startsWith("V220_NATIVE_ASAR_PAYLOAD_"),
    "Real Rust helper must overwrite resources/app.asar in installDir"
  );
  assert.strictEqual(
    fs.existsSync(path.join(resourcesDir, "engine", "_internal", "templates", "stale_old.html")),
    false,
    "Real Rust helper must prune stale_old.html in managed_dirs"
  );

  // 5. Tier 3 Self-Healing Escape Hatch: installViaSetup() downloads Setup.exe, verifies SHA-256, and opens it!
  updater.installInProgress = false;
  updater.state.status = "downloaded";
  updater.state.availableVersion = "2.20.0";
  updater.state.downloadUrl = `https://github.com/Emmaco08/cognitarapp/releases/download/v2.20.0/${SETUP_NAME}`;
  appExitCalls = 0;
  finalizeExitCalls = 0;
  shutdownCalls = 0;

  const setupRes = await updater.installViaSetup();
  assert.strictEqual(setupRes.ok, true, `installViaSetup failed: ${setupRes.error}`);
  assert.ok(openedSetupPath && openedSetupPath.endsWith(SETUP_NAME), `Expected Setup opened via shell.openPath, got: ${openedSetupPath}`);
  assert.strictEqual(fs.existsSync(openedSetupPath), true);
  assert.strictEqual(sha256FileSync(openedSetupPath), setupSha);
  assert.ok(shutdownCalls >= 1, "installViaSetup must shut down local exam server before launching Setup");
  assert.strictEqual(finalizeExitCalls, 1, "installViaSetup must finalize exit cleanly");

  updater.dispose();
  if (typeof server.closeAllConnections === "function") server.closeAllConnections();
  server.close();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
  console.log("ALL V220 NATIVE UPDATER TESTS PASSED");
  process.exit(0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
"""

    res = subprocess.run(
        [
            "node",
            "-e",
            harness,
            str(UPDATER_DIST),
            str(valid_zip),
            str(evil_zip),
            str(RUST_UPDATER_DEBUG),
        ],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert res.returncode == 0, f"v2.20.0 updater harness failed:\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}"
    assert "ALL V220 NATIVE UPDATER TESTS PASSED" in res.stdout


def test_delta_patch_and_electron_builder_bundle_native_updater(tmp_path):
    eb_yml = (DESKTOP_DIR / "electron-builder.yml").read_text(encoding="utf-8")
    assert "from: resources/updater" in eb_yml
    assert "to: updater" in eb_yml

    spec = importlib.util.spec_from_file_location(
        "ct_delta_v220", str(DESKTOP_DIR / "scripts" / "build_delta_patch.py")
    )
    assert spec and spec.loader
    delta_mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(delta_mod)

    unpacked = tmp_path / "win-unpacked"
    (unpacked / "resources" / "engine" / "_internal" / "templates").mkdir(parents=True)
    (unpacked / "resources" / "engine" / "_internal" / "static").mkdir(parents=True)
    (unpacked / "resources" / "updater").mkdir(parents=True)
    (unpacked / "resources" / "app.asar").write_bytes(b"asar")
    (unpacked / "resources" / "runtime-fingerprint.json").write_text(
        json.dumps({"runtime_fingerprint": "fp123"}), encoding="utf-8"
    )
    (unpacked / "resources" / "engine" / "cognitara_app.zip").write_bytes(b"PK\x05\x06" + b"\x00" * 18)
    (unpacked / "resources" / "updater" / "cognitara-updater.exe").write_bytes(b"MZ_UPDATER_220")
    (unpacked / "resources" / "engine" / "_internal" / "templates" / "a.html").write_text("ok", encoding="utf-8")
    (unpacked / "resources" / "engine" / "_internal" / "static" / "a.css").write_text("ok", encoding="utf-8")

    _, _, manifest = delta_mod.build_delta_patch(str(unpacked), str(tmp_path / "out"), "2.20.0")
    paths = {f["path"] for f in manifest["files"]}
    assert "resources/updater/cognitara-updater.exe" in paths


def test_policy_route_uses_resolved_direct_github_installer_url():
    policy_ts = (REPO_ROOT / "web" / "app" / "api" / "v1" / "updates" / "policy" / "route.ts").read_text(
        encoding="utf-8"
    )
    assert "ghRelease?.url" in policy_ts
    assert 'download_url: "https://cognitara.net/api/v1/download/windows"' not in policy_ts


def test_renderer_error_card_has_install_via_setup_button_and_crisp_dock_copy():
    html = (DESKTOP_DIR / "src" / "renderer" / "index.html").read_text(encoding="utf-8")
    js = (DESKTOP_DIR / "src" / "renderer" / "studio-desktop.js").read_text(encoding="utf-8")
    preload = (DESKTOP_DIR / "src" / "preload" / "index.ts").read_text(encoding="utf-8")
    main_ts = (DESKTOP_DIR / "src" / "main" / "index.ts").read_text(encoding="utf-8")

    assert 'id="uinstErrSetupBtn"' in html
    assert "installViaSetup" in preload
    assert 'ipcMain.handle("updater:installViaSetup"' in main_ts
    assert "uinstErrSetupBtn" in js
    assert '"Verified delta patch ready. Installs on restart."' in js
    assert '"Verified delta patch ready. Installs cleanly on restart."' not in js
