/// <reference types="jest" />
// The helpers are pure; stub the native filesystem and native-module registry
// so the module can be imported without a running app.
jest.mock('expo-file-system', () => {
  const writes: Array<{ name: string; text: string }> = [];
  const moves: Array<{ from: string; to: string }> = [];
  class MockDirectory {
    create(): void { /* no-op */ }
  }
  class MockFile {
    readonly name: string;
    readonly uri: string;
    constructor(_base: unknown, name: string) {
      this.name = name;
      this.uri = `file:///docs/mu-weather/${name}`;
    }
    write(text: string): void {
      writes.push({ name: this.name, text });
    }
    moveSync(target: MockFile): void {
      moves.push({ from: this.name, to: target.name });
    }
  }
  return {
    Directory: MockDirectory,
    File: MockFile,
    Paths: { document: '/docs' },
    __writes: writes,
    __moves: moves,
  };
});
jest.mock('react-native', () => ({ NativeModules: {} }));

import {
  QUICK_SETTINGS_TILE_TTL_MS,
  buildQuickSettingsPayload,
  conditionLabel,
  formatTileTemperature,
  refreshQuickSettingsTile,
  tileStateFor,
  writeQuickSettingsPayload,
} from '../utils/quickSettingsTile';
import type { QuickSettingsWeather } from '../utils/quickSettingsTile';

const FILE_SYSTEM = jest.requireMock('expo-file-system') as {
  __writes: Array<{ name: string; text: string }>;
  __moves: Array<{ from: string; to: string }>;
};
const RN = jest.requireMock('react-native') as { NativeModules: Record<string, unknown> };

const base: QuickSettingsWeather = {
  fetchedAt: 10_000,
  location: { name: 'London' },
  current: { temperature: 18, weatherCode: 0, precipitation: 0 },
};

beforeEach(() => {
  FILE_SYSTEM.__writes.length = 0;
  FILE_SYSTEM.__moves.length = 0;
  delete RN.NativeModules.MUQuickSettingsTile;
});

describe('tileStateFor', () => {
  it('is inactive for benign, fresh weather', () => {
    expect(tileStateFor({
      temperature: 18, weatherCode: 0, precipitation: 0, ageMs: 60_000,
    })).toBe('inactive');
  });

  it('is active for rain, storms, freezing and hot conditions', () => {
    expect(tileStateFor({
      temperature: 18, weatherCode: 63, precipitation: 1.2, ageMs: 60_000,
    })).toBe('active');
    expect(tileStateFor({
      temperature: 18, weatherCode: 95, precipitation: 0, ageMs: 60_000,
    })).toBe('active');
    expect(tileStateFor({
      temperature: -1, weatherCode: 0, precipitation: 0, ageMs: 60_000,
    })).toBe('active');
    expect(tileStateFor({
      temperature: 31, weatherCode: 0, precipitation: 0, ageMs: 60_000,
    })).toBe('active');
  });

  it('is unavailable outside the 3 h TTL or with invalid data', () => {
    expect(tileStateFor({
      temperature: 18, weatherCode: 0, ageMs: QUICK_SETTINGS_TILE_TTL_MS + 1,
    })).toBe('unavailable');
    expect(tileStateFor({
      temperature: 18, weatherCode: 0, ageMs: -6 * 60_000,
    })).toBe('unavailable');
    expect(tileStateFor({
      temperature: 18, weatherCode: 0, ageMs: Number.NaN,
    })).toBe('unavailable');
    expect(tileStateFor({
      temperature: Number.NaN, weatherCode: 0, ageMs: 0,
    })).toBe('unavailable');
  });
});

describe('buildQuickSettingsPayload', () => {
  it('uses the city, a short condition line and the observation epoch', () => {
    expect(buildQuickSettingsPayload(base, 10_000)).toEqual({
      label: 'London',
      subtitle: '18° · Clear',
      state: 'inactive',
      epochMs: 10_000,
    });
  });

  it('caps the label at 18 characters', () => {
    const payload = buildQuickSettingsPayload({
      ...base,
      location: { name: 'A very long city name here' },
    }, 10_000);
    expect(payload.label).toBe('A very long city n');
    expect(Array.from(payload.label)).toHaveLength(18);
  });

  it('formats Fahrenheit and degrades freshness with age', () => {
    expect(formatTileTemperature(0, 'fahrenheit')).toBe('32°');
    expect(buildQuickSettingsPayload({
      ...base,
      current: { temperature: 0, weatherCode: 0, precipitation: 0 },
    }, 10_000, { unit: 'fahrenheit' }).subtitle).toBe('32° · Clear');
    expect(buildQuickSettingsPayload(base, 10_000 + 4 * 60 * 60_000).state)
      .toBe('unavailable');
  });

  it('maps WMO groups to compact English words', () => {
    expect(conditionLabel(3)).toBe('Cloudy');
    expect(conditionLabel(48)).toBe('Fog');
    expect(conditionLabel(71)).toBe('Snow');
    expect(conditionLabel(99)).toBe('Storms');
  });

  it('never throws on a partial bundle', () => {
    const payload = buildQuickSettingsPayload({
      fetchedAt: Number.NaN,
      location: { name: null },
      current: { temperature: Number.NaN, weatherCode: Number.NaN },
    }, 10_000);
    expect(payload).toEqual({
      label: 'MU Weather',
      subtitle: 'Weather',
      state: 'unavailable',
      epochMs: 0,
    });
  });
});

describe('cache write', () => {
  it('writes a temp file then renames over the target atomically', async () => {
    const payload = buildQuickSettingsPayload(base, 10_000);
    await expect(writeQuickSettingsPayload(payload)).resolves.toBe(true);
    expect(FILE_SYSTEM.__writes).toHaveLength(1);
    expect(FILE_SYSTEM.__writes[0]?.name).toBe('qs-tile.json.tmp');
    expect(JSON.parse(FILE_SYSTEM.__writes[0]?.text ?? '{}')).toEqual(payload);
    expect(FILE_SYSTEM.__moves).toEqual([
      { from: 'qs-tile.json.tmp', to: 'qs-tile.json' },
    ]);
  });

  it('refreshes through the cache even when the optional bridge throws', async () => {
    RN.NativeModules.MUQuickSettingsTile = {
      requestListeningState: () => { throw new Error('no bridge'); },
    };
    await expect(refreshQuickSettingsTile(base)).resolves.toBe(true);
    expect(FILE_SYSTEM.__writes).toHaveLength(1);
  });
});
