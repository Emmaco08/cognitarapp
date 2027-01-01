/**
 * CogniTara Studio: Windows Defender Firewall Helper
 *
 * Ensures inbound TCP connections from phones, tablets, and student laptops on
 * the same Wi-Fi, Ethernet LAN, or Mobile Hotspot (both Private and Public
 * Windows network profiles) can reach `cognitara-engine.exe` and the configured
 * exam port (default 5000).
 */

import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import { app } from "electron";

export interface FirewallStatus {
  supported: boolean;
  allowed: boolean;
  port: number;
  programAllowed: boolean;
  portAllowed: boolean;
  message: string;
}

const PROGRAM_RULE_NAME = "CogniTara Studio Exam Server";

function portRuleName(port: number): string {
  return `CogniTara Studio Port ${port}`;
}

export function getPackagedEnginePath(): string | null {
  if (!app.isPackaged) return null;
  const exeName = process.platform === "win32" ? "cognitara-engine.exe" : "cognitara-engine";
  const candidate = path.join(process.resourcesPath, "engine", exeName);
  return fs.existsSync(candidate) ? candidate : null;
}

function runCommand(
  cmd: string,
  args: string[],
  timeoutMs = 6000
): Promise<{ ok: boolean; stdout: string; stderr: string; code: number }> {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 512 * 1024 },
      (err, stdout, stderr) => {
        const outStr = String(stdout || "");
        const errStr = String(stderr || "");
        if (err) {
          const code = typeof (err as any).code === "number" ? (err as any).code : 1;
          resolve({ ok: false, stdout: outStr, stderr: errStr || err.message, code });
          return;
        }
        resolve({ ok: true, stdout: outStr, stderr: errStr, code: 0 });
      }
    );
  });
}

function isRuleEnabledAndAllowed(netshOutput: string): boolean {
  const lower = netshOutput.toLowerCase();
  const hasEnabled = /enabled\s*:\s*yes/i.test(netshOutput);
  const hasAllow = /action\s*:\s*allow/i.test(netshOutput);
  const hasDirectionIn = /direction\s*:\s*in/i.test(netshOutput);
  return hasEnabled && hasAllow && (hasDirectionIn || !lower.includes("direction"));
}

export async function checkWindowsFirewall(port: number): Promise<FirewallStatus> {
  const safePort = Math.max(1024, Math.min(65535, Math.floor(port || 5000)));
  if (process.platform !== "win32") {
    return {
      supported: false,
      allowed: true,
      port: safePort,
      programAllowed: true,
      portAllowed: true,
      message: "LAN port open",
    };
  }

  const [portRes, progRes] = await Promise.all([
    runCommand("netsh", ["advfirewall", "firewall", "show", "rule", `name=${portRuleName(safePort)}`]),
    runCommand("netsh", ["advfirewall", "firewall", "show", "rule", `name=${PROGRAM_RULE_NAME}`]),
  ]);

  const portAllowed = portRes.ok && isRuleEnabledAndAllowed(portRes.stdout);
  const programAllowed = progRes.ok && isRuleEnabledAndAllowed(progRes.stdout);
  const allowed = portAllowed || programAllowed;

  return {
    supported: true,
    allowed,
    port: safePort,
    programAllowed,
    portAllowed,
    message: allowed
      ? `Windows Firewall open on port ${safePort} (Wi-Fi & Hotspot)`
      : `Windows Firewall may block other devices on port ${safePort}`,
  };
}

export async function allowWindowsFirewall(
  port: number
): Promise<{ ok: boolean; status: FirewallStatus; message: string }> {
  const safePort = Math.max(1024, Math.min(65535, Math.floor(port || 5000)));
  if (process.platform !== "win32") {
    const status = await checkWindowsFirewall(safePort);
    return { ok: true, status, message: status.message };
  }

  const rulePort = portRuleName(safePort);
  const enginePath = getPackagedEnginePath();

  // First attempt silently without UAC using direct netsh calls (no cmd.exe quoting issues)
  await runCommand("netsh", ["advfirewall", "firewall", "delete", "rule", `name=${rulePort}`], 6000);
  const addPortDirect = await runCommand(
    "netsh",
    [
      "advfirewall",
      "firewall",
      "add",
      "rule",
      `name=${rulePort}`,
      "dir=in",
      "action=allow",
      "protocol=TCP",
      `localport=${safePort}`,
      "enable=yes",
      "profile=any",
    ],
    6000
  );
  if (enginePath) {
    await runCommand("netsh", ["advfirewall", "firewall", "delete", "rule", `name=${PROGRAM_RULE_NAME}`], 6000);
    await runCommand(
      "netsh",
      [
        "advfirewall",
        "firewall",
        "add",
        "rule",
        `name=${PROGRAM_RULE_NAME}`,
        "dir=in",
        "action=allow",
        `program=${enginePath}`,
        "enable=yes",
        "profile=any",
        "protocol=TCP",
      ],
      6000
    );
  }
  if (addPortDirect.ok) {
    const status = await checkWindowsFirewall(safePort);
    if (status.allowed) {
      return {
        ok: true,
        status,
        message: `Windows Firewall updated. Other devices on your Wi-Fi or Hotspot can now connect on port ${safePort}.`,
      };
    }
  }

  // Otherwise request a single UAC elevation via PowerShell Start-Process -Verb RunAs
  // Quote the entire key=value token so PowerShell passes a single Windows-quoted argv item to netsh.exe
  const escapedPortRule = rulePort.replace(/'/g, "''");
  const escapedProgramRule = PROGRAM_RULE_NAME.replace(/'/g, "''");
  const psScriptLines = [
    `& netsh.exe advfirewall firewall delete rule 'name=${escapedPortRule}' | Out-Null`,
    `& netsh.exe advfirewall firewall add rule 'name=${escapedPortRule}' dir=in action=allow protocol=TCP localport=${safePort} enable=yes profile=any | Out-Null`,
  ];
  if (enginePath) {
    const escapedPath = enginePath.replace(/'/g, "''");
    psScriptLines.push(
      `& netsh.exe advfirewall firewall delete rule 'name=${escapedProgramRule}' | Out-Null`,
      `& netsh.exe advfirewall firewall add rule 'name=${escapedProgramRule}' dir=in action=allow 'program=${escapedPath}' enable=yes profile=any protocol=TCP | Out-Null`
    );
  }
  const encodedInner = Buffer.from(psScriptLines.join("; "), "utf16le").toString("base64");
  const launcher = `Start-Process -FilePath 'powershell.exe' -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-WindowStyle','Hidden','-EncodedCommand','${encodedInner}'`;

  await runCommand(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", launcher],
    45000
  );

  const status = await checkWindowsFirewall(safePort);
  if (status.allowed) {
    return {
      ok: true,
      status,
      message: `Windows Firewall opened on port ${safePort} for Wi-Fi and Mobile Hotspot.`,
    };
  }
  return {
    ok: false,
    status,
    message:
      "Administrator permission was canceled or blocked. Please click Allow access and approve the Windows prompt.",
  };
}
