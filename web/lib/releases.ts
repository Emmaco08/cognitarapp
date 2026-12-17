const RELEASES_URL = "https://github.com/Emmaco08/cognitarapp/releases";

export const LATEST_WINDOWS_RELEASE = {
  version: "2.24.0",
  tag: "v2.24.0",
  setupFilename: "CogniTara-Studio-Setup-2.24.0-x64.exe",
  releaseUrl: "https://github.com/Emmaco08/cognitarapp/releases/tag/v2.24.0",
} as const;

let cachedRelease: { url: string; version: string; expiresAt: number } | null = null;

export async function resolveLatestWindowsInstaller(): Promise<{ url: string; version: string }> {
  const now = Date.now();
  if (cachedRelease && cachedRelease.expiresAt > now) {
    return { url: cachedRelease.url, version: cachedRelease.version };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch("https://api.github.com/repos/Emmaco08/cognitarapp/releases/latest", {
      signal: controller.signal,
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": `CogniTara-Cloud/${LATEST_WINDOWS_RELEASE.version}`,
      },
      cache: "no-store",
    });

    if (res.ok) {
      const data = (await res.json().catch(() => null)) as {
        tag_name?: string;
        draft?: boolean;
        prerelease?: boolean;
        assets?: Array<{ name?: string; browser_download_url?: string }>;
      } | null;
      const version = String(data?.tag_name || "");
      if (data?.draft || data?.prerelease || !/^v\d+\.\d+\.\d+$/.test(version)) throw new Error("Unexpected release tag");
      // A cached GitHub feed can lag behind a verified public release.
      const pinned = LATEST_WINDOWS_RELEASE.version.split(".").map(Number);
      const remote = version.slice(1).split(".").map(Number);
      const diff = remote.findIndex((part, i) => part !== pinned[i]);
      if (diff !== -1 && remote[diff] < pinned[diff]) throw new Error("Stale release feed");
      const filename = `CogniTara-Studio-Setup-${version.slice(1)}-x64.exe`;
      const url = `${RELEASES_URL}/download/${version}/${filename}`;
      if (!data?.assets?.some(a => a.name === filename && a.browser_download_url === url) ||
          !data.assets.some(a => a.name === "SHA256SUMS.txt")) throw new Error("Incomplete release");
      cachedRelease = { url, version, expiresAt: now + 5 * 60 * 1000 };
      return { url, version };
    }
  } catch {
    // Keep direct downloads working during rate limits and incomplete releases.
  } finally {
    clearTimeout(timer);
  }

  return {
    url: `${RELEASES_URL}/download/${LATEST_WINDOWS_RELEASE.tag}/${LATEST_WINDOWS_RELEASE.setupFilename}`,
    version: LATEST_WINDOWS_RELEASE.tag,
  };
}
