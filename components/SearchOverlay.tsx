import React from 'react';
import { t } from '../utils/i18n';
import { F } from '../theme/typography';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  MapPin,
  Search,
  Star,
  ChevronLeft,
  } from '../utils/uiIcons';
import { Overlay, mutedTextInk, panelTextInk } from './Overlay';
import { ErrorState } from './ErrorState';
import { useGeocoding } from '../hooks/useGeocoding';
import { haptics } from '../utils/haptics';
import { formatLocationSubtitle } from '../api/openMeteo';
import type { AppTheme } from '../theme/palettes';
import type { GeoLocation } from '../api/types';

interface SearchOverlayProps {
  theme: AppTheme;
  visible: boolean;
  onClose: () => void;
  onSelect: (location: GeoLocation) => void;
  favorites: GeoLocation[];
  onToggleFavorite: (location: GeoLocation) => void;
  isFavorite: (id: string) => boolean;
}

export function SearchOverlay({
  theme,
  visible,
  onClose,
  onSelect,
  favorites,
  onToggleFavorite,
  isFavorite,
}: SearchOverlayProps) {
  const [query, setQuery] = React.useState('');
  const { results, searching, error } = useGeocoding(query);

  React.useEffect(() => {
    if (!visible) setQuery('');
  }, [visible]);

  const surfaceBg = theme.isLight ? 'rgba(20,28,44,0.06)' : 'rgba(255,255,255,0.08)';
  const inputColor = panelTextInk(theme);
  /** Row subtitles sit on the sheet panel, not on a weather card. */
  const mutedInk = mutedTextInk(theme);

  const renderRow = (item: GeoLocation, showStar: boolean) => {
    const fav = isFavorite(item.id);
    return (
      <View style={styles.rowWrapper}>
        <Pressable
          style={({ pressed }) => [
            styles.row,
            styles.selectRow,
            { backgroundColor: pressed ? surfaceBg : 'transparent' },
          ]}
          onPress={() => onSelect(item)}
          accessibilityRole="button"
          accessibilityLabel={`${item.name}, ${formatLocationSubtitle(item) || 'Coordinates location'}`}
        >
          <MapPin size={18} color={theme.textSecondary} strokeWidth={2} />
          <View style={styles.rowTexts}>
            <Text style={[styles.rowTitle, { color: inputColor }]} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={[styles.rowSubtitle, { color: mutedInk }]} numberOfLines={1}>
              {formatLocationSubtitle(item) || 'Coordinates location'}
            </Text>
          </View>
        </Pressable>
        {showStar ? (
          <Pressable
            hitSlop={12}
            onPress={() => {
              if (fav) {
                haptics.light();
              } else {
                haptics.success();
              }
              onToggleFavorite(item);
            }}
            style={styles.starButton}
            accessibilityRole="button"
            accessibilityLabel={`${fav ? t('a11y_fav_remove') : t('a11y_fav_add')}: ${item.name}`}
          >
            <Star
              size={20}
              color={fav ? '#F5C04E' : theme.textTertiary}
              fill={fav ? '#F5C04E' : 'transparent'}
              strokeWidth={2}
            />
          </Pressable>
        ) : null}
      </View>
    );
  };

  const emptyQuery = query.trim().length < 2;

  return (
    <Overlay theme={theme} visible={visible} onClose={onClose} panelStyle="top">
      <KeyboardAvoidingView behavior="height" style={styles.flexOne} enabled>
        <View style={styles.header}>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel={t('a11y_back')}
          >
            <ChevronLeft size={26} color={inputColor} strokeWidth={2.4} />
          </Pressable>
          <View style={[styles.inputWrap, { backgroundColor: surfaceBg }]}>
            <Search size={19} color={theme.textTertiary} strokeWidth={2.2} />
            <TextInput
              accessibilityLabel={t('search_placeholder')}
              value={query}
              onChangeText={setQuery}
              placeholder={t('search_placeholder')}
              placeholderTextColor={theme.textTertiary}
              style={[styles.input, { color: inputColor }]}
              autoFocus={visible}
              returnKeyType="search"
            />
            {searching ? (
              <ActivityIndicator size="small" color={theme.textSecondary} />
            ) : null}
          </View>
        </View>

        {error ? (
          <ErrorState
            theme={theme}
            title={t('search_unavailable')}
            message={error}
            variant="empty"
          />
        ) : emptyQuery && !favorites.length ? (
          <ErrorState
            theme={theme}
            title={t('search_find')}
            message={t('search_find_msg')}
            variant="empty"
          />
        ) : (
          <FlatList
            data={emptyQuery ? [] : results}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              emptyQuery ? (
                <View style={styles.favoritesSection}>
                  <Text style={[styles.sectionLabel, { color: mutedInk }]}>
                    {t('search_saved')}
                  </Text>
                  {favorites.map((fav) => (
                    <View key={fav.id}>{renderRow(fav, false)}</View>
                  ))}
                </View>
              ) : searching ? null : (
                <ErrorState
                  theme={theme}
                  title={t('search_none')}
                  message={t('search_none_msg').replace('{q}', query.trim())}
                  variant="empty"
                />
              )
            }
            renderItem={({ item }) => renderRow(item, true)}
          />
        )}
      </KeyboardAvoidingView>
    </Overlay>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 56,
    paddingBottom: 14,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderRadius: 999,
    paddingHorizontal: 16,
    height: 48,
  },
  input: {
    flex: 1,
    fontSize: 15.5,
    paddingVertical: 0,
  },
  listContent: {
    paddingBottom: 40,
  },
  rowWrapper: {
    paddingHorizontal: 12,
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
  starButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  favoritesSection: {
    paddingTop: 8,
    paddingHorizontal: 12,
    gap: 4,
  },
  sectionLabel: {
    fontSize: 12,
    fontFamily: F.bold,
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    paddingHorizontal: 14,
    marginBottom: 6,
  },
});
