import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { AppTheme } from '../theme/palettes';
import { t } from '../utils/i18n';
import { contrastRatio, toRgb } from '../utils/contrast';

/** The two opaque sheet surfaces, one per mode. */
const PANEL_LIGHT = '#F3F5F9';
const PANEL_DARK = '#141A26';

/**
 * Picks the sheet surface that actually contrasts with this theme's text.
 *
 * Trusting `isLight` alone is not enough: a fixed colour theme combined with
 * the opposite system mode can report one mode while shipping the other
 * palette's ink, which paints dark text on a dark sheet. Comparing the two
 * candidate surfaces against the text colour always lands on the readable one,
 * and for a well-formed theme it returns exactly what `isLight` said.
 */
export function overlayPanelColor(theme: AppTheme): string {
  try {
    const ink = toRgb(theme.textPrimary);
    const onLight = contrastRatio(ink, toRgb(PANEL_LIGHT));
    const onDark = contrastRatio(ink, toRgb(PANEL_DARK));
    return onDark >= onLight ? PANEL_DARK : PANEL_LIGHT;
  } catch {
    return theme.isLight ? PANEL_LIGHT : PANEL_DARK;
  }
}

interface OverlayProps {
  theme: AppTheme;
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  panelStyle?: 'top' | 'bottom';
}

export function Overlay({
  theme,
  visible,
  onClose,
  children,
  panelStyle = 'top',
}: OverlayProps) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(visible ? 1 : 0, {
      duration: 320,
      easing: Easing.out(Easing.cubic),
    });
  }, [visible, progress]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value * 0.55,
  }));

  const isTop = panelStyle === 'top';
  const panelStyleAnim = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: isTop ? (1 - progress.value) * -48 : (1 - progress.value) * 400,
      },
    ],
    opacity: progress.value,
  }));

  if (!visible && progress.value === 0) {
    return null;
  }

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={visible ? 'auto' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('a11y_close')}
        />
      </Animated.View>
      <Animated.View
        style={[
          styles.panel,
          isTop ? styles.panelTop : styles.panelBottom,
          panelStyleAnim,
          {
            backgroundColor: overlayPanelColor(theme),
          },
        ]}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: '#000000',
  },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    overflow: 'hidden',
  },
  panelTop: {
    top: 0,
    bottom: 0,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
  },
  panelBottom: {
    bottom: 0,
    maxHeight: '72%',
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
});
