import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card } from './Card';
import { Database } from '../utils/uiIcons';
import { t } from '../utils/i18n';
import { F } from '../theme/typography';
import type { AppTheme } from '../theme/palettes';
import type { WeatherBundle } from '../api/types';
import type { EnsembleState } from '../hooks/useEnsemble';
import type { MeteoAlarmState } from '../hooks/useMeteoAlarm';
import type { ProviderCheck } from '../api/providers';
import { ENSEMBLE_TTL_MS } from '../utils/ensembleCache';
import { seriesColor } from '../theme/tokens';
import { METEOALARM_CACHE_TTL_MS } from '../utils/meteoalarm';
import {
  assessSignalFreshness,
  providerLocalTimestampToEpoch,
  WEATHER_CACHE_FRESH_FOR_MS,
} from '../utils/freshnessPolicy';

interface ProviderStatusCardProps {
  theme: AppTheme;
  weather: WeatherBundle | null;
  ensemble: EnsembleState;
  officialWarnings: MeteoAlarmState;
  secondaryProvider: ProviderCheck;
  now: number;
}

type RowStatus = 'fresh' | 'stale' | 'loading' | 'unavailable' | 'unsupported' | 'error';

interface ProviderRow {
  label: string;
  status: RowStatus;
  updatedAt: number | null;
}

function ageLabel(updatedAt: number | null, now: number): string {
  if (updatedAt === null || !Number.isFinite(updatedAt)) return '';
  const age = Math.max(0, now - updatedAt);
  if (age < 60_000) return '<1m';
  if (age < 60 * 60_000) return `${Math.floor(age / 60_000)}m`;
  if (age < 24 * 60 * 60_000) return `${Math.floor(age / (60 * 60_000))}h`;
  return `${Math.floor(age / (24 * 60 * 60_000))}d`;
}

function timeStatus(updatedAt: number | null, now: number, freshFor: number): RowStatus {
  if (updatedAt === null || !Number.isFinite(updatedAt)) return 'unavailable';
  const age = now - updatedAt;
  if (age < -5 * 60_000) return 'stale';
  return age >= freshFor ? 'stale' : 'fresh';
}

function statusLabel(row: ProviderRow, now: number): string {
  switch (row.status) {
    case 'loading':
      return t('detail_loading');
    case 'unavailable':
      return t('unavailable');
    case 'unsupported':
      return t('warning_state_unsupported');
    case 'error':
      return t('provider_status_error');
    case 'stale': {
      const age = ageLabel(row.updatedAt, now);
      return age ? `${t('offline_banner_stale')} · ${age}` : t('offline_banner_stale');
    }
    case 'fresh':
      return `${t('offline_banner_age')} · ${ageLabel(row.updatedAt, now)}`;
  }
}

export function ProviderStatusCard({
  theme,
  weather,
  ensemble,
  officialWarnings,
  secondaryProvider,
  now,
}: ProviderStatusCardProps) {
  const weatherAt = weather?.fetchedAt ?? null;
  const aqiAt = weather?.airQualityFetchedAt ??
    (weather?.airQualityStatus === undefined && weather?.aqi ? weatherAt : null);
  const aqiAvailable = weather?.airQualityStatus === 'available' ||
    (weather?.airQualityStatus === undefined && weather?.aqi !== null && weather?.aqi !== undefined);
  const currentObservationAt = providerLocalTimestampToEpoch(
    weather?.current.observationTime,
    weather?.utcOffsetSeconds,
  );
  const aqiObservationAt = providerLocalTimestampToEpoch(
    weather?.aqi?.observationTime,
    weather?.utcOffsetSeconds,
  );
  const currentObservationFreshness = assessSignalFreshness(currentObservationAt, now, 90 * 60_000);
  const aqiObservationFreshness = assessSignalFreshness(aqiObservationAt, now, 6 * 60 * 60_000);
  const ensembleAt = ensemble.spread?.fetchedAt ?? null;
  const warningAt = officialWarnings.updatedAt;
  const secondaryAt = secondaryProvider.checkedAt ?? null;

  const rows: ProviderRow[] = [
    {
      label: t('provider_current_observation'),
      status: currentObservationFreshness.status,
      updatedAt: currentObservationAt,
    },
    {
      label: t('provider_aqi_observation'),
      status: aqiAvailable ? aqiObservationFreshness.status : 'unavailable',
      updatedAt: aqiAvailable ? aqiObservationAt : null,
    },
    {
      label: t('card_hourly'),
      status: weather ? timeStatus(weatherAt, now, WEATHER_CACHE_FRESH_FOR_MS) : 'unavailable',
      updatedAt: weatherAt,
    },
    {
      label: t('card_aqi'),
      status: aqiAvailable ? timeStatus(aqiAt, now, WEATHER_CACHE_FRESH_FOR_MS) : 'unavailable',
      updatedAt: aqiAt,
    },
    {
      label: t('trend_band_label'),
      status: ensemble.spread
        ? timeStatus(ensembleAt, now, ENSEMBLE_TTL_MS)
        : ensemble.status === 'loading'
          ? 'loading'
          : ensemble.status === 'error' ? 'error' : 'unavailable',
      updatedAt: ensembleAt,
    },
    {
      label: t('card_warnings'),
      status: officialWarnings.status === 'loading'
        ? 'loading'
        : officialWarnings.status === 'ok'
          ? timeStatus(warningAt, now, METEOALARM_CACHE_TTL_MS)
          : officialWarnings.status === 'stale'
            ? 'stale'
            : officialWarnings.status === 'unsupported'
              ? 'unsupported'
              : officialWarnings.status === 'error' ? 'error' : 'unavailable',
      updatedAt: warningAt,
    },
    {
      label: t('card_accuracy'),
      status: secondaryProvider.status === 'checking'
        ? 'loading'
        : secondaryProvider.status === 'ok'
          ? timeStatus(secondaryAt, now, 60 * 60_000)
          : secondaryProvider.status === 'error' ? 'error' : 'unavailable',
      updatedAt: secondaryAt,
    },
  ];

  return (
    <Card theme={theme} title={t('s_sources')} icon={Database}>
      <View style={styles.rows}>
        {rows.map((row) => {
          // The dot carries the status colour; the label stays in ink so the
          // 10.5 px status line keeps its 4.5:1 contrast on every theme.
          const dotColor = row.status === 'fresh'
            ? seriesColor('positive', theme)
            : row.status === 'stale'
              ? seriesColor('warning', theme)
              : row.status === 'error'
                ? seriesColor('negative', theme)
                : theme.textTertiary;
          return (
            <View key={row.label} style={styles.row} accessible accessibilityRole="text"
              accessibilityLabel={`${row.label}, ${statusLabel(row, now)}`}>
              <View style={[styles.dot, { backgroundColor: dotColor }]} />
              <Text style={[styles.label, { color: theme.textSecondary }]} numberOfLines={1}>
                {row.label}
              </Text>
              <Text style={[styles.status, { color: theme.textSecondary }]} numberOfLines={1}>
                {statusLabel(row, now)}
              </Text>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  rows: { gap: 9 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  label: { flex: 1, fontSize: 11.5, fontFamily: F.medium },
  status: { fontSize: 10.5, fontFamily: F.regular, textAlign: 'right' },
});
