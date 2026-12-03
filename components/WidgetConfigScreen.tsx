import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { WidgetConfigurationScreenProps } from 'react-native-android-widget';
import { F } from '../theme/typography';
import { t } from '../utils/i18n';
import { loadFavorites } from '../utils/favoritesStore';
import { loadWidgetCity, saveWidgetCity } from '../utils/widgetCityConfig';
import type { GeoLocation } from '../api/types';
import {
  coerceWidgetName,
  DEFAULT_WIDGET_PREFERENCES,
  loadWidgetPreferences,
  resetWidgetPreferences,
  saveWidgetPreferences,
  WIDGET_METRICS,
  type WidgetAccent,
  type WidgetDuration,
  type WidgetMetric,
  type WidgetName,
  type WidgetPreferences,
} from '../utils/widgetPreferences';
import { refreshWeatherWidgets } from '../widget/weatherWidgetTask';
import { WeatherWidget } from './WeatherWidget';
import { WeatherWidgetSun } from './WeatherWidgetSun';
import { WeatherWidgetLarge } from './WeatherWidgetLarge';
import { WeatherWidgetDashboard } from './WeatherWidgetDashboard';
import { renderCityWidgetUnconfigured } from './WeatherWidgetCity';
import { renderRadarWidgetUnavailable } from './WeatherWidgetRadar';

/**
 * In-app configuration sheet shared by ALL six Android home-screen widgets.
 *
 * The library only supports ONE registered configuration component
 * (AppRegistry key `RNWidgetConfigurationScreen`), so the widget name arrives
 * in `widgetInfo` and decides which options are relevant. Text is localized -
 * unlike the widgets themselves, this screen runs in the app's UI context.
 *
 * Saving writes the preference blob FIRST, then calls the existing
 * refreshWeatherWidgets() entry point (which also refreshes city widgets), so
 * a placed widget redraws with the new look without waiting for the next
 * system period.
 */

const ACCENT_SWATCHES: readonly WidgetAccent[] = [
  'dynamic',
  '#3E8ED8',
  '#3E9C74',
  '#E8933E',
  '#8A6BD8',
  '#D95C5C',
];

const TRANSPARENCY_STEPS = [0, 25, 50, 75] as const;

const DURATION_OPTIONS: readonly WidgetDuration[] = ['short', 'long'];

/** Short, translated labels for the seven metric chips. No new i18n keys. */
function metricLabel(metric: WidgetMetric): string {
  switch (metric) {
    case 'temp':
      return t('s_temp');
    case 'feels':
      return t('feels_like');
    case 'highlow':
      return `${t('band_high')}/${t('band_low')}`;
    case 'rain':
      return t('card_rain');
    case 'wind':
      return t('card_wind');
    case 'aqi':
      return t('card_aqi');
    case 'uv':
      return t('card_uv');
  }
}

function accentLabel(accent: WidgetAccent): string {
  return accent === 'dynamic' ? t('theme_system') : accent;
}

/** Minimal loading preview: never shows stale weather inside the launcher. */
function placeholderFor(name: WidgetName, prefs: WidgetPreferences): React.JSX.Element {
  switch (name) {
    case 'MUWeatherWidgetSun':
      return (
        <WeatherWidgetSun
          hasData={false}
          emptyReason="loading"
          cityName=""
          eventLabel=""
          eventTime=""
          countdown=""
          otherLine=""
          polarNote=""
          updatedLabel=""
          stale={false}
          prefs={prefs}
        />
      );
    case 'MUWeatherWidgetLarge':
      return (
        <WeatherWidgetLarge
          hasData={false}
          emptyReason="loading"
          hours={[]}
          temperature=""
          conditionLabel=""
          maxTemp=""
          minTemp=""
          rainChance=""
          precipitation=""
          updatedLabel=""
          stale={false}
          prefs={prefs}
        />
      );
    case 'MUWeatherWidgetDashboard':
      return (
        <WeatherWidgetDashboard
          hasData={false}
          emptyReason="loading"
          hours={[]}
          days={[]}
          cityName=""
          temperature=""
          conditionLabel=""
          maxTemp=""
          minTemp=""
          rainChance=""
          precipitation=""
          updatedLabel=""
          clockLabel=""
          aqiLabel=""
          aqiColor={null}
          stale={false}
          prefs={prefs}
        />
      );
    case 'MUWeatherWidgetCity':
      return renderCityWidgetUnconfigured(undefined, undefined, prefs);
    case 'MUWeatherWidgetRadar':
      return renderRadarWidgetUnavailable(false, prefs, undefined, 'loading');
    default:
      return (
        <WeatherWidget
          hasData={false}
          emptyReason="loading"
          temperature=""
          conditionLabel=""
          maxTemp=""
          minTemp=""
          rainChance=""
          precipitation=""
          updatedLabel=""
          stale={false}
          prefs={prefs}
        />
      );
  }
}

interface SegmentedProps<T extends string | number> {
  label: string;
  options: { value: T; label: string; swatch?: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** Local Segmented helper, matching the accessibility pattern in SettingsSheet. */
function Segmented<T extends string | number>({ label, options, value, onChange }: SegmentedProps<T>) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.segmentWrap} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((option) => {
          const active = option.value === value;
          return (
            <Pressable
              key={String(option.value)}
              onPress={() => onChange(option.value)}
              style={({ pressed }) => [styles.segment, active && styles.segmentActive, pressed && styles.pressed]}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ selected: active }}
            >
              {option.swatch ? (
                <View style={[styles.swatch, { backgroundColor: option.swatch }]} />
              ) : null}
              <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function WidgetConfigScreen({ widgetInfo, renderWidget, setResult }: WidgetConfigurationScreenProps) {
  const name = useMemo(() => coerceWidgetName(widgetInfo.widgetName), [widgetInfo.widgetName]);
  const [draft, setDraft] = useState<WidgetPreferences>({ ...DEFAULT_WIDGET_PREFERENCES, metrics: [...DEFAULT_WIDGET_PREFERENCES.metrics] });
  const [loading, setLoading] = useState(true);
  const [favorites, setFavorites] = useState<GeoLocation[]>([]);
  const [cityId, setCityId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [prefs, list, assigned] = await Promise.all([
        loadWidgetPreferences(name),
        name === 'MUWeatherWidgetCity' ? loadFavorites() : Promise.resolve([]),
        name === 'MUWeatherWidgetCity' ? loadWidgetCity(widgetInfo.widgetId) : Promise.resolve(null),
      ]);
      if (cancelled) return;
      setDraft(prefs);
      setFavorites(list);
      setCityId(assigned?.id ?? prefs.city);
      setLoading(false);
      renderWidget(placeholderFor(name, prefs));
    })();
    return () => {
      cancelled = true;
    };
  }, [name, widgetInfo.widgetId, renderWidget]);

  const patch = useCallback((change: Partial<WidgetPreferences>) => {
    setDraft((current) => ({ ...current, ...change }));
  }, []);

  const toggleMetric = useCallback((metric: WidgetMetric) => {
    setDraft((current) => ({
      ...current,
      metrics: current.metrics.includes(metric)
        ? current.metrics.filter((item) => item !== metric)
        : [...current.metrics, metric],
    }));
  }, []);

  const save = useCallback(async () => {
    const chosen = cityId ? favorites.find((city) => city.id === cityId) ?? null : null;
    if (name === 'MUWeatherWidgetCity' && chosen) {
      // The city widget's assignment stays in its authoritative store.
      await saveWidgetCity(widgetInfo.widgetId, chosen);
    }
    await saveWidgetPreferences(name, { ...draft, city: chosen?.id ?? null });
    renderWidget(placeholderFor(name, draft));
    // refreshWeatherWidgets() also calls refreshCityWidgets(); a single call
    // redraws every placed instance with the newly saved preferences.
    await refreshWeatherWidgets();
    setResult('ok');
  }, [cityId, draft, favorites, name, renderWidget, setResult, widgetInfo.widgetId]);

  const reset = useCallback(() => {
    const defaults: WidgetPreferences = {
      ...DEFAULT_WIDGET_PREFERENCES,
      metrics: [...DEFAULT_WIDGET_PREFERENCES.metrics],
    };
    setDraft(defaults);
    setCityId(null);
    void resetWidgetPreferences(name);
    void refreshWeatherWidgets();
  }, [name]);

  const accentOptions = ACCENT_SWATCHES.map((accent) => ({
    value: accent,
    label: accentLabel(accent),
    swatch: accent === 'dynamic' ? undefined : accent,
  }));

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Text style={styles.title}>{t('widget_cfg_title')}</Text>
        <Text style={styles.subtitle}>{t('widget_cfg_note')}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.list}>
        {loading ? (
          <Text style={styles.empty}>{t('widget_state_loading')}</Text>
        ) : (
          <>
            {name === 'MUWeatherWidgetCity' ? (
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>{t('widget_cfg_city')}</Text>
                {favorites.length === 0 ? (
                  <Text style={styles.empty}>{t('fav_none_msg')}</Text>
                ) : (
                  favorites.map((city) => {
                    const active = city.id === cityId;
                    return (
                      <Pressable
                        key={city.id}
                        onPress={() => setCityId(city.id)}
                        style={({ pressed }) => [styles.row, active && styles.rowActive, pressed && styles.pressed]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: active }}
                      >
                        <View style={styles.rowText}>
                          <Text style={[styles.city, active && styles.cityActive]}>{city.name}</Text>
                          {city.admin1 || city.country ? (
                            <Text style={styles.region}>{[city.admin1, city.country].filter(Boolean).join(', ')}</Text>
                          ) : null}
                        </View>
                      </Pressable>
                    );
                  })
                )}
              </View>
            ) : null}

            <Segmented
              label={t('widget_cfg_accent')}
              options={accentOptions}
              value={draft.accent}
              onChange={(accent) => patch({ accent })}
            />
            <Segmented
              label={t('widget_cfg_transparency')}
              options={TRANSPARENCY_STEPS.map((step) => ({ value: step, label: `${step}%` }))}
              value={draft.transparency}
              onChange={(transparency) => patch({ transparency })}
            />
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>{t('widget_cfg_metrics')}</Text>
              <View style={styles.chips}>
                {WIDGET_METRICS.map((metric) => {
                  const active = draft.metrics.includes(metric);
                  return (
                    <Pressable
                      key={metric}
                      onPress={() => toggleMetric(metric)}
                      style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && styles.pressed]}
                      accessibilityRole="checkbox"
                      accessibilityLabel={metricLabel(metric)}
                      accessibilityState={{ checked: active }}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{metricLabel(metric)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <Segmented
              label={t('widget_cfg_duration')}
              options={DURATION_OPTIONS.map((duration) => ({
                value: duration,
                label: duration === 'short' ? '5 h' : '8 h',
              }))}
              value={draft.duration}
              onChange={(duration) => patch({ duration })}
            />
          </>
        )}
      </ScrollView>
      <View style={styles.actions}>
        <Pressable
          onPress={() => void save()}
          style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <Text style={styles.primaryText}>{t('widget_cfg_save')}</Text>
        </Pressable>
        <Pressable onPress={reset} style={({ pressed }) => [styles.action, pressed && styles.pressed]} accessibilityRole="button">
          <Text style={styles.actionText}>{t('widget_cfg_reset')}</Text>
        </Pressable>
        <Pressable
          onPress={() => setResult('cancel')}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <Text style={styles.actionText}>{t('wcfg_cancel')}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0D1631' },
  header: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 10 },
  title: { color: '#FFFFFF', fontSize: 20, fontFamily: F.semibold },
  subtitle: { color: '#B9C6DC', fontSize: 13, fontFamily: F.regular, marginTop: 4, lineHeight: 18 },
  list: { paddingHorizontal: 14, paddingBottom: 8, flexGrow: 1 },
  field: { marginBottom: 14 },
  fieldLabel: { color: '#FFFFFF', fontSize: 14, fontFamily: F.semibold, marginBottom: 8 },
  segmentWrap: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: '#1A2947', borderRadius: 12, padding: 4 },
  segment: {
    minHeight: 44,
    minWidth: 52,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
  },
  segmentActive: { backgroundColor: '#3A5691' },
  segmentText: { color: '#B9C6DC', fontSize: 12, fontFamily: F.regular, marginLeft: 5 },
  segmentTextActive: { color: '#FFFFFF', fontFamily: F.bold },
  swatch: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: '#FFFFFF' },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    marginRight: 6,
    marginBottom: 6,
    borderRadius: 20,
    backgroundColor: '#1A2947',
  },
  chipActive: { backgroundColor: '#3A5691' },
  chipText: { color: '#B9C6DC', fontSize: 12, fontFamily: F.regular },
  chipTextActive: { color: '#FFFFFF', fontFamily: F.semibold },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1A2947',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 6,
    minHeight: 44,
  },
  rowActive: { backgroundColor: '#3A5691' },
  rowText: { flex: 1 },
  city: { color: '#FFFFFF', fontSize: 14, fontFamily: F.semibold },
  cityActive: { color: '#FFFFFF' },
  region: { color: '#B9C6DC', fontSize: 12, fontFamily: F.regular, marginTop: 2 },
  empty: { color: '#B9C6DC', fontSize: 14, fontFamily: F.regular, lineHeight: 20, paddingTop: 12 },
  actions: { paddingHorizontal: 14, paddingBottom: 12 },
  primary: { minHeight: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: '#3E8ED8', borderRadius: 12, marginBottom: 6 },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontFamily: F.semibold },
  action: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: '#B9C6DC', fontSize: 14, fontFamily: F.semibold },
  pressed: { opacity: 0.6 },
});
