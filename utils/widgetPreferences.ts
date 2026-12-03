/**
 * Per-widget appearance preferences.
 *
 * The six home-screen widget definitions share one task handler, so a single
 * name-keyed store lets each PLACED instance keep its own look without the
 * native library exposing per-instance JS storage for anything but the city
 * widget. This module is deliberately the only owner of the versioned storage
 * key: everything else works with the pure normalizers, which makes corrupt or
 * hand-edited storage harmless.
 *
 * Backward compatibility: the multi-city widget's city ASSIGNMENT still lives
 * in `@mu_weather/widget_cities_v1` (utils/widgetCityConfig.ts). The `city`
 * field here is a preference mirror only - it never decides which data a
 * widget renders.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

/** Versioned so a future shape change cannot be misread as the current one. */
export const WIDGET_PREFERENCES_KEY = '@mu_weather/widget_preferences_v1';

/**
 * Contract for the wallpaper-derived palette the app writes before asking for
 * a widget refresh. Widget tasks run headlessly, so they cannot call the
 * native Material You module; they read these two concrete hex tones instead.
 */
export const WIDGET_WALLPALETTE_KEY = '@mu_weather/widget_wallpaper_palette_v1';

export const WIDGET_NAMES = [
  'MUWeatherWidget',
  'MUWeatherWidgetSun',
  'MUWeatherWidgetRadar',
  'MUWeatherWidgetLarge',
  'MUWeatherWidgetDashboard',
  'MUWeatherWidgetCity',
] as const;

export type WidgetName = (typeof WIDGET_NAMES)[number];

/** Unknown native widget names degrade to the plain 2x2 widget. */
export function coerceWidgetName(value: unknown): WidgetName {
  return typeof value === 'string' && (WIDGET_NAMES as readonly string[]).includes(value)
    ? (value as WidgetName)
    : WIDGET_NAMES[0];
}

/** Details a user can switch on or off in the widget configuration sheet. */
export const WIDGET_METRICS = ['temp', 'feels', 'highlow', 'rain', 'wind', 'aqi', 'uv'] as const;

export type WidgetMetric = (typeof WIDGET_METRICS)[number];

export type WidgetDuration = 'short' | 'long';

/** `dynamic` follows the stored wallpaper palette; anything else is a #RRGGBB override. */
export type WidgetAccent = 'dynamic' | `#${string}`;

export interface WidgetPreferences {
  /** City id mirror (preference only - see the module comment). */
  city: string | null;
  accent: WidgetAccent;
  /** 0 = fully opaque, 100 = fully transparent. */
  transparency: number;
  metrics: WidgetMetric[];
  duration: WidgetDuration;
}

export type WidgetPreferencesStore = Partial<Record<WidgetName, WidgetPreferences>>;

/** What a widget shows before the user configures it. */
export const DEFAULT_WIDGET_PREFERENCES: WidgetPreferences = {
  city: null,
  accent: 'dynamic',
  transparency: 0,
  metrics: ['temp', 'feels', 'highlow', 'rain', 'wind', 'aqi', 'uv'],
  duration: 'short',
};

/** Bounded so repeated reconfiguration can never grow the stored blob. */
export const MAX_WIDGET_ENTRIES = 16;

const HEX = /^#[0-9a-fA-F]{6}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Invalid accents degrade to `dynamic`, never to an arbitrary CSS colour. */
export function normalizeAccent(value: unknown): WidgetAccent {
  if (typeof value !== 'string') return DEFAULT_WIDGET_PREFERENCES.accent;
  if (value === 'dynamic') return 'dynamic';
  return HEX.test(value) ? (value.toUpperCase() as WidgetAccent) : DEFAULT_WIDGET_PREFERENCES.accent;
}

/** Clamp to an integer 0..100; NaN and booleans are not numbers here. */
export function normalizeTransparency(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_WIDGET_PREFERENCES.transparency;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** Allowlist + dedupe, preserving the user's order. Empty means "show none". */
export function normalizeMetrics(value: unknown): WidgetMetric[] {
  if (!Array.isArray(value)) return [...DEFAULT_WIDGET_PREFERENCES.metrics];
  const seen = new Set<WidgetMetric>();
  const result: WidgetMetric[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    if (!(WIDGET_METRICS as readonly string[]).includes(item)) continue;
    const metric = item as WidgetMetric;
    if (seen.has(metric)) continue;
    seen.add(metric);
    result.push(metric);
  }
  return result.slice(0, WIDGET_METRICS.length);
}

export function normalizeDuration(value: unknown): WidgetDuration {
  return value === 'long' ? 'long' : 'short';
}

/** City ids are opaque strings; a blank or oversized value is treated as unset. */
export function normalizeCity(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 128 ? trimmed : null;
}

/** Tolerant per-widget normalizer: unknown fields are dropped, not propagated. */
export function normalizeWidgetPreferences(value: unknown): WidgetPreferences {
  if (!isRecord(value)) return { ...DEFAULT_WIDGET_PREFERENCES, metrics: [...DEFAULT_WIDGET_PREFERENCES.metrics] };
  return {
    city: normalizeCity(value.city),
    accent: normalizeAccent(value.accent),
    transparency: normalizeTransparency(value.transparency),
    metrics: normalizeMetrics(value.metrics),
    duration: normalizeDuration(value.duration),
  };
}

/**
 * Normalize a whole stored blob. A corrupt JSON shape, an array, or an object
 * with unknown widget names degrades to an empty store rather than throwing in
 * the headless widget task.
 */
export function normalizePreferencesStore(value: unknown): WidgetPreferencesStore {
  if (!isRecord(value)) return {};
  const store: WidgetPreferencesStore = {};
  let count = 0;
  for (const name of WIDGET_NAMES) {
    if (!Object.prototype.hasOwnProperty.call(value, name)) continue;
    if (count >= MAX_WIDGET_ENTRIES) break;
    store[name] = normalizeWidgetPreferences(value[name]);
    count += 1;
  }
  return store;
}

/** Preferences for one widget, always a fresh object the caller may mutate. */
export function getWidgetPreferences(
  store: WidgetPreferencesStore | null | undefined,
  name: WidgetName,
): WidgetPreferences {
  return normalizeWidgetPreferences(store?.[name]);
}

/** Replace one widget's preferences, capping the store. Pure with respect to the input. */
export function withWidgetPreferences(
  store: WidgetPreferencesStore | null | undefined,
  name: WidgetName,
  patch: Partial<WidgetPreferences>,
): WidgetPreferencesStore {
  const next = normalizePreferencesStore(store);
  next[name] = normalizeWidgetPreferences({ ...getWidgetPreferences(next, name), ...patch });
  return next;
}

/** Drop one widget's preferences (the "Reset" action). Pure. */
export function withoutWidgetPreferences(
  store: WidgetPreferencesStore | null | undefined,
  name: WidgetName,
): WidgetPreferencesStore {
  const next = normalizePreferencesStore(store);
  delete next[name];
  return next;
}

/** Read the store. Never throws, so it is safe inside a widget-render callback. */
export async function loadWidgetPreferencesStore(): Promise<WidgetPreferencesStore> {
  try {
    const raw = await AsyncStorage.getItem(WIDGET_PREFERENCES_KEY);
    if (!raw) return {};
    return normalizePreferencesStore(JSON.parse(raw) as unknown);
  } catch {
    return {};
  }
}

/** Read one widget's preferences, with defaults for every missing field. */
export async function loadWidgetPreferences(name: WidgetName): Promise<WidgetPreferences> {
  return getWidgetPreferences(await loadWidgetPreferencesStore(), name);
}

/** Persist the whole store (used by the configuration screen). Never throws. */
export async function saveWidgetPreferencesStore(store: WidgetPreferencesStore): Promise<void> {
  try {
    await AsyncStorage.setItem(WIDGET_PREFERENCES_KEY, JSON.stringify(normalizePreferencesStore(store)));
  } catch {
    // Non-critical: widgets fall back to their defaults.
  }
}

/** Convenience: write one widget's preferences without a read-modify-write at callers. */
export async function saveWidgetPreferences(
  name: WidgetName,
  patch: Partial<WidgetPreferences>,
): Promise<WidgetPreferences> {
  const store = await loadWidgetPreferencesStore();
  const next = withWidgetPreferences(store, name, patch);
  await saveWidgetPreferencesStore(next);
  return getWidgetPreferences(next, name);
}

/** Reset one widget to defaults by removing its entry. */
export async function resetWidgetPreferences(name: WidgetName): Promise<void> {
  const store = await loadWidgetPreferencesStore();
  await saveWidgetPreferencesStore(withoutWidgetPreferences(store, name));
}

/**
 * Cache the two wallpaper-derived tones the headless widget task can read.
 * Called from the foreground app whenever the Material You palette resolves or
 * changes; the task cannot call the native module itself. Never throws.
 */
export async function writeWidgetWallpaperStops(
  bgFrom: string,
  bgTo: string,
): Promise<void> {
  try {
    await AsyncStorage.setItem(
      WIDGET_WALLPALETTE_KEY,
      JSON.stringify({ bgFrom, bgTo }),
    );
  } catch {
    // Non-critical: widgets fall back to their theme/sky palette.
  }
}
