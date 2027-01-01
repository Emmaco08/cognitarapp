/**
 * CogniTara Studio: Hardened Cloud Auth,
 * Cloud Exam Database Backups, Licence Sync & Live Directives
 */

import fs from "fs";
import https from "https";
import { createHash, randomUUID } from "node:crypto";
import os from "os";
import path from "path";
import { app, net, safeStorage } from "electron";
import { CloudAccountSession, CloudDirectives } from "./types";

const PART = 2 * 1024 * 1024; // Base64 characters, aligned to complete blocks.

export const PRODUCTION_CLOUD_HOSTS = [
  "https://cognitara.net",
  "https://portal.cognitara.net",
  "https://cognitara-cloud.vercel.app",
] as const;

const PRODUCTION_CLOUD_URL = PRODUCTION_CLOUD_HOSTS[0];

export function normalizeCloudUrl(raw?: string | null): string {
  const cleaned = String(raw || "").trim().replace(/\/+$/, "");
  if (!cleaned) return PRODUCTION_CLOUD_URL;
  const lower = cleaned.toLowerCase();
  // Legacy www.cognitara.net returns Cloudflare 520; always normalize to apex cognitara.net
  if (lower === "https://www.cognitara.net" || lower === "http://www.cognitara.net") {
    return PRODUCTION_CLOUD_URL;
  }
  for (const official of PRODUCTION_CLOUD_HOSTS) {
    if (lower === official) return official;
  }
  return cleaned;
}

export function isOfficialProductionCloudUrl(url: string): boolean {
  const norm = normalizeCloudUrl(url).toLowerCase();
  return (PRODUCTION_CLOUD_HOSTS as readonly string[]).includes(norm);
}

export function resolveCloudApiUrl(): string {
  // Packaged builds lock strictly to the official HTTPS endpoints to block local MITM spoofing
  if (app && app.isPackaged) return PRODUCTION_CLOUD_URL;
  return normalizeCloudUrl(process.env.COGNITARA_CLOUD_URL || PRODUCTION_CLOUD_URL);
}

type NetworkFailureKind = "captive_portal" | "tls_cert" | "proxy" | "dns" | "timeout" | "offline";

function extractErrorDetail(err: unknown): string {
  const parts: string[] = [];
  let cur: any = err;
  for (let depth = 0; depth < 4 && cur; depth++) {
    if (typeof cur === "string") {
      if (cur.trim()) parts.push(cur.trim());
      break;
    }
    if (typeof cur === "object") {
      for (const field of ["code", "errno", "name", "message"]) {
        const val = cur[field];
        if (typeof val === "string" && val.trim() && !parts.includes(val.trim())) {
          parts.push(val.trim());
        }
      }
      cur = cur.cause;
    } else {
      break;
    }
  }
  return parts.join(" | ").slice(0, 220) || "unknown_network_error";
}

function classifyNetworkError(err: unknown): { kind: NetworkFailureKind; detail: string } {
  const detail = extractErrorDetail(err);
  const upper = detail.toUpperCase();
  if (
    upper.includes("ABORTERROR") ||
    upper.includes("ABORT_ERR") ||
    upper.includes("ETIMEDOUT") ||
    upper.includes("UND_ERR_CONNECT_TIMEOUT") ||
    upper.includes("UND_ERR_HEADERS_TIMEOUT") ||
    upper.includes("ERR_CONNECTION_TIMED_OUT") ||
    upper.includes("ERR_TIMED_OUT") ||
    upper.includes("TIMED OUT")
  ) {
    return { kind: "timeout", detail };
  }
  if (
    upper.includes("ERR_CERT_") ||
    upper.includes("CERT_") ||
    upper.includes("UNABLE_TO_VERIFY") ||
    upper.includes("SELF_SIGNED") ||
    upper.includes("ERR_SSL_") ||
    upper.includes("ERR_TLS_") ||
    upper.includes("EPROTO") ||
    upper.includes("CERTIFICATE")
  ) {
    return { kind: "tls_cert", detail };
  }
  if (
    upper.includes("ERR_PROXY_") ||
    upper.includes("ERR_TUNNEL_") ||
    upper.includes("ERR_MANDATORY_PROXY") ||
    upper.includes("ERR_PAC_SCRIPT") ||
    upper.includes("PROXY")
  ) {
    return { kind: "proxy", detail };
  }
  if (
    upper.includes("ENOTFOUND") ||
    upper.includes("EAI_AGAIN") ||
    upper.includes("EAI_NODATA") ||
    upper.includes("ERR_NAME_NOT_RESOLVED") ||
    upper.includes("ERR_DNS_")
  ) {
    return { kind: "dns", detail };
  }
  return { kind: "offline", detail };
}

function isTransportWideChromiumError(detail: string): boolean {
  const upper = detail.toUpperCase();
  return (
    upper.includes("ERR_PROXY_CONNECTION_FAILED") ||
    upper.includes("ERR_TUNNEL_CONNECTION_FAILED") ||
    upper.includes("ERR_MANDATORY_PROXY_CONFIGURATION_FAILED") ||
    upper.includes("ERR_PAC_SCRIPT_FAILED") ||
    upper.includes("ERR_INTERNET_DISCONNECTED")
  );
}

function buildConnectivityErrorMessage(kind: NetworkFailureKind, hasCachedAccount: boolean): string {
  if (hasCachedAccount) {
    if (kind === "timeout") {
      return "CogniTara Cloud timed out. Offline mode remains active and cached account data stays available.";
    }
    return "You appear to be offline. Cached account data stays available.";
  }
  switch (kind) {
    case "captive_portal":
      return "Your network intercepted the connection to CogniTara Cloud (Wi-Fi sign-in page or web filter). Complete Wi-Fi login in your browser or switch networks, then try again.";
    case "tls_cert":
      return "Could not establish a secure HTTPS connection to CogniTara Cloud. Check that your PC date & time are correct and that your antivirus or firewall allows CogniTara Studio, then retry.";
    case "proxy":
      return "Windows proxy or VPN settings blocked the connection to CogniTara Cloud. Check your PC proxy/VPN settings or switch networks, then try again.";
    case "dns":
      return "Could not resolve CogniTara Cloud (DNS lookup failed). Check your internet connection or try another network (such as a mobile hotspot), then retry.";
    case "timeout":
      return "CogniTara Cloud timed out before responding. Check your internet connection or try another network, then retry.";
    default:
      return "Could not connect to CogniTara Cloud. Check your internet connection, Windows Firewall, or antivirus settings, then try again.";
  }
}

function parseJsonObject(text: string): { validJson: boolean; data: any } {
  const trimmed = String(text || "").trim();
  if (!trimmed) return { validJson: false, data: {} };
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { validJson: true, data: parsed };
    }
    return { validJson: false, data: {} };
  } catch {
    return { validJson: false, data: {} };
  }
}

async function fetchTextWithTimeout(
  fetcher: (url: string, init: any) => Promise<Response>,
  url: string,
  init: Record<string, unknown>,
  timeoutMs: number
): Promise<{ status: number; text: string; contentType: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(500, timeoutMs));
  try {
    const res = await fetcher(url, {
      ...init,
      signal: controller.signal,
    });
    const text =
      typeof res.text === "function"
        ? await res.text()
        : typeof (res as any).json === "function"
        ? JSON.stringify(await (res as any).json())
        : "";
    const contentType =
      typeof res.headers?.get === "function" ? String(res.headers.get("content-type") || "") : "";
    return { status: res.status, text, contentType };
  } finally {
    clearTimeout(timer);
  }
}

function httpsRequestIpv4(
  urlStr: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  headers: Record<string, string>,
  bodyJson: string | undefined,
  timeoutMs: number,
  redirectsLeft = 2
): Promise<{ status: number; text: string; contentType: string }> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      fn();
    };

    let parsed: URL;
    try {
      parsed = new URL(urlStr);
    } catch (err) {
      return finish(() => reject(err));
    }

    if (parsed.protocol !== "https:") {
      return finish(() => reject(new Error("IPv4 fallback requires HTTPS.")));
    }

    const payloadBuf = bodyJson !== undefined ? Buffer.from(bodyJson, "utf-8") : undefined;
    const reqHeaders: Record<string, string | number> = {
      ...headers,
      "Accept-Encoding": "identity",
    };
    if (payloadBuf !== undefined) {
      reqHeaders["Content-Length"] = payloadBuf.length;
    }

    const req = https.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port ? Number(parsed.port) : 443,
        path: `${parsed.pathname}${parsed.search}`,
        method,
        family: 4,
        headers: reqHeaders,
      },
      (res) => {
        const status = res.statusCode || 0;
        const location = res.headers.location;
        if (
          redirectsLeft > 0 &&
          location &&
          ((method === "GET" && (status === 301 || status === 302)) ||
            status === 307 ||
            status === 308)
        ) {
          res.resume();
          try {
            const nextUrl = new URL(location, parsed);
            if (nextUrl.protocol === "https:" && isOfficialProductionCloudUrl(nextUrl.origin)) {
              finish(() => {
                httpsRequestIpv4(
                  nextUrl.toString(),
                  method,
                  headers,
                  bodyJson,
                  timeoutMs,
                  redirectsLeft - 1
                ).then(resolve, reject);
              });
              return;
            }
          } catch {
            // Fall through and read response body
          }
        }

        const chunks: Buffer[] = [];
        res.on("data", (chunk) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        res.on("aborted", () => {
          finish(() => reject(new Error("ECONNRESET: response aborted")));
        });
        res.on("error", (err) => {
          finish(() => reject(err));
        });
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf-8");
          const contentType = String(res.headers["content-type"] || "");
          finish(() => resolve({ status, text, contentType }));
        });
      }
    );

    timer = setTimeout(() => {
      const timeoutErr = new Error("ETIMEDOUT: IPv4 request timed out");
      timeoutErr.name = "AbortError";
      req.destroy(timeoutErr);
      finish(() => reject(timeoutErr));
    }, Math.max(1_000, timeoutMs));

    req.on("error", (err) => {
      finish(() => reject(err));
    });

    if (payloadBuf !== undefined) {
      req.write(payloadBuf);
    }
    req.end();
  });
}

const CACHE_FILENAME = "studio-cloud-account.json";

interface PersistedCloudFile {
  version: 1;
  cloudUrl: string;
  tokenEnc?: string;
  tokenPlain?: string;
  expiresAt: string | null;
  lastSyncedAt: number;
  user: CloudAccountSession["user"];
  school: CloudAccountSession["school"];
  referralCode: string | null;
  licenses: CloudAccountSession["licenses"];
  directives?: CloudDirectives | null;
}

export class CloudAuthManager {
  private cloudUrl: string;
  private cached: PersistedCloudFile | null = null;
  private lastOffline = false;

  constructor(cloudUrl?: string) {
    this.cloudUrl =
      app && app.isPackaged
        ? PRODUCTION_CLOUD_URL
        : normalizeCloudUrl(cloudUrl || resolveCloudApiUrl());
    this.cached = this.readCacheFile();
    if (this.cached?.cloudUrl) {
      const normalizedCached = normalizeCloudUrl(this.cached.cloudUrl);
      this.cached.cloudUrl =
        app && app.isPackaged && !isOfficialProductionCloudUrl(normalizedCached)
          ? PRODUCTION_CLOUD_URL
          : normalizedCached;
    }
  }

  public getCloudUrl(): string {
    return this.cloudUrl;
  }

  public getCandidateCloudUrls(): string[] {
    const primary = normalizeCloudUrl(this.cloudUrl);
    if (!isOfficialProductionCloudUrl(primary)) {
      return [primary];
    }
    const ordered: string[] = [primary];
    for (const host of PRODUCTION_CLOUD_HOSTS) {
      if (!ordered.includes(host)) ordered.push(host);
    }
    return ordered;
  }

  public getActiveBearerToken(): string {
    return (this.decryptToken(this.cached) || "").trim();
  }

  private getCachePath(): string {
    return path.join(app.getPath("userData"), CACHE_FILENAME);
  }

  private encryptToken(raw: string): { tokenEnc?: string; tokenPlain?: string } {
    try {
      if (safeStorage.isEncryptionAvailable()) {
        return { tokenEnc: safeStorage.encryptString(raw).toString("base64") };
      }
    } catch {
      // Handled below
    }
    // Never write plaintext bearer tokens on packaged Windows builds
    if (app && app.isPackaged && process.platform === "win32") {
      return {};
    }
    return { tokenPlain: raw };
  }

  private decryptToken(file: PersistedCloudFile | null): string | null {
    if (!file) return null;
    if (file.tokenEnc) {
      try {
        if (safeStorage.isEncryptionAvailable()) {
          return safeStorage.decryptString(Buffer.from(file.tokenEnc, "base64"));
        }
      } catch {
        return null;
      }
    }
    if (app && app.isPackaged && process.platform === "win32") {
      return null;
    }
    return file.tokenPlain || null;
  }

  private readCacheFile(): PersistedCloudFile | null {
    const fp = this.getCachePath();
    try {
      if (!fs.existsSync(fp)) return null;
      const raw = fs.readFileSync(fp, "utf-8");
      const parsed = JSON.parse(raw) as PersistedCloudFile;
      if (!parsed || !parsed.user || !parsed.user.email) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  private writeCacheFile(data: PersistedCloudFile): void {
    const fp = this.getCachePath();
    fs.mkdirSync(path.dirname(fp), { recursive: true });
    fs.writeFileSync(fp, JSON.stringify(data, null, 2), "utf-8");
    this.cached = data;
  }

  private clearCacheFile(): void {
    this.cached = null;
    this.lastOffline = false;
    try {
      const fp = this.getCachePath();
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    } catch {
      // ignore
    }
  }

  public getSession(): CloudAccountSession {
    if (!this.cached || !this.decryptToken(this.cached)) {
      return {
        signedIn: false,
        offline: this.lastOffline,
        cloudUrl: this.cloudUrl,
        lastSyncedAt: null,
        user: null,
        school: null,
        referralCode: null,
        licenses: [],
        directives: null,
      };
    }
    const activeUrl = isOfficialProductionCloudUrl(this.cloudUrl)
      ? this.cloudUrl
      : this.cached.cloudUrl || this.cloudUrl;
    return {
      signedIn: true,
      offline: this.lastOffline,
      cloudUrl: activeUrl,
      lastSyncedAt: this.cached.lastSyncedAt,
      user: this.cached.user,
      school: this.cached.school,
      referralCode: this.cached.referralCode,
      licenses: this.cached.licenses || [],
      directives: this.cached.directives || null,
    };
  }

  public getAccessToken(): string | null {
    return this.decryptToken(this.cached);
  }

  private async requestJson(
    urlPath: string,
    method: "GET" | "POST" | "PATCH" | "DELETE",
    body?: Record<string, unknown>,
    token?: string | null,
    timeoutMs = 20_000
  ): Promise<{ ok: boolean; status: number; data: any; networkError?: boolean }> {
    const candidates = this.getCandidateCloudUrls();
    const isOfficial = candidates.length > 1 || isOfficialProductionCloudUrl(candidates[0]);
    const bodyJson = body ? JSON.stringify(body) : undefined;
    const appVer =
      app && typeof app.getVersion === "function" ? String(app.getVersion() || "").trim() : "";
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...(appVer ? { "User-Agent": `CogniTara-Studio/${appVer}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };

    const totalBudgetMs =
      isOfficial && timeoutMs <= 30_000 ? Math.max(timeoutMs, 30_000) : timeoutMs;
    const deadline = Date.now() + totalBudgetMs;

    const canUseElectronNetFetch = Boolean(
      net &&
        typeof net.fetch === "function" &&
        (!app || typeof app.isReady !== "function" || app.isReady())
    );

    let lastServerResponse: { ok: false; status: number; data: any } | null = null;
    let lastServerWasJson = false;
    let sawCaptivePortal = false;
    let sawTlsCert = false;
    let sawProxyFromNet = false;
    let sawDirectFailure = false;
    let lastDirectKind: NetworkFailureKind | null = null;
    let lastAnyKind: NetworkFailureKind = "offline";
    const attemptDiag: string[] = [];

    const evaluateHttpResponse = (
      base: string,
      transportLabel: string,
      raw: { status: number; text: string; contentType: string }
    ): { ok: boolean; status: number; data: any; networkError?: boolean } | null => {
      const { status, text, contentType } = raw;
      const { validJson, data } = parseJsonObject(text);

      // 413 Payload Too Large is a definitive API/edge rejection; never fail over
      if (status === 413) {
        this.lastOffline = false;
        return { ok: false, status: 413, data: validJson ? data : {} };
      }

      // Genuine JSON API response (< 500) -> succeed or return authoritative 4xx error immediately
      if (validJson && status >= 200 && status < 500) {
        this.lastOffline = false;
        if (isOfficial && isOfficialProductionCloudUrl(base)) {
          this.cloudUrl = base;
        }
        return {
          ok: status >= 200 && status < 300 && Boolean(data?.ok),
          status,
          data,
        };
      }

      // Server / CDN / Gateway 5xx -> fail over to next candidate host
      if (status >= 500) {
        attemptDiag.push(`${transportLabel}:${base}:HTTP_${status}`);
        lastServerWasJson = validJson;
        lastServerResponse = {
          ok: false,
          status,
          data: validJson
            ? data
            : {
                ok: false,
                error: "server_unavailable",
                message: `CogniTara Cloud is temporarily unavailable (HTTP ${status}). Please try again in a moment.`,
              },
        };
        return null;
      }

      // Non-JSON HTML response (captive portal, Wi-Fi login splash, or ISP filter page)
      const looksLikeHtml =
        contentType.toLowerCase().includes("text/html") ||
        /<html|<!doctype/i.test(text.slice(0, 256));
      if (isOfficial || status < 400 || looksLikeHtml) {
        sawCaptivePortal = true;
        attemptDiag.push(`${transportLabel}:${base}:NON_JSON_${status}`);
        return null;
      }

      // Non-JSON 4xx on a single custom/test endpoint -> preserve status cleanly
      this.lastOffline = false;
      return { ok: false, status, data: {} };
    };

    const computeAttemptTimeout = (hasMoreAttempts: boolean, capMs: number): number => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) return 0;
      if (!hasMoreAttempts) return remaining;
      if (timeoutMs > 30_000) {
        return Math.min(remaining, Math.max(15_000, Math.floor(timeoutMs * 0.6)));
      }
      return Math.min(remaining, capMs);
    };

    // Layer 1: Electron Chromium net.fetch (respects Windows system proxy, PAC, VPN, and Root CAs)
    if (canUseElectronNetFetch) {
      for (let i = 0; i < candidates.length; i++) {
        const base = candidates[i];
        const attemptMs = computeAttemptTimeout(true, 10_000);
        if (attemptMs <= 300) break;
        try {
          const raw = await fetchTextWithTimeout(
            (u, init) => net.fetch(u, init),
            `${base}${urlPath}`,
            {
              method,
              headers,
              body: bodyJson,
              credentials: "omit",
              cache: "no-store",
              bypassCustomProtocolHandlers: true,
            },
            attemptMs
          );
          const resolved = evaluateHttpResponse(base, "net", raw);
          if (resolved) return resolved;
        } catch (err) {
          const diag = classifyNetworkError(err);
          attemptDiag.push(`net:${base}:${diag.kind}(${diag.detail.slice(0, 60)})`);
          lastAnyKind = diag.kind;
          if (diag.kind === "tls_cert") sawTlsCert = true;
          if (diag.kind === "proxy") sawProxyFromNet = true;
          if (isTransportWideChromiumError(diag.detail)) {
            // Broken Windows proxy or NLA false-offline affects all Chromium requests; jump to direct fetch immediately
            break;
          }
        }
      }
    }

    // Layer 2: Node global.fetch (bypasses stale Windows proxy registry entries & NLA false-offline, and preserves unit test mocks)
    const shouldRunGlobalFetch =
      typeof globalThis.fetch === "function" &&
      Date.now() < deadline &&
      !(lastServerResponse && lastServerWasJson) &&
      (isOfficial || !canUseElectronNetFetch || !lastServerResponse);
    if (shouldRunGlobalFetch) {
      for (let i = 0; i < candidates.length; i++) {
        const base = candidates[i];
        const hasMore = isOfficial || i < candidates.length - 1;
        const attemptMs = computeAttemptTimeout(hasMore, 8_000);
        if (attemptMs <= 300) break;
        try {
          const raw = await fetchTextWithTimeout(
            (u, init) => fetch(u, init),
            `${base}${urlPath}`,
            {
              method,
              headers,
              body: bodyJson,
            },
            attemptMs
          );
          const resolved = evaluateHttpResponse(base, "fetch", raw);
          if (resolved) return resolved;
        } catch (err) {
          const diag = classifyNetworkError(err);
          attemptDiag.push(`fetch:${base}:${diag.kind}(${diag.detail.slice(0, 60)})`);
          sawDirectFailure = true;
          lastDirectKind = diag.kind;
          lastAnyKind = diag.kind;
          if (diag.kind === "tls_cert") sawTlsCert = true;
        }
      }
    }

    // Layer 3: Direct Node https.request with forced IPv4 (rescues broken IPv6 routers/hotspots & undici timeouts)
    if (isOfficial && !lastServerResponse && Date.now() < deadline) {
      const ipv4Hosts = Array.from(
        new Set<string>([
          "https://portal.cognitara.net",
          ...candidates,
        ])
      ).filter((h) => isOfficialProductionCloudUrl(h));

      for (let i = 0; i < ipv4Hosts.length; i++) {
        const base = ipv4Hosts[i];
        const hasMore = i < ipv4Hosts.length - 1;
        const attemptMs = computeAttemptTimeout(hasMore, 8_000);
        if (attemptMs <= 300) break;
        try {
          const raw = await httpsRequestIpv4(
            `${base}${urlPath}`,
            method,
            headers,
            bodyJson,
            attemptMs
          );
          const resolved = evaluateHttpResponse(base, "ipv4", raw);
          if (resolved) return resolved;
        } catch (err) {
          const diag = classifyNetworkError(err);
          attemptDiag.push(`ipv4:${base}:${diag.kind}(${diag.detail.slice(0, 60)})`);
          sawDirectFailure = true;
          lastDirectKind = diag.kind;
          lastAnyKind = diag.kind;
          if (diag.kind === "tls_cert") sawTlsCert = true;
        }
      }
    }

    // If any host returned an authoritative 5xx server error (and we didn't get a 2xx/4xx elsewhere), surface it accurately
    if (lastServerResponse) {
      this.lastOffline = false;
      return lastServerResponse;
    }

    this.lastOffline = true;
    let bestKind: NetworkFailureKind = lastAnyKind;
    if (sawCaptivePortal) {
      bestKind = "captive_portal";
    } else if (sawTlsCert) {
      bestKind = "tls_cert";
    } else if (sawDirectFailure && lastDirectKind) {
      bestKind = lastDirectKind;
    } else if (sawProxyFromNet) {
      bestKind = "proxy";
    }

    if (attemptDiag.length > 0 && isOfficial) {
      console.warn(
        `[CloudAuth] Unreachable for ${method} ${urlPath.split("?")[0]} (${bestKind}): ${attemptDiag.join("; ")}`
      );
    }

    return {
      ok: false,
      status: 0,
      networkError: true,
      data: {
        ok: false,
        error: "network_offline",
        cause_code: bestKind,
        message: buildConnectivityErrorMessage(bestKind, Boolean(this.cached)),
      },
    };
  }

  public async signUp(payload: {
    full_name?: string;
    school_name: string;
    email: string;
    password: string;
    phone?: string;
    display_hwid?: string;
  }): Promise<{
    ok: boolean;
    otp_required?: boolean;
    email?: string;
    purpose?: string;
    challenge_token?: string;
    session?: CloudAccountSession;
    message?: string;
    error?: string;
  }> {
    const cleanSchool = String(payload.school_name || "").trim();
    const res = await this.requestJson("/api/v1/auth/signup", "POST", {
      school_name: cleanSchool,
      full_name: String(payload.full_name || "").trim() || cleanSchool,
      email: payload.email,
      password: payload.password,
      phone: payload.phone,
      display_hwid: payload.display_hwid,
      client_type: "desktop",
      device_label: os.hostname(),
      app_version: app.getVersion(),
    });

    if (!res.ok) {
      return {
        ok: false,
        error: res.data?.error || "signup_failed",
        message: res.data?.message || "Could not create your cloud account.",
      };
    }

    if (res.data?.otp_required) {
      return {
        ok: true,
        otp_required: true,
        email: res.data.email || payload.email,
        purpose: res.data.purpose || "signup_verify",
        challenge_token: res.data.challenge_token || "",
        message: res.data.message || "Enter the 6-digit verification code sent to your email.",
      };
    }

    const rawToken = String(res.data.token || "").trim();
    const enc = this.encryptToken(rawToken);
    if (!rawToken || (!enc.tokenEnc && !enc.tokenPlain)) {
      return {
        ok: false,
        error: "secure_storage_unavailable",
        message: "Windows secure storage is unavailable to save your session. Restart CogniTara Studio and try again.",
      };
    }
    this.writeCacheFile({
      version: 1,
      cloudUrl: this.cloudUrl,
      ...enc,
      expiresAt: res.data.expires_at || null,
      lastSyncedAt: Date.now(),
      user: res.data.user,
      school: res.data.school || null,
      referralCode: res.data.referral_code || null,
      licenses: res.data.licenses || [],
      directives: res.data.directives || null,
    });

    return { ok: true, session: this.getSession() };
  }

  public async resetPassword(email: string, confirmation?: { code: string; new_password: string }) {
    const address = String(email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return { ok: false, message: "Enter your school email." };
    const body: Record<string, string> = { email: address };
    if (confirmation) {
      if (!/^\d{6}$/.test(confirmation.code) || typeof confirmation.new_password !== "string" || confirmation.new_password.length < 8) {
        return { ok: false, message: "Check the six-digit code and use at least 8 characters for your password." };
      }
      body.code = confirmation.code;
      body.new_password = confirmation.new_password;
    }
    const endpoint = confirmation ? "confirm" : "request";
    const res = await this.requestJson("/api/v1/auth/password-reset/" + endpoint, "POST", body);
    return { ok: res.ok && res.data?.ok === true, message: typeof res.data?.message === "string" ? res.data.message : "" };
  }

  public async signIn(payload: {
    email: string;
    password: string;
    display_hwid?: string;
  }): Promise<{
    ok: boolean;
    otp_required?: boolean;
    email?: string;
    purpose?: string;
    challenge_token?: string;
    session?: CloudAccountSession;
    message?: string;
    error?: string;
  }> {
    const res = await this.requestJson("/api/v1/auth/signin", "POST", {
      ...payload,
      client_type: "desktop",
      device_label: os.hostname(),
      app_version: app.getVersion(),
    });

    if (!res.ok) {
      return {
        ok: false,
        error: res.data?.error || "signin_failed",
        message: res.data?.message || "Invalid email address or password.",
      };
    }

    if (res.data?.otp_required) {
      return {
        ok: true,
        otp_required: true,
        email: res.data.email || payload.email,
        purpose: res.data.purpose || "signin_otp",
        challenge_token: res.data.challenge_token || "",
        message: res.data.message || "Enter the 6-digit security code sent to your email.",
      };
    }

    const rawToken = String(res.data.token || "").trim();
    const enc = this.encryptToken(rawToken);
    if (!rawToken || (!enc.tokenEnc && !enc.tokenPlain)) {
      return {
        ok: false,
        error: "secure_storage_unavailable",
        message: "Windows secure storage is unavailable to save your session. Restart CogniTara Studio and try again.",
      };
    }
    this.writeCacheFile({
      version: 1,
      cloudUrl: this.cloudUrl,
      ...enc,
      expiresAt: res.data.expires_at || null,
      lastSyncedAt: Date.now(),
      user: res.data.user,
      school: res.data.school || null,
      referralCode: res.data.referral_code || null,
      licenses: res.data.licenses || [],
      directives: res.data.directives || null,
    });

    return { ok: true, session: this.getSession() };
  }

  public async verifyOtp(payload: {
    email: string;
    code: string;
    purpose?: string;
    challenge_token?: string;
    method?: string;
    display_hwid?: string;
  }): Promise<{ ok: boolean; session?: CloudAccountSession; message?: string; error?: string }> {
    const res = await this.requestJson("/api/v1/auth/otp/verify", "POST", {
      email: payload.email,
      code: payload.code,
      purpose: payload.purpose,
      challenge_token: payload.challenge_token || "",
      method: payload.method || "email_otp",
      client_type: "desktop",
      device_label: os.hostname(),
      display_hwid: payload.display_hwid,
      app_version: app.getVersion(),
    });

    if (!res.ok) {
      return {
        ok: false,
        error: res.data?.error || "otp_invalid",
        message: res.data?.message || "Invalid or expired verification code.",
      };
    }

    const rawToken = String(res.data.token || "").trim();
    const enc = this.encryptToken(rawToken);
    if (!rawToken || (!enc.tokenEnc && !enc.tokenPlain)) {
      return {
        ok: false,
        error: "secure_storage_unavailable",
        message: "Windows secure storage is unavailable to save your session. Restart CogniTara Studio and try again.",
      };
    }
    this.writeCacheFile({
      version: 1,
      cloudUrl: this.cloudUrl,
      ...enc,
      expiresAt: res.data.expires_at || null,
      lastSyncedAt: Date.now(),
      user: res.data.user,
      school: res.data.school || null,
      referralCode: res.data.referral_code || null,
      licenses: res.data.licenses || [],
      directives: res.data.directives || null,
    });

    return { ok: true, session: this.getSession() };
  }

  public async resendOtp(payload: {
    email: string;
    purpose?: string;
    challenge_token?: string;
  }): Promise<{ ok: boolean; retry_after_sec?: number; message?: string; error?: string }> {
    const res = await this.requestJson("/api/v1/auth/otp/send", "POST", {
      email: payload.email,
      purpose: payload.purpose || "signup_verify",
      challenge_token: payload.challenge_token || "",
    });
    if (!res.ok) {
      return {
        ok: false,
        error: res.data?.error || "otp_send_failed",
        retry_after_sec: res.data?.retry_after_sec,
        message: res.data?.message || "Could not resend verification code yet.",
      };
    }
    return { ok: true, message: res.data?.message || "Fresh 6-digit code sent to your inbox." };
  }

  public async syncProfile(): Promise<{ ok: boolean; offline?: boolean; session: CloudAccountSession; message?: string }> {
    const token = this.decryptToken(this.cached);
    if (!token || !this.cached) {
      if (this.cached && !token) {
        this.clearCacheFile();
      }
      return { ok: false, session: this.getSession(), message: "Not signed in to CogniTara Cloud." };
    }

    const res = await this.requestJson("/api/v1/auth/me", "GET", undefined, token);
    // Abort stale response if user signed out or switched accounts while sync was in flight
    if (!this.cached || this.getAccessToken() !== token) {
      return { ok: false, session: this.getSession(), message: "Cloud session changed while syncing." };
    }
    if (res.networkError) {
      return {
        ok: true,
        offline: true,
        session: this.getSession(),
        message: "Offline. Using locally cached CogniTara Cloud profile.",
      };
    }

    if (res.status === 401) {
      this.clearCacheFile();
      return {
        ok: false,
        session: this.getSession(),
        message: res.data?.message || "Cloud session expired. Please sign in again.",
      };
    }

    if (res.ok && res.data?.user) {
      this.writeCacheFile({
        ...this.cached,
        cloudUrl: this.cloudUrl,
        lastSyncedAt: Date.now(),
        user: res.data.user,
        school: res.data.school || this.cached.school,
        referralCode: res.data.referral_code ?? this.cached.referralCode,
        licenses: Array.isArray(res.data.licenses) ? res.data.licenses : this.cached.licenses,
        directives: res.data.directives || this.cached.directives || null,
      });
      return { ok: true, offline: false, session: this.getSession() };
    }

    return { ok: false, session: this.getSession(), message: res.data?.message || "Sync failed." };
  }

  public async signOut(): Promise<{ ok: boolean; session: CloudAccountSession }> {
    const token = this.decryptToken(this.cached);
    // Clear local credentials immediately so concurrent background syncs cannot resurrect or mix sessions
    this.clearCacheFile();
    if (token) {
      await this.requestJson("/api/v1/auth/signout", "POST", {}, token, 8_000).catch(() => {});
    }
    return { ok: true, session: this.getSession() };
  }

  // ---- School Profile Sync ----

  public async syncSchoolProfileToCloud(payload: {
    school_name?: string;
    school_motto?: string;
    academic_session?: string;
    current_term?: string;
    logo_data_url?: string | null;
    remove_logo?: boolean;
    admin_full_name?: string;
    admin_username?: string;
    onboarding_completed?: boolean;
    last_lan_ip?: string;
    display_hwid?: string;
  }): Promise<{ ok: boolean; offline?: boolean; school?: any; message?: string; error?: string }> {
    const token = this.getAccessToken();
    if (!token) {
      return { ok: false, error: "unauthorized", message: "Sign in to CogniTara Cloud to sync your school profile." };
    }
    const res = await this.requestJson(
      "/api/v1/school/profile",
      "POST",
      {
        ...payload,
        machine_hostname: os.hostname(),
        os_version: `${os.platform()} ${os.release()}`,
        app_version: app.getVersion(),
      },
      token,
      30_000
    );
    if (res.networkError) {
      return {
        ok: false,
        offline: true,
        error: "network_offline",
        message: res.data?.message || "Offline. Saved locally and will sync when connected.",
      };
    }
    if (res.ok && res.data?.school && this.cached && this.getAccessToken() === token) {
      this.writeCacheFile({
        ...this.cached,
        lastSyncedAt: Date.now(),
        school: {
          ...(this.cached.school || ({} as any)),
          ...res.data.school,
        },
      });
    }
    return res.ok
      ? { ok: true, school: res.data.school, message: res.data.message }
      : { ok: false, error: res.data?.error || "profile_sync_failed", message: res.data?.message || "Could not sync school profile to CogniTara Cloud." };
  }

  // ---- Cloud Exam Database Backups & 7-Day Configurable Reminder ----

  public async listCloudBackups(): Promise<any> {
    const token = this.getAccessToken();
    if (!token) {
      return { ok: false, error: "unauthorized", message: "Sign in to CogniTara Cloud to view cloud backups." };
    }
    const res = await this.requestJson("/api/v1/backups", "GET", undefined, token);
    return res.ok ? res.data : { ok: false, error: res.data?.error, message: res.data?.message || "Could not load cloud backups." };
  }

  private transferError(res: { status:number; data:any }) {
    const message = res.status === 401 ? "Your cloud session expired. Sign in again from Cloud."
      : res.status === 413 ? "The backup exceeded the cloud request limit."
      : res.data?.message || "Could not complete the transfer. Check your connection and retry.";
    return { ok:false, error:res.data?.error || "backup_transfer", message };
  }

  public async uploadCloudBackup(payload: {
    filename: string;
    label?: string;
    raw_size_bytes: number;
    stats?: Record<string, unknown>;
    payload_b64: string;
    sha256: string;
  }, progress: (stage:string) => void = () => {}): Promise<any> {
    const token=this.getAccessToken();
    if(!token) return this.transferError({status:401,data:{}});
    const { payload_b64, ...meta }=payload;
    const bytes=Buffer.from(payload_b64,"base64");
    if(!bytes.length || bytes.length>15*1024*1024) return {ok:false,message:"Backups must contain data and fit within 15 MB compressed."};
    if(createHash("sha256").update(bytes).digest("hex")!==meta.sha256)
      return {ok:false,message:"The local snapshot did not pass verification. Create a new backup."};
    const count=Math.ceil(payload_b64.length/PART);
    const upload_id=randomUUID();
    const transfer={upload_id,part_count:count,sha256:meta.sha256};
    if(count>1) {
      for(let i=0;i<count;i++){
        const part={...transfer,payload_b64:payload_b64.slice(i*PART,(i+1)*PART)};
        for(let attempt=0; ;attempt++) {
          progress((attempt?"Retrying":"Sending")+" part "+(i+1)+" of "+count);
          const res=await this.requestJson("/api/v1/backups?part="+i,"POST",part,token,60000);
          if(res.ok && res.data?.part===i)break;
          if(res.ok) return {ok:false,message:"The cloud service needs an update to receive large backups."};
          if(attempt>=2 || (res.status>0 && res.status<500))return this.transferError(res);
          await new Promise(resolve=>setTimeout(resolve,750*(attempt+1)));
        }
      }
    }
    progress(count>1?"Verifying cloud copy":"Sending and verifying");
    const res=await this.requestJson("/api/v1/backups","POST",{
      ...meta,app_version:app.getVersion(),...(count>1?transfer:{payload_b64})
    },token,180000);
    let receipt=res.data?.backup;
    // The save can finish before the optional portal sync times out.
    if(!res.ok && (res.networkError || res.status>=500)){
      const recent=await this.requestJson("/api/v1/backups","GET",undefined,token);
      if(recent.ok)receipt=recent.data.backups?.find((b:any)=>b.sha256===meta.sha256 && b.filename===meta.filename);
    }
    if(!res.ok && !receipt)return this.transferError(res);
    if(!receipt?.id || receipt.sha256!==meta.sha256 || Number(receipt.compressed_bytes)!==bytes.length)
      return {ok:false,message:"Cloud did not confirm this backup. Refresh your cloud copies before retrying."};
    if(this.cached?.school && this.getAccessToken()===token){
      const last_cloud_backup_at=receipt.created_at||new Date().toISOString();
      this.writeCacheFile({...this.cached,school:{...this.cached.school,last_cloud_backup_at},
        directives:{...this.cached.directives,last_cloud_backup_at}});
    }
    return {ok:true,backup:receipt,online_portal_synced:res.data?.online_portal_synced===true};
  }

  public async downloadCloudBackup(backupId:string,progress:(stage:string)=>void=()=>{}):Promise<any>{
    const token=this.getAccessToken();
    if(!token)return this.transferError({status:401,data:{}});
    const chunks:string[]=[];
    let count=1, receipt:any;
    for(let i=0;i<count;i++){
      progress(count===1?"Downloading backup":"Receiving part "+(i+1)+" of "+count);
      const res=await this.requestJson(`/api/v1/backups/${encodeURIComponent(backupId)}/download?format=json&part=${i}`,"GET",undefined,token,60000);
      if(!res.ok)return this.transferError(res);
      const b=res.data?.backup;
      if(!b?.payload_b64 || b.id!==backupId || (i && b.sha256!==receipt.sha256))return {ok:false,message:"Could not verify the downloaded parts."};
      if(!i){
        receipt=b;
        if(res.data.part===0)count=Math.ceil(Math.ceil(Number(b.compressed_bytes)/3)*4/PART);
        if(!Number.isInteger(count)||count<1||count>10)return {ok:false,message:"Invalid cloud backup size."};
      }
      chunks.push(b.payload_b64);
    }
    const payload_b64=chunks.join("");
    const data=Buffer.from(payload_b64,"base64");
    if(Number(receipt.compressed_bytes)!==data.length || createHash("sha256").update(data).digest("hex")!==receipt.sha256)
      return {ok:false,message:"This copy failed verification. Your local data has not changed."};
    if(this.getAccessToken()!==token)return this.transferError({status:401,data:{}});
    progress("Checking and restoring");
    return {ok:true,backup:{...receipt,payload_b64}};
  }

  public async deleteCloudBackup(backupId: string): Promise<any> {
    const token = this.getAccessToken();
    if (!token) return { ok: false, error: "unauthorized" };
    const res = await this.requestJson(`/api/v1/backups?id=${encodeURIComponent(backupId)}`, "DELETE", undefined, token);
    return res.ok ? res.data : { ok: false, message: res.data?.message || "Could not delete cloud backup." };
  }

  // ---- School Reviews & Ratings (Desktop App -> CogniTara HQ -> Public Website) ----

  public async getMySchoolReview(): Promise<any> {
    const token = this.getAccessToken();
    if (!token) {
      return { ok: false, error: "unauthorized", message: "Sign in to CogniTara Cloud to rate the app." };
    }
    const res = await this.requestJson("/api/v1/reviews?mine=1", "GET", undefined, token);
    return res.ok ? res.data : { ok: false, error: res.data?.error, message: res.data?.message || "Could not load your rating." };
  }

  public async submitSchoolReview(payload: {
    rating: number;
    headline?: string;
    body: string;
    author_name?: string;
    author_role?: string;
    city_state?: string;
  }): Promise<any> {
    const token = this.getAccessToken();
    if (!token) {
      return { ok: false, error: "unauthorized", message: "Sign in to your CogniTara Cloud account first." };
    }
    const res = await this.requestJson(
      "/api/v1/reviews",
      "POST",
      {
        ...payload,
        app_version: app.getVersion(),
      },
      token
    );
    return res.ok ? res.data : { ok: false, error: res.data?.error, message: res.data?.message || "Could not submit your review." };
  }

  public async submitAppFeedback(payload: {
    category?: string;
    message: string;
    school_name?: string;
    author_name?: string;
    author_email?: string;
  }): Promise<any> {
    const token = this.getAccessToken() || undefined;
    const res = await this.requestJson(
      "/api/v1/feedback",
      "POST",
      {
        ...payload,
        app_version: app.getVersion(),
      },
      token
    );
    return res.ok
      ? res.data
      : { ok: false, error: res.data?.error, message: res.data?.message || "Could not send improvement feedback right now." };
  }

  // ---- Online Exam Portal (portal.cognitara.net) Control & Two-Way Sync ----

  public async getOnlinePortalStatus(): Promise<any> {
    const token = this.getAccessToken();
    if (!token) {
      return { ok: false, error: "unauthorized", message: "Sign in to CogniTara Cloud to manage your Online Exam Portal." };
    }
    const res = await this.requestJson("/api/v1/portal/control", "GET", undefined, token);
    if (res.ok && res.data?.school && this.cached && this.cached.school && this.getAccessToken() === token) {
      this.writeCacheFile({
        ...this.cached,
        school: {
          ...this.cached.school,
          school_code: res.data.school.school_code || this.cached.school.school_code,
          online_portal_enabled: Boolean(res.data.school.online_portal_enabled),
          online_teachers_enabled: Boolean(res.data.school.online_teachers_enabled),
          online_students_enabled: Boolean(res.data.school.online_students_enabled),
          online_synced_at: res.data.school.online_synced_at || null,
        },
      });
    }
    return res.ok ? res.data : { ok: false, error: res.data?.error, message: res.data?.message || "Could not load Online Portal status." };
  }

  public async updateOnlinePortalToggles(patch: {
    online_portal_enabled?: boolean;
    online_teachers_enabled?: boolean;
    online_students_enabled?: boolean;
    online_portal_notice?: string;
  }): Promise<any> {
    const token = this.getAccessToken();
    if (!token) {
      return { ok: false, error: "unauthorized", message: "Sign in to CogniTara Cloud first." };
    }
    const res = await this.requestJson("/api/v1/portal/control", "PATCH", patch, token);
    if (res.ok && res.data?.school && this.cached && this.cached.school && this.getAccessToken() === token) {
      this.writeCacheFile({
        ...this.cached,
        school: {
          ...this.cached.school,
          online_portal_enabled: Boolean(res.data.school.online_portal_enabled),
          online_teachers_enabled: Boolean(res.data.school.online_teachers_enabled),
          online_students_enabled: Boolean(res.data.school.online_students_enabled),
        },
      });
    }
    return res.ok ? res.data : { ok: false, error: res.data?.error, message: res.data?.message || "Could not update Online Portal settings." };
  }

  public async syncOnlinePortalNow(): Promise<any> {
    const token = this.getAccessToken();
    if (!token) {
      return { ok: false, error: "unauthorized", message: "Sign in to CogniTara Cloud first." };
    }
    const res = await this.requestJson("/api/v1/portal/sync", "POST", {}, token, 60_000);
    return res.ok ? res.data : { ok: false, error: res.data?.error, message: res.data?.message || "Could not sync database to Online Portal." };
  }

  public async fetchOnlinePortalDelta(): Promise<any> {
    const token = this.getAccessToken();
    if (!token) {
      return { ok: false, error: "unauthorized", message: "Sign in to CogniTara Cloud first." };
    }
    const res = await this.requestJson("/api/v1/portal/sync/delta", "GET", undefined, token, 45_000);
    return res.ok ? res.data : { ok: false, error: res.data?.error, message: res.data?.message || "Could not fetch online results." };
  }

  public async acknowledgeOnlinePortalDelta(
    payload:
      | string[]
      | {
          attempt_ids?: string[];
          exam_local_ids?: number[];
          question_local_ids?: number[];
          teacher_local_ids?: number[];
          student_local_ids?: number[];
          exported_at?: string | null;
          mark_all_delta?: boolean;
        }
  ): Promise<any> {
    const token = this.getAccessToken();
    if (!token) return { ok: false };
    const body = Array.isArray(payload)
      ? payload.length
        ? { attempt_ids: payload, mark_all_delta: true }
        : { mark_all: true, mark_all_delta: true }
      : {
          attempt_ids: Array.isArray(payload.attempt_ids) ? payload.attempt_ids : [],
          exam_local_ids: Array.isArray(payload.exam_local_ids) ? payload.exam_local_ids : [],
          question_local_ids: Array.isArray(payload.question_local_ids) ? payload.question_local_ids : [],
          teacher_local_ids: Array.isArray(payload.teacher_local_ids) ? payload.teacher_local_ids : [],
          student_local_ids: Array.isArray(payload.student_local_ids) ? payload.student_local_ids : [],
          exported_at: payload.exported_at || undefined,
          mark_all_delta: payload.mark_all_delta !== false,
        };
    const res = await this.requestJson("/api/v1/portal/sync/delta", "POST", body, token);
    return res.ok ? res.data : { ok: false };
  }

  // ---- v2.9.0 Redeem Code Activation, Admin-Controlled Single-Use Trial & HQ Error Reports ----

  public async redeemCode(payload: {
    code: string;
    school_name?: string;
    email?: string;
    hwid_hash?: string;
    display_hwid?: string;
    hw_component_hashes?: Record<string, string>;
    machine_hostname?: string;
    os_version?: string;
  }): Promise<any> {
    const token = this.getAccessToken() || undefined;
    const res = await this.requestJson(
      "/api/v1/promo/redeem",
      "POST",
      {
        ...payload,
        machine_hostname: payload.machine_hostname || os.hostname(),
        os_version: payload.os_version || `${os.platform()} ${os.release()}`,
        app_version: app.getVersion(),
      },
      token,
      25_000
    );
    if (res.ok && res.data?.ok) {
      return res.data;
    }
    return {
      ok: false,
      error: res.data?.error || (res.networkError ? "network_offline" : "redeem_failed"),
      message: res.data?.message || "Could not redeem this code. Check the code and your internet connection.",
    };
  }

  public async checkTrialEligibility(hwidHash?: string): Promise<any> {
    const token = this.getAccessToken() || undefined;
    const qs = hwidHash ? `?hwid_hash=${encodeURIComponent(hwidHash)}` : "";
    const res = await this.requestJson(`/api/v1/licenses/trial${qs}`, "GET", undefined, token, 15_000);
    if (res.ok && res.data?.ok) {
      return res.data;
    }
    return {
      ok: false,
      offline: Boolean(res.networkError),
      allow_trial_activation: false,
      free_trial_days: 0,
      eligible: false,
      reason: res.networkError ? "offline" : res.data?.error || "unavailable",
      message: res.data?.message || "Connect to the internet to check free trial eligibility.",
    };
  }

  public async claimTrial(payload: {
    hwid_hash: string;
    display_hwid?: string;
    hw_component_hashes?: Record<string, string>;
    machine_hostname?: string;
    os_version?: string;
    school_name?: string;
  }): Promise<any> {
    const token = this.getAccessToken() || undefined;
    const res = await this.requestJson(
      "/api/v1/licenses/trial",
      "POST",
      {
        ...payload,
        machine_hostname: payload.machine_hostname || os.hostname(),
        os_version: payload.os_version || `${os.platform()} ${os.release()}`,
        app_version: app.getVersion(),
      },
      token,
      25_000
    );
    if (res.ok && res.data?.ok) {
      return res.data;
    }
    return {
      ok: false,
      error: res.data?.error || (res.networkError ? "network_offline" : "trial_claim_failed"),
      message: res.data?.message || "Could not activate free trial.",
    };
  }

  public async submitErrorReport(payload: {
    category?: string;
    subject: string;
    description: string;
    school_name?: string;
    school_email?: string;
    display_hwid?: string;
    os_info?: string;
    diagnostics?: Record<string, unknown>;
  }): Promise<any> {
    const token = this.getAccessToken() || undefined;
    const res = await this.requestJson(
      "/api/v1/error-reports",
      "POST",
      {
        ...payload,
        app_version: app.getVersion(),
        os_info: payload.os_info || `${os.platform()} ${os.release()} (${os.arch()})`,
      },
      token,
      20_000
    );
    if (res.ok && res.data?.ok) {
      return res.data;
    }
    return {
      ok: false,
      error: res.data?.error || (res.networkError ? "network_offline" : "error_report_failed"),
      message: res.data?.message || "Could not send error report to CogniTara HQ right now.",
    };
  }

  public async pushUsageTelemetry(payload: {
    source_instance_id: string;
    rows: Array<Record<string, unknown>>;
  }): Promise<{ ok: boolean; upserted?: number }> {
    const token = this.getAccessToken();
    if (!token || !Array.isArray(payload.rows) || payload.rows.length === 0) {
      return { ok: false };
    }
    const res = await this.requestJson(
      "/api/v1/telemetry/usage",
      "POST",
      {
        source_instance_id: payload.source_instance_id,
        rows: payload.rows.slice(0, 500),
        app_version: app.getVersion(),
      },
      token,
      15_000
    );
    return { ok: Boolean(res.ok && res.data?.ok), upserted: Number(res.data?.upserted || 0) };
  }
}
