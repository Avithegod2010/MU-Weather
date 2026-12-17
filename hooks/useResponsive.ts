/**
 * Window-size classes for tablets, foldables and landscape phones.
 *
 * The classification math is exported as a pure function so it can be tested
 * without a renderer; the hook only adapts react-native's useWindowDimensions.
 * No navigation library and no native module beyond RN's own dimensions hook.
 */

import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';

export type WindowSizeClass = 'compact' | 'medium' | 'expanded';

/** M3-style width breakpoints in logical pixels. */
export const WINDOW_CLASS_BREAKPOINTS = { medium: 600, expanded: 840 } as const;

/** Content caps per class; already clamped to the viewport by classifyWindow. */
const CONTENT_MAX: Record<WindowSizeClass, number> = { compact: 600, medium: 840, expanded: 1200 };
/** Detail-card grid columns (2 / 3 / 4) and home columns (1 / 2 / 3). */
const GRID_COLUMNS: Record<WindowSizeClass, number> = { compact: 2, medium: 3, expanded: 4 };
const HOME_COLUMNS: Record<WindowSizeClass, number> = { compact: 1, medium: 2, expanded: 3 };
/** Overlays keep MU's existing 72% portrait cap and may use more in landscape. */
const OVERLAY_FRACTION = { portrait: 0.72, landscape: 0.88 } as const;

export interface ResponsiveLayout {
  widthClass: WindowSizeClass;
  isTablet: boolean;
  isLandscape: boolean;
  /** Max width for a centred content column, never wider than the viewport. */
  contentMaxWidth: number;
  /** Detail-card grid columns: 2 compact / 3 medium / 4 expanded. */
  gridColumns: number;
  /** Home feed columns: 1 compact / 2 medium / 3 expanded. */
  homeColumns: number;
  /** Max overlay (sheet/dialog) height in logical pixels. */
  safeMaxHeight: number;
}

/** Width-only size class. Non-finite widths are treated as compact. */
export function windowSizeClass(width: number): WindowSizeClass {
  if (!Number.isFinite(width) || width < WINDOW_CLASS_BREAKPOINTS.medium) return 'compact';
  if (width < WINDOW_CLASS_BREAKPOINTS.expanded) return 'medium';
  return 'expanded';
}

/** Full responsive snapshot from a viewport size. Invalid dimensions degrade to compact. */
export function classifyWindow(width: number, height: number): ResponsiveLayout {
  const w = Number.isFinite(width) && width > 0 ? width : 0;
  const h = Number.isFinite(height) && height > 0 ? height : 0;
  const widthClass = windowSizeClass(w);
  const isLandscape = w > h;
  return {
    widthClass,
    isTablet: widthClass !== 'compact',
    isLandscape,
    contentMaxWidth: Math.min(w, CONTENT_MAX[widthClass]),
    gridColumns: GRID_COLUMNS[widthClass],
    homeColumns: HOME_COLUMNS[widthClass],
    safeMaxHeight: Math.round(h * (isLandscape ? OVERLAY_FRACTION.landscape : OVERLAY_FRACTION.portrait)),
  };
}

/** Reactive wrapper around classifyWindow. Safe during SSR/tests (no native modules). */
export function useResponsive(): ResponsiveLayout {
  const { width, height } = useWindowDimensions();
  return useMemo(() => classifyWindow(width, height), [width, height]);
}
