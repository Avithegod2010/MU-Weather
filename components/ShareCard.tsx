import { t, type StringKey } from '../utils/i18n';
import React from 'react';
import { F } from '../theme/typography';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MapPin } from '../utils/uiIcons';
import { WeatherIcon } from './WeatherIcon';
import {
  compassLabel,
  convertWind,
  formatDayLabel,
  formatHourLabel,
  formatPressure,
  formatPressureTrend,
  formatPressureValue,
  formatTemp,
  formatVisibility,
  windUnitLabel,
} from '../utils/format';
import { moonPhase } from '../utils/moon';
import { aqiBandForScale, getAqiScale, humidityComfort, uvBand } from '../utils/aqi';
import type { AppTheme } from '../theme/palettes';
import type { WeatherBundle } from '../api/types';
import {
  buildShareSnapshot,
  resolveShareInk,
  SHARE_CARD_WIDTH,
  type ShareInk,
  type ShareInkStyle,
  type ShareMetric,
  type ShareSnapshot,
  type ShareVariant,
} from '../utils/shareCardVariants';

export interface ShareCardProps {
  theme: AppTheme;
  data: WeatherBundle;
  conditionLabel: string;
  cardRef: React.LegacyRef<View> | undefined;
  /** 'current' (default) keeps the original card; 'daily' and 'metric' are new layouts. */
  variant?: ShareVariant;
  /** Ink style. 'auto' follows theme.isLight; forced styles add a scrim if needed for AA. */
  style?: ShareInkStyle;
  /** Opt-in city name. Coordinates and personal data are NEVER rendered. Default false. */
  includeCity?: boolean;
  /** Which metric the 'metric' variant focuses on. Default 'aqi'. */
  metric?: ShareMetric;
}

const VARIANT_LABEL: Record<ShareVariant, StringKey> = {
  current: 'share_variant_current',
  daily: 'share_variant_daily',
  metric: 'share_variant_metric',
};

const METRIC_LABEL: Record<ShareMetric, StringKey> = {
  aqi: 'card_aqi',
  uv: 'card_uv',
  wind: 'card_wind',
  pressure: 'card_pressure',
  humidity: 'card_humidity',
};

interface MetricRow {
  label: string;
  value: string;
}

interface MetricPanel {
  label: string;
  value: string;
  detail: string | null;
  rows: MetricRow[];
}

const num = (value: number | null | undefined): string =>
  value === null || value === undefined || Number.isNaN(value) ? '--' : String(Math.round(value));

/** Uses only the sanitised snapshot - never the raw bundle or its location object. */
function buildMetricPanel(snapshot: ShareSnapshot, metric: ShareMetric): MetricPanel {
  const current = snapshot.current;
  switch (metric) {
    case 'aqi': {
      const scale = getAqiScale();
      const value = scale === 'european' ? snapshot.aqi?.euAqi ?? null : snapshot.aqi?.usAqi ?? null;
      const band = aqiBandForScale(scale, value);
      return {
        label: t(METRIC_LABEL.aqi),
        value: num(value),
        detail: band?.label ?? null,
        rows: [
          { label: 'PM2.5', value: num(snapshot.aqi?.pm2_5) },
          { label: 'PM10', value: num(snapshot.aqi?.pm10) },
        ],
      };
    }
    case 'uv': {
      const value = snapshot.daily[0]?.uvIndexMax ?? snapshot.hourly[0]?.uvIndex ?? null;
      const band = uvBand(value);
      return {
        label: t(METRIC_LABEL.uv),
        value: num(value),
        detail: band?.label ?? null,
        rows: [
          { label: t('uv_max'), value: num(snapshot.daily[0]?.uvIndexMax) },
          { label: t('now'), value: num(snapshot.hourly[0]?.uvIndex) },
        ],
      };
    }
    case 'wind': {
      const speed = Math.round(convertWind(current.windSpeed));
      const gusts = Math.round(convertWind(current.windGusts));
      return {
        label: t(METRIC_LABEL.wind),
        value: String(speed),
        detail: t('wind_gusts_up_to').replace('{v}', `${gusts} ${windUnitLabel()}`),
        rows: [
          { label: t('gusts'), value: `${gusts} ${windUnitLabel()}` },
          { label: t('wind_rose'), value: compassLabel(current.windDirection) },
        ],
      };
    }
    case 'pressure':
      return {
        label: t(METRIC_LABEL.pressure),
        value: formatPressureValue(current.pressure),
        detail: formatPressureTrend(current.pressureTrend),
        rows: [
          { label: t('card_pressure'), value: formatPressure(current.pressure) },
          { label: t('now'), value: formatPressureTrend(current.pressureTrend) },
        ],
      };
    case 'humidity':
      return {
        label: t(METRIC_LABEL.humidity),
        value: `${Math.round(current.humidity)}%`,
        detail: humidityComfort(current.humidity),
        rows: [
          { label: t('dew_point'), value: formatTemp(current.dewPoint) },
          { label: t('now'), value: formatVisibility(current.visibility) },
        ],
      };
  }
}

/**
 * CAPTURE CONTRACT (screens/HomeScreen.tsx):
 * pass the ref created with useRef<View>(null) to BOTH this `cardRef` prop and
 * captureRef(shareCardRef, { format: 'png', result: 'tmpfile' }). The ref sits on the
 * outer View with collapsable={false} so view-shot sees a real native node. The canvas
 * is a fixed 360px wide and nothing inside it is absolutely positioned or overflowing,
 * so every variant captures the same width with no clipped content. All text colours
 * come from resolveShareInk, which guarantees >= 4.5:1 on the gradient and chip fills.
 */
export function ShareCard({
  theme,
  data,
  conditionLabel,
  cardRef,
  variant = 'current',
  style = 'auto',
  includeCity = false,
  metric = 'aqi',
}: ShareCardProps) {
  const snapshot = buildShareSnapshot(data, includeCity);
  const ink = resolveShareInk(theme, style);
  const s = makeStyles(ink);
  const today = snapshot.daily[0];
  const moon = moonPhase();
  const panel = variant === 'metric' ? buildMetricPanel(snapshot, metric) : null;

  return (
    <View ref={cardRef} style={s.captureWrap} collapsable={false}>
      <LinearGradient
        colors={[...ink.gradient] as [string, string, string]}
        locations={[0, 0.52, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={s.canvas}
      >
        <View style={s.header}>
          {snapshot.city ? (
            <>
              <MapPin size={15} color={ink.primary} strokeWidth={2.4} />
              <Text style={s.city}>{snapshot.city}</Text>
            </>
          ) : (
            <Text style={s.variantLabel}>{t(VARIANT_LABEL[variant])}</Text>
          )}
        </View>

        <WeatherIcon
          code={snapshot.current.weatherCode}
          isDay={snapshot.current.isDay}
          size={variant === 'current' ? 72 : 56}
          themeColor={ink.primary}
        />
        <Text style={variant === 'current' ? s.temperature : s.temperatureCompact}>
          {formatTemp(snapshot.current.temperature)}
        </Text>
        <Text style={s.condition}>{conditionLabel}</Text>
        <Text style={s.feels}>
          {t('feels_like')} {formatTemp(snapshot.current.apparentTemperature)}
        </Text>

        {variant === 'current' ? (
          <>
            {today ? (
              <View style={s.highLowChip}>
                <Text style={s.highLowText}>
                  H {formatTemp(today.tMax)}   ·   L {formatTemp(today.tMin)}
                </Text>
              </View>
            ) : null}

            <View style={s.statsRow}>
              <View style={s.stat}>
                <Text style={s.statValue}>{Math.round(snapshot.current.windSpeed)}</Text>
                <Text style={s.statLabel}>
                  {windUnitLabel()} {compassLabel(snapshot.current.windDirection)}
                </Text>
              </View>
              <View style={s.statDivider} />
              <View style={s.stat}>
                <Text style={s.statValue}>{Math.round(snapshot.current.humidity)}%</Text>
                <Text style={s.statLabel}>{t('card_humidity')}</Text>
              </View>
              <View style={s.statDivider} />
              <View style={s.stat}>
                <Text style={s.statValue}>{moon.illumination}%</Text>
                <Text style={s.statLabel}>{t('card_moon')}</Text>
              </View>
            </View>

            {snapshot.hourly.length ? (
              <View style={s.hoursRow}>
                {snapshot.hourly.slice(0, 5).map((hour, index) => (
                  <View key={`${hour.time}-${index}`} style={s.hourCol}>
                    <Text style={s.hourTime}>{formatHourLabel(hour.time, hour.isNow || index === 0)}</Text>
                    <WeatherIcon code={hour.weatherCode} isDay={hour.isDay} size={20} themeColor={ink.primary} />
                    <Text style={s.hourTemp}>{formatTemp(hour.temperature)}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {snapshot.daily.length ? (
              <View style={s.daysRow}>
                {snapshot.daily.slice(0, 3).map((day, index) => (
                  <View key={`${day.date}-${index}`} style={s.dayCol}>
                    <Text style={s.dayName}>{formatDayLabel(day.date, index)}</Text>
                    <WeatherIcon code={day.weatherCode} isDay size={20} themeColor={ink.primary} />
                    <Text style={s.dayTemps}>
                      {formatTemp(day.tMax)}
                      <Text style={s.dayTempsLow}>{` / ${formatTemp(day.tMin)}`}</Text>
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </>
        ) : null}

        {variant === 'daily' && snapshot.daily.length ? (
          <View style={s.dailyPanel}>
            {snapshot.daily.slice(0, 5).map((day, index) => (
              <View key={`${day.date}-${index}`} style={s.dailyRow}>
                <Text style={s.dailyName}>{formatDayLabel(day.date, index)}</Text>
                <WeatherIcon code={day.weatherCode} isDay size={22} themeColor={ink.primary} />
                <Text style={s.dailyTemps}>
                  {formatTemp(day.tMax)}
                  <Text style={s.dailyTempsLow}>{` / ${formatTemp(day.tMin)}`}</Text>
                </Text>
                <Text style={s.dailyRain}>{`${Math.round(day.precipProbabilityMax)}%`}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {panel ? (
          <View style={s.metricPanel}>
            <Text style={s.metricTitle}>{panel.label}</Text>
            <Text style={s.metricValue}>{panel.value}</Text>
            {panel.detail ? <Text style={s.metricDetail}>{panel.detail}</Text> : null}
            <View style={s.metricRows}>
              {panel.rows.map((row) => (
                <View key={row.label} style={s.metricRow}>
                  <Text style={s.metricRowLabel}>{row.label}</Text>
                  <Text style={s.metricRowValue}>{row.value}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        <Text style={s.privacy}>{t('share_no_location')}</Text>
        <Text style={s.credit}>{t('share_credit')}</Text>
      </LinearGradient>
    </View>
  );
}

function makeStyles(ink: ShareInk) {
  return StyleSheet.create({
    captureWrap: {
      position: 'absolute',
      top: 0,
      left: -9999,
      width: SHARE_CARD_WIDTH,
    },
    canvas: {
      width: SHARE_CARD_WIDTH,
      borderRadius: 32,
      alignItems: 'center',
      paddingTop: 36,
      paddingBottom: 24,
      paddingHorizontal: 24,
      gap: 6,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 20,
      marginBottom: 14,
    },
    city: {
      color: ink.primary,
      fontSize: 17,
      fontFamily: F.semibold,
    },
    variantLabel: {
      color: ink.secondary,
      fontSize: 13,
      fontFamily: F.medium,
      letterSpacing: 0.6,
    },
    temperature: {
      color: ink.primary,
      fontSize: 84,
      fontFamily: F.light,
      letterSpacing: -2,
      includeFontPadding: false,
    },
    temperatureCompact: {
      color: ink.primary,
      fontSize: 64,
      fontFamily: F.light,
      letterSpacing: -2,
      includeFontPadding: false,
    },
    condition: {
      color: ink.primary,
      fontSize: 18,
      fontFamily: F.medium,
    },
    feels: {
      color: ink.secondary,
      fontSize: 14,
    },
    highLowChip: {
      backgroundColor: ink.surface,
      borderRadius: 999,
      paddingVertical: 8,
      paddingHorizontal: 18,
      marginTop: 10,
    },
    highLowText: {
      color: ink.primary,
      fontSize: 14,
      fontFamily: F.semibold,
    },
    statsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 18,
      backgroundColor: ink.surface,
      borderRadius: 24,
      paddingVertical: 14,
      alignSelf: 'stretch',
      justifyContent: 'space-evenly',
    },
    stat: {
      alignItems: 'center',
      gap: 2,
    },
    statValue: {
      color: ink.primary,
      fontSize: 20,
      fontFamily: F.semibold,
    },
    statLabel: {
      color: ink.tertiary,
      fontSize: 11,
    },
    statDivider: {
      width: 1,
      height: 26,
      backgroundColor: ink.surface,
    },
    hoursRow: {
      flexDirection: 'row',
      alignSelf: 'stretch',
      justifyContent: 'space-evenly',
      marginTop: 16,
      backgroundColor: ink.surface,
      borderRadius: 24,
      paddingVertical: 14,
    },
    hourCol: {
      alignItems: 'center',
      gap: 6,
    },
    hourTime: {
      color: ink.tertiary,
      fontSize: 10.5,
    },
    hourTemp: {
      color: ink.primary,
      fontSize: 14,
      fontFamily: F.semibold,
    },
    daysRow: {
      flexDirection: 'row',
      alignSelf: 'stretch',
      justifyContent: 'space-evenly',
      marginTop: 16,
      backgroundColor: ink.surface,
      borderRadius: 24,
      paddingVertical: 14,
    },
    dayCol: {
      alignItems: 'center',
      gap: 6,
    },
    dayName: {
      color: ink.tertiary,
      fontSize: 11,
      fontFamily: F.medium,
    },
    dayTemps: {
      color: ink.primary,
      fontSize: 14,
      fontFamily: F.semibold,
    },
    dayTempsLow: {
      color: ink.secondary,
      fontSize: 12.5,
      fontFamily: F.medium,
    },
    dailyPanel: {
      alignSelf: 'stretch',
      marginTop: 18,
      backgroundColor: ink.surface,
      borderRadius: 24,
      paddingVertical: 8,
      paddingHorizontal: 14,
      gap: 2,
    },
    dailyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 7,
    },
    dailyName: {
      color: ink.secondary,
      fontSize: 13,
      fontFamily: F.medium,
      flex: 1,
    },
    dailyTemps: {
      color: ink.primary,
      fontSize: 14,
      fontFamily: F.semibold,
    },
    dailyTempsLow: {
      color: ink.secondary,
      fontSize: 12,
    },
    dailyRain: {
      color: ink.tertiary,
      fontSize: 12,
      width: 40,
      textAlign: 'right',
    },
    metricPanel: {
      alignSelf: 'stretch',
      marginTop: 18,
      backgroundColor: ink.surface,
      borderRadius: 24,
      paddingVertical: 16,
      paddingHorizontal: 18,
      alignItems: 'center',
      gap: 4,
    },
    metricTitle: {
      color: ink.secondary,
      fontSize: 12,
      fontFamily: F.medium,
      letterSpacing: 0.6,
    },
    metricValue: {
      color: ink.primary,
      fontSize: 52,
      fontFamily: F.light,
      includeFontPadding: false,
    },
    metricDetail: {
      color: ink.secondary,
      fontSize: 14,
      fontFamily: F.medium,
    },
    metricRows: {
      alignSelf: 'stretch',
      marginTop: 10,
      gap: 8,
    },
    metricRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 12,
    },
    metricRowLabel: {
      color: ink.tertiary,
      fontSize: 12.5,
    },
    metricRowValue: {
      color: ink.primary,
      fontSize: 12.5,
      fontFamily: F.medium,
    },
    privacy: {
      color: ink.tertiary,
      fontSize: 9.5,
      textAlign: 'center',
      marginTop: 14,
    },
    credit: {
      color: ink.secondary,
      fontSize: 11,
      marginTop: 6,
    },
  });
}
