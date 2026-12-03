import type React from 'react';
import { registerWidgetTaskHandler, requestWidgetUpdate, requestWidgetUpdateById } from 'react-native-android-widget';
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
 * Every path is validated here before it reaches the intent: a malformed value
 * would otherwise launch the app into nothing (or, worse, an unexpected route).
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

// Guard against duplicate registration during Fast Refresh.
const globalScope = globalThis as typeof globalThis & { __muWidgetTaskDefined?: boolean };

async function loadCachedBundle(): Promise<WeatherBundle | null> {
  try {
    const raw = await AsyncStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WeatherBundle;
    // Refuse caches older than 12 h - better a placeholder than stale weather.
    if (!parsed || typeof parsed.fetchedAt !== 'number') return null;
    if (Date.now() - parsed.fetchedAt > 12 * 60 * 60 * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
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

async function loadWidgetSettings(): Promise<{ themeKey?: string; isLight?: boolean }> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as {
      colorTheme?: string;
      themeMode?: 'system' | 'light' | 'dark';
      language?: string;
      languageFollowsSystem?: boolean;
    };
    // Widgets draw in the app's language. This task runs in its own JS context,
    // so the language has to be restored from storage before anything renders.
    const followed = parsed.languageFollowsSystem ? resolveSystemLanguage() : null;
    const candidate = followed ?? parsed.language;
    if (candidate && LANGUAGES.some((option) => option.key === candidate)) {
      setLanguage(candidate as LanguageKey);
    }
    const themeMode = parsed.themeMode ?? 'system';
    const isLight = themeMode === 'light' || (themeMode === 'system' ? true : false);
    return { themeKey: parsed.colorTheme, isLight };
  } catch {
    return {};
  }
}

async function renderFromCache(): Promise<React.JSX.Element> {
  const bundle = await loadCachedBundle();
  const settings = await loadWidgetSettings();
  if (!bundle) {
    return <WeatherWidget {...NO_DATA_PROPS} themeKey={settings.themeKey} isLight={settings.isLight} />;
  }
  return renderWeatherWidgetFromBundle(bundle, settings.themeKey, settings.isLight);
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

async function renderFromCacheSun(): Promise<React.JSX.Element> {
  const bundle = await loadCachedBundle();
  const settings = await loadWidgetSettings();
  if (!bundle) {
    return <WeatherWidgetSun {...SUN_NO_DATA_PROPS} themeKey={settings.themeKey} isLight={settings.isLight} />;
  }
  return renderWeatherWidgetSunFromBundle(bundle, settings.themeKey, settings.isLight);
}

async function renderFromCacheLarge(): Promise<React.JSX.Element> {
  const bundle = await loadCachedBundle();
  const settings = await loadWidgetSettings();
  if (!bundle) {
    return <WeatherWidgetLarge {...NO_DATA_PROPS} hours={[]} themeKey={settings.themeKey} isLight={settings.isLight} />;
  }
  return renderWeatherWidgetLargeFromBundle(bundle, settings.themeKey, settings.isLight);
}

async function renderFromCacheDashboard(): Promise<React.JSX.Element> {
  const bundle = await loadCachedBundle();
  const settings = await loadWidgetSettings();
  if (!bundle) {
    return <WeatherWidgetDashboard {...DASHBOARD_NO_DATA_PROPS} hours={[]} days={[]} themeKey={settings.themeKey} isLight={settings.isLight} />;
  }
  return renderWeatherWidgetDashboardFromBundle(bundle, settings.themeKey, settings.isLight);
}

/**
 * Radar-snapshot widget: fetches the RainViewer frame set (5-min TTL cache,
 * stale kept) and renders the newest OBSERVED frame's tiles centred on the
 * cached bundle's location. No bundle = nothing to centre on -> placeholder.
 */
async function renderFromCacheRadar(): Promise<React.JSX.Element> {
  const bundle = await loadCachedBundle();
  const frame = await getWidgetRadarFrameSet();
  if (!frame) return renderRadarWidgetUnavailable(false);
  return renderRadarWidgetFromBundle(bundle, frame.frameSet, frame.stale, frame.frameSet ? Date.now() : null);
}

/**
 * Redraw ONE multi-city widget instance.
 *
 * The per-instance path is necessary because each placed widget shows a
 * different city, so a name-only `requestWidgetUpdate` (which would redraw every
 * instance identically) cannot be used here.
 */
export async function renderCityWidgetInstance(widgetId: number): Promise<React.JSX.Element> {
  const settings = await loadWidgetSettings();
  const city = await loadWidgetCity(widgetId);
  if (!city) return renderCityWidgetUnconfigured(settings.themeKey, settings.isLight);
  const snapshot = await loadCitySnapshot(city.id);
  return snapshot
    ? renderCityWidgetFromSnapshot(snapshot, settings.themeKey, settings.isLight)
    : renderCityWidgetNoData(settings.themeKey, settings.isLight);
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
      // Tappable rows (the rain chip, the AQI chip) open their deep-dive.
      if (clickAction === 'openTile') {
        void openTileDeepLink(clickActionData?.tile);
      }
      return;
    }
    // WIDGET_ADDED / WIDGET_UPDATE / WIDGET_RESIZED all redraw from cache.
    // The handler is shared by all three widget names - render the matching
    // layout for whichever one fired.
    // Stamp "a widget rendered" first: the SYSTEM only invokes this handler
    // while a widget is placed, so a recent stamp is the app's only signal
    // (the library exposes no placed-widget state) that widgets are in use
    // and the background task should keep the bundle fresh for them.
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
      // Per-instance: each city widget resolves its own configured city.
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
 * writes a fresh weather bundle, so the widgets always mirror app data.
 *
 * The multi-city widget is redrawn PER INSTANCE (each shows a different city),
 * so it is handled separately from the name-keyed updates below.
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
