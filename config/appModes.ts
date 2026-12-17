/**
 * The two MU Weather experiences. Simple keeps only the essentials on the home
 * screen and trims Settings; Advanced exposes every card and tool. The mode is
 * a lens over the saved dashboard — it never edits hiddenTiles, order lists or
 * any other data, so switching back restores the person's layout untouched.
 */
import {
  DETAIL_CARD_IDS,
  HOME_SECTION_IDS,
  isAlwaysVisible,
  type DetailCardId,
  type HomeSectionId,
} from './dashboard';

export const APP_MODE_IDS = ['simple', 'advanced'] as const;
export type AppMode = (typeof APP_MODE_IDS)[number];

/** Home sections visible in Simple mode, in their Simple order. */
export const SIMPLE_HOME_SECTIONS: readonly HomeSectionId[] = [
  'warnings',
  'nowcast',
  'hourly',
  'daily',
];

/** Detail cards visible in Simple mode, in their Simple order. */
export const SIMPLE_DETAIL_CARDS: readonly DetailCardId[] = [
  'wind',
  'aqi',
  'uv',
  'humidity',
  'pressure',
];

const SIMPLE_SECTION_SET = new Set<string>(SIMPLE_HOME_SECTIONS);
const SIMPLE_DETAIL_SET = new Set<string>(SIMPLE_DETAIL_CARDS);

export function normalizeAppMode(value: unknown): AppMode {
  return value === 'simple' ? 'simple' : 'advanced';
}

export function isSimpleSection(id: string): boolean {
  return SIMPLE_SECTION_SET.has(id) || isAlwaysVisible(id as HomeSectionId);
}

export function isSimpleDetailCard(id: string): boolean {
  return SIMPLE_DETAIL_SET.has(id);
}

/**
 * Hidden keys for the active mode: the person's own hidden list plus, in Simple
 * mode, every section/card outside the essential set. Never persisted.
 */
export function effectiveHiddenTiles(
  mode: AppMode,
  hiddenTiles: readonly string[],
): string[] {
  if (mode !== 'simple') return [...hiddenTiles];
  const blocked: string[] = [];
  for (const id of HOME_SECTION_IDS) {
    if (!isSimpleSection(id)) blocked.push(id);
  }
  for (const id of DETAIL_CARD_IDS) {
    if (!isSimpleDetailCard(id)) blocked.push(id);
  }
  return [...new Set([...hiddenTiles, ...blocked])];
}

/** Section order used by the home renderer for the active mode. */
export function effectiveSectionOrder(
  mode: AppMode,
  savedOrder: readonly HomeSectionId[],
): HomeSectionId[] {
  return mode === 'simple' ? [...SIMPLE_HOME_SECTIONS] : [...savedOrder];
}

/** Detail-card order used by the home renderer for the active mode. */
export function effectiveDetailOrder(
  mode: AppMode,
  savedOrder: readonly DetailCardId[],
): DetailCardId[] {
  return mode === 'simple' ? [...SIMPLE_DETAIL_CARDS] : [...savedOrder];
}