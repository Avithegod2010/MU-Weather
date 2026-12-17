/**
 * Pure helpers behind the share card. No React Native imports: HomeScreen can import the
 * control lists and types without pulling in the capture surface.
 *
 * PRIVACY CONTRACT
 * ----------------
 * A shared image must never carry coordinates, a timezone, an address or any personal
 * data. `buildShareSnapshot` copies an explicit allowlist of weather numbers and, only
 * when the user opts in, a sanitised city NAME. `stripLocationFields` is a second,
 * defensive pass that drops any lat/lon-like key (including nested ones) and scrubs
 * coordinate pairs out of string values. Nothing else from `WeatherBundle` reaches the
 * card - in particular `location.id`, `latitude`, `longitude`, `country`, `admin1` and
 * `timezone` are never copied.
 */
import { parseColor } from './color';
import {
  INK_DARK,
  INK_LIGHT,
  MIN_TEXT_CONTRAST,
  alphaForContrast,
  composite,
  contrastRatio,
  toRgb,
  type Rgb,
} from './contrast';
import type { AppTheme } from '../theme/palettes';
import type { WeatherBundle } from '../api/types';

/** Fixed capture width. The card is captured at this size; do not make it responsive. */
export const SHARE_CARD_WIDTH = 360;

export const SHARE_VARIANTS = ['current', 'daily', 'metric'] as const;
export type ShareVariant = (typeof SHARE_VARIANTS)[number];

export const SHARE_METRICS = ['aqi', 'uv', 'wind', 'pressure', 'humidity'] as const;
export type ShareMetric = (typeof SHARE_METRICS)[number];

/** Ink style: 'auto' follows the app theme's light/dark ink. */
export const SHARE_INK_STYLES = ['auto', 'light', 'dark'] as const;
export type ShareInkStyle = (typeof SHARE_INK_STYLES)[number];

// ---------------------------------------------------------------------------
// Privacy: explicit allowlist + defensive scrubbing
// ---------------------------------------------------------------------------

const LOCATION_KEY = /(?:lat|lon|coord|geo|address|timezone|utcoffset|location)/i;
const COORD_PAIR = /-?\b\d{1,3}(?:\.\d{2,})?\s*[,;]\s*-?\b\d{1,3}(?:\.\d{2,})?\b/g;
const NAMED_COORD = /\b(?:lat|lon|latitude|longitude)\s*[:=]\s*-?\d+(?:\.\d+)?\b/gi;

/** Keeps a human city name but removes any coordinate text that may be embedded in it. */
export function sanitizeCityName(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(COORD_PAIR, ' ')
    .replace(NAMED_COORD, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 40) : null;
}

function scrub(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrub);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (LOCATION_KEY.test(key)) continue;
      out[key] = scrub(nested);
    }
    return out;
  }
  if (typeof value === 'string') return sanitizeCityName(value) ?? '';
  return value;
}

/** Recursively removes lat/lon-like keys and coordinate strings. Pure; works on any shape. */
export function stripLocationFields<T>(value: T): T {
  return scrub(value) as T;
}

/** The only weather values the share card is allowed to see. */
export interface ShareSnapshot {
  city: string | null;
  current: {
    temperature: number;
    apparentTemperature: number;
    humidity: number;
    isDay: boolean;
    weatherCode: number;
    windSpeed: number;
    windDirection: number;
    windGusts: number;
    precipitation: number;
    pressure: number;
    pressureTrend: number | null;
    dewPoint: number | null;
    visibility: number | null;
  };
  hourly: ReadonlyArray<{
    time: string;
    temperature: number;
    weatherCode: number;
    isDay: boolean;
    isNow: boolean;
    uvIndex: number | null;
  }>;
  daily: ReadonlyArray<{
    date: string;
    weatherCode: number;
    tMax: number;
    tMin: number;
    uvIndexMax: number;
    precipProbabilityMax: number;
    precipSum: number;
  }>;
  aqi: { usAqi: number | null; euAqi: number | null; pm2_5: number | null; pm10: number | null } | null;
}

/** Builds a capture-only snapshot. `includeCity` is opt-in and false by default. */
export function buildShareSnapshot(data: WeatherBundle, includeCity = false): ShareSnapshot {
  const snapshot: ShareSnapshot = {
    city: includeCity ? sanitizeCityName(data.location?.name) : null,
    current: {
      temperature: data.current.temperature,
      apparentTemperature: data.current.apparentTemperature,
      humidity: data.current.humidity,
      isDay: data.current.isDay,
      weatherCode: data.current.weatherCode,
      windSpeed: data.current.windSpeed,
      windDirection: data.current.windDirection,
      windGusts: data.current.windGusts,
      precipitation: data.current.precipitation,
      pressure: data.current.pressure,
      pressureTrend: data.current.pressureTrend,
      dewPoint: data.current.dewPoint,
      visibility: data.current.visibility,
    },
    hourly: data.hourly.map((hour) => ({
      time: hour.time,
      temperature: hour.temperature,
      weatherCode: hour.weatherCode,
      isDay: hour.isDay,
      isNow: hour.isNow,
      uvIndex: hour.uvIndex,
    })),
    daily: data.daily.map((day) => ({
      date: day.date,
      weatherCode: day.weatherCode,
      tMax: day.tMax,
      tMin: day.tMin,
      uvIndexMax: day.uvIndexMax,
      precipProbabilityMax: day.precipProbabilityMax,
      precipSum: day.precipSum,
    })),
    aqi: data.aqi
      ? { usAqi: data.aqi.usAqi, euAqi: data.aqi.euAqi, pm2_5: data.aqi.pm2_5, pm10: data.aqi.pm10 }
      : null,
  };
  return stripLocationFields(snapshot);
}

// ---------------------------------------------------------------------------
// Ink: theme-aware by default, with an explicit light/dark override
// ---------------------------------------------------------------------------

export interface ShareInk {
  /** Which ink was chosen, after any forced override. */
  ink: 'light' | 'dark';
  /** Gradient stops, composited with the minimum scrim needed for AA contrast. */
  gradient: readonly [string, string, string];
  /** All three tiers reach at least MIN_TEXT_CONTRAST on the sky AND the chip fill. */
  primary: string;
  secondary: string;
  tertiary: string;
  /** Translucent fill for chips/rows, using the same ink tone. */
  surface: string;
  /** Lowest contrast across tiers and surfaces - exposed for tests/audits. */
  worstContrast: number;
}

const cssRgb = ([r, g, b]: Rgb): string =>
  `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;

/**
 * Picks the card's ink and makes the sky safe for it. 'auto' uses theme.isLight (the
 * same rule as the rest of the UI); a forced style adds the smallest possible scrim of
 * the opposite tone until every stop reaches 4.5:1 with the requested ink. All alpha
 * decisions come from utils/contrast.ts (composite / contrastRatio / alphaForContrast).
 */
export function resolveShareInk(theme: AppTheme, style: ShareInkStyle): ShareInk {
  const stops: readonly [Rgb, Rgb, Rgb] = [toRgb(theme.gradient[0]), toRgb(theme.gradient[1]), toRgb(theme.gradient[2])];
  const ink: 'light' | 'dark' = style === 'auto' ? (theme.isLight ? 'dark' : 'light') : style;
  const inkHex = ink === 'light' ? INK_LIGHT : INK_DARK;
  const inkRgb = toRgb(inkHex);
  const scrimRgb = ink === 'light' ? toRgb('#000000') : toRgb('#FFFFFF');
  const scrim = { r: scrimRgb[0], g: scrimRgb[1], b: scrimRgb[2], a: 0 };
  const parsedInk = parseColor(inkHex);
  if (!parsedInk) throw new Error('shareCardVariants: ink colour');

  // Rows/chips add 12% of the ink over the sky. That moves each surface TOWARD the ink,
  // which reduces contrast, so the scrim search and the tier search both check those too.
  const surfacesFor = (alpha: number): Rgb[] => {
    const sky = stops.map((stop) => composite({ ...scrim, a: alpha }, stop));
    const chip = sky.map((stop) => composite({ ...parsedInk, a: 0.12 }, stop));
    return [...sky, ...chip];
  };
  const passes = (alpha: number): boolean =>
    surfacesFor(alpha).every((surface) => contrastRatio(inkRgb, surface) >= MIN_TEXT_CONTRAST);

  let scrimAlpha = 0;
  while (scrimAlpha < 1 && !passes(scrimAlpha)) {
    scrimAlpha = Math.min(1, Math.round((scrimAlpha + 0.05) * 100) / 100);
  }

  const sky = stops.map((stop) => composite({ ...scrim, a: scrimAlpha }, stop));
  const surfaces = surfacesFor(scrimAlpha);

  const primaryAlpha = alphaForContrast(inkHex, surfaces, 1, MIN_TEXT_CONTRAST);
  const secondaryAlpha = alphaForContrast(inkHex, surfaces, 0.74, MIN_TEXT_CONTRAST);
  const tertiaryAlpha = alphaForContrast(inkHex, surfaces, 0.55, MIN_TEXT_CONTRAST);
  const at = (alpha: number): string =>
    alpha >= 1 ? inkHex : `rgba(${parsedInk.r},${parsedInk.g},${parsedInk.b},${alpha.toFixed(2)})`;

  const worstContrast = Math.min(
    ...[primaryAlpha, secondaryAlpha, tertiaryAlpha].flatMap((alpha) =>
      surfaces.map((surface) =>
        contrastRatio(composite({ r: parsedInk.r, g: parsedInk.g, b: parsedInk.b, a: alpha }, surface), surface),
      ),
    ),
  );

  return {
    ink,
    // Keep the theme's exact colour strings when no scrim is needed: the default card
    // then renders byte-for-byte the same sky as before this feature.
    gradient: scrimAlpha === 0 ? [...theme.gradient] : [cssRgb(sky[0]), cssRgb(sky[1]), cssRgb(sky[2])],
    primary: at(primaryAlpha),
    secondary: at(secondaryAlpha),
    tertiary: at(tertiaryAlpha),
    surface: at(0.12),
    worstContrast,
  };
}
