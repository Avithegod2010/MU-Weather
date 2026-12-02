/**
 * First-launch setup: seven steps that leave the app configured rather than
 * just explained. Every choice is applied to live settings as it is made, so a
 * person who skips halfway still keeps whatever they picked, and the preview
 * shows the real values rather than a mock-up.
 *
 * Language comes first on purpose: it is the one choice that changes the words
 * on every following screen, and it is what the reporter in issue #8 asked for.
 *
 * Location permission is only requested from the explicit "use my location"
 * button. Nothing in this flow asks for it on its own.
 */
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import { Overlay } from './Overlay';
import { SlidingSwitch } from './SlidingSwitch';
import { useGeocoding } from '../hooks/useGeocoding';
import type { AppSettings } from '../hooks/useSettings';
import type { GeoLocation } from '../api/types';
import {
  DASHBOARD_PRESETS,
  DETAIL_CARD_IDS,
  applyDashboardPreset,
  isAlwaysVisible,
  type DashboardPresetId,
  type HomeSectionId,
} from '../config/dashboard';
import { LANGUAGES, getLanguage, t } from '../utils/i18n';
import type { LanguageKey, StringKey } from '../utils/i18n';
import { haptics } from '../utils/haptics';
import { F } from '../theme/typography';
import type { AppTheme } from '../theme/palettes';
import {
  Check,
  ChevronLeft,
  CloudSun,
  LocateFixed,
  MapPin,
  Search as SearchIcon,
  Sparkles,
} from '../utils/uiIcons';

const STEPS = ['language', 'welcome', 'location', 'interests', 'dashboard', 'units', 'preview'] as const;
type Step = (typeof STEPS)[number];

/** Interests only ever ADD cards back, so a preset stays the baseline. */
interface InterestDef {
  key: string;
  labelKey: StringKey;
  icons: readonly string[];
}

const INTERESTS: readonly InterestDef[] = [
  { key: 'alerts', labelKey: 'ob2_pref_alerts', icons: ['warnings'] },
  { key: 'air', labelKey: 'ob2_pref_air', icons: ['aqi', 'pollen'] },
  { key: 'astro', labelKey: 'ob2_pref_astro', icons: ['sun', 'moon', 'sunTwilight', 'aurora'] },
  { key: 'plan', labelKey: 'ob2_pref_plan', icons: ['bestWindow', 'activity', 'tripPlanner', 'calendar'] },
  { key: 'sea', labelKey: 'ob2_pref_sea', icons: ['marine'] },
  { key: 'history', labelKey: 'ob2_pref_history', icons: ['pastWeek', 'climate', 'records', 'yearReview'] },
];

const UNIT_PRESETS: { key: string; labelKey: StringKey; patch: Partial<AppSettings> }[] = [
  {
    key: 'metric',
    labelKey: 'preset_metric',
    patch: { tempUnit: 'celsius', windUnit: 'kmh', pressureUnit: 'hPa', precipUnit: 'mm' },
  },
  {
    key: 'us',
    labelKey: 'preset_us',
    patch: { tempUnit: 'fahrenheit', windUnit: 'mph', pressureUnit: 'inHg', precipUnit: 'inches' },
  },
  {
    key: 'uk',
    labelKey: 'preset_uk',
    patch: { tempUnit: 'celsius', windUnit: 'mph', pressureUnit: 'hPa', precipUnit: 'mm' },
  },
];

export interface OnboardingFlowProps {
  theme: AppTheme;
  visible: boolean;
  settings: AppSettings;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onFinish: () => void;
  onPickLocation: (location: GeoLocation) => void;
  onUseDeviceLocation: () => Promise<{ ok: boolean; reason?: 'denied' | 'failed' }>;
  locationName: string | null;
}

export function OnboardingFlow({
  theme,
  visible,
  settings,
  onUpdate,
  onFinish,
  onPickLocation,
  onUseDeviceLocation,
  locationName,
}: OnboardingFlowProps) {
  const insets = useSafeAreaInsets();
  const [stepIndex, setStepIndex] = useState(0);
  const [query, setQuery] = useState('');
  const [interests, setInterests] = useState<Set<string>>(
    () => new Set(INTERESTS.map((item) => item.key)),
  );
  const [preset, setPreset] = useState<DashboardPresetId>('advanced');
  const [unitPreset, setUnitPreset] = useState('metric');
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [locationProblem, setLocationProblem] = useState<'denied' | 'failed' | null>(null);
  const [notifBusy, setNotifBusy] = useState(false);
  const [notifDenied, setNotifDenied] = useState(false);

  const geocoding = useGeocoding(query);
  const step = STEPS[stepIndex];
  const isLast = stepIndex === STEPS.length - 1;
  const language = getLanguage();

  /**
   * The dashboard the flow has built so far: the preset, minus the cards that
   * belong to interests the person did not pick. Warnings are never removed.
   */
  const dashboard = useMemo(() => {
    const base = applyDashboardPreset(preset, {
      sectionOrder: settings.sectionOrder,
      detailOrder: settings.detailOrder,
    });
    const keep = new Set<string>();
    for (const item of INTERESTS) {
      if (interests.has(item.key)) item.icons.forEach((id) => keep.add(id));
    }
    const hidden = new Set(base.hidden);
    const known: string[] = [...(DETAIL_CARD_IDS as readonly string[])];
    for (const item of INTERESTS) {
      if (interests.has(item.key)) continue;
      for (const id of item.icons) {
        if (isAlwaysVisible(id)) continue;
        if (known.includes(id)) hidden.add(id);
      }
    }
    for (const id of keep) hidden.delete(id);
    return { ...base, hidden: [...hidden] };
  }, [preset, interests, settings.sectionOrder, settings.detailOrder]);

  const applyLanguage = (key: LanguageKey) => {
    haptics.select();
    onUpdate({ language: key, languageFollowsSystem: false });
  };

  const toggleInterest = (key: string) => {
    haptics.light();
    setInterests((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const choosePreset = (id: DashboardPresetId) => {
    haptics.select();
    setPreset(id);
  };

  const chooseUnits = (entry: (typeof UNIT_PRESETS)[number]) => {
    haptics.select();
    setUnitPreset(entry.key);
    onUpdate(entry.patch);
  };

  const askNotifications = async (next: boolean) => {
    if (!next) {
      haptics.light();
      onUpdate({ backgroundAlerts: false });
      return;
    }
    setNotifBusy(true);
    try {
      const current = await Notifications.getPermissionsAsync();
      let granted = current.status === 'granted';
      if (!granted) {
        const asked = await Notifications.requestPermissionsAsync();
        granted = asked.status === 'granted';
      }
      setNotifDenied(!granted);
      if (granted) {
        haptics.success();
        onUpdate({ backgroundAlerts: true });
      }
    } catch {
      setNotifDenied(true);
    } finally {
      setNotifBusy(false);
    }
  };

  const useDeviceLocation = async () => {
    setDeviceBusy(true);
    setLocationProblem(null);
    try {
      const result = await onUseDeviceLocation();
      if (!result.ok) setLocationProblem(result.reason ?? 'failed');
    } finally {
      setDeviceBusy(false);
    }
  };

  const goNext = () => {
    if (isLast) {
      haptics.success();
      onFinish();
      return;
    }
    haptics.light();
    setStepIndex((value) => Math.min(STEPS.length - 1, value + 1));
  };

  const goBack = () => {
    haptics.light();
    setStepIndex((value) => Math.max(0, value - 1));
  };

  const skip = () => {
    haptics.light();
    onFinish();
  };

  /**
   * The dashboard is written once, on the way out of the flow, so the preview
   * cannot disagree with what the home screen would show mid-edit.
   */
  const commitDashboard = () => {
    onUpdate({
      sectionOrder: dashboard.sectionOrder,
      detailOrder: dashboard.detailOrder,
      hiddenTiles: dashboard.hidden,
      dashboardPreset: preset,
    });
  };

  const finish = () => {
    commitDashboard();
    haptics.success();
    onFinish();
  };

  const nativeLanguageName =
    LANGUAGES.find((option) => option.key === (settings.language ?? language))?.native ?? 'English';

  return (
    <Overlay theme={theme} visible={visible} onClose={skip} panelStyle="top">
      <View style={[styles.root, { paddingTop: insets.top + 10 }]}>
        <View style={styles.topBar}>
          <Text numberOfLines={1} style={[styles.counter, { color: theme.textTertiary }]}>
            {t('ob2_step').replace('{n}', String(stepIndex + 1)).replace('{total}', String(STEPS.length))}
          </Text>
          <Pressable
            onPress={skip}
            accessibilityRole="button"
            accessibilityLabel={t('ob2_skip')}
            style={({ pressed }) => [styles.skipButton, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Text numberOfLines={1} style={[styles.skipText, { color: theme.textSecondary }]}>
              {t('ob2_skip')}
            </Text>
          </Pressable>
        </View>

        <View style={styles.progressTrack}>
          {STEPS.map((entry, index) => (
            <View
              key={entry}
              style={[
                styles.progressDot,
                {
                  backgroundColor: index <= stepIndex ? theme.accent : theme.trackColor,
                },
              ]}
            />
          ))}
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {step === 'language' ? (
            <>
              <Text style={[styles.title, { color: theme.textPrimary }]}>{t('ob2_lang_title')}</Text>
              <Text style={[styles.body, { color: theme.textSecondary }]}>{t('ob2_lang_body')}</Text>
              <View style={styles.languageGrid}>
                {LANGUAGES.map((option) => {
                  const active = settings.language === option.key;
                  return (
                    <Pressable
                      key={option.key}
                      onPress={() => applyLanguage(option.key)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={option.native}
                      style={({ pressed }) => [
                        styles.languageChip,
                        {
                          backgroundColor: active ? theme.accent : theme.chipBg,
                          borderColor: active ? theme.accent : theme.cardBorder,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.languageNative,
                          { color: active ? (theme.isLight ? '#FFFFFF' : '#0A122B') : theme.textPrimary },
                        ]}
                      >
                        {option.native}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.languageName,
                          {
                            color: active
                              ? theme.isLight
                                ? 'rgba(255,255,255,0.8)'
                                : 'rgba(10,18,43,0.7)'
                              : theme.textTertiary,
                          },
                        ]}
                      >
                        {option.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          {step === 'welcome' ? (
            <>
              <View style={[styles.heroIcon, { backgroundColor: theme.chipBg }]}>
                <CloudSun size={34} color={theme.accent} strokeWidth={1.8} />
              </View>
              <Text style={[styles.title, { color: theme.textPrimary }]}>{t('ob2_welcome_title')}</Text>
              <Text style={[styles.body, { color: theme.textSecondary }]}>{t('ob2_welcome_body')}</Text>
            </>
          ) : null}

          {step === 'location' ? (
            <>
              <Text style={[styles.title, { color: theme.textPrimary }]}>{t('ob2_loc_title')}</Text>
              <Text style={[styles.body, { color: theme.textSecondary }]}>{t('ob2_loc_body')}</Text>

              <View style={[styles.searchBox, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <SearchIcon size={17} color={theme.textTertiary} strokeWidth={2.2} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder={t('ob2_loc_search')}
                  placeholderTextColor={theme.textTertiary}
                  accessibilityLabel={t('ob2_loc_search')}
                  style={[styles.searchInput, { color: theme.textPrimary }]}
                  autoCorrect={false}
                  returnKeyType="search"
                />
                {geocoding.searching ? <ActivityIndicator size="small" color={theme.textTertiary} /> : null}
              </View>

              {query.trim().length >= 2 && !geocoding.searching && geocoding.results.length === 0 ? (
                <Text style={[styles.hint, { color: theme.textSecondary }]}>
                  {geocoding.error ? t('ob2_loc_offline') : t('ob2_loc_empty')}
                </Text>
              ) : null}

              {geocoding.results.slice(0, 6).map((result) => (
                <Pressable
                  key={result.id}
                  onPress={() => {
                    haptics.select();
                    onPickLocation(result);
                    setQuery('');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={[result.name, result.admin1, result.country]
                    .filter(Boolean)
                    .join(', ')}
                  style={({ pressed }) => [
                    styles.resultRow,
                    { backgroundColor: theme.cardBg, borderColor: theme.cardBorder, opacity: pressed ? 0.75 : 1 },
                  ]}
                >
                  <MapPin size={16} color={theme.textSecondary} strokeWidth={2.2} />
                  <View style={styles.resultTexts}>
                    <Text numberOfLines={1} style={[styles.resultName, { color: theme.textPrimary }]}>
                      {result.name}
                    </Text>
                    <Text numberOfLines={1} style={[styles.resultMeta, { color: theme.textTertiary }]}>
                      {[result.admin1, result.country].filter(Boolean).join(', ')}
                    </Text>
                  </View>
                </Pressable>
              ))}

              {locationName ? (
                <View style={[styles.selectedCity, { backgroundColor: theme.chipBg }]}>
                  <Check size={15} color={theme.accent} strokeWidth={2.6} />
                  <Text numberOfLines={1} style={[styles.selectedCityText, { color: theme.textPrimary }]}>
                    {locationName}
                  </Text>
                </View>
              ) : null}

              <Pressable
                onPress={useDeviceLocation}
                disabled={deviceBusy}
                accessibilityRole="button"
                accessibilityLabel={t('ob2_loc_device')}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  { backgroundColor: theme.cardBg, borderColor: theme.cardBorder, opacity: pressed ? 0.75 : 1 },
                ]}
              >
                {deviceBusy ? (
                  <ActivityIndicator size="small" color={theme.textSecondary} />
                ) : (
                  <LocateFixed size={18} color={theme.textPrimary} strokeWidth={2.2} />
                )}
                <View style={styles.resultTexts}>
                  <Text numberOfLines={1} style={[styles.resultName, { color: theme.textPrimary }]}>
                    {t('ob2_loc_device')}
                  </Text>
                  <Text numberOfLines={2} style={[styles.resultMeta, { color: theme.textTertiary }]}>
                    {t('ob2_loc_device_sub')}
                  </Text>
                </View>
              </Pressable>

              {locationProblem ? (
                <Text style={[styles.hint, { color: theme.textSecondary }]}>
                  {locationProblem === 'denied' ? t('ob2_loc_denied') : t('ob2_loc_offline')}
                </Text>
              ) : null}
            </>
          ) : null}

          {step === 'interests' ? (
            <>
              <Text style={[styles.title, { color: theme.textPrimary }]}>{t('ob2_pref_title')}</Text>
              <Text style={[styles.body, { color: theme.textSecondary }]}>{t('ob2_pref_body')}</Text>
              <View style={styles.chipWrap}>
                {INTERESTS.map((item) => {
                  const active = interests.has(item.key);
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => toggleInterest(item.key)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: active }}
                      accessibilityLabel={t(item.labelKey)}
                      style={({ pressed }) => [
                        styles.interestChip,
                        {
                          backgroundColor: active ? theme.accent : theme.chipBg,
                          borderColor: active ? theme.accent : theme.cardBorder,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      {active ? (
                        <Check size={14} color={theme.isLight ? '#FFFFFF' : '#0A122B'} strokeWidth={3} />
                      ) : null}
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.interestText,
                          { color: active ? (theme.isLight ? '#FFFFFF' : '#0A122B') : theme.textPrimary },
                        ]}
                      >
                        {t(item.labelKey)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          {step === 'dashboard' ? (
            <>
              <Text style={[styles.title, { color: theme.textPrimary }]}>{t('ob2_dash_title')}</Text>
              <Text style={[styles.body, { color: theme.textSecondary }]}>{t('ob2_dash_body')}</Text>
              {DASHBOARD_PRESETS.map((entry) => {
                const active = preset === entry.id;
                return (
                  <Pressable
                    key={entry.id}
                    onPress={() => choosePreset(entry.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${t(entry.labelKey)}. ${t(entry.descriptionKey)}`}
                    style={({ pressed }) => [
                      styles.presetCard,
                      {
                        backgroundColor: theme.cardBg,
                        borderColor: active ? theme.accent : theme.cardBorder,
                        opacity: pressed ? 0.85 : 1,
                      },
                    ]}
                  >
                    <View style={styles.presetHeader}>
                      <Sparkles size={16} color={active ? theme.accent : theme.textTertiary} strokeWidth={2.2} />
                      <Text numberOfLines={1} style={[styles.presetTitle, { color: theme.textPrimary }]}>
                        {t(entry.labelKey)}
                      </Text>
                      {active ? <Check size={16} color={theme.accent} strokeWidth={2.8} /> : null}
                    </View>
                    <Text style={[styles.presetDesc, { color: theme.textSecondary }]}>
                      {t(entry.descriptionKey)}
                    </Text>
                  </Pressable>
                );
              })}
            </>
          ) : null}

          {step === 'units' ? (
            <>
              <Text style={[styles.title, { color: theme.textPrimary }]}>{t('ob2_units_title')}</Text>
              <Text style={[styles.body, { color: theme.textSecondary }]}>{t('ob2_units_body')}</Text>
              <View style={styles.chipRow}>
                {UNIT_PRESETS.map((entry) => {
                  const active = unitPreset === entry.key;
                  return (
                    <Pressable
                      key={entry.key}
                      onPress={() => chooseUnits(entry)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={t(entry.labelKey)}
                      style={({ pressed }) => [
                        styles.unitChip,
                        {
                          backgroundColor: active ? theme.accent : theme.chipBg,
                          borderColor: active ? theme.accent : theme.cardBorder,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.unitText,
                          { color: active ? (theme.isLight ? '#FFFFFF' : '#0A122B') : theme.textPrimary },
                        ]}
                      >
                        {t(entry.labelKey)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={[styles.toggleRow, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <View style={styles.resultTexts}>
                  <Text numberOfLines={1} style={[styles.resultName, { color: theme.textPrimary }]}>
                    {t('ob2_notif_title')}
                  </Text>
                  <Text numberOfLines={3} style={[styles.resultMeta, { color: theme.textTertiary }]}>
                    {t('ob2_notif_body')}
                  </Text>
                </View>
                {notifBusy ? (
                  <ActivityIndicator size="small" color={theme.textSecondary} />
                ) : (
                  <SlidingSwitch
                    theme={theme}
                    value={settings.backgroundAlerts}
                    onValueChange={askNotifications}
                    accessibilityLabel={t('ob2_notif_enable')}
                    trackColor={{ true: theme.accent, false: theme.trackColor }}
                    thumbColor={settings.backgroundAlerts ? '#FFFFFF' : theme.textTertiary}
                  />
                )}
              </View>
              {notifDenied ? (
                <Text style={[styles.hint, { color: theme.textSecondary }]}>{t('ob2_notif_denied')}</Text>
              ) : null}
            </>
          ) : null}

          {step === 'preview' ? (
            <>
              <Text style={[styles.title, { color: theme.textPrimary }]}>{t('ob2_preview_title')}</Text>
              <Text style={[styles.body, { color: theme.textSecondary }]}>{t('ob2_preview_body')}</Text>
              {[
                { label: t('ob2_preview_lang'), value: nativeLanguageName },
                { label: t('ob2_preview_city'), value: locationName ?? t('ob2_preview_city_none') },
                {
                  label: t('ob2_preview_dash'),
                  value: t(
                    DASHBOARD_PRESETS.find((entry) => entry.id === preset)?.labelKey ??
                      'dash_preset_advanced',
                  ),
                },
                { label: t('ob2_preview_units'), value: t(UNIT_PRESETS.find((e) => e.key === unitPreset)?.labelKey ?? 'preset_metric') },
                {
                  label: t('dash_sections'),
                  value: t('ob2_preview_cards').replace(
                    '{n}',
                    String(
                      dashboard.sectionOrder.filter(
                        (id: HomeSectionId) => isAlwaysVisible(id) || !dashboard.hidden.includes(id),
                      ).length,
                    ),
                  ),
                },
              ].map((row) => (
                <View
                  key={row.label}
                  style={[styles.previewRow, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}
                >
                  <Text numberOfLines={1} style={[styles.previewLabel, { color: theme.textTertiary }]}>
                    {row.label}
                  </Text>
                  <Text numberOfLines={1} style={[styles.previewValue, { color: theme.textPrimary }]}>
                    {row.value}
                  </Text>
                </View>
              ))}
              <Text style={[styles.hint, { color: theme.textTertiary }]}>{t('ob2_preview_note')}</Text>
            </>
          ) : null}
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: insets.bottom + 12, borderTopColor: theme.cardBorder }]}>
          {stepIndex > 0 ? (
            <Pressable
              onPress={goBack}
              accessibilityRole="button"
              accessibilityLabel={t('ob2_back')}
              hitSlop={6}
              style={({ pressed }) => [
                styles.backButton,
                { backgroundColor: theme.chipBg, opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <ChevronLeft size={18} color={theme.textPrimary} strokeWidth={2.4} />
              <Text numberOfLines={1} style={[styles.backText, { color: theme.textPrimary }]}>
                {t('ob2_back')}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={isLast ? finish : goNext}
            accessibilityRole="button"
            accessibilityLabel={isLast ? t('ob2_finish') : t('ob2_next')}
            style={({ pressed }) => [
              styles.nextButton,
              { backgroundColor: theme.accent, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[styles.nextText, { color: theme.isLight ? '#FFFFFF' : '#0A122B' }]}
            >
              {isLast ? t('ob2_finish') : t('ob2_next')}
            </Text>
          </Pressable>
        </View>
      </View>
    </Overlay>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    gap: 12,
  },
  counter: { fontSize: 12, fontFamily: F.medium, flexShrink: 1 },
  skipButton: { paddingVertical: 6, paddingHorizontal: 4, maxWidth: '55%' },
  skipText: { fontSize: 12.5, fontFamily: F.medium },
  progressTrack: {
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 4,
  },
  progressDot: { flex: 1, height: 3, borderRadius: 2 },
  scroll: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 20 },
  heroIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: { fontSize: 22, fontFamily: F.semibold, marginBottom: 8 },
  body: { fontSize: 14, lineHeight: 21, fontFamily: F.regular, marginBottom: 16 },
  hint: { fontSize: 12.5, lineHeight: 18, fontFamily: F.regular, marginTop: 10 },
  languageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  languageChip: {
    width: '48.5%',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 54,
    justifyContent: 'center',
  },
  languageNative: { fontSize: 14, fontFamily: F.semibold },
  languageName: { fontSize: 11, fontFamily: F.regular, marginTop: 1 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    minHeight: 48,
    marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: 14.5, fontFamily: F.regular, paddingVertical: 10 },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
    minHeight: 52,
  },
  resultTexts: { flex: 1, gap: 2 },
  resultName: { fontSize: 14, fontFamily: F.medium },
  resultMeta: { fontSize: 11.5, lineHeight: 16, fontFamily: F.regular },
  selectedCity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginVertical: 8,
    maxWidth: '100%',
  },
  selectedCityText: { fontSize: 12.5, fontFamily: F.medium, flexShrink: 1 },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 11,
    marginTop: 10,
    minHeight: 56,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  interestChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 42,
    maxWidth: '100%',
  },
  interestText: { fontSize: 13.5, fontFamily: F.medium, flexShrink: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  unitChip: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingVertical: 10,
    minHeight: 42,
    justifyContent: 'center',
  },
  unitText: { fontSize: 13.5, fontFamily: F.semibold },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
  },
  presetCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  presetHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 5 },
  presetTitle: { fontSize: 15, fontFamily: F.semibold, flex: 1 },
  presetDesc: { fontSize: 12.5, lineHeight: 18, fontFamily: F.regular },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
    minHeight: 48,
  },
  previewLabel: { fontSize: 12.5, fontFamily: F.regular, flexShrink: 0, maxWidth: '45%' },
  previewValue: { fontSize: 13.5, fontFamily: F.medium, flexShrink: 1, textAlign: 'right' },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48,
  },
  backText: { fontSize: 14, fontFamily: F.medium },
  nextButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    paddingVertical: 14,
    minHeight: 48,
  },
  nextText: { fontSize: 15, fontFamily: F.semibold },
});
