import React from 'react';
import { t, tDay } from '../utils/i18n';
import {
  WIDGET_CORNER_RADIUS,
  widgetGradient,
  widgetPaletteFor,
  widgetPaletteForTheme,
  widgetSky,
  type WidgetSky,
} from '../utils/widgetPalette';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import type { ColorProp } from 'react-native-android-widget';
import type { DayPoint, WeatherBundle } from '../api/types';
import { describeWmo } from '../utils/wmo';
import { usAqiBand } from '../utils/aqi';
import { describeFreshness, widgetUpdatedLabel } from '../utils/widgetFreshness';
import { DEFAULT_WIDGET_PREFERENCES, type WidgetPreferences } from '../utils/widgetPreferences';
import type { WidgetPalette } from '../utils/widgetPalette';
import { formatClockParts, formatPrecip, formatTemp } from '../utils/format';


/* Weekday labels come from the app catalog (tDay), not a hardcoded list. */

/**
 * Split "Tue 14:00" (or "Вт 14:00", "mar. 14:00") into date and time so the two
 * halves can open the calendar and the clock respectively. A single token (e.g.
 * the "--" placeholder) stays in the time slot.
 */
function splitClock(label: string): [string, string] {
  const parts = label.trim().split(/\s+/);
  if (parts.length < 2) return ['', label];
  return [parts[0], parts.slice(1).join(' ')];
}

interface DashboardHour {
  time: string;
  label: string;
  temp: string;
  rain: string;
}

interface DashboardDay {
  date: string;
  label: string;
  high: string;
  low: string;
}

interface WeatherWidgetDashboardProps {
  cityName: string;
  temperature: string;
  conditionLabel: string;
  maxTemp: string;
  minTemp: string;
  rainChance: string;
  precipitation: string;
  updatedLabel: string;
  /** Coarse location-local clock block, e.g. "Tue 14:00". Honest to the hour. */
  clockLabel: string;
  hours: DashboardHour[];
  days: DashboardDay[];
  /** Optional compact line for the extra metrics (feels / wind / UV). */
  metricsLine?: string;
  /** AQI chip text ("AQI 42") or '' when the bundle has no AQI data. */
  aqiLabel: string;
  /** Band colour for the AQI chip, or null when there is no chip. */
  aqiColor: ColorProp | null;
  hasData: boolean;
  stale: boolean;
  /** Sky for the gradient and text tone. Placeholders omit it and use the night palette. */
  sky?: WidgetSky;
  /** User-selected color theme key; when set, widgets use theme colours instead of sky colours. */
  themeKey?: string;
  isLight?: boolean;
  /** Appearance preferences: accent, transparency, which details to show. */
  prefs?: WidgetPreferences;
  /** Concrete palette resolved by the task (wallpaper/accent aware). */
  palette?: WidgetPalette;
  /** Why there is nothing to draw, when hasData is false. */
  emptyReason?: 'no_data' | 'offline' | 'loading' | '';
}

/**
 * Dashboard (4x3) Android home-screen widget: current conditions with a
 * coarse local-time block, a wider hourly strip, a multi-day mini strip and an
 * air-quality chip, rendered through RemoteViews by the
 * react-native-android-widget task handler.
 *
 * All styling goes through the `style` prop (fontSize/color/backgroundColor are
 * style keys in this library, not top-level props). The root and the hourly
 * cells open the app; hourly cells send an `openHour` click with the hour's ISO
 * time so the task handler can focus that hour.
 *
 * Most chrome stays hardcoded English: a widget redraws in a headless context
 * where the stored language may not be hydrated. The task now restores the
 * stored language and units before rendering, so the weekday label (tDay) and
 * the clock (formatClockParts) follow the app language and 12/24-hour setting.
 * The AQI band colour is a palette constant, safe to reuse from utils/aqi.
 */
export function WeatherWidgetDashboard({
  cityName,
  temperature,
  conditionLabel,
  maxTemp,
  minTemp,
  rainChance,
  precipitation,
  updatedLabel,
  clockLabel,
  hours,
  days,
  metricsLine,
  aqiLabel,
  aqiColor,
  hasData,
  stale,
  sky,
  themeKey,
  isLight,
  prefs = DEFAULT_WIDGET_PREFERENCES,
  palette,
  emptyReason = 'no_data',
}: WeatherWidgetDashboardProps) {
  const C = palette ?? (themeKey ? widgetPaletteForTheme(themeKey, isLight ?? true) : widgetPaletteFor(sky));
  const metrics = prefs.metrics;
  // Date and time are separate tap targets: the weekday opens the calendar, the
  // hour opens the clock.
  const [clockDate, clockTime] = splitClock(clockLabel);
  const emptyMessage =
    emptyReason === 'offline'
      ? t('offline_banner_offline')
      : emptyReason === 'loading'
        ? t('widget_state_loading')
        : t('offline_banner_no_data');
  return (
    <FlexWidget
      style={{
        width: 'match_parent',
        height: 'match_parent',
        flexDirection: 'column',
        borderRadius: WIDGET_CORNER_RADIUS,
        padding: 14,
        backgroundGradient: widgetGradient(C, prefs.transparency),
      }}
      clickAction="OPEN_APP"
    >
      {hasData ? (
        <>
          {/* Header: app name + city, then the AQI / rain chips. */}
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <FlexWidget style={{ flexDirection: 'column' }}>
              <TextWidget text="MU Weather" style={{ fontSize: 10, color: C.subtle }} />
              <TextWidget
                text={cityName}
                style={{ fontSize: 12, fontWeight: 'bold', color: C.text, marginTop: 1 }}
              />
            </FlexWidget>
            <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
              {aqiLabel && metrics.includes('aqi') ? (
                <FlexWidget
                  style={{
                    backgroundColor: C.chip,
                    borderRadius: 999,
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                    marginRight: 4,
                  }}
                  clickAction="openTile"
                  clickActionData={{ tile: 'aqi' }}
                  accessibilityLabel={`Air quality ${aqiLabel}`}
                >
                  <TextWidget text={aqiLabel} style={{ fontSize: 10, color: aqiColor ?? C.text }} />
                </FlexWidget>
              ) : null}
              {metrics.includes('rain') ? (
                <FlexWidget
                  style={{
                    backgroundColor: C.chip,
                    borderRadius: 999,
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                  }}
                  clickAction="openTile"
                  clickActionData={{ tile: 'precipitation' }}
                  accessibilityLabel={`Rain ${rainChance}${precipitation ? `, ${precipitation}` : ''}`}
                >
                  <TextWidget
                    text={`${rainChance}${precipitation ? ` · ${precipitation}` : ''}`}
                    style={{ fontSize: 10, color: C.text }}
                  />
                </FlexWidget>
              ) : null}
            </FlexWidget>
          </FlexWidget>
          {/* Current conditions + the coarse local-time block. */}
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
            <FlexWidget style={{ flexDirection: 'column', flex: 1 }}>
              {metrics.includes('temp') ? (
                <TextWidget
                  text={temperature}
                  style={{ fontSize: 32, fontWeight: 'bold', color: C.text }}
                />
              ) : null}
              <TextWidget text={conditionLabel} style={{ fontSize: 11, color: C.subtle, marginTop: 1 }} />
            </FlexWidget>
            <FlexWidget style={{ flexDirection: 'column', alignItems: 'flex-end' }}>
              {clockDate ? (
                <FlexWidget
                  clickAction="openCalendar"
                  accessibilityLabel={`Open calendar: ${clockDate}`}
                >
                  <TextWidget text={clockDate} style={{ fontSize: 12, color: C.subtle }} />
                </FlexWidget>
              ) : null}
              <FlexWidget
                clickAction="openClock"
                accessibilityLabel={`Open clock: ${clockTime}`}
              >
                <TextWidget
                  text={clockTime}
                  style={{ fontSize: 15, fontWeight: 'bold', color: C.text }}
                />
              </FlexWidget>
              {metrics.includes('highlow') ? (
                <>
                  <TextWidget text={`H ${maxTemp}`} style={{ fontSize: 11, color: C.text, marginTop: 3 }} />
                  <TextWidget text={`L ${minTemp}`} style={{ fontSize: 11, color: C.subtle, marginTop: 2 }} />
                </>
              ) : null}
              <TextWidget
                text={updatedLabel}
                style={{
                  fontSize: 9,
                  // Stale cache: amber instead of the usual muted blue-grey.
                  color: stale ? C.stale : C.subtle,
                  marginTop: 3,
                }}
              />
            </FlexWidget>
          </FlexWidget>
          {metricsLine ? (
            <TextWidget text={metricsLine} style={{ fontSize: 9, color: C.subtle, marginTop: 2 }} />
          ) : null}

          {/* Hourly strip - wider than the 4x2 because this cell is 3 rows tall. */}
          <FlexWidget
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              backgroundColor: C.strip,
              borderRadius: 12,
              padding: 8,
              marginTop: 8,
            }}
          >
            {hours.map((hour) => (
              <FlexWidget
                key={hour.time}
                style={{ flexDirection: 'column', alignItems: 'center', flex: 1 }}
                clickAction="openHour"
                clickActionData={{ time: hour.time }}
                accessibilityLabel={`${hour.label}, ${hour.temp}, ${hour.rain} chance of rain`}
              >
                <TextWidget text={hour.label} style={{ fontSize: 9, color: C.subtle }} />
                <TextWidget
                  text={hour.temp}
                  style={{ fontSize: 12, fontWeight: 'bold', color: C.text, marginTop: 3 }}
                />
                <TextWidget text={hour.rain} style={{ fontSize: 9, color: C.subtle, marginTop: 3 }} />
              </FlexWidget>
            ))}
          </FlexWidget>

          {/* Multi-day mini strip. */}
          <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
            {days.map((day) => (
              <FlexWidget
                key={day.date}
                style={{ flexDirection: 'column', alignItems: 'center', flex: 1 }}
                accessibilityLabel={`${day.label}, high ${day.high}, low ${day.low}`}
              >
                <TextWidget text={day.label} style={{ fontSize: 9, color: C.subtle }} />
                <TextWidget
                  text={day.high}
                  style={{ fontSize: 12, fontWeight: 'bold', color: C.text, marginTop: 3 }}
                />
                <TextWidget text={day.low} style={{ fontSize: 9, color: C.subtle, marginTop: 2 }} />
              </FlexWidget>
            ))}
          </FlexWidget>
        </>
      ) : (
        <>
          <TextWidget text="MU Weather" style={{ fontSize: 15, fontWeight: 'bold', color: C.text }} />
          <TextWidget
            text={emptyMessage}
            style={{ fontSize: 11, color: C.subtle, marginTop: 4 }}
          />
        </>
      )}
    </FlexWidget>
  );
}

/**
 * `Band.color` is a plain `string`, but this library's style props require the
 * `#rrggbb` template-literal type. Validate rather than cast, so a malformed
 * band colour can never reach RemoteViews.
 */
function asWidgetColor(color: string | undefined): ColorProp | null {
  if (color === undefined || !/^#[0-9a-fA-F]{6}$/.test(color)) return null;
  // The guard above proves this is a `#rrggbb` literal, which ColorProp requires.
  return color as ColorProp;
}

/**
 * Local-time weekday and hour for a location-local ISO string.
 *
 * `bundle.hourly[].time` is the forecast location's wall clock (the API is
 * queried with the location's timezone), and the same naive-string-to-UTC trick
 * `utils/format.ts` uses means reading the UTC fields back yields exactly the
 * local weekday/hour - independent of the device's own timezone.
 */
function localWeekdayHour(iso: string): { weekday: string; hour: string } | null {
  if (typeof iso !== 'string' || iso.length < 13) return null;
  const date = new Date(iso.length === 16 ? `${iso}:00Z` : `${iso}Z`);
  if (Number.isNaN(date.getTime())) return null;
  return {
    // The task restores the stored app language before rendering, so tDay is
    // safe here; English remains the fallback when no language was stored.
    weekday: tDay(date.getUTCDay()),
    // formatClockParts honours the user's 12/24-hour setting (restored by the
    // task alongside the units).
    hour: formatClockParts(date.getUTCHours(), 0),
  };
}

/** Same local-weekday rule for the daily strip's "YYYY-MM-DD" dates. */
function localDayLabel(date: string): string {
  if (typeof date !== 'string' || date.length < 10) return '--';
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return '--';
  return tDay(parsed.getUTCDay());
}

/** Headless-context convenience: builds the dashboard from a cached bundle. */
export function renderWeatherWidgetDashboardFromBundle(
  bundle: WeatherBundle,
  themeKey?: string,
  isLight?: boolean,
  prefs: WidgetPreferences = DEFAULT_WIDGET_PREFERENCES,
  palette?: WidgetPalette,
): React.JSX.Element {
  const today = bundle.daily[0];
  const { label } = describeWmo(bundle.current.weatherCode);
  const { stale } = describeFreshness(bundle.fetchedAt);
  const nowPoint = bundle.hourly.find((hour) => hour.isNow) ?? bundle.hourly[0];
  const clock = nowPoint ? localWeekdayHour(nowPoint.time) : null;
  // US AQI is the scale the app defaults to; the chip disappears entirely when
  // the air-quality request failed (bundle.aqi is null) or has no US reading.
  const usAqi = bundle.aqi?.usAqi ?? null;
  const band = usAqi === null ? null : usAqiBand(usAqi);
  const long = prefs.duration === 'long';
  const hours: DashboardHour[] = bundle.hourly.slice(0, long ? 8 : 6).map((hour) => ({
    time: hour.time,
    label: `${hour.time.slice(11, 13)}h`,
    temp: formatTemp(hour.temperature),
    rain: `${Math.round(hour.precipProbability)}%`,
  }));
  const days: DashboardDay[] = bundle.daily.slice(0, long ? 7 : 5).map((day: DayPoint) => ({
    date: day.date,
    label: localDayLabel(day.date),
    high: formatTemp(day.tMax),
    low: formatTemp(day.tMin),
  }));
  const extra: string[] = [];
  if (prefs.metrics.includes('feels')) extra.push(`Feels ${formatTemp(bundle.current.apparentTemperature)}`);
  if (prefs.metrics.includes('wind')) extra.push(`Wind ${Math.round(bundle.current.windSpeed)} km/h`);
  if (prefs.metrics.includes('uv')) {
    const uv = bundle.hourly[0]?.uvIndex;
    if (typeof uv === 'number') extra.push(`UV ${Math.round(uv)}`);
  }
  return (
    <WeatherWidgetDashboard
      sky={widgetSky(bundle.current.weatherCode, bundle.current.isDay)}
      hasData
      stale={stale}
      themeKey={themeKey}
      isLight={isLight}
      prefs={prefs}
      palette={palette}
      metricsLine={extra.join('  ·  ')}
      cityName={bundle.location.name}
      temperature={formatTemp(bundle.current.temperature)}
      conditionLabel={label}
      maxTemp={formatTemp(today ? today.tMax : bundle.current.temperature)}
      minTemp={formatTemp(today ? today.tMin : bundle.current.temperature)}
      rainChance={today ? `${Math.round(today.precipProbabilityMax)}%` : '--'}
      precipitation={today && today.precipSum >= 0.1 ? `≈${formatPrecip(today.precipSum)}` : ''}
      updatedLabel={widgetUpdatedLabel(bundle.fetchedAt)}
      clockLabel={clock ? `${clock.weekday} ${clock.hour}` : '--'}
      hours={hours}
      days={days}
      aqiLabel={usAqi === null ? '' : `AQI ${Math.round(usAqi)}`}
      aqiColor={band ? asWidgetColor(band.color) : null}
    />
  );
}
