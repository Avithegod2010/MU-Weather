/// <reference types="jest" />
// debugBundle imports AsyncStorage and expo-file-system at module scope; stub
// both so the report can be built without native modules or real files.
jest.mock('@react-native-async-storage/async-storage', () => {
  const data = new Map<string, string>();
  return {
    __esModule: true,
    __data: data,
    default: {
      getItem: jest.fn(async (key: string) => data.get(key) ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        data.set(key, value);
      }),
    },
  };
});

jest.mock('expo-file-system', () => {
  const writes: Array<{ name: string; text: string }> = [];
  class MockFile {
    readonly uri: string;
    private readonly name: string;
    constructor(_base: unknown, name: string) {
      this.name = name;
      this.uri = `file:///cache/${name}`;
    }
    write(text: string): void {
      writes.push({ name: this.name, text });
    }
  }
  return { File: MockFile, Paths: { cache: '/cache' }, __writes: writes };
});

import { buildDiagnosticsReport, writeDiagnosticsReport } from '../utils/debugBundle';

const storage = jest.requireMock('@react-native-async-storage/async-storage') as {
  __data: Map<string, string>;
};
const fileSystem = jest.requireMock('expo-file-system') as {
  __writes: Array<{ name: string; text: string }>;
};
const store = storage.__data;

const CITY = 'Kensington';
const WIDGET_CITY = 'Riverton';
const WEATHER_KEY = '@mu_weather/last_weather_v1';
const WIDGET_CITIES_KEY = '@mu_weather/widget_cities_v1';
const UPDATE_KEY = '@mu_weather/update_check_v1';

function seedStorage(): void {
  store.set(
    WEATHER_KEY,
    JSON.stringify({
      location: {
        id: 'kensington',
        name: CITY,
        latitude: 51.512,
        longitude: -0.128,
        countryCode: 'GB',
      },
      current: { temperature: 12 },
      hourly: [],
      daily: [],
      fetchedAt: Date.now() - 12 * 60 * 1000 - 500,
    }),
  );
  store.set(
    WIDGET_CITIES_KEY,
    JSON.stringify([
      {
        widgetId: 1,
        city: { id: 'riverton', name: WIDGET_CITY, latitude: 40.1, longitude: -111.2 },
      },
    ]),
  );
  store.set(UPDATE_KEY, JSON.stringify({ at: Date.now() - 3 * 60 * 60 * 1000 }));
}

beforeEach(() => {
  store.clear();
  fileSystem.__writes.length = 0;
  seedStorage();
});

describe('buildDiagnosticsReport privacy', () => {
  it('omits every location-identifying value by default', async () => {
    const report = await buildDiagnosticsReport();

    expect(report).toContain('location: omitted (privacy)');
    expect(report).toContain('widget cities: 1 configured');
    expect(report).not.toContain(CITY);
    expect(report).not.toContain(WIDGET_CITY);
    expect(report).not.toContain('51.51');
    expect(report).not.toContain('-0.13');
    // The old full-mode line listing city names must be gone (count-only now).
    expect(report).not.toMatch(/^cities:/m);
  });

  it('includes the rounded city and widget names only on explicit opt-in', async () => {
    const report = await buildDiagnosticsReport({ includeLocation: true });

    expect(report).toContain('location: included');
    expect(report).toContain(`city: ${CITY}`);
    expect(report).toContain('51.51, -0.13');
    expect(report).toContain(WIDGET_CITY);
    expect(report).not.toContain('location: omitted (privacy)');
  });
});

describe('buildDiagnosticsReport providers', () => {
  it('reports cached success ages for Open-Meteo and GitHub Releases', async () => {
    const report = await buildDiagnosticsReport();

    expect(report).toContain('[providers]');
    expect(report).toMatch(/Open-Meteo: last success \d+ min ago/);
    expect(report).toMatch(/GitHub Releases: last success \d+ h ago/);
    expect(report).toContain('MET Norway: no recorded success');
    expect(report).toContain('NWS: no recorded success');
    expect(report).toContain('Environment Canada: no recorded success');
    expect(report).toContain('MeteoAlarm: no recorded success');
    expect(report).toContain('NOAA SWPC: no recorded success');
    expect(report).toMatch(/CAMS ENSEMBLE: no recorded success/);
    expect(report).toMatch(/RainViewer: no recorded success/);
    // No request URLs, let alone URLs carrying coordinates.
    expect(report).not.toContain('http');
  });

  it('survives malformed persisted JSON without throwing', async () => {
    for (const key of [
      WEATHER_KEY,
      WIDGET_CITIES_KEY,
      UPDATE_KEY,
      '@mu_weather/ensemble_v1',
      '@mu_weather/aqi_history_v1',
      '@mu_weather/marine_v1',
      '@mu_weather/widget_radar_v1',
    ]) {
      store.set(key, '{not-json');
    }

    await expect(buildDiagnosticsReport()).resolves.toContain('[providers]');
    await expect(writeDiagnosticsReport()).resolves.toMatch(/^file:\/\/\/cache\/mu-weather-diagnostics-/);
  });
});

describe('writeDiagnosticsReport', () => {
  it('forwards the privacy option and keeps the dated cache file', async () => {
    const privateUri = await writeDiagnosticsReport();
    expect(privateUri).toMatch(/^file:\/\/\/cache\/mu-weather-diagnostics-\d{8}-\d{4}\.txt$/);
    expect(fileSystem.__writes).toHaveLength(1);
    expect(fileSystem.__writes[0].text).not.toContain(CITY);

    await writeDiagnosticsReport({ includeLocation: true });
    expect(fileSystem.__writes).toHaveLength(2);
    expect(fileSystem.__writes[1].text).toContain(`city: ${CITY}`);
  });
});
