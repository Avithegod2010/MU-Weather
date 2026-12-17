import { getLanguage, t } from '../utils/i18n';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { F } from '../theme/typography';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  findNodeHandle,
  type ScrollView as ScrollViewInstance,
} from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { applyWeatherAccent } from '../utils/weatherAccent';
import { OfflineBanner } from '../components/OfflineBanner';
import { useSunriseAlarm } from '../hooks/useSunriseAlarm';
import { useRainOngoing } from '../hooks/useRainOngoing';
import { useYearReview } from '../hooks/useYearReview';
import { YearReviewCard } from '../components/YearReviewCard';
import { RecordCard } from '../components/RecordCard';
import { TOPIC_KEYS } from '../config/tiles';
import { useRecords } from '../hooks/useRecords';
import * as Sharing from 'expo-sharing';
import * as Linking from 'expo-linking';
import Animated, {
  FadeIn,
  useAnimatedScrollHandler,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { haptics } from '../utils/haptics';
import {
  ChevronDown,
  Search as SearchIcon,
  MapPin,
  Bell,
  Settings as SettingsIcon,
  TriangleAlert,
  Navigation2,
  Database,
  LayoutGrid,
  LocateFixed,
  } from '../utils/uiIcons';
import { ShareCard } from '../components/ShareCard';
import { TrendChart } from '../components/TrendChart';
import { EnsembleCalibrationCard } from '../components/EnsembleCalibrationCard';
import { PastWeekCard } from '../components/PastWeekCard';
import { ActivityCard } from '../components/ActivityCard';
import { TripPlannerCard } from '../components/TripPlannerCard';
import { CalendarCard } from '../components/CalendarCard';
import { useCalendarWeather } from '../hooks/useCalendarWeather';
import { useMarine } from '../hooks/useMarine';
import { useAqiHistory } from '../hooks/useAqiHistory';
import { MarineCard } from '../components/MarineCard';
// ── bot2: aurora + alerts + wear ──
import { useAurora } from '../hooks/useAurora';
import { AuroraCard } from '../components/AuroraCard';
import { BestWindowCard } from '../components/BestWindowCard';
import { bestWindowLine } from '../utils/bestWindow';
import { planOutdoorWeather } from '../utils/outdoorPlanAdapter';
import {
  effectiveOutdoorPreferences,
  stepOutdoorPreference,
  type OutdoorPreferenceControlKey,
} from '../utils/outdoorPlanPolicy';
import { computeWearLine } from '../utils/whatToWear';
import { useComfortJournal } from '../hooks/useComfortJournal';
import { useOutdoorWindowFeedback } from '../hooks/useOutdoorWindowFeedback';
import { outdoorWindowFeedbackKey } from '../utils/outdoorWindowFeedbackPolicy';
import { ComfortJournalCard } from '../components/ComfortJournalCard';
import { TileDetailScreen, type TopicKey } from '../components/TileDetailScreen';
import { DayDetailScreen } from '../components/DayDetailScreen';
import { HistoricalExplorerScreen } from '../components/HistoricalExplorerScreen';
import { FEATURES } from '../config/features';
import {
  effectiveDetailOrder,
  effectiveHiddenTiles,
  effectiveSectionOrder,
} from '../config/appModes';
import { applyHomeBackground } from '../config/backgrounds';
import { applyColorTheme } from '../config/colorThemes';
import { resolveMaterialYouPalette, refreshMaterialYouPalette, type MaterialYouPalette } from '../utils/materialYou';
import { applyDensity } from '../theme/palettes';
import { seriesColor, skyInk } from '../theme/tokens';
import { buildMaterial3Roles } from '../theme/material3';
import { getSnarkComment } from '../utils/snark';
import { AnimatedBackground } from '../components/AnimatedBackground';
import { CurrentWeather } from '../components/CurrentWeather';
import { HourlyForecast, type HourFocusTarget } from '../components/HourlyForecast';
import { DailyForecast } from '../components/DailyForecast';
import { DetailCards } from '../components/DetailCards';
import { RainProbabilityChart } from '../components/RainProbabilityChart';
import { NowcastCard } from '../components/NowcastCard';
import { HighlightsCard } from '../components/HighlightsCard';
import { computeNowcast } from '../utils/nowcast';
import { computeHighlights } from '../utils/highlights';
import { weekendVerdict } from '../utils/weekendScore';
import { Reveal, ScrollYProvider } from '../components/Reveal';
import { ChapterHeader } from '../components/ChapterHeader';
import { Surface } from '../components/Surface';
import { SkeletonDashboard } from '../components/Skeleton';
import { ErrorState } from '../components/ErrorState';
import { SearchOverlay } from '../components/SearchOverlay';
import { FavoritesSheet } from '../components/FavoritesSheet';
import { SectionTitle } from '../components/SectionTitle';
import { Card } from '../components/Card';
import { MapScreen } from './MapScreen';
import { RadarScreen } from './RadarScreen';
import { CompareScreen } from './CompareScreen';
import { useCityComparison } from '../hooks/useCityComparison';
import { ModelComparisonScreen } from './ModelComparisonScreen';
import { useModelComparison } from '../hooks/useModelComparison';
import { useModelAccuracyLog } from '../hooks/useModelAccuracyLog';
import { useEnsemble } from '../hooks/useEnsemble';
import { useForecastCalibration } from '../hooks/useForecastCalibration';
import { AlertsScreen } from './AlertsScreen';
import { useAlerts } from '../hooks/useAlerts';
import { useSettings } from '../hooks/useSettings';
import { useResponsive } from '../hooks/useResponsive';
import { useProviderStatus } from '../hooks/useProviderStatus';
import { useYearAgo } from '../hooks/useYearAgo';
import { useDigest } from '../hooks/useDigest';
import { registerDigestReadAction, setSpokenDigestSource } from '../utils/spokenDigest';
import { writeQuickSettingsTile } from '../utils/quickSettingsTile';
import { writeWidgetWallpaperStops } from '../utils/widgetPreferences';
import { usePersistentWeather } from '../hooks/usePersistentWeather';
import { formatTemp } from '../utils/format';
import { useGoldenHour } from '../hooks/useGoldenHour';
import { useRainAlert } from '../hooks/useRainAlert';
import { usePastDays } from '../hooks/usePastDays';
import { useClimateNormals } from '../hooks/useClimateNormals';
import { useOnThisDay } from '../hooks/useOnThisDay';
import { useMeteoAlarm } from '../hooks/useMeteoAlarm';
import { useNwsWarnings } from '../hooks/useNwsWarnings';
import { useCanadaAlerts } from '../hooks/useCanadaAlerts';
import { useYearDays } from '../hooks/useYearDays';
import { useOnboarding } from '../hooks/useOnboarding';
import { useAppUpdate } from '../hooks/useAppUpdate';
import { OnboardingFlow } from '../components/OnboardingFlow';
import { ModePrompt } from '../components/ModePrompt';
import { DashboardEditor } from '../components/DashboardEditor';
import {
  CHAPTER_TITLE_KEYS,
  HOME_SECTION_DEFS,
  isCardVisible,
  isSectionAvailable,
  type ChapterId,
  type HomeSectionId,
} from '../config/dashboard';
import { ClimateCard } from '../components/ClimateCard';
import { OnThisDayCard } from '../components/OnThisDayCard';
import { WarningsCard } from '../components/WarningsCard';
import { USWarningsCard } from '../components/USWarningsCard';
import { CanadaWarningsCard } from '../components/CanadaWarningsCard';
import { SettingsSheet } from '../components/SettingsSheet';
import { useWeather } from '../hooks/useWeather';
import { useFavorites } from '../hooks/useFavorites';
import { useWeatherTheme } from '../hooks/useWeatherTheme';
import { getCurrentLocation, LocationPermissionError } from '../hooks/useLocation';
import { loadLastLocation, saveLastLocation } from '../utils/storage';
import { assessWeatherCacheFreshness, weatherLocationKey } from '../utils/freshnessPolicy';
import { buildCurrentImpactTimeline } from '../utils/currentImpactTimeline';
import type { DayPoint, GeoLocation } from '../api/types';

/** Chapter of every section, so the renderer never has to search the registry. */
const SECTION_CHAPTER = Object.fromEntries(
  HOME_SECTION_DEFS.map((def) => [def.id, def.chapter]),
) as Record<HomeSectionId, ChapterId>;

/**
 * Sections whose feature flag is on in this build. A section behind a disabled
 * flag renders nothing, so it must not reserve an order slot either - otherwise
 * its chapter heading would be emitted above an empty gap.
 */
const SECTION_AVAILABLE = Object.fromEntries(
  HOME_SECTION_DEFS.map((def) => [def.id, isSectionAvailable(def)]),
) as Record<HomeSectionId, boolean>;

function forecastLocalIso(epoch: number, utcOffsetSeconds: number): string {
  return new Date(epoch + utcOffsetSeconds * 1000).toISOString().slice(0, 16);
}

export interface HomeScreenProps {
  /** Called once, when there is real content on screen. The launch screen waits
   *  for this so it can hand over to the feed instead of to a spinner. */
  onReady?: () => void;
}

export function HomeScreen({ onReady }: HomeScreenProps = {}) {
  const insets = useSafeAreaInsets();
  const [planningNow, setPlanningNow] = useState(() => Date.now());
  useEffect(() => {
    // Plan windows only move in whole minutes, and the screen isn't visible in
    // the background — skip the state churn while backgrounded.
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') setPlanningNow(Date.now());
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, []);
  const [active, setActive] = useState<GeoLocation | null>(null);
  const [bootstrapped, setBootstrapped] = useState(false);
  const [locating, setLocating] = useState(true);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [radarOpen, setRadarOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [calendarEnabled, setCalendarEnabled] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [modelsOpen, setModelsOpen] = useState(false);
  const [detailTopic, setDetailTopic] = useState<TopicKey | null>(null);
  const [dayDetail, setDayDetail] = useState<{ day: DayPoint; index: number } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const favoritesState = useFavorites();
  // Settings must be read before the weather hook: its refresh cadence and
  // low-data switch are passed down, so a settings change re-arms the timer.
  const { settings, updateSettings, ready: settingsReady } = useSettings();
  // Window size class drives the content cap (and later the grid columns).
  const responsive = useResponsive();
  const weather = useWeather(
    active,
    settings.weatherRefreshMinutes,
    settings.lowDataMode,
  );
  const comfort = useComfortJournal();
  const pastDays = usePastDays(active);
  const climateNormals = useClimateNormals(active);
  const onThisDay = useOnThisDay(active);
  const meteoAlarm = useMeteoAlarm(active);
  const nwsWarnings = useNwsWarnings(active);
  const canadaAlerts = useCanadaAlerts(active);
  const yearDaysState = useYearDays(active);
  const onboarding = useOnboarding();
  const ensemble = useEnsemble(FEATURES.ensemble ? active : null);
  const forecastCalibration = useForecastCalibration(
    active,
    FEATURES.ensemble ? ensemble.spread : null,
    weather.data?.utcOffsetSeconds ?? null,
    weather.data?.fetchedAt ?? 0,
  );
  // Owned here rather than in the settings sheet so the launch check can run
  // even if the person never opens settings.
  const appUpdate = useAppUpdate(settings.autoUpdateCheck);
  // Hand-over to the launch screen: only when the feed (or the empty state) is
  // actually rendered, so the splash never gives way to a spinner.
  const readyReported = useRef(false);
  useEffect(() => {
    if (readyReported.current || !onReady) return;
    if (!bootstrapped) return;
    if (weather.status === 'loading' && !weather.data && !weather.errorMessage) return;
    readyReported.current = true;
    onReady();
  }, [bootstrapped, weather.status, weather.data, weather.errorMessage, onReady]);
  const weatherThemeResult = useWeatherTheme(weather.data, settings.themeMode, settings.styleMode);
  // Resolve once per session; null (Expo Go etc.) makes the theme fall back to
  // the static Material You gradient. Module-level memoized singleton.
  const [materialYouPalette, setMaterialYouPalette] = useState<MaterialYouPalette | null>(
    () => resolveMaterialYouPalette(),
  );
  // A wallpaper change only surfaces when the app comes back to the foreground:
  // re-run the guarded resolve + validate, compare with the current palette
  // (65 short strings - stringify is cheap) and adopt the new one only when it
  // really differs, so nothing re-renders and the theme never re-applies for a
  // no-op foreground. When 'materialyou' is not the active theme the listener
  // is not even registered, so the refresh path can never reach the theme memo.
  useEffect(() => {
    if (settings.colorTheme !== 'materialyou') return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const next = refreshMaterialYouPalette();
      if (next === null) return; // resolve failed - keep whatever is on screen
      if (JSON.stringify(next) === JSON.stringify(materialYouPalette)) return; // wallpaper unchanged
      setMaterialYouPalette(next);
    });
    return () => subscription.remove();
  }, [settings.colorTheme, materialYouPalette]);
  // Android static app shortcuts (long-press app icon) deep-link in via
  // muweather://radar | search | favorites | compare, the journal card via
  // muweather://journal, and the 4x2 widget's hour cells
  // via muweather://hour/<ISO>. Registered only in real builds - Expo Go
  // cannot receive launcher shortcut or widget-click intents.
  const [hourFocus, setHourFocus] = useState<HourFocusTarget | null>(null);
  const hourFocusSeq = useRef(0);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const journalWrapRef = useRef<View>(null);
  // Best-effort scroll-to-card for muweather://journal: measure the card
  // against the scroller and bring it into view (silent no-op when the
  // journal tile is hidden or the native measure fails).
  const scrollToJournal = () => {
    const view = journalWrapRef.current;
    const scroller = scrollRef.current;
    if (!view || !scroller) return;
    const node = findNodeHandle(scroller);
    if (node === null) return;
    view.measureLayout(
      node,
      (_x, y) => {
        scroller.scrollTo({ y: Math.max(0, y - 96), animated: true });
      },
      () => {},
    );
  };
  useEffect(() => {
    const openShortcut = (url: string | null) => {
      if (!url) return;
      const { path, hostname } = Linking.parse(url);
      if (hostname === 'hour' && typeof path === 'string' && path.length > 0) {
        const raw = path.replace(/^\//, '');
        // Parsers disagree on whether the ISO colon survives - accept both.
        const time = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)
          ? raw
          : (() => {
              try {
                const decoded = decodeURIComponent(raw);
                return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(decoded) ? decoded : null;
              } catch {
                return null;
              }
            })();
        if (time) {
          hourFocusSeq.current += 1;
          setHourFocus({ time, seq: hourFocusSeq.current });
        }
        return;
      }
      const target = path ?? hostname;
      if (target === 'radar') setRadarOpen(true);
      else if (target === 'search') setSearchOpen(true);
      else if (target === 'favorites') setFavoritesOpen(true);
      else if (target === 'compare') setCompareOpen(true);
      else if (target === 'journal') scrollToJournal();
      // Widget rows deep-link into a tile's screen: muweather://tile/<key>.
      else if (hostname === 'tile' && typeof path === 'string') {
        const key = path.replace(/^\//, '');
        // Only real deep-dive topics, so a stale widget build cannot open
        // something the home screen does not have.
        if ((TOPIC_KEYS as readonly string[]).includes(key)) {
          setDetailTopic(key as TopicKey);
        }
      }
    };
    Linking.getInitialURL().then(openShortcut).catch(() => {});
    const subscription = Linking.addEventListener('url', (event) => openShortcut(event.url));
    return () => subscription.remove();
  }, []);
  // Android back must dismiss the topmost overlay instead of leaving the app.
  // The manifest predictive-back flag stays OFF on purpose: react-native 0.86
  // never delivers JS back events on API 33-35 when it is on (issue #58407), so
  // HardwareBackPress is the only path that works everywhere. The settings sheet
  // registers its own listener while it is open, so back first returns from a
  // sub-view to the main list before this handler closes the sheet.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (settingsOpen) { setSettingsOpen(false); return true; }
      if (dashboardOpen) { setDashboardOpen(false); return true; }
      if (alertsOpen) { setAlertsOpen(false); return true; }
      if (modelsOpen) { setModelsOpen(false); return true; }
      if (compareOpen) { setCompareOpen(false); return true; }
      if (radarOpen) { setRadarOpen(false); return true; }
      if (mapOpen) { setMapOpen(false); return true; }
      if (detailTopic) { setDetailTopic(null); return true; }
      if (dayDetail) { setDayDetail(null); return true; }
      if (historyOpen) { setHistoryOpen(false); return true; }
      if (favoritesOpen) { setFavoritesOpen(false); return true; }
      if (searchOpen) { setSearchOpen(false); return true; }
      return false;
    });
    return () => subscription.remove();
  }, [
    settingsOpen,
    dashboardOpen,
    alertsOpen,
    modelsOpen,
    compareOpen,
    radarOpen,
    mapOpen,
    detailTopic,
    dayDetail,
    historyOpen,
    favoritesOpen,
    searchOpen,
  ]);
  // The condition drives the optional weather-tinted accent below, so it has to
  // be read before the theme memo.
  const { condition, conditionLabel } = weatherThemeResult;
  const theme = useMemo(() => {
    const base = applyWeatherAccent(
      applyDensity(
        applyColorTheme(
          applyHomeBackground(
            weatherThemeResult.theme,
            settings.homeBackground,
            settings.styleMode,
          ),
          settings.colorTheme,
          settings.styleMode,
          materialYouPalette,
        ),
        settings.layoutDensity,
      ),
      // Material You is deliberately left alone: the wallpaper palette is
      // already dynamic and stays authoritative there.
      settings.weatherAccentEnabled && settings.colorTheme !== 'materialyou',
      condition,
    );
    // Material 3 semantic roles ride along on the theme so every surface can
    // read one vocabulary. Wallpaper tones win when the Material You theme is
    // active; otherwise the roles are derived from MU's own navy palette.
    return {
      ...base,
      m3: buildMaterial3Roles(
        base,
        settings.colorTheme === 'materialyou' ? materialYouPalette : null,
        base.isLight,
      ),
    };
  }, [
      weatherThemeResult.theme,
      settings.homeBackground,
      settings.colorTheme,
      settings.styleMode,
      settings.layoutDensity,
      settings.weatherAccentEnabled,
      condition,
      materialYouPalette,
    ],
  );
  // The resolved ink (not the sky) decides what sits ON the sky's tinted
  // surfaces: alert banners, chart series and the pull-to-refresh spinner.
  const inkIsDark = theme.inkIsDark ?? theme.isLight;
  const alertState = useAlerts(
    weather.data,
    FEATURES.backgroundAlerts && settings.backgroundAlerts,
    settings.backgroundRefreshMinutes,
  );
  const forecastSourceLabel = t('src_forecast');
  const officialSourceLabel = t('card_warnings');
  const observationSourceLabel = t('provider_current_observation');
  const currentImpacts = useMemo(() => {
    const freshness = weather.data
      ? assessWeatherCacheFreshness({
          snapshotLocationId: weatherLocationKey(
            weather.data.location.latitude,
            weather.data.location.longitude,
          ),
          currentLocationId: weatherLocationKey(active?.latitude, active?.longitude),
          fetchedAt: weather.data.fetchedAt,
          now: planningNow,
        })
      : null;
    const officialLocationMatches = meteoAlarm.locationKey === weatherLocationKey(
      active?.latitude,
      active?.longitude,
    );
    return buildCurrentImpactTimeline(
      freshness?.alertsMayBeTreatedAsCurrent ? alertState.activeAlerts : [],
      officialLocationMatches ? meteoAlarm.warnings ?? [] : [],
      weather.data?.fetchedAt ?? null,
      meteoAlarm.updatedAt,
      planningNow,
      {
        forecast: forecastSourceLabel,
        official: officialSourceLabel,
        observation: observationSourceLabel,
      },
    );
  }, [
    active?.latitude,
    active?.longitude,
    alertState.activeAlerts,
    meteoAlarm.locationKey,
    meteoAlarm.updatedAt,
    meteoAlarm.warnings,
    planningNow,
    forecastSourceLabel,
    officialSourceLabel,
    observationSourceLabel,
    weather.data,
  ]);
  const providerStatus = useProviderStatus(
    active,
    weather.data?.current.temperature ?? null,
  );
  const providerCheck = providerStatus.check;
  const yearAgo = useYearAgo(active);
  // Year in review: on-device stats fed by the past-days archive fetch.
  const yearReview = useYearReview(active);
  // Record breakers: one ranged archive fetch, cached for a day.
  const records = useRecords(active);
  useDigest(settings.digestEnabled, settings.digestHour, weather.data, ensemble.spread);
  useGoldenHour(settings.goldenHourEnabled, weather.data);
  useRainAlert(settings.rainAlertEnabled, weather.data);
  // Sunrise alarm: OS date triggers, re-queued whenever the city or lead time
  // changes (and once per app start, so a few days stay covered).
  useSunriseAlarm(settings.sunriseAlarmEnabled, settings.sunriseAlarmOffsetMin, active, settings.sunriseSound);
  // Rain status notification: one updating entry while rain is here or coming.
  useRainOngoing(settings.rainOngoingEnabled, weather.data);
  // Digest notification's "Read my forecast" action: register the category in
  // the app language, and keep the spoken-forecast source fresh so a tap on
  // the action can speak the current forecast.
  useEffect(() => {
    void registerDigestReadAction();
  }, [settings.language]);
  useEffect(() => {
    const data = weather.data;
    if (!data || !active) {
      setSpokenDigestSource(null);
      return;
    }
    const today = data.daily[0] ?? null;
    setSpokenDigestSource({
      city: active.name,
      condition: conditionLabel,
      temperature: formatTemp(data.current.temperature),
      feelsLike: formatTemp(data.current.apparentTemperature),
      high: today ? formatTemp(today.tMax) : undefined,
      low: today ? formatTemp(today.tMin) : undefined,
      rain: today ? `${Math.round(today.precipProbabilityMax)}%` : undefined,
    });
  }, [weather.data, active, conditionLabel, settings.tempUnit]);
  // Quick Settings tile: keep the small JSON cache current. The native TileService
  // reads it on the next listening window; nothing runs while the shade is closed.
  useEffect(() => {
    if (!settings.quickSettingsTileEnabled || !weather.data) return;
    void writeQuickSettingsTile(weather.data, { unit: settings.tempUnit });
  }, [settings.quickSettingsTileEnabled, settings.tempUnit, weather.data]);
  // Optional ongoing current-conditions notification. Updated in place on every
  // refresh; no foreground service and no repeating trigger.
  usePersistentWeather({
    enabled: settings.persistentWeatherEnabled && weather.data !== null,
    title: 'MU Weather',
    body: weather.data
      ? `${formatTemp(weather.data.current.temperature)} · ${conditionLabel}`
      : '',
  });
  // Widgets run headlessly and cannot call the native Material You module, so
  // cache two concrete wallpaper tones for the widget task. Falling back to the
  // live gradient keeps them matched to the sky when no palette exists.
  useEffect(() => {
    const neutral = materialYouPalette?.system_neutral1;
    void writeWidgetWallpaperStops(
      neutral?.[9] ?? theme.gradient[0],
      neutral?.[10] ?? theme.gradient[1],
    );
  }, [materialYouPalette, theme.gradient]);
  const calendarWeather = useCalendarWeather(
    FEATURES.calendarWeather && calendarEnabled,
    weather.data?.daily ?? [],
  );
  const marine = useMarine(FEATURES.marineForecast ? active : null);
  const aqiHistory = useAqiHistory(active);
  // ── bot2: aurora + alerts + wear ──
  const aurora = useAurora(FEATURES.aurora ? active : null);
  const comparison = useCityComparison(
    FEATURES.cityComparison ? favoritesState.favorites : [],
    compareOpen,
  );
  const modelComparison = useModelComparison(
    FEATURES.modelComparison ? active : null,
    modelsOpen,
  );
  // Per-model accuracy: one multi-model sweep every six hours (TTL-gated) that
  // feeds the model leaderboard in the past-days accuracy view. Renders nothing.
  useModelAccuracyLog(active, FEATURES.modelComparison);
  const scrollY = useSharedValue(0);
  const scrollHandler = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });
  const nowcast = useMemo(
    () => computeNowcast(weather.data?.minutely ?? []),
    [weather.data],
  );
  const appMode = settings.appMode ?? 'advanced';
  const isSimpleMode = appMode === 'simple';
  const effectiveHidden = useMemo(
    () => effectiveHiddenTiles(appMode, settings.hiddenTiles ?? []),
    [appMode, settings.hiddenTiles],
  );
  const showSection = (key: string) => isCardVisible(effectiveHidden, key);
  const highlights = useMemo(
    () => (weather.data ? computeHighlights(weather.data, nowcast) : []),
    [weather.data, nowcast],
  );
  // ── bot2: aurora + alerts + wear ──
  const outdoorPlan = useMemo(
    () =>
      FEATURES.bestWindow && weather.data
        ? planOutdoorWeather(
            weather.data,
            effectiveOutdoorPreferences(settings.outdoorPreferences),
            settings.aqiScale,
            { now: planningNow },
          )
        : null,
    [weather.data, settings.outdoorPreferences, settings.aqiScale, planningNow],
  );
  const bestWindow = outdoorPlan?.windows[0] ?? null;
  const recommendedWindowKey = bestWindow
    ? outdoorWindowFeedbackKey(bestWindow.startAt, bestWindow.endAt)
    : null;
  const outdoorFeedbackScope = weather.data
    ? weatherLocationKey(weather.data.location.latitude, weather.data.location.longitude)
    : null;
  const outdoorWindowFeedback = useOutdoorWindowFeedback(outdoorFeedbackScope, recommendedWindowKey);
  const bestWindowLabel = bestWindow && weather.data
    ? bestWindowLine({
        start: forecastLocalIso(bestWindow.startAt, weather.data.utcOffsetSeconds),
        end: forecastLocalIso(bestWindow.endAt, weather.data.utcOffsetSeconds),
        score: bestWindow.score,
      })
    : null;
  const weekend = FEATURES.bestWindow && weather.data ? weekendVerdict(weather.data.hourlyAll) : null;
  const adjustOutdoorPreference = useCallback((key: OutdoorPreferenceControlKey, delta: number) => {
    updateSettings({
      outdoorPreferences: stepOutdoorPreference(settings.outdoorPreferences, key, delta),
    });
  }, [settings.outdoorPreferences, updateSettings]);
  const applyJournalOutdoorSuggestion = useCallback((offsetC: number) => {
    updateSettings({
      outdoorPreferences: {
        ...settings.outdoorPreferences,
        journalTemperatureOffsetC: offsetC,
      },
    });
  }, [settings.outdoorPreferences, updateSettings]);
  const resetJournalOutdoorSuggestion = useCallback(() => {
    updateSettings({
      outdoorPreferences: {
        ...settings.outdoorPreferences,
        journalTemperatureOffsetC: 0,
      },
    });
  }, [settings.outdoorPreferences, updateSettings]);
  const wearLine = useMemo(
    () =>
      weather.data
        ? computeWearLine(weather.data.current, weather.data.daily[0] ?? null, comfort.calibration)
        : null,
    [weather.data, comfort.calibration],
  );
  const commentary = useMemo(
    () => (settings.snarkMode && weather.data ? getSnarkComment(weather.data) : null),
    [settings.snarkMode, weather.data],
  );
  const particles = useMemo(() => {
    if (!FEATURES.particleOverlay || !weather.data) return null;
    const raining = ['rain', 'showers', 'drizzle', 'thunder'].includes(condition);
    const snowing = ['snow', 'freezing'].includes(condition);
    if (!raining && !snowing) return null;
    const intensity = Math.min(
      1,
      Math.max(
        weather.data.current.precipitation / 2,
        (weather.data.hourly[0]?.precipProbability ?? 0) / 100,
        0.35,
      ),
    );
    return { kind: (snowing ? 'snow' : 'rain') as 'rain' | 'snow', intensity };
  }, [weather.data, condition]);
  const shareCardRef = useRef<View>(null);
  const [sharing, setSharing] = useState(false);

  const shareWeather = useCallback(async () => {
    if (!weather.data || sharing) return;
    haptics.light();
    setSharing(true);
    try {
      const uri = await captureRef(shareCardRef, {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'image/png',
          dialogTitle: t('share_dialog_title'),
        });
      }
    } catch {
      // Capture or share failed silently - non-critical action.
    } finally {
      setSharing(false);
    }
  }, [weather.data, sharing]);

  useEffect(() => {
    (async () => {
      const stored = await loadLastLocation();
      if (stored) {
        setActive(stored);
        setLocating(false);
        setBootstrapped(true);
        return;
      }
      // v1.6.0: launching the app no longer asks for location permission. On a
      // fresh install the setup flow offers "use my location" as an explicit
      // button, and the home screen offers "choose a city". A permission dialog
      // on first paint is exactly what the spec rules out.
      setLocating(false);
      setBootstrapped(true);
    })();
  }, []);

  /**
   * The only place that asks for location permission. Returns a reason instead
   * of throwing so the setup flow can say what happened.
   */
  const requestDeviceLocation = useCallback(async (): Promise<{
    ok: boolean;
    reason?: 'denied' | 'failed';
  }> => {
    try {
      // Tag the source so the header and saved-places sheet can distinguish an
      // automatic device fix from a city the person picked.
      const current: GeoLocation = { ...(await getCurrentLocation()), source: 'device' };
      setActive(current);
      void saveLastLocation(current);
      setLocationError(null);
      return { ok: true };
    } catch (error) {
      const reason = error instanceof LocationPermissionError ? 'denied' : 'failed';
      setLocationError(
        reason === 'denied' ? t('err_location_denied') : t('err_location_failed'),
      );
      return { ok: false, reason };
    }
  }, []);

  const selectLocation = useCallback((location: GeoLocation) => {
    haptics.medium();
    const saved: GeoLocation = { ...location, source: 'saved' };
    setActive(saved);
    void saveLastLocation(saved);
    setSearchOpen(false);
    setFavoritesOpen(false);
  }, []);

  const handlePressDay = useCallback((day: DayPoint, index: number) => {
    setDayDetail({ day, index });
  }, []);

  const refreshing = weather.status === 'refreshing';

  // ── v1.6.0: ordered dashboard ─────────────────────────────────────────────
  // Sections render from the saved order rather than from JSX order, so the
  // dashboard editor and the home screen cannot drift apart. A chapter heading
  // is emitted wherever the chapter *changes*, which keeps the headings honest
  // even when someone puts a "week" card above a "now" card.
  const orderedSections = effectiveSectionOrder(appMode, settings.sectionOrder ?? []).filter(
    (id) => SECTION_AVAILABLE[id] && showSection(id),
  );

  /**
   * One switch instead of twenty inline blocks: the previous JSX order WAS the
   * data model, so reordering meant editing JSX. Each case keeps the exact
   * reveal timings, feature flags and data guards the block had before.
   */
  const renderHomeSection = (id: HomeSectionId): React.ReactNode => {
    const data = weather.data;
    if (!data) return null;
    switch (id) {
      case 'highlights':
        return (
          <Reveal delay={60}>
            <HighlightsCard theme={theme} highlights={highlights} />
          </Reveal>
        );

      case 'journal':
        return (
          <View ref={journalWrapRef} collapsable={false}>
            <ComfortJournalCard
              theme={theme}
              today={comfort.today}
              total={comfort.total}
              entries={comfort.entries}
              onRate={(rating) => {
                comfort.rate(rating, {
                  tApparent: data.current.apparentTemperature,
                  humidity: data.current.humidity,
                  wind: data.current.windSpeed,
                  tMax: data.daily[0] ? data.daily[0].tMax : data.current.temperature,
                  tMin: data.daily[0] ? data.daily[0].tMin : data.current.temperature,
                });
              }}
              revealDelay={100}
            />
          </View>
        );

      case 'nowcast':
        return (
          <Reveal delay={80}>
            <NowcastCard theme={theme} minutely={data.minutely} nowcast={nowcast} />
          </Reveal>
        );

      case 'warnings':
        return (
          <>
            {FEATURES.meteoalarm ? (
              <Reveal delay={156}>
                <WarningsCard
                  theme={theme}
                  warnings={meteoAlarm.warnings}
                  status={meteoAlarm.status}
                  updatedAt={meteoAlarm.updatedAt}
                  now={planningNow}
                />
              </Reveal>
            ) : null}
            {FEATURES.nws ? (
              <Reveal delay={157}>
                <USWarningsCard
                  theme={theme}
                  alerts={nwsWarnings.alerts}
                  status={nwsWarnings.status}
                  updatedAt={nwsWarnings.updatedAt}
                  now={planningNow}
                />
              </Reveal>
            ) : null}
            {FEATURES.canada ? (
              <Reveal delay={158}>
                <CanadaWarningsCard
                  theme={theme}
                  alerts={canadaAlerts.alerts}
                  status={canadaAlerts.status}
                  updatedAt={canadaAlerts.updatedAt}
                  now={planningNow}
                />
              </Reveal>
            ) : null}
            {/*
              The provider-freshness card used to sit here, above the fold and
              un-hideable (its section is in ALWAYS_VISIBLE_SECTIONS). That spent
              the most valuable screen space on internals and read like a debug
              build. Provider health now lives in Settings → Data sources, and
              the OfflineBanner already surfaces stale/failed data where it
              matters.
            */}
          </>
        );

      case 'rainChart':
        return (
          <Reveal delay={100} wipe>
            <Card theme={theme} title={t('card_rain')}>
              <RainProbabilityChart
                theme={theme}
                hours={data.hourly}
                calibration={forecastCalibration.rain}
                rainEpisodes={ensemble.spread ? ensemble.spread.rainEpisodes ?? [] : null}
                ensemblePoints={ensemble.spread?.points ?? null}
                ensembleFetchedAt={ensemble.spread?.fetchedAt ?? null}
                now={planningNow}
              />
            </Card>
          </Reveal>
        );

      case 'hourly':
        return (
          <Reveal delay={170} wipe>
            <HourlyForecast theme={theme} hours={data.hourly} focus={hourFocus} />
          </Reveal>
        );

      case 'trend':
        return FEATURES.trendChart ? (
          <>
            <Reveal delay={140} wipe>
              <TrendChart theme={theme} hours={data.hourly} ensemble={ensemble.spread?.points ?? null} />
            </Reveal>
            <Reveal delay={165}>
              <EnsembleCalibrationCard theme={theme} summary={forecastCalibration.ensemble} />
            </Reveal>
          </>
        ) : null;

      case 'daily':
        return (
          <Reveal delay={120}>
            <SectionTitle theme={theme}>{t('sec_daily')}</SectionTitle>
            <DailyForecast theme={theme} days={data.daily} onPressDay={handlePressDay} />
          </Reveal>
        );

      case 'pastWeek':
        return (
          <Reveal delay={150}>
            <PastWeekCard
              theme={theme}
              days={pastDays.days}
              location={active}
              pastDaysRange={settings.pastDaysRange}
              onRangeChange={(range) => updateSettings({ pastDaysRange: range })}
            />
          </Reveal>
        );

      case 'climate':
        return FEATURES.climate ? (
          <Reveal delay={152}>
            <ClimateCard
              theme={theme}
              months={climateNormals.months}
              status={climateNormals.status}
              todayTMax={data.daily[0]?.tMax ?? null}
            />
          </Reveal>
        ) : null;

      case 'bestWindow':
        return FEATURES.bestWindow ? (
          <Reveal delay={210}>
            <BestWindowCard
              theme={theme}
              line={bestWindowLabel}
              score={bestWindow?.score ?? null}
              reasons={bestWindow?.reasons ?? []}
              preferences={effectiveOutdoorPreferences(settings.outdoorPreferences)}
              onPreferenceStep={adjustOutdoorPreference}
              windowFeedback={outdoorWindowFeedback.vote}
              windowFeedbackTrend={outdoorWindowFeedback.trend}
              onWindowFeedback={(vote) => {
                haptics.select();
                outdoorWindowFeedback.submit(vote);
              }}
              journalSamples={comfort.total}
              journalSuggestionSamples={comfort.calibration?.samples ?? comfort.total}
              journalSuggestionOffsetC={comfort.calibration?.offsetC ?? null}
              journalAppliedOffsetC={settings.outdoorPreferences.journalTemperatureOffsetC ?? 0}
              onApplyJournalSuggestion={applyJournalOutdoorSuggestion}
              onResetJournalSuggestion={resetJournalOutdoorSuggestion}
              weekend={weekend?.line ?? null}
            />
          </Reveal>
        ) : null;

      case 'activity':
        return FEATURES.activityPlanner ? (
          <Reveal delay={160}>
            <ActivityCard theme={theme} data={data} />
          </Reveal>
        ) : null;

      case 'tripPlanner':
        return (
          <Reveal delay={165}>
            <TripPlannerCard
              theme={theme}
              favorites={favoritesState.favorites}
              outdoorPreferences={settings.outdoorPreferences}
              onOpenFavorites={() => setFavoritesOpen(true)}
            />
          </Reveal>
        );

      case 'marine':
        return FEATURES.marineForecast ? (
          <Reveal delay={200}>
            <MarineCard theme={theme} state={marine} />
          </Reveal>
        ) : null;

      case 'calendar':
        return FEATURES.calendarWeather ? (
          <Reveal delay={180}>
            <CalendarCard
              theme={theme}
              state={calendarWeather}
              data={data}
              onEnable={() => setCalendarEnabled(true)}
            />
          </Reveal>
        ) : null;

      case 'yearReview':
        return <YearReviewCard theme={theme} rows={yearReview.rows} revealDelay={140} />;

      case 'records':
        return <RecordCard theme={theme} records={records.records} revealDelay={180} />;

      case 'onThisDay':
        return FEATURES.onThisDay ? (
          <Reveal delay={154}>
            <OnThisDayCard
              theme={theme}
              years={onThisDay.years}
              status={onThisDay.status}
              onExplore={() => setHistoryOpen(true)}
            />
          </Reveal>
        ) : null;

      case 'aurora':
        return FEATURES.aurora ? (
          <Reveal delay={220}>
            <AuroraCard
              theme={theme}
              forecast={aurora.forecast}
              latitude={active?.latitude ?? null}
              extras={aurora.extras}
            />
          </Reveal>
        ) : null;

      case 'models':
        return FEATURES.modelComparison ? (
          <Reveal delay={205}>
            <Card theme={theme} title={t('mc_title')} icon={Database} onPress={() => setModelsOpen(true)}>
              <Text style={[styles.credit, { color: theme.textTertiary }]}>{t('mc_caption')}</Text>
            </Card>
          </Reveal>
        ) : null;

      default:
        return null;
    }
  };

  if (!bootstrapped || locating || (weather.status === 'loading' && !weather.data && !weather.errorMessage)) {
    return (
      <View style={[styles.root, styles.center]}>
        <AnimatedBackground gradient={theme.gradient} />
        <ActivityIndicator size="large" color={theme.textPrimary} />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <AnimatedBackground
        gradient={theme.gradient}
        particles={isSimpleMode ? null : particles}
        condition={condition}
        isDay={weatherThemeResult.isDay}
        animated={settings.skyMotion}
        calm={isSimpleMode}
        wind={weather.data?.current.windSpeed ?? 0}
      />
      <StatusBar style={theme.isLight ? 'dark' : 'light'} />

      {active ? (
        <ScrollYProvider value={scrollY}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: insets.top + 8, paddingHorizontal: 16, zIndex: 20, elevation: 8 }}>
            <Surface theme={theme} style={styles.locationButton}>
              <Pressable
                style={({ pressed }) => [styles.pillInner, pressed && { opacity: 0.7 }]}
                onPress={() => {
                  haptics.select();
                  setFavoritesOpen(true);
                }}
                accessibilityRole="button"
                // Distinguish an automatic device fix from a saved city for
                // screen readers as well as visually (the icon differs).
                accessibilityLabel={
                  active.source === 'device'
                    ? `${t('my_location')}: ${active.name}`
                    : `${active.name}. ${t('fav_title')}`
                }
              >
                {active.source === 'device' ? (
                  <LocateFixed size={15} color={theme.textSecondary} strokeWidth={2.4} />
                ) : (
                  <MapPin size={15} color={theme.textSecondary} strokeWidth={2.4} />
                )}
                <Text style={[styles.locationButtonText, { color: theme.textPrimary }]} numberOfLines={1}>
                  {active.name}
                </Text>
                <ChevronDown size={16} color={theme.textSecondary} strokeWidth={2.6} />
              </Pressable>
            </Surface>

            <View style={styles.headerActions}>
              <Surface theme={theme} style={styles.iconButton}>
                <Pressable
                  onPress={() => {
                    haptics.select();
                    setAlertsOpen(true);
                  }}
                  // 38dp visual target with an 8dp slop: the visible chrome stays
                // compact so the city name has room, while the touch area still
                // clears the 48dp floor.
                hitSlop={8}
                style={({ pressed }) => [styles.iconButtonInner, pressed && { opacity: 0.6 }]}
                  accessibilityRole="button"
                  accessibilityLabel={t('a11y_open_alerts')}
                >
                  <Bell size={20} color={theme.textPrimary} strokeWidth={2.2} />
                </Pressable>
              </Surface>
              <Surface theme={theme} style={styles.iconButton}>
                <Pressable
                  onPress={() => {
                    haptics.select();
                    setSearchOpen(true);
                  }}
                  // 38dp visual target with an 8dp slop: the visible chrome stays
                // compact so the city name has room, while the touch area still
                // clears the 48dp floor.
                hitSlop={8}
                style={({ pressed }) => [styles.iconButtonInner, pressed && { opacity: 0.6 }]}
                  accessibilityRole="button"
                  accessibilityLabel={t('a11y_open_search')}
                >
                  <SearchIcon size={20} color={theme.textPrimary} strokeWidth={2.2} />
                </Pressable>
              </Surface>
              <Surface theme={theme} style={styles.iconButton}>
                <Pressable
                  onPress={() => {
                    haptics.select();
                    setSettingsOpen(true);
                  }}
                  // 38dp visual target with an 8dp slop: the visible chrome stays
                // compact so the city name has room, while the touch area still
                // clears the 48dp floor.
                hitSlop={8}
                style={({ pressed }) => [styles.iconButtonInner, pressed && { opacity: 0.6 }]}
                  accessibilityRole="button"
                  accessibilityLabel={t('a11y_open_settings')}
                >
                  <SettingsIcon size={20} color={theme.textPrimary} strokeWidth={2.2} />
                </Pressable>
              </Surface>
            </View>
          </View>

        <Animated.ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.content,
            theme.density === 'compact' && styles.contentCompact,
            // Tablets and landscape use the width instead of stretching a phone
            // column: cap the readable column and centre it.
            {
              maxWidth: responsive.contentMaxWidth,
              width: '100%',
              alignSelf: 'center',
              paddingBottom: insets.bottom + 32,
            },
          ]}
          showsVerticalScrollIndicator={false}
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                haptics.light();
                weather.refresh();
              }}
              // Ink, not a hardcoded white: the spinner sits on whatever sky the
              // condition produces, and the platform pill needs no tint of ours.
              tintColor={theme.textPrimary}
              colors={[theme.textPrimary]}
            />
          }
        >

          <OfflineBanner
            theme={theme}
            fetchedAt={weather.data?.fetchedAt ?? null}
            snapshotLocationId={weatherLocationKey(
              weather.data?.location.latitude,
              weather.data?.location.longitude,
            )}
            currentLocationId={weatherLocationKey(active?.latitude, active?.longitude)}
            offline={weather.offline}
            onRetry={() => {
              haptics.light();
              weather.refresh();
            }}
          />

          {locationError ? (
            <Animated.View entering={FadeIn.duration(500)} style={styles.noticeWrap}>
              <View style={[styles.notice, { backgroundColor: theme.chipBg }]}>
                <Navigation2 size={14} color={theme.textSecondary} strokeWidth={2.4} />
                <Text style={[styles.noticeText, { color: theme.textSecondary }]}>
                  {locationError}
                </Text>
              </View>
            </Animated.View>
          ) : null}

          {weather.status === 'error' && !weather.data ? (
            <ErrorState
              theme={theme}
              title={t('err_weather')}
              message={weather.errorMessage ?? t('err_generic')}
              actionLabel={t('err_retry')}
              onAction={weather.refresh}
            />
          ) : weather.data ? (
            <>
              {alertState.activeAlerts.length > 0 ? (
                <Reveal delay={30}>
                  <View style={styles.alertsStack}>
                    {alertState.activeAlerts.slice(0, 3).map((alert) => (
                      <Pressable
                        key={alert.key}
                        onPress={() => {
                          haptics.warning();
                          setAlertsOpen(true);
                        }}
                        style={({ pressed }) => [
                          styles.alertBanner,
                          {
                            // A solid severity surface: white text on a 24–28%
                            // tint measured ~1.5:1 over the sky. The fill flips
                            // with the ink so `textPrimary` always sits on it,
                            // and the red/yellow reading is kept.
                            backgroundColor:
                              alert.severity === 'severe'
                                ? inkIsDark
                                  ? '#F3C3C0'
                                  : '#4E1A1A'
                                : inkIsDark
                                  ? '#F3E4AE'
                                  : '#453D18',
                            borderColor:
                              alert.severity === 'severe'
                                ? inkIsDark
                                  ? 'rgba(150,45,45,0.55)'
                                  : 'rgba(255,180,175,0.55)'
                                : inkIsDark
                                  ? 'rgba(140,112,15,0.55)'
                                  : 'rgba(245,222,122,0.55)',
                          },
                          pressed && { opacity: 0.8 },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`${alert.title}. ${alert.message}`}
                      >
                        <TriangleAlert
                          size={17}
                          color={
                            alert.severity === 'severe'
                              ? seriesColor('negative', theme)
                              : seriesColor('warning', theme)
                          }
                          strokeWidth={2.2}
                        />
                        <View style={styles.alertTexts}>
                          <Text style={[styles.alertTitle, { color: theme.textPrimary }]}>{alert.title}</Text>
                          <Text style={[styles.alertMessage, { color: theme.textSecondary }]} numberOfLines={2}>
                            {alert.message}
                          </Text>
                        </View>
                      </Pressable>
                    ))}
                  </View>
                </Reveal>
              ) : null}

              <Reveal delay={0}>
                <CurrentWeather
                  theme={theme}
                  location={active}
                  current={weather.data.current}
                  today={weather.data.daily[0] ?? null}
                  conditionLabel={conditionLabel}
                  commentary={commentary}
                  onShare={() => {
                    void shareWeather();
                  }}
                  sharing={sharing}
                />
              </Reveal>

              {/* ── bot2: aurora + alerts + wear ── */}
              {wearLine ? (
                <Reveal delay={20}>
                  <Text style={[styles.wearLine, { color: theme.textSecondary }, skyInk(theme)]}>
                    {wearLine.text}
                  </Text>
                </Reveal>
              ) : null}

              {/* Direct shortcut to personalization, so it is reachable without
                  hunting through Settings. Simple mode has a fixed essentials dashboard. */}
              {!isSimpleMode ? (
              <Reveal delay={30}>
                <Pressable
                  onPress={() => {
                    haptics.select();
                    setDashboardOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t('dash_edit')}
                  style={({ pressed }) => [
                    styles.customizeChip,
                    { backgroundColor: theme.chipBg, opacity: pressed ? 0.7 : 1 },
                  ]}
                >
                  <LayoutGrid size={14} color={theme.textSecondary} strokeWidth={2.2} />
                  <Text
                    numberOfLines={1}
                    style={[styles.customizeChipText, { color: theme.textSecondary }]}
                  >
                    {t('dash_edit')}
                  </Text>
                </Pressable>
              </Reveal>
              ) : null}

              {orderedSections.map((id, index) => {
                const chapter = SECTION_CHAPTER[id];
                const previousChapter =
                  index === 0 ? null : SECTION_CHAPTER[orderedSections[index - 1]];
                return (
                  <React.Fragment key={id}>
                    {chapter !== previousChapter ? (
                      <Reveal delay={40}>
                        <ChapterHeader theme={theme} title={t(CHAPTER_TITLE_KEYS[chapter])} />
                      </Reveal>
                    ) : null}
                    {renderHomeSection(id)}
                  </React.Fragment>
                );
              })}

              {orderedSections.length === 0 ? (
                <Reveal delay={40}>
                  <Pressable
                    onPress={() => {
                      haptics.select();
                      setDashboardOpen(true);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`${t('st_all_hidden')} ${t('st_all_hidden_body')}`}
                    style={({ pressed }) => [
                      styles.emptyCards,
                      {
                        backgroundColor: theme.cardBg,
                        borderColor: theme.cardBorder,
                        opacity: pressed ? 0.75 : 1,
                      },
                    ]}
                  >
                    <LayoutGrid size={22} color={theme.textSecondary} strokeWidth={2} />
                    <View style={styles.emptyCardsTexts}>
                      <Text style={[styles.emptyCardsTitle, { color: theme.textPrimary }]}>
                        {t('st_all_hidden')}
                      </Text>
                      <Text style={[styles.emptyCardsBody, { color: theme.textSecondary }]}>
                        {t('st_all_hidden_body')}
                      </Text>
                    </View>
                  </Pressable>
                </Reveal>
              ) : null}

              <Reveal delay={160}>
                <ChapterHeader theme={theme} title={t('sec_details')} />
                <DetailCards
                  theme={theme}
                  current={weather.data.current}
                  today={weather.data.daily[0] ?? null}
                  aqi={weather.data.aqi}
                  aqiScale={settings.aqiScale}
                  utcOffsetSeconds={weather.data.utcOffsetSeconds}
                  location={active}
                  yearAgo={yearAgo}
                  hourly={weather.data.hourly}
                  hourlyAll={weather.data.hourlyAll}
                  elevation={weather.data.elevation}
                  hiddenTiles={effectiveHidden}
                  detailOrder={effectiveDetailOrder(appMode, settings.detailOrder)}
                  onOpenTopic={
                    FEATURES.tileDetails
                      ? (topic) => {
                          haptics.select();
                          setDetailTopic(topic as TopicKey);
                        }
                      : undefined
                  }
                />
              </Reveal>

              <Reveal delay={100}>
                <View style={styles.footerRow}>
                  <Text style={[styles.credit, { color: theme.textTertiary }, skyInk(theme)]}>
                    {t('home_updated').replace(
                      '{time}',
                      new Date(weather.data.fetchedAt).toLocaleTimeString(getLanguage(), {
                        hour: settings.timeFormat === '24h' ? '2-digit' : 'numeric',
                        minute: '2-digit',
                        hour12: settings.timeFormat !== '24h',
                      }),
                    )}
                  </Text>
                </View>
              </Reveal>
            </>
          ) : (
            <SkeletonDashboard theme={theme} />
          )}
        </Animated.ScrollView>
        </View>
        </ScrollYProvider>
      ) : (
        <View style={[styles.noLocation, { paddingTop: insets.top + 24 }]}>
          <ErrorState
            theme={theme}
            title={t('err_welcome')}
            message={
              locationError ??
              t('err_welcome_msg')
            }
            variant="empty"
          />
          <Pressable
            onPress={() => setSearchOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t('home_choose_city')}
            style={({ pressed }) => [
              styles.pickButton,
              { backgroundColor: theme.chipBg, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <SearchIcon size={17} color={theme.textPrimary} strokeWidth={2.4} />
            <Text style={[styles.pickButtonText, { color: theme.textPrimary }]}>
              {t('home_choose_city')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              haptics.light();
              void requestDeviceLocation();
            }}
            accessibilityRole="button"
            accessibilityLabel={t('ob2_loc_device')}
            style={({ pressed }) => [
              styles.pickButton,
              { backgroundColor: theme.chipBg, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <LocateFixed size={17} color={theme.textPrimary} strokeWidth={2.4} />
            <Text style={[styles.pickButtonText, { color: theme.textPrimary }]}>
              {t('ob2_loc_device')}
            </Text>
          </Pressable>
        </View>
      )}

      {weather.data ? (
        <ShareCard
          theme={theme}
          data={weather.data}
          conditionLabel={conditionLabel}
          cardRef={shareCardRef}
          variant={settings.shareVariant}
          style={settings.shareStyle}
          includeCity={settings.shareIncludeCity}
        />
      ) : null}

      <SettingsSheet
        theme={theme}
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdate={updateSettings}
        ready={settingsReady}
        providerCheck={providerCheck}
        primaryTemp={weather.data?.current.temperature ?? null}
        lastUpdated={weather.data?.fetchedAt ?? null}
        accuracyHistory={providerStatus.history}
        onOpenDashboard={() => {
          setSettingsOpen(false);
          setDashboardOpen(true);
        }}
        onOpenAlerts={() => {
          setSettingsOpen(false);
          setAlertsOpen(true);
        }}
        onOpenModelComparison={() => {
          setSettingsOpen(false);
          setModelsOpen(true);
        }}
        weather={weather.data}
        ensemble={ensemble}
        officialWarnings={meteoAlarm}
        secondaryProvider={providerCheck}
        onRestartSetup={() => {
          setSettingsOpen(false);
          onboarding.restart();
        }}
        update={appUpdate}
      />

      <ModePrompt
        theme={theme}
        visible={onboarding.done === true && settingsReady && !settings.modePromptSeen}
        onChoose={(mode) => updateSettings({ appMode: mode, modePromptSeen: true })}
        onSkip={() => updateSettings({ modePromptSeen: true })}
      />

      <OnboardingFlow
        theme={theme}
        visible={onboarding.done === false}
        settings={settings}
        onUpdate={updateSettings}
        onFinish={onboarding.complete}
        onPickLocation={selectLocation}
        onUseDeviceLocation={requestDeviceLocation}
        locationName={active?.name ?? null}
      />

      <DashboardEditor
        theme={theme}
        visible={dashboardOpen && !isSimpleMode}
        onClose={() => setDashboardOpen(false)}
        state={{
          sectionOrder: settings.sectionOrder,
          detailOrder: settings.detailOrder,
          hidden: settings.hiddenTiles ?? [],
        }}
        onChange={(patch) => updateSettings(patch)}
      />

      <AlertsScreen
        theme={theme}
        visible={alertsOpen}
        onClose={() => setAlertsOpen(false)}
        settings={alertState.settings}
        onToggle={alertState.toggleAlert}
        onUpdateQuiet={alertState.updateQuietHours}
        onUpdateFavoriteRefreshInterval={alertState.updateFavoriteRefreshInterval}
        ready={alertState.ready}
        currentImpacts={currentImpacts}
        feedbackScope={weatherLocationKey(active?.latitude, active?.longitude) ?? 'current-location'}
      />

      <MapScreen
        theme={theme}
        location={active ?? { id: 'current', name: 'World', latitude: 20, longitude: 0 }}
        visible={mapOpen}
        onClose={() => setMapOpen(false)}
        onOpenRadar={() => {
          setMapOpen(false);
          setRadarOpen(true);
        }}
      />

      <RadarScreen
        theme={theme}
        location={active ?? { id: 'current', name: 'World', latitude: 20, longitude: 0 }}
        visible={radarOpen}
        nwsAlerts={nwsWarnings.alerts}
        onClose={() => setRadarOpen(false)}
        onOpenLayers={() => {
          setRadarOpen(false);
          setMapOpen(true);
        }}
      />

      <SearchOverlay
        theme={theme}
        visible={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelect={selectLocation}
        favorites={favoritesState.favorites}
        onToggleFavorite={(location) => {
          favoritesState.toggleFavorite(location);
        }}
        isFavorite={favoritesState.isFavorite}
      />

      <FavoritesSheet
        theme={theme}
        visible={favoritesOpen}
        onClose={() => setFavoritesOpen(false)}
        onSelect={selectLocation}
        favorites={favoritesState.favorites}
        onRemove={favoritesState.removeFavorite}
        ready={favoritesState.ready}
        onCompare={() => {
          setFavoritesOpen(false);
          setCompareOpen(true);
        }}
        onAddCity={() => {
          setFavoritesOpen(false);
          setSearchOpen(true);
        }}
        onUseDeviceLocation={() => {
          setFavoritesOpen(false);
          void requestDeviceLocation();
        }}
        onOpenMap={() => {
          setFavoritesOpen(false);
          setMapOpen(true);
        }}
      />

      <CompareScreen
        theme={theme}
        visible={compareOpen}
        onClose={() => setCompareOpen(false)}
        entries={comparison.results}
        status={comparison.status}
        favorites={favoritesState.favorites}
        onRetry={comparison.reload}
      />

      <ModelComparisonScreen
        theme={theme}
        visible={modelsOpen}
        onClose={() => setModelsOpen(false)}
        results={modelComparison.results}
        status={modelComparison.status}
      />

      <TileDetailScreen
        theme={theme}
        topic={detailTopic}
        data={weather.data}
        visible={detailTopic !== null && weather.data !== null}
        animStyle={settings.detailAnimation}
        aqiScale={settings.aqiScale}
        onAqiScaleChange={(scale) => updateSettings({ aqiScale: scale })}
        pastDays={pastDays.days}
        aqiHistory={aqiHistory.days !== null ? { days: aqiHistory.days, stale: aqiHistory.stale } : null}
        yearDays={yearDaysState.days}
        onClose={() => setDetailTopic(null)}
      />

      <DayDetailScreen
        theme={theme}
        day={dayDetail?.day ?? null}
        index={dayDetail?.index ?? 0}
        hours={
          dayDetail && weather.data
            ? weather.data.hourlyAll.filter((hour) => hour.time.startsWith(dayDetail.day.date))
            : []
        }
        ensemble={
          dayDetail && ensemble.spread
            ? ensemble.spread.points.filter((point) => point.time.startsWith(dayDetail.day.date))
            : null
        }
        visible={dayDetail !== null && weather.data !== null}
        animStyle={settings.detailAnimation}
        onClose={() => setDayDetail(null)}
      />

      <HistoricalExplorerScreen
        theme={theme}
        visible={historyOpen && active !== null}
        animStyle={settings.detailAnimation}
        latitude={active?.latitude ?? null}
        longitude={active?.longitude ?? null}
        todayTMax={weather.data?.daily[0]?.tMax ?? null}
        normals={climateNormals.months}
        onClose={() => setHistoryOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: 16,
    gap: 22,
  },
  contentCompact: {
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    // The sticky header must paint above the feed: without a z-index the
    // Android elevation of the cards can win and content shows through.
    zIndex: 20,
    elevation: 8,
  },
  locationButton: {
    flex: 1,
    minWidth: 0,
    borderRadius: 999,
  },
  pillInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  locationButtonText: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    fontFamily: F.semibold,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 6,
    flexShrink: 0,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  iconButtonInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noticeWrap: {
    marginTop: -6,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    fontFamily: F.medium,
  },
  alertsStack: {
    gap: 8,
  },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderRadius: 22,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 15,
  },
  alertTexts: {
    flex: 1,
    gap: 1,
  },
  alertTitle: {
    fontSize: 14,
    fontFamily: F.bold,
  },
  alertMessage: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  credit: {
    textAlign: 'center',
    fontSize: 12,
    marginTop: 4,
  },
  // ── bot2: aurora + alerts + wear ──
  wearLine: {
    textAlign: 'center',
    fontSize: 12.5,
    fontFamily: F.medium,
    marginTop: 2,
  },
  customizeChip: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    minHeight: 38,
    maxWidth: '80%',
  },
  customizeChipText: {
    fontSize: 12,
    fontFamily: F.medium,
    flexShrink: 1,
  },
  emptyCards: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
  },
  emptyCardsTexts: { flex: 1, gap: 3 },
  emptyCardsTitle: { fontSize: 15, fontFamily: F.semibold },
  emptyCardsBody: { fontSize: 12.5, lineHeight: 18, fontFamily: F.regular },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 12,
  },
  noLocation: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  pickButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 999,
  },
  pickButtonText: {
    fontSize: 15.5,
    fontFamily: F.semibold,
  },
});
