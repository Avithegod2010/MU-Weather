/**
 * Material 3 semantic roles for MU Weather.
 *
 * Pure layer only: it maps the existing AppTheme (weather gradient, card fills,
 * accent) and - when available - a wallpaper-derived MaterialYouPalette onto the
 * M3 role vocabulary. No React, no native modules, no side effects. The main
 * session wires these roles into components.
 *
 * The static fallback deliberately stays MU navy: surfaces, primary, secondary
 * and tertiary all come from the existing theme, never from a generic Material
 * baseline. Only the semantic error hue is fixed (an error must read as red).
 */

import { mixHex, parseColor } from '../utils/color';
import {
  composite,
  contrastRatio,
  luminance,
  MIN_TEXT_CONTRAST,
  toRgb,
  type Rgb,
} from '../utils/contrast';
import type { MaterialYouPalette } from '../utils/materialYou';
import type { AppTheme } from './palettes';

// Single import path for consumers: roles and their tokens come from one module.
export { M3_SHAPE, M3_STATE_LAYER, M3_TYPE_SCALE } from './tokens';

/** The complete role set. Also the test contract: no role may be omitted. */
export const MATERIAL3_ROLES = [
  'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer',
  'secondary', 'onSecondary', 'secondaryContainer', 'onSecondaryContainer',
  'tertiary', 'tertiaryContainer', 'onTertiaryContainer',
  'surface', 'surfaceContainer', 'surfaceContainerHigh', 'surfaceContainerLowest',
  'onSurface', 'onSurfaceVariant', 'outline', 'outlineVariant',
  'error', 'onError', 'errorContainer', 'onErrorContainer',
  'inverseSurface', 'inverseOnSurface',
] as const;

export type Material3Role = (typeof MATERIAL3_ROLES)[number];
/** Every role is an opaque #RRGGBB string - never rgba(), never a theme token name. */
export type Material3Roles = Record<Material3Role, string>;

const NAVY = '#0D1631';
const DARK_INK = '#1C2431';
const WHITE = '#FFFFFF';
const BLACK = '#000000';
const SEED_BLUE = '#3E8ED8';
const ZERO: Rgb = [0, 0, 0];
const MIN_ICON_CONTRAST = 3;
const MIN_DECORATIVE_CONTRAST = 1.3;
const ERROR_LIGHT = { value: '#B3261E', container: '#F9DEDC' } as const;
const ERROR_DARK = { value: '#F2B8B5', container: '#410E0B' } as const;

/** Strict #RRGGBB guard for untrusted palettes, tones and widget colours. */
export function isValidHex(color: unknown): color is string {
  return typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color);
}

function rgbFrom(color: string): Rgb | null {
  if (typeof color !== 'string') return null;
  const parsed = parseColor(color);
  if (!parsed || ![parsed.r, parsed.g, parsed.b].every(Number.isFinite)) return null;
  return [parsed.r, parsed.g, parsed.b];
}

/** Clamped, zero-padded hex conversion for composited/derived colours. */
export function rgbToHex(rgb: Rgb): string {
  const channel = (value: number) =>
    Math.round(Math.min(255, Math.max(0, Number.isFinite(value) ? value : 0)))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(rgb[0])}${channel(rgb[1])}${channel(rgb[2])}`.toUpperCase();
}

/** Accepts #RRGGBB, #RRGGBBAA and rgb()/rgba(); falls back when unparseable. */
function toHex(color: unknown, fallback: string): string {
  const rgb = typeof color === 'string' ? rgbFrom(color) : null;
  return rgb ? rgbToHex(rgb) : fallback;
}

/** WCAG 2.x contrast ratio. Returns 0 for unparseable input instead of throwing. */
export function wcagContrast(a: string, b: string): number {
  const x = typeof a === 'string' ? rgbFrom(a) : null;
  const y = typeof b === 'string' ? rgbFrom(b) : null;
  return x && y ? contrastRatio(x, y) : 0;
}

/** Normal-size body text minimum (WCAG AA). */
export function meetsContrast(a: string, b: string, minimum = MIN_TEXT_CONTRAST): boolean {
  return wcagContrast(a, b) >= minimum;
}

/**
 * Highest-contrast ink for a fill, preferring MU's navy over pure black when
 * both pass. Because white always clears 4.5 against any opaque colour's
 * complement, every on* role produced below is AA-legible by construction.
 */
function onColor(background: string): string {
  let best = DARK_INK;
  let score = -1;
  for (const candidate of [DARK_INK, WHITE, BLACK]) {
    const next = wcagContrast(candidate, background);
    if (next > score) {
      score = next;
      best = candidate;
    }
  }
  return best;
}

/** Fade an ink toward its surface only as far as `minimum` allows. */
function readableInk(
  ink: string,
  surfaces: readonly string[],
  amount: number,
  minimum = MIN_TEXT_CONTRAST,
): string {
  const background = surfaces[0];
  if (!background) return ink;
  let step = Math.min(1, Math.max(0, amount));
  let candidate = mixHex(ink, background, step);
  const worst = (color: string) => Math.min(...surfaces.map((surface) => wcagContrast(color, surface)));
  for (let i = 0; i < 24 && worst(candidate) < minimum && step > 0; i++) {
    step = Math.max(0, step - 0.05);
    candidate = mixHex(ink, background, step);
  }
  return candidate;
}

/**
 * Move an RGB colour to the closest achievable relative luminance by mixing
 * toward black or white. Contrast depends only on luminance, so matching it
 * preserves the colour's contrast against every background.
 */
function matchLuminance(base: string, target: number): string {
  const current = luminance(rgbFrom(base) ?? ZERO);
  if (Math.abs(current - target) < 1e-6) return base;
  const toward = current > target ? BLACK : WHITE;
  let lo = 0;
  let hi = 1;
  let best = base;
  let bestDelta = Math.abs(current - target);
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    const candidate = mixHex(base, toward, mid);
    const next = luminance(rgbFrom(candidate) ?? ZERO);
    const delta = Math.abs(next - target);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = candidate;
    }
    // Monotonic in t: binary search for the closest achievable 8-bit shade.
    if (current > target ? next < target : next > target) hi = mid;
    else lo = mid;
  }
  return best;
}

/**
 * M3 hue harmonization: shift a brand/accent colour toward `primary` while
 * keeping its relative luminance (and therefore its WCAG contrast) intact.
 * Default `amount = 1` is a pure projection and is idempotent; a smaller amount
 * interpolates for a softer nudge. Invalid hex input is returned untouched.
 */
export function harmonize(color: string, primary: string, amount = 1): string {
  if (!isValidHex(color)) return typeof color === 'string' ? color : '';
  if (!isValidHex(primary)) return color;
  const k = Number.isFinite(amount) ? Math.min(1, Math.max(0, amount)) : 1;
  if (k === 0) return color;
  const shifted = matchLuminance(primary, luminance(rgbFrom(color) ?? ZERO));
  return k === 1 ? shifted : matchLuminance(mixHex(color, shifted, k), luminance(rgbFrom(color) ?? ZERO));
}

function errorRoles(isLight: boolean): Pick<Material3Roles, 'error' | 'onError' | 'errorContainer' | 'onErrorContainer'> {
  const pair = isLight ? ERROR_LIGHT : ERROR_DARK;
  return {
    error: pair.value,
    onError: onColor(pair.value),
    errorContainer: pair.container,
    onErrorContainer: onColor(pair.container),
  };
}

const PALETTE_KEYS = [
  'system_accent1', 'system_accent2', 'system_accent3', 'system_neutral1', 'system_neutral2',
] as const;

/** Structural validation of an untrusted wallpaper palette (5 x 13 #RRGGBB shades). */
function isWallpaperPalette(value: unknown): value is MaterialYouPalette {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return PALETTE_KEYS.every((key) => {
    const shades = record[key];
    return Array.isArray(shades) && shades.length === 13 && (shades as unknown[]).every(isValidHex);
  });
}

/** Safe tone lookup: Material You shades are ordered lightest (0) -> darkest (12). */
function tone(shades: readonly string[], index: number, fallback: string): string {
  const value = shades[index];
  return isValidHex(value) ? value : fallback;
}

/**
 * Roles for an Android 12+ wallpaper palette. Returns null when the palette is
 * null, malformed or has a bad shade; callers then use the static fallback.
 * Tone choices follow M3: accent tone 40/80 for primary, 95/20 for containers,
 * neutral 99/10 for surface, with inks chosen by measured contrast.
 */
export function material3RolesFromWallpaper(
  palette: MaterialYouPalette | null | undefined,
  isLight: boolean,
): Material3Roles | null {
  if (!isWallpaperPalette(palette)) return null;
  const a1 = palette.system_accent1;
  const a2 = palette.system_accent2;
  const a3 = palette.system_accent3;
  const n1 = palette.system_neutral1;
  const pick = (shades: readonly string[], lightIndex: number, darkIndex: number, fallback: string) =>
    tone(shades, isLight ? lightIndex : darkIndex, fallback);

  const primary = pick(a1, 8, 4, isLight ? '#1A4D9E' : '#92B8FF');
  const primaryContainer = pick(a1, 2, 10, isLight ? '#D3E3FF' : '#0C2A62');
  const secondary = pick(a2, 8, 4, isLight ? '#1A5C6E' : '#92C8D8');
  const secondaryContainer = pick(a2, 2, 10, isLight ? '#D3EDF2' : '#0C2C38');
  const tertiary = pick(a3, 8, 4, isLight ? '#6B3F86' : '#D8B4EC');
  const tertiaryContainer = pick(a3, 2, 10, isLight ? '#F0E0F7' : '#351A46');
  const surface = pick(n1, 1, 11, isLight ? '#F9FAFF' : '#0F172B');
  const surfaceContainerLowest = pick(n1, 0, 12, isLight ? WHITE : '#050A16');
  const surfaceContainer = pick(n1, 2, 10, isLight ? '#EFF1F8' : '#1B243B');
  const surfaceContainerHigh = pick(n1, 3, 9, isLight ? '#E1E4EE' : '#2F3A55');
  const inverseSurface = pick(n1, 11, 1, isLight ? '#0F172B' : '#F9FAFF');
  const surfaces = [surface, surfaceContainerLowest, surfaceContainer, surfaceContainerHigh];
  const onSurface = readableInk(onColor(surfaceContainerHigh), surfaces, 0);

  return {
    primary,
    onPrimary: onColor(primary),
    primaryContainer,
    onPrimaryContainer: onColor(primaryContainer),
    secondary,
    onSecondary: onColor(secondary),
    secondaryContainer,
    onSecondaryContainer: onColor(secondaryContainer),
    tertiary,
    tertiaryContainer,
    onTertiaryContainer: onColor(tertiaryContainer),
    surface,
    surfaceContainer,
    surfaceContainerHigh,
    surfaceContainerLowest,
    onSurface,
    onSurfaceVariant: readableInk(onSurface, surfaces, 0.2),
    outline: readableInk(onSurface, surfaces, 0.42, MIN_ICON_CONTRAST),
    outlineVariant: readableInk(onSurface, surfaces, 0.62, MIN_DECORATIVE_CONTRAST),
    ...errorRoles(isLight),
    inverseSurface,
    inverseOnSurface: onColor(inverseSurface),
  };
}

/**
 * Static fallback roles for the existing MU theme. Solid card fills come from
 * compositing the theme's cardBg over its gradient mid-stop, then anchoring on
 * MU navy (dark) or white (light). Accent and both remaining gradient stops
 * supply primary/secondary/tertiary so the palette still feels like MU Weather.
 */
export function material3RolesFromTheme(theme: AppTheme | null | undefined): Material3Roles {
  const source = theme && typeof theme === 'object' ? theme : null;
  const isLight = source?.isLight === true;
  const stops = source && Array.isArray(source.gradient) ? source.gradient : [];
  const g0 = toHex(stops[0], isLight ? '#F7F8FA' : NAVY);
  const g1 = toHex(stops[1], isLight ? '#EFF1F4' : '#1C2B54');
  const g2 = toHex(stops[2], isLight ? '#D9CEB9' : SEED_BLUE);
  const accent = toHex(source?.accent, g2);
  const cardFill = typeof source?.cardBg === 'string' ? parseColor(source.cardBg) : null;
  const base = cardFill ? rgbToHex(composite(cardFill, toRgb(g1))) : g1;

  const surface = mixHex(base, isLight ? WHITE : NAVY, isLight ? 0.72 : 0.78);
  const surfaceContainerLowest = mixHex(surface, isLight ? WHITE : NAVY, 0.45);
  const surfaceContainer = mixHex(surface, isLight ? WHITE : '#273A5C', isLight ? 0.22 : 0.12);
  const surfaceContainerHigh = mixHex(surface, isLight ? DARK_INK : WHITE, isLight ? 0.05 : 0.1);
  const surfaces = [surface, surfaceContainerLowest, surfaceContainer, surfaceContainerHigh];
  const onSurface = readableInk(onColor(surfaceContainerHigh), surfaces, 0);

  const primary = accent;
  const primaryContainer = mixHex(primary, surface, isLight ? 0.72 : 0.68);
  const secondary = mixHex(g2, primary, 0.38);
  const secondaryContainer = mixHex(secondary, surface, isLight ? 0.72 : 0.68);
  const tertiary = mixHex(g0, primary, 0.42);
  const tertiaryContainer = mixHex(tertiary, surface, isLight ? 0.72 : 0.68);
  const inverseSurface = mixHex(g0, isLight ? NAVY : WHITE, isLight ? 0.55 : 0.2);

  return {
    primary,
    onPrimary: onColor(primary),
    primaryContainer,
    onPrimaryContainer: onColor(primaryContainer),
    secondary,
    onSecondary: onColor(secondary),
    secondaryContainer,
    onSecondaryContainer: onColor(secondaryContainer),
    tertiary,
    tertiaryContainer,
    onTertiaryContainer: onColor(tertiaryContainer),
    surface,
    surfaceContainer,
    surfaceContainerHigh,
    surfaceContainerLowest,
    onSurface,
    onSurfaceVariant: readableInk(onSurface, surfaces, 0.2),
    outline: readableInk(onSurface, surfaces, 0.42, MIN_ICON_CONTRAST),
    outlineVariant: readableInk(onSurface, surfaces, 0.62, MIN_DECORATIVE_CONTRAST),
    ...errorRoles(isLight),
    inverseSurface,
    inverseOnSurface: onColor(inverseSurface),
  };
}

/**
 * Single entry point for callers. A valid wallpaper palette wins; null, partial
 * or malformed palettes fall back to roles derived from the current AppTheme.
 * `isLightOverride` is optional (useful when the theme has not been rebuilt yet).
 */
export function buildMaterial3Roles(
  theme?: AppTheme | null,
  palette?: MaterialYouPalette | null,
  isLightOverride?: boolean,
): Material3Roles {
  const isLight = typeof isLightOverride === 'boolean' ? isLightOverride : theme?.isLight === true;
  return material3RolesFromWallpaper(palette, isLight) ?? material3RolesFromTheme(theme);
}
