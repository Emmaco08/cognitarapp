/**
 * Electron Builder `afterPack` hook: Flips Electron Fuses on the packaged
 * `CogniTara Studio.exe` binary to harden against reverse engineering and runtime injection:
 * - RunAsNode: false (prevents running arbitrary Node scripts with the Studio binary)
 * - EnableNodeOptionsEnvironmentVariable: false (blocks NODE_OPTIONS injection)
 * - EnableNodeCliInspectArguments: false (blocks --inspect / --inspect-brk remote debugging)
 * - OnlyLoadAppFromAsar: true (prevents loading modified unpacked JS over app.asar)
 */

const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { flipFuses, FuseVersion, FuseV1Options } = require("@electron/fuses");

// Bump ENGINE_RUNTIME_ABI when Python runtime/entrypoint binaries change (v2.10.2 hardens cognitara-engine.exe stdio & traceback handling).
const ENGINE_RUNTIME_ABI = "py311-v2";

function writeRuntimeFingerprint(context) {
  const resourcesDir = path.join(context.appOutDir, "resources");
  fs.mkdirSync(resourcesDir, { recursive: true });

  const desktopPkgPath = path.join(__dirname, "..", "package.json");
  const desktopPkg = JSON.parse(fs.readFileSync(desktopPkgPath, "utf8"));
  const electronVersion = String(
    context.packager?.config?.electronVersion ||
    (desktopPkg.devDependencies && desktopPkg.devDependencies.electron) ||
    "unknown"
  ).replace(/^[\^~]/, "");
  const appVersion = String(context.packager?.appInfo?.version || desktopPkg.version || "0.0.0");

  const rawFingerprint = `electron=${electronVersion}|engine_abi=${ENGINE_RUNTIME_ABI}|arch=x64`;
  const runtimeFingerprint = crypto.createHash("sha256").update(rawFingerprint).digest("hex").slice(0, 24);

  const payload = {
    schema_version: 1,
    runtime_fingerprint: runtimeFingerprint,
    electron_version: electronVersion,
    engine_runtime_abi: ENGINE_RUNTIME_ABI,
    app_version: appVersion,
  };

  const dest = path.join(resourcesDir, "runtime-fingerprint.json");
  fs.writeFileSync(dest, JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log(`[afterPack] Wrote runtime-fingerprint.json (fingerprint=${runtimeFingerprint}, electron=${electronVersion}, abi=${ENGINE_RUNTIME_ABI}, app=${appVersion})`);
}

exports.default = async function afterPack(context) {
  writeRuntimeFingerprint(context);

  const exeName = context.electronPlatformName === "win32"
    ? `${context.packager.appInfo.productFilename}.exe`
    : context.packager.appInfo.productFilename;
  const exePath = path.join(context.appOutDir, exeName);

  if (!fs.existsSync(exePath)) {
    console.warn(`[afterPack] Skipping fuses: binary not found at ${exePath}`);
    return;
  }

  await flipFuses(exePath, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
  });

  console.log(`[afterPack] Electron security fuses flipped on ${exeName}.`);
};
