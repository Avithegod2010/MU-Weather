/**
 * RainViewer weather-radar frames (keyless public API, verified live 2026-09-24).
 *
 * `weather-maps.json` returns `{ version, generated, host, radar: { past, nowcast } }`
 * where each frame is `{ time (unix seconds, UTC), path }`. The tile URL is built
 * as `{host}{path}/{size}/{z}/{x}/{y}/{color}/{options}.png` - RainViewer serves
 * radar tiles up to zoom 7 only, so the radar layer is clamped to RADAR_MAX_ZOOM
 * (higher zooms get an empty layer rather than an error).
 *
 * The base is a locally drawn dark grid: CARTO's basemap terms (updated
 * 2026-09-29) require an owner-issued key on every tile request, so keyless
 * third-party tiles are no longer requested. Both layers are drawn by the app's
 * own slippy-map renderer (components/RadarTileMap) from Web-Mercator math - no
 * native map SDK, no Google Maps API key, and no billing account anywhere in
 * the radar stack.
 */
import { fetchWithPolicy } from './requestCoordinator';

export interface RadarFrame {
  /** Frame time, unix SECONDS (UTC) as served by the API. */
  time: number;
  /** Tile path prefix, e.g. `/v2/radar/1790198400`. */
  path: string;
  /** true for nowcast frames (short-range prediction past the newest observation). */
  predicted: boolean;
}

export interface RadarFrameSet {
  /** Tile host from the API response (`https://tilecache.rainviewer.com`). */
  host: string;
  /** Past frames (oldest first) followed by any nowcast frames. */
  frames: RadarFrame[];
  /** Index of the newest observed frame - what "Now" means in the timeline. */
  nowIndex: number;
}

const RADAR_API_URL = 'https://api.rainviewer.com/public/weather-maps.json';
/** RainViewer radar tiles are only served up to this zoom level. */
export const RADAR_MAX_ZOOM = 7;
export const RADAR_TILE_SIZE = 256;
/** RainViewer colour scheme 2 = "Universal Blue" - readable over a dark base map. */
export const RADAR_COLOR_SCHEME = 2;
/** `{smooth}_{snow}`: smoothed tiles with snow drawn in its own colours. */
export const RADAR_TILE_OPTIONS = '1_1';
/**
 * OPTIONAL licensed basemap template with `{z}/{x}/{y}` placeholders.
 *
 * Null by default: no third-party basemap tiles are requested and the radar
 * draws its own dark grid. CARTO (and similar providers) require an
 * owner-issued API key on every tile request; a keyless URL is NOT compliant.
 * To re-enable a basemap, set this to a complete keyed template supplied by a
 * provider whose terms you own — never commit a real key to this repository.
 */
export const BASE_TILE_URL_TEMPLATE: string | null = null;

/**
 * Back-compat string view of the template for the widget geometry module, which
 * only fills a URL string and never renders base tiles. Empty = no basemap.
 */
export const BASE_TILE_URL = BASE_TILE_URL_TEMPLATE ?? '';

/** Attribution for the tiles actually shown (RainViewer only, no CARTO tiles). */
export const RADAR_ATTRIBUTION = 'RainViewer';

/** Tile template for one radar frame (consumed by components/RadarTileMap). */
export function radarTileUrl(host: string, frame: RadarFrame): string {
  return `${host}${frame.path}/${RADAR_TILE_SIZE}/{z}/{x}/{y}/${RADAR_COLOR_SCHEME}/${RADAR_TILE_OPTIONS}.png`;
}

interface RawFrame {
  time?: unknown;
  path?: unknown;
}

interface RawRadarFile {
  host?: unknown;
  radar?: {
    past?: unknown;
    nowcast?: unknown;
  };
}

function parseFrames(value: unknown, predicted: boolean): RadarFrame[] {
  if (!Array.isArray(value)) return [];
  const frames: RadarFrame[] = [];
  for (const raw of value as RawFrame[]) {
    if (!raw || typeof raw !== 'object') continue;
    const { time, path } = raw;
    if (typeof time !== 'number' || typeof path !== 'string' || path.length === 0) continue;
    frames.push({ time, path, predicted });
  }
  return frames;
}

/**
 * Fetch the current frame list (2 hours of observations at 10-minute steps plus
 * the short nowcast tail when RainViewer publishes one). Returns null on any
 * failure - the screen shows its retry state instead of a broken map.
 */
export async function fetchRadarFrameSet(): Promise<RadarFrameSet | null> {
  try {
    const json = await fetchWithPolicy<RawRadarFile>(RADAR_API_URL, {
      key: RADAR_API_URL,
      timeoutMs: 12000,
      traceName: 'radar.frame-set',
    });
    const host = typeof json?.host === 'string' ? json.host : null;
    if (!host) return null;

    const past = parseFrames(json?.radar?.past, false);
    if (past.length === 0) return null;
    const nowcast = parseFrames(json?.radar?.nowcast, true);

    return {
      host,
      frames: [...past, ...nowcast],
      nowIndex: past.length - 1,
    };
  } catch {
    return null;
  }
}
