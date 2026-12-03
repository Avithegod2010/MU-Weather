import React from 'react';
import { t } from '../utils/i18n';
import {
  WIDGET_CORNER_RADIUS,
  widgetGradient,
  widgetPaletteFor,
  widgetPaletteForTheme,
  widgetSky,
  type WidgetSky,
} from '../utils/widgetPalette';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import type { WeatherBundle } from '../api/types';
import { computeTwilight } from '../utils/twilight';
import { describeFreshness, widgetUpdatedLabel } from '../utils/widgetFreshness';
import { DEFAULT_WIDGET_PREFERENCES, type WidgetPreferences } from '../utils/widgetPreferences';
import type { WidgetPalette } from '../utils/widgetPalette';


interface WeatherWidgetSunProps {
  /** False renders the placeholder (no cached bundle at all). */
  hasData: boolean;
  cityName: string;
  /** 'Sunrise' or 'Sunset' - whichever happens next. */
  eventLabel: string;
  /** The next event's clock time, 24h (widget chrome is 24h by convention). */
  eventTime: string;
  /** "in 2 h 14 m", or "" when the moment has arrived. */
  countdown: string;
  /** The other event today, e.g. "Sunset 20:31". */
  otherLine: string;
  /** Shown when the location is in polar day/night (no sunrise or sunset). */
  polarNote: string;
  updatedLabel: string;
  stale: boolean;
  /** Sky for the gradient and text tone. Placeholders omit it and use the night palette. */
  sky?: WidgetSky;
  /** User-selected color theme key; when set, widgets use theme colours instead of sky colours. */
  themeKey?: string;
  isLight?: boolean;
  /** Appearance preferences: accent and transparency apply here; details do not. */
  prefs?: WidgetPreferences;
  /** Concrete palette resolved by the task (wallpaper/accent aware). */
  palette?: WidgetPalette;
  /** Why there is nothing to draw, when hasData is false. */
  emptyReason?: 'no_data' | 'offline' | 'loading' | '';
}

/**
 * Sunrise/sunset countdown home-screen widget (2x2).
 *
 * All the math is local (utils/twilight computes it from the location's
 * coordinates in the cached bundle), so the widget needs no network of its own
 * and costs nothing to redraw: the system redraws it every 30 minutes and the
 * countdown simply re-derives itself.
 *
 * Times render 24h like the other widgets' hour strips - a headless widget task
 * has no access to the user's time-format setting, and mixed formats across
 * widgets would be worse than one consistent choice.
 */
export function WeatherWidgetSun({
  hasData,
  cityName,
  eventLabel,
  eventTime,
  countdown,
  otherLine,
  polarNote,
  updatedLabel,
  stale,
  sky,
  themeKey,
  isLight,
  prefs = DEFAULT_WIDGET_PREFERENCES,
  palette,
  emptyReason = 'no_data',
}: WeatherWidgetSunProps) {
  const C = {
    dark: palette ?? (themeKey ? widgetPaletteForTheme(themeKey, isLight ?? true) : widgetPaletteFor(sky)),
  } as const;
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
        justifyContent: 'center',
        borderRadius: WIDGET_CORNER_RADIUS,
        padding: 14,
        backgroundGradient: widgetGradient(C.dark, prefs.transparency),
      }}
      clickAction="OPEN_APP"
    >
      {hasData ? (
        <>
          <FlexWidget
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <TextWidget text="MU Weather" style={{ fontSize: 11, color: C.dark.subtle }} />
            <FlexWidget
              style={{
                backgroundColor: C.dark.chip,
                borderRadius: 999,
                paddingHorizontal: 8,
                paddingVertical: 2,
              }}
            >
              <TextWidget
                text={polarNote || countdown}
                style={{ fontSize: 10, color: polarNote ? C.dark.subtle : C.dark.gold }}
              />
            </FlexWidget>
          </FlexWidget>
          <TextWidget
            text={cityName}
            style={{ fontSize: 13, fontWeight: 'bold', color: C.dark.text, marginTop: 4 }}
          />
          {polarNote ? null : (
            <>
              <FlexWidget style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 2 }}>
                <TextWidget
                  text={eventTime}
                  style={{ fontSize: 32, fontWeight: 'bold', color: C.dark.gold }}
                />
                <TextWidget
                  text={`  ${eventLabel}`}
                  style={{ fontSize: 13, color: C.dark.text, marginBottom: 6 }}
                />
</FlexWidget>
              <TextWidget
                text={otherLine}
                style={{ fontSize: 11, color: C.dark.subtle, marginTop: 4 }}
              />
            </>
          )}
          <TextWidget
            text={updatedLabel}
            style={{ fontSize: 9, color: stale ? C.dark.stale : C.dark.subtle, marginTop: 6 }}
          />
        </>
      ) : (
        <>
          <TextWidget text="MU Weather" style={{ fontSize: 15, fontWeight: 'bold', color: C.dark.text }} />
          <TextWidget
            text={emptyMessage}
            style={{ fontSize: 11, color: C.dark.subtle, marginTop: 4 }}
          />
        </>
      )}
    </FlexWidget>
  );
}
/** Zero-padded 24h clock, the format every widget in this app uses. */
function clock(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** "2 h 14 m" / "14 m" / "" once the moment has passed. */
function countdownTo(target: Date, now: Date): string {
  const ms = target.getTime() - now.getTime();
  if (ms <= 0) return '';
  const totalMinutes = Math.round(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} m`;
  return `${hours} h ${String(minutes).padStart(2, '0')} m`;
}

/** One upcoming solar event, as the widget shows it. */
interface SunEvent {
  date: Date;
  label: string;
}

/**
 * Headless-context convenience: builds the sun widget from a cached bundle.
 *
 * Picks whichever of today's sunrise/sunset is next; when both have passed (or
 * the sun never rises or sets at high latitudes) it looks at tomorrow, and when
 * there is no sunrise or sunset at all it says so instead of showing a time.
 */
export function renderWeatherWidgetSunFromBundle(
  bundle: WeatherBundle,
  themeKey?: string,
  isLight?: boolean,
  prefs: WidgetPreferences = DEFAULT_WIDGET_PREFERENCES,
  palette?: WidgetPalette,
): React.JSX.Element {
  const now = new Date();
  const { latitude, longitude } = bundle.location;
  const today = computeTwilight(now, latitude, longitude);
  const tomorrow = computeTwilight(new Date(now.getTime() + 86400000), latitude, longitude);
  const { stale } = describeFreshness(bundle.fetchedAt);

  // For each event, use today's date when it is still ahead of us, otherwise
// fall back to tomorrow's. Two things make that necessary: computeTwilight
// keys off the UTC calendar day (so in the small hours "today" can be the
// previous local day), and a widget redraw can happen any time of day.
  const events: SunEvent[] = [];
  for (const candidate of [
    { label: 'Sunrise', todayDate: today.sunrise, tomorrowDate: tomorrow.sunrise },
    { label: 'Sunset', todayDate: today.sunset, tomorrowDate: tomorrow.sunset },
  ]) {
    const date =
      candidate.todayDate && candidate.todayDate.getTime() > now.getTime()
        ? candidate.todayDate
        : candidate.tomorrowDate;
    if (date && date.getTime() > now.getTime()) events.push({ date, label: candidate.label });
  }
  events.sort((a, b) => a.date.getTime() - b.date.getTime());
  const next = events[0] ?? null;

  const polarNote = next === null ? t('widget_no_sun_today') : '';
  const sunriseEvent = events.find((entry) => entry.label === 'Sunrise');
  const sunsetEvent = events.find((entry) => entry.label === 'Sunset');
  const other = !next
    ? ''
    : next.label === 'Sunrise'
      ? sunsetEvent
        ? `Sunset ${clock(sunsetEvent.date)}`
        : ''
      : sunriseEvent
        ? `Sunrise ${clock(sunriseEvent.date)}`
        : '';

  return (
    <WeatherWidgetSun
      sky={widgetSky(bundle.current.weatherCode, bundle.current.isDay)}
      hasData
      stale={stale}
      themeKey={themeKey}
      isLight={isLight}
      prefs={prefs}
      palette={palette}
      cityName={bundle.location.name}
      eventLabel={next ? next.label : ''}
      eventTime={next ? clock(next.date) : '--:--'}
      countdown={next ? countdownTo(next.date, now) : ''}
      otherLine={other}
      polarNote={polarNote}
      updatedLabel={widgetUpdatedLabel(bundle.fetchedAt)}
    />
  );
}
