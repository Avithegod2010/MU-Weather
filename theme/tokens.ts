/**
 * Design tokens shared by the home screen, cards, charts and motion helpers.
 *
 * Values replace the scattered literals that used to live in each component.
 * They are plain numbers so they can feed StyleSheet, SVG and Reanimated alike.
 * Colours stay in theme/palettes.ts (they depend on the weather condition).
 */

// Type-only: erased at compile time, so tokens.ts has no runtime dependency on
// palettes.ts (which is what imports this file).
import type { AppTheme } from './palettes';

/** Corner radii. Cards use xl, inner surfaces lg, chips and pills use pill. */
export const RADIUS = {
  xs: 10,
  sm: 14,
  md: 18,
  lg: 24,
  xl: 32,
  pill: 999,
} as const;

/** Spacing scale in logical pixels. */
export const SPACE = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
} as const;

/** Type scale in logical pixels. Pair with a font family from theme/typography.ts. */
export const TYPE = {
  eyebrow: 12,
  caption: 12.5,
  body: 14.5,
  bodyLarge: 16,
  title: 19,
  chapter: 24,
  hero: 96,
} as const;

/** Motion durations in milliseconds. */
export const MOTION = {
  fast: 180,
  base: 320,
  reveal: 560,
  wipe: 900,
  slow: 620,
  ambient: 9000,
} as const;

/** Spring configs for interactive feedback (Reanimated withSpring). */
export const SPRING = {
  /** Snappy squeeze while a finger is down. */
  press: { damping: 18, stiffness: 420, mass: 0.6 },
  /** Soft return once the finger lifts. */
  release: { damping: 13, stiffness: 240, mass: 0.7 },
} as const;

/** Sliding selection and switch thumbs in Material mode: quick, with no bounce. */
export const SLIDE = { damping: 24, stiffness: 320, mass: 0.9 } as const;

/**
 * Liquid glass: the leading edge snaps ahead, the trailing edge follows a beat later,
 * so the glass stretches while it travels and settles on arrival.
 */
export const LIQUID = {
  lead: { damping: 17, stiffness: 320, mass: 0.8 },
  trail: { damping: 22, stiffness: 260, mass: 0.85 },
  lagMs: 45,
} as const;

/**
 * Material 3 shape scale (dp). Separate from RADIUS above: MU cards deliberately
 * use the rounder, pre-existing radii, while M3 components (buttons, chips,
 * dialogs, sheets) use these canonical corners. Nothing existing was changed.
 */
export const M3_SHAPE = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 28,
} as const;

/** M3 state-layer opacities (fraction of the state colour composited on a surface). */
export const M3_STATE_LAYER = {
  hover: 0.08,
  focus: 0.1,
  pressed: 0.1,
  dragged: 0.16,
  disabled: 0.12,
} as const;

/**
 * M3's five type roles. Sizes that MU already had are referenced from TYPE, not
 * re-declared, so the two scales cannot drift: label = eyebrow (12), body =
 * bodyLarge (16), title = title (19), headline = chapter (24). Display is a new
 * role (34) — TYPE.hero (96) stays reserved for the weather temperature hero.
 * Weights and line heights are plain values suitable for StyleSheet or Skia.
 */
export const M3_TYPE_SCALE = {
  display: { fontSize: 34, lineHeight: 42, fontWeight: '400', letterSpacing: 0 },
  headline: { fontSize: TYPE.chapter, lineHeight: 32, fontWeight: '400', letterSpacing: 0 },
  title: { fontSize: TYPE.title, lineHeight: 28, fontWeight: '500', letterSpacing: 0 },
  body: { fontSize: TYPE.bodyLarge, lineHeight: 24, fontWeight: '400', letterSpacing: 0 },
  label: { fontSize: TYPE.eyebrow, lineHeight: 16, fontWeight: '500', letterSpacing: 0.5 },
} as const;

/* ─────────────────────── data series colours ─────────────────────── */

/**
 * Data-series colours as light/dark pairs.
 *
 * `light` is the variant for LIGHT surfaces (dark ink); `dark` is the variant
 * for DARK surfaces (white ink). `seriesColor` picks between them with
 * `theme.inkIsDark`, never `theme.isLight`: `isLight` describes the sky, and the
 * two disagree on mid-tone weather cards, which is how white chart curves ended
 * up on light cards at ~1.3:1.
 *
 * Measured over every theme the home screen can produce (10 weather bases ×
 * 2 style modes × 6 home backgrounds × 10 colour themes = 2400 card+chip
 * surfaces), worst case:
 *   - graphic kinds (strokes, bars, dots, fills) reach >= 3:1 against the card
 *     AND the chip tone — WCAG 1.4.11 for meaningful graphics;
 *   - the text-grade kinds (`dewPoint`, `precipText`, `accent`, `positive`,
 *     `warning`, `negative`) reach >= 4.5:1 against the card — WCAG 1.4.3 for
 *     normal-size text. On the darkest chips of the dark palettes no tinted
 *     colour can reach 4.5:1 at all (only pure white can), so those land at
 *     ~3.6:1 against the chip while staying >= 4.5:1 against the card.
 *
 * Hue meaning is preserved: temperature warm, dew point cool, wind teal, rain
 * blue (light → heavy ramps darker), aurora/ensemble amber, cape red.
 */
export const SERIES = {
  /** Temperature curve and range bars: warm amber. */
  temperature: { light: '#63320B', dark: '#F5CBA8' },
  /** Feels-like/apparent temperature: a softer warm, next to `temperature`. */
  temperatureAlt: { light: '#69301E', dark: '#EDCCC2' },
  /** Dew point: cool blue. Also used as TEXT (year-ago delta), so text-grade. */
  dewPoint: { light: '#0E263C', dark: '#DAE9F6' },
  /** Wind speed: teal. */
  wind: { light: '#1B483A', dark: '#A8DECD' },
  /** Light precipitation: pale blue on dark surfaces, deep blue on light ones. */
  precipLight: { light: '#13436A', dark: '#B5D7F2' },
  /** Moderate precipitation, and the primary rain reading. */
  precipModerate: { light: '#154077', dark: '#BCD4F3' },
  /** Heavy precipitation: the darkest step of the rain ramp. */
  precipHeavy: { light: '#14398F', dark: '#C3D2F6' },
  /** Accumulated rain total: green. */
  precipTotal: { light: '#18492F', dark: '#A1E0BE' },
  /** Rain percentages drawn as TEXT (forecast rows): text-grade blue. */
  precipText: { light: '#0B253C', dark: '#D6E8F7' },
  /** Ensemble confidence band and its marker ring: amber, as it belongs to the temperature series. */
  ensemble: { light: '#5B3910', dark: '#EFCDA4' },
  /** Primary data series (rain bars, chart swatches, slider markers). */
  primary: { light: '#193F78', dark: '#C0D4F2' },
  /** Functional accent for icons and accent TEXT (year-ago delta): text-grade amber. */
  accent: { light: '#341F04', dark: '#FAE2C2' },
  /** Wind direction: lavender. */
  windDirection: { light: '#403285', dark: '#D4CFED' },
  /** Pressure: violet. */
  pressure: { light: '#481EA9', dark: '#D9CDF6' },
  /** UV index: yellow. */
  uv: { light: '#4E3F0E', dark: '#E9D181' },
  /** Status: good (rain streak, model hit rate, provider fresh). Text-grade. */
  positive: { light: '#0C2A1A', dark: '#C8EFDA' },
  /** Status: caution (stale provider, small forecast miss). Text-grade. */
  warning: { light: '#2D2306', dark: '#F4E5B5' },
  /** Status: bad (large forecast miss, storm energy). Text-grade. */
  negative: { light: '#480F0F', dark: '#F9E2E2' },
} as const;

export type SeriesKind = keyof typeof SERIES;

/**
 * The series colour for this theme's actual ink.
 *
 * `theme.inkIsDark` is optional on `AppTheme` (a hand-built theme object may
 * omit it), so it falls back to `isLight`, which is exactly what the old code
 * assumed and equals the ink on the palettes where sky and ink agree.
 */
export function seriesColor(kind: SeriesKind, theme: AppTheme): string {
  const inkIsDark = theme.inkIsDark ?? theme.isLight;
  return inkIsDark ? SERIES[kind].light : SERIES[kind].dark;
}

/** A text halo for copy drawn straight on the sky gradient (no card behind it). */
export interface SkyInk {
  textShadowColor: string;
  textShadowOffset: { width: number; height: number };
  textShadowRadius: number;
}

// Module-level constants, so the style objects keep a stable identity and the
// components that spread them do not re-render on every pass.
const SKY_HALO_LIGHT: SkyInk = {
  textShadowColor: 'rgba(255,255,255,0.82)',
  textShadowOffset: { width: 0, height: 0 },
  textShadowRadius: 7,
};
const SKY_HALO_DARK: SkyInk = {
  textShadowColor: 'rgba(0,0,0,0.72)',
  textShadowOffset: { width: 0, height: 0 },
  textShadowRadius: 7,
};

/**
 * The halo that goes with `theme.textPrimary` when that text sits on the sky
 * instead of on a card. The sky runs light to dark, so no single ink reaches
 * 4.5:1 across it; the halo is the opposite tone of the ink actually drawn.
 */
export function skyInk(theme: AppTheme): SkyInk {
  const inkIsDark = theme.inkIsDark ?? theme.isLight;
  return inkIsDark ? SKY_HALO_LIGHT : SKY_HALO_DARK;
}

/**
 * The sliding selection pill is near-white on every theme (see SlidingGroup),
 * so its label and icons are always dark ink — not `theme.textPrimary`, which
 * is white on a dark theme and vanished into the pill.
 */
export const PILL = { fill: '#FFFFFF', ink: '#1C2431' } as const;
