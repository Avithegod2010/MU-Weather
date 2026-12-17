import { SlidingGroup, SlidingItem, SlidingTarget } from './Sliding';
import { SlidingSwitch } from './SlidingSwitch';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { F } from '../theme/typography';
import {
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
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
  WifiOff,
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
  Users,
  Send,
  Bug,
  Lightbulb,
  MessageCircle,
  Code,
  Globe,
  ExternalLink,
  Share as ShareIcon,
} from '../utils/uiIcons';
import type { LucideIcon } from 'lucide-react-native';
import appJson from '../app.json';
import { ActivityIndicator, Linking, Share as RNShare, TextInput } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  BACKGROUND_REFRESH_OPTIONS,
  WEATHER_REFRESH_OPTIONS,
  effectiveLanguage,
} from '../hooks/useSettings';
import type { AppUpdateState } from '../hooks/useAppUpdate';
import type { AppMode } from '../config/appModes';
import { PACKAGE_NAME } from '../hooks/useAppUpdate';
import { RELEASES_PAGE } from '../utils/appUpdate';
import { openInstallPermissionSettings } from '../utils/installUpdate';
import { Overlay, mutedTextInk, overlayTextSurfaces, panelTextInk, readableTone } from './Overlay';
import { ProviderStatusCard } from './ProviderStatusCard';
import { haptics } from '../utils/haptics';
import { cancelDigest, type AccuracyEntry } from '../hooks/useDigest';
import type { AppSettings } from '../hooks/useSettings';
import { DETAIL_ANIM_OPTIONS } from '../utils/detailAnimations';
import { BACKGROUND_OPTIONS } from '../config/backgrounds';
import { COLOR_THEMES } from '../config/colorThemes';
import { getLanguage, LANGUAGES, t, type StringKey } from '../utils/i18n';
import { MODEL_KEYS, MODEL_LABELS } from '../api/providers';
import { formatClockParts } from '../utils/format';
import { exportSettings, importSettings } from '../utils/backup';
import { writeForecastLogExport, type DataExportFormat } from '../utils/dataExport';
import { writeDiagnosticsReport } from '../utils/debugBundle';
import { LocalQualityDataManager } from './LocalQualityDataManager';
import type { ProviderCheck } from '../api/providers';
import type { AppTheme } from '../theme/palettes';
import type { WeatherBundle } from '../api/types';
import type { EnsembleState } from '../hooks/useEnsemble';
import type { MeteoAlarmState } from '../hooks/useMeteoAlarm';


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

/** Pure cache stores that may be cleared without touching user data. */
const CACHE_KEY_SUFFIXES = [
  'last_weather_v1',
  'aqi_history_v1',
  'ensemble_v1',
  'compare_cache_v1',
  'past_days_cache_v1',
  'records_cache_v1',
  'marine_v1',
  'year_days_v1',
  'on_this_day_v1',
  'historical_days_v1',
  'city_snapshots_v1',
  'widget_radar_v1',
  'widget_stamps_v1',
] as const;
const CACHE_KEY_PREFIX = '@mu_weather/';
const CACHE_KEYS: readonly string[] = CACHE_KEY_SUFFIXES.map(
  (suffix) => `${CACHE_KEY_PREFIX}${suffix}`,
);

/** Read-only provider credits shown in Data sources. */
const CREDIT_KEYS: StringKey[] = [
  'source_openmeteo',
  'source_cams',
  'source_cmip6',
  'source_marine',
  'source_rainviewer',
  'source_meteoalarm',
  'source_metno',
  'source_nws',
  'source_canada',
  'source_swpc',
  'source_carto',
];

function intervalLabel(minutes: number): string {
  return t('perf_interval').replace('{n}', String(minutes));
}

/** Hermes has no reliable TextEncoder: count UTF-8 code units by hand. */
function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length) {
      const pair = value.charCodeAt(i + 1);
      if (pair >= 0xdc00 && pair <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function formatCacheSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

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
  /** In-app update state, owned by the screen so a launch check can run headless. */
  update?: AppUpdateState;
  /** Opens the full alerts screen: every rule, quiet hours and the delivery history. */
  onOpenAlerts?: () => void;
  /** Opens the multi-model comparison screen from the forecast-model section. */
  onOpenModelComparison?: () => void;
  /**
   * Live feed state for the provider-status card in Data sources. Each is
   * optional: the card is omitted entirely until the screen supplies all of
   * them, so the sheet keeps working on its own.
   */
  weather?: WeatherBundle | null;
  ensemble?: EnsembleState;
  officialWarnings?: MeteoAlarmState;
  secondaryProvider?: ProviderCheck;
  /** Clock for the freshness ages. Defaults to a local minute tick. */
  now?: number;
}

async function ensureNotificationPermission(): Promise<boolean> {
  const { status } = await Notifications.getPermissionsAsync();
  if (status === 'granted') return true;
  const { status: requested } = await Notifications.requestPermissionsAsync();
  return requested === 'granted';
}

type SheetView = 'main' | 'sources' | 'language' | 'about' | 'community';

/** Everything the community screen links to. Kept in one place so the URLs are auditable. */
const COMMUNITY_LINKS = {
  telegram: 'https://t.me/avithegod_github',
  newBug: 'https://github.com/Avithegod2010/MU-Weather/issues/new?labels=bug&title=%5BBug%5D%20',
  newFeature:
    'https://github.com/Avithegod2010/MU-Weather/issues/new?labels=enhancement&title=%5BFeature%5D%20',
  issues: 'https://github.com/Avithegod2010/MU-Weather/issues',
  repo: 'https://github.com/Avithegod2010/MU-Weather',
  profile: 'https://github.com/Avithegod2010?tab=repositories',
  appLink: 'https://github.com/Avithegod2010/MU-Weather/releases/latest',
} as const;

/** App version shown in the About view (kept in sync with app.json). */
const APP_VERSION: string = appJson.expo.version;

/**
 * Where a search result can take you inside the main list. Every entry that
 * used to point at 'main' now carries an anchor, because scrolling to a section
 * is the only thing a result can usefully do when the control has no screen.
 */
type SettingsAnchor =
  | 'appearance'
  | 'density'
  | 'haptics'
  | 'models'
  | 'notifications'
  | 'language'
  | 'units'
  | 'temperature'
  | 'wind'
  | 'pressure'
  | 'clock'
  | 'perf'
  | 'updates';

type SettingsTarget = SheetView | 'dashboard' | 'setup' | 'alerts';

/**
 * What the settings search can find. The label is always translated, so the
 * search works in the user's own language; the aliases add English terms (and
 * the everyday synonym users reach for) on top.
 */
interface SettingsSearchEntry {
  key: string;
  labelKey: StringKey;
  aliases: string[];
  target: SettingsTarget;
  /** Main-list row to scroll to. Required for every 'main' target. */
  anchor?: SettingsAnchor;
  Icon: LucideIcon;
}

const SETTINGS_SEARCH: SettingsSearchEntry[] = [
  { key: 'language', labelKey: 's_language', aliases: ['language', 'locale'], target: 'language', Icon: Languages },
  { key: 'systemLang', labelKey: 's_language_system', aliases: ['system language', 'device language'], target: 'main', anchor: 'language', Icon: SlidersHorizontal },
  { key: 'dashboard', labelKey: 'dash_edit', aliases: ['cards', 'arrange', 'order', 'layout', 'dashboard', 'widgets'], target: 'dashboard', Icon: LayoutGrid },
  { key: 'units', labelKey: 's_unit_presets', aliases: ['units', 'metric', 'imperial'], target: 'main', anchor: 'units', Icon: Gauge },
  { key: 'temperature', labelKey: 's_temp', aliases: ['temperature', 'celsius', 'fahrenheit'], target: 'main', anchor: 'temperature', Icon: Thermometer },
  { key: 'wind', labelKey: 's_wind', aliases: ['wind', 'beaufort'], target: 'main', anchor: 'wind', Icon: Wind },
  { key: 'pressure', labelKey: 's_pressure', aliases: ['pressure', 'barometer'], target: 'main', anchor: 'pressure', Icon: Gauge },
  { key: 'clock', labelKey: 's_clock', aliases: ['clock', 'time format'], target: 'main', anchor: 'clock', Icon: Clock },
  { key: 'theme', labelKey: 's_theme', aliases: ['theme', 'dark', 'light', 'colour', 'color'], target: 'main', anchor: 'appearance', Icon: Palette },
  { key: 'density', labelKey: 's_density', aliases: ['density', 'compact'], target: 'main', anchor: 'density', Icon: Rows3 },
  { key: 'haptics', labelKey: 's_haptics', aliases: ['haptics', 'vibration'], target: 'main', anchor: 'haptics', Icon: Vibrate },
  // Every alert control lives on the alerts screen; opening it is the useful answer.
  { key: 'notifications', labelKey: 's_bgalerts', aliases: ['notifications', 'alerts', 'background'], target: 'alerts', Icon: Bell },
  { key: 'digest', labelKey: 's_digest', aliases: ['digest', 'daily summary'], target: 'main', anchor: 'notifications', Icon: Sun },
  { key: 'quiet', labelKey: 's_quiet_hours', aliases: ['quiet hours', 'silent'], target: 'alerts', Icon: Bell },
  { key: 'custom', labelKey: 's_custom_alerts', aliases: ['custom alert', 'rule'], target: 'alerts', Icon: Zap },
  { key: 'sunrise', labelKey: 's_sunrise_alarm', aliases: ['sunrise', 'alarm', 'wake'], target: 'main', anchor: 'notifications', Icon: Sunrise },
  { key: 'sources', labelKey: 's_sources', aliases: ['sources', 'data', 'providers'], target: 'sources', Icon: Database },
  { key: 'about', labelKey: 'about_title', aliases: ['about', 'version', 'privacy'], target: 'about', Icon: Info },
  // A search result must never fire an external action: translation reports go
  // through the community screen, which shows the row and its note.
  { key: 'translation', labelKey: 'tf_title', aliases: ['translation', 'translate', 'language error'], target: 'community', Icon: Languages },
  { key: 'community', labelKey: 'community_title', aliases: ['community', 'support', 'telegram', 'feedback', 'contact', 'bug', 'feature'], target: 'community', Icon: Users },
  { key: 'updates', labelKey: 'update_sec', aliases: ['update', 'upgrade', 'version', 'release'], target: 'main', anchor: 'updates', Icon: Download },
  { key: 'perfLowData', labelKey: 'perf_low_data', aliases: ['data', 'low data', 'mobile data', 'saver', 'traffic'], target: 'main', anchor: 'perf', Icon: WifiOff },
  { key: 'perfWeatherRefresh', labelKey: 'perf_weather_refresh', aliases: ['refresh', 'data', 'forecast interval', 'update frequency', 'minutes'], target: 'main', anchor: 'perf', Icon: Clock },
  { key: 'perfBackgroundRefresh', labelKey: 'perf_background_refresh', aliases: ['refresh', 'data', 'background update', 'update frequency', 'minutes'], target: 'main', anchor: 'perf', Icon: RefreshCw },
  { key: 'perfBattery', labelKey: 'perf_battery_saver', aliases: ['battery', 'power', 'energy', 'saver'], target: 'main', anchor: 'perf', Icon: Zap },
  { key: 'perfCache', labelKey: 'perf_cache', aliases: ['cache', 'data', 'storage', 'clear', 'space'], target: 'main', anchor: 'perf', Icon: Database },
  { key: 'perfLocation', labelKey: 'perf_diagnostics_location', aliases: ['location', 'data', 'coordinates', 'city', 'privacy', 'diagnostics'], target: 'main', anchor: 'perf', Icon: MapPin },
  { key: 'credits', labelKey: 'diag_sources', aliases: ['credits', 'sources', 'data', 'attribution', 'providers'], target: 'sources', Icon: Globe },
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
            accessibilityLabel={option.label}
            accessibilityState={{ selected: active }}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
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

/**
 * A section heading label plus the control it introduces. Caption rows used to
 * carry full card chrome (border, padding, icon tile) while doing nothing when
 * tapped, which read as a broken button; the text is kept, the button is not.
 */
function SubHeader({
  title,
  subtitle,
  color,
  subColor,
}: {
  title: string;
  subtitle?: string;
  color: string;
  subColor: string;
}) {
  return (
    <View style={styles.subHeader}>
      <Text style={[styles.subHeaderTitle, { color }]}>{title}</Text>
      {subtitle ? <Text style={[styles.subHeaderSubtitle, { color: subColor }]}>{subtitle}</Text> : null}
    </View>
  );
}

/**
 * Small status pill. `color` is passed in already fitted to the surfaces behind
 * it: these accents are tuned for dots (3:1), and as text they fall under the
 * body-text minimum on a light sheet.
 */
function StatusChip({ theme, label, color }: { theme: AppTheme; label: string; color: string }) {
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
  update,
  onOpenAlerts,
  onOpenModelComparison,
  weather,
  ensemble,
  officialWarnings,
  secondaryProvider,
  now,
}: SettingsSheetProps) {
  const inputColor = panelTextInk(theme);
  const [view, setView] = useState<SheetView>('main');
  const [settingsQuery, setSettingsQuery] = useState('');
  const [reportProblem, setReportProblem] = useState(false);
  const [linkProblem, setLinkProblem] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [pendingAnchor, setPendingAnchor] = useState<SettingsAnchor | null>(null);
  const scrollRef = useRef<ScrollView | null>(null);
  /** Row offsets inside the main list, captured on layout for search jumps. */
  const anchorOffsets = useRef<Map<SettingsAnchor, number>>(new Map());
  const [clockNow, setClockNow] = useState(() => Date.now());

  /**
   * Muted ink measured against the sheet's real surfaces (panel, card, chip).
   * The theme's tertiary tier is fitted to cards over the weather gradient, not
   * over this fixed panel, so subtitles here can land under 4.5:1.
   */
  const mutedInk = useMemo(() => mutedTextInk(theme), [theme]);
  /** Semantic accents fitted for use as text, not as dots. */
  const tones = useMemo(() => {
    const surfaces = overlayTextSurfaces(theme);
    return {
      good: readableTone('#5BC98C', surfaces),
      warn: readableTone('#F0964E', surfaces),
      off: readableTone('#E85F5F', surfaces),
    };
  }, [theme]);

  /** Freshness ages tick while the sheet is open; the screen may pass its own clock. */
  useEffect(() => {
    if (!visible) return;
    const timer = setInterval(() => setClockNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [visible]);
  const statusNow = now ?? clockNow;

  /**
   * Android back walks one level at a time. Without a listener of its own the
   * sheet let the screen behind it close the whole thing, so a sub-view was a
   * one-way trip.
   *
   * The listener is only registered while a sub-view is open, and that matters:
   * BackHandler runs the most recently added handler first, and the screen's own
   * handler is re-registered (after this one) whenever the sheet opens. Opening
   * a sub-view is a later commit with no rival registration, so this handler is
   * first in line exactly when it needs to be; on 'main' there is no handler
   * here and the screen closes the sheet as before.
   */
  useEffect(() => {
    if (!visible || view === 'main') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setView('main');
      return true;
    });
    return () => subscription.remove();
  }, [visible, view]);

  /**
   * The sheet is reused between opens, so transient state must not survive a
   * close: reopening used to land in the last sub-view with the last search.
   */
  useEffect(() => {
    if (visible) return;
    setView('main');
    setSettingsQuery('');
    setPendingAnchor(null);
    setBackupMsg(null);
    setReportProblem(false);
    setLinkProblem(false);
  }, [visible]);

  /** A search jump can only scroll once the freshly cleared list has laid out. */
  useEffect(() => {
    if (pendingAnchor === null) return;
    const timer = setTimeout(() => {
      const y = anchorOffsets.current.get(pendingAnchor);
      setPendingAnchor(null);
      if (y !== undefined) {
        scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [pendingAnchor]);

  const rememberAnchor = (id: SettingsAnchor, y: number) => {
    anchorOffsets.current.set(id, y);
  };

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
    if (entry.target === 'alerts') {
      if (onOpenAlerts) {
        onOpenAlerts();
        return;
      }
      // No alert screen wired: land on the notification rows instead of nothing.
      setView('main');
      setPendingAnchor('notifications');
      return;
    }
    if (entry.anchor) {
      setView('main');
      setPendingAnchor(entry.anchor);
      return;
    }
    setView(entry.target);
  };

  /**
   * Opens a web destination, and says so when there is nothing to open it with.
   * `Linking.openURL` rejects on a device with no browser instead of failing
   * silently, so the community screen would otherwise look broken.
   */
  const openLink = async (url: string) => {
    haptics.select();
    try {
      await Linking.openURL(url);
      setLinkProblem(false);
    } catch {
      setLinkProblem(true);
    }
  };

  const shareApp = async () => {
    haptics.select();
    try {
      await RNShare.share({ message: `MU Weather - ${COMMUNITY_LINKS.appLink}` });
    } catch {
      // Dismissing the share sheet is not an error.
    }
  };

  /**
   * Copy and behaviour of the update row. One place, so the title, the hint and
   * what a tap does can never disagree - a row that says "Version 2.0 is
   * available" must install, not re-check.
   */
  const updateRow = (() => {
    const status = update?.status;
    if (!status) {
      return {
        title: t('update_check'),
        subtitle: t('update_check_sub').replace('{v}', APP_VERSION),
        busy: false,
        onPress: () => undefined,
      };
    }
    switch (status.kind) {
      case 'checking':
        return { title: t('update_checking'), subtitle: '', busy: true, onPress: () => undefined };
      case 'downloading':
        return {
          title: t('update_check'),
          subtitle: t('update_downloading').replace('{n}', String(Math.round(status.progress * 100))),
          busy: true,
          onPress: () => undefined,
        };
      case 'available':
        return {
          title: t('update_available').replace('{v}', status.info.version),
          subtitle: t('update_available_sub'),
          busy: false,
          onPress: () => void update?.download(),
        };
      case 'downloaded':
        return {
          title: t('update_ready').replace('{v}', status.info.version),
          subtitle: t('update_ready_sub'),
          busy: false,
          onPress: () => void update?.install(),
        };
      case 'current':
        return {
          title: t('update_current'),
          subtitle: t('update_current_sub').replace(
            '{time}',
            new Date(status.checkedAt).toLocaleTimeString(getLanguage(), {
              hour: '2-digit',
              minute: '2-digit',
            }),
          ),
          busy: false,
          onPress: () => void update?.check(),
        };
      case 'error': {
        const key =
          status.reason === 'offline'
            ? 'update_err_offline'
            : status.reason === 'http'
              ? 'update_err_http'
              : status.reason === 'shape'
                ? 'update_err_shape'
                : status.reason === 'permission'
                  ? 'update_err_permission'
                  : 'update_err_download';
        return {
          title: t('update_check'),
          subtitle: t(key),
          busy: false,
          onPress: () => void openLink(RELEASES_PAGE),
        };
      }
      default:
        return {
          title: t('update_check'),
          subtitle: t('update_check_sub').replace('{v}', update?.currentVersion ?? APP_VERSION),
          busy: false,
          onPress: () => void update?.check(),
        };
    }
  })();

  /** One row of the community screen: icon, title, subtitle, chevron. */
  const renderCommunityRow = (
    key: string,
    Icon: LucideIcon,
    titleKey: StringKey,
    subKey: StringKey,
    action: () => void,
  ) => (
    <Pressable
      key={key}
      onPress={action}
      accessibilityRole="button"
      accessibilityLabel={`${t(titleKey)}. ${t(subKey)}`}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
        pressed && { opacity: 0.75 },
      ]}
    >
      <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
        <Icon size={20} color={theme.textPrimary} strokeWidth={2} />
      </View>
      <View style={styles.rowTexts}>
        <Text style={[styles.rowTitle, { color: inputColor }]}>{t(titleKey)}</Text>
        <Text style={[styles.rowSubtitle, { color: mutedInk }]}>{t(subKey)}</Text>
      </View>
      <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
    </Pressable>
  );
  const [exportTemperature, setExportTemperature] = useState(true);
  const [exportPrecipitation, setExportPrecipitation] = useState(true);
  /** One preview player at a time; released when the next tone plays or the sheet closes. */
  const previewRef = useRef<AudioPlayer | null>(null);
  const stopPreview = () => {
    try {
      previewRef.current?.release();
    } catch {
      // Releasing twice is harmless; the OS handle may already be gone.
    }
    previewRef.current = null;
  };
  useEffect(() => {
    if (visible) return;
    stopPreview();
  }, [visible]);
  useEffect(() => () => stopPreview(), []);
  const previewAlarmSound = (key: string) => {
    haptics.select();
    const source = ALARM_PREVIEW_SOURCES[key];
    if (!source) return;
    try {
      stopPreview();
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
      const uri = await writeDiagnosticsReport({
        includeLocation: settings.diagnosticsIncludeLocation === true,
      });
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

  /** Removes only pure caches - never settings, journal, alerts or logs. */
  const clearWeatherCaches = async () => {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const targets = keys.filter((key) => CACHE_KEYS.includes(key));
      if (targets.length > 0) await AsyncStorage.multiRemove(targets);
      haptics.success();
      Alert.alert(t('perf_cache_cleared'), t('perf_cache_keeps'));
    } catch {
      showBackupMsg(t('data_export_failed'));
    }
  };

  const inspectCache = async () => {
    try {
      const keys = await AsyncStorage.getAllKeys();
      // Count what the clear button actually removes. Counting every
      // @mu_weather/* key would include settings and journals, making the
      // "weather cache" figure larger than anything this action can free.
      const appKeys = keys.filter((key) => key.startsWith(CACHE_KEY_PREFIX) && CACHE_KEYS.includes(key));
      let bytes = 0;
      if (appKeys.length > 0) {
        const entries = await AsyncStorage.multiGet(appKeys);
        for (const [, value] of entries) {
          if (value) bytes += utf8ByteLength(value);
        }
      }
      Alert.alert(t('perf_cache'), t('perf_cache_usage').replace('{n}', formatCacheSize(bytes)), [
        {
          text: t('perf_cache_clear'),
          onPress: () => {
            void clearWeatherCaches();
          },
        },
        { text: t('backup_cancel'), style: 'cancel' },
      ]);
    } catch {
      showBackupMsg(t('data_export_failed'));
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

  if (settings.appMode === 'simple' && view === 'main') {
    const simpleLanguage =
      LANGUAGES.find((option) => option.key === effectiveLanguage(settings))?.native ?? 'English';
    return (
      <Overlay theme={theme} visible={visible} onClose={onClose} panelStyle="bottom" fullScreen>
        <View style={styles.titleRow}>
          <Pressable
            onPress={() => {
              haptics.select();
              onClose();
            }}
            hitSlop={8}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel={t('a11y_close')}
          >
            <ChevronLeft size={24} color={inputColor} strokeWidth={2.4} />
          </Pressable>
          <Text style={[styles.title, { color: inputColor, flex: 1 }]} numberOfLines={1}>
            {t('s_title')}
          </Text>
        </View>
        <KeyboardAvoidingView
          style={styles.scrollHost}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
              {t('mode_switch')}
            </Text>
            <Text style={[styles.captionLine, { color: mutedInk }]}>{t('mode_switch_sub')}</Text>
            <View style={styles.segmentRow}>
              <Segmented
                theme={theme}
                options={[
                  { value: 'simple', label: t('mode_simple') },
                  { value: 'advanced', label: t('mode_advanced') },
                ]}
                value={settings.appMode}
                onChange={(value) => {
                  haptics.select();
                  onUpdate({ appMode: value as AppMode, modePromptSeen: true });
                }}
              />
            </View>

            <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
              {t('s_unit_presets')}
            </Text>
            <Text style={[styles.captionLine, { color: mutedInk }]}>{t('s_unit_presets_sub')}</Text>
            <View style={styles.segmentRow}>
              <Segmented
                theme={theme}
                options={[
                  { value: 'metric', label: t('preset_metric') },
                  { value: 'us', label: t('preset_us') },
                  { value: 'uk', label: t('preset_uk') },
                ]}
                value={activeUnitPreset ?? ''}
                onChange={(value) => {
                  const patch = UNIT_PRESETS[value];
                  if (patch) {
                    haptics.select();
                    onUpdate(patch);
                  }
                }}
              />
            </View>

            <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
              {t('s_theme')}
            </Text>
            <Text style={[styles.captionLine, { color: mutedInk }]}>{t('s_theme_sub')}</Text>
            <View style={styles.segmentRow}>
              <Segmented
                theme={theme}
                options={[
                  { value: 'system', label: t('theme_system') },
                  { value: 'light', label: t('theme_light') },
                  { value: 'dark', label: t('theme_dark') },
                ]}
                value={settings.themeMode}
                onChange={(value) => {
                  haptics.select();
                  onUpdate({ themeMode: value as AppSettings['themeMode'] });
                }}
              />
            </View>

            <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
              <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
                <Sunrise size={20} color={theme.textPrimary} strokeWidth={2} />
              </View>
              <View style={styles.rowTexts}>
                <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_sky_motion')}</Text>
                <Text style={[styles.rowSubtitle, { color: mutedInk }]}>{t('s_sky_motion_sub')}</Text>
              </View>
              <SlidingSwitch
                theme={theme}
                accessibilityLabel={t('s_sky_motion')}
                value={ready ? settings.skyMotion : true}
                onValueChange={(value) => onUpdate({ skyMotion: value })}
                trackColor={{ true: theme.accent, false: theme.trackColor }}
                thumbColor={settings.skyMotion ? '#FFFFFF' : theme.textTertiary}
                ios_backgroundColor={theme.trackColor}
              />
            </View>

            <Pressable
              onPress={() => {
                haptics.select();
                setView('language');
              }}
              accessibilityRole="button"
              accessibilityLabel={t('s_language')}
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
                <Text style={[styles.rowSubtitle, { color: mutedInk }]}>{simpleLanguage}</Text>
              </View>
              <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
            </Pressable>

            {onOpenAlerts ? (
              <Pressable
                onPress={() => {
                  haptics.select();
                  onOpenAlerts();
                }}
                accessibilityRole="button"
                accessibilityLabel={t('s_sec_notifications')}
                style={({ pressed }) => [
                  styles.row,
                  { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
                  <Bell size={20} color={theme.textPrimary} strokeWidth={2} />
                </View>
                <View style={styles.rowTexts}>
                  <Text style={[styles.rowTitle, { color: inputColor }]}>
                    {t('s_sec_notifications')}
                  </Text>
                  <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                    {t('s_bgalerts_sub')}
                  </Text>
                </View>
                <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => {
                haptics.select();
                setView('about');
              }}
              accessibilityRole="button"
              accessibilityLabel={t('about_title')}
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
                <Text style={[styles.rowTitle, { color: inputColor }]}>{t('about_title')}</Text>
                <Text style={[styles.rowSubtitle, { color: mutedInk }]}>{APP_VERSION}</Text>
              </View>
              <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
            </Pressable>

            <Pressable
              onPress={() => {
                haptics.select();
                onRestartSetup();
              }}
              accessibilityRole="button"
              accessibilityLabel={t('ob2_restart')}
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
                <Text style={[styles.rowSubtitle, { color: mutedInk }]}>{t('ob2_restart_sub')}</Text>
              </View>
            </Pressable>

            <View style={[styles.noteCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
              <Info size={16} color={theme.textSecondary} strokeWidth={2.2} />
              <Text style={[styles.noteText, { color: theme.textSecondary }]}>
                {t('s_general_note')}
              </Text>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Overlay>
    );
  }

  return (
    <Overlay theme={theme} visible={visible} onClose={onClose} panelStyle="bottom" fullScreen>
      {view === 'main' ? (
        // A full-height route needs a real Back control at the top, not a
        // grabber that implies a dismissible sheet.
        <View style={styles.titleRow}>
          <Pressable
            onPress={() => {
              haptics.select();
              onClose();
            }}
            hitSlop={8}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel={t('a11y_close')}
          >
            <ChevronLeft size={24} color={inputColor} strokeWidth={2.4} />
          </Pressable>
          <Text style={[styles.title, { color: inputColor, flex: 1 }]} numberOfLines={1}>
            {t('s_title')}
          </Text>
        </View>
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
                : view === 'community'
                  ? t('community_title')
                  : t('s_language')}
          </Text>
        </View>
      )}

      {view === 'main' ? (
        <KeyboardAvoidingView
          style={styles.scrollHost}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            ref={scrollRef}
            style={styles.scrollArea}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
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
                  hitSlop={4}
                  style={styles.searchClear}
                >
                  <X size={16} color={theme.textTertiary} strokeWidth={2.4} />
                </Pressable>
              ) : null}
            </View>

          {settingsRank.length > 0 ? (
            settingsMatches.length > 0 ? (
              <>
                <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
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

          <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
            {t('mode_switch')}
          </Text>
          <Text style={[styles.captionLine, { color: mutedInk }]}>{t('mode_switch_sub')}</Text>
          <View style={styles.segmentRow}>
            <Segmented
              theme={theme}
              options={[
                { value: 'simple', label: t('mode_simple') },
                { value: 'advanced', label: t('mode_advanced') },
              ]}
              value={settings.appMode}
              onChange={(value) => {
                haptics.select();
                onUpdate({ appMode: value as AppMode, modePromptSeen: true });
              }}
            />
          </View>

          {/* Appearance: everything that changes how the app looks. */}
          <Text
            style={[styles.sectionLabel, { color: theme.textSecondary }]}
            onLayout={(event) => rememberAnchor('appearance', event.nativeEvent.layout.y)}
          >
            {t('s_sec_appearance')}
          </Text>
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
          <SubHeader
            title={t('s_theme')}
            subtitle={t('s_theme_sub')}
            color={inputColor}
            subColor={mutedInk}
          />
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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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

          <SubHeader
            title={t('s_appstyle')}
            subtitle={t('s_appstyle_sub')}
            color={inputColor}
            subColor={mutedInk}
          />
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

          <SubHeader
            title={t('s_homebg')}
            subtitle={t('s_homebg_sub')}
            color={inputColor}
            subColor={mutedInk}
          />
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

          {/* Animated sky belongs with the other look-and-feel switches. */}
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Sunrise size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_sky_motion')}</Text>
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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

          <SubHeader
            title={t('s_tileanim')}
            subtitle={t('s_tileanim_sub')}
            color={inputColor}
            subColor={mutedInk}
          />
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

          <View onLayout={(event) => rememberAnchor('density', event.nativeEvent.layout.y)}>
            <SubHeader
              title={t('s_density')}
              subtitle={t('s_density_sub')}
              color={inputColor}
              subColor={mutedInk}
            />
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

          <SubHeader
            title={t('icon_style')}
            subtitle={t('icon_style_subtitle')}
            color={inputColor}
            subColor={mutedInk}
          />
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

          {/* Snark moved here from General: it changes the app's voice, not its units. */}
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Sparkles size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_snark')}</Text>
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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

          {/* Dashboard: its own group rather than the tail of Appearance. */}
          <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
            {t('dash_title')}
          </Text>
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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                {t('dash_intro')}
              </Text>
            </View>
            <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
          </Pressable>

          {/* ── bot1: ensemble + multi-model ── */}
          <Text
            style={[styles.sectionLabel, { color: theme.textSecondary }]}
            onLayout={(event) => rememberAnchor('models', event.nativeEvent.layout.y)}
          >
            {t('mc_eyebrow')}
          </Text>
          <Text style={[styles.captionLine, { color: mutedInk }]}>{t('s_models_sub')}</Text>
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
          {onOpenModelComparison ? (
            <Pressable
              onPress={() => {
                haptics.select();
                onOpenModelComparison();
              }}
              accessibilityRole="button"
              accessibilityLabel={`${t('mc_title')}. ${t('mc_caption')}`}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
                pressed && { opacity: 0.75 },
              ]}
            >
              <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
                <TrendingUp size={20} color={theme.textPrimary} strokeWidth={2} />
              </View>
              <View style={styles.rowTexts}>
                <Text style={[styles.rowTitle, { color: inputColor }]}>{t('mc_title')}</Text>
                <Text style={[styles.rowSubtitle, { color: mutedInk }]}>{t('mc_caption')}</Text>
              </View>
              <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
            </Pressable>
          ) : null}

          {/* Haptics: its own interaction grouping, out of the appearance stack. */}
          <Text
            style={[styles.sectionLabel, { color: theme.textSecondary }]}
            onLayout={(event) => rememberAnchor('haptics', event.nativeEvent.layout.y)}
          >
            {t('s_sec_interaction')}
          </Text>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Vibrate size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_haptics')}</Text>
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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

          <Text
            style={[styles.sectionLabel, { color: theme.textSecondary }]}
            onLayout={(event) => rememberAnchor('notifications', event.nativeEvent.layout.y)}
          >
            {t('s_sec_notifications')}
          </Text>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <RefreshCw size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_bgalerts')}</Text>
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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
                    <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                      {t('s_sunrise_preview_sub')}
                    </Text>
                  </View>
                </Pressable>
              ) : null}
            </>
          ) : null}

          {/*
            Every rule, the quiet-hours window and the delivery history live on the
            alerts screen. Without this row that screen was unreachable from
            Settings, so the toggles here looked like the whole story.
          */}
          <Pressable
            onPress={() => {
              haptics.select();
              if (onOpenAlerts) {
                onOpenAlerts();
              } else {
                setPendingAnchor('notifications');
              }
            }}
            accessibilityRole="button"
            accessibilityLabel={`${t('alerts_title')}. ${t('alerts_intro')}`}
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: theme.chipBg, borderColor: theme.accent },
              pressed && { opacity: 0.8 },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: theme.cardBg }]}>
              <Bell size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('alerts_title')}</Text>
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>{t('alerts_intro')}</Text>
            </View>
            <ChevronRight size={20} color={theme.textPrimary} strokeWidth={2.2} />
          </Pressable>

          <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>{t('s_sec_native')}</Text>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Zap size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_native_tile')}</Text>
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                {t('s_native_tile_sub')}
              </Text>
            </View>
            <SlidingSwitch
              theme={theme}
              accessibilityLabel={t('s_native_tile')}
              value={ready ? settings.quickSettingsTileEnabled : false}
              onValueChange={(value) => {
                haptics.light();
                onUpdate({ quickSettingsTileEnabled: value });
              }}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.quickSettingsTileEnabled ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Bell size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_native_persistent')}</Text>
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                {t('s_native_persistent_sub')}
              </Text>
            </View>
            <SlidingSwitch
              theme={theme}
              accessibilityLabel={t('s_native_persistent')}
              value={ready ? settings.persistentWeatherEnabled : false}
              onValueChange={(value) => {
                haptics.light();
                onUpdate({ persistentWeatherEnabled: value });
              }}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.persistentWeatherEnabled ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder, opacity: 0.7 }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <ChevronLeft size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('s_native_back')}</Text>
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                {t('s_native_back_unavailable')}
              </Text>
            </View>
          </View>

          <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>{t('share_dialog_title')}</Text>
          <View style={styles.segmentRow}>
            <Segmented
              theme={theme}
              value={settings.shareVariant}
              onChange={(value) => onUpdate({ shareVariant: value as typeof settings.shareVariant })}
              options={[
                { value: 'current', label: t('share_variant_current') },
                { value: 'daily', label: t('share_variant_daily') },
                { value: 'metric', label: t('share_variant_metric') },
              ]}
            />
          </View>
          <View style={styles.segmentRow}>
            <Segmented
              theme={theme}
              value={settings.shareStyle}
              onChange={(value) => onUpdate({ shareStyle: value as typeof settings.shareStyle })}
              options={[
                { value: 'auto', label: t('share_style_auto') },
                { value: 'light', label: t('share_style_light') },
                { value: 'dark', label: t('share_style_dark') },
              ]}
            />
          </View>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <ShareIcon size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('share_include_city')}</Text>
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                {t('share_no_location')}
              </Text>
            </View>
            <SlidingSwitch
              theme={theme}
              accessibilityLabel={t('share_include_city')}
              value={ready ? settings.shareIncludeCity : false}
              onValueChange={(value) => {
                haptics.light();
                onUpdate({ shareIncludeCity: value });
              }}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.shareIncludeCity ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>

          <Text
            style={[styles.sectionLabel, { color: theme.textSecondary }]}
            onLayout={(event) => rememberAnchor('language', event.nativeEvent.layout.y)}
          >
            {t('s_sec_general')}
          </Text>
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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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
          <View
            onLayout={(event) => rememberAnchor('units', event.nativeEvent.layout.y)}
          >
            <SubHeader
              title={t('s_unit_presets')}
              subtitle={t('s_unit_presets_sub')}
              color={inputColor}
              subColor={mutedInk}
            />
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
          <View
            onLayout={(event) => rememberAnchor('temperature', event.nativeEvent.layout.y)}
          >
            <SubHeader
              title={t('s_temp')}
              subtitle={t('s_temp_sub')}
              color={inputColor}
              subColor={mutedInk}
            />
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

          <View
            onLayout={(event) => rememberAnchor('wind', event.nativeEvent.layout.y)}
          >
            <SubHeader
              title={t('s_wind')}
              subtitle={t('s_wind_sub')}
              color={inputColor}
              subColor={mutedInk}
            />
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

          <View
            onLayout={(event) => rememberAnchor('pressure', event.nativeEvent.layout.y)}
          >
            <SubHeader
              title={t('s_pressure')}
              subtitle={t('s_pressure_sub')}
              color={inputColor}
              subColor={mutedInk}
            />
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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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

          <SubHeader
            title={t('precip_unit')}
            subtitle={t('precip_unit_subtitle')}
            color={inputColor}
            subColor={mutedInk}
          />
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

          <View
            onLayout={(event) => rememberAnchor('clock', event.nativeEvent.layout.y)}
          >
            <SubHeader
              title={t('s_clock')}
              subtitle={t('s_clock_sub')}
              color={inputColor}
              subColor={mutedInk}
            />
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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                {t('settings_about_sub')}
              </Text>
            </View>
            <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
          </Pressable>

          <Pressable
            onPress={() => {
              haptics.select();
              setView('community');
            }}            accessibilityRole="button"
            accessibilityLabel={`${t('community_title')}. ${t('community_sub')}`}
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
              pressed && { opacity: 0.75 },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Users size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('community_title')}</Text>
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                {t('community_sub')}
              </Text>
            </View>
            <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
          </Pressable>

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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                {t('ob2_restart_sub')}
              </Text>
            </View>
            <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
          </Pressable>

          <Text
            style={[styles.sectionLabel, { color: theme.textSecondary }]}
            onLayout={(event) => rememberAnchor('perf', event.nativeEvent.layout.y)}
          >
            {t('perf_sec')}
          </Text>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <WifiOff size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('perf_low_data')}</Text>
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                {t('perf_low_data_sub')}
              </Text>
            </View>
            <SlidingSwitch theme={theme}
              accessibilityLabel={t('perf_low_data')}
              value={ready ? settings.lowDataMode : false}
              onValueChange={(value) => onUpdate({ lowDataMode: value })}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.lowDataMode ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>
          <SubHeader
            title={t('perf_weather_refresh')}
            subtitle={t('perf_weather_refresh_sub')}
            color={inputColor}
            subColor={mutedInk}
          />
          <View style={styles.segmentRow}>
            <Segmented
              theme={theme}
              options={WEATHER_REFRESH_OPTIONS.map((n) => ({
                value: String(n),
                label: intervalLabel(n),
              }))}
              value={String(settings.weatherRefreshMinutes)}
              onChange={(value) => onUpdate({ weatherRefreshMinutes: Number(value) })}
            />
          </View>
          <SubHeader
            title={t('perf_background_refresh')}
            subtitle={t('perf_background_refresh_sub')}
            color={inputColor}
            subColor={mutedInk}
          />
          <View style={styles.segmentRow}>
            <Segmented
              theme={theme}
              options={BACKGROUND_REFRESH_OPTIONS.map((n) => ({
                value: String(n),
                label: intervalLabel(n),
              }))}
              value={String(settings.backgroundRefreshMinutes)}
              onChange={(value) => onUpdate({ backgroundRefreshMinutes: Number(value) })}
            />
          </View>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <Zap size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('perf_battery_saver')}</Text>
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                {t('perf_battery_saver_sub')}
              </Text>
            </View>
            <SlidingSwitch theme={theme}
              accessibilityLabel={t('perf_battery_saver')}
              value={ready ? settings.batterySaver : false}
              onValueChange={(value) => onUpdate({ batterySaver: value })}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.batterySaver ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>
          <Pressable
            onPress={() => {
              haptics.select();
              void inspectCache();
            }}
            accessibilityRole="button"
            accessibilityLabel={`${t('perf_cache')}. ${t('perf_cache_sub')}`}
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
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('perf_cache')}</Text>
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                {t('perf_cache_sub')}
              </Text>
            </View>
            <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
          </Pressable>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <MapPin size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('perf_diagnostics_location')}</Text>
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                {t('perf_diagnostics_location_sub')}
              </Text>
            </View>
            <SlidingSwitch theme={theme}
              accessibilityLabel={t('perf_diagnostics_location')}
              value={ready ? settings.diagnosticsIncludeLocation : false}
              onValueChange={(value) => onUpdate({ diagnosticsIncludeLocation: value })}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.diagnosticsIncludeLocation ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>
          {/* The diagnostics location note used to print twice, one row apart. */}
          <Text
            style={[styles.sectionLabel, { color: theme.textSecondary }]}
            onLayout={(event) => rememberAnchor('updates', event.nativeEvent.layout.y)}
          >
            {t('update_sec')}
          </Text>
          <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
              <RefreshCw size={20} color={theme.textPrimary} strokeWidth={2} />
            </View>
            <View style={styles.rowTexts}>
              <Text style={[styles.rowTitle, { color: inputColor }]}>{t('update_auto')}</Text>
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                {t('update_auto_sub')}
              </Text>
            </View>
            <SlidingSwitch theme={theme}
              accessibilityLabel={t('update_auto')}
              value={ready ? settings.autoUpdateCheck : false}
              onValueChange={(value) => {
                if (value) {
                  haptics.success();
                } else {
                  haptics.light();
                }
                onUpdate({ autoUpdateCheck: value });
              }}
              trackColor={{ true: theme.accent, false: theme.trackColor }}
              thumbColor={settings.autoUpdateCheck ? '#FFFFFF' : theme.textTertiary}
              ios_backgroundColor={theme.trackColor}
            />
          </View>
          <Pressable
            onPress={updateRow.onPress}
            disabled={updateRow.busy}
            accessibilityRole="button"
            accessibilityState={{ disabled: updateRow.busy, busy: updateRow.busy }}
            accessibilityLabel={`${updateRow.title}. ${updateRow.subtitle}`}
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
              <Text style={[styles.rowTitle, { color: inputColor }]}>{updateRow.title}</Text>
              {updateRow.subtitle ? (
                <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                  {updateRow.subtitle}
                </Text>
              ) : null}
            </View>
            {updateRow.busy ? (
              <ActivityIndicator size="small" color={theme.textSecondary} />
            ) : (
              <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
            )}
          </Pressable>
          {update?.status.kind === 'error' && update.status.reason === 'permission' ? (
            <Pressable
              onPress={() => {
                haptics.select();
                void openInstallPermissionSettings(PACKAGE_NAME);
              }}
              accessibilityRole="button"
              accessibilityLabel={t('update_install_permission')}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
                pressed && { opacity: 0.75 },
              ]}
            >
              <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
                <ExternalLink size={20} color={theme.textPrimary} strokeWidth={2} />
              </View>
              <View style={styles.rowTexts}>
                <Text style={[styles.rowTitle, { color: inputColor }]}>
                  {t('update_install_permission')}
                </Text>
              </View>
              <ChevronRight size={20} color={theme.textTertiary} strokeWidth={2.2} />
            </Pressable>
          ) : null}

          <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                {t('backup_import_subtitle')}
              </Text>
            </View>
          </Pressable>
          {backupMsg ? (
            <Text
              style={[
                styles.backupMsg,
                { color: mutedInk },
              ]}
            >
              {backupMsg}
            </Text>
          ) : null}

          <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
            {t('data_export')}
          </Text>
          <Text style={[styles.exportPrivacyNote, { color: mutedInk }]}>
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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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
              <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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
        </KeyboardAvoidingView>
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
                  <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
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
          ) : view === 'community' ? (
            <>
              <View
                style={[
                  styles.communityHero,
                  { backgroundColor: theme.chipBg, borderColor: theme.cardBorder },
                ]}
              >
                <Users size={30} color={theme.accent} strokeWidth={1.9} />
                <Text style={[styles.communityHeroTitle, { color: inputColor }]}>
                  {t('community_hero_title')}
                </Text>
                <Text style={[styles.communityHeroBody, { color: theme.textSecondary }]}>
                  {t('community_hero_body')}
                </Text>
                <Pressable
                  onPress={() => void openLink(COMMUNITY_LINKS.telegram)}
                  accessibilityRole="button"
                  accessibilityLabel={t('community_telegram_cta')}
                  style={({ pressed }) => [
                    styles.communityCta,
                    { backgroundColor: theme.accent, opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <Send size={17} color={theme.isLight ? '#FFFFFF' : '#0A122B'} strokeWidth={2.3} />
                  <Text
                    style={[
                      styles.communityCtaText,
                      { color: theme.isLight ? '#FFFFFF' : '#0A122B' },
                    ]}
                  >
                    {t('community_telegram_cta')}
                  </Text>
                </Pressable>
              </View>

              <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
                {t('community_sec_feedback')}
              </Text>
              {renderCommunityRow('bug', Bug, 'community_bug', 'community_bug_sub', () =>
                void openLink(COMMUNITY_LINKS.newBug),
              )}
              {renderCommunityRow('feature', Lightbulb, 'community_feature', 'community_feature_sub', () =>
                void openLink(COMMUNITY_LINKS.newFeature),
              )}
              {renderCommunityRow('contact', Send, 'community_contact', 'community_contact_sub', () =>
                void openLink(COMMUNITY_LINKS.telegram),
              )}
              {renderCommunityRow('ask', MessageCircle, 'community_ask', 'community_ask_sub', () =>
                void openLink(COMMUNITY_LINKS.issues),
              )}
              {renderCommunityRow('translation', Languages, 'tf_title', 'tf_sub', () =>
                void reportTranslation(),
              )}

              <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
                {t('community_sec_support')}
              </Text>
              {renderCommunityRow('star', Star, 'community_star', 'community_star_sub', () =>
                void openLink(COMMUNITY_LINKS.repo),
              )}
              {renderCommunityRow('source', Code, 'community_source', 'community_source_sub', () =>
                void openLink(COMMUNITY_LINKS.repo),
              )}
              {renderCommunityRow('more', Globe, 'community_more', 'community_more_sub', () =>
                void openLink(COMMUNITY_LINKS.profile),
              )}
              {renderCommunityRow('share', ShareIcon, 'community_share', 'community_share_sub', () =>
                void shareApp(),
              )}

              <View style={[styles.noteCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <Info size={16} color={theme.textSecondary} strokeWidth={2.2} />
                <Text style={[styles.noteText, { color: theme.textSecondary }]}>
                  {linkProblem
                    ? t('community_open_failed')
                    : reportProblem
                      ? t('tf_unavailable')
                      : t('tf_note')}
                </Text>
              </View>

              <Text style={[styles.communityFooter, { color: mutedInk }]}>
                {t('community_footer')}
              </Text>
            </>
          ) : (
            <>
              <Text style={[styles.intro, { color: theme.textSecondary }]}>
                {t('src_intro')}
              </Text>

              {/*
                Live freshness per signal. The card is the home feed's old
                diagnostics card; it only renders once the screen supplies the
                feed state, so the sheet keeps working without it.
              */}
              {weather !== undefined &&
              ensemble !== undefined &&
              officialWarnings !== undefined &&
              secondaryProvider !== undefined ? (
                <View style={styles.statusCardWrap}>
                  <ProviderStatusCard
                    theme={theme}
                    weather={weather}
                    ensemble={ensemble}
                    officialWarnings={officialWarnings}
                    secondaryProvider={secondaryProvider}
                    now={statusNow}
                  />
                </View>
              ) : null}

              <View style={[styles.row, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <View style={[styles.iconBox, { backgroundColor: theme.chipBg }]}>
                  <Radar size={20} color={theme.textPrimary} strokeWidth={2} />
                </View>
                <View style={styles.rowTexts}>
                  <Text style={[styles.rowTitle, { color: inputColor }]}>{t('src_metno')}</Text>
                  <Text style={[styles.rowSubtitle, { color: mutedInk }]}>
                    {t('src_metno_sub')}
                  </Text>
                  {providerCheck.status === 'ok' && delta !== null ? (
                    <Text
                      style={[
                        styles.deltaText,
                        { color: delta <= 1.5 ? tones.good : tones.warn },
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
                      <Text style={[styles.avgText, { color: mutedInk }]}>
                        {t('src_drift')
                          .replace('{d}', avgDelta?.toFixed(1) ?? '--')
                          .replace('{n}', String(accuracyHistory.length))}
                      </Text>
                    </View>
                  ) : null}
                </View>
                {providerCheck.status === 'checking' ? (
                  <StatusChip theme={theme} label={t('chip_syncing')} color={tones.warn} />
                ) : providerCheck.status === 'ok' ? (
                  <StatusChip
                    theme={theme}
                    label={delta !== null && delta <= 1.5 ? t('chip_match') : t('chip_drift')}
                    color={delta !== null && delta <= 1.5 ? tones.good : tones.warn}
                  />
                ) : providerCheck.status === 'error' ? (
                  <StatusChip theme={theme} label={t('chip_offline')} color={tones.off} />
                ) : (
                  <StatusChip theme={theme} label={t('chip_idle')} color={tones.warn} />
                )}
              </View>

              {/* Attribution: the eleven upstream providers, kept here only. */}
              <View style={[styles.creditsCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                <Text style={[styles.creditsTitle, { color: theme.textPrimary }]}>{t('diag_sources')}</Text>
                {CREDIT_KEYS.map((key) => (
                  <Text key={key} style={[styles.creditLine, { color: mutedInk }]}>
                    {t(key)}
                  </Text>
                ))}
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
  scrollHost: {
    // Fill the panel so the ScrollView has a bounded height and can actually
    // scroll. With flexGrow:0 the full-height route clipped its last rows.
    flex: 1,
  },
  scrollArea: {
    flex: 1,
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
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Caption row that introduces a control: text, no card chrome. */
  subHeader: {
    paddingHorizontal: 24,
    marginTop: 14,
    marginBottom: 8,
    gap: 2,
  },
  subHeaderTitle: {
    fontSize: 14.5,
    fontFamily: F.semibold,
  },
  subHeaderSubtitle: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  /** Static caption above a control group (no card, no border). */
  captionLine: {
    fontSize: 12.5,
    lineHeight: 17,
    paddingHorizontal: 24,
    marginBottom: 8,
  },
  statusCardWrap: {
    marginHorizontal: 16,
    marginBottom: 12,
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
    fontSize: 12,
    fontFamily: F.bold,
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    paddingHorizontal: 24,
    paddingTop: 24,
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
  creditsCard: {
    borderRadius: 22,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginHorizontal: 16,
    marginBottom: 8,
    gap: 5,
  },
  creditsTitle: {
    fontSize: 12,
    fontFamily: F.bold,
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  creditLine: {
    fontSize: 11.5,
    lineHeight: 16,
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
  searchClear: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  communityHero: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    marginBottom: 6,
    gap: 6,
  },
  communityHeroTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontFamily: F.semibold,
    marginTop: 6,
  },
  communityHeroBody: {
    fontSize: 13.5,
    lineHeight: 19,
    fontFamily: F.regular,
    marginBottom: 10,
  },
  communityCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
    minHeight: 48,
  },
  communityCtaText: {
    fontSize: 15,
    fontFamily: F.semibold,
    flexShrink: 1,
  },
  communityFooter: {
    fontSize: 11.5,
    fontFamily: F.regular,
    textAlign: 'center',
    marginTop: 18,
    marginBottom: 6,
  },
});
