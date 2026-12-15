import React from 'react';
import { StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Extrapolation, interpolate, useAnimatedStyle } from 'react-native-reanimated';
import { useScrollY } from './Reveal';

interface HeaderBackdropProps {
  /** Solid colour behind the pinned header, usually the top of the sky gradient. */
  color: string;
  /** Status-bar inset, so the bar reaches the top edge of the screen. */
  topInset?: number;
}

/** '#RRGGBB' to '#RRGGBB00'; anything else falls back to transparent. */
function clearColor(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? `${color}00` : 'transparent';
}

/**
 * Backdrop for a sticky header. It fades in as the content scrolls under the
 * header, so the controls stay readable without a hard edge at rest.
 *
 * It breaks out of the row's horizontal padding and reaches the top of the
 * screen: drawn inside the padded row it used to be a rectangle that stopped
 * short of both edges, which read as a visible box around the buttons. The last
 * stretch fades out, so there is no hard line under it either.
 */
export function HeaderBackdrop({ color, topInset = 0 }: HeaderBackdropProps) {
  const scrollY = useScrollY();
  const style = useAnimatedStyle(() => ({
    // Fade in quickly: cards sliding under the pinned controls must never show
    // through. 48dp of scroll reaches 0.97, which is opaque enough over any
    // palette while still keeping a soft transition at rest.
    // Nothing until the content has actually moved: a stray 1-2 px offset used
    // to leave a faint band across the top while the feed sat still.
    opacity: scrollY
      ? interpolate(scrollY.value, [12, 64], [0, 0.97], Extrapolation.CLAMP)
      : 0,
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.backdrop,
        // Full-bleed: undo the row's 16 dp padding and reach past the status bar.
        { left: -16, right: -16, top: -(topInset + 8), bottom: -12 },
        style,
      ]}
    >
      <LinearGradient
        colors={[color, color, clearColor(color)]}
        locations={[0, 0.68, 1]}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: { position: 'absolute' },
});
