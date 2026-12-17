/// <reference types="jest" />
import {
  MATERIAL3_ROLES,
  buildMaterial3Roles,
  harmonize,
  isValidHex,
  material3RolesFromTheme,
  material3RolesFromWallpaper,
  wcagContrast,
  type Material3Role,
  type Material3Roles,
} from '../theme/material3';
import { M3_SHAPE, M3_STATE_LAYER, M3_TYPE_SCALE, TYPE } from '../theme/tokens';
import { buildTheme, getPalette } from '../theme/palettes';
import type { MaterialYouPalette } from '../utils/materialYou';

const hex = /^#[0-9a-fA-F]{6}$/;

/** A 13-shade, lightest-first ramp. Tones mirror the Material You shade order. */
const shades = (values: readonly string[]): MaterialYouPalette['system_accent1'] =>
  [...values] as unknown as MaterialYouPalette['system_accent1'];

const WALLPAPER: MaterialYouPalette = {
  system_accent1: shades([
    '#FFFFFF', '#E8F0FF', '#D3E3FF', '#B7D3FF', '#92B8FF', '#6F9BEA', '#4E7FD4',
    '#2E63BB', '#1A4D9E', '#123B7E', '#0C2A62', '#071A47', '#020B22',
  ]),
  system_accent2: shades([
    '#FFFFFF', '#E4F6FA', '#C8EBF2', '#A7DCE8', '#7FC4D8', '#5AA7C1', '#3B89A6',
    '#286C88', '#1A546E', '#123F55', '#0C2C3E', '#071B29', '#020A12',
  ]),
  system_accent3: shades([
    '#FFFFFF', '#FAEAFE', '#F1D8F9', '#E4BBF1', '#D0A0E5', '#B682D3', '#9967BE',
    '#7C50A4', '#633D8A', '#4C2E70', '#372256', '#24143D', '#100922',
  ]),
  system_neutral1: shades([
    '#FFFFFF', '#F9FAFF', '#EFF1F8', '#E1E4EE', '#C5CADB', '#A6AEC5', '#838DA9',
    '#626E8B', '#455270', '#2F3A55', '#1B243B', '#0F172B', '#050A16',
  ]),
  system_neutral2: shades([
    '#FFFFFF', '#F8F9FE', '#ECEDF6', '#E0E2ED', '#C3C8DC', '#A3ABC4', '#7F8AA7',
    '#5E6A88', '#42506E', '#2D3853', '#19223A', '#0E162A', '#050915',
  ]),
};

const ROLE_KEYS = [...MATERIAL3_ROLES].sort();

function expectComplete(roles: Material3Roles): void {
  expect(Object.keys(roles).sort()).toEqual(ROLE_KEYS);
  for (const role of MATERIAL3_ROLES) expect(roles[role]).toMatch(hex);
}

/** Every ink/fill pair that M3 promises at AA for normal-size text. */
const LEGIBLE_PAIRS: ReadonlyArray<readonly [Material3Role, Material3Role, string]> = [
  ['onPrimary', 'primary', 'onPrimary/primary'],
  ['onPrimaryContainer', 'primaryContainer', 'onPrimaryContainer/primaryContainer'],
  ['onSecondary', 'secondary', 'onSecondary/secondary'],
  ['onSecondaryContainer', 'secondaryContainer', 'onSecondaryContainer/secondaryContainer'],
  ['onTertiaryContainer', 'tertiaryContainer', 'onTertiaryContainer/tertiaryContainer'],
  ['onSurface', 'surface', 'onSurface/surface'],
  ['onSurface', 'surfaceContainer', 'onSurface/container'],
  ['onSurface', 'surfaceContainerHigh', 'onSurface/high'],
  ['onSurface', 'surfaceContainerLowest', 'onSurface/lowest'],
  ['onSurfaceVariant', 'surface', 'onSurfaceVariant/surface'],
  ['onError', 'error', 'onError/error'],
  ['onErrorContainer', 'errorContainer', 'onErrorContainer/container'],
  ['inverseOnSurface', 'inverseSurface', 'inverseOnSurface/inverseSurface'],
];

function expectLegible(roles: Material3Roles): void {
  for (const [ink, fill, label] of LEGIBLE_PAIRS) {
    expect(wcagContrast(roles[ink], roles[fill])).toBeGreaterThanOrEqual(4.5);
  }
}

describe('material3RolesFromWallpaper', () => {
  it('produces every role with AA contrast in light mode', () => {
    const roles = material3RolesFromWallpaper(WALLPAPER, true);
    expect(roles).not.toBeNull();
    expectComplete(roles!);
    expectLegible(roles!);
    // Tone choices follow M3: primary tone 40, surface tone 99.
    expect(roles!.primary).toBe(WALLPAPER.system_accent1[8]);
    expect(roles!.surface).toBe(WALLPAPER.system_neutral1[1]);
  });

  it('produces every role with AA contrast in dark mode', () => {
    const roles = material3RolesFromWallpaper(WALLPAPER, false);
    expect(roles).not.toBeNull();
    expectComplete(roles!);
    expectLegible(roles!);
    expect(roles!.primary).toBe(WALLPAPER.system_accent1[4]);
    expect(roles!.surface).toBe(WALLPAPER.system_neutral1[11]);
  });

  it('fails closed on null, truncated or malformed palettes', () => {
    expect(material3RolesFromWallpaper(null, true)).toBeNull();
    expect(material3RolesFromWallpaper(undefined, false)).toBeNull();
    expect(material3RolesFromWallpaper({} as MaterialYouPalette, true)).toBeNull();
    const truncated = { ...WALLPAPER, system_accent1: WALLPAPER.system_accent1.slice(0, 12) };
    expect(material3RolesFromWallpaper(truncated as MaterialYouPalette, true)).toBeNull();
    const badShade = [...WALLPAPER.system_neutral1];
    badShade[4] = 'not-a-hex';
    expect(material3RolesFromWallpaper({ ...WALLPAPER, system_neutral1: shades(badShade) }, true)).toBeNull();
  });
});

describe('material3RolesFromTheme', () => {
  it('keeps the MU navy identity and every role in dark material mode', () => {
    const theme = buildTheme(getPalette('clear', false), 'material');
    const roles = material3RolesFromTheme(theme);
    expectComplete(roles);
    expectLegible(roles);
    expect(roles.primary).toBe(theme.accent);
    expect(wcagContrast('#FFFFFF', roles.surface)).toBeGreaterThan(7);
  });

  it('produces every role in light material and glass (rgba card) modes', () => {
    for (const mode of ['material', 'glass'] as const) {
      const theme = buildTheme(getPalette('snow', true), mode);
      const roles = material3RolesFromTheme(theme);
      expectComplete(roles);
      expectLegible(roles);
    }
  });

  it('handles null and corrupt themes with a usable navy fallback', () => {
    const roles = material3RolesFromTheme(null);
    expectComplete(roles);
    expectLegible(roles);
    const corrupt = buildTheme(getPalette('rain', false), 'material');
    const broken = {
      ...corrupt,
      gradient: ['oops', undefined, 7],
      cardBg: 'unparseable',
      accent: '',
    } as unknown as typeof corrupt;
    expectComplete(material3RolesFromTheme(broken));
    expectLegible(material3RolesFromTheme(broken));
  });
});

describe('buildMaterial3Roles', () => {
  it('prefers a valid wallpaper palette and falls back on null/invalid', () => {
    const theme = buildTheme(getPalette('rain', false), 'material');
    expect(buildMaterial3Roles(theme, WALLPAPER)).toEqual(material3RolesFromWallpaper(WALLPAPER, false));
    expect(buildMaterial3Roles(theme, null)).toEqual(material3RolesFromTheme(theme));
    expect(buildMaterial3Roles(theme, {} as MaterialYouPalette)).toEqual(material3RolesFromTheme(theme));
    expect(buildMaterial3Roles(undefined, null)).toEqual(material3RolesFromTheme(null));
  });

  it('honours an explicit light override', () => {
    const theme = buildTheme(getPalette('rain', false), 'material');
    expect(buildMaterial3Roles(theme, WALLPAPER, true)).toEqual(material3RolesFromWallpaper(WALLPAPER, true));
  });
});

describe('contrast + harmonize helpers', () => {
  it('guards invalid hex and reports zero contrast rather than throwing', () => {
    expect(isValidHex('#3E8ED8')).toBe(true);
    expect(isValidHex('#3e8ed')).toBe(false);
    expect(isValidHex(null)).toBe(false);
    expect(wcagContrast('nope', '#FFFFFF')).toBe(0);
  });

  it('is idempotent at full strength and preserves contrast against light and dark fills', () => {
    const source = '#B3261E';
    const primary = '#3E8ED8';
    const once = harmonize(source, primary);
    expect(isValidHex(once)).toBe(true);
    expect(harmonize(once, primary)).toBe(once);
    // 8-bit quantisation of the derived shade leaves a tiny contrast delta;
    // it must stay below the 0.05 reporting granularity of WCAG contrast.
    for (const background of ['#FFFFFF', '#1C2431', '#F9FAFF']) {
      const before = wcagContrast(source, background);
      const after = wcagContrast(once, background);
      expect(Math.abs(after - before)).toBeLessThan(0.05);
    }
  });

  it('leaves colours untouched for invalid input, zero amount or invalid primary', () => {
    expect(harmonize('bad', '#3E8ED8')).toBe('bad');
    expect(harmonize('#123456', 'bad')).toBe('#123456');
    expect(harmonize('#123456', '#3E8ED8', 0)).toBe('#123456');
  });
});

describe('material tokens', () => {
  it('uses the requested shape, state and five-role type scales', () => {
    expect(M3_SHAPE).toEqual({ xs: 4, sm: 8, md: 12, lg: 16, xl: 28 });
    expect(M3_STATE_LAYER.hover).toBe(0.08);
    expect(Object.keys(M3_TYPE_SCALE).sort()).toEqual(['body', 'display', 'headline', 'label', 'title']);
    expect(M3_TYPE_SCALE.label.fontSize).toBe(TYPE.eyebrow);
    expect(M3_TYPE_SCALE.body.fontSize).toBe(TYPE.bodyLarge);
    expect(M3_TYPE_SCALE.title.fontSize).toBe(TYPE.title);
    expect(M3_TYPE_SCALE.headline.fontSize).toBe(TYPE.chapter);
  });
});
