import dgram from "dgram";
import fs from "fs";
import os from "os";
import path from "path";
import { app } from "electron";
import { NetworkAdapterInfo, StudioSettings } from "./types";

const SETTINGS_FILENAME = "studio-settings.json";

const VIRTUAL_IFACE_RE =
  /virtual|vbox|vmware|vmnet|wsl|hyper-v|vethernet|default switch|docker|loopback|bluetooth|tailscale|zerotier|wireguard|hamachi|radmin|nordlynx|proton|openvpn|\btap\b|\btun\d|\bnpcap\b|teredo|isatap|pseudo/i;

const HOTSPOT_IFACE_RE = /local area connection\*\s*\d+|mobile hotspot|wi-?fi direct|hostednetwork|ap\d/i;
const WIFI_IFACE_RE = /wi-?fi|wlan|wireless|airport/i;
const ETHERNET_IFACE_RE = /ethernet|\blan\b|^en\d+$|^eth\d+$|^enp|^eno/i;

let cachedRouteIp: { ip: string | null; checkedAt: number } = { ip: null, checkedAt: 0 };

export function getDefaultDataDir(): string {
  if (process.platform === "win32") {
    const programData = process.env.PROGRAMDATA || "C:\\ProgramData";
    const candidate = path.join(programData, "CogniTara", "data");
    try {
      fs.mkdirSync(candidate, { recursive: true });
      fs.accessSync(candidate, fs.constants.W_OK);
      return candidate;
    } catch {
      const localFallback = path.join(app.getPath("userData"), "data");
      fs.mkdirSync(localFallback, { recursive: true });
      return localFallback;
    }
  }
  const dir = path.join(app.getPath("userData"), "data");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getDefaultBackupDir(): string {
  if (process.platform === "win32") {
    const programData = process.env.PROGRAMDATA || "C:\\ProgramData";
    const candidate = path.join(programData, "CogniTara", "Backups");
    try {
      fs.mkdirSync(candidate, { recursive: true });
      fs.accessSync(candidate, fs.constants.W_OK);
      return candidate;
    } catch {
      const localFallback = path.join(app.getPath("userData"), "Backups");
      fs.mkdirSync(localFallback, { recursive: true });
      return localFallback;
    }
  }
  const dir = path.join(app.getPath("userData"), "Backups");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function isPrivateLanIpv4(ip: string): boolean {
  if (/^192\.168\./.test(ip)) return true;
  if (/^10\./.test(ip)) return true;
  const m = ip.match(/^172\.(\d+)\./);
  if (m) {
    const second = Number(m[1]);
    return second >= 16 && second <= 31;
  }
  return false;
}

export function isVirtualAdapter(ifaceName: string, ip: string): boolean {
  if (!ip) return true;
  if (ip.startsWith("127.") || ip.startsWith("169.254.") || ip === "0.0.0.0") return true;
  // VirtualBox Host-Only default subnet (never reachable by external phones/laptops)
  if (ip.startsWith("192.168.56.")) return true;
  // CGNAT / Tailscale overlay range 100.64.0.0/10
  const cg = ip.match(/^100\.(\d+)\./);
  if (cg && Number(cg[1]) >= 64 && Number(cg[1]) <= 127) return true;
  // Common Docker default bridge
  if (ip.startsWith("172.17.") && /docker|br-/i.test(ifaceName)) return true;
  // Windows Mobile Hotspot creates "Local Area Connection* N" on 192.168.137.1 - explicitly REAL!
  if (ip === "192.168.137.1" || HOTSPOT_IFACE_RE.test(ifaceName)) {
    return false;
  }
  return VIRTUAL_IFACE_RE.test(ifaceName);
}

/**
 * Queries the OS routing table via an unbound UDP connect (sends zero packets)
 * to discover which local IPv4 interface is currently active on Wi-Fi/Hotspot/LAN.
 */
export function detectDefaultRouteIp(force = false): Promise<string | null> {
  const now = Date.now();
  if (!force && now - cachedRouteIp.checkedAt < 4000) {
    return Promise.resolve(cachedRouteIp.ip);
  }
  const probeTarget = (targetIp: string): Promise<string | null> =>
    new Promise((resolve) => {
      let settled = false;
      const done = (val: string | null) => {
        if (settled) return;
        settled = true;
        try {
          sock.close();
        } catch {
          // ignore
        }
        resolve(val);
      };
      const sock = dgram.createSocket("udp4");
      const timer = setTimeout(() => done(null), 350);
      sock.on("error", () => {
        clearTimeout(timer);
        done(null);
      });
      try {
        sock.connect(80, targetIp, () => {
          clearTimeout(timer);
          try {
            const addr = sock.address();
            const ip = typeof addr === "object" && addr ? addr.address : null;
            done(ip && ip !== "0.0.0.0" && !ip.startsWith("127.") ? ip : null);
          } catch {
            done(null);
          }
        });
      } catch {
        clearTimeout(timer);
        done(null);
      }
    });

  return probeTarget("1.1.1.1")
    .then((ip) => ip || probeTarget("192.168.1.1"))
    .then((ip) => {
      cachedRouteIp = { ip, checkedAt: Date.now() };
      return ip;
    })
    .catch(() => null);
}

export function classifyAndRankAdapters(
  ifaces: NodeJS.Dict<os.NetworkInterfaceInfo[]>,
  preferredRouteIp?: string | null
): NetworkAdapterInfo[] {
  interface RankedAdapter extends NetworkAdapterInfo {
    score: number;
  }
  const ranked: RankedAdapter[] = [];
  const seen = new Set<string>();

  for (const [ifaceName, addrs] of Object.entries(ifaces)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      const fam = String(addr.family);
      if ((fam !== "IPv4" && fam !== "4") || addr.internal) continue;
      if (!addr.address || addr.address.startsWith("169.254.") || addr.address.startsWith("127.")) continue;
      if (seen.has(addr.address)) continue;
      seen.add(addr.address);

      const virtual = isVirtualAdapter(ifaceName, addr.address);
      const isHotspot = addr.address === "192.168.137.1" || HOTSPOT_IFACE_RE.test(ifaceName);
      const isWifi = WIFI_IFACE_RE.test(ifaceName);
      const isEthernet = ETHERNET_IFACE_RE.test(ifaceName);
      const isRoute = Boolean(preferredRouteIp && addr.address === preferredRouteIp);

      let score = 0;
      let kindLabel = "Network";
      if (virtual) {
        score = -100;
        kindLabel = "Virtual adapter";
      } else {
        if (isPrivateLanIpv4(addr.address)) score += 30;
        if (isEthernet) {
          score += 50;
          kindLabel = "Ethernet";
        }
        if (isWifi) {
          score += 65;
          kindLabel = "Wi-Fi";
        }
        if (isHotspot) {
          score += 85;
          kindLabel = "Mobile Hotspot";
        }
        if (isRoute) {
          score += 100;
        }
      }

      ranked.push({
        name: ifaceName,
        ip: addr.address,
        recommended: false,
        muted: virtual,
        note: virtual ? "Virtual adapter (other devices cannot reach)" : kindLabel,
        score,
      });
    }
  }

  ranked.sort((a, b) => {
    if (a.muted !== b.muted) return Number(a.muted) - Number(b.muted);
    return b.score - a.score;
  });

  const bestReal = ranked.find((r) => !r.muted);
  if (bestReal) {
    bestReal.recommended = true;
    bestReal.note = `${bestReal.note} · Recommended`;
  }

  const results: NetworkAdapterInfo[] = ranked.map(({ score: _score, ...rest }) => rest);

  if (results.length === 0) {
    results.push({
      name: "This computer only",
      ip: "127.0.0.1",
      recommended: false,
      muted: true,
      note: "No Wi-Fi or Hotspot connected",
    });
  }
  return results;
}

export function listNetworkAdapters(preferredRouteIp?: string | null): NetworkAdapterInfo[] {
  return classifyAndRankAdapters(os.networkInterfaces(), preferredRouteIp ?? cachedRouteIp.ip);
}

export async function listNetworkAdaptersLive(forceProbe = false): Promise<NetworkAdapterInfo[]> {
  const routeIp = await detectDefaultRouteIp(forceProbe);
  return classifyAndRankAdapters(os.networkInterfaces(), routeIp);
}

/**
 * Picks the best reachable LAN/Hotspot IP.
 * Crucially, if the previously saved IP belongs to a muted virtual adapter
 * (such as VirtualBox 192.168.56.1) or no longer exists, and ANY real Wi-Fi /
 * Hotspot / Ethernet adapter is available, automatically heals to the real one.
 */
export function resolveBestLanIp(
  currentSelectedIp: string | undefined | null,
  adapters: NetworkAdapterInfo[]
): string {
  const recommendedReal = adapters.find((a) => a.recommended && !a.muted);
  const firstReal = adapters.find((a) => !a.muted);
  const bestReal = recommendedReal || firstReal;

  if (currentSelectedIp) {
    const existing = adapters.find((a) => a.ip === currentSelectedIp);
    if (existing && !existing.muted) {
      return existing.ip;
    }
    if (bestReal) {
      return bestReal.ip;
    }
    if (existing) {
      return existing.ip;
    }
  }

  return bestReal?.ip || adapters[0]?.ip || "127.0.0.1";
}

export function defaultSettings(): StudioSettings {
  const adapters = listNetworkAdapters();
  const primary = resolveBestLanIp(null, adapters);
  return {
    theme: "light",
    startWithWindows: true,
    autoStartServer: false,
    autoUpdate: true,
    port: 5000,
    lanOnly: true,
    backupSchedule: "30m",
    backupDir: getDefaultBackupDir(),
    selectedLanIp: primary,
    onboardingComplete: false,
    adminFullName: "",
    adminUsername: "superadmin",
    feedbackState: {
      hasRated: false,
      lastPromptAt: 0,
      totalStops: 0,
      stopsSincePrompt: 0,
      lastImproveAt: 0,
    },
  };
}

export function loadSettings(): StudioSettings {
  const defaults = defaultSettings();
  const filePath = path.join(app.getPath("userData"), SETTINGS_FILENAME);
  try {
    if (!fs.existsSync(filePath)) {
      return defaults;
    }
    const raw = fs.readFileSync(filePath, "utf-8");
    const parsed = JSON.parse(raw) as Partial<StudioSettings>;
    const adapters = listNetworkAdapters();
    const healedIp = resolveBestLanIp(parsed.selectedLanIp, adapters);
    return {
      ...defaults,
      ...parsed,
      selectedLanIp: healedIp,
      feedbackState: {
        ...defaults.feedbackState!,
        ...(parsed.feedbackState || {}),
      },
      port:
        typeof parsed.port === "number" && parsed.port >= 1024 && parsed.port <= 65535
          ? Math.floor(parsed.port)
          : defaults.port,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(next: StudioSettings): StudioSettings {
  const filePath = path.join(app.getPath("userData"), SETTINGS_FILENAME);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(next, null, 2), "utf-8");
  return next;
}
