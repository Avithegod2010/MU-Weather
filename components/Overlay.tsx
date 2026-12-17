import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AppTheme } from '../theme/palettes';
import { t } from '../utils/i18n';
import { parseColor } from '../utils/color';
import {
  INK_LIGHT,
  MIN_TEXT_CONTRAST,
  composite,
  contrastRatio,
  pickInk,
  toRgb,
  type Rgb,
} from '../utils/contrast';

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

/**
 * Body ink for the sheet. `isLight` describes the weather sky, not this panel:
 * a bright "dark-mode" palette ships a dark ink, and a `isLight ? dark : white`
 * guess paints white titles on the light panel. Picking the ink from the actual
 * panel/card surfaces is always readable.
 */
export function panelTextInk(theme: AppTheme): string {
  try {
    return pickInk(overlayTextSurfaces(theme));
  } catch {
    return theme.textPrimary;
  }
}

/**
 * The surfaces sheet text actually sits on, measured rather than assumed: the
 * opaque panel itself (section headers), a card over that panel (row subtitles)
 * and a chip over that card.
 */
export function overlayTextSurfaces(theme: AppTheme): Rgb[] {
  try {
    const panel = toRgb(overlayPanelColor(theme));
    const cardInk = parseColor(theme.cardBg);
    const card = cardInk ? composite(cardInk, panel) : panel;
    const chipInk = parseColor(theme.chipBg);
    const chip = chipInk ? composite(chipInk, card) : card;
    return [panel, card, chip];
  } catch {
    return [toRgb(PANEL_LIGHT)];
  }
}

/**
 * Muted body ink for the sheet: the darkest (or lightest) legal ink raised from a
 * 0.62 design alpha until it clears 4.5:1 against every sheet surface.
 *
 * The theme's own `textTertiary` is fitted against cards over the *weather
 * gradient*, not over the sheet's fixed panel, so it can land under the minimum
 * here. Deriving the value from the real panel colour keeps section headers and
 * row subtitles readable without inventing a new brand hex.
 */
export function mutedTextInk(theme: AppTheme): string {
  try {
    const surfaces = overlayTextSurfaces(theme);
    const ink = pickInk(surfaces);
    const parsed = parseColor(ink);
    if (!parsed) return ink;
    const design = 0.62;
    const meets = (alpha: number) =>
      surfaces.every(
        (surface) => contrastRatio(composite({ ...parsed, a: alpha }, surface), surface) >= MIN_TEXT_CONTRAST,
      );
    if (meets(design)) {
      return `rgba(${parsed.r},${parsed.g},${parsed.b},${design})`;
    }
    let lo = design;
    let hi = 1;
    if (!meets(hi)) return ink;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (meets(mid)) hi = mid;
      else lo = mid;
    }
    const alpha = Math.ceil(hi * 100) / 100;
    return alpha >= 1 ? ink : `rgba(${parsed.r},${parsed.g},${parsed.b},${alpha})`;
  } catch {
    return theme.textSecondary;
  }
}

/**
 * The card surface on a full-screen view: the theme's card fill composited over
 * the middle stop of the sky gradient, which is what a table cell actually
 * paints on. Used to fit semantic accents that are drawn as text.
 */
export function screenCardSurface(theme: AppTheme): Rgb {
  try {
    const sky = toRgb(theme.gradient[1]);
    const cardInk = parseColor(theme.cardBg);
    return cardInk ? composite(cardInk, sky) : sky;
  } catch {
    return toRgb(PANEL_LIGHT);
  }
}

function toHex(rgb: Rgb): string {
  const channel = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
  return `#${channel(rgb[0])}${channel(rgb[1])}${channel(rgb[2])}`;
}

/**
 * A semantic accent (fresh green, warning amber, error red) moved away from the
 * surface just far enough to read as text.
 *
 * These accents are tuned for dots and fills, where 3:1 is the bar; as text they
 * measure under 2:1 on a light sheet. Colours that already pass are returned
 * untouched, so dark mode keeps its vivid greens while light mode gets a
 * same-hue, darker ink; mixing toward black/white keeps the hue and drops the
 * lightness, which is what a tint ramp does.
 */
export function readableTone(
  tone: string,
  surfaces: readonly Rgb[],
  minimum = MIN_TEXT_CONTRAST,
): string {
  const parsed = parseColor(tone);
  if (!parsed) return tone;
  const start: Rgb = [parsed.r, parsed.g, parsed.b];
  const worst = (candidate: Rgb) =>
    Math.min(...surfaces.map((surface) => contrastRatio(candidate, surface)));
  if (worst(start) >= minimum) return tone;
  const ink = pickInk(surfaces);
  const towardLight = ink === INK_LIGHT;
  const target: Rgb = towardLight ? [255, 255, 255] : [0, 0, 0];
  for (let step = 0.05; step <= 1.0001; step += 0.05) {
    const mixed: Rgb = [
      start[0] + (target[0] - start[0]) * step,
      start[1] + (target[1] - start[1]) * step,
      start[2] + (target[2] - start[2]) * step,
    ];
    if (worst(mixed) >= minimum) return toHex(mixed);
  }
  return toHex(target);
}

interface OverlayProps {
  theme: AppTheme;
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  panelStyle?: 'top' | 'bottom';
  /**
   * Render as a full-height route instead of a sheet: no rounded corners, no
   * 72% cap. Used by Settings, which needs room for its groups and a real Back
   * control at the top.
   */
  fullScreen?: boolean;
}

export function Overlay({
  theme,
  visible,
  onClose,
  children,
  panelStyle = 'top',
  fullScreen = false,
}: OverlayProps) {
  const progress = useSharedValue(0);
  const insets = useSafeAreaInsets();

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
    <View style={[StyleSheet.absoluteFill, styles.root]} pointerEvents={visible ? 'auto' : 'none'}>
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
          fullScreen ? styles.panelFull : isTop ? styles.panelTop : styles.panelBottom,
          panelStyleAnim,
          {
            backgroundColor: overlayPanelColor(theme),
            // The panel reaches the screen edge; without the inset its last row
            // sits under the gesture/navigation bar and cannot be tapped.
            paddingBottom: insets.bottom,
          },
        ]}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // A deep-linked sheet is a sibling of the full-screen views; the z-index keeps
  // the sheet on top instead of painting under a screen opened later.
  root: {
    zIndex: 100,
    elevation: 100,
  },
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
  panelFull: {
    top: 0,
    bottom: 0,
    borderRadius: 0,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
});
