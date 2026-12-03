import {
  isNewerVersion,
  parseRelease,
  parseVersion,
  pickAsset,
} from '../utils/appUpdate';

describe('parseVersion', () => {
  it('reads the numeric parts and tolerates a v prefix', () => {
    expect(parseVersion('v1.6.0')).toEqual([1, 6, 0]);
    expect(parseVersion('1.6.0')).toEqual([1, 6, 0]);
    expect(parseVersion('v2.10.3')).toEqual([2, 10, 3]);
    expect(parseVersion('1.6.0-beta.1')).toEqual([1, 6, 0]);
  });

  it('returns null for anything unparsable', () => {
    expect(parseVersion(null)).toBeNull();
    expect(parseVersion(undefined)).toBeNull();
    expect(parseVersion('')).toBeNull();
    expect(parseVersion('latest')).toBeNull();
    expect(parseVersion('v1.6')).toBeNull();
  });
});

describe('isNewerVersion', () => {
  it('compares numerically, not as strings', () => {
    expect(isNewerVersion('1.10.0', '1.9.0')).toBe(true);
    expect(isNewerVersion('1.9.0', '1.10.0')).toBe(false);
  });

  it('treats the same version as not newer', () => {
    expect(isNewerVersion('1.6.0', '1.6.0')).toBe(false);
    expect(isNewerVersion('v1.6.0', '1.6.0')).toBe(false);
  });

  it('is false when either side is unreadable, so a bad tag cannot prompt an install', () => {
    expect(isNewerVersion(null, '1.6.0')).toBe(false);
    expect(isNewerVersion('2.0.0', null)).toBe(false);
    expect(isNewerVersion('garbage', '1.6.0')).toBe(false);
  });

  it('compares every component', () => {
    expect(isNewerVersion('1.6.1', '1.6.0')).toBe(true);
    expect(isNewerVersion('1.7.0', '1.6.9')).toBe(true);
    expect(isNewerVersion('0.9.9', '1.0.0')).toBe(false);
  });
});

describe('pickAsset', () => {
  const asset = (name: string) => ({ name, url: `https://example.test/${name}`, size: 1 });

  it('prefers the arm64 split', () => {
    const picked = pickAsset([
      asset('app-x86_64-release.apk'),
      asset('app-arm64-v8a-release.apk'),
      asset('app-universal-release.apk'),
    ]);
    expect(picked?.name).toBe('app-arm64-v8a-release.apk');
  });

  it('falls back to the universal APK', () => {
    expect(pickAsset([asset('app-universal-release.apk')])?.name).toBe(
      'app-universal-release.apk',
    );
  });

  it('accepts any APK as a last resort', () => {
    expect(pickAsset([asset('mu-weather.apk')])?.name).toBe('mu-weather.apk');
  });

  it('returns null when the release ships no APK', () => {
    expect(pickAsset([asset('notes.txt')])).toBeNull();
    expect(pickAsset([])).toBeNull();
  });
});

describe('parseRelease', () => {
  const payload = {
    tag_name: 'v1.7.0',
    body: '## Changes\n- something',
    html_url: 'https://github.com/Avithegod2010/MU-Weather/releases/tag/v1.7.0',
    published_at: '2026-12-10T10:00:00Z',
    assets: [
      { name: 'app-arm64-v8a-release.apk', browser_download_url: 'https://example.test/a.apk', size: 10 },
    ],
  };

  it('maps a real payload', () => {
    const info = parseRelease(payload);
    expect(info?.version).toBe('1.7.0');
    expect(info?.tag).toBe('v1.7.0');
    expect(info?.asset?.name).toBe('app-arm64-v8a-release.apk');
    expect(info?.pageUrl).toContain('v1.7.0');
    expect(info?.notes).toContain('Changes');
  });

  it('returns null for junk instead of throwing', () => {
    expect(parseRelease(null)).toBeNull();
    expect(parseRelease('nope')).toBeNull();
    expect(parseRelease({})).toBeNull();
    expect(parseRelease({ tag_name: 'not-a-version' })).toBeNull();
  });

  it('survives a release with no assets or body', () => {
    const info = parseRelease({ tag_name: 'v1.7.0' });
    expect(info?.version).toBe('1.7.0');
    expect(info?.asset).toBeNull();
    expect(info?.notes).toBe('');
    expect(info?.pageUrl).toContain('releases');
  });

  it('ignores malformed asset entries', () => {
    const info = parseRelease({
      tag_name: 'v1.7.0',
      assets: [{ name: 'a.apk' }, null, 5, { browser_download_url: 'https://x' }],
    });
    expect(info?.asset).toBeNull();
  });
});
