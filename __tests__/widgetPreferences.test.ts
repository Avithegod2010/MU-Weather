/// <reference types="jest" />
// Both modules import AsyncStorage at module scope; none of these tests touch
// the storage functions, but the stub keeps the module graph headless-safe.
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined) },
}));

import {
  coerceWidgetName,
  DEFAULT_WIDGET_PREFERENCES,
  getWidgetPreferences,
  MAX_WIDGET_ENTRIES,
  normalizeAccent,
  normalizeCity,
  normalizeDuration,
  normalizeMetrics,
  normalizePreferencesStore,
  normalizeTransparency,
  normalizeWidgetPreferences,
  WIDGET_METRICS,
  WIDGET_NAMES,
  withWidgetPreferences,
  withoutWidgetPreferences,
} from '../utils/widgetPreferences';
import {
  parseWallpaperStops,
  resolveWidgetPalette,
  widgetGradient,
  widgetPaletteForAccent,
  widgetPaletteForStops,
  widgetSurfaceColor,
} from '../utils/widgetPalette';

describe('widget preference normalizers', () => {
  it('keeps dynamic and valid hex accents, rejects everything else', () => {
    expect(normalizeAccent('dynamic')).toBe('dynamic');
    expect(normalizeAccent('#3e8ed8')).toBe('#3E8ED8');
    expect(normalizeAccent('red')).toBe('dynamic');
    expect(normalizeAccent('#12345')).toBe('dynamic');
    expect(normalizeAccent(42)).toBe('dynamic');
    expect(normalizeAccent(null)).toBe('dynamic');
  });

  it('clamps transparency to an integer 0..100 and rejects non-numbers', () => {
    expect(normalizeTransparency(-4)).toBe(0);
    expect(normalizeTransparency(120)).toBe(100);
    expect(normalizeTransparency(50.6)).toBe(51);
    expect(normalizeTransparency(Number.NaN)).toBe(0);
    expect(normalizeTransparency('25')).toBe(0);
  });

  it('allowlists, dedupes and preserves the order of metrics', () => {
    expect(normalizeMetrics(['uv', 'rain', 'uv', 'bogus', 4])).toEqual(['uv', 'rain']);
    expect(normalizeMetrics([])).toEqual([]);
    expect(normalizeMetrics(null)).toEqual([...DEFAULT_WIDGET_PREFERENCES.metrics]);
    expect(normalizeMetrics([...WIDGET_METRICS])).toEqual([...WIDGET_METRICS]);
  });

  it('normalizes duration and city ids', () => {
    expect(normalizeDuration('long')).toBe('long');
    expect(normalizeDuration('week')).toBe('short');
    expect(normalizeCity(' paris ')).toBe('paris');
    expect(normalizeCity('   ')).toBeNull();
    expect(normalizeCity('x'.repeat(129))).toBeNull();
  });

  it('degrades a corrupt per-widget record to defaults', () => {
    expect(normalizeWidgetPreferences('garbage')).toEqual(DEFAULT_WIDGET_PREFERENCES);
    expect(normalizeWidgetPreferences([])).toEqual(DEFAULT_WIDGET_PREFERENCES);
    expect(
      normalizeWidgetPreferences({ accent: '#00FF00', transparency: 25, metrics: ['aqi'], unknown: true }),
    ).toEqual({
      city: null,
      accent: '#00FF00',
      transparency: 25,
      metrics: ['aqi'],
      duration: 'short',
    });
  });

  it('drops unknown widget names and caps stored entries', () => {
    expect(normalizePreferencesStore(null)).toEqual({});
    expect(normalizePreferencesStore(['MUWeatherWidget'])).toEqual({});
    expect(normalizePreferencesStore({ EvilWidget: { accent: '#FF0000' } })).toEqual({});
    expect(Object.keys(normalizePreferencesStore({ [WIDGET_NAMES[0]]: {} }))).toEqual([WIDGET_NAMES[0]]);
    const many: Record<string, unknown> = {};
    for (const name of WIDGET_NAMES) many[name] = { transparency: 10 };
    for (let i = 0; i < MAX_WIDGET_ENTRIES + 4; i += 1) many[`Unknown${i}`] = {};
    expect(Object.keys(normalizePreferencesStore(many))).toHaveLength(WIDGET_NAMES.length);
  });

  it('updates and removes one entry without mutating the input', () => {
    const original = normalizePreferencesStore({ MUWeatherWidget: { accent: 'dynamic' } });
    const before = JSON.stringify(original);
    const updated = withWidgetPreferences(original, 'MUWeatherWidget', { transparency: 40 });
    expect(getWidgetPreferences(updated, 'MUWeatherWidget').transparency).toBe(40);
    expect(JSON.stringify(original)).toBe(before);
    expect(getWidgetPreferences(updated, 'MUWeatherWidgetSun')).toEqual(DEFAULT_WIDGET_PREFERENCES);
    expect(withoutWidgetPreferences(updated, 'MUWeatherWidget')).toEqual({});
  });

  it('coerces unknown native widget names to the plain widget', () => {
    expect(coerceWidgetName('MUWeatherWidgetCity')).toBe('MUWeatherWidgetCity');
    expect(coerceWidgetName('SomethingElse')).toBe(WIDGET_NAMES[0]);
    expect(coerceWidgetName(undefined)).toBe(WIDGET_NAMES[0]);
  });
});

describe('widget colour helpers', () => {
  it('emits rgba literals only for transparent colors', () => {
    expect(widgetSurfaceColor('#112233', 0)).toBe('#112233');
    expect(widgetSurfaceColor('#112233', 100)).toBe('rgba(17, 34, 51, 0)');
    expect(widgetSurfaceColor('#112233', 50)).toBe('rgba(17, 34, 51, 0.5)');
    expect(widgetSurfaceColor('#112233', Number.NaN)).toBe('#112233');
    expect(widgetGradient({ bgFrom: '#000000', bgTo: '#FFFFFF' }, 25)).toEqual({
      from: 'rgba(0, 0, 0, 0.75)',
      to: 'rgba(255, 255, 255, 0.75)',
      orientation: 'TOP_BOTTOM',
    });
  });

  it('derives a legible palette from an accent', () => {
    const light = widgetPaletteForAccent('#FFFFFF', true);
    const dark = widgetPaletteForAccent('#000000', false);
    expect(light.text).not.toBe(light.bgFrom);
    expect(dark.text).not.toBe(dark.bgFrom);
    expect(widgetPaletteForAccent('not-a-colour', false).bgFrom).toBe('#13224A');
  });

  it('rejects malformed wallpaper JSON and builds both modes from valid tones', () => {
    expect(parseWallpaperStops(null)).toBeNull();
    expect(parseWallpaperStops('{')).toBeNull();
    expect(parseWallpaperStops('{"bgFrom":"red","bgTo":"#FFFFFF"}')).toBeNull();
    const stops = parseWallpaperStops('{"bgFrom":"#123456","bgTo":"#ABCDEF"}');
    expect(stops).toEqual({ bgFrom: '#123456', bgTo: '#ABCDEF' });
    if (!stops) throw new Error('expected parsed stops');
    expect(widgetPaletteForStops(stops, true).text).toBe('#14213F');
    expect(widgetPaletteForStops(stops, false).text).toBe('#FFFFFF');
  });

  it('prefers an explicit accent, then wallpaper, then theme', () => {
    const stops = parseWallpaperStops('{"bgFrom":"#123456","bgTo":"#ABCDEF"}');
    if (!stops) throw new Error('expected parsed stops');
    const wallpaper = widgetPaletteForStops(stops, false);
    const themed = resolveWidgetPalette({
      themeKey: 'midnight',
      isLight: false,
      accent: 'dynamic',
      wallpaper: null,
    });
    expect(
      resolveWidgetPalette({
        themeKey: 'midnight',
        isLight: false,
        accent: '#FF0000',
        wallpaper,
      }).bgFrom,
    ).not.toEqual(themed.bgFrom);
    expect(
      resolveWidgetPalette({ themeKey: 'midnight', isLight: false, accent: 'dynamic', wallpaper }),
    ).toEqual(wallpaper);
    expect(
      resolveWidgetPalette({ themeKey: 'midnight', isLight: false, accent: 'dynamic', wallpaper: null }),
    ).toEqual(themed);
  });
});
