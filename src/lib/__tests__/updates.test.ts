import { checkForUpdate, compareVersions, parseRelease } from '../updates';

const release = {
  tag_name: 'v1.2.0',
  draft: false,
  prerelease: false,
  body: 'Fixes',
  html_url: 'https://github.com/x/y/releases/tag/v1.2.0',
  assets: [{ name: 'haasewald-movies-1.2.0.apk', browser_download_url: 'https://example/a.apk', size: 17000000 }],
};

describe('update check', () => {
  test('version comparison', () => {
    expect(compareVersions('1.2.0', '1.1.9')).toBe(1);
    expect(compareVersions('v1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('1.0', '1.0.1')).toBe(-1);
    expect(compareVersions('1.10.0', '1.9.0')).toBe(1);
  });
  test('parses the release asset, ignores TEST builds and drafts', () => {
    expect(parseRelease(release)?.apkUrl).toBe('https://example/a.apk');
    expect(parseRelease({ ...release, assets: [{ name: 'x-TEST.apk', browser_download_url: 'u' }] })).toBeNull();
    expect(parseRelease({ ...release, draft: true })).toBeNull();
  });
  const fakeFetch = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  test('offers newer versions only', async () => {
    expect((await checkForUpdate('1.1.0', fakeFetch(200, release)))?.version).toBe('1.2.0');
    expect(await checkForUpdate('1.2.0', fakeFetch(200, release))).toBeNull();
    expect(await checkForUpdate('1.0.0', fakeFetch(404, {}))).toBeNull();
  });
});
