import React from 'react';
import { StyleSheet, Text } from 'react-native';
import type { AppTheme } from '../theme/palettes';
import { F } from '../theme/typography';
import { skyInk } from '../theme/tokens';

interface SectionTitleProps {
  theme: AppTheme;
  children: React.ReactNode;
}

/**
 * Small caps label that sits directly on the sky (no card behind it), so it
 * carries the sky halo. `numberOfLines` keeps a long translation from wrapping
 * into the card below it.
 */
export function SectionTitle({ theme, children }: SectionTitleProps) {
  return (
    <Text style={[styles.title, { color: theme.textTertiary }, skyInk(theme)]} numberOfLines={1}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 12,
    fontFamily: F.bold,
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    marginBottom: 10,
    marginHorizontal: 4,
    flexShrink: 1,
  },
});
