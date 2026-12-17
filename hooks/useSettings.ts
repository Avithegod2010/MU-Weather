import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setHapticsEnabled } from '../utils/haptics';
import { setUnits } from '../utils/format';
import type { TempUnit, WindUnit, TimeFormat, PrecipUnit, PressureUnit } from '../utils/format';
import { setAqiScale } from '../utils/aqi';
import type { AqiScale } from '../utils/aqi';
import { setIconStyle } from '../utils/icons';
import {
  setBatterySaver,
  setLowDataMode,
  setWeatherRefreshMinutes,
  setWidgetDynamicColor,
} from '../utils/performanceSettings';
import { normalizeAlarmSound } from '../utils/alarmSounds';
import type { IconStyle } from '../utils/icons';
import type { DetailAnimStyle } from '../utils/detailAnimations';
import type { LayoutDensity , StyleMode, ThemeMode } from '../theme/palettes';
import type { HomeBackgroundKey } from '../config/backgrounds';
import type { ColorThemeKey } from '../config/colorThemes';
import type { ModelKey } from '../api/providers';
import { setLanguage } from '../utils/i18n';
import type { LanguageKey } from '../utils/i18n';
import { LANGUAGES, resolveSystemLanguage } from '../utils/i18n';
import { normalizeAppMode, type AppMode } from '../config/appModes';
import {
  DEFAULT_DETAIL_ORDER,
  DEFAULT_SECTION_ORDER,
  matchDashboardPreset,
  normalizeDetailOrder,
  normalizeHidden,
  normalizeSectionOrder,
  type DashboardPresetSetting,
  type DetailCardId,
  type HomeSectionId,
} from '../config/dashboard';
import {
  DEFAULT_OUTDOOR_PREFERENCES,
  normalizeOutdoorPreferences,
  type OutdoorPreferences,
} from '../utils/outdoorPlanPolicy';

const SETTINGS_KEY = '@mu_weather/settings_v1';

export interface AppSettings {
  hapticsEnabled: boolean;
  language: LanguageKey;
  themeMode: ThemeMode;
  styleMode: StyleMode;
  tempUnit: TempUnit;
  windUnit: WindUnit;
  precipUnit: PrecipUnit;
  /** Barometric-pressure display unit - hPa everywhere in the API */
  pressureUnit: PressureUnit;
  /** Show the Beaufort force name next to wind speeds */
  windBeaufort: boolean;
  /** Air-quality index scale - US EPA or European EEA */
  aqiScale: AqiScale;
  /** Weather icon look - outline strokes, filled shapes, or colorful hues */
  iconStyle: IconStyle;
  timeFormat: TimeFormat;
  snarkMode: boolean;
  digestEnabled: boolean;
  digestHour: number;
  goldenHourEnabled: boolean;
  /** Local notification when the nowcast says rain starts within 60 minutes */
  rainAlertEnabled: boolean;
  backgroundAlerts: boolean;
  detailAnimation: DetailAnimStyle;
  /** Home screen background - 'dynamic' follows the live weather */
  homeBackground: HomeBackgroundKey;
  /** Fixed color theme - 'default' follows the weather/background pipeline */
  colorTheme: ColorThemeKey;
  /** Home sections / detail tiles the user switched off - hidden from home */
  hiddenTiles: string[];
  /** Default model that feeds the main forecast tile + trend/digest — can be switched
   *  in Settings → "Model comparison". When a non-primary model is selected the home
   *  forecast still uses ECMWF (the app's primary model) so downstream features never
   *  silently change behavior; the picker only controls the comparison screen default
   *  sort and which model is starred in the table header. */
  modelSource: ModelKey;
  /** History window shown in the past-days card - 7, 30 days, or the accuracy view */
  pastDaysRange: 7 | 30 | 'accuracy';
  /** Home card spacing - 'compact' tightens paddings and hero typography */
  layoutDensity: LayoutDensity;
  /** User comfort thresholds for the Best Time Outdoors and Trip Planner cards. */
  outdoorPreferences: OutdoorPreferences;
  /**
   * Tint chips, switches and active rings with the current conditions
   * (home screen only). Ignored while the Material You theme is active -
   * the wallpaper-derived palette stays authoritative there.
   */
  weatherAccentEnabled: boolean;
  /**
   * Ring a scheduled notification `sunriseAlarmOffsetMin` minutes before
   * sunrise in the active city. Queued as an OS date trigger, so it fires
   * with the app closed, and it ignores quiet hours by design.
   */
  sunriseAlarmEnabled: boolean;
  /** Minutes before sunrise; one of 0, 15, 30, 60, 90 (the picker in Settings). */
  sunriseAlarmOffsetMin: number;
  /** Which bundled tone the alarm rings (utils/alarmSounds); 'default' = OS sound. */
  sunriseSound: string;
  /**
   * Keep one live notification while rain is falling or on the way, updated in
   * place and cancelled automatically when the rain is over.
   */
  rainOngoingEnabled: boolean;
  /** Sky animation: sun, stars, clouds, fog, lightning, rain and snow. Off keeps the sky still. */
  skyMotion: boolean;
  /**
   * Order of the home-screen sections. Ids come from config/dashboard and are
   * persisted, so they must stay stable across releases.
   */
  sectionOrder: HomeSectionId[];
  /** Order of the half-width cards in the Details grid. */
  detailOrder: DetailCardId[];
  /** Which preset the dashboard currently matches, or 'custom' after edits. */
  dashboardPreset: DashboardPresetSetting;
  /** Experience mode: Simple keeps only the essentials; Advanced shows every card and tool. */
  appMode: AppMode;
  /** One-time Simple/Advanced chooser for people upgrading from an older build. */
  modePromptSeen: boolean;
  /**
   * Use the device language whenever the app supports it. The explicit pick in
   * `language` stays authoritative when this is off.
   */
  languageFollowsSystem: boolean;
  /**
   * Ask GitHub Releases for a newer APK on launch. The check is throttled to
   * once every six hours and never installs anything by itself - the installer
   * always needs a tap.
   */
  autoUpdateCheck: boolean;
  /** Use less mobile data: fewer map tiles and lighter background downloads. */
  lowDataMode: boolean;
  /** How often the app refreshes the forecast while it is in the foreground. */
  weatherRefreshMinutes: number;
  /** How often the background task refreshes weather while the app is closed. */
  backgroundRefreshMinutes: number;
  /** Fewer animations and non-essential background work. */
  batterySaver: boolean;
  /** Opt-in: include the city and approximate coordinates in diagnostics exports. */
  diagnosticsIncludeLocation: boolean;
  /** Advertise a Quick Settings tile and keep its cached label up to date. */
  quickSettingsTileEnabled: boolean;
  /** Optional ongoing notification with the current temperature and condition. */
  persistentWeatherEnabled: boolean;
  /** Default layout used by the weather share card. */
  shareVariant: 'current' | 'daily' | 'metric';
  /** Ink style used by the weather share card; 'auto' follows the colour theme. */
  shareStyle: 'light' | 'dark' | 'auto';
  /** City names are off by default so shared images carry no location by default. */
  shareIncludeCity: boolean;
  /** Feed the wallpaper-derived palette into widget colours where supported. */
  widgetDynamicColor: boolean;
}

/** Allowed refresh intervals, shared with the Settings picker so they cannot drift. */
export const WEATHER_REFRESH_OPTIONS = [15, 30, 60, 120] as const;
export const BACKGROUND_REFRESH_OPTIONS = [30, 60, 120, 360] as const;

export const DEFAULT_SETTINGS: AppSettings = {
  hapticsEnabled: true,
  skyMotion: true,
  language: 'en',
  themeMode: 'system',
  styleMode: 'material',
  tempUnit: 'celsius',
  windUnit: 'kmh',
  precipUnit: 'mm',
  pressureUnit: 'hPa',
  windBeaufort: false,
  aqiScale: 'us',
  iconStyle: 'outline',
  timeFormat: '12h',
  snarkMode: false,
  digestEnabled: false,
  digestHour: 8,
  goldenHourEnabled: false,
  rainAlertEnabled: false,
  backgroundAlerts: true,
  detailAnimation: 'fade',
  homeBackground: 'dynamic',
  colorTheme: 'default',
  hiddenTiles: [],
  pastDaysRange: 7,
  layoutDensity: 'comfortable',
  outdoorPreferences: DEFAULT_OUTDOOR_PREFERENCES,
  weatherAccentEnabled: false,
  sunriseAlarmEnabled: false,
  sunriseAlarmOffsetMin: 30,
  sunriseSound: 'default',
  rainOngoingEnabled: false,
  sectionOrder: [...DEFAULT_SECTION_ORDER],
  detailOrder: [...DEFAULT_DETAIL_ORDER],
  /** Every card visible is what shipped before the presets existed. */
  dashboardPreset: 'advanced',
  appMode: 'advanced',
  modePromptSeen: false,
  languageFollowsSystem: false,
  autoUpdateCheck: false,
  lowDataMode: false,
  weatherRefreshMinutes: 60,
  backgroundRefreshMinutes: 30,
  batterySaver: false,
  diagnosticsIncludeLocation: false,
  quickSettingsTileEnabled: false,
  persistentWeatherEnabled: false,
  shareVariant: 'current',
  shareStyle: 'auto',
  shareIncludeCity: false,
  widgetDynamicColor: true,
  /** Default comparison model shown first in the model-comparison screen — can be
   *  changed in Settings → "Model comparison". Does not affect the home forecast
   *  (that always uses the primary ECMWF model); only gates the comparison screen
   *  sort order and which model is starred. */
  modelSource: 'ecmwf_ifs025',
};

/**
 * The language actually rendered. When the user opted into following the
 * device, the device wins as long as the app ships a matching catalog; an
 * unsupported device locale falls back to the explicit pick instead of
 * silently switching to English.
 */
export function effectiveLanguage(settings: AppSettings): LanguageKey {
  if (settings.languageFollowsSystem) {
    const device = resolveSystemLanguage();
    if (device) return device;
  }
  return settings.language;
}

/** Storage and restored backups are untrusted: keep only well-formed values. */
function normalizeFlag(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function normalizeInterval(value: unknown, allowed: readonly number[], fallback: number): number {
  return typeof value === 'number' && allowed.includes(value) ? value : fallback;
}

function normalizePerformanceFields(
  source: Partial<AppSettings>,
  target: AppSettings,
): AppSettings {
  if (source.lowDataMode !== undefined) {
    target.lowDataMode = normalizeFlag(source.lowDataMode, DEFAULT_SETTINGS.lowDataMode);
  }
  if (source.weatherRefreshMinutes !== undefined) {
    target.weatherRefreshMinutes = normalizeInterval(
      source.weatherRefreshMinutes,
      WEATHER_REFRESH_OPTIONS,
      DEFAULT_SETTINGS.weatherRefreshMinutes,
    );
  }
  if (source.backgroundRefreshMinutes !== undefined) {
    target.backgroundRefreshMinutes = normalizeInterval(
      source.backgroundRefreshMinutes,
      BACKGROUND_REFRESH_OPTIONS,
      DEFAULT_SETTINGS.backgroundRefreshMinutes,
    );
  }
  if (source.batterySaver !== undefined) {
    target.batterySaver = normalizeFlag(source.batterySaver, DEFAULT_SETTINGS.batterySaver);
  }
  if (source.diagnosticsIncludeLocation !== undefined) {
    target.diagnosticsIncludeLocation = normalizeFlag(
      source.diagnosticsIncludeLocation,
      DEFAULT_SETTINGS.diagnosticsIncludeLocation,
    );
  }
  if (source.widgetDynamicColor !== undefined) {
    target.widgetDynamicColor = normalizeFlag(
      source.widgetDynamicColor,
      DEFAULT_SETTINGS.widgetDynamicColor,
    );
  }
  if (source.quickSettingsTileEnabled !== undefined) {
    target.quickSettingsTileEnabled = normalizeFlag(
      source.quickSettingsTileEnabled,
      DEFAULT_SETTINGS.quickSettingsTileEnabled,
    );
  }
  if (source.persistentWeatherEnabled !== undefined) {
    target.persistentWeatherEnabled = normalizeFlag(
      source.persistentWeatherEnabled,
      DEFAULT_SETTINGS.persistentWeatherEnabled,
    );
  }
  if (source.shareIncludeCity !== undefined) {
    target.shareIncludeCity = normalizeFlag(
      source.shareIncludeCity,
      DEFAULT_SETTINGS.shareIncludeCity,
    );
  }
  target.shareVariant = ['current', 'daily', 'metric'].includes(source.shareVariant ?? '')
    ? (source.shareVariant as AppSettings['shareVariant'])
    : DEFAULT_SETTINGS.shareVariant;
  target.shareStyle = ['light', 'dark', 'auto'].includes(source.shareStyle ?? '')
    ? (source.shareStyle as AppSettings['shareStyle'])
    : DEFAULT_SETTINGS.shareStyle;
  return target;
}

function applySideEffects(settings: AppSettings): void {
  setHapticsEnabled(settings.hapticsEnabled);
  setLanguage(effectiveLanguage(settings));
  setUnits({
    temp: settings.tempUnit,
    wind: settings.windUnit,
    precip: settings.precipUnit,
    time: settings.timeFormat,
    pressure: settings.pressureUnit,
    beaufort: settings.windBeaufort,
  });
  setAqiScale(settings.aqiScale);
  setIconStyle(settings.iconStyle);
  // Mirror the performance switches for code that has no settings object
  // (widget tasks, the animated sky, radar tiles, background registration).
  setBatterySaver(settings.batterySaver);
  setLowDataMode(settings.lowDataMode);
  setWeatherRefreshMinutes(settings.weatherRefreshMinutes);
  setWidgetDynamicColor(settings.widgetDynamicColor);
}

export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(SETTINGS_KEY);
        if (!cancelled && raw) {
          const parsed: unknown = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            const saved = parsed as Partial<AppSettings>;
            const merged: AppSettings = {
              ...DEFAULT_SETTINGS,
              ...saved,
              // Storage is untrusted: a corrupt language would reach Intl date
              // formatting and throw, so it is validated here rather than
              // trusted.
              language: LANGUAGES.some((option) => option.key === saved.language)
                ? (saved.language as LanguageKey)
                : DEFAULT_SETTINGS.language,
              outdoorPreferences: normalizeOutdoorPreferences(saved.outdoorPreferences),
              sunriseSound: normalizeAlarmSound(saved.sunriseSound),
              // v1.6.0: the dashboard gained order fields. Storage from older
              // builds has neither, so both normalize to the shipped order and
              // an upgraded install renders exactly like before.
              sectionOrder: normalizeSectionOrder(saved.sectionOrder),
              detailOrder: normalizeDetailOrder(saved.detailOrder),
              hiddenTiles: normalizeHidden(saved.hiddenTiles),
              appMode: normalizeAppMode(saved.appMode),
              modePromptSeen: typeof saved.modePromptSeen === 'boolean' ? saved.modePromptSeen : false,
            };
            normalizePerformanceFields(saved, merged);
            // A stored preset label can go stale (a later release adds a card),
            // so the label is re-derived from the layout instead of trusted.
            merged.dashboardPreset = matchDashboardPreset({
              sectionOrder: merged.sectionOrder,
              detailOrder: merged.detailOrder,
              hidden: merged.hiddenTiles ?? [],
            });
            setSettings(merged);
          }
        }
      } catch {
        // Corrupt storage: fall back to defaults.
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((previous) => {
      const next: AppSettings = {
        ...previous,
        ...patch,
        ...(patch.outdoorPreferences === undefined
          ? {}
          : { outdoorPreferences: normalizeOutdoorPreferences(patch.outdoorPreferences) }),
      };
      // Normalize the dashboard fields on every write, not only on load. A
      // restored backup or a hand-edited value can otherwise reintroduce a
      // hideable severe-weather warning (v1.5.0 let users hide it) or an order
      // list full of junk for the rest of the session - the load-time
      // normalization would only repair it on the next launch.
      if (patch.sectionOrder !== undefined) {
        next.sectionOrder = normalizeSectionOrder(patch.sectionOrder);
      }
      if (patch.detailOrder !== undefined) {
        next.detailOrder = normalizeDetailOrder(patch.detailOrder);
      }
      if (patch.hiddenTiles !== undefined) {
        next.hiddenTiles = normalizeHidden(patch.hiddenTiles);
      }
      normalizePerformanceFields(patch, next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!ready) return;
    applySideEffects(settings);
    void AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)).catch(() => {});
  }, [settings, ready]);

  return { settings, updateSettings, ready };
}
