import { Directory, File, Paths } from 'expo-file-system';
import { NativeModules } from 'react-native';

/**
 * Cache contract shared with plugins/withQuickSettingsTile.js. The generated
 * TileService reads <filesDir>/mu-weather/qs-tile.json; Expo's document
 * directory on Android IS the app files directory, so both paths agree.
 */
export type QuickSettingsTileState = 'active' | 'inactive' | 'unavailable';

export interface QuickSettingsPayload {
  /** <= 18 characters; Android truncates longer tile labels. */
  label: string;
  /** Short, English, widget-style chrome. */
  subtitle: string;
  state: QuickSettingsTileState;
  /** Epoch milliseconds of the observation the payload was built from. */
  epochMs: number;
}

/** Narrow structural input: any WeatherBundle-like snapshot will do. */
export interface QuickSettingsWeather {
  fetchedAt: number;
  location: { name?: string | null };
  current: {
    temperature: number;
    weatherCode: number;
    precipitation?: number | null;
  };
}

export interface QuickSettingsTileOptions {
  unit?: 'celsius' | 'fahrenheit';
}

/** Stale data must never be shown as current weather on a system surface. */
export const QUICK_SETTINGS_TILE_TTL_MS = 3 * 60 * 60 * 1000;

const MAX_LABEL_LENGTH = 18;
const MAX_SUBTITLE_LENGTH = 40;
/** Small tolerance for devices whose clock is a few minutes behind the API. */
const MAX_FUTURE_MS = 5 * 60 * 1000;
const CACHE_DIR = 'mu-weather';
const CACHE_FILE = 'qs-tile.json';
const TEMP_FILE = 'qs-tile.json.tmp';
/**
 * Optional JS->native hook. No ReactPackage exists today, so this lookup
 * normally finds nothing; refreshQuickSettingsTile() still writes the cache,
 * and Android reloads it on the next QS listening window.
 */
const NATIVE_BRIDGE_NAME = 'MUQuickSettingsTile';

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clip(value: string, max: number): string {
  const trimmed = value.trim();
  const chars = Array.from(trimmed);
  return chars.length <= max ? trimmed : chars.slice(0, max).join('');
}

/** Short English condition words, hardcoded like all widget/tile chrome. */
export function conditionLabel(code: number): string {
  if (!Number.isFinite(code)) return 'Weather';
  if (code === 0) return 'Clear';
  if (code === 1 || code === 2) return 'Partly cloudy';
  if (code === 3) return 'Cloudy';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Showers';
  if (code === 85 || code === 86) return 'Snow showers';
  if (code >= 95) return 'Storms';
  return 'Weather';
}

/**
 * Active = weather worth glancing at, inactive = benign, unavailable = stale
 * or malformed. Age is the single freshness gate (3 h TTL).
 */
export function tileStateFor(input: {
  temperature: number;
  weatherCode: number;
  precipitation?: number | null;
  ageMs: number;
}): QuickSettingsTileState {
  const ageMs = finite(input.ageMs, Number.NaN);
  if (!Number.isFinite(ageMs) || ageMs < -MAX_FUTURE_MS || ageMs > QUICK_SETTINGS_TILE_TTL_MS) {
    return 'unavailable';
  }
  const temperature = finite(input.temperature, Number.NaN);
  if (!Number.isFinite(temperature)) return 'unavailable';
  const code = finite(input.weatherCode, 0);
  const precipitation = finite(input.precipitation ?? 0, 0);
  if (precipitation > 0 || (code >= 95 && code <= 99) || temperature <= 0 || temperature >= 30) {
    return 'active';
  }
  return 'inactive';
}

export function formatTileTemperature(celsius: number, unit: 'celsius' | 'fahrenheit'): string {
  const raw = unit === 'fahrenheit' ? celsius * 9 / 5 + 32 : celsius;
  return `${Math.round(finite(raw, 0))}°`;
}

/** Pure payload builder; never throws, even for a partially populated bundle. */
export function buildQuickSettingsPayload(
  weather: QuickSettingsWeather,
  now: number = Date.now(),
  options: QuickSettingsTileOptions = {},
): QuickSettingsPayload {
  const fetchedAt = finite(weather?.fetchedAt, Number.NaN);
  const ageMs = Number.isFinite(fetchedAt) ? finite(now, Date.now()) - fetchedAt : Number.NaN;
  const temperature = finite(weather?.current?.temperature, Number.NaN);
  const code = finite(weather?.current?.weatherCode, Number.NaN);
  const weatherCode = Number.isFinite(code) ? code : 0;
  const precip = finite(weather?.current?.precipitation ?? 0, 0);
  const state = tileStateFor({ temperature, weatherCode, precipitation: precip, ageMs });
  const city = typeof weather?.location?.name === 'string' ? weather.location.name : '';
  const label = clip(city || 'MU Weather', MAX_LABEL_LENGTH);
  const subtitle = !Number.isFinite(temperature)
    ? clip(conditionLabel(code), MAX_SUBTITLE_LENGTH)
    : clip(
      `${formatTileTemperature(temperature, options.unit ?? 'celsius')} · ${conditionLabel(code)}`,
      MAX_SUBTITLE_LENGTH,
    );
  return {
    label,
    subtitle,
    state,
    epochMs: Number.isFinite(fetchedAt) ? fetchedAt : 0,
  };
}

/**
 * Atomic: write a sibling temp file first, then rename over the target on the
 * same filesystem. Never throws; false means "cache was not updated".
 */
export async function writeQuickSettingsPayload(payload: QuickSettingsPayload): Promise<boolean> {
  try {
    const dir = new Directory(Paths.document, CACHE_DIR);
    dir.create({ intermediates: true, idempotent: true });
    const target = new File(dir, CACHE_FILE);
    const temp = new File(dir, TEMP_FILE);
    temp.write(JSON.stringify(payload));
    temp.moveSync(target, { overwrite: true });
    return true;
  } catch {
    return false;
  }
}

/** Convenience: build from a bundle-like snapshot and atomically cache it. */
export async function writeQuickSettingsTile(
  weather: QuickSettingsWeather,
  options: QuickSettingsTileOptions = {},
): Promise<boolean> {
  return writeQuickSettingsPayload(buildQuickSettingsPayload(weather, Date.now(), options));
}

/**
 * Refreshes the tile cache. Guarded native bridge lookup first (a future
 * ReactPackage could ask TileService.requestListeningState()); no bridge is
 * shipped, so this is a no-op and the file write is what actually updates the
 * tile on its next listening window. Never throws.
 */
export async function refreshQuickSettingsTile(
  weather: QuickSettingsWeather,
  options: QuickSettingsTileOptions = {},
): Promise<boolean> {
  try {
    const modules = NativeModules as unknown as Record<string, unknown>;
    const bridge = modules[NATIVE_BRIDGE_NAME];
    if (bridge && typeof bridge === 'object') {
      const request = (bridge as Record<string, unknown>).requestListeningState;
      if (typeof request === 'function') {
        await (request as () => unknown).call(bridge);
      }
    }
  } catch {
    // No native bridge is available in this build - the cache write still works.
  }
  return writeQuickSettingsTile(weather, options);
}
