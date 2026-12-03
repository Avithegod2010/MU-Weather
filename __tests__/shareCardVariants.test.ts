/// <reference types="jest" />
import { buildShareSnapshot, resolveShareInk, sanitizeCityName, stripLocationFields } from '../utils/shareCardVariants';
import type { AppTheme } from '../theme/palettes';
import type { WeatherBundle } from '../api/types';
import { MIN_TEXT_CONTRAST, composite, contrastRatio, toRgb } from '../utils/contrast';
import { parseColor } from '../utils/color';

const theme = (gradient: readonly [string, string, string], isLight: boolean): AppTheme => ({
  gradient,
  isLight,
  styleMode: 'material',
  textPrimary: isLight ? '#1C2431' : '#FFFFFF',
  textSecondary: '#888888',
  textTertiary: '#AAAAAA',
  cardBg: '#FFFFFF',
  cardBorder: '#DDDDDD',
  chipBg: '#EEEEEE',
  trackColor: '#CCCCCC',
  accent: '#3E8ED8',
  blurIntensity: 0,
  blurTint: isLight ? 'light' : 'dark',
});

// Extra lat/lon-like fields simulate a bundle from a provider or a hand-edited cache.
const bundle = {
  location: {
    id: 'london-51',
    name: 'London 51.5074,-0.1278',
    latitude: 51.5074,
    longitude: -0.1278,
    country: 'United Kingdom',
    admin1: 'England',
  },
  timezone: 'Europe/London',
  utcOffsetSeconds: 0,
  current: {
    temperature: 18,
    apparentTemperature: 15,
    humidity: 71,
    isDay: true,
    weatherCode: 3,
    windSpeed: 12,
    windDirection: 240,
    windGusts: 24,
    precipitation: 0,
    pressure: 1012,
    pressureTrend: -1,
    dewPoint: 12,
    visibility: 10000,
    latitude: 51.5074,
    longitude: -0.1278,
  },
  hourly: [{ time: '2026-12-03T12:00', temperature: 18, weatherCode: 3, isDay: true, isNow: true, uvIndex: 2 }],
  daily: [
    {
      date: '2026-12-03',
      weatherCode: 3,
      tMax: 20,
      tMin: 11,
      uvIndexMax: 3,
      precipProbabilityMax: 10,
      precipSum: 0.4,
    },
  ],
  aqi: { usAqi: 42, euAqi: 31, pm2_5: 9, pm10: 15 },
} as unknown as WeatherBundle;

const DARK_SKY: readonly [string, string, string] = ['#0D1631', '#1C2B54', '#33477B'];
const LIGHT_SKY: readonly [string, string, string] = ['#FCD08A', '#FFFFFF', '#DCE7F2'];

describe('share card privacy', () => {
  it('hides the city by default and never copies coordinates or personal fields', () => {
    const snapshot = buildShareSnapshot(bundle);
    expect(snapshot.city).toBeNull();
    const json = JSON.stringify(snapshot);
    expect(json).not.toContain('latitude');
    expect(json).not.toContain('longitude');
    expect(json).not.toContain('51.5074');
    expect(json).not.toContain('Europe/London');
    expect(json).not.toContain('london-51');
    expect(json).not.toContain('United Kingdom');
  });

  it('includes only a sanitised city name when the user opts in', () => {
    expect(buildShareSnapshot(bundle, true).city).toBe('London');
    expect(sanitizeCityName('51.5074, -0.1278')).toBeNull();
    expect(sanitizeCityName(null)).toBeNull();
  });

  it('strips lat/lon-like keys and coordinate strings, including nested ones', () => {
    const stripped = stripLocationFields({
      latitude: 51.5,
      location: { name: 'London' },
      current: { longitude: -0.12, coordinates: [1, 2], temperature: 18 },
      notes: 'near 51.5074,-0.1278',
    });
    expect(stripped).toEqual({
      current: { temperature: 18 },
      notes: 'near',
    });
  });

  it('scrubs coordinates injected into nested weather rows', () => {
    const injected = {
      ...bundle,
      current: { ...bundle.current, geo: { lat: 1, lon: 2 } },
      hourly: [{ ...bundle.hourly[0], latitude: 9 }],
    } as unknown as WeatherBundle;
    const json = JSON.stringify(buildShareSnapshot(injected, false));
    expect(json).not.toContain('geo');
    expect(json).not.toContain('latitude');
    expect(json).toContain('temperature');
  });
});

describe('share card ink', () => {
  const assertFourPointFive = (gradient: readonly string[], colors: string[], ink: string): void => {
    const inkColor = parseColor(ink);
    expect(inkColor).not.toBeNull();
    if (!inkColor) return;
    for (const color of colors) {
      const parsed = parseColor(color);
      expect(parsed).not.toBeNull();
      if (!parsed) continue;
      for (const stop of gradient) {
        const bare = toRgb(stop);
        const filled = composite({ ...inkColor, a: 0.12 }, bare); // same 12% ink fill as the card's chips
        expect(contrastRatio(composite(parsed, bare), bare)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST - 1e-9);
        expect(contrastRatio(composite(parsed, filled), filled)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST - 1e-9);
      }
    }
  };

  it("derives 'auto' from theme.isLight", () => {
    expect(resolveShareInk(theme(DARK_SKY, false), 'auto').ink).toBe('light');
    expect(resolveShareInk(theme(LIGHT_SKY, true), 'auto').ink).toBe('dark');
  });

  it('keeps the original sky when the theme ink already passes', () => {
    const dark = resolveShareInk(theme(DARK_SKY, false), 'auto');
    expect(dark.gradient).toEqual([...DARK_SKY]);
    assertFourPointFive(DARK_SKY, [dark.primary, dark.secondary, dark.tertiary], '#FFFFFF');
    expect(dark.worstContrast).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);

    const light = resolveShareInk(theme(LIGHT_SKY, true), 'auto');
    expect(light.gradient).toEqual([...LIGHT_SKY]);
    assertFourPointFive(LIGHT_SKY, [light.primary, light.secondary, light.tertiary], '#1C2431');
  });

  it('honours a forced ink even on the wrong sky, adding a scrim for AA contrast', () => {
    const forcedLight = resolveShareInk(theme(LIGHT_SKY, true), 'light');
    expect(forcedLight.ink).toBe('light');
    expect(forcedLight.gradient[1]).not.toBe(LIGHT_SKY[1]);
    assertFourPointFive(forcedLight.gradient, [forcedLight.primary, forcedLight.secondary, forcedLight.tertiary], '#FFFFFF');

    const forcedDark = resolveShareInk(theme(DARK_SKY, false), 'dark');
    expect(forcedDark.ink).toBe('dark');
    expect(forcedDark.gradient[1]).not.toBe(DARK_SKY[1]);
    assertFourPointFive(forcedDark.gradient, [forcedDark.primary, forcedDark.secondary, forcedDark.tertiary], '#1C2431');
  });
});
