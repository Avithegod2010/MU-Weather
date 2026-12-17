import React from 'react';
import { t } from '../utils/i18n';
import { F } from '../theme/typography';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  MapPin,
  Star,
  ChevronRight,
  Search,
  LocateFixed,
  Map,
} from '../utils/uiIcons';
import { Overlay, mutedTextInk, panelTextInk } from './Overlay';
import { ErrorState } from './ErrorState';
import { haptics } from '../utils/haptics';
import { formatLocationSubtitle } from '../api/openMeteo';
import type { AppTheme } from '../theme/palettes';
import type { GeoLocation } from '../api/types';

interface FavoritesSheetProps {
  theme: AppTheme;
  visible: boolean;
  onClose: () => void;
  onSelect: (location: GeoLocation) => void;
  favorites: GeoLocation[];
  onRemove: (id: string) => void;
  ready: boolean;
  onCompare: () => void;
  /** Opens the existing city search so saved places has a visible Add action. */
  onAddCity: () => void;
  /** Asks for a device fix; the screen owns the permission/dialog flow. */
  onUseDeviceLocation: () => void;
  /** The map lost its crowded header slot; it stays reachable here. */
  onOpenMap: () => void;
}

export function FavoritesSheet({
  theme,
  visible,
  onClose,
  onSelect,
  favorites,
  onRemove,
  ready,
  onCompare,
  onAddCity,
  onUseDeviceLocation,
  onOpenMap,
}: FavoritesSheetProps) {
  const inputColor = panelTextInk(theme);
  const mutedInk = mutedTextInk(theme);

  /**
   * Removing a saved city is destructive and a single tap used to do it. The
   * confirmation names the city so a mis-tap in a scrolling list is visible.
   */
  const confirmRemove = (city: GeoLocation) => {
    haptics.warning();
    Alert.alert(t('a11y_fav_remove'), city.name, [
      { text: t('backup_cancel'), style: 'cancel' },
      {
        text: t('a11y_fav_remove'),
        style: 'destructive',
        onPress: () => onRemove(city.id),
      },
    ]);
  };

  return (
    <Overlay theme={theme} visible={visible} onClose={onClose} panelStyle="bottom">
      <View style={styles.grabberWrap}>
        <View style={[styles.grabber, { backgroundColor: theme.textTertiary }]} />
      </View>
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: inputColor, flex: 1 }]}>{t('fav_title')}</Text>
        {ready && favorites.length >= 2 ? (
          <Pressable
            onPress={() => {
              haptics.select();
              onCompare();
            }}
            style={({ pressed }) => [
              styles.compareButton,
              { backgroundColor: theme.chipBg },
              pressed && { opacity: 0.7 },
            ]}
            accessibilityRole="button"
          >
            <Text style={[styles.compareButtonText, { color: theme.textPrimary }]}>
              {t('fav_compare')}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/*
        Saved places was a dead end: the only way to add a city was to close it
        and find the header search, and the map lived in an already crowded
        header. These three actions make every entry point visible here.
      */}
      <View style={styles.actionRow}>
        {[
          { key: 'add', label: t('ob2_loc_search'), icon: Search, onPress: onAddCity },
          { key: 'device', label: t('ob2_loc_device'), icon: LocateFixed, onPress: onUseDeviceLocation },
          { key: 'map', label: t('a11y_open_map'), icon: Map, onPress: onOpenMap },
        ].map((action) => {
          const Icon = action.icon;
          return (
            <Pressable
              key={action.key}
              onPress={action.onPress}
              style={({ pressed }) => [
                styles.actionChip,
                { backgroundColor: theme.chipBg, borderColor: theme.cardBorder },
                pressed && { opacity: 0.7 },
              ]}
              accessibilityRole="button"
              accessibilityLabel={action.label}
            >
              <Icon size={16} color={theme.textSecondary} strokeWidth={2.2} />
              <Text
                style={[styles.actionText, { color: inputColor }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {action.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {!ready ? (
        // A blank sheet looked broken while the saved cities loaded.
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={theme.textSecondary} />
          <Text style={[styles.loadingText, { color: mutedInk }]}>{t('detail_loading')}</Text>
        </View>
      ) : favorites.length === 0 ? (
        <ErrorState
          theme={theme}
          title={t('fav_none')}
          message={t('fav_none_msg')}
          variant="empty"
        />
      ) : (
        <FlatList
          data={favorites}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            // No hardcoded English fallback: a city with no region simply has
            // no subtitle line, and TalkBack reads the name alone.
            const subtitle = formatLocationSubtitle(item);
            return (
            <View style={styles.rowWrapper}>
              <View style={styles.rowOuter}>
                <Pressable
                  style={({ pressed }) => [
                    styles.row,
                    styles.selectRow,
                    {
                      backgroundColor: pressed
                        ? theme.isLight
                          ? 'rgba(20,28,44,0.06)'
                          : 'rgba(255,255,255,0.08)'
                        : 'transparent',
                    },
                  ]}
                  onPress={() => onSelect(item)}
                  accessibilityRole="button"
                  accessibilityLabel={subtitle ? `${item.name}, ${subtitle}` : item.name}
                >
                  <MapPin size={18} color={theme.textSecondary} strokeWidth={2} />
                  <View style={styles.rowTexts}>
                    <Text style={[styles.rowTitle, { color: inputColor }]} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {subtitle ? (
                      <Text style={[styles.rowSubtitle, { color: mutedInk }]} numberOfLines={1}>
                        {subtitle}
                      </Text>
                    ) : null}
                  </View>
                  <ChevronRight size={18} color={theme.textTertiary} strokeWidth={2.2} />
                </Pressable>
                <Pressable
                  onPress={() => confirmRemove(item)}
                  style={styles.iconButton}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('a11y_fav_remove')}: ${item.name}`}
                >
                  <Star size={20} color="#F5C04E" fill="#F5C04E" strokeWidth={2} />
                </Pressable>
              </View>
            </View>
            );
          }}
        />
      )}
    </Overlay>
  );
}

const styles = StyleSheet.create({
  grabberWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  grabber: {
    width: 40,
    height: 4,
    borderRadius: 2,
    opacity: 0.5,
  },
  title: {
    fontSize: 21,
    fontFamily: F.bold,
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 16,
  },
  compareButton: {
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: 'center',
  },
  compareButtonText: {
    fontSize: 13.5,
    fontFamily: F.semibold,
  },
  listContent: {
    paddingBottom: 36,
  },
  loadingWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 40,
  },
  loadingText: {
    fontSize: 13,
    fontFamily: F.medium,
  },
  rowWrapper: {
    paddingHorizontal: 16,
  },
  rowOuter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  selectRow: {
    flex: 1,
  },
  rowTexts: {
    flex: 1,
    gap: 1,
  },
  rowTitle: {
    fontSize: 15.5,
    fontFamily: F.semibold,
  },
  rowSubtitle: {
    fontSize: 13,
  },
  iconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 8,
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  actionText: {
    fontSize: 13,
    fontFamily: F.semibold,
    flexShrink: 1,
  },
});
