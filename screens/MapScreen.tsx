import { SlidingGroup, SlidingItem } from '../components/Sliding';
import React, { useMemo, useRef, useState } from 'react';
import { t, type StringKey } from '../utils/i18n';
import { F } from '../theme/typography';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CloudRain,
  Thermometer,
  Cloud,
  Wind,
  CloudLightning,
  Gauge,
  ChevronLeft,
  Radar as RadarIcon,
  TriangleAlert,
} from '../utils/uiIcons';
import { AnimatedBackground } from '../components/AnimatedBackground';
import { haptics } from '../utils/haptics';
import type { AppTheme } from '../theme/palettes';
import type { GeoLocation } from '../api/types';

type MapLayer = 'precip' | 'temp' | 'clouds' | 'wind' | 'thunder' | 'pressure';

/**
 * Layer chips. `label` stays as the English fallback; `labelKey` is the
 * catalogue entry used for display. The chips shrink to fit, so the longer
 * translations (Temperatur, Θερμοκρασία) stay on one line.
 */
const LAYERS: {
  key: MapLayer;
  label: string;
  labelKey?: StringKey;
  windy: string;
  icon: typeof Cloud;
}[] = [
  { key: 'precip', label: 'Rain', labelKey: 'map_layer_precip', windy: 'rain', icon: CloudRain },
  { key: 'temp', label: 'Temperature', labelKey: 'map_layer_temp', windy: 'temp', icon: Thermometer },
  { key: 'thunder', label: 'Storms', labelKey: 'map_layer_storms', windy: 'thunder', icon: CloudLightning },
  { key: 'clouds', label: 'Clouds', labelKey: 'map_layer_clouds', windy: 'clouds', icon: Cloud },
  { key: 'wind', label: 'Wind', labelKey: 'map_layer_wind', windy: 'wind', icon: Wind },
  { key: 'pressure', label: 'Pressure', labelKey: 'map_layer_pressure', windy: 'pressure', icon: Gauge },
];

function buildWindyUrl(lat: number, lon: number, layer: MapLayer): string {
  const overlay = LAYERS.find((entry) => entry.key === layer)?.windy ?? 'rain';
  const params = new URLSearchParams({
    lat: lat.toFixed(4),
    lon: lon.toFixed(4),
    detailLat: lat.toFixed(4),
    detailLon: lon.toFixed(4),
    zoom: '7',
    level: 'surface',
    overlay,
    message: 'true',
    marker: 'true',
    calendar: 'now',
    type: 'map',
    location: 'coordinates',
    metricWind: 'km/h',
    metricTemp: '°C',
    radarRange: '-1',
  });
  return `https://embed.windy.com/embed2.html?${params.toString()}`;
}

interface MapScreenProps {
  theme: AppTheme;
  location: GeoLocation;
  visible: boolean;
  onClose: () => void;
  /** Open the animated RainViewer radar for the same location. */
  onOpenRadar: () => void;
}

export function MapScreen({ theme, location, visible, onClose, onOpenRadar }: MapScreenProps) {
  const insets = useSafeAreaInsets();
  const [layer, setLayer] = useState<MapLayer>('precip');
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  /** Bumping this remounts the WebView, which is the reload path that works. */
  const [attempt, setAttempt] = useState(0);
  const webRef = useRef<WebView | null>(null);

  const url = useMemo(
    () => buildWindyUrl(location.latitude, location.longitude, layer),
    [location.latitude, location.longitude, layer],
  );

  if (!visible) return null;

  const retry = () => {
    haptics.light();
    setFailed(false);
    setLoading(true);
    setAttempt((value) => value + 1);
    webRef.current?.reload();
  };

  return (
    <Animated.View
      entering={FadeIn.duration(260)}
      exiting={FadeOut.duration(200)}
      style={[styles.container, { paddingTop: insets.top + 6, paddingBottom: insets.bottom + 12 }]}
    >
      <AnimatedBackground gradient={theme.gradient} />

      <View style={styles.header}>
        <View style={styles.headerTexts}>
          <View style={styles.eyebrowRow}>
            <View style={[styles.liveDot, { backgroundColor: theme.accent }]} />
            <Text style={[styles.eyebrow, { color: theme.textSecondary }]}>{t('map_eyebrow')}</Text>
          </View>
          <Text style={[styles.cityName, { color: theme.textPrimary }]} numberOfLines={1}>
            {location.name}
          </Text>
        </View>
        <Pressable
          onPress={() => {
            haptics.select();
            onClose();
          }}
          style={({ pressed }) => [
            styles.backButton,
            { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
            pressed && { opacity: 0.7 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={t('a11y_back')}
        >
          <ChevronLeft size={24} color={theme.textPrimary} strokeWidth={2.4} />
        </Pressable>
      </View>

      <Pressable
        onPress={() => {
          haptics.select();
          onOpenRadar();
        }}
        style={({ pressed }) => [
          styles.radarButton,
          { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
          pressed && { opacity: 0.8 },
        ]}
        accessibilityRole="button"
        accessibilityLabel={t('radar_open_radar')}
      >
        <RadarIcon size={17} color={theme.textPrimary} strokeWidth={2.2} />
        <Text style={[styles.radarButtonText, { color: theme.textPrimary }]} numberOfLines={1}>
          {t('radar_open_radar')}
        </Text>
      </Pressable>

      <SlidingGroup
        theme={theme}
        activeIndex={LAYERS.findIndex((entry) => entry.key === layer)}
        color={theme.isLight ? '#FFFFFF' : '#F4F6FA'}
        style={[styles.chipsWrap, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}
      >
        {LAYERS.map((entry, index) => {
          const Icon = entry.icon;
          const isActive = layer === entry.key;
          return (
            <SlidingItem
              key={entry.key}
              index={index}
              onPress={() => {
                haptics.select();
                setLayer(entry.key);
              }}
              style={styles.chip}
              pressedOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
            >
              <Icon
                size={19}
                color={isActive ? '#1C2431' : theme.textSecondary}
                strokeWidth={2.1}
              />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                style={[
                  styles.chipLabel,
                  { color: isActive ? '#1C2431' : theme.textSecondary },
                ]}
              >
                {entry.labelKey ? t(entry.labelKey) : entry.label}
              </Text>
            </SlidingItem>
          );
        })}
      </SlidingGroup>

      <View style={styles.mapWrap}>
        <WebView
          key={attempt}
          ref={webRef}
          source={{ uri: url }}
          style={[styles.webview, { backgroundColor: '#9FB2C8' }]}
          javaScriptEnabled
          domStorageEnabled
          originWhitelist={['https://embed.windy.com']}
          onShouldStartLoadWithRequest={(request) => {
            // originWhitelist compiles to a prefix match, so
            // https://embed.windy.com.evil.tld would pass it — require the
            // exact origin here before anything renders in the WebView.
            const origin = /^([a-z][a-z0-9+.-]*:\/\/[^/?#]+)/i.exec(request.url)?.[1] ?? '';
            return origin.toLowerCase() === 'https://embed.windy.com';
          }}
          setSupportMultipleWindows={false}
          onLoadStart={() => {
            setLoading(true);
            setFailed(false);
          }}
          onLoadEnd={() => setLoading(false)}
          onError={() => {
            setLoading(false);
            setFailed(true);
          }}
          onHttpError={() => {
            setLoading(false);
            setFailed(true);
          }}
        />
        {loading ? (
          <View style={styles.loadingOverlay} pointerEvents="none">
            <ActivityIndicator size="large" color="#FFFFFF" />
          </View>
        ) : null}
        {failed ? (
          <View style={styles.errorOverlay}>
            <TriangleAlert size={26} color={theme.textSecondary} strokeWidth={2.1} />
            <Text style={[styles.errorText, { color: theme.textSecondary }]}>
              {t('radar_error')}
            </Text>
            <Pressable
              onPress={retry}
              style={({ pressed }) => [
                styles.errorButton,
                { backgroundColor: theme.chipBg },
                pressed && { opacity: 0.75 },
              ]}
              accessibilityRole="button"
              accessibilityLabel={t('radar_retry')}
            >
              <Text style={[styles.errorButtonText, { color: theme.textPrimary }]}>
                {t('radar_retry')}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <Text style={[styles.caption, { color: theme.textTertiary }]}>
        {t('map_radar_hint')}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    gap: 16,
    zIndex: 40,
    elevation: 40,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTexts: {
    flex: 1,
    gap: 2,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  eyebrow: {
    fontSize: 12,
    fontFamily: F.bold,
    letterSpacing: 2.2,
  },
  cityName: {
    fontSize: 34,
    fontFamily: F.bold,
    letterSpacing: -0.5,
  },
  backButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  chipsWrap: {
    flexDirection: 'row',
    borderRadius: 999,
    borderWidth: 1,
    padding: 5,
    gap: 2,
  },
  chip: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'center',
    gap: 3,
    paddingVertical: 9,
    borderRadius: 999,
  },
  chipLabel: {
    fontSize: 12.5,
    fontFamily: F.semibold,
  },
  radarButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  radarButtonText: {
    fontSize: 13.5,
    fontFamily: F.semibold,
  },
  mapWrap: {
    flex: 1,
    borderRadius: 32,
    overflow: 'hidden',
    backgroundColor: '#9FB2C8',
  },
  webview: {
    flex: 1,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 26,
    backgroundColor: 'rgba(11,18,32,0.55)',
  },
  errorText: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    color: '#FFFFFF',
  },
  errorButton: {
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
    minHeight: 48,
    justifyContent: 'center',
  },
  errorButtonText: {
    fontSize: 13.5,
    fontFamily: F.semibold,
  },
  caption: {
    textAlign: 'center',
    fontSize: 12.5,
  },
});
