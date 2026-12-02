/**
 * The dashboard card registry — one list of every card the home screen can
 * show, with a stable id, the chapter it belongs to, and the catalog key for
 * its label.
 *
 * Why a registry: the home screen used to hardcode its card order in JSX, so
 * "rearrange my cards" was impossible and the label/icon tables lived inside
 * the 80 KB settings sheet. Everything now derives from here:
 *
 *   - HomeScreen renders the sections in the saved order.
 *   - The dashboard editor lists, toggles and reorders these ids.
 *   - The dashboard presets are just (order, hidden) pairs.
 *
 * Card ids are PERSISTED in user storage, so they must never change. Adding a
 * card is safe (it is appended to the saved order); renaming one is not.
 */
import { FEATURES } from './features';
import type { FeatureKey } from './features';
import type { StringKey } from '../utils/i18n';

/** Chapters are visual dividers; a section belongs to exactly one. */
export const CHAPTER_IDS = ['now', 'today', 'week', 'plan', 'insights'] as const;
export type ChapterId = (typeof CHAPTER_IDS)[number];

export const CHAPTER_TITLE_KEYS: Record<ChapterId, StringKey> = {
  now: 'chapter_now',
  today: 'chapter_today',
  week: 'chapter_week',
  plan: 'chapter_plan',
  insights: 'chapter_insights',
};

/**
 * Main sections, in the default render order. This is the order the home
 * screen shipped with before v1.6.0, so an upgrade with no saved order looks
 * exactly like the old build.
 */
export const HOME_SECTION_IDS = [
  'highlights',
  'journal',
  'nowcast',
  'warnings',
  'rainChart',
  'hourly',
  'trend',
  'daily',
  'pastWeek',
  'climate',
  'bestWindow',
  'activity',
  'tripPlanner',
  'marine',
  'calendar',
  'yearReview',
  'records',
  'onThisDay',
  'aurora',
  'models',
] as const;

export type HomeSectionId = (typeof HOME_SECTION_IDS)[number];

/** The half-width grid under "Details", in its default order. */
export const DETAIL_CARD_IDS = [
  'wind',
  'aqi',
  'uv',
  'humidity',
  'visibility',
  'pressure',
  'precipitation',
  'rainToday',
  'moon',
  'health',
  'sun',
  'yearAgo',
  'pollen',
  'snow',
  'graphs',
  'sunTwilight',
] as const;

export type DetailCardId = (typeof DETAIL_CARD_IDS)[number];

export interface HomeSectionDef {
  id: HomeSectionId;
  /** Catalog key for the toggle + move-button label. */
  labelKey: StringKey;
  chapter: ChapterId;
  /** Section renders only while this flag is on (FEATURES). */
  feature?: FeatureKey;
  /**
   * Section also hides itself when its data is missing (no warnings, no snow,
   * no marine data...). The editor says so, so an "on" toggle that shows
   * nothing does not look broken.
   */
  conditional?: boolean;
  /** Catalog key for an extra one-line explanation. */
  noteKey?: StringKey;
}

export const HOME_SECTION_DEFS: readonly HomeSectionDef[] = [
  { id: 'highlights', labelKey: 'tile_highlights', chapter: 'now' },
  { id: 'journal', labelKey: 'tile_journal', chapter: 'now', conditional: true },
  { id: 'nowcast', labelKey: 'tile_nowcast', chapter: 'now', conditional: true },
  {
    id: 'warnings',
    labelKey: 'tile_warnings',
    chapter: 'now',
    conditional: true,
    noteKey: 'dash_note_warnings',
  },
  { id: 'rainChart', labelKey: 'tile_rainchart', chapter: 'today' },
  { id: 'hourly', labelKey: 'tile_hourly', chapter: 'today' },
  {
    id: 'trend',
    labelKey: 'tile_trend',
    chapter: 'today',
    feature: 'trendChart',
    conditional: true,
  },
  { id: 'daily', labelKey: 'tile_daily', chapter: 'week' },
  { id: 'pastWeek', labelKey: 'tile_pastweek', chapter: 'week', conditional: true },
  {
    id: 'climate',
    labelKey: 'tile_climate',
    chapter: 'week',
    feature: 'climate',
    conditional: true,
  },
  {
    id: 'bestWindow',
    labelKey: 'tile_best_window',
    chapter: 'plan',
    feature: 'bestWindow',
    conditional: true,
  },
  {
    id: 'activity',
    labelKey: 'tile_activity',
    chapter: 'plan',
    feature: 'activityPlanner',
  },
  { id: 'tripPlanner', labelKey: 'tile_trip', chapter: 'plan', conditional: true },
  {
    id: 'marine',
    labelKey: 'tile_marine',
    chapter: 'plan',
    feature: 'marineForecast',
    conditional: true,
    noteKey: 'dash_note_marine',
  },
  {
    id: 'calendar',
    labelKey: 'tile_calendar',
    chapter: 'plan',
    feature: 'calendarWeather',
    conditional: true,
  },
  { id: 'yearReview', labelKey: 'tile_yearreview', chapter: 'insights', conditional: true },
  { id: 'records', labelKey: 'tile_records', chapter: 'insights', conditional: true },
  {
    id: 'onThisDay',
    labelKey: 'tile_onthisday',
    chapter: 'insights',
    feature: 'onThisDay',
    conditional: true,
  },
  {
    id: 'aurora',
    labelKey: 'tile_aurora',
    chapter: 'insights',
    feature: 'aurora',
    conditional: true,
    noteKey: 'dash_note_aurora',
  },
  {
    id: 'models',
    labelKey: 'tile_models',
    chapter: 'insights',
    feature: 'modelComparison',
  },
];

export const DETAIL_CARD_DEFS: readonly {
  id: DetailCardId;
  labelKey: StringKey;
  conditional?: boolean;
  noteKey?: StringKey;
}[] = [
  { id: 'wind', labelKey: 'tile_wind' },
  { id: 'aqi', labelKey: 'tile_aqi', conditional: true, noteKey: 'dash_note_aqi' },
  { id: 'uv', labelKey: 'tile_uv' },
  { id: 'humidity', labelKey: 'tile_humidity' },
  { id: 'visibility', labelKey: 'tile_visibility' },
  { id: 'pressure', labelKey: 'tile_pressure' },
  { id: 'precipitation', labelKey: 'tile_precipitation' },
  { id: 'rainToday', labelKey: 'tile_raintoday' },
  { id: 'moon', labelKey: 'tile_moon' },
  { id: 'health', labelKey: 'tile_health' },
  { id: 'sun', labelKey: 'card_sun' },
  { id: 'yearAgo', labelKey: 'card_yearago', conditional: true },
  { id: 'pollen', labelKey: 'tile_pollen', conditional: true, noteKey: 'dash_note_pollen' },
  { id: 'snow', labelKey: 'tile_snow', conditional: true, noteKey: 'dash_note_snow' },
  { id: 'graphs', labelKey: 'tile_graphs' },
  { id: 'sunTwilight', labelKey: 'tile_sun_twilight' },
];

/**
 * Severe-weather warnings must never be hideable: a person who turned cards
 * off to get a quieter dashboard still needs to see a red wind warning. The
 * editor pins these to the top and offers no toggle.
 */
export const ALWAYS_VISIBLE_SECTIONS: readonly HomeSectionId[] = ['warnings'];

const HOME_SECTION_SET = new Set<string>(HOME_SECTION_IDS);
const DETAIL_CARD_SET = new Set<string>(DETAIL_CARD_IDS);
const ALWAYS_VISIBLE_SET = new Set<string>(ALWAYS_VISIBLE_SECTIONS);

export function isHomeSectionId(value: unknown): value is HomeSectionId {
  return typeof value === 'string' && HOME_SECTION_SET.has(value);
}

export function isDetailCardId(value: unknown): value is DetailCardId {
  return typeof value === 'string' && DETAIL_CARD_SET.has(value);
}

export function isAlwaysVisible(id: string): boolean {
  return ALWAYS_VISIBLE_SET.has(id);
}

/** Catalog key for any dashboard card id (sections and detail cards). */
export const DASHBOARD_LABEL_KEYS: Record<string, StringKey> = Object.fromEntries(
  [...HOME_SECTION_DEFS, ...DETAIL_CARD_DEFS].map((def) => [def.id, def.labelKey]),
);

/**
 * Sections the build can actually render. A section behind a feature flag the
 * build disabled is skipped by the home screen, so it can never appear there.
 *
 * The editor still lists it: rows are rendered in saved-order order, so dropping
 * a row here would desynchronise every arrow and drag below it from the index it
 * acts on. Keeping the row visible is the lesser evil, and no shipped build has
 * a flag off.
 */
export function isSectionAvailable(def: HomeSectionDef): boolean {
  return def.feature === undefined || FEATURES[def.feature];
}

export const DEFAULT_SECTION_ORDER: readonly HomeSectionId[] = HOME_SECTION_IDS;
export const DEFAULT_DETAIL_ORDER: readonly DetailCardId[] = DETAIL_CARD_IDS;

/**
 * Rebuilds a saved order into something the home screen can trust: unknown or
 * duplicated ids are dropped, anything missing is appended in default order.
 *
 * Appending (rather than splicing into the default position) is deliberate: a
 * card added in a future release shows up at the end of the user's own order
 * instead of teleporting into the middle of a layout they arranged.
 */
export function normalizeSectionOrder(input: unknown): HomeSectionId[] {
  const seen = new Set<HomeSectionId>();
  const order: HomeSectionId[] = [];
  if (Array.isArray(input)) {
    for (const raw of input) {
      if (!isHomeSectionId(raw) || seen.has(raw)) continue;
      seen.add(raw);
      order.push(raw);
    }
  }
  for (const id of HOME_SECTION_IDS) {
    if (!seen.has(id)) order.push(id);
  }
  return order;
}

export function normalizeDetailOrder(input: unknown): DetailCardId[] {
  const seen = new Set<DetailCardId>();
  const order: DetailCardId[] = [];
  if (Array.isArray(input)) {
    for (const raw of input) {
      if (!isDetailCardId(raw) || seen.has(raw)) continue;
      seen.add(raw);
      order.push(raw);
    }
  }
  for (const id of DETAIL_CARD_IDS) {
    if (!seen.has(id)) order.push(id);
  }
  return order;
}

/**
 * The hide list is shared by both lists (it predates the split and is what the
 * v1 backup format stores), so it is filtered rather than trusted: unknown ids
 * and the always-visible sections are dropped.
 */
export function normalizeHidden(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const hidden = new Set<string>();
  for (const raw of input) {
    if (typeof raw !== 'string') continue;
    if (!HOME_SECTION_SET.has(raw) && !DETAIL_CARD_SET.has(raw)) continue;
    if (ALWAYS_VISIBLE_SET.has(raw)) continue;
    hidden.add(raw);
  }
  return [...hidden];
}

export function isCardVisible(hidden: readonly string[], id: string): boolean {
  return isAlwaysVisible(id) || !hidden.includes(id);
}

/** Moves one id inside a list. Out-of-range indices are clamped, not thrown. */
export function moveInOrder<T>(order: readonly T[], from: number, to: number): T[] {
  const next = [...order];
  if (next.length === 0) return next;
  const target = Math.max(0, Math.min(next.length - 1, to));
  if (from < 0 || from >= next.length || from === target) return next;
  const [item] = next.splice(from, 1);
  next.splice(target, 0, item);
  return next;
}

// ── presets ────────────────────────────────────────────────────────────────

export const DASHBOARD_PRESET_IDS = ['minimal', 'balanced', 'advanced'] as const;
export type DashboardPresetId = (typeof DASHBOARD_PRESET_IDS)[number];
/** A dashboard the user edited by hand stops matching any preset. */
export type DashboardPresetSetting = DashboardPresetId | 'custom';

export interface DashboardPreset {
  id: DashboardPresetId;
  labelKey: StringKey;
  descriptionKey: StringKey;
  /** Cards that stay on; every other card is hidden. Always-visible ones are kept. */
  visible: readonly string[];
  /** Order applied on top of the default order — only ids listed here move. */
  order?: readonly HomeSectionId[];
}

/**
 * Three starting points, not three products: each is a different amount of
 * information on the first screen, and everything stays editable afterwards.
 */
export const DASHBOARD_PRESETS: readonly DashboardPreset[] = [
  {
    id: 'minimal',
    labelKey: 'dash_preset_minimal',
    descriptionKey: 'dash_preset_minimal_desc',
    order: ['highlights', 'nowcast', 'warnings', 'daily'],
    visible: [
      'highlights',
      'nowcast',
      'warnings',
      'daily',
      'wind',
      'aqi',
      'uv',
      'humidity',
      'precipitation',
    ],
  },
  {
    id: 'balanced',
    labelKey: 'dash_preset_balanced',
    descriptionKey: 'dash_preset_balanced_desc',
    order: [
      'highlights',
      'nowcast',
      'warnings',
      'rainChart',
      'hourly',
      'trend',
      'daily',
      'pastWeek',
      'activity',
      'bestWindow',
      'marine',
      'calendar',
    ],
    visible: [
      'highlights',
      'nowcast',
      'warnings',
      'rainChart',
      'hourly',
      'trend',
      'daily',
      'pastWeek',
      'activity',
      'bestWindow',
      'marine',
      'calendar',
      'wind',
      'aqi',
      'uv',
      'humidity',
      'visibility',
      'pressure',
      'precipitation',
      'rainToday',
      'moon',
      'sunTwilight',
    ],
  },
  {
    id: 'advanced',
    labelKey: 'dash_preset_advanced',
    descriptionKey: 'dash_preset_advanced_desc',
    visible: [...HOME_SECTION_IDS, ...DETAIL_CARD_IDS],
  },
];

const PRESET_BY_ID = new Map<DashboardPresetId, DashboardPreset>(
  DASHBOARD_PRESETS.map((preset) => [preset.id, preset]),
);

export function getDashboardPreset(id: string): DashboardPreset | null {
  return PRESET_BY_ID.get(id as DashboardPresetId) ?? null;
}

export interface DashboardState {
  sectionOrder: HomeSectionId[];
  detailOrder: DetailCardId[];
  hidden: string[];
  preset: DashboardPresetSetting;
}

/**
 * Expands a preset into the four persisted fields. Sections the preset lists
 * first keep that relative order; everything else follows in default order.
 */
export function applyDashboardPreset(
  id: DashboardPresetId,
  current?: { sectionOrder?: unknown; detailOrder?: unknown },
): DashboardState {
  const preset = getDashboardPreset(id);
  const normalized = normalizeSectionOrder(current?.sectionOrder);
  if (!preset) {
    return {
      sectionOrder: normalized,
      detailOrder: normalizeDetailOrder(current?.detailOrder),
      hidden: [],
      preset: 'custom',
    };
  }

  const sectionOrder = normalizeSectionOrder([...(preset.order ?? []), ...normalized]);
  const detailOrder = normalizeDetailOrder(current?.detailOrder);
  const visible = new Set(preset.visible);
  const hidden: string[] = [];
  for (const section of HOME_SECTION_IDS) {
    if (!visible.has(section) && !isAlwaysVisible(section)) hidden.push(section);
  }
  for (const card of DETAIL_CARD_IDS) {
    if (!visible.has(card)) hidden.push(card);
  }
  return { sectionOrder, detailOrder, hidden, preset: id };
}

/**
 * Which preset (if any) the current dashboard still matches. Used by the editor
 * so the preset chip reflects reality instead of a stale stored label.
 */
export function matchDashboardPreset(state: {
  sectionOrder: readonly string[];
  detailOrder: readonly string[];
  hidden: readonly string[];
}): DashboardPresetSetting {
  const hiddenSet = new Set(state.hidden);
  for (const preset of DASHBOARD_PRESETS) {
    const visible = new Set(preset.visible);
    const expected: string[] = [];
    for (const section of HOME_SECTION_IDS) {
      if (!visible.has(section) && !isAlwaysVisible(section)) expected.push(section);
    }
    for (const card of DETAIL_CARD_IDS) {
      if (!visible.has(card)) expected.push(card);
    }
    if (expected.length !== hiddenSet.size) continue;
    if (!expected.every((id) => hiddenSet.has(id))) continue;
    if (preset.order) {
      const expectedOrder = normalizeSectionOrder([...preset.order, ...state.sectionOrder]);
      if (expectedOrder.join('|') !== [...state.sectionOrder].join('|')) continue;
    }
    return preset.id;
  }
  return 'custom';
}

// ── setup-flow interests ───────────────────────────────────────────────────

/**
 * Topics the first-launch setup offers. Each one is a group of cards, so
 * "I care about air quality" turns on the AQI and pollen cards without asking
 * the person to find them in a list of thirty.
 */
export interface DashboardInterest {
  key: string;
  labelKey: StringKey;
  cards: readonly string[];
}

export const DASHBOARD_INTERESTS: readonly DashboardInterest[] = [
  { key: 'alerts', labelKey: 'ob2_pref_alerts', cards: ['warnings'] },
  { key: 'air', labelKey: 'ob2_pref_air', cards: ['aqi', 'pollen'] },
  {
    key: 'astro',
    labelKey: 'ob2_pref_astro',
    cards: ['sun', 'moon', 'sunTwilight', 'aurora'],
  },
  {
    key: 'plan',
    labelKey: 'ob2_pref_plan',
    cards: ['bestWindow', 'activity', 'tripPlanner', 'calendar'],
  },
  { key: 'sea', labelKey: 'ob2_pref_sea', cards: ['marine'] },
  {
    key: 'history',
    labelKey: 'ob2_pref_history',
    cards: ['pastWeek', 'climate', 'records', 'yearReview'],
  },
];

/** Every card id the interests can touch, for fast membership checks. */
const INTEREST_CARD_IDS = new Set<string>(
  DASHBOARD_INTERESTS.flatMap((interest) => [...interest.cards]),
);

/**
 * The dashboard the setup flow produced: the chosen preset as the baseline,
 * minus the cards belonging to interests that were switched off. Cards no
 * interest owns are left exactly as the preset decided, and the always-visible
 * warnings survive everything.
 */
export function composeDashboard(
  presetId: DashboardPresetId,
  selectedInterests: Iterable<string>,
  current?: { sectionOrder?: unknown; detailOrder?: unknown },
): DashboardState {
  const base = applyDashboardPreset(presetId, current);
  const selected = new Set(selectedInterests);
  const hidden = new Set(base.hidden);

  for (const interest of DASHBOARD_INTERESTS) {
    if (selected.has(interest.key)) {
      for (const id of interest.cards) {
        if (!isAlwaysVisible(id)) hidden.delete(id);
      }
      continue;
    }
    for (const id of interest.cards) {
      if (isAlwaysVisible(id)) continue;
      if (INTEREST_CARD_IDS.has(id)) hidden.add(id);
    }
  }

  return { ...base, hidden: [...hidden] };
}

/** Groups the saved section order by chapter, keeping each chapter's order. */export function groupSectionsByChapter(
  order: readonly HomeSectionId[],
): { chapter: ChapterId; sections: HomeSectionDef[] }[] {
  const defs = new Map(HOME_SECTION_DEFS.map((def) => [def.id, def]));
  return CHAPTER_IDS.map((chapter) => ({
    chapter,
    sections: order
      .map((id) => defs.get(id))
      .filter((def): def is HomeSectionDef => def !== undefined && def.chapter === chapter),
  })).filter((group) => group.sections.length > 0);
}
