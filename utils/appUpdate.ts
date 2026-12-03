/**
 * Self-update against GitHub Releases.
 *
 * MU Weather is distributed as an APK from GitHub, not through Play, so there
 * is no platform update channel: the app has to ask the Releases API itself,
 * download the matching split, and hand it to the system installer.
 *
 * The parsing and comparison are pure and unit-tested; only `fetchLatestRelease`
 * touches the network, and it never throws. The check is unauthenticated: no
 * token is read, stored, logged or embedded in a request.
 */
import { MAX_RETRY_DELAY_MS, parseRetryAfter } from './requestCoordinator';

/**
 * GitHub rate-limit guidance: a numeric Retry-After is seconds; x-ratelimit-reset
 * is a Unix epoch in seconds. Both are capped at 30 s so a broken header cannot
 * freeze the update check.
 */
function rateLimitDelayMs(headers: Headers | null | undefined): number {
  const retryAfter = parseRetryAfter(headers?.get?.('Retry-After') ?? null);
  if (retryAfter !== null) return retryAfter;
  const reset = headers?.get?.('x-ratelimit-reset') ?? null;
  if (reset && /^\d+$/.test(reset.trim())) {
    return Math.min(MAX_RETRY_DELAY_MS, Math.max(0, Number(reset) * 1000 - Date.now()));
  }
  return 1000;
}

export const RELEASES_API =
  'https://api.github.com/repos/Avithegod2010/MU-Weather/releases/latest';
export const RELEASES_PAGE = 'https://github.com/Avithegod2010/MU-Weather/releases/latest';

/** Where the downloaded APK is kept between "download" and "install". */
export const UPDATE_FILE_NAME = 'mu-weather-update.apk';

export interface ReleaseAsset {
  name: string;
  url: string;
  size: number;
}

export interface UpdateInfo {
  version: string;
  tag: string;
  notes: string;
  pageUrl: string;
  asset: ReleaseAsset | null;
  publishedAt: string | null;
}

/** `v1.6.0` / `1.6.0-beta.1` → `[1, 6, 0]`. Anything unparsable yields null. */
export function parseVersion(tag: string | null | undefined): number[] | null {
  if (typeof tag !== 'string') return null;
  const match = /^v?(\d+)\.(\d+)\.(\d+)/i.exec(tag.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** True when `candidate` is strictly newer than `current`. */
export function isNewerVersion(
  candidate: string | null | undefined,
  current: string | null | undefined,
): boolean {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i += 1) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

/**
 * Picks the APK to install.
 *
 * arm64 first: every Android phone sold since roughly 2017 is arm64, and the
 * split is a third of the universal size. The universal asset is the fallback
 * so a 32-bit device still gets something that installs; if neither exists the
 * release page is the only honest answer.
 */
export function pickAsset(assets: readonly ReleaseAsset[]): ReleaseAsset | null {
  const byName = (needle: string) =>
    assets.find((asset) => asset.name.toLowerCase().includes(needle)) ?? null;
  return (
    byName('arm64-v8a') ??
    byName('universal') ??
    byName('.apk')
  );
}

/** Turns a Releases API payload into the shape the UI needs. Never throws. */
export function parseRelease(payload: unknown): UpdateInfo | null {
  if (!payload || typeof payload !== 'object') return null;
  const release = payload as Record<string, unknown>;
  const tag = typeof release.tag_name === 'string' ? release.tag_name : null;
  if (!tag || !parseVersion(tag)) return null;

  const rawAssets = Array.isArray(release.assets) ? release.assets : [];
  const assets: ReleaseAsset[] = [];
  for (const raw of rawAssets) {
    if (!raw || typeof raw !== 'object') continue;
    const asset = raw as Record<string, unknown>;
    if (typeof asset.name !== 'string' || typeof asset.browser_download_url !== 'string') continue;
    assets.push({
      name: asset.name,
      url: asset.browser_download_url,
      size: typeof asset.size === 'number' ? asset.size : 0,
    });
  }

  return {
    version: (parseVersion(tag) ?? [0, 0, 0]).join('.'),
    tag,
    notes: typeof release.body === 'string' ? release.body.slice(0, 4000) : '',
    pageUrl:
      typeof release.html_url === 'string' ? release.html_url : RELEASES_PAGE,
    asset: pickAsset(assets),
    publishedAt: typeof release.published_at === 'string' ? release.published_at : null,
  };
}

/**
 * Asks GitHub for the newest release. Returns null on any failure - a failed
 * update check must never look like "you are up to date".
 */
export async function fetchLatestRelease(
  timeoutMs = 12000,
): Promise<{ ok: true; info: UpdateInfo } | { ok: false; reason: 'offline' | 'http' | 'shape' }> {
  // At most ONE delayed retry, only for GitHub's rate-limit responses.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let response: Response;
    try {
      if (controller) timer = setTimeout(() => controller.abort(), timeoutMs);
      response = await fetch(RELEASES_API, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'MU-Weather',
        },
        signal: controller ? controller.signal : undefined,
      });
    } catch {
      return { ok: false, reason: 'offline' };
    } finally {
      if (timer) clearTimeout(timer);
    }

    if (!response.ok) {
      if ((response.status === 403 || response.status === 429) && attempt === 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, rateLimitDelayMs(response.headers)));
        continue;
      }
      return { ok: false, reason: 'http' };
    }
    try {
      const payload: unknown = await response.json();
      const info = parseRelease(payload);
      if (!info) return { ok: false, reason: 'shape' };
      return { ok: true, info };
    } catch {
      return { ok: false, reason: 'offline' };
    }
  }
  return { ok: false, reason: 'http' };
}
