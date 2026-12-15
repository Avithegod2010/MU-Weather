/**
 * One-time Simple / Advanced chooser for people upgrading from a build that
 * predates app modes. Dismissing it keeps the full Advanced experience.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Overlay } from './Overlay';
import { haptics } from '../utils/haptics';
import { t } from '../utils/i18n';
import { F } from '../theme/typography';
import type { AppTheme } from '../theme/palettes';
import type { AppMode } from '../config/appModes';
import { Sparkles } from '../utils/uiIcons';

export function ModePrompt({
  theme,
  visible,
  onChoose,
  onSkip,
}: {
  theme: AppTheme;
  visible: boolean;
  onChoose: (mode: AppMode) => void;
  onSkip: () => void;
}) {
  const insets = useSafeAreaInsets();
  const options: { mode: AppMode; title: string; body: string }[] = [
    {
      mode: 'simple',
      title: t('mode_simple'),
      body: t('mode_simple_desc'),
    },
    {
      mode: 'advanced',
      title: t('mode_advanced'),
      body: t('mode_advanced_desc'),
    },
  ];

  return (
    <Overlay theme={theme} visible={visible} onClose={onSkip} panelStyle="top">
      <View style={[styles.root, { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 18 }]}>
        <View style={[styles.iconWrap, { backgroundColor: theme.chipBg }]}>
          <Sparkles size={26} color={theme.accent} strokeWidth={1.9} />
        </View>
        <Text style={[styles.title, { color: theme.textPrimary }]}>{t('mode_title')}</Text>
        <Text style={[styles.body, { color: theme.textSecondary }]}>{t('mode_body')}</Text>

        {options.map((option) => (
          <Pressable
            key={option.mode}
            onPress={() => {
              haptics.select();
              onChoose(option.mode);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${option.title}. ${option.body}`}
            style={({ pressed }) => [
              styles.card,
              {
                backgroundColor: theme.cardBg,
                borderColor: theme.cardBorder,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <View style={styles.cardHeader}>
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>{option.title}</Text>
            </View>
            <Text style={[styles.cardBody, { color: theme.textSecondary }]}>{option.body}</Text>
          </Pressable>
        ))}

        <Pressable
          onPress={() => {
            haptics.light();
            onSkip();
          }}
          accessibilityRole="button"
          accessibilityLabel={t('mode_switch_later')}
          style={({ pressed }) => [styles.skip, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[styles.skipText, { color: theme.textSecondary }]}>
            {t('mode_switch_later')}
          </Text>
        </Pressable>
      </View>
    </Overlay>
  );
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: 22 },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: { fontSize: 22, fontFamily: F.semibold, marginBottom: 8 },
  body: { fontSize: 14, lineHeight: 21, fontFamily: F.regular, marginBottom: 16 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 15,
    marginBottom: 10,
    minHeight: 92,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 5 },
  cardTitle: { fontSize: 16, fontFamily: F.semibold, flex: 1 },
  cardBody: { fontSize: 12.5, lineHeight: 18, fontFamily: F.regular },
  skip: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 16, marginTop: 6 },
  skipText: { fontSize: 13, fontFamily: F.medium },
});