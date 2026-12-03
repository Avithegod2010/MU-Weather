import {
  ALWAYS_VISIBLE_SECTIONS,
  DASHBOARD_INTERESTS,
  DASHBOARD_PRESETS,
  DEFAULT_DETAIL_ORDER,
  DEFAULT_SECTION_ORDER,
  DETAIL_CARD_DEFS,
  DETAIL_CARD_IDS,
  HOME_SECTION_DEFS,
  HOME_SECTION_IDS,
  applyDashboardPreset,
  composeDashboard,
  isAlwaysVisible,
  matchDashboardPreset,
  moveInOrder,
  normalizeDetailOrder,
  normalizeHidden,
  normalizeSectionOrder,
} from '../config/dashboard';

describe('dashboard registry', () => {
  it('describes every section and detail card exactly once', () => {
    expect(HOME_SECTION_DEFS.map((def) => def.id).sort()).toEqual([...HOME_SECTION_IDS].sort());
    expect(DETAIL_CARD_DEFS.map((def) => def.id).sort()).toEqual([...DETAIL_CARD_IDS].sort());
    expect(new Set(HOME_SECTION_DEFS.map((def) => def.id)).size).toBe(HOME_SECTION_DEFS.length);
  });

  it('keeps the shipped order as the default order', () => {
    expect(DEFAULT_SECTION_ORDER).toEqual(HOME_SECTION_IDS);
    expect(DEFAULT_DETAIL_ORDER).toEqual(DETAIL_CARD_IDS);
    // The pre-1.6.0 home screen started with the highlights card.
    expect(DEFAULT_SECTION_ORDER[0]).toBe('highlights');
  });
});

describe('normalizeSectionOrder', () => {
  it('falls back to the default order when nothing is stored', () => {
    expect(normalizeSectionOrder(undefined)).toEqual([...HOME_SECTION_IDS]);
    expect(normalizeSectionOrder(null)).toEqual([...HOME_SECTION_IDS]);
    expect(normalizeSectionOrder('nonsense')).toEqual([...HOME_SECTION_IDS]);
  });

  it('keeps a saved order, drops junk, and appends what is missing', () => {
    const saved = ['daily', 'highlights', 'not-a-card', 'daily', 42, null];
    const result = normalizeSectionOrder(saved);
    // Saved ids keep their relative order, the duplicate and junk are dropped.
    expect(result.slice(0, 2)).toEqual(['daily', 'highlights']);
    // Everything else is appended exactly once, in default order.
    expect(result).toHaveLength(HOME_SECTION_IDS.length);
    expect(new Set(result).size).toBe(HOME_SECTION_IDS.length);
    expect(result.filter((id) => id === 'daily')).toHaveLength(1);
    for (const id of HOME_SECTION_IDS) expect(result).toContain(id);
  });

  it('appends a card added by a later release instead of splicing it in', () => {
    // A layout saved before 'aurora' existed: it lands at the end, not mid-list.
    const saved = HOME_SECTION_IDS.filter((id) => id !== 'aurora');
    const result = normalizeSectionOrder(saved);
    expect(result[result.length - 1]).toBe('aurora');
    expect(result.slice(0, -1)).toEqual(saved);
  });
});

describe('normalizeDetailOrder', () => {
  it('normalizes to the full detail set', () => {
    const result = normalizeDetailOrder(['moon', 'wind', 'moon']);
    expect(result.slice(0, 2)).toEqual(['moon', 'wind']);
    expect(result).toHaveLength(DETAIL_CARD_IDS.length);
    expect(new Set(result).size).toBe(DETAIL_CARD_IDS.length);
  });
});

describe('normalizeHidden', () => {
  it('never lets a severe-weather warning be hidden', () => {
    const result = normalizeHidden(['warnings', 'daily', 'not-a-card', 7]);
    expect(result).toEqual(['daily']);
    for (const id of ALWAYS_VISIBLE_SECTIONS) expect(isAlwaysVisible(id)).toBe(true);
  });

  it('tolerates junk without throwing', () => {
    expect(normalizeHidden(undefined)).toEqual([]);
    expect(normalizeHidden({})).toEqual([]);
    expect(normalizeHidden([null, undefined, 1])).toEqual([]);
  });
});

describe('moveInOrder', () => {
  const base = ['a', 'b', 'c', 'd'];

  it('moves an item down and up', () => {
    expect(moveInOrder(base, 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveInOrder(base, 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });

  it('clamps out-of-range targets instead of throwing', () => {
    expect(moveInOrder(base, 0, 99)).toEqual(['b', 'c', 'd', 'a']);
    expect(moveInOrder(base, 3, -5)).toEqual(['d', 'a', 'b', 'c']);
  });

  it('is a no-op for the same index or a bad source', () => {
    expect(moveInOrder(base, 2, 2)).toEqual(base);
    expect(moveInOrder(base, -1, 2)).toEqual(base);
    expect(moveInOrder(base, 9, 0)).toEqual(base);
    expect(moveInOrder([], 0, 1)).toEqual([]);
  });

  it('does not mutate the input', () => {
    const copy = [...base];
    moveInOrder(base, 0, 3);
    expect(base).toEqual(copy);
  });
});

describe('presets', () => {
  it('never hides an always-visible section', () => {
    for (const preset of DASHBOARD_PRESETS) {
      const visible = new Set(preset.visible);
      for (const id of ALWAYS_VISIBLE_SECTIONS) {
        expect(visible.has(id)).toBe(true);
      }
    }
  });

  it('only references real card ids', () => {
    const known = new Set<string>([...HOME_SECTION_IDS, ...DETAIL_CARD_IDS]);
    for (const preset of DASHBOARD_PRESETS) {
      for (const id of preset.visible) expect(known.has(id)).toBe(true);
      for (const id of preset.order ?? []) expect(known.has(id)).toBe(true);
    }
  });

  it('expands "everything" into a layout with nothing hidden', () => {
    const state = applyDashboardPreset('advanced');
    expect(state.hidden).toEqual([]);
    expect(state.preset).toBe('advanced');
    expect(state.sectionOrder).toEqual([...HOME_SECTION_IDS]);
  });

  it('expands "minimal" into a small dashboard that keeps today and warnings', () => {
    const state = applyDashboardPreset('minimal');
    expect(state.hidden).toContain('aurora');
    expect(state.hidden).toContain('marine');
    expect(state.hidden).not.toContain('daily');
    expect(state.hidden).not.toContain('warnings');
    // 'order' puts the essentials first.
    expect(state.sectionOrder.slice(0, 4)).toEqual(['highlights', 'nowcast', 'warnings', 'daily']);
  });

  it('round-trips through matchDashboardPreset', () => {
    for (const preset of DASHBOARD_PRESETS) {
      const state = applyDashboardPreset(preset.id);
      expect(
        matchDashboardPreset({
          sectionOrder: state.sectionOrder,
          detailOrder: state.detailOrder,
          hidden: state.hidden,
        }),
      ).toBe(preset.id);
    }
  });

  it('reports a hand-edited dashboard as custom', () => {
    const state = applyDashboardPreset('advanced');
    expect(
      matchDashboardPreset({
        sectionOrder: state.sectionOrder,
        detailOrder: state.detailOrder,
        hidden: [...state.hidden, 'daily'],
      }),
    ).toBe('custom');
  });

  it('treats an unknown preset id as custom without throwing', () => {
    // @ts-expect-error deliberately invalid id from stored data
    const state = applyDashboardPreset('nope');
    expect(state.preset).toBe('custom');
  });

  it('produces orders that are NOT chapter-contiguous, so the editor must not regroup rows', () => {
    // Regression guard: the editor used to group rows by chapter while moving
    // them by flat index, so the arrows acted on a different card than the one
    // on screen. A non-contiguous order is exactly what exposes that.
    const state = applyDashboardPreset('balanced');
    const chapters = state.sectionOrder.map(
      (id) => HOME_SECTION_DEFS.find((def) => def.id === id)?.chapter,
    );
    const runs: string[] = [];
    for (const chapter of chapters) {
      if (!chapter) continue;
      if (runs[runs.length - 1] !== chapter) runs.push(chapter);
    }
    const distinct = new Set(runs);
    expect(runs.length).toBeGreaterThan(distinct.size);
  });
});

describe('composeDashboard (setup flow)', () => {
  it('keeps every card when every interest is selected', () => {
    const all = DASHBOARD_INTERESTS.map((interest) => interest.key);
    const state = composeDashboard('advanced', all);
    expect(state.hidden).toEqual([]);
  });

  it('hides the cards of interests that were switched off', () => {
    const state = composeDashboard('advanced', ['alerts']);
    expect(state.hidden).toContain('aqi');
    expect(state.hidden).toContain('moon');
    expect(state.hidden).toContain('marine');
    expect(state.hidden).toContain('records');
    // Warnings stay on no matter what.
    expect(state.hidden).not.toContain('warnings');
  });

  it('never lets an interest re-enable a card the preset hid outside its groups', () => {
    const all = DASHBOARD_INTERESTS.map((interest) => interest.key);
    const state = composeDashboard('minimal', all);
    // 'minimal' does not include these and no interest owns them.
    expect(state.hidden).toContain('journal');
    expect(state.hidden).toContain('models');
  });

  it('starts from the preset baseline', () => {
    const state = composeDashboard('minimal', DASHBOARD_INTERESTS.map((i) => i.key));
    expect(state.preset).toBe('minimal');
    expect(state.sectionOrder.slice(0, 4)).toEqual(['highlights', 'nowcast', 'warnings', 'daily']);
  });
});

describe('settings migration from a pre-1.6.0 install', () => {
  it('renders exactly like the old build when no dashboard fields exist', () => {
    // What an upgraded install has in storage: no sectionOrder, no detailOrder,
    // and a hiddenTiles list the old "Adjust tiles" screen wrote.
    const stored = { hiddenTiles: ['uv', 'marine', 'not-a-card'] };

    const sectionOrder = normalizeSectionOrder(
      (stored as { sectionOrder?: unknown }).sectionOrder,
    );
    const detailOrder = normalizeDetailOrder((stored as { detailOrder?: unknown }).detailOrder);
    const hidden = normalizeHidden(stored.hiddenTiles);

    expect(sectionOrder).toEqual([...HOME_SECTION_IDS]);
    expect(detailOrder).toEqual([...DETAIL_CARD_IDS]);
    // The old hide choices survive; junk does not.
    expect(hidden).toEqual(['uv', 'marine']);
  });
});
