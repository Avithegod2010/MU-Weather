import { SlidingGroup, SlidingItem, SlidingTarget } from './Sliding';
import { SlidingSwitch } from './SlidingSwitch';
import React, { useRef, useState } from 'react';
import { F } from '../theme/typography';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Sharing from 'expo-sharing';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { Canvas } from '@shopify/react-native-skia';
import { SvgPath } from './SkiaShapes';
import * as Notifications from '../utils/notifications';
import { ALARM_SOUNDS, normalizeAlarmSound } from '../utils/alarmSounds';
import {
  Sun,
  Sparkles,
  Clock,
  MapPin,
  Wind,
  Gauge,
  ChevronLeft,
  ChevronRight,
  Vibrate,
  Thermometer,
  Database,
  Info,
  CloudSun,
  CloudRain,
  Radar,
  Bell,
  RefreshCw,
  Droplets,
  Droplet,
  Eye,
  Umbrella,
  Moon as MoonIcon,
  LayoutGrid,
  HeartPulse,
  Zap,
  TrendingUp,
  Footprints,
  Sailboat,
  CalendarDays,
  Palette,
  Check,
  Languages,
  Clock3,
  Luggage,
  Download,
  Upload,
  Flower2,
  Rows3,
  Snowflake,
  TriangleAlert,
  FileSpreadsheet,
  Braces,
  Sunrise,
  Star,
  Play,
  Search,
  X,
  RotateCcw,
  GripVertical,
  SlidersHorizontal,
} from '../utils/uiIcons';
import type { LucideIcon } from 'lucide-react-native';
import appJson from '../app.json';
import { Linking, TextInput } from 'react-native';
import { effectiveLanguage } from '../hooks/useSettings';
import { Overlay } from './Overlay';
import { haptics } from '../utils/haptics';
import { cancelDigest, type AccuracyEntry } from '../hooks/useDigest';
import type { AppSettings } from '../hooks/useSettings';
import { DETAIL_ANIM_OPTIONS } from '../utils/detailAnimations';
import { BACKGROUND_OPTIONS } from '../config/backgrounds';
import { COLOR_THEMES } from '../config/colorThemes';
import { LANGUAGES, t, type StringKey } from '../utils/i18n';
import { MODEL_KEYS, MODEL_LABELS } from '../api/providers';
import { formatClockParts } from '../utils/format';
import { exportSettings, importSettings } from '../utils/backup';
import { writeForecastLogExport, type DataExportFormat } from '../utils/dataExport';
import { writeDiagnosticsReport } from '../utils/debugBundle';
import { LocalQualityDataManager } from './LocalQualityDataManager';
import type { ProviderCheck } from '../api/providers';
import type { AppTheme } from '../theme/palettes';


/**
 * One-tap unit profiles for Settings -> Units. The individual toggles below
 * stay exactly as they are - a preset just writes all four unit fields at
 * once; the active chip highlights only when all four match.
 */
const UNIT_PRESETS: Record<string, Partial<AppSettings>> = {
  metric: { tempUnit: 'celsius', windUnit: 'kmh', pressureUnit: 'hPa', precipUnit: 'mm' },
  us: { tempUnit: 'fahrenheit', windUnit: 'mph', pressureUnit: 'inHg', precipUnit: 'inches' },
  // The UK mix: Celsius + mm/hPa with miles-per-hour wind.
  uk: { tempUnit: 'celsius', windUnit: 'mph', pressureUnit: 'hPa', precipUnit: 'mm' },
};

/** Lead times offered by the sunrise alarm picker (minutes before sunrise). */
const SUNRISE_ALARM_OFFSETS = [0, 15, 30, 60, 90];

/** Bundled preview sources for the alarm tones (kept out of the render loop). */
const ALARM_PREVIEW_SOURCES: Record<string, number> = {
  dawn: require('../assets/sounds/alarm_dawn.wav'),
  pulse: require('../assets/sounds/alarm_pulse.wav'),
  bloom: require('../assets/sounds/alarm_bloom.wav'),
  beacon: require('../assets/sounds/alarm_beacon.wav'),
};

interface SettingsSheetProps {
  theme: AppTheme;
  visible: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdate: (patch: Partial<AppSettings>) => void;
  ready: boolean;
  providerCheck: ProviderCheck;
  primaryTemp: number | null;
  lastUpdated: number | null;
  accuracyHistory: AccuracyEntry[];
  /** Opens the full-screen dashboard editor (the old "Adjust tiles" list). */
  onOpenDashboard: () => void;
  /** Reopens the first-launch setup flow. */
  onRestartSetup: () => void;
}

async function ensureNotificationPermission(): Promise<boolean> {
  const { status } = await Notifications.getPermissionsAsync();
  if (status === 'granted') return true;
  const { status: requested } = await Notifications.requestPermissionsAsync();
  return requested === 'granted';
}

type SheetView = 'main' | 'sources' | 'language' | 'about';

/** App version shown in the About view (kept in sync with app.json). */
const APP_VERSION: string = appJson.expo.version;

/**
 * What the settings search can find. The label is always translated, so the
 * search works in the user's own language; the aliases add English terms (and
 * the everyday synonym users reach for) on top.
 */
interface SettingsSearchEntry {
  key: string;
  labelKey: StringKey;
  aliases: string[];
  target: SheetView | 'dashboard' | 'feedback' | 'setup';
  Icon: LucideIcon;
}

const SETTINGS_SEARCH: SettingsSearchEntry[] = [
  { key: 'language', labelKey: 's_language', aliases: ['language', 'locale'], target: 'language', Icon: Languages },
  { key: 'systemLang', labelKey: 's_language_system', aliases: ['system language', 'device language'], target: 'language', Icon: SlidersHorizontal },
  { key: 'dashboard', labelKey: 'dash_edit', aliases: ['cards', 'arrange', 'order', 'layout', 'dashboard', 'widgets'], target: 'dashboard', Icon: LayoutGrid },
  { key: 'units', labelKey: 's_unit_presets', aliases: ['units', 'metric', 'imperial'], target: 'main', Icon: Gauge },
  { key: 'temperature', labelKey: 's_temp', aliases: ['temperature', 'celsius', 'fahrenheit'], target: 'main', Icon: Thermometer },
  { key: 'wind', labelKey: 's_wind', aliases: ['wind', 'beaufort'], target: 'main', Icon: Wind },
  { key: 'pressure', labelKey: 's_pressure', aliases: ['pressure', 'barometer'], target: 'main', Icon: Gauge },
  { key: 'clock', labelKey: 's_clock', aliases: ['clock', 'time format'], target: 'main', Icon: Clock },
  { key: 'theme', labelKey: 's_theme', aliases: ['theme', 'dark', 'light', 'colour', 'color'], target: 'main', Icon: Palette },
  { key: 'density', labelKey: 's_density', aliases: ['density', 'compact'], target: 'main', Icon: Rows3 },
  { key: 'haptics', labelKey: 's_haptics', aliases: ['haptics', 'vibration'], target: 'main', Icon: Vibrate },
  { key: 'notifications', labelKey: 's_bgalerts', aliases: ['notifications', 'alerts', 'background'], target: 'main', Icon: Bell },
  { key: 'digest', labelKey: 's_digest', aliases: ['digest', 'daily summary'], target: 'main', Icon: Sun },
  { key: 'quiet', labelKey: 's_quiet_hours', aliases: ['quiet hours', 'silent'], target: 'main', Icon: Bell },
  { key: 'custom', labelKey: 's_custom_alerts', aliases: ['custom alert', 'rule'], target: 'main', Icon: Zap },
  { key: 'sunrise', labelKey: 's_sunrise_alarm', aliases: ['sunrise', 'alarm', 'wake'], target: 'main', Icon: Sunrise },
  { key: 'sources', labelKey: 's_sources', aliases: ['sources', 'data', 'providers'], target: 'sources', Icon: Database },
  { key: 'about', labelKey: 'about_title', aliases: ['about', 'version', 'privacy'], target: 'about', Icon: Info },
  { key: 'translation', labelKey: 'tf_title', aliases: ['translation', 'translate', 'language error'], target: 'feedback', Icon: Languages },
  { key: 'setup', labelKey: 'ob2_restart', aliases: ['setup', 'onboarding', 'first launch'], target: 'setup', Icon: RotateCcw },
];


interface SegmentedOption {
  value: string;
  label: string;
}

function Segmented({
  theme,
  options,
  value,
  onChange,
}: {
  theme: AppTheme;
  options: SegmentedOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  const activeColor = theme.isLight ? '#FFFFFF' : '#F4F6FA';
  const activeText = '#1C2431';
  const activeIndex = options.findIndex((option) => option.value === value);
  return (
    <SlidingGroup
      theme={theme}
      activeIndex={activeIndex}
      color={activeColor}
      style={[styles.segmentWrap, { backgroundColor: theme.chipBg }]}
    >
      {options.map((option, index) => {
        const active = index === activeIndex;
        return (
          <SlidingItem
            key={option.value}
            index={index}
            onPress={() => {
              if (!active) {
                haptics.select();
                onChange(option.value);
              }
            }}
            style={styles.segment}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            <Text
              style={[
                styles.segmentText,
                { color: active ? activeText : theme.textSecondary },
                active && { fontFamily: F.bold },
              ]}
            >
              {option.label}
            </Text>
          </SlidingItem>
        );
      })}
    </SlidingGroup>
  );
}

function StatusChip({ theme, label, tone }: { theme: AppTheme; label: string; tone: 'active' | 'good' | 'warn' | 'off' }) {
  const color =
    tone === 'active' ? '#5BC98C' : tone === 'good' ? '#5BC98C' : tone === 'warn' ? '#F0964E' : '#E85F5F';
  return (
    <View style={[styles.statusChip, { backgroundColor: theme.chipBg }]}>
      <View style={[styles.statusDot, { backgroundColor: color }]} />
      <Text style={[styles.statusText, { color }]}>{label}</Text>
    </View>
  );
}

export function SettingsSheet({
  theme,
  visible,
  onClose,
  settings,
  onUpdate,
  ready,
  providerCheck,
  primaryTemp,
  lastUpdated,
  accuracyHistory,
  onOpenDashboard,
  onRestartSetup,
}: SettingsSheetProps) {
  const inputColor = theme.isLight ? '#1C2431' : '#FFFFFF';
  const [view, setView] = useState<SheetView>('main');
  const [settingsQuery, setSettingsQuery] = useState('');
  const [reportProblem, setReportProblem] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  /** Lower-cased query, so matching is cheap and case-insensitive. */
  const settingsRank = settingsQuery.trim().toLowerCase();
  const settingsMatches =
    settingsRank.length > 0
      ? SETTINGS_SEARCH.filter((entry) => {
          const label = t(entry.labelKey).toLowerCase();
          return (
            label.includes(settingsRank) ||
            entry.aliases.some((alias) => alias.includes(settingsRank))
          );
        })
      : [];

  /**
   * Opens a GitHub issue with the language and version filled in. Free, no
   * backend, and the user sees exactly what will be posted before sending.
   */
  const reportTranslation = async () => {
    const languageName =
      LANGUAGES.find((option) => option.key === effectiveLanguage(settings))?.name ?? 'English';
    const body = [
      `Language: ${languageName} (${effectiveLanguage(settings)})`,
      `App version: ${APP_VERSION}`,
      '',
      'What is wrong or missing?',
      '',
    ].join('\n');
    const url = `https://github.com/Avithegod2010/MU-Weather/issues/new?title=${encodeURIComponent(
      `[Translation] ${languageName}`,
    )}&body=${encodeURIComponent(body)}`;
    try {
      await Linking.openURL(url);
      setReportProblem(false);
    } catch {
      setReportProblem(true);
    }
  };

  const runSearchEntry = (entry: SettingsSearchEntry) => {
    haptics.select();
    setSettingsQuery('');
    if (entry.target === 'dashboard') {
      onOpenDashboard();
      return;
    }
    if (entry.target === 'setup') {
      onRestartSetup();
      return;
    }
    if (entry.target === 'feedback') {
      void reportTranslation();
      return;
    }
    setView(entry.target);
  };
  const [exportTemperature, setExportTemperature] = useState(true);
  const [exportPrecipitation, setExportPrecipitation] = useState(true);
  /** One preview player at a time; released when the next tone plays. */
  const previewRef = useRef<AudioPlayer | null>(null);
  const previewAlarmSound = (key: string) => {
    haptics.select();
    const source = ALARM_PREVIEW_SOURCES[key];
    if (!source) return;
    try {
      previewRef.current?.release();
      previewRef.current = null;
      const player = createAudioPlayer(source);
      previewRef.current = player;
      player.play();
    } catch {
      // Preview is best-effort; the alarm itself does not depend on it.
    }
  };

  const showBackupMsg = (message: string) => {
    setBackupMsg(message);
    setTimeout(() => setBackupMsg(null), 4000);
  };
  /** Which unit preset (if any) the current settings fully match. '' = mixed. */
  const activeUnitPreset =
    Object.keys(UNIT_PRESETS).find((key) => {
      const patch = UNIT_PRESETS[key];
      return (
        patch !== undefined &&
        (Object.keys(patch) as (keyof AppSettings)[]).every(
          (field) => settings[field] === patch[field],
        )
      );
    }) ?? '';
  const onExportBackup = async () => {
    haptics.select();
    try {
      const uri = await exportSettings(settings);
      await Sharing.shareAsync(uri, { mimeType: 'application/json' });
      showBackupMsg(t('backup_exported'));
    } catch {
      showBackupMsg(t('backup_error'));
    }
  };
  const onImportBackup = () => {
    haptics.select();
    Alert.alert(t('backup_confirm_title'), t('backup_confirm_body'), [
      { text: t('backup_cancel'), style: 'cancel' },
      {
        text: t('backup_apply'),
        onPress: () => {
          void (async () => {
            const result = await importSettings();
            if (result.outcome === 'canceled') return;
            if (result.outcome === 'invalid') {
              showBackupMsg(t('backup_invalid'));
              return;
            }
            onUpdate(result.settings);
            haptics.success();
            showBackupMsg(t('backup_done'));
          })();
        },
      },
    ]);
  };
  const onExportForecastLog = async (format: DataExportFormat) => {
    haptics.select();
    try {
      if (!exportTemperature && !exportPrecipitation) {
        showBackupMsg(t('data_export_no_fields'));
        return;
      }
      const result = await writeForecastLogExport(format, {
        includeTemperature: exportTemperature,
        includePrecipitation: exportPrecipitation,
      });
      if (result.status === 'empty') {
        showBackupMsg(t('data_export_empty'));
        return;
      }
      if (result.status === 'error') {
        showBackupMsg(t('data_export_failed'));
        return;
      }
      await Sharing.shareAsync(result.uri, {
        mimeType: format === 'csv' ? 'text/csv' : 'application/json',
      });
      showBackupMsg(t('backup_exported'));
    } catch {
      showBackupMsg(t('backup_error'));
    }
  };

  const onExportDiagnostics = async () => {
    haptics.select();
    try {
      const uri = await writeDiagnosticsReport();
      if (!uri) {
        showBackupMsg(t('data_export_failed'));
        return;
      }
      await Sharing.shareAsync(uri, { mimeType: 'text/plain' });
      showBackupMsg(t('backup_exported'));
    } catch {
      showBackupMsg(t('backup_error'));
    }
  };

  const avgDelta =
    accuracyHistory.length > 0
      ? accuracyHistory.reduce((sum, entry) => sum + entry.d, 0) / accuracyHistory.length
      : null;

  const delta =
    providerCheck.status === 'ok' && providerCheck.temperature !== null && primaryTemp !== null
      ? Math.abs(providerCheck.temperature - primaryTemp)
      : null;

  const updatedLabel =
    lastUpdated === null
      ? t('sync_waiting')
      : t('sync_last').replace(
          '{time}',
          new Date(lastUpdated).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
        );

  return (
    <Overlay theme={theme} visible={visible} onClose={onClose} panelStyle="bottom">
      <View style={styles.grabberWrap}>
        <View style={[styles.grabber, { backgroundColor: theme.textTertiary }]} />
      </View>

      {view === 'main' ? (
        <Text style={[styles.title, { color: inputColor }]}>{t('s_title')}</Text>
      ) : (
        <View style={styles.titleRow}>
          <Pressable
            onPress={() => {
              haptics.select();
              setView('main');
            }}
            hitSlop={8}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel={t('a11y_back')}
          >
            <ChevronLeft size={24} color={inputColor} strokeWidth={2.4} />
          </Pressable>
          <Text style={[styles.title, { color: inputColor, paddingHorizontal: 0 }]}>
            {view === 'about'
              ? t('about_title')
              : view === 'sources'
                ? t('s_sources')
                : t('s_language')}
          </Text>
        </View>
      )}

      {view === 'main' ? (
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
        >
          <View style={[styles.searchRow, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <Search size={17} color={theme.textTertiary} strokeWidth={2.2} />
            <TextInput
              value={settingsQuery}
              onChangeText={setSettingsQuery}
              placeholder={t('ss_placeholder')}
              placeholderTextColor={theme.textTertiary}
              accessibilityLabel={t('ss_placeholder')}
              style={[styles.searchInput, { color: inputColor }]}
              autoCorrect={false}
              returnKeyType="search"
            />
            {settingsQuery.length > 0 ? (
              <Pressable
                onPress={() => setSettingsQuery('')}
                accessibilityRole="button"
                accessibilityLabel={t('ss_clear')}
                hitSlop={8}
              >
                <X size={16} color={theme.textTertiary} strokeWidth={2.4} />
              </Pressable>
            ) : null}
          </View>

          {settingsRank.length > 0 ? (
            settingsMatches.length > 0 ? (
              <>
                <Text style={[styles.sectionLabel, { color: theme.textTertiary }]}>
                  {t('ss_results')}
                </Text>
                {settingsMatches.map((entry) => {
                  const EntryIcon = entry.Icon;
                  return (
                    <Pressable
                      key={entry.key}
                      onPress={() => runSearchEntry(entry)}
                      accessibilityRole="button"
                      accessibilityLabel={t(entry.labelKey)}
                      style={({ pressed }) => [
                        styles.row,
                        { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
                        pressed && { opacity: 0.75 },
                      ]}
                    >
                      <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
                        <EntryIcon size={20} color={theme.textPrimary} strokeWidth={2} />
                      </View>
                      <View style={styles.rowTexts}>
                        <Text style={[styles.rowTitle, { color: inputColor }]}>
                          {t(entry.labelKey)}
                        </Text>
                      </View>
                      <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
                    </Pressable>
                  );
                })}
              </>
            ) : (
              <View style={[styles.noteCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <Search size={16} color={theme.textSecondary} strokeWidth={2.2} />
                <Text style={[styles.noteText, { color: theme.textSecondary }]}>
                  {t('ss_none').replace('{q}', settingsQuery.trim())} {t('ss_none_hint')}
                </Text>
              </View>
            )
          ) : null}

          <Text style={[styles.sectionLabel, { color: theme.textTertiary }]}>{t('s_sec_feedback')}</Text>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Vibrate size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_haptics')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_haptics_sub')}
              </Text>
            </View>
            <SlidingSwitch theme={theme}
              accessibilityLabel={t('s_haptics')}
              value={ready ? settings.hapticsEnabled : true}
              onValueChange={(value) => {
                if (value) {
                  haptics.success();
                } else {
                  haptics.light();
                }
                onUpdate({ hapticsEnabled: value });
              }}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.hapticsEnabled ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Sunrise size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_sky_motion')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_sky_motion_sub')}
              </Text>
            </View>
            <SlidingSwitch theme={theme}
              accessibilityLabel={t('s_sky_motion')}
              value={ready ? settings.skyMotion : true}
              onValueChange={(value) => onUpdate({ skyMotion: value })}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.skyMotion ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>

          <Text style={[styles.sectionLabel, { color: theme.textTertiary }]}>{t('s_sec_appearance')}</Text>
          <SlidingGroup
            theme={theme}
            variant="ring"
            activeIndex={COLOR_THEMES.findIndex((option) => settings.colorTheme === option.key)}
            color={theme.accent}
            strokeWidth={2.5}
            radius={999}
            style={[styles.themeGrid, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}
          >
            {COLOR_THEMES.map((option, index) => {
              const active = settings.colorTheme === option.key;
              return (
                <SlidingItem
                  key={option.key}
                  index={index}
                  onPress={() => {
                    if (!active) {
                      haptics.select();
                      onUpdate({ colorTheme: option.key });
                    }
                  }}
                  style={styles.themeGridItem}
                  pressedOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <SlidingTarget style={[styles.themeSwatchRing, { borderColor: 'transparent' }]}>
                    <View style={[styles.themeSwatch, { backgroundColor: option.swatch }]} />
                  </SlidingTarget>
                  <Text
                    style={[
                      styles.themeSwatchLabel,
                      { color: active ? inputColor : theme.textSecondary },
                      active && { fontFamily: F.bold },
                    ]}
                  >
                    {option.label}
                  </Text>
                </SlidingItem>
              );
            })}
          </SlidingGroup>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Sun size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_theme')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_theme_sub')}
              </Text>
            </View>
          </View>
          <View style={styles.segmentRow}>
            <Segmented
              theme={theme}
              options={[
                { value: 'system', label: t('theme_system') },
                { value: 'light', label: t('theme_light') },
                { value: 'dark', label: t('theme_dark') },
              ]}
              value={settings.themeMode}
              onChange={(value) => onUpdate({ themeMode: value as AppSettings['themeMode'] })}
            />
          </View>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Palette size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_weather_accent')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_weather_accent_sub')}
              </Text>
            </View>
            <SlidingSwitch theme={theme}
              accessibilityLabel={t('s_weather_accent')}
              value={settings.weatherAccentEnabled}
              onValueChange={(value) => {
                haptics.select();
                onUpdate({ weatherAccentEnabled: value });
              }}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.weatherAccentEnabled ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Sparkles size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_appstyle')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_appstyle_sub')}
              </Text>
            </View>
          </View>
          <View style={styles.segmentRow}>
            <Segmented
              theme={theme}
              options={[
                { value: 'material', label: 'Material You' },
                { value: 'glass', label: 'Liquid Glass' },
              ]}
              value={settings.styleMode}
              onChange={(value) => onUpdate({ styleMode: value as AppSettings['styleMode'] })}
            />
          </View>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Palette size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_homebg')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_homebg_sub')}
              </Text>
            </View>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bgScroller}>
            <SlidingGroup
              theme={theme}
              variant="ring"
              activeIndex={BACKGROUND_OPTIONS.findIndex((option) => settings.homeBackground === option.key)}
              color={inputColor}
              strokeWidth={3}
              radius={14}
              style={styles.bgSwatchRow}
            >
              {BACKGROUND_OPTIONS.map((option, index) => {
                const active = settings.homeBackground === option.key;
                return (
                  <SlidingItem
                    key={option.key}
                    index={index}
                    onPress={() => {
                      if (!active) {
                        haptics.select();
                        onUpdate({ homeBackground: option.key });
                      }
                    }}
                    style={styles.bgSwatchWrap}
                    pressedOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <SlidingTarget>
                    <LinearGradient
                      colors={option.gradient as unknown as readonly [string, string, string]}
                      locations={[0, 0.52, 1]}
                      start={{ x: 0.5, y: 0 }}
                      end={{ x: 0.5, y: 1 }}
                      style={[styles.bgSwatch, { borderColor: 'transparent' }, active && styles.bgSwatchActive]}
                    />
                    </SlidingTarget>
                    <Text
                      style={[
                        styles.bgSwatchLabel,
                        { color: active ? inputColor : theme.textSecondary },
                        active && { fontFamily: F.bold },
                      ]}
                    >
                      {option.label}
                    </Text>
                  </SlidingItem>
                );
              })}
            </SlidingGroup>
          </ScrollView>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Sparkles size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_tileanim')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_tileanim_sub')}
              </Text>
            </View>
          </View>
          <View style={styles.segmentRow}>
            <Segmented
              theme={theme}
              options={DETAIL_ANIM_OPTIONS.map((option) => ({
                value: option.value,
                label: option.label,
              }))}
              value={settings.detailAnimation}
              onChange={(value) => onUpdate({ detailAnimation: value as AppSettings['detailAnimation'] })}
            />
          </View>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Rows3 size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_density')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_density_sub')}
              </Text>
            </View>
          </View>
          <View style={styles.segmentRow}>
            <Segmented
              theme={theme}
              options={[
                { value: 'comfortable', label: t('s_density_comfortable') },
                { value: 'compact', label: t('s_density_compact') },
              ]}
              value={settings.layoutDensity}
              onChange={(value) => onUpdate({ layoutDensity: value as AppSettings['layoutDensity'] })}
            />
          </View>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Palette size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('icon_style')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('icon_style_subtitle')}
              </Text>
            </View>
          </View>
          <View style={styles.segmentRow}>
            <Segmented
              theme={theme}
              options={[
                { value: 'outline', label: t('icon_style_outline') },
                { value: 'filled', label: t('icon_style_filled') },
                { value: 'colorful', label: t('icon_style_colorful') },
              ]}
              value={settings.iconStyle}
              onChange={(value) => onUpdate({ iconStyle: value as AppSettings['iconStyle'] })}
            />
          </View>

          {/* ── bot1: ensemble + multi-model ── */}
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Database size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_models')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_models_sub')}
              </Text>
            </View>
          </View>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <SlidingGroup
              theme={theme}
              activeIndex={(MODEL_KEYS as readonly string[]).indexOf(settings.modelSource)}
              color={theme.accent}
              style={[styles.modelChips, { backgroundColor: theme.chipBg }]}
            >
              {MODEL_KEYS.map((key, index) => {
                const active = settings.modelSource === key;
                return (
                  <SlidingItem
                    key={key}
                    index={index}
                    onPress={() => {
                      if (!active) {
                        haptics.select();
                        onUpdate({ modelSource: key });
                      }
                    }}
                    style={styles.modelChip}
                    pressedOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[
                        styles.modelChipLabel,
                        { color: active ? '#FFFFFF' : theme.textSecondary },
                      ]}
                    >
                      {MODEL_LABELS[key]}
                    </Text>
                  </SlidingItem>
                );
              })}
            </SlidingGroup>
          </View>

          <Pressable
            onPress={() => {
              haptics.select();
              onOpenDashboard();
            }}
            accessibilityRole="button"
            accessibilityLabel={`${t('dash_edit')}. ${t('dash_intro')}`}
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <LayoutGrid size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('dash_edit')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('dash_intro')}
              </Text>
            </View>
            <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
          </Pressable>

          <Text style={[styles.sectionLabel, { color: theme.textTertiary }]}>{t('s_sec_notifications')}</Text>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <RefreshCw size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_bgalerts')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_bgalerts_sub')}
              </Text>
            </View>
            <SlidingSwitch theme={theme}
              accessibilityLabel={t('s_bgalerts')}
              value={ready ? settings.backgroundAlerts : true}
              onValueChange={(value) => {
                if (value) {
                  haptics.success();
                } else {
                  haptics.light();
                }
                onUpdate({ backgroundAlerts: value });
              }}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.backgroundAlerts ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Bell size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_digest')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_digest_sub')}
              </Text>
            </View>
            <SlidingSwitch theme={theme}
              accessibilityLabel={t('s_digest')}
              value={ready ? settings.digestEnabled : false}
              onValueChange={(value) => {
                if (value) {
                  haptics.success();
                  void ensureNotificationPermission().then((granted) => {
                    onUpdate({ digestEnabled: granted });
                  });
                } else {
                  haptics.light();
                  void cancelDigest();
                  onUpdate({ digestEnabled: false });
                }
              }}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.digestEnabled ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>
          {settings.digestEnabled ? (
            <View style={styles.segmentRow}>
              <Segmented
                theme={theme}
                options={[
                  { value: '7', label: formatClockParts(7, 0) },
                  { value: '8', label: formatClockParts(8, 0) },
                  { value: '9', label: formatClockParts(9, 0) },
                ]}
                value={String(settings.digestHour)}
                onChange={(value) => onUpdate({ digestHour: Number(value) })}
              />
            </View>
          ) : null}

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Sun size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_golden')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_golden_sub')}
              </Text>
            </View>
            <SlidingSwitch theme={theme}
              accessibilityLabel={t('s_golden')}
              value={ready ? settings.goldenHourEnabled : false}
              onValueChange={(value) => {
                if (value) {
                  haptics.success();
                  void ensureNotificationPermission().then((granted) => {
                    onUpdate({ goldenHourEnabled: granted });
                  });
                } else {
                  haptics.light();
                  onUpdate({ goldenHourEnabled: false });
                }
              }}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.goldenHourEnabled ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <CloudRain size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('rain_alert')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('rain_alert_subtitle')}
              </Text>
            </View>
            <SlidingSwitch theme={theme}
              accessibilityLabel={t('rain_alert')}
              value={ready ? settings.rainAlertEnabled : false}
              onValueChange={(value) => {
                if (value) {
                  haptics.success();
                  void ensureNotificationPermission().then((granted) => {
                    onUpdate({ rainAlertEnabled: granted });
                  });
                } else {
                  haptics.light();
                  onUpdate({ rainAlertEnabled: false });
                }
              }}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.rainAlertEnabled ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <CloudRain size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_rain_ongoing')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_rain_ongoing_sub')}
              </Text>
            </View>
            <SlidingSwitch theme={theme}
              accessibilityLabel={t('s_rain_ongoing')}
              value={ready ? settings.rainOngoingEnabled : false}
              onValueChange={(value) => {
                if (value) {
                  haptics.success();
                  void ensureNotificationPermission().then((granted) => {
                    onUpdate({ rainOngoingEnabled: granted });
                  });
                } else {
                  haptics.light();
                  onUpdate({ rainOngoingEnabled: false });
                }
              }}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.rainOngoingEnabled ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Sunrise size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_sunrise_alarm')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_sunrise_alarm_sub')}
              </Text>
            </View>
            <SlidingSwitch theme={theme}
              accessibilityLabel={t('s_sunrise_alarm')}
              value={ready ? settings.sunriseAlarmEnabled : false}
              onValueChange={(value) => {
                if (value) {
                  haptics.success();
                  void ensureNotificationPermission().then((granted) => {
                    onUpdate({ sunriseAlarmEnabled: granted });
                  });
                } else {
                  haptics.light();
                  onUpdate({ sunriseAlarmEnabled: false });
                }
              }}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.sunriseAlarmEnabled ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>
          {ready && settings.sunriseAlarmEnabled ? (
            <View style={styles.segmentRow}>
              <Segmented
                theme={theme}
                options={SUNRISE_ALARM_OFFSETS.map((minutes) => ({
                  value: String(minutes),
                  label:
                    minutes === 0
                      ? t('sunrise_alarm_at')
                      : t('sunrise_alarm_opt').replace('{n}', String(minutes)),
                }))}
                value={String(settings.sunriseAlarmOffsetMin)}
                onChange={(value) => onUpdate({ sunriseAlarmOffsetMin: Number(value) })}
              />
            </View>
          ) : null}
          {ready && settings.sunriseAlarmEnabled ? (
            <>
              <View style={styles.segmentRow}>
                <Segmented
                  theme={theme}
                  options={ALARM_SOUNDS.map((sound) => ({
                    value: sound.key,
                    label: sound.key === 'default' ? t('s_sunrise_sound_default') : t(`sound_${sound.key}`),
                  }))}
                  value={normalizeAlarmSound(settings.sunriseSound)}
                  onChange={(value) => onUpdate({ sunriseSound: value })}
                />
              </View>
              {settings.sunriseSound !== 'default' ? (
                <Pressable
                  onPress={() => previewAlarmSound(settings.sunriseSound)}
                  accessibilityRole="button"
                  accessibilityLabel={t('s_sunrise_preview')}
                  style={({ pressed }) => [
                    styles.row,
                    { backgroundColor: theme.cardBg, borderColor: theme.cardBorder, opacity: pressed ? 0.75 : 1 },
                  ]}
                >
                  <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
                    <Play size={18} color={theme.textPrimary} strokeWidth={2.2} />
                  </View>
                  <View style={styles.rowTexts}>
                    <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_sunrise_preview')}</Text>
                    <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                      {t('s_sunrise_preview_sub')}
                    </Text>
                  </View>
                </Pressable>
              ) : null}
            </>
          ) : null}

          <Text style={[styles.sectionLabel, { color: theme.textTertiary }]}>{t('s_sec_general')}</Text>
          <Pressable
            onPress={() => {
              haptics.select();
              setView('language');
            }}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Languages size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_language')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {LANGUAGES.find(
                  (l) => l.key === (settings.languageFollowsSystem ? effectiveLanguage(settings) : settings.language),
                )?.native ?? 'English'}
              </Text>
            </View>
            <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
          </Pressable>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <SlidersHorizontal size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_language_system')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_language_system_sub')}
              </Text>
            </View>
            <SlidingSwitch theme={theme}
              accessibilityLabel={t('s_language_system')}
              value={ready ? settings.languageFollowsSystem : false}
              onValueChange={(value) => {
                if (value) {
                  haptics.success();
                } else {
                  haptics.light();
                }
                onUpdate({ languageFollowsSystem: value });
              }}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.languageFollowsSystem ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Gauge size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_unit_presets')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_unit_presets_sub')}
              </Text>
            </View>
          </View>
          <View style={styles.segmentRow}>
            <Segmented
              theme={theme}
              options={[
                { value: 'metric', label: t('preset_metric') },
                { value: 'us', label: t('preset_us') },
                { value: 'uk', label: t('preset_uk') },
              ]}
              value={activeUnitPreset}
              onChange={(value) => {
                haptics.select();
                const patch = UNIT_PRESETS[value];
                if (patch) onUpdate(patch);
              }}
            />
          </View>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Thermometer size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_temp')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_temp_sub')}
              </Text>
            </View>
          </View>
          <View style={styles.segmentRow}>
            <Segmented
              theme={theme}
              options={[
                { value: 'celsius', label: '°C' },
                { value: 'fahrenheit', label: '°F' },
              ]}
              value={settings.tempUnit}
              onChange={(value) => onUpdate({ tempUnit: value as AppSettings['tempUnit'] })}
            />
          </View>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Wind size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_wind')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_wind_sub')}
              </Text>
            </View>
          </View>
          <View style={styles.segmentRow}>
            <Segmented
              theme={theme}
              options={[
                { value: 'kmh', label: 'km/h' },
                { value: 'mph', label: 'mph' },
              ]}
              value={settings.windUnit}
              onChange={(value) => onUpdate({ windUnit: value as AppSettings['windUnit'] })}
            />
          </View>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Gauge size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_pressure')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_pressure_sub')}
              </Text>
            </View>
          </View>
          <View style={styles.segmentRow}>
            <Segmented
              theme={theme}
              options={[
                { value: 'hPa', label: 'hPa' },
                { value: 'mmHg', label: 'mmHg' },
                { value: 'inHg', label: 'inHg' },
              ]}
              value={settings.pressureUnit}
              onChange={(value) => onUpdate({ pressureUnit: value as AppSettings['pressureUnit'] })}
            />
          </View>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Wind size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_beaufort')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_beaufort_sub')}
              </Text>
            </View>
            <SlidingSwitch theme={theme}
              accessibilityLabel={t('s_beaufort')}
              value={ready ? settings.windBeaufort : false}
              onValueChange={(value) => {
                if (value) {
                  haptics.success();
                } else {
                  haptics.light();
                }
                onUpdate({ windBeaufort: value });
              }}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.windBeaufort ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Umbrella size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('precip_unit')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('precip_unit_subtitle')}
              </Text>
            </View>
          </View>
          <View style={styles.segmentRow}>
            <Segmented
              theme={theme}
              options={[
                { value: 'mm', label: 'mm' },
                { value: 'inches', label: 'in' },
              ]}
              value={settings.precipUnit}
              onChange={(value) => onUpdate({ precipUnit: value as AppSettings['precipUnit'] })}
            />
          </View>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Clock size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_clock')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_clock_sub')}
              </Text>
            </View>
          </View>
          <View style={styles.segmentRow}>
            <Segmented
              theme={theme}
              options={[
                { value: '12h', label: '12h' },
                { value: '24h', label: '24h' },
              ]}
              value={settings.timeFormat}
              onChange={(value) => onUpdate({ timeFormat: value as AppSettings['timeFormat'] })}
            />
          </View>

          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Sparkles size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_snark')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_snark_sub')}
              </Text>
            </View>
            <SlidingSwitch theme={theme}
              accessibilityLabel={t('s_snark')}
              value={ready ? settings.snarkMode : false}
              onValueChange={(value) => {
                if (value) {
                  haptics.success();
                } else {
                  haptics.light();
                }
                onUpdate({ snarkMode: value });
              }}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.snarkMode ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>

          <Pressable
            onPress={() => {
              haptics.select();
              setView('sources');
            }}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Database size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_sources')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('s_sources_sub')}
              </Text>
            </View>
            <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
          </Pressable>

          <Pressable
            onPress={() => {
              haptics.select();
              setView('about');
            }}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Info size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('settings_about')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('settings_about_sub')}
              </Text>
            </View>
            <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
          </Pressable>

          <Pressable
            onPress={() => {
              haptics.select();
              void reportTranslation();
            }}
            accessibilityRole="button"
            accessibilityLabel={`${t('tf_title')}. ${t('tf_sub')}`}
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Languages size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('tf_title')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('tf_sub')}
              </Text>
            </View>
            <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
          </Pressable>
          <View style={[styles.noteCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <Info size={16} color={theme.textSecondary} strokeWidth={2.2} />
            <Text style={[styles.noteText, { color: theme.textSecondary }]}>
              {reportProblem ? t('tf_unavailable') : t('tf_note')}
            </Text>
          </View>

          <Pressable
            onPress={() => {
              haptics.select();
              onRestartSetup();
            }}
            accessibilityRole="button"
            accessibilityLabel={`${t('ob2_restart')}. ${t('ob2_restart_sub')}`}
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <RotateCcw size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('ob2_restart')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('ob2_restart_sub')}
              </Text>
            </View>
            <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
          </Pressable>

          <Text style={[styles.sectionLabel, { color: theme.textTertiary }]}>
            {t('backup_section')}
          </Text>
          <Pressable
            onPress={onExportBackup}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Download size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('backup_export')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('backup_export_subtitle')}
              </Text>
            </View>
          </Pressable>
          <Pressable
            onPress={onImportBackup}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Upload size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('backup_import')}</Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('backup_import_subtitle')}
              </Text>
            </View>
          </Pressable>
          {backupMsg ? (
            <Text
              style={[
                styles.backupMsg,
                { color: theme.textTertiary },
              ]}
            >
              {backupMsg}
            </Text>
          ) : null}

          <Text style={[styles.sectionLabel, { color: theme.textTertiary }]}>
            {t('data_export')}
          </Text>
          <Text style={[styles.exportPrivacyNote, { color: theme.textTertiary }]}>
            {t('data_export_privacy_note')}
          </Text>
          <View style={[styles.exportOptionRow, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <Text style={[styles.exportOptionLabel, { color: theme.textPrimary }]}>{t('cmp_temp')}</Text>
            <SlidingSwitch
              theme={theme}
              value={exportTemperature}
              onValueChange={setExportTemperature}
              accessibilityLabel={t('cmp_temp')}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={exportTemperature ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>
          <View style={[styles.exportOptionRow, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <Text style={[styles.exportOptionLabel, { color: theme.textPrimary }]}>{t('cmp_rain')}</Text>
            <SlidingSwitch
              theme={theme}
              value={exportPrecipitation}
              onValueChange={setExportPrecipitation}
              accessibilityLabel={t('cmp_rain')}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={exportPrecipitation ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>
          <Pressable
            onPress={() => void onExportForecastLog('csv')}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <FileSpreadsheet size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>
                {t('data_export_csv')}
              </Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('data_export_csv_sub')}
              </Text>
            </View>
          </Pressable>
          <Pressable
            onPress={() => void onExportForecastLog('json')}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Braces size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>
                {t('data_export_json')}
              </Text>
            </View>
          </Pressable>

          <LocalQualityDataManager theme={theme} visible={visible && view === 'main'} />

          <Pressable
            onPress={() => void onExportDiagnostics()}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <FileSpreadsheet size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>
                {t('diagnostics_report')}
              </Text>
              <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                {t('diagnostics_report_sub')}
              </Text>
            </View>
          </Pressable>

          <View style={[styles.noteCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <Info size={16} color={theme.textSecondary} strokeWidth={2.2} />
            <Text style={[styles.noteText, { color: theme.textSecondary }]}>
              {t('s_general_note')}
            </Text>
          </View>
        </ScrollView>
      ) : (
        // Sub-views (language / tiles / about / sources) scroll too: the bottom
        // sheet caps at 72% of the screen, so without this the bottom rows are
        // unreachable on shorter displays.
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
        >
          {view === 'language' ? (
            <>
              <SlidingGroup
                theme={theme}
                variant="ring"
                activeIndex={LANGUAGES.findIndex((language) => settings.language === language.key)}
                color={theme.accent}
                strokeWidth={2}
                radius={24}
              >
                {LANGUAGES.map((language, index) => {
                  const active = settings.language === language.key;
                  return (
                    <SlidingItem
                      key={language.key}
                      index={index}
                      onPress={() => {
                        haptics.select();
                        onUpdate({ language: language.key });
                      }}
                      style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}
                      pressedOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <View style={styles.rowTexts}>
                        <Text
                          style={[
                            styles.rowTitle,
                            { color: inputColor },
                            active && { fontFamily: F.bold },
                          ]}
                        >
                          {language.name} ({language.native})
                        </Text>
                      </View>
                      {active ? (
                        <Check size={20} color={theme.accent} strokeWidth={2.6} />
                      ) : null}
                    </SlidingItem>
                  );
                })}
              </SlidingGroup>
              <View style={[styles.noteCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <Info size={16} color={theme.textSecondary} strokeWidth={2.2} />
                <Text style={[styles.noteText, { color: theme.textSecondary }]}>
                  {t('s_lang_note')}
                </Text>
              </View>
            </>
          ) : view === 'about' ? (
            <>
              <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
                  <CloudSun size={20} color={theme.textPrimary} strokeWidth={2} />
                </View>
                <View style={styles.rowTexts}>
                  <Text style={[styles.rowTitle, { color: inputColor }]}>MU Weather</Text>
                  <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                    {t('about_version').replace('{v}', APP_VERSION)}
                  </Text>
                </View>
              </View>
              <View style={[styles.noteCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <Info size={16} color={theme.textSecondary} strokeWidth={2.2} />
                <Text style={[styles.noteText, { color: theme.textSecondary }]}>
                  {t('about_privacy')}
                </Text>
              </View>
              <View style={[styles.noteCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <Info size={16} color={theme.textSecondary} strokeWidth={2.2} />
                <Text style={[styles.noteText, { color: theme.textSecondary }]}>
                  {t('about_sources_note')}
                </Text>
              </View>
              <View style={[styles.noteCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <Info size={16} color={theme.textSecondary} strokeWidth={2.2} />
                <Text style={[styles.noteText, { color: theme.textSecondary }]}>
                  {t('about_license_note')}
                </Text>
              </View>
            </>
          ) : (
            <>
              <Text style={[styles.intro, { color: theme.textSecondary }]}>
                {t('src_intro')}
              </Text>

              <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
                  <CloudSun size={20} color={theme.textPrimary} strokeWidth={2} />
                </View>
                <View style={styles.rowTexts}>
                  <Text style={[styles.rowTitle, { color: inputColor }]}>{t('src_forecast')}</Text>
                  <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                    {t('src_forecast_sub')}
                  </Text>
                </View>
                <StatusChip theme={theme} label={t('chip_active')} tone="active" />
              </View>

              <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
                  <Radar size={20} color={theme.textPrimary} strokeWidth={2} />
                </View>
                <View style={styles.rowTexts}>
                  <Text style={[styles.rowTitle, { color: inputColor }]}>{t('src_metno')}</Text>
                  <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                    {t('src_metno_sub')}
                  </Text>
                  {providerCheck.status === 'ok' && delta !== null ? (
                    <Text
                      style={[
                        styles.deltaText,
                        { color: delta <= 1.5 ? '#5BC98C' : '#F0964E' },
                      ]}
                    >
                      {t('src_met_delta')
                        .replace('{x}', String(Math.round(providerCheck.temperature ?? 0)))
                        .replace('{y}', String(Math.round(primaryTemp ?? 0)))}
                    </Text>
                  ) : null}
                  {accuracyHistory.length >= 2 ? (
                    <View style={styles.sparkRow}>
                      <Canvas style={{ width: 120, height: 30 }}>
                        <SvgPath
                          d={`M ${accuracyHistory
                            .slice(-12)
                            .map((entry, index, array) => {
                              const x = (index / Math.max(array.length - 1, 1)) * 116 + 2;
                              const y = 27 - (Math.min(entry.d, 3) / 3) * 24;
                              return `${x.toFixed(1)},${y.toFixed(1)}`;
                            })
                            .join(' L ')}`}
                          color={theme.accent}
                          strokeWidth={2}
                        />
                      </Canvas>
                      <Text style={[styles.avgText, { color: theme.textTertiary }]}>
                        {t('src_drift')
                          .replace('{d}', avgDelta?.toFixed(1) ?? '--')
                          .replace('{n}', String(accuracyHistory.length))}
                      </Text>
                    </View>
                  ) : null}
                </View>
                {providerCheck.status === 'checking' ? (
                  <StatusChip theme={theme} label={t('chip_syncing')} tone="warn" />
                ) : providerCheck.status === 'ok' ? (
                  <StatusChip theme={theme} label={delta !== null && delta <= 1.5 ? t('chip_match') : t('chip_drift')} tone={delta !== null && delta <= 1.5 ? 'good' : 'warn'} />
                ) : providerCheck.status === 'error' ? (
                  <StatusChip theme={theme} label={t('chip_offline')} tone="off" />
                ) : (
                  <StatusChip theme={theme} label={t('chip_idle')} tone="warn" />
                )}
              </View>

              <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
                  <Gauge size={20} color={theme.textPrimary} strokeWidth={2} />
                </View>
                <View style={styles.rowTexts}>
                  <Text style={[styles.rowTitle, { color: inputColor }]}>{t('src_aqi')}</Text>
                  <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                    {t('src_aqi_sub')}
                  </Text>
                </View>
                <StatusChip theme={theme} label={t('chip_active')} tone="active" />
              </View>

              <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
                  <MapPin size={20} color={theme.textPrimary} strokeWidth={2} />
                </View>
                <View style={styles.rowTexts}>
                  <Text style={[styles.rowTitle, { color: inputColor }]}>{t('src_geo')}</Text>
                  <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                    {t('src_geo_sub')}
                  </Text>
                </View>
                <StatusChip theme={theme} label={t('chip_active')} tone="active" />
              </View>

              <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
                  <Wind size={20} color={theme.textPrimary} strokeWidth={2} />
                </View>
                <View style={styles.rowTexts}>
                  <Text style={[styles.rowTitle, { color: inputColor }]}>{t('src_windy')}</Text>
                  <Text style={[styles.rowSubtitle, { color: theme.textTertiary }]}>
                    {t('src_windy_sub')}
                  </Text>
                </View>
                <StatusChip theme={theme} label={t('chip_active')} tone="active" />
              </View>

              <View style={[styles.noteCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <Info size={16} color={theme.textSecondary} strokeWidth={2.2} />
                <Text style={[styles.noteText, { color: theme.textSecondary }]}>
                  {updatedLabel} · {t('src_footer')}
                </Text>
              </View>
            </>
          )}
        </ScrollView>
      )}
    </Overlay>
  );
}

const styles = StyleSheet.create({
  grabberWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  grabber: {
    width: 40,
    height: 4,
    borderRadius: 2,
    opacity: 0.5,
  },
  scrollArea: {
    flexGrow: 0,
  },
  scrollContent: {
    paddingBottom: 8,
  },
  title: {
    fontSize: 21,
    fontFamily: F.bold,
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  backButton: {
    padding: 8,
  },
  backupMsg: {
    fontSize: 11.5,
    fontFamily: F.regular,
    marginTop: 8,
    marginLeft: 24,
  },
  exportPrivacyNote: {
    fontSize: 11.5,
    lineHeight: 16,
    paddingHorizontal: 24,
    marginBottom: 4,
  },
  exportOptionRow: {
    minHeight: 48,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  exportOptionLabel: {
    flex: 1,
    fontSize: 13,
    fontFamily: F.medium,
  },
  sectionLabel: {
    fontSize: 11,
    fontFamily: F.bold,
    letterSpacing: 1.6,
    paddingHorizontal: 24,
    paddingTop: 14,
    paddingBottom: 8,
  },
  intro: {
    fontSize: 13,
    lineHeight: 19,
    paddingHorizontal: 24,
    paddingTop: 2,
    paddingBottom: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    borderRadius: 24,
    borderWidth: 1,
    paddingVertical: 13,
    paddingHorizontal: 16,
    marginHorizontal: 16,
    marginBottom: 8,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTexts: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15.5,
    fontFamily: F.semibold,
  },
  rowSubtitle: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  deltaText: {
    fontSize: 11.5,
    fontFamily: F.semibold,
    marginTop: 2,
  },
  sparkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  avgText: {
    fontSize: 11,
    flex: 1,
  },
  badge: {
    borderRadius: 999,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  themeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderRadius: 24,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 8,
    marginHorizontal: 16,
    marginBottom: 8,
  },
  themeGridItem: {
    width: '25%',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 6,
  },
  themeSwatchRing: {
    width: 60,
    height: 60,
    borderRadius: 999,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeSwatch: {
    width: 46,
    height: 46,
    borderRadius: 999,
  },
  themeSwatchLabel: {
    fontSize: 11,
    fontFamily: F.medium,
  },
  segmentRow: {
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  modelChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  modelChip: {
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 13,
  },
  modelChipLabel: {
    fontSize: 12.5,
    fontFamily: F.semibold,
  },
  bgScroller: {
    flexGrow: 0,
    marginBottom: 10,
  },
  bgSwatchRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 12,
  },
  bgSwatchWrap: {
    alignItems: 'center',
    gap: 6,
    width: 68,
  },
  bgSwatch: {
    width: 64,
    height: 44,
    borderRadius: 14,
    borderWidth: 3,
  },
  bgSwatchActive: {
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  bgSwatchLabel: {
    fontSize: 11,
    fontFamily: F.medium,
  },
  segmentWrap: {
    flexDirection: 'row',
    borderRadius: 999,
    padding: 4,
    gap: 2,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: 999,
  },
  segmentText: {
    fontSize: 12.5,
    fontFamily: F.medium,
  },
  badgeText: {
    fontSize: 10,
    fontFamily: F.bold,
    letterSpacing: 1.2,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 9,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 10,
    fontFamily: F.bold,
    letterSpacing: 0.8,
  },
  noteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 22,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginHorizontal: 16,
    marginTop: 6,
    marginBottom: 24,
  },
  noteText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    minHeight: 46,
    marginBottom: 4,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    fontFamily: F.regular,
    paddingVertical: 10,
  },
});
