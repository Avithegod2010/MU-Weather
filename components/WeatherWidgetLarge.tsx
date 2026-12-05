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
import { describeWmo } from '../utils/wmo';
import { describeFreshness, widgetUpdatedLabel } from '../utils/widgetFreshness';
import { DEFAULT_WIDGET_PREFERENCES, type WidgetPreferences } from '../utils/widgetPreferences';
import type { WidgetPalette } from '../utils/widgetPalette';
import { formatPrecip, formatTemp } from '../utils/format';


interface WeatherWidgetLargeProps {
  temperature: string;
  conditionLabel: string;
  maxTemp: string;
  minTemp: string;
  rainChance: string;
  precipitation: string;
  updatedLabel: string;
  hours: { time: string; label: string; temp: string; rain: string }[];
  /** Optional compact line for the extra metrics (feels / wind / UV). */
  metricsLine?: string;
  /** Whether data exists at all - false renders the no-data placeholder. */
  hasData: boolean;
  /** True when the cached bundle is old enough to warn the user about. */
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
 * Large (4x2) Android home-screen widget: current conditions plus an hourly
 * strip for the next few hours, rendered through RemoteViews by the
 * react-native-android-widget task handler. All styling goes through the
 * `style` prop (fontSize/color/backgroundColor are style keys in this
 * library, not top-level props). Tapping the background opens the app; the
 * rain chip opens the precipitation deep-dive (`openTile`); each hour cell
 * sends an `openHour` click (with the hour's ISO time) to the task handler,
 * which launches the app focused on that hour.
 */
export function WeatherWidgetLarge({
  temperature,
  conditionLabel,
  maxTemp,
  minTemp,
  rainChance,
  precipitation,
  updatedLabel,
  hours,
  metricsLine,
  hasData,
  stale,
  sky,
  themeKey,
  isLight,
  prefs = DEFAULT_WIDGET_PREFERENCES,
  palette,
  emptyReason = 'no_data',
}: WeatherWidgetLargeProps) {
  const C = {
    dark: palette ?? (themeKey ? widgetPaletteForTheme(themeKey, isLight ?? true) : widgetPaletteFor(sky)),
  } as const;
  const metrics = prefs.metrics;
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
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <TextWidget text="MU Weather" style={{ fontSize: 11, color: C.dark.subtle }} />
            {metrics.includes('rain') ? (
              <FlexWidget
                style={{
                  backgroundColor: C.dark.chip,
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
                  style={{ fontSize: 10, color: C.dark.text }}
                />
              </FlexWidget>
            ) : null}
          </FlexWidget>
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
            <FlexWidget style={{ flexDirection: 'column', flex: 1 }}>
              {metrics.includes('temp') ? (
                <TextWidget
                  text={temperature}
                  style={{ fontSize: 34, fontWeight: 'bold', color: C.dark.text }}
                />
              ) : null}
              <TextWidget text={conditionLabel} style={{ fontSize: 12, color: C.dark.subtle, marginTop: 2 }} />
            </FlexWidget>
            <FlexWidget style={{ flexDirection: 'column', alignItems: 'flex-end' }}>
              {metrics.includes('highlow') ? (
                <>
                  <TextWidget text={`H ${maxTemp}`} style={{ fontSize: 12, color: C.dark.text }} />
                  <TextWidget text={`L ${minTemp}`} style={{ fontSize: 12, color: C.dark.subtle, marginTop: 4 }} />
                </>
              ) : null}
              <TextWidget
                text={updatedLabel}
                style={{
                  fontSize: 9,
                  // Stale cache: amber instead of the usual muted blue-grey, so
                  // an out-of-date reading is noticeable without shouting.
                  color: stale ? C.dark.stale : C.dark.subtle,
                  marginTop: 4,
                }}
              />
            </FlexWidget>
          </FlexWidget>
          {metricsLine ? (
            <TextWidget text={metricsLine} style={{ fontSize: 9, color: C.dark.subtle, marginTop: 2 }} />
          ) : null}
          <FlexWidget
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              backgroundColor: C.dark.strip,
              borderRadius: 12,
              padding: 8,
              marginTop: 10,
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
                <TextWidget text={hour.label} style={{ fontSize: 10, color: C.dark.subtle }} />
                <TextWidget
                  text={hour.temp}
                  style={{ fontSize: 13, fontWeight: 'bold', color: C.dark.text, marginTop: 3 }}
                />
                <TextWidget text={hour.rain} style={{ fontSize: 9, color: C.dark.subtle, marginTop: 3 }} />
              </FlexWidget>
            ))}
          </FlexWidget>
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

/** Headless-context convenience: builds the large widget from a cached bundle. */
export function renderWeatherWidgetLargeFromBundle(
  bundle: WeatherBundle,
  themeKey?: string,
  isLight?: boolean,
  prefs: WidgetPreferences = DEFAULT_WIDGET_PREFERENCES,
  palette?: WidgetPalette,
): React.JSX.Element {
  const today = bundle.daily[0];
  const { label } = describeWmo(bundle.current.weatherCode);
  // 'long' widens the forecast window; the strip keeps the same cell width
  // because the library's flex layout divides the available space evenly.
  const hourCount = prefs.duration === 'long' ? 8 : 5;
  const hours = bundle.hourly.slice(0, hourCount).map((hour) => ({
    time: hour.time,
    // hour.time is ISO "YYYY-MM-DDTHH:mm" - the HH part is enough for a strip label.
    label: `${hour.time.slice(11, 13)}h`,
    temp: formatTemp(hour.temperature),
    rain: `${Math.round(hour.precipProbability)}%`,
  }));
  const { stale } = describeFreshness(bundle.fetchedAt);
  const extra: string[] = [];
  if (prefs.metrics.includes('feels')) extra.push(`Feels ${formatTemp(bundle.current.apparentTemperature)}`);
  if (prefs.metrics.includes('wind')) extra.push(`Wind ${Math.round(bundle.current.windSpeed)} km/h`);
  if (prefs.metrics.includes('uv')) {
    const uv = bundle.hourly[0]?.uvIndex;
    if (typeof uv === 'number') extra.push(`UV ${Math.round(uv)}`);
  }
  return (
    <WeatherWidgetLarge
      sky={widgetSky(bundle.current.weatherCode, bundle.current.isDay)}
      hasData
      stale={stale}
      themeKey={themeKey}
      isLight={isLight}
      prefs={prefs}
      palette={palette}
      metricsLine={extra.join('  ·  ')}
      temperature={formatTemp(bundle.current.temperature)}
      conditionLabel={label}
      maxTemp={formatTemp(today ? today.tMax : bundle.current.temperature)}
      minTemp={formatTemp(today ? today.tMin : bundle.current.temperature)}
      rainChance={today ? `${Math.round(today.precipProbabilityMax)}%` : '--'}
      precipitation={
        today && today.precipSum >= 0.1 ? `≈${formatPrecip(today.precipSum)}` : ''
      }
      updatedLabel={widgetUpdatedLabel(bundle.fetchedAt)}
      hours={hours}
    />
  );
}
