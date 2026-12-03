import { t } from '../utils/i18n';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Sparkles,
  Umbrella,
  CloudLightning,
  ArrowUp,
  ArrowDown,
  Thermometer,
  Wind,
  Sun,
  Snowflake,
  Gauge,
} from '../utils/uiIcons';
import type { LucideIcon } from 'lucide-react-native';
import { Card } from './Card';
import type { AppTheme } from '../theme/palettes';
import type { Highlight, HighlightIcon } from '../utils/highlights';
import { F } from '../theme/typography';
import { seriesColor } from '../theme/tokens';

interface HighlightsCardProps {
  theme: AppTheme;
  highlights: Highlight[];
}

const ICONS: Record<HighlightIcon, LucideIcon> = {
  rain: Umbrella,
  thunder: CloudLightning,
  tempUp: ArrowUp,
  tempDown: ArrowDown,
  swing: Thermometer,
  wind: Wind,
  uv: Sun,
  frost: Snowflake,
  aqi: Gauge,
};

export function HighlightsCard({ theme, highlights }: HighlightsCardProps) {
  if (!highlights.length) return null;

  // `accent` is shared with the year-ago delta text, so it is text-grade: it
  // clears 4.5:1 on cards and 3.6:1 on chips (theme/tokens.ts).
  const iconColor = seriesColor('accent', theme);

  return (
    <Card theme={theme} title={t('card_highlights')} icon={Sparkles}>
      <View style={styles.stack}>
        {highlights.map((highlight) => {
          const Icon = ICONS[highlight.icon];
          return (
            <View key={`${highlight.icon}:${highlight.text}`} style={styles.row}>
              <View style={[styles.iconChip, { backgroundColor: theme.chipBg }]}>
                <Icon size={14} color={iconColor} strokeWidth={2.2} />
              </View>
              <Text style={[styles.text, { color: theme.textPrimary }]}>{highlight.text}</Text>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  iconChip: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
    fontFamily: F.medium,
  },
});
