const FALLBACK_RELEASE_URL = "https://github.com/Emmaco08/cognitarapp/releases/latest";

export const LATEST_WINDOWS_RELEASE = {
  version: "2.23.0",
  tag: "v2.23.0",
  setupFilename: "CogniTara-Studio-Setup-2.23.0-x64.exe",
  releaseUrl: "https://github.com/Emmaco08/cognitarapp/releases/tag/v2.23.0",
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
        "User-Agent": "CogniTara-Cloud/2.23.0",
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
      const version = String(data?.tag_name || "");
      if (!/^v\d+\.\d+\.\d+$/.test(version)) throw new Error("Unexpected release tag");
      const filename = `CogniTara-Studio-Setup-${version.slice(1)}-x64.exe`;
      const url = `https://github.com/Emmaco08/cognitarapp/releases/download/${version}/${filename}`;
      if (!data?.assets?.some(a => a.name === filename && a.browser_download_url === url) ||
          !data.assets.some(a => a.name === "SHA256SUMS.txt")) throw new Error("Incomplete release");
      cachedRelease = { url, version, expiresAt: now + 5 * 60 * 1000 };
      return { url, version };
    }
  } catch {
    // Fallback cleanly if GitHub API is unreachable
  }

  return { url: FALLBACK_RELEASE_URL, version: LATEST_WINDOWS_RELEASE.tag };
}
