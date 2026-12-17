/**
 * Dashboard editor - show/hide and reorder every home-screen card.
 *
 * Two lists, matching how the home screen is actually built:
 *   - Sections: the full-width blocks, freely reorderable across the whole
 *     screen. Chapter headers are derived from the order at render time.
 *   - Detail cards: the half-width tiles inside the Details grid, reorderable
 *     within that grid.
 *
 * Reordering works two ways on purpose. Every row has up/down buttons with
 * real accessibility labels, which is the reliable path for screen readers and
 * for anyone who cannot drag. Dragging the grip handle is the fast path. Both
 * write the same value, so there is no second source of truth.
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { PanResponder, PixelRatio, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  ALWAYS_VISIBLE_SECTIONS,
  CHAPTER_TITLE_KEYS,
  DASHBOARD_LABEL_KEYS,
  DASHBOARD_PRESETS,
  DETAIL_CARD_DEFS,
  HOME_SECTION_DEFS,
  applyDashboardPreset,
  isAlwaysVisible,
  matchDashboardPreset,
  moveInOrder,
  type DashboardPresetId,
  type DetailCardId,
  type HomeSectionId,
} from '../config/dashboard';
import { Overlay, mutedTextInk } from './Overlay';
import { SlidingSwitch } from './SlidingSwitch';
import { t } from '../utils/i18n';
import { haptics } from '../utils/haptics';
import { F } from '../theme/typography';
import type { AppTheme } from '../theme/palettes';
import {
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  RotateCcw,
} from '../utils/uiIcons';

/**
 * Uniform row height keeps the drag maths exact, so it grows with the system
 * font scale instead of clipping: at 200% text a fixed 68dp row cut the note in
 * half and the row below it was no longer where the drag maths expected.
 */
const FONT_SCALE = Math.min(2, Math.max(1, PixelRatio.getFontScale()));
const ROW_HEIGHT = Math.round(68 * FONT_SCALE);
const ROW_GAP = 8;
const DRAG_STEP = ROW_HEIGHT + ROW_GAP;

export interface DashboardEditState {
  sectionOrder: HomeSectionId[];
  detailOrder: DetailCardId[];
  hidden: string[];
}

interface DashboardEditorProps {
  theme: AppTheme;
  visible: boolean;
  onClose: () => void;
  state: DashboardEditState;
  onChange: (patch: {
    sectionOrder?: HomeSectionId[];
    detailOrder?: DetailCardId[];
    hiddenTiles?: string[];
    dashboardPreset?: 'minimal' | 'balanced' | 'advanced' | 'custom';
  }) => void;
}

interface DragRowProps {
  theme: AppTheme;
  index: number;
  count: number;
  label: string;
  note?: string;
  visible: boolean;
  pinned?: boolean;
  onMove: (from: number, to: number) => void;
  onToggle?: (next: boolean) => void;
  onDragStart: () => void;
  onDragEnd: (from: number, to: number) => void;
  dragging: boolean;
}

/**
 * One editor row. The grip owns a PanResponder; everything else stays a plain
 * Pressable so TalkBack never has to fight a gesture handler.
 */
function DragRow({
  theme,
  index,
  count,
  label,
  note,
  visible,
  pinned,
  onMove,
  onToggle,
  onDragStart,
  onDragEnd,
  dragging,
}: DragRowProps) {
  const offset = useRef(0);
  /** Muted note ink fitted to the sheet panel, not the weather card. */
  const mutedInk = useMemo(() => mutedTextInk(theme), [theme]);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dy) > 4,
        onPanResponderGrant: () => {
          offset.current = 0;
          haptics.light();
          onDragStart();
        },
        onPanResponderMove: (_event, gesture) => {
          offset.current = gesture.dy;
        },
        onPanResponderRelease: (_event, gesture) => {
          // Round to the nearest row so a half-row drag still commits.
          const steps = Math.round(gesture.dy / DRAG_STEP);
          onDragEnd(index, index + steps);
          offset.current = 0;
        },
        onPanResponderTerminate: () => {
          offset.current = 0;
          onDragEnd(index, index);
        },
      }),
    [index, onDragEnd, onDragStart],
  );

  return (
    <View
      style={[
        styles.row,
        {
          backgroundColor: theme.cardBg,
          borderColor: dragging ? theme.accent : theme.cardBorder,
        },
        dragging ? styles.rowDragging : null,
        !visible && !pinned ? styles.rowHidden : null,
      ]}
    >
      <View
        {...responder.panHandlers}
        accessibilityRole="adjustable"
        accessibilityLabel={`${label}. ${t('dash_move_up').replace('{name}', label)} / ${t('dash_move_down').replace('{name}', label)}`}
        accessibilityValue={{ text: `${index + 1} / ${count}` }}
        accessibilityActions={[
          { name: 'increment', label: t('dash_move_down').replace('{name}', label) },
          { name: 'decrement', label: t('dash_move_up').replace('{name}', label) },
        ]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'increment') onMove(index, index + 1);
          if (event.nativeEvent.actionName === 'decrement') onMove(index, index - 1);
        }}
        style={styles.grip}
        hitSlop={7}
      >
        <GripVertical size={18} color={theme.textTertiary} strokeWidth={2} />
      </View>

      <View style={styles.rowTexts}>
        <Text numberOfLines={1} style={[styles.rowTitle, { color: theme.textPrimary }]}>
          {label}
        </Text>
        {note ? (
          <Text numberOfLines={2} style={[styles.rowNote, { color: mutedInk }]}>
            {note}
          </Text>
        ) : null}
      </View>

      {pinned ? (
        <View style={[styles.pinChip, { backgroundColor: theme.chipBg }]}>
          <Text numberOfLines={1} style={[styles.pinText, { color: theme.textSecondary }]}>
            {t('dash_pinned')}
          </Text>
        </View>
      ) : (
        <>
          <Pressable
            onPress={() => onMove(index, index - 1)}
            disabled={index === 0}
            accessibilityRole="button"
            accessibilityLabel={t('dash_move_up').replace('{name}', label)}
            accessibilityState={{ disabled: index === 0 }}
            hitSlop={7}
            style={({ pressed }) => [
              styles.arrow,
              { backgroundColor: theme.chipBg, opacity: index === 0 ? 0.35 : pressed ? 0.6 : 1 },
            ]}
          >
            <ArrowUp size={16} color={theme.textPrimary} strokeWidth={2.4} />
          </Pressable>
          <Pressable
            onPress={() => onMove(index, index + 1)}
            disabled={index === count - 1}
            accessibilityRole="button"
            accessibilityLabel={t('dash_move_down').replace('{name}', label)}
            accessibilityState={{ disabled: index === count - 1 }}
            hitSlop={7}
            style={({ pressed }) => [
              styles.arrow,
              {
                backgroundColor: theme.chipBg,
                opacity: index === count - 1 ? 0.35 : pressed ? 0.6 : 1,
              },
            ]}
          >
            <ArrowDown size={16} color={theme.textPrimary} strokeWidth={2.4} />
          </Pressable>
          <SlidingSwitch
            theme={theme}
            value={visible}
            onValueChange={(next) => {
              if (next) haptics.success();
              else haptics.light();
              onToggle?.(next);
            }}
            accessibilityLabel={t('dash_visibility').replace('{name}', label)}
            trackColor={{ true: theme.accent, false: theme.trackColor }}
            thumbColor={visible ? '#FFFFFF' : theme.textTertiary}
          />
        </>
      )}
    </View>
  );
}

export function DashboardEditor({
  theme,
  visible,
  onClose,
  state,
  onChange,
}: DashboardEditorProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  /** Muted ink for the panel-level labels (presets, groups, hints). */
  const mutedInk = useMemo(() => mutedTextInk(theme), [theme]);

  const hiddenSet = useMemo(() => new Set(state.hidden), [state.hidden]);

  const activePreset = useMemo(
    () =>
      matchDashboardPreset({
        sectionOrder: state.sectionOrder,
        detailOrder: state.detailOrder,
        hidden: state.hidden,
      }),
    [state.sectionOrder, state.detailOrder, state.hidden],
  );

  const visibleSectionCount = useMemo(
    () =>
      state.sectionOrder.filter((id) => isAlwaysVisible(id) || !hiddenSet.has(id)).length,
    [state.sectionOrder, hiddenSet],
  );

  const setHidden = useCallback(
    (id: string, show: boolean) => {
      if (isAlwaysVisible(id)) return;
      const next = new Set(hiddenSet);
      if (show) next.delete(id);
      else next.add(id);
      onChange({ hiddenTiles: [...next] });
    },
    [hiddenSet, onChange],
  );

  const moveSection = useCallback(
    (from: number, to: number) => {
      const next = moveInOrder(state.sectionOrder, from, to);
      if (next.join('|') === state.sectionOrder.join('|')) return;
      haptics.light();
      onChange({ sectionOrder: next });
    },
    [state.sectionOrder, onChange],
  );

  const moveDetail = useCallback(
    (from: number, to: number) => {
      const next = moveInOrder(state.detailOrder, from, to);
      if (next.join('|') === state.detailOrder.join('|')) return;
      haptics.light();
      onChange({ detailOrder: next });
    },
    [state.detailOrder, onChange],
  );

  const applyPreset = useCallback(
    (id: DashboardPresetId) => {
      haptics.select();
      const next = applyDashboardPreset(id, {
        sectionOrder: state.sectionOrder,
        detailOrder: state.detailOrder,
      });
      onChange({
        sectionOrder: next.sectionOrder,
        detailOrder: next.detailOrder,
        hiddenTiles: next.hidden,
        dashboardPreset: next.preset,
      });
    },
    [state.sectionOrder, state.detailOrder, onChange],
  );

  const reset = useCallback(() => {
    haptics.success();
    const next = applyDashboardPreset('advanced', {
      sectionOrder: [],
      detailOrder: [],
    });
    onChange({
      sectionOrder: next.sectionOrder,
      detailOrder: next.detailOrder,
      hiddenTiles: [],
      dashboardPreset: 'advanced',
    });
  }, [onChange]);

  const sectionDefs = useMemo(() => new Map(HOME_SECTION_DEFS.map((def) => [def.id, def])), []);
  const detailDefs = useMemo(() => new Map(DETAIL_CARD_DEFS.map((def) => [def.id, def])), []);

  const renderSectionRow = (id: HomeSectionId) => {
    const def = sectionDefs.get(id);
    if (!def) return null;
    const index = state.sectionOrder.indexOf(id);
    const label = t(DASHBOARD_LABEL_KEYS[id]);
    const pinned = isAlwaysVisible(id);
    // A card's own note wins; the pinned explanation is only the fallback, so
    // the warnings row does not print the same sentence twice.
    const note = [
      def.noteKey ? t(def.noteKey) : pinned ? t('dash_note_warnings') : null,
      def.conditional && !pinned ? t('dash_conditional') : null,
    ]
      .filter((value): value is string => Boolean(value))
      .join(' ');
    return (
      <DragRow
        key={`s-${id}`}
        theme={theme}
        index={index}
        count={state.sectionOrder.length}
        label={label}
        note={note || undefined}
        visible={pinned || !hiddenSet.has(id)}
        pinned={pinned}
        onMove={moveSection}
        onToggle={(next) => setHidden(id, next)}
        onDragStart={() => setDraggingId(id)}
        onDragEnd={(from, to) => {
          setDraggingId(null);
          moveSection(from, to);
        }}
        dragging={draggingId === id}
      />
    );
  };

  const renderDetailRow = (id: DetailCardId) => {
    const def = detailDefs.get(id);
    if (!def) return null;
    const index = state.detailOrder.indexOf(id);
    const label = t(DASHBOARD_LABEL_KEYS[id]);
    const note = def.noteKey ? t(def.noteKey) : undefined;
    return (
      <DragRow
        key={`d-${id}`}
        theme={theme}
        index={index}
        count={state.detailOrder.length}
        label={label}
        note={note}
        visible={!hiddenSet.has(id)}
        onMove={moveDetail}
        onToggle={(next) => setHidden(id, next)}
        onDragStart={() => setDraggingId(id)}
        onDragEnd={(from, to) => {
          setDraggingId(null);
          moveDetail(from, to);
        }}
        dragging={draggingId === id}
      />
    );
  };

  // Chapter headings are only a reading aid inside the editor; the home screen
  // derives its own headings from the same order.
  //
  // Rows are rendered in `state.sectionOrder` order, with the chapter name as an
  // inline separator, so the row a person sees at position N *is* index N of
  // the saved order. Grouping rows by chapter instead (which the editor used to
  // do) makes the arrows and the drag act on a different card than the one on
  // screen whenever the saved order is not chapter-contiguous.
  const chapterOf = (id: HomeSectionId) => sectionDefs.get(id)?.chapter ?? null;

  const allHidden = visibleSectionCount === 0 && state.detailOrder.every((id) => hiddenSet.has(id));

  return (
    <Overlay theme={theme} visible={visible} onClose={onClose} panelStyle="top">
      <View style={styles.root}>
        <View style={[styles.header, { borderBottomColor: theme.cardBorder }]}>
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>{t('dash_edit')}</Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('dash_done')}
            style={({ pressed }) => [
              styles.doneButton,
              { backgroundColor: theme.accent, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Check size={16} color={theme.isLight ? '#FFFFFF' : '#0A122B'} strokeWidth={2.6} />
            <Text
              numberOfLines={1}
              style={[styles.doneText, { color: theme.isLight ? '#FFFFFF' : '#0A122B' }]}
            >
              {t('dash_done')}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={[styles.intro, { color: theme.textSecondary }]}>{t('dash_intro')}</Text>

          <Text style={[styles.groupLabel, { color: theme.textSecondary }]}>
            {t('dash_presets')}
          </Text>
          <View style={styles.presetRow}>
            {DASHBOARD_PRESETS.map((preset) => {
              const active = activePreset === preset.id;
              return (
                <Pressable
                  key={preset.id}
                  onPress={() => applyPreset(preset.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`${t(preset.labelKey)}. ${t(preset.descriptionKey)}`}
                  style={({ pressed }) => [
                    styles.presetChip,
                    {
                      backgroundColor: active ? theme.accent : theme.chipBg,
                      borderColor: active ? theme.accent : theme.cardBorder,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.presetText,
                      { color: active ? (theme.isLight ? '#FFFFFF' : '#0A122B') : theme.textPrimary },
                    ]}
                  >
                    {t(preset.labelKey)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[styles.presetNote, { color: mutedInk }]}>
            {activePreset === 'custom'
              ? t('dash_preset_custom')
              : t(
                  DASHBOARD_PRESETS.find((preset) => preset.id === activePreset)?.descriptionKey ??
                    'dash_preset_custom',
                )}
          </Text>

          {allHidden ? (
            <View style={[styles.noteCard, { backgroundColor: theme.cardBg, borderColor: theme.accent }]}>
              <Text style={[styles.noteText, { color: theme.textPrimary }]}>
                {t('dash_all_hidden')}
              </Text>
            </View>
          ) : null}

          <Text style={[styles.hint, { color: mutedInk }]}>{t('dash_reorder')}</Text>

          <Text style={[styles.groupLabel, { color: theme.textSecondary }]}>
            {t('dash_sections')}
          </Text>
          {state.sectionOrder.map((id, index) => {
            const chapter = chapterOf(id);
            const previousChapter = index === 0 ? null : chapterOf(state.sectionOrder[index - 1]);
            return (
              <React.Fragment key={`s-${id}`}>
                {chapter && chapter !== previousChapter ? (
                  <Text style={[styles.chapterLabel, { color: mutedInk }]}>
                    {t(CHAPTER_TITLE_KEYS[chapter])}
                  </Text>
                ) : null}
                {renderSectionRow(id)}
              </React.Fragment>
            );
          })}

          <Text style={[styles.groupLabel, { color: theme.textSecondary }]}>
            {t('dash_detail_cards')}
          </Text>
          {state.detailOrder.map(renderDetailRow)}

          <Pressable
            onPress={reset}
            accessibilityRole="button"
            accessibilityLabel={t('dash_reset')}
            style={({ pressed }) => [
              styles.resetRow,
              { backgroundColor: theme.cardBg, borderColor: theme.cardBorder, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <RotateCcw size={18} color={theme.textPrimary} strokeWidth={2.2} />
            <View style={styles.rowTexts}>
              <Text numberOfLines={1} style={[styles.rowTitle, { color: theme.textPrimary }]}>
                {t('dash_reset')}
              </Text>
              <Text numberOfLines={2} style={[styles.rowNote, { color: mutedInk }]}>
                {t('dash_reset_body')}
              </Text>
            </View>
          </Pressable>

          <View style={{ height: 40 }} />
        </ScrollView>
      </View>
    </Overlay>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  headerTitle: {
    fontSize: 21,
    fontFamily: F.semibold,
    flexShrink: 1,
  },
  doneButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    flexShrink: 0,
  },
  doneText: { fontSize: 14, fontFamily: F.semibold },
  scroll: { paddingHorizontal: 16, paddingTop: 14 },
  intro: {
    fontSize: 13.5,
    lineHeight: 19,
    fontFamily: F.regular,
    marginBottom: 16,
  },
  groupLabel: {
    fontSize: 12,
    letterSpacing: 1.3,
    textTransform: 'uppercase',
    fontFamily: F.bold,
    marginTop: 24,
    marginBottom: 8,
  },
  chapterLabel: {
    fontSize: 12,
    fontFamily: F.medium,
    marginBottom: 6,
    marginLeft: 2,
    marginTop: 10,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 44,
    justifyContent: 'center',
  },
  presetText: { fontSize: 13.5, fontFamily: F.semibold },
  presetNote: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: F.regular,
    marginTop: 8,
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: F.regular,
    marginTop: 12,
    marginBottom: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: ROW_HEIGHT,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
    marginBottom: ROW_GAP,
  },  rowDragging: {
    elevation: 6,
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  rowHidden: { opacity: 0.55 },
  grip: {
    width: 40,
    height: ROW_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTexts: { flex: 1, justifyContent: 'center' },
  rowTitle: { fontSize: 14, fontFamily: F.medium },
  rowNote: { fontSize: 11, lineHeight: 14, fontFamily: F.regular, marginTop: 2 },
  arrow: {
    width: 40,
    height: ROW_HEIGHT,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    maxWidth: 110,
  },
  pinText: { fontSize: 10.5, fontFamily: F.semibold },
  noteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 6,
  },
  noteText: { fontSize: 12.5, lineHeight: 18, fontFamily: F.medium, flex: 1 },
  resetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 10,
  },
});
