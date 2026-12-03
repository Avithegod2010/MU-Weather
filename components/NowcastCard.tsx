import { t } from '../utils/i18n';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Umbrella } from '../utils/uiIcons';
import { Card } from './Card';
import type { AppTheme } from '../theme/palettes';
import type { Nowcast } from '../utils/nowcast';
import type { MinutelyPoint } from '../api/types';
import { formatHourLabel, precipUnitLabel } from '../utils/format';
import { F } from '../theme/typography';
import { seriesColor } from '../theme/tokens';

interface NowcastCardProps {
  theme: AppTheme;
  minutely: MinutelyPoint[];
  nowcast: Nowcast;
}

const MAX_MM = 1.5;
/** Tallest bar in dp; the labels get their own row below. */
const BAR_MAX_HEIGHT = 52;

export function NowcastCard({ theme, minutely, nowcast }: NowcastCardProps) {
  if (!minutely.length) return null;

  // Light → heavy rain follows the resolved ink (theme/tokens.ts), so the
  // palest step still clears 3:1 against the card.
  const intensityFor = (mm: number): string =>
    seriesColor(mm >= 0.6 ? 'precipHeavy' : mm >= 0.15 ? 'precipModerate' : 'precipLight', theme);

  return (
    <Card theme={theme} title={t('card_nowcast')} icon={Umbrella}>
      <Text style={[styles.headline, { color: theme.textPrimary }]}>{nowcast.headline}</Text>
      <View
        style={styles.barsRow}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        {minutely.map((point) => {
          const ratio = Math.min(point.precipitation / MAX_MM, 1);
          const height = point.precipitation >= 0.02 ? Math.max(ratio * BAR_MAX_HEIGHT, 10) : 5;
          return (
            <View key={point.time} style={styles.barColumn}>
              <View style={[styles.bar, { height, backgroundColor: intensityFor(point.precipitation) }]} />
            </View>
          );
        })}
      </View>
      {/* Own row, so a 1.3x font scale grows the labels instead of clipping them
          inside the bar row's fixed height. */}
      <View
        style={styles.labelsRow}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        {minutely.map((point, index) => (
          <View key={`label-${point.time}`} style={styles.labelColumn}>
            {index % 4 === 0 ? (
              <Text
                style={[styles.timeLabel, { color: theme.textTertiary }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatHourLabel(point.time, index === 0 && nowcast.wet)}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
      <Text style={[styles.caption, { color: theme.textTertiary }]}>
        {t('card_nowcast_caption').replace('{unit}', precipUnitLabel())}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  headline: {
    fontSize: 16.5,
    fontFamily: F.semibold,
    marginBottom: 14,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    minHeight: BAR_MAX_HEIGHT,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  bar: {
    width: 10,
    borderRadius: 5,
  },
  labelsRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
  },
  labelColumn: {
    flex: 1,
    alignItems: 'center',
  },
  timeLabel: {
    fontSize: 10.5,
    fontFamily: F.medium,
    maxWidth: '100%',
  },
  caption: {
    fontSize: 11.5,
    marginTop: 10,
    fontFamily: F.regular,
  },
});
