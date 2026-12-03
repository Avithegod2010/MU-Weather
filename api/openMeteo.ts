import type {
  AirQualityResponse,
  AqiDayPeak,
  AqiHourPoint,
  AqiInfo,
  CurrentConditions,
  DayPoint,
  ForecastResponse,
  GeoLocation,
  GeocodingResponse,
  HourPoint,
  MinutelyPoint,
  PollenInfo,
  WeatherBundle,
} from './types';
import { traceAsync } from '../utils/performanceTracing';
import { fetchWithPolicy, RequestError } from '../utils/requestCoordinator';

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const AIR_QUALITY_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';

export type ApiErrorKind = 'network' | 'server' | 'parse' | 'unknown';

export class ApiError extends Error {
  kind: ApiErrorKind;
  /** HTTP status when a response arrived, 0 for transport/abort failures. */
  status: number;

  constructor(message: string, kind: ApiErrorKind, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
  }
}

/**
 * GET JSON through the shared reliability policy. The URL is the de-dupe key:
 * concurrent callers asking for the exact same resource pay for one request.
 * Retried status/transport failures still surface with the original `ApiError`
 * kinds ('network' / 'server' / 'parse') so offline policy is unchanged.
 */
async function fetchJson<T>(
  url: string,
  timeoutMs = 15000,
  signal?: AbortSignal,
  maxRetries?: number,
): Promise<T> {
  try {
    return await fetchWithPolicy<T>(url, {
      key: url,
      timeoutMs,
      signal,
      maxRetries,
      traceName: 'open-meteo.fetch-json',
    });
  } catch (error) {
    if (error instanceof RequestError) {
      switch (error.kind) {
        case 'parse':
          throw new ApiError('Received malformed data.', 'parse', error.status);
        case 'abort':
          throw new ApiError('The request was cancelled.', 'network', error.status);
        case 'timeout':
          throw new ApiError('The request timed out.', 'network', error.status);
        case 'http':
        case 'server':
        case 'rate_limited':
          throw new ApiError(`Service responded with ${error.status}.`, 'server', error.status);
        case 'network':
        default:
          throw new ApiError('No internet connection.', 'network', error.status);
      }
    }
    throw new ApiError('Something went wrong.', 'unknown');
  }
}

function toEpoch(iso: string): number {
  const normalized = iso.length === 16 ? `${iso}:00Z` : iso.endsWith('Z') ? iso : `${iso}Z`;
  return new Date(normalized).getTime();
}

function findHourlyStartIndex(response: ForecastResponse): number {
  const { hourly } = response;
  if (!hourly?.time?.length) return -1;
  const localNowMs = Date.now() + response.utc_offset_seconds * 1000;
  let startIndex = hourly.time.findIndex((t) => toEpoch(t) > localNowMs - 3600_000);
  if (startIndex < 0) startIndex = Math.max(0, hourly.time.length - 24);
  return startIndex;
}

function mapHourPoint(
  hourly: ForecastResponse['hourly'],
  index: number,
  isNow: boolean,
): HourPoint {
  return {
    time: hourly.time[index],
    temperature: hourly.temperature_2m[index] ?? 0,
    apparent: hourly.apparent_temperature?.[index] ?? hourly.temperature_2m[index] ?? 0,
    weatherCode: hourly.weather_code[index] ?? 3,
    precipProbability: hourly.precipitation_probability?.[index] ?? 0,
    precipitation: hourly.precipitation?.[index] ?? 0,
    isDay: (hourly.is_day?.[index] ?? 1) === 1,
    isNow,
    dewPoint: hourly.dew_point_2m?.[index] ?? null,
    visibility: hourly.visibility?.[index] ?? null,
    uvIndex: hourly.uv_index?.[index] ?? null,
    humidity: hourly.relative_humidity_2m?.[index] ?? null,
    pressure: hourly.pressure_msl?.[index] ?? null,
    windSpeed: hourly.wind_speed_10m?.[index] ?? 0,
    windGusts: hourly.wind_gusts_10m?.[index] ?? 0,
    windDirection: hourly.wind_direction_10m?.[index] ?? 0,
    cape: hourly.cape?.[index] ?? null,
    snowDepthM: hourly.snow_depth?.[index] ?? null,
    snowfallCm: hourly.snowfall?.[index] ?? null,
    freezingLevelM: hourly.freezing_level_height?.[index] ?? null,
  };
}

function buildHourly(response: ForecastResponse): HourPoint[] {
  const startIndex = findHourlyStartIndex(response);
  if (startIndex < 0) return [];
  const { hourly } = response;
  return hourly.time
    .slice(startIndex, startIndex + 24)
    .map((_, offset) => mapHourPoint(hourly, startIndex + offset, offset === 0));
}

/** Maps ALL hourly points of the forecast period (used by the day deep-dive). */
function buildHourlyAll(response: ForecastResponse): HourPoint[] {
  const { hourly } = response;
  if (!hourly?.time?.length) return [];
  const startIndex = findHourlyStartIndex(response);
  return hourly.time.map((_, index) => mapHourPoint(hourly, index, index === startIndex));
}

function buildMinutely(response: ForecastResponse): MinutelyPoint[] {
  const minutely = response.minutely_15;
  if (!minutely?.time?.length) return [];
  const localNowMs = Date.now() + response.utc_offset_seconds * 1000;
  let startIndex = minutely.time.findIndex((t) => toEpoch(t) > localNowMs - 900_000);
  if (startIndex < 0) startIndex = 0;
  const slice = minutely.time.slice(startIndex, startIndex + 12);
  return slice.map((time, offset) => ({
    time,
    precipitation: minutely.precipitation?.[startIndex + offset] ?? 0,
  }));
}

function pressureTrend(response: ForecastResponse, startIndex: number): number | null {
  const pressures = response.hourly?.pressure_msl;
  if (!pressures || startIndex < 3) return null;
  const now = pressures[startIndex];
  const before = pressures[startIndex - 3];
  if (now === null || now === undefined || before === null || before === undefined) return null;
  return now - before;
}

function buildDaily(response: ForecastResponse): DayPoint[] {
  const { daily } = response;
  if (!daily?.time?.length) return [];
  return daily.time.map((date, index) => ({
    date,
    weatherCode: daily.weather_code[index] ?? 3,
    tMax: daily.temperature_2m_max[index] ?? 0,
    tMin: daily.temperature_2m_min[index] ?? 0,
    sunrise: daily.sunrise[index] ?? '',
    sunset: daily.sunset[index] ?? '',
    uvIndexMax: daily.uv_index_max?.[index] ?? 0,
    precipProbabilityMax: daily.precipitation_probability_max?.[index] ?? 0,
    precipSum: daily.precipitation_sum?.[index] ?? 0,
    windMax: daily.wind_speed_10m_max?.[index] ?? 0,
  }));
}

/** Hourly US/EU AQI + particulate forecast (rolling window, bounded, JSON-safe). */
function buildAqiHourly(response: AirQualityResponse, maxHours: number): AqiHourPoint[] {
  const hourly = response.hourly;
  if (!hourly?.time?.length) return [];
  const count = Math.min(hourly.time.length, maxHours);
  const points: AqiHourPoint[] = [];
  for (let index = 0; index < count; index++) {
    points.push({
      time: hourly.time[index],
      usAqi: hourly.us_aqi?.[index] ?? null,
      euAqi: hourly.european_aqi?.[index] ?? null,
      pm25: hourly.pm2_5?.[index] ?? null,
      pm10: hourly.pm10?.[index] ?? null,
    });
  }
  return points;
}

/**
 * Per-day peak AQI for the 5-day section, grouped by the `YYYY-MM-DD` prefix
 * of the API's local-ISO hourly timestamps (the request uses timezone=auto).
 * Days with no readings at all are dropped; empty hourly input yields [].
 */
export function buildAqiDayPeaks(points: AqiHourPoint[]): AqiDayPeak[] {
  const byDay = new Map<string, { us: number[]; eu: number[] }>();
  for (const point of points) {
    const date = point.time.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    let bucket = byDay.get(date);
    if (!bucket) {
      bucket = { us: [], eu: [] };
      byDay.set(date, bucket);
    }
    if (point.usAqi !== null) bucket.us.push(point.usAqi);
    if (point.euAqi !== null) bucket.eu.push(point.euAqi);
  }
  const peaks: AqiDayPeak[] = [];
  for (const [date, bucket] of byDay) {
    if (bucket.us.length === 0 && bucket.eu.length === 0) continue;
    peaks.push({
      date,
      usPeak: bucket.us.length ? Math.max(...bucket.us) : null,
      euPeak: bucket.eu.length ? Math.max(...bucket.eu) : null,
    });
  }
  return peaks;
}

/**
 * Past-31-days hourly AQI for the history strip, from the SAME keyless
 * air-quality endpoint via `past_days=31` (rolling window ending today).
 * Deliberately separate from the main weather fetch so the primary call's
 * contracts (slice(0,24) = next 24 h, forecast_hours=120) stay untouched.
 */
export async function fetchAqiHistory(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<AqiHourPoint[]> {
  const params = new URLSearchParams({
    latitude: latitude.toFixed(4),
    longitude: longitude.toFixed(4),
    hourly: 'us_aqi,european_aqi',
    past_days: '31',
    timezone: 'auto',
  }).toString();
  const response = await fetchJson<AirQualityResponse>(`${AIR_QUALITY_URL}?${params}`, 15000, signal);
  return buildAqiHourly(response, Number.MAX_SAFE_INTEGER);
}

type BaseCurrentConditions = Omit<
  CurrentConditions,
  'dewPoint' | 'visibility' | 'pressureTrend'
>;

function buildCurrent(response: ForecastResponse): BaseCurrentConditions {
  const c = response.current;
  return {
    observationTime: c.time,
    temperature: c.temperature_2m,
    apparentTemperature: c.apparent_temperature,
    humidity: c.relative_humidity_2m,
    isDay: c.is_day === 1,
    weatherCode: c.weather_code,
    pressure: c.pressure_msl,
    cloudCover: c.cloud_cover,
    windSpeed: c.wind_speed_10m,
    windDirection: c.wind_direction_10m,
    windGusts: c.wind_gusts_10m,
    precipitation: c.precipitation,
  };
}

async function fetchWeatherImpl(location: GeoLocation, signal?: AbortSignal): Promise<WeatherBundle> {
  const forecastParams = new URLSearchParams({
    latitude: location.latitude.toFixed(4),
    longitude: location.longitude.toFixed(4),
    current:
      'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,' +
      'weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m',
    hourly:
      'temperature_2m,apparent_temperature,weather_code,precipitation_probability,precipitation,is_day,' +
      'dew_point_2m,visibility,pressure_msl,wind_speed_10m,wind_gusts_10m,wind_direction_10m,uv_index,relative_humidity_2m,cape,' +
      'snow_depth,snowfall,freezing_level_height',
    minutely_15: 'precipitation',
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max',
    timezone: 'auto',
    forecast_days: '16',
  }).toString();

  const aqiParams = new URLSearchParams({
    latitude: location.latitude.toFixed(4),
    longitude: location.longitude.toFixed(4),
    current: 'us_aqi,european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,sulphur_dioxide,alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,olive_pollen,ragweed_pollen',
    hourly: 'us_aqi,european_aqi,pm2_5,pm10',
    forecast_hours: '120',
    timezone: 'auto',
  }).toString();

  const [forecastResult, aqiResult] = await Promise.allSettled([
    fetchJson<ForecastResponse>(`${FORECAST_URL}?${forecastParams}`, 15000, signal),
    // The AQI side of the bundle is optional and has an independent 12 s
    // deadline; fail fast there so a flaky secondary provider cannot stall the
    // whole forecast (and cannot change request counts for partial failures).
    fetchJson<AirQualityResponse>(`${AIR_QUALITY_URL}?${aqiParams}`, 12000, signal, 0),
  ]);

  if (forecastResult.status === 'rejected') {
    throw forecastResult.reason instanceof ApiError
      ? forecastResult.reason
      : new ApiError('Something went wrong.', 'unknown');
  }

  const forecast = forecastResult.value;
  const aqiResponse = aqiResult.status === 'fulfilled' ? aqiResult.value : null;
  let aqi: AqiInfo | null = null;
  if (aqiResponse?.current) {
    const ac = aqiResponse.current;
    const pollen: PollenInfo = {
      alder: ac.alder_pollen,
      birch: ac.birch_pollen,
      grass: ac.grass_pollen,
      mugwort: ac.mugwort_pollen,
      olive: ac.olive_pollen,
      ragweed: ac.ragweed_pollen,
    };
    const pollenAvailable = Object.values(pollen).some((value) => value !== null && value !== undefined);
    aqi = {
      observationTime: ac.time,
      usAqi: ac.us_aqi,
      euAqi: ac.european_aqi,
      pm2_5: ac.pm2_5,
      pm10: ac.pm10,
      ozone: ac.ozone,
      no2: ac.nitrogen_dioxide,
      so2: ac.sulphur_dioxide,
      pollen: pollenAvailable ? pollen : null,
    };
  }

  const hourly = buildHourly(forecast);
  const currentHour = hourly[0] ?? null;

  const nowIndex = forecast.hourly?.time?.length
    ? forecast.hourly.time.findIndex(
        (t) => toEpoch(t) > Date.now() + forecast.utc_offset_seconds * 1000 - 3600_000,
      )
    : -1;

  const current: CurrentConditions = {
    ...buildCurrent(forecast),
    dewPoint: currentHour?.dewPoint ?? null,
    visibility: currentHour?.visibility ?? null,
    pressureTrend: pressureTrend(forecast, nowIndex),
  };

  const fetchedAt = Date.now();

  return {
    location,
    timezone: forecast.timezone,
    utcOffsetSeconds: forecast.utc_offset_seconds,
    airQualityStatus: aqi ? 'available' : 'unavailable',
    airQualityFetchedAt: aqi ? fetchedAt : null,
    elevation: forecast.elevation ?? null,
    current,
    hourly,
    hourlyAll: buildHourlyAll(forecast),
    minutely: buildMinutely(forecast),
    daily: buildDaily(forecast),
    aqi,
    aqiHourly: aqiResponse ? buildAqiHourly(aqiResponse, 120) : [],
    fetchedAt,
  };
}

export function fetchWeather(location: GeoLocation, signal?: AbortSignal): Promise<WeatherBundle> {
  return traceAsync('open-meteo.fetch-weather', () => fetchWeatherImpl(location, signal));
}

export async function searchCities(query: string, signal?: AbortSignal): Promise<GeoLocation[]> {
  const params = new URLSearchParams({
    name: query.trim(),
    count: '12',
    language: 'en',
    format: 'json',
  }).toString();

  const data = await fetchJson<GeocodingResponse>(`${GEOCODING_URL}?${params}`, 15000, signal);
  if (!data.results?.length) return [];

  const seen = new Set<string>();
  const results: GeoLocation[] = [];
  for (const result of data.results) {
    const key = `${result.name}|${result.admin1 ?? ''}|${result.country ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({
      id: `geo-${result.id}`,
      name: result.name,
      latitude: result.latitude,
      longitude: result.longitude,
      country: result.country,
      countryCode: result.country_code,
      admin1: result.admin1,
    });
  }
  return results;
}

export function formatLocationSubtitle(location: GeoLocation): string {
  return [location.admin1, location.country].filter(Boolean).join(', ');
}
