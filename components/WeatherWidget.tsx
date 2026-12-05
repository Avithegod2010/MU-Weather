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


interface WeatherWidgetProps {
  temperature: string;
  conditionLabel: string;
  maxTemp: string;
  minTemp: string;
  rainChance: string;
  precipitation: string;
  updatedLabel: string;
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
 * Android home-screen widget UI, rendered through RemoteViews by the
 * react-native-android-widget task handler. All styling goes through the
 * `style` prop (fontSize/color/backgroundColor are style keys in this
 * library, not top-level props). Tap opens the app.
 */
export function WeatherWidget({
  temperature,
  conditionLabel,
  maxTemp,
  minTemp,
  rainChance,
  precipitation,
  updatedLabel,
  hasData,
  stale,
  sky,
  themeKey,
  isLight,
  prefs = DEFAULT_WIDGET_PREFERENCES,
  palette,
  emptyReason = 'no_data',
}: WeatherWidgetProps) {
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
              >
                <TextWidget
                  text={`${rainChance}${precipitation ? ` · ${precipitation}` : ''}`}
                  style={{ fontSize: 10, color: C.dark.text }}
                />
              </FlexWidget>
            ) : null}
          </FlexWidget>
          {metrics.includes('temp') ? (
            <TextWidget
              text={temperature}
              style={{ fontSize: 38, fontWeight: 'bold', color: C.dark.text, marginTop: 4 }}
            />
          ) : null}
          <TextWidget
            text={conditionLabel}
            style={{ fontSize: 12, color: C.dark.subtle, marginTop: 2 }}
          />
          {metrics.includes('highlow') ? (
            <TextWidget
              text={`H ${maxTemp}  ·  L ${minTemp}`}
              style={{ fontSize: 12, color: C.dark.text, marginTop: 8 }}
            />
          ) : null}
          <TextWidget
            text={updatedLabel}
            style={{
              fontSize: 9,
              // Stale cache: amber instead of the usual muted blue-grey, so an
              // out-of-date reading is noticeable without shouting.
              color: stale ? C.dark.stale : C.dark.subtle,
              marginTop: 4,
            }}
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

/** Headless-context convenience: builds the widget from a cached bundle. */
export function renderWeatherWidgetFromBundle(
  bundle: WeatherBundle,
  themeKey?: string,
  isLight?: boolean,
  prefs: WidgetPreferences = DEFAULT_WIDGET_PREFERENCES,
  palette?: WidgetPalette,
): React.JSX.Element {
  const today = bundle.daily[0];
  const { label } = describeWmo(bundle.current.weatherCode);
  const { stale } = describeFreshness(bundle.fetchedAt);
  return (
    <WeatherWidget
      sky={widgetSky(bundle.current.weatherCode, bundle.current.isDay)}
      hasData
      stale={stale}
      themeKey={themeKey}
      isLight={isLight}
      prefs={prefs}
      palette={palette}
      temperature={formatTemp(bundle.current.temperature)}
      conditionLabel={label}
      maxTemp={formatTemp(today ? today.tMax : bundle.current.temperature)}
      minTemp={formatTemp(today ? today.tMin : bundle.current.temperature)}
      rainChance={today ? `${Math.round(today.precipProbabilityMax)}%` : '--'}
      precipitation={
        today && today.precipSum >= 0.1 ? `≈${formatPrecip(today.precipSum)}` : ''
      }
      updatedLabel={widgetUpdatedLabel(bundle.fetchedAt)}
    />
  );
}
