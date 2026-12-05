import type React from 'react';
import {
  registerWidgetTaskHandler,
  requestWidgetUpdate,
  requestWidgetUpdateById,
  type WidgetRepresentation,
} from 'react-native-android-widget';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as IntentLauncher from 'expo-intent-launcher';
import { WeatherWidget, renderWeatherWidgetFromBundle } from '../components/WeatherWidget';
import { WeatherWidgetLarge, renderWeatherWidgetLargeFromBundle } from '../components/WeatherWidgetLarge';
import { WeatherWidgetSun, renderWeatherWidgetSunFromBundle } from '../components/WeatherWidgetSun';
import {
  WeatherWidgetDashboard,
  renderWeatherWidgetDashboardFromBundle,
} from '../components/WeatherWidgetDashboard';
import {
  renderCityWidgetFromSnapshot,
  renderCityWidgetNoData,
  renderCityWidgetUnconfigured,
} from '../components/WeatherWidgetCity';
import {
  renderRadarWidgetFromBundle,
  renderRadarWidgetUnavailable,
} from '../components/WeatherWidgetRadar';
import { getWidgetRadarFrameSet } from '../utils/radarWidget';
import { loadCitySnapshot } from '../utils/citySnapshots';
import { stampWidgetRendered } from '../utils/widgetPresence';
import { loadWidgetCity, loadWidgetCities } from '../utils/widgetCityConfig';
import {
  LANGUAGES,
  resolveSystemLanguage,
  setLanguage,
  type LanguageKey,
} from '../utils/i18n';
import { setUnits } from '../utils/format';
import { setAqiScale } from '../utils/aqi';
import type { AqiScale } from '../utils/aqi';
import {
  WIDGET_WALLPALETTE_KEY,
  loadWidgetPreferences,
  type WidgetName,
  type WidgetPreferences,
} from '../utils/widgetPreferences';
import {
  parseWallpaperStops,
  resolveWidgetPalette,
  widgetPaletteForStops,
  widgetSky,
  type WidgetPalette,
  type WidgetSky,
  type WidgetStops,
} from '../utils/widgetPalette';
import { TOPIC_KEYS } from '../config/tiles';
import type { WeatherBundle } from '../api/types';

export const WEATHER_WIDGET_NAME = 'MUWeatherWidget';

export const WEATHER_WIDGET_NAME_LARGE = 'MUWeatherWidgetLarge';

export const WEATHER_WIDGET_NAME_DASHBOARD = 'MUWeatherWidgetDashboard';

export const WEATHER_WIDGET_NAME_CITY = 'MUWeatherWidgetCity';

export const WEATHER_WIDGET_NAME_SUN = 'MUWeatherWidgetSun';

export const WEATHER_WIDGET_NAME_RADAR = 'MUWeatherWidgetRadar';

const WEATHER_CACHE_KEY = '@mu_weather/last_weather_v1';
const SETTINGS_CACHE_KEY = '@mu_weather/settings_v1';

const APP_PACKAGE = 'com.avithegod.muweather';

/**
 * Android's FLAG_ACTIVITY_NEW_TASK (0x10000000) - startActivityAsync runs
 * outside any activity context, so the flag is mandatory or Android throws.
 * The library exports no constant for it, hence the literal.
 */
const FLAG_ACTIVITY_NEW_TASK = 0x10000000;

/**
 * Widget taps arrive as a `WIDGET_CLICK` with a clickAction. We launch
 * MainActivity explicitly (same pattern as the static app shortcuts - no
 * intent-filter needed in the manifest) with a muweather:// data URI that
 * HomeScreen parses:
 *   - `openHour` -> muweather://hour/<ISO>  focuses that hour
 *   - `openTile` -> muweather://tile/<key>  opens that tile's deep-dive
 * Every path is validated here before it reaches the intent.
 */

/** Deep-dive keys the app can open; single source: config/tiles.ts. */
const TILE_DEEP_LINK_KEYS: readonly string[] = TOPIC_KEYS;

async function launchDeepLink(uri: string): Promise<void> {
  try {
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: uri,
      packageName: APP_PACKAGE,
      className: `${APP_PACKAGE}.MainActivity`,
      flags: FLAG_ACTIVITY_NEW_TASK,
    });
  } catch {
    // App launch failure is non-critical - the widget stays usable.
  }
}

async function openHourDeepLink(time: unknown): Promise<void> {
  if (typeof time !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(time)) return;
  await launchDeepLink(`muweather://hour/${time}`);
}

async function openTileDeepLink(tile: unknown): Promise<void> {
  if (typeof tile !== 'string') return;
  if (!TILE_DEEP_LINK_KEYS.includes(tile)) return;
  await launchDeepLink(`muweather://tile/${tile}`);
}

/** Open the system clock app; fall back to MU Weather on devices without one. */
async function openSystemClock(): Promise<void> {
  try {
    await IntentLauncher.startActivityAsync('android.intent.action.SHOW_ALARMS', {
      flags: FLAG_ACTIVITY_NEW_TASK,
    });
  } catch {
    await launchDeepLink('muweather://');
  }
}

/** Open the system calendar at today; fall back to MU Weather if none handles it. */
async function openSystemCalendar(): Promise<void> {
  try {
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      // The AOSP/Google Calendar "time" URI. A device with no calendar app
      // simply throws and we fall back to the app.
      data: `content://com.android.calendar/time/${Date.now()}`,
      flags: FLAG_ACTIVITY_NEW_TASK,
    });
  } catch {
    await launchDeepLink('muweather://');
  }
}

// Guard against duplicate registration during Fast Refresh.
const globalScope = globalThis as typeof globalThis & { __muWidgetTaskDefined?: boolean };

type BundleState = { bundle: WeatherBundle | null; reason: 'ok' | 'empty' | 'offline' };

async function loadBundleState(): Promise<BundleState> {
  try {
    const raw = await AsyncStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return { bundle: null, reason: 'empty' };
    const parsed = JSON.parse(raw) as WeatherBundle;
    // Refuse caches older than 12 h - better an honest "Offline" than stale weather.
    if (!parsed || typeof parsed.fetchedAt !== 'number') return { bundle: null, reason: 'empty' };
    if (Date.now() - parsed.fetchedAt > 12 * 60 * 60 * 1000) return { bundle: null, reason: 'offline' };
    return { bundle: parsed, reason: 'ok' };
  } catch {
    return { bundle: null, reason: 'empty' };
  }
}

async function loadCachedBundle(): Promise<WeatherBundle | null> {
  return (await loadBundleState()).bundle;
}

const NO_DATA_PROPS = {
  hasData: false,
  temperature: '',
  conditionLabel: '',
  maxTemp: '',
  minTemp: '',
  rainChance: '',
  precipitation: '',
  updatedLabel: '',
  stale: false,
};

const DASHBOARD_NO_DATA_PROPS = {
  hasData: false,
  cityName: '',
  temperature: '',
  conditionLabel: '',
  maxTemp: '',
  minTemp: '',
  rainChance: '',
  precipitation: '',
  updatedLabel: '',
  clockLabel: '',
  aqiLabel: '',
  aqiColor: null,
  stale: false,
};

interface WidgetSettings {
  themeKey?: string;
  themeMode: 'system' | 'light' | 'dark';
}

async function loadWidgetSettings(): Promise<WidgetSettings> {
  const fallback: WidgetSettings = { themeMode: 'system' };
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_CACHE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as {
      colorTheme?: string;
      themeMode?: string;
      language?: string;
      languageFollowsSystem?: boolean;
      tempUnit?: 'celsius' | 'fahrenheit';
      windUnit?: 'kmh' | 'mph';
      precipUnit?: 'mm' | 'inches';
      pressureUnit?: 'hPa' | 'mmHg' | 'inHg';
      timeFormat?: '12h' | '24h';
      windBeaufort?: boolean;
      aqiScale?: 'us' | 'european';
    };
    // Widgets draw in the app's language. This task runs in its own JS context,
    // so the language has to be restored from storage before anything renders.
    const followed = parsed.languageFollowsSystem ? resolveSystemLanguage() : null;
    const candidate = followed ?? parsed.language;
    if (candidate && LANGUAGES.some((option) => option.key === candidate)) {
      setLanguage(candidate as LanguageKey);
    }
    // Units and clock format live in the same settings blob. Restore them too:
    // the widget builders now use formatTemp/formatPrecip/formatClockParts, and
    // without this a Fahrenheit or 24-hour user would see metric 12-hour text.
    setUnits({
      ...(parsed.tempUnit ? { temp: parsed.tempUnit } : {}),
      ...(parsed.windUnit ? { wind: parsed.windUnit } : {}),
      ...(parsed.precipUnit ? { precip: parsed.precipUnit } : {}),
      ...(parsed.pressureUnit ? { pressure: parsed.pressureUnit } : {}),
      ...(parsed.timeFormat ? { time: parsed.timeFormat } : {}),
      ...(typeof parsed.windBeaufort === 'boolean' ? { beaufort: parsed.windBeaufort } : {}),
    });
    if (parsed.aqiScale === 'us' || parsed.aqiScale === 'european') {
      setAqiScale(parsed.aqiScale as AqiScale);
    }
    const themeMode =
      parsed.themeMode === 'light' || parsed.themeMode === 'dark' ? parsed.themeMode : 'system';
    return { themeKey: parsed.colorTheme, themeMode };
  } catch {
    return fallback;
  }
}

interface WidgetAppearance {
  prefs: WidgetPreferences;
  settings: WidgetSettings;
  wallpaper: WidgetStops | null;
}

/**
 * Everything a widget needs to resolve concrete colours. The task cannot call
 * the native Material You module, so the app writes the two wallpaper tones to
 * AsyncStorage; both trees are derived from the same tones with WCAG-aware
 * contrast (utils/widgetPalette.ts).
 */
async function loadAppearance(name: WidgetName): Promise<WidgetAppearance> {
  const [prefs, settings, rawWallpaper] = await Promise.all([
    loadWidgetPreferences(name),
    loadWidgetSettings(),
    AsyncStorage.getItem(WIDGET_WALLPALETTE_KEY).catch(() => null),
  ]);
  return { prefs, settings, wallpaper: parseWallpaperStops(rawWallpaper) };
}

function resolvePalettes(appearance: WidgetAppearance, sky?: WidgetSky) {
  const palette = (isLight: boolean): WidgetPalette =>
    resolveWidgetPalette({
      themeKey: appearance.settings.themeKey,
      isLight,
      accent: appearance.prefs.accent,
      sky,
      wallpaper: appearance.wallpaper
        ? widgetPaletteForStops(appearance.wallpaper, isLight)
        : null,
    });
  return { light: palette(true), dark: palette(false) };
}

/**
 * The library supports light/dark render trees. A fixed app theme maps both
 * slots to that theme's palette; only 'system' lets Android choose.
 */
function representation(
  light: React.JSX.Element,
  dark: React.JSX.Element,
  themeMode: WidgetSettings['themeMode'],
): WidgetRepresentation {
  if (themeMode === 'light') return { light, dark: null };
  if (themeMode === 'dark') return { light: dark, dark };
  return { light, dark };
}

function emptyReasonFor(state: BundleState): 'no_data' | 'offline' | 'loading' {
  if (state.reason === 'offline') return 'offline';
  return state.reason === 'empty' ? 'loading' : 'no_data';
}

async function renderFromCache(): Promise<WidgetRepresentation> {
  const state = await loadBundleState();
  const appearance = await loadAppearance(WEATHER_WIDGET_NAME);
  const { bundle } = state;
  const palettes = resolvePalettes(
    appearance,
    bundle ? widgetSky(bundle.current.weatherCode, bundle.current.isDay) : undefined,
  );
  const make = (isLight: boolean): React.JSX.Element =>
    bundle
      ? renderWeatherWidgetFromBundle(
          bundle,
          appearance.settings.themeKey,
          isLight,
          appearance.prefs,
          isLight ? palettes.light : palettes.dark,
        )
      : (
        <WeatherWidget
          {...NO_DATA_PROPS}
          emptyReason={emptyReasonFor(state)}
          themeKey={appearance.settings.themeKey}
          isLight={isLight}
          prefs={appearance.prefs}
          palette={isLight ? palettes.light : palettes.dark}
        />
      );
  return representation(make(true), make(false), appearance.settings.themeMode);
}

const SUN_NO_DATA_PROPS = {
  hasData: false,
  cityName: '',
  eventLabel: '',
  eventTime: '',
  countdown: '',
  otherLine: '',
  polarNote: '',
  updatedLabel: '',
  stale: false,
};

async function renderFromCacheSun(): Promise<WidgetRepresentation> {
  const state = await loadBundleState();
  const appearance = await loadAppearance(WEATHER_WIDGET_NAME_SUN);
  const { bundle } = state;
  const palettes = resolvePalettes(
    appearance,
    bundle ? widgetSky(bundle.current.weatherCode, bundle.current.isDay) : undefined,
  );
  const make = (isLight: boolean): React.JSX.Element =>
    bundle
      ? renderWeatherWidgetSunFromBundle(
          bundle,
          appearance.settings.themeKey,
          isLight,
          appearance.prefs,
          isLight ? palettes.light : palettes.dark,
        )
      : (
        <WeatherWidgetSun
          {...SUN_NO_DATA_PROPS}
          emptyReason={emptyReasonFor(state)}
          themeKey={appearance.settings.themeKey}
          isLight={isLight}
          prefs={appearance.prefs}
          palette={isLight ? palettes.light : palettes.dark}
        />
      );
  return representation(make(true), make(false), appearance.settings.themeMode);
}

async function renderFromCacheLarge(): Promise<WidgetRepresentation> {
  const state = await loadBundleState();
  const appearance = await loadAppearance(WEATHER_WIDGET_NAME_LARGE);
  const { bundle } = state;
  const palettes = resolvePalettes(
    appearance,
    bundle ? widgetSky(bundle.current.weatherCode, bundle.current.isDay) : undefined,
  );
  const make = (isLight: boolean): React.JSX.Element =>
    bundle
      ? renderWeatherWidgetLargeFromBundle(
          bundle,
          appearance.settings.themeKey,
          isLight,
          appearance.prefs,
          isLight ? palettes.light : palettes.dark,
        )
      : (
        <WeatherWidgetLarge
          {...NO_DATA_PROPS}
          hours={[]}
          emptyReason={emptyReasonFor(state)}
          themeKey={appearance.settings.themeKey}
          isLight={isLight}
          prefs={appearance.prefs}
          palette={isLight ? palettes.light : palettes.dark}
        />
      );
  return representation(make(true), make(false), appearance.settings.themeMode);
}

async function renderFromCacheDashboard(): Promise<WidgetRepresentation> {
  const state = await loadBundleState();
  const appearance = await loadAppearance(WEATHER_WIDGET_NAME_DASHBOARD);
  const { bundle } = state;
  const palettes = resolvePalettes(
    appearance,
    bundle ? widgetSky(bundle.current.weatherCode, bundle.current.isDay) : undefined,
  );
  const make = (isLight: boolean): React.JSX.Element =>
    bundle
      ? renderWeatherWidgetDashboardFromBundle(
          bundle,
          appearance.settings.themeKey,
          isLight,
          appearance.prefs,
          isLight ? palettes.light : palettes.dark,
        )
      : (
        <WeatherWidgetDashboard
          {...DASHBOARD_NO_DATA_PROPS}
          hours={[]}
          days={[]}
          emptyReason={emptyReasonFor(state)}
          themeKey={appearance.settings.themeKey}
          isLight={isLight}
          prefs={appearance.prefs}
          palette={isLight ? palettes.light : palettes.dark}
        />
      );
  return representation(make(true), make(false), appearance.settings.themeMode);
}

/**
 * Radar-snapshot widget: fetches the RainViewer frame set (5-min TTL cache,
 * stale kept) and renders the newest OBSERVED frame's tiles centred on the
 * cached bundle's location. No bundle = nothing to centre on -> placeholder.
 */
async function renderFromCacheRadar(): Promise<WidgetRepresentation> {
  const state = await loadBundleState();
  const frame = await getWidgetRadarFrameSet();
  const appearance = await loadAppearance(WEATHER_WIDGET_NAME_RADAR);
  const { bundle } = state;
  const palettes = resolvePalettes(
    appearance,
    bundle ? widgetSky(bundle.current.weatherCode, bundle.current.isDay) : undefined,
  );
  const make = (isLight: boolean): React.JSX.Element => {
    const palette = isLight ? palettes.light : palettes.dark;
    if (!frame) {
      return renderRadarWidgetUnavailable(false, appearance.prefs, palette, 'loading');
    }
    return renderRadarWidgetFromBundle(
      bundle,
      frame.frameSet,
      frame.stale,
      frame.frameSet ? Date.now() : null,
      appearance.prefs,
      palette,
    );
  };
  return representation(make(true), make(false), appearance.settings.themeMode);
}

/**
 * Redraw ONE multi-city widget instance. Each placed widget shows a different
 * city, so a name-only `requestWidgetUpdate` cannot be used here. The city
 * assignment stays in @mu_weather/widget_cities_v1; preferences only change
 * how that data is drawn.
 */
export async function renderCityWidgetInstance(widgetId: number): Promise<WidgetRepresentation> {
  const appearance = await loadAppearance(WEATHER_WIDGET_NAME_CITY);
  const city = await loadWidgetCity(widgetId);
  const snapshot = city ? await loadCitySnapshot(city.id) : null;
  const palettes = resolvePalettes(
    appearance,
    snapshot ? widgetSky(snapshot.weatherCode, true) : undefined,
  );
  const make = (isLight: boolean): React.JSX.Element => {
    const palette = isLight ? palettes.light : palettes.dark;
    if (!city) {
      return renderCityWidgetUnconfigured(
        appearance.settings.themeKey,
        isLight,
        appearance.prefs,
        palette,
      );
    }
    return snapshot
      ? renderCityWidgetFromSnapshot(
          snapshot,
          appearance.settings.themeKey,
          isLight,
          appearance.prefs,
          palette,
        )
      : renderCityWidgetNoData(
          appearance.settings.themeKey,
          isLight,
          appearance.prefs,
          palette,
          'loading',
        );
  };
  return representation(make(true), make(false), appearance.settings.themeMode);
}

if (!globalScope.__muWidgetTaskDefined) {
  globalScope.__muWidgetTaskDefined = true;

  registerWidgetTaskHandler(async ({ widgetAction, renderWidget, widgetInfo, clickAction, clickActionData }) => {
    if (widgetAction === 'WIDGET_DELETED') return;
    // Hour-cell taps: launch the app focused on the tapped hour (see
    // openHourDeepLink). Other click actions fall through unused for now.
    if (widgetAction === 'WIDGET_CLICK') {
      if (clickAction === 'openRadar') {
        void launchDeepLink('muweather://radar');
        return;
      }
      if (clickAction === 'openHour') {
        void openHourDeepLink(clickActionData?.time);
        return;
      }
      if (clickAction === 'openClock') {
        void openSystemClock();
        return;
      }
      if (clickAction === 'openCalendar') {
        void openSystemCalendar();
        return;
      }
      // Tappable rows (the rain chip, the AQI chip) open their deep-dive.
      if (clickAction === 'openTile') {
        void openTileDeepLink(clickActionData?.tile);
      }
      return;
    }
    // WIDGET_ADDED / WIDGET_UPDATE / WIDGET_RESIZED all redraw from cache.
    // Stamp "a widget rendered" first: the SYSTEM only invokes this handler
    // while a widget is placed, so a recent stamp is the app's only signal
    // that widgets are in use and the background task should keep data fresh.
    void stampWidgetRendered(widgetInfo.widgetName);
    if (widgetInfo.widgetName === WEATHER_WIDGET_NAME_LARGE) {
      renderWidget(await renderFromCacheLarge());
      return;
    }
    if (widgetInfo.widgetName === WEATHER_WIDGET_NAME_SUN) {
      renderWidget(await renderFromCacheSun());
      return;
    }
    if (widgetInfo.widgetName === WEATHER_WIDGET_NAME_DASHBOARD) {
      renderWidget(await renderFromCacheDashboard());
      return;
    }
    if (widgetInfo.widgetName === WEATHER_WIDGET_NAME_CITY) {
      renderWidget(await renderCityWidgetInstance(widgetInfo.widgetId));
      return;
    }
    if (widgetInfo.widgetName === WEATHER_WIDGET_NAME_RADAR) {
      renderWidget(await renderFromCacheRadar());
      return;
    }
    renderWidget(await renderFromCache());
  });
}

/**
 * Redraw every placed widget from the cached bundle. Called whenever the app
 * writes a fresh weather bundle AND when a configuration sheet saves, so the
 * widgets always mirror app data and appearance.
 */
export async function refreshWeatherWidgets(): Promise<void> {
  const updates = [
    { widgetName: WEATHER_WIDGET_NAME, renderWidget: renderFromCache },
    { widgetName: WEATHER_WIDGET_NAME_LARGE, renderWidget: renderFromCacheLarge },
    { widgetName: WEATHER_WIDGET_NAME_DASHBOARD, renderWidget: renderFromCacheDashboard },
    { widgetName: WEATHER_WIDGET_NAME_SUN, renderWidget: renderFromCacheSun },
    { widgetName: WEATHER_WIDGET_NAME_RADAR, renderWidget: renderFromCacheRadar },
  ].map(async ({ widgetName, renderWidget }) => {
    try {
      await requestWidgetUpdate({ widgetName, renderWidget });
    } catch {
      // Widget never added on the home screen, or native module absent (Expo Go) - non-critical.
    }
  });
  await Promise.allSettled(updates);
  await refreshCityWidgets();
}

/**
 * Redraw every placed multi-city widget instance from its own city's snapshot.
 * Instances with no stored city or no fresh snapshot render their placeholder.
 */
export async function refreshCityWidgets(): Promise<void> {
  try {
    const configs = await loadWidgetCities();
    await Promise.allSettled(
      configs.map(async ({ widgetId }) => {
        try {
          await requestWidgetUpdateById({
            widgetName: WEATHER_WIDGET_NAME_CITY,
            widgetId,
            renderWidget: () => renderCityWidgetInstance(widgetId),
          });
        } catch {
          // That instance was removed from the home screen - non-critical.
        }
      }),
    );
  } catch {
    // Native module absent (Expo Go) - non-critical.
  }
}
