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
import { computeTwilight } from '../utils/twilight';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import type { ColorProp } from 'react-native-android-widget';
import { describeWmo } from '../utils/wmo';
import { usAqiBand } from '../utils/aqi';
import { describeFreshness, widgetUpdatedLabel } from '../utils/widgetFreshness';
import { DEFAULT_WIDGET_PREFERENCES, type WidgetPreferences } from '../utils/widgetPreferences';
import type { WidgetPalette } from '../utils/widgetPalette';
import type { CitySnapshot } from '../utils/citySnapshots';
import { formatPrecip, formatTemp } from '../utils/format';


interface WeatherWidgetCityProps {
  cityName: string;
  temperature: string;
  conditionLabel: string;
  maxTemp: string;
  minTemp: string;
  rainChance: string;
  precipitation: string;
  updatedLabel: string;
  hours: { time: string; label: string; temp: string; rain: string }[];
  aqiLabel: string;
  aqiColor: ColorProp | null;
  /** Why there is nothing to draw, when hasData is false. */
  emptyReason: 'not_configured' | 'no_data' | 'offline' | 'loading' | '';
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
}

/** `Band.color` is a plain string; the library needs a `#rrggbb` literal. */
function asWidgetColor(color: string | undefined): ColorProp | null {
  if (color === undefined || !/^#[0-9a-fA-F]{6}$/.test(color)) return null;
  return color as ColorProp;
}

/**
 * Multi-city (2x2) Android home-screen widget: the conditions of ONE saved
 * city chosen in this widget's configuration screen, not the current location.
 *
 * CHROME IS HARDCODED ENGLISH, matching every other widget component here - a
 * widget redraws in a headless background JS context where the stored language
 * may never have been hydrated. (The shared configuration screen that PICKS the
 * city runs in the app and IS localized; see WidgetConfigScreen.)
 */
export function WeatherWidgetCity({
  cityName,
  temperature,
  conditionLabel,
  maxTemp,
  minTemp,
  rainChance,
  precipitation,
  updatedLabel,
  hours,
  aqiLabel,
  aqiColor,
  emptyReason,
  hasData,
  stale,
  sky,
  themeKey,
  isLight,
  prefs = DEFAULT_WIDGET_PREFERENCES,
  palette,
}: WeatherWidgetCityProps) {
  const C = palette ?? (themeKey ? widgetPaletteForTheme(themeKey, isLight ?? true) : widgetPaletteFor(sky));
  const metrics = prefs.metrics;
  const emptyMessage =
    emptyReason === 'not_configured'
      ? t('widget_choose_city_hint')
      : emptyReason === 'offline'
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
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <FlexWidget style={{ flexDirection: 'column' }}>
              <TextWidget text="MU Weather" style={{ fontSize: 10, color: C.subtle }} />
              <TextWidget
                text={cityName}
                style={{ fontSize: 13, fontWeight: 'bold', color: C.text, marginTop: 1 }}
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
                >
                  <TextWidget text={aqiLabel} style={{ fontSize: 10, color: aqiColor ?? C.text }} />
                </FlexWidget>
              ) : null}
              {metrics.includes('rain') ? (
                <FlexWidget
                  style={{ backgroundColor: C.chip, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}
                >
                  <TextWidget
                    text={`${rainChance}${precipitation ? ` · ${precipitation}` : ''}`}
                    style={{ fontSize: 10, color: C.text }}
                  />
                </FlexWidget>
              ) : null}
            </FlexWidget>
          </FlexWidget>
          {metrics.includes('temp') ? (
            <TextWidget
              text={temperature}
              style={{ fontSize: 34, fontWeight: 'bold', color: C.text, marginTop: 4 }}
            />
          ) : null}
          <TextWidget text={conditionLabel} style={{ fontSize: 12, color: C.subtle, marginTop: 1 }} />
          {metrics.includes('highlow') ? (
            <TextWidget
              text={`H ${maxTemp}  ·  L ${minTemp}`}
              style={{ fontSize: 12, color: C.text, marginTop: 6 }}
            />
          ) : null}
          <FlexWidget
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              backgroundColor: C.chip,
              borderRadius: 12,
              padding: 6,
              marginTop: 8,
            }}
          >
            {hours.map((hour) => (
              <FlexWidget
                key={hour.time}
                style={{ flexDirection: 'column', alignItems: 'center', flex: 1 }}
                accessibilityLabel={`${hour.label}, ${hour.temp}, ${hour.rain} chance of rain`}
              >
                <TextWidget text={hour.label} style={{ fontSize: 9, color: C.subtle }} />
                <TextWidget
                  text={hour.temp}
                  style={{ fontSize: 12, fontWeight: 'bold', color: C.text, marginTop: 2 }}
                />
              </FlexWidget>
            ))}
          </FlexWidget>
          <TextWidget
            text={updatedLabel}
            style={{ fontSize: 9, color: stale ? C.stale : C.subtle, marginTop: 4 }}
          />
        </>
      ) : (
        <>
          <TextWidget text="MU Weather" style={{ fontSize: 15, fontWeight: 'bold', color: C.text }} />
          <TextWidget text={emptyMessage} style={{ fontSize: 11, color: C.subtle, marginTop: 4 }} />
        </>
      )}
    </FlexWidget>
  );
}

const EMPTY_PROPS = {
  hasData: false,
  cityName: '',
  temperature: '',
  conditionLabel: '',
  maxTemp: '',
  minTemp: '',
  rainChance: '',
  precipitation: '',
  updatedLabel: '',
  aqiLabel: '',
  aqiColor: null,
  stale: false,
} as const;

/** Placeholder for a widget the user has not pointed at a city yet. */
export function renderCityWidgetUnconfigured(
  themeKey?: string,
  isLight?: boolean,
  prefs: WidgetPreferences = DEFAULT_WIDGET_PREFERENCES,
  palette?: WidgetPalette,
): React.JSX.Element {
  return (
    <WeatherWidgetCity
      {...EMPTY_PROPS}
      hours={[]}
      emptyReason="not_configured"
      themeKey={themeKey}
      isLight={isLight}
      prefs={prefs}
      palette={palette}
    />
  );
}

/** Placeholder for a configured city that has no snapshot yet. */
export function renderCityWidgetNoData(
  themeKey?: string,
  isLight?: boolean,
  prefs: WidgetPreferences = DEFAULT_WIDGET_PREFERENCES,
  palette?: WidgetPalette,
  emptyReason: 'no_data' | 'offline' | 'loading' = 'no_data',
): React.JSX.Element {
  return (
    <WeatherWidgetCity
      {...EMPTY_PROPS}
      hours={[]}
      emptyReason={emptyReason}
      themeKey={themeKey}
      isLight={isLight}
      prefs={prefs}
      palette={palette}
    />
  );
}

/** Builds the city widget from a stored per-city snapshot. */
/** Day or night at the city's coordinates. Polar day or night counts as day. */
function citySky(snapshot: CitySnapshot): WidgetSky {
  const now = new Date();
  const { sunrise, sunset } = computeTwilight(now, snapshot.latitude, snapshot.longitude);
  const isDay =
    sunrise && sunset ? now.getTime() >= sunrise.getTime() && now.getTime() < sunset.getTime() : true;
  return widgetSky(snapshot.weatherCode, isDay);
}

export function renderCityWidgetFromSnapshot(
  snapshot: CitySnapshot,
  themeKey?: string,
  isLight?: boolean,
  prefs: WidgetPreferences = DEFAULT_WIDGET_PREFERENCES,
  palette?: WidgetPalette,
): React.JSX.Element {
  const { label } = describeWmo(snapshot.weatherCode);
  const { stale } = describeFreshness(snapshot.fetchedAt);
  const band = snapshot.usAqi === null ? null : usAqiBand(snapshot.usAqi);
  const hourCount = prefs.duration === 'long' ? 6 : 4;
  const hours = snapshot.hours.slice(0, hourCount).map((hour) => ({
    time: hour.time,
    label: `${hour.time.slice(11, 13)}h`,
    temp: formatTemp(hour.temperature),
    rain: `${Math.round(hour.precipProbability)}%`,
  }));
  return (
    <WeatherWidgetCity
      sky={citySky(snapshot)}
      hasData
      stale={stale}
      emptyReason=""
      themeKey={themeKey}
      isLight={isLight}
      prefs={prefs}
      palette={palette}
      cityName={snapshot.cityName}
      temperature={formatTemp(snapshot.temperature)}
      conditionLabel={label}
      maxTemp={formatTemp(snapshot.tMax)}
      minTemp={formatTemp(snapshot.tMin)}
      rainChance={`${Math.round(snapshot.precipProbabilityMax)}%`}
      precipitation={snapshot.precipSum >= 0.1 ? `≈${formatPrecip(snapshot.precipSum)}` : ''}
      updatedLabel={widgetUpdatedLabel(snapshot.fetchedAt)}
      hours={hours}
      aqiLabel={snapshot.usAqi === null ? '' : `AQI ${Math.round(snapshot.usAqi)}`}
      aqiColor={band ? asWidgetColor(band.color) : null}
    />
  );
}
