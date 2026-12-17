import React, { useMemo, useState } from 'react';
import { t, tWmo } from '../utils/i18n';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Droplet, ChevronDown } from '../utils/uiIcons';
import { useRevealProgress } from './Reveal';
import { useReducedMotion } from '../utils/reduceMotion';
import { haptics } from '../utils/haptics';
import type { AppTheme } from '../theme/palettes';
import { WeatherIcon } from './WeatherIcon';
import { formatDayLabel, formatTemp, tempColor } from '../utils/format';
import { F } from '../theme/typography';
import { RADIUS, seriesColor, skyInk } from '../theme/tokens';
import type { DayPoint } from '../api/types';

interface DailyForecastProps {
  theme: AppTheme;
  days: DayPoint[];
  /** Optional tap handler - rows become pressable and open the day deep-dive. */
  onPressDay?: (day: DayPoint, index: number) => void;
}

const PREVIEW_COUNT = 7;

export const DailyForecast = React.memo(function DailyForecast({
  theme,
  days,
  onPressDay,
}: DailyForecastProps) {
  const [expanded, setExpanded] = useState(false);
  const compact = theme.density === 'compact';
  // The rain percentage and its droplet are the only coloured text here; they
  // follow the ink rather than the sky (see theme/tokens.ts).
  const rainInk = seriesColor('precipText', theme);

  // Memoize visible days slice based on expanded state and days array.
  const visible = useMemo(
    () => (expanded ? days : days.slice(0, PREVIEW_COUNT)),
    [days, expanded],
  );

  // Single-pass computation of week min/max temperature range to avoid array allocations and multiple iterations.
  const { weekMin, range } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < days.length; i++) {
      const day = days[i];
      if (day.tMin < min) min = day.tMin;
      if (day.tMax > max) max = day.tMax;
    }
    const r = Math.max(max - min, 1);
    return { weekMin: min, range: r };
  }, [days]);

  if (!days.length) return null;

  const hasMore = days.length > PREVIEW_COUNT;

  return (
    <View
      style={[
        styles.container,
        // A real surface, matching Card: the week used to be drawn straight on
        // the sky, which left every row label at the mercy of the gradient.
        { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
        compact && styles.containerCompact,
      ]}
    >
      {visible.map((day, index) => {
        const leftPct = ((day.tMin - weekMin) / range) * 100;
        const widthPct = Math.max(((day.tMax - day.tMin) / range) * 100, 8);
        const rowStyle = [
          styles.row,
          index > 0 && {
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: theme.trackColor,
          },
        ];
        const content = (
          <>
            <Text
              style={[styles.dayLabel, { color: theme.textPrimary }, index === 0 && { fontFamily: F.bold }, skyInk(theme)]}
              numberOfLines={1}
            >
              {formatDayLabel(day.date, index)}
            </Text>
            <WeatherIcon code={day.weatherCode} isDay size={22} themeColor={theme.textPrimary} />
            {day.precipProbabilityMax >= 15 ? (
              <View style={styles.precipRow}>
                <Droplet size={10} color={rainInk} strokeWidth={2.6} />
                <Text style={[styles.precipText, { color: rainInk }, skyInk(theme)]} numberOfLines={1}>
                  {Math.round(day.precipProbabilityMax)}%
                </Text>
              </View>
            ) : (
              <View style={styles.precipPlaceholder} />
            )}
            <Text style={[styles.tempMin, { color: theme.textSecondary }, skyInk(theme)]} numberOfLines={1}>
              {formatTemp(day.tMin)}
            </Text>
            <View style={[styles.barTrack, { backgroundColor: theme.trackColor }]}>
              <GrowBar
                colors={[tempColor(day.tMin), tempColor(day.tMax)]}
                leftPct={leftPct}
                widthPct={widthPct}
                order={index}
              />
            </View>
            <Text style={[styles.tempMax, { color: theme.textPrimary }, skyInk(theme)]} numberOfLines={1}>
              {formatTemp(day.tMax)}
            </Text>
          </>
        );
        const rowLabel = `${formatDayLabel(day.date, index)}, ${tWmo(day.weatherCode)}, ${formatTemp(
          day.tMin,
        )} / ${formatTemp(day.tMax)}, ${t('rain_chance')} ${Math.round(day.precipProbabilityMax)}%`;
        if (!onPressDay) {
          return (
            <View key={day.date} style={rowStyle}>
              {content}
            </View>
          );
        }
        return (
          <Pressable
            key={day.date}
            onPress={() => {
              haptics.select();
              onPressDay(day, index);
            }}
            style={({ pressed }) => [...rowStyle, pressed && { opacity: 0.6 }]}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={rowLabel}
          >
            {content}
          </Pressable>
        );
      })}

      {hasMore ? (
        <Pressable
          onPress={() => {
            haptics.select();
            setExpanded((previous) => !previous);
          }}
          style={({ pressed }) => [
            styles.expandButton,
            { backgroundColor: theme.chipBg },
            pressed && { opacity: 0.7 },
          ]}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
        >
          <Text style={[styles.expandText, { color: theme.textPrimary }, skyInk(theme)]} numberOfLines={1}>
            {expanded
              ? t('df_show_less')
              : t('df_show_all').replace('{n}', String(days.length))}
          </Text>
          <ChevronDown
            size={15}
            color={theme.textPrimary}
            strokeWidth={2.4}
            style={expanded ? styles.chevronUp : undefined}
          />
        </Pressable>
      ) : null}
    </View>
  );
});

/**
 * Temperature-range segment that grows out from its left edge once the
 * surrounding Reveal plays. Rows are staggered so the week fills in top-down.
 */
function GrowBar({
  colors,
  leftPct,
  widthPct,
  order,
}: {
  colors: [string, string];
  leftPct: number;
  widthPct: number;
  order: number;
}) {
  const progress = useRevealProgress();
  const reducedMotion = useReducedMotion();
  const stagger = Math.min(order * 0.07, 0.5);
  const growStyle = useAnimatedStyle(() => {
    if (!progress || reducedMotion) return { width: `${widthPct}%` };
    const local = Math.min(1, Math.max(0, (progress.value - stagger) / (1 - stagger)));
    const eased = 1 - Math.pow(1 - local, 3);
    return { width: `${widthPct * eased}%` };
  });

  return (
    <Animated.View style={[styles.barFill, { left: `${leftPct}%` }, growStyle]}>
      <LinearGradient
        colors={colors}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    // Same surface, radius and padding as Card (theme/tokens RADIUS.xl).
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  containerCompact: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
  },
  dayLabel: {
    fontSize: 15,
    fontFamily: F.medium,
    width: 82,
    flexShrink: 1,
  },
  precipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    width: 44,
  },
  precipText: {
    fontSize: 11.5,
    fontFamily: F.semibold,
  },
  precipPlaceholder: {
    width: 44,
  },
  tempMin: {
    fontSize: 15,
    width: 38,
    fontFamily: F.regular,
    textAlign: 'right',
  },
  barTrack: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    marginHorizontal: 10,
    overflow: 'hidden',
  },
  barFill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: 3,
  },
  tempMax: {
    fontSize: 15,
    fontFamily: F.semibold,
    width: 38,
    textAlign: 'right',
  },
  expandButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    alignSelf: 'center',
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 16,
    marginVertical: 10,
  },
  expandText: {
    fontSize: 13,
    fontFamily: F.semibold,
    flexShrink: 1,
  },
  chevronUp: {
    transform: [{ rotate: '180deg' }],
  },
});
