import React, { useEffect } from 'react';
import { t } from '../utils/i18n';
import { F } from '../theme/typography';
import { StyleSheet, Text, View } from 'react-native';
import { Canvas } from '@shopify/react-native-skia';
import { SvgPath, SvgDot } from './SkiaShapes';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { compassLabel, convertWind, windUnitLabel } from '../utils/format';
import type { AppTheme } from '../theme/palettes';

interface WindCompassProps {
  theme: AppTheme;
  speed: number;
  gusts: number;
  direction: number;
}

const SIZE = 116;
const CENTER = SIZE / 2;
const RADIUS = 44;

export function WindCompass({ theme, speed, gusts, direction }: WindCompassProps) {
  const rotation = useSharedValue(direction + 180);

  useEffect(() => {
    rotation.value = withSpring(direction + 180, { damping: 15, stiffness: 90 });
  }, [direction, rotation]);

  const needleStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  return (
    <View style={styles.container}>
      <View
        style={styles.compassWrap}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Canvas style={{ width: SIZE, height: SIZE }}>
          <SvgDot cx={CENTER} cy={CENTER} r={RADIUS} stroke={theme.trackColor} strokeWidth={2} />
          <SvgDot cx={CENTER} cy={CENTER} r={3.5} fill={theme.textSecondary} />
        </Canvas>
        <Text style={[styles.cardinal, styles.north, { color: theme.textTertiary }]}>N</Text>
        <Text style={[styles.cardinal, styles.south, { color: theme.textTertiary }]}>S</Text>
        <Text style={[styles.cardinal, styles.east, { color: theme.textTertiary }]}>E</Text>
        <Text style={[styles.cardinal, styles.west, { color: theme.textTertiary }]}>W</Text>
        <Animated.View style={[styles.needleWrap, needleStyle]}>
          <Canvas style={{ width: SIZE, height: SIZE }}>
            <SvgPath d={`M ${CENTER} ${CENTER - RADIUS + 8} L ${CENTER + 9} ${CENTER + 12} L ${CENTER} ${CENTER + 5} L ${CENTER - 9} ${CENTER + 12} Z`} color={theme.textPrimary} filled />
          </Canvas>
        </Animated.View>
      </View>
      <Text style={[styles.speed, { color: theme.textPrimary }]}>{Math.round(convertWind(speed))}</Text>
      <Text style={[styles.unit, { color: theme.textSecondary }]}>
        {windUnitLabel()} · {compassLabel(direction)}
      </Text>
      <Text style={[styles.gusts, { color: theme.textTertiary }]}>
        {t('wind_gusts_up_to').replace('{v}', String(Math.round(convertWind(gusts))))} {windUnitLabel()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: 2,
  },
  compassWrap: {
    width: SIZE,
    height: SIZE,
    marginBottom: 10,
  },
  cardinal: {
    position: 'absolute',
    fontSize: 11,
    fontFamily: F.bold,
  },
  north: { top: -2, left: 0, right: 0, textAlign: 'center' },
  south: { bottom: -2, left: 0, right: 0, textAlign: 'center' },
  east: { right: -4, top: 0, bottom: 0, textAlignVertical: 'center' },
  west: { left: -6, top: 0, bottom: 0, textAlignVertical: 'center' },
  needleWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: SIZE,
    height: SIZE,
  },
  speed: {
    fontSize: 34,
    fontFamily: F.semibold,
    includeFontPadding: false,
  },
  unit: {
    fontSize: 13.5,
    fontFamily: F.medium,
  },
  gusts: {
    fontSize: 12,
    marginTop: 4,
  },
});
