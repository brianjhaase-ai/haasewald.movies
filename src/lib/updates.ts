/**
 * In-app update check against GitHub Releases (public repository, no token needed).
 * Pure helpers live here; the Android download/install part is in updatesIo.ts.
 */
export const RELEASES_API = 'https://api.github.com/repos/brianjhaase-ai/haasewald.movies/releases/latest';

export interface UpdateInfo {
  version: string; // e.g. "1.2.0"
  notes: string;
  apkUrl: string;
  apkName: string;
  sizeBytes: number;
  pageUrl: string;
  publishedAt: string;
}

/** -1 if a < b, 0 if equal, 1 if a > b. Ignores a leading "v" and any "-suffix". */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

 
export function parseRelease(json: any): UpdateInfo | null {
  if (!json || json.draft || json.prerelease || typeof json.tag_name !== 'string') return null;
  const apk = (json.assets ?? []).find((a: any) => typeof a?.name === 'string' && a.name.endsWith('.apk') && !a.name.includes('-TEST'));
  if (!apk?.browser_download_url) return null;
  return {
    version: json.tag_name.replace(/^v/i, ''),
    notes: typeof json.body === 'string' ? json.body : '',
    apkUrl: apk.browser_download_url,
    apkName: apk.name,
    sizeBytes: apk.size ?? 0,
    pageUrl: json.html_url ?? '',
    publishedAt: json.published_at ?? '',
  };
}

/** Returns the newer release, or null if up to date / no release / offline. */
export async function checkForUpdate(currentVersion: string, fetchImpl: typeof fetch = fetch): Promise<UpdateInfo | null> {
  const res = await fetchImpl(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } });
  if (res.status === 404) return null; // no releases yet
  if (!res.ok) throw new Error(`GitHub returned HTTP ${res.status}`);
  const info = parseRelease(await res.json());
  if (!info) return null;
  return compareVersions(info.version, currentVersion) > 0 ? info : null;
}
