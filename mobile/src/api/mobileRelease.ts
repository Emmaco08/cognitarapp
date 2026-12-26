// Public requests only. No portal token, school identifier or user data.
const repo = 'Emmaco08/cognitarapp';
const web = 'https://github.com/' + repo;
export type AndroidRelease = { version: string; url: string };

function compare(a: string, b: string) {
  const right = b.split('.').map(Number);
  for (const [index, part] of a.split('.').entries()) {
    const difference = Number(part) - right[index];
    if (difference) return difference;
  }
  return 0;
}

export function stableMobileRelease(rows: unknown): AndroidRelease | null {
  if (!Array.isArray(rows)) throw new Error('Invalid release list');
  let latest: AndroidRelease | null = null;
  for (const row of rows) {
    if (row?.prerelease !== false || row?.draft !== false) continue;
    const version = /^mobile-v(\d{1,6}\.\d{1,6}\.\d{1,6})$/.exec(row.tag_name)?.[1];
    if (!version || (latest && compare(version, latest.version) <= 0)) continue;
    const apk = 'CogniTara-Mobile-v' + version + '-android.apk';
    const url = web + '/releases/download/' + row.tag_name + '/' + apk;
    if (Array.isArray(row.assets) && row.assets.some((a: any) =>
      a?.name === apk && a.state === 'uploaded' && a.size > 0 && a.browser_download_url === url)) {
      latest = {version, url};
    }
  }
  return latest;
}

export async function checkAndroidRelease(current: string): Promise<AndroidRelease | null> {
  if (!/^\d+\.\d+\.\d+$/.test(current)) throw new Error('Unknown installed version');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch('https://api.github.com/repos/' + repo + '/releases?per_page=50', {
      credentials: 'omit', headers: {Accept: 'application/vnd.github+json'}, signal: controller.signal,
    });
    if (!response.ok) throw new Error('Release service unavailable');
    const release = stableMobileRelease(await response.json());
    if (!release) throw new Error('No confirmed Android release');
    return compare(release.version, current) > 0 ? release : null;
  } finally {
    clearTimeout(timer);
  }
}
