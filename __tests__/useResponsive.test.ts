/// <reference types="jest" />
import { WINDOW_CLASS_BREAKPOINTS, classifyWindow, windowSizeClass } from '../hooks/useResponsive';

describe('windowSizeClass boundaries', () => {
  it('splits at 600 and 840 exactly', () => {
    expect(WINDOW_CLASS_BREAKPOINTS).toEqual({ medium: 600, expanded: 840 });
    expect(windowSizeClass(0)).toBe('compact');
    expect(windowSizeClass(599)).toBe('compact');
    expect(windowSizeClass(600)).toBe('medium');
    expect(windowSizeClass(839)).toBe('medium');
    expect(windowSizeClass(840)).toBe('expanded');
    expect(windowSizeClass(1440)).toBe('expanded');
  });

  it('treats NaN/Infinity/negative widths as compact', () => {
    expect(windowSizeClass(NaN)).toBe('compact');
    expect(windowSizeClass(Infinity)).toBe('compact');
    expect(windowSizeClass(-1)).toBe('compact');
  });
});

describe('classifyWindow', () => {
  it('classifies a compact phone portrait', () => {
    expect(classifyWindow(390, 844)).toEqual({
      widthClass: 'compact',
      isTablet: false,
      isLandscape: false,
      contentMaxWidth: 390,
      gridColumns: 2,
      homeColumns: 1,
      safeMaxHeight: 608,
    });
  });

  it('uses medium at 600 and keeps it through 839', () => {
    for (const width of [600, 768, 839]) {
      const layout = classifyWindow(width, 1024);
      expect(layout.widthClass).toBe('medium');
      expect(layout.isTablet).toBe(true);
      expect(layout.gridColumns).toBe(3);
      expect(layout.homeColumns).toBe(2);
      expect(layout.contentMaxWidth).toBe(width);
    }
  });

  it('uses expanded at 840 with four detail columns and a capped content width', () => {
    const layout = classifyWindow(840, 1024);
    expect(layout.widthClass).toBe('expanded');
    expect(layout.gridColumns).toBe(4);
    expect(layout.homeColumns).toBe(3);
    expect(layout.contentMaxWidth).toBe(840);
    expect(classifyWindow(1600, 900).contentMaxWidth).toBe(1200);
  });

  it('detects landscape and gives overlays a taller, still-clamped max height', () => {
    const portrait = classifyWindow(768, 1024);
    const landscape = classifyWindow(1024, 768);
    expect(portrait.isLandscape).toBe(false);
    expect(landscape.isLandscape).toBe(true);
    expect(portrait.safeMaxHeight).toBe(737); // round(1024 * 0.72)
    expect(landscape.safeMaxHeight).toBe(676); // round(768 * 0.88)
    expect(landscape.safeMaxHeight).toBeLessThanOrEqual(768);
  });

  it('degrades gracefully on missing or invalid dimensions', () => {
    const layout = classifyWindow(NaN, NaN);
    expect(layout).toEqual({
      widthClass: 'compact',
      isTablet: false,
      isLandscape: false,
      contentMaxWidth: 0,
      gridColumns: 2,
      homeColumns: 1,
      safeMaxHeight: 0,
    });
    expect(classifyWindow(-10, -10).safeMaxHeight).toBe(0);
  });
});
