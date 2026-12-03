import { File, Paths } from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import appJson from '../app.json';
import { loadComfortJournal } from './comfortJournal';
import { loadForecastLog } from './forecastLog';
import { loadModelLog, roundedCoord } from './modelAccuracyLog';
import { loadYearRows } from './yearLog';
import { loadWidgetCities } from './widgetCityConfig';
import { loadAlertHistory } from './alertHistory';
import { loadAlertSettings } from './fireAlertNotifications';
import { isAnyRuleEnabled, DEFAULT_ALERT_SETTINGS, type AlertSettings } from './alertRules';
import { loadLastWeather } from './storage';
import { getLanguage, LANGUAGES } from './i18n';
import { SETTINGS_KEY } from '../hooks/useDigest';
import * as Notifications from './notifications';

/**
 * A hand-written diagnostics report the user can attach to a bug report.
 *
 * No telemetry and no account: it is built on the device, written to the cache
 * directory and handed to the share sheet, so it only goes where the user sends
 * it.
 *
 * WHAT IS REDACTED, deliberately:
 * - by default the whole location is omitted (city, coordinates and widget
 *   city names); a caller may opt in with { includeLocation: true }, in which
 *   case coordinates are rounded to two decimals (~1 km, the app's own cache
 *   granularity) rather than stored at full precision;
 * - custom-alert notes and comfort-journal ratings are never included - that
 *   is free text and opinions the user wrote, not diagnostics;
 * - no identifiers and nothing from outside the device - the app has none.
 *
 * The provider section reads timestamps from this device's own caches only;
 * no request is made and no URL (which could carry coordinates) is recorded.
 *
 * Plain text, sections in a fixed order, so it is readable before sharing.
 */

function stamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

const WEATHER_STAMP_KEY = '@mu_weather/last_weather_v1';
const ENSEMBLE_STAMP_KEY = '@mu_weather/ensemble_v1';
const AQI_HISTORY_STAMP_KEY = '@mu_weather/aqi_history_v1';
const MARINE_STAMP_KEY = '@mu_weather/marine_v1';
const RADAR_STAMP_KEY = '@mu_weather/widget_radar_v1';
const UPDATE_CHECK_STAMP_KEY = '@mu_weather/update_check_v1';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Epoch-ms only; a string or a nonsense number is not a recorded success. */
function finiteStamp(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function newestStamp(values: unknown[]): number | null {
  let best: number | null = null;
  for (const value of values) {
    const stamp = finiteStamp(value);
    if (stamp !== null && (best === null || stamp > best)) best = stamp;
  }
  return best;
}

/** Read one persisted timestamp defensively. Corrupt JSON degrades to null. */
async function readStamp(key: string, pick: (parsed: unknown) => number | null): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    return pick(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

const pickFetchedAt = (parsed: unknown): number | null =>
  isObject(parsed) ? finiteStamp(parsed.fetchedAt) : null;
const pickAt = (parsed: unknown): number | null => (isObject(parsed) ? finiteStamp(parsed.at) : null);
/** Ensemble and marine caches are `{ version, rows: [{ fetchedAt }, ...] }`. */
const pickRowStamps = (parsed: unknown): number | null =>
  isObject(parsed) && Array.isArray(parsed.rows)
    ? newestStamp(parsed.rows.map((row) => (isObject(row) ? row.fetchedAt : null)))
    : null;
/** AQI history is a bare array of `{ fetchedAt }` entries. */
const pickArrayStamps = (parsed: unknown): number | null =>
  Array.isArray(parsed)
    ? newestStamp(parsed.map((row) => (isObject(row) ? row.fetchedAt : null)))
    : null;

/** Human-readable age, clamped so a clock skew cannot show a negative age. */
function relativeAge(at: number): string {
  const minutes = Math.max(0, Math.floor((Date.now() - at) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

/**
 * Last success for each credited provider, from persisted data only. Alert
 * feeds (NWS, ECCC, MeteoAlarm, SWPC) and the MET Norway cross-check keep their
 * state in memory, so no success time can be reported for them - leaving that
 * blank would be a lie, so they read "no recorded success".
 */
async function collectProviders(): Promise<string[]> {
  const [forecast, ensemble, aqiHistory, marine, radar, updateCheck] = await Promise.all([
    readStamp(WEATHER_STAMP_KEY, pickFetchedAt),
    readStamp(ENSEMBLE_STAMP_KEY, pickRowStamps),
    readStamp(AQI_HISTORY_STAMP_KEY, pickArrayStamps),
    readStamp(MARINE_STAMP_KEY, pickRowStamps),
    readStamp(RADAR_STAMP_KEY, pickFetchedAt),
    readStamp(UPDATE_CHECK_STAMP_KEY, pickAt),
  ]);
  const entries: Array<[string, number | null]> = [
    // Marine snapshots come from Open-Meteo too; both contribute to its line.
    ['Open-Meteo', newestStamp([forecast, marine])],
    // CAMS air-quality history plus the ensemble spread it is fetched with.
    ['CAMS ENSEMBLE', newestStamp([ensemble, aqiHistory])],
    ['MET Norway', null],
    ['RainViewer', radar],
    ['NWS', null],
    ['Environment Canada', null],
    ['MeteoAlarm', null],
    ['NOAA SWPC', null],
    ['GitHub Releases', updateCheck],
  ];
  return [
    'status from on-device timestamps only, relative to report generation',
    ...entries.map(([name, at]) =>
      at === null
        ? `${name}: no recorded success`
        : `${name}: last success ${relativeAge(at)}`,
    ),
  ];
}

/** Counts and health checks, one line each. Never throws. */
async function collectSections(includeLocation: boolean): Promise<string[]> {
  const lines: string[] = [];
  const add = (section: string, body: string[]) => {
    lines.push('', `[${section}]`, ...body);
  };

  // Settings, straight from the stored blob (key reused from useDigest).
  let settings: Record<string, unknown> = {};
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    settings = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    settings = {};
  }
  add('app', [
    `version: ${appJson.expo.version} (versionCode ${String(appJson.expo.android?.versionCode ?? 'remote')})`,
    `platform: ${Platform.OS} ${Platform.Version}`,
    `language: ${getLanguage()} of ${LANGUAGES.length}`,
    `settings keys present: ${Object.keys(settings).length}`,
    `units (temp/wind/precip): ${String(settings.tempUnit)} / ${String(settings.windUnit)} / ${String(settings.precipUnit)}`,
    `theme: ${String(settings.colorTheme)} (${String(settings.themeMode)}), density ${String(settings.layoutDensity)}`,
    `tiles hidden: ${Array.isArray(settings.hiddenTiles) ? settings.hiddenTiles.length : 0}`,
    `weather accent: ${settings.weatherAccentEnabled === true ? 'on' : 'off'}`,
    `sunrise alarm: ${settings.sunriseAlarmEnabled === true ? `on, ${String(settings.sunriseAlarmOffsetMin)} min before` : 'off'}`,
    `rain status notification: ${settings.rainOngoingEnabled === true ? 'on' : 'off'}`,
    `digest: ${settings.digestEnabled === true ? `on, hour ${String(settings.digestHour)}` : 'off'}`,
  ]);

  // Active location is read for cache counts; it is only printed on opt-in.
  let bundle = null;
  try {
    bundle = await loadLastWeather();
  } catch {
    bundle = null;
  }
  const location = bundle?.location;
  const locationLines: string[] = includeLocation
    ? [
        `city: ${location?.name ?? 'none stored'}`,
        location
          ? `coords: ${roundedCoord(location.latitude)}, ${roundedCoord(location.longitude)} (rounded to ~1 km on purpose)`
          : 'coords: none stored',
      ]
    : ['location: omitted (privacy)'];
  locationLines.push(
    bundle
      ? `cached bundle age: ${Math.max(0, Math.round((Date.now() - bundle.fetchedAt) / 60000))} min`
      : 'cached bundle: none',
  );
  add('location', locationLines);

  // Notifications and alert configuration.
  let permission = 'unavailable';
  try {
    permission = (await Notifications.getPermissionsAsync()).status;
  } catch {
    permission = 'unavailable';
  }
  let ruleSummary = 'unreadable';
  let quietSummary = 'unreadable';
  try {
    // loadAlertSettings returns a partial (corrupt or partial blob) - fill the
    // defaults so the rule scan and the quiet-hours line read the same shape the
    // app itself uses.
    const stored: AlertSettings = { ...DEFAULT_ALERT_SETTINGS, ...(await loadAlertSettings()) };
    ruleSummary = isAnyRuleEnabled(stored) ? 'at least one enabled' : 'none enabled';
    quietSummary =
      stored.quietHoursEnabled === true
        ? `${minutesToClock(stored.quietStartMinutes)}-${minutesToClock(stored.quietEndMinutes)}`
        : 'off';
  } catch {
    // Keep the "unreadable" defaults: a corrupt blob is itself worth reporting.
  }
  add('notifications', [
    `permission: ${permission}`,
    `alert rules: ${ruleSummary}`,
    `quiet hours: ${quietSummary}`,
  ]);

  // On-device stores, for "why is my history empty" questions.
  const counts: string[] = [];
  const count = async (label: string, loader: () => Promise<unknown[]>) => {
    try {
      counts.push(`${label}: ${(await loader()).length}`);
    } catch {
      counts.push(`${label}: unreadable`);
    }
  };
  await count('comfort journal rows', () => loadComfortJournal());
  await count('forecast log rows', () => loadForecastLog());
  await count('model log rows', () => loadModelLog());
  await count('alert history rows', () => loadAlertHistory());
  await count('year review rows', () =>
    location ? loadYearRows(location.latitude, location.longitude) : Promise.resolve([]),
  );
  add('stored data', counts);

  // Widgets configured on this device: names only in location-inclusive mode.
  try {
    const cities = await loadWidgetCities();
    add('widgets', [
      `multi-city widgets configured: ${cities.length}`,
      includeLocation
        ? `cities: ${cities.map((entry) => entry.city.name).join(', ') || 'none'}`
        : `widget cities: ${cities.length} configured`,
    ]);
  } catch {
    add('widgets', ['widget city list unreadable']);
  }

  add('providers', await collectProviders());

  return lines;
}

/** Minutes-since-midnight as HH:MM for the quiet-hours line. */
function minutesToClock(minutes: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const total = ((minutes % 1440) + 1440) % 1440;
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** The full report as plain text. Never throws; unreadable stores degrade to a note. */
export async function buildDiagnosticsReport(options?: {
  includeLocation?: boolean;
}): Promise<string> {
  const includeLocation = options?.includeLocation === true;
  const header = [
    'MU Weather diagnostics report',
    `generated: ${new Date().toISOString()}`,
    'no telemetry, no identifiers, no user-written text',
    includeLocation
      ? 'location: included (city and coordinates rounded to about 1 km)'
      : 'location: omitted (privacy) - no city, coordinates or widget city names',
  ];
  try {
    return [...header, ...(await collectSections(includeLocation))].join('\n');
  } catch {
    return [...header, '', '[diagnostics]', 'the report could not be collected on this device'].join('\n');
  }
}

/**
 * Writes the report to a dated file in the cache dir and returns its uri, or
 * null when the write failed (never throws). The privacy option is forwarded
 * unchanged; the file name and location are unaffected by it.
 */
export async function writeDiagnosticsReport(options?: {
  includeLocation?: boolean;
}): Promise<string | null> {
  try {
    const file = new File(Paths.cache, `mu-weather-diagnostics-${stamp()}.txt`);
    file.write(await buildDiagnosticsReport(options));
    return file.uri;
  } catch {
    return null;
  }
}