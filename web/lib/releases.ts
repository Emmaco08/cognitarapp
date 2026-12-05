const FALLBACK_RELEASE_URL = "https://github.com/Emmaco08/cognitarapp/releases/latest";

export const LATEST_WINDOWS_RELEASE = {
  version: "2.20.0",
  tag: "v2.20.0",
  setupFilename: "CogniTara-Studio-Setup-2.20.0-x64.exe",
  releaseUrl: "https://github.com/Emmaco08/cognitarapp/releases/tag/v2.20.0",
} as const;

let cachedRelease: { url: string; version: string; expiresAt: number } | null = null;

export async function resolveLatestWindowsInstaller(): Promise<{ url: string; version: string }> {
  const now = Date.now();
  if (cachedRelease && cachedRelease.expiresAt > now) {
    return { url: cachedRelease.url, version: cachedRelease.version };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch("https://api.github.com/repos/Emmaco08/cognitarapp/releases/latest", {
      signal: controller.signal,
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "CogniTara-Cloud/2.20.0",
      },
      cache: "no-store",
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json().catch(() => null)) as {
        tag_name?: string;
        html_url?: string;
        assets?: Array<{ name?: string; browser_download_url?: string }>;
      } | null;
      const version = String(data?.tag_name || "v2.20.0");
      const exeAsset = Array.isArray(data?.assets)
        ? data.assets.find((a) =>
            typeof a?.name === "string" && /CogniTara-Studio-Setup-.*\.exe$/i.test(a.name)
          ) ||
          data.assets.find((a) => typeof a?.name === "string" && a.name.toLowerCase().endsWith(".exe"))
        : null;
      const url = exeAsset?.browser_download_url || data?.html_url || FALLBACK_RELEASE_URL;
      cachedRelease = { url, version, expiresAt: now + 5 * 60 * 1000 };
      return { url, version };
    }
  } catch {
    // Fallback cleanly if GitHub API is unreachable
  }

  return { url: FALLBACK_RELEASE_URL, version: "v2.20.0" };
}
