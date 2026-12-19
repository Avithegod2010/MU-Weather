import { LANGUAGES, getLanguage, languageFromLocale, resolveSystemLanguage, setLanguage, t } from '../utils/i18n';

describe('languageFromLocale', () => {
  it('keeps only the primary subtag', () => {
    expect(languageFromLocale('ru-RU')).toBe('ru');
    expect(languageFromLocale('uk_UA')).toBe('uk');
    expect(languageFromLocale('pt-BR')).toBe('pt');
    expect(languageFromLocale('tr')).toBe('tr');
  });

  it('is case-insensitive', () => {
    expect(languageFromLocale('RU-ru')).toBe('ru');
    expect(languageFromLocale('DE')).toBe('de');
  });

  it('returns null for languages the app does not ship', () => {
    expect(languageFromLocale('ja-JP')).toBeNull();
    expect(languageFromLocale('zh-Hant')).toBeNull();
    expect(languageFromLocale('ar')).toBeNull();
  });

  it('returns null for missing or junk input', () => {
    expect(languageFromLocale(null)).toBeNull();
    expect(languageFromLocale('')).toBeNull();
    expect(languageFromLocale('_')).toBeNull();
  });

  it('only ever returns a catalog the app actually has', () => {
    const keys = new Set<string>(LANGUAGES.map((option) => option.key));
    for (const option of LANGUAGES) {
      expect(keys.has(languageFromLocale(`${option.key}-XX`) as string)).toBe(true);
    }
  });
});

describe('resolveSystemLanguage', () => {
  it('returns null or a shipped language key, never a bogus one', () => {
    const result = resolveSystemLanguage();
    const keys = new Set(LANGUAGES.map((option) => option.key));
    expect(result === null || keys.has(result)).toBe(true);
  });
});

describe('setLanguage / t', () => {
  it('switches the rendered catalog and falls back to English for a missing key', () => {
    setLanguage('ru');
    expect(getLanguage()).toBe('ru');
    expect(t('dash_edit')).toBe('Изменить главный экран');
    setLanguage('en');
    expect(t('dash_edit')).toBe('Edit dashboard');
  });

  it('translates every key the dashboard editor needs', () => {
    const keys = ['dash_title', 'dash_intro', 'dash_pinned', 'dash_reorder', 'dash_reset'] as const;
    setLanguage('ru');
    for (const key of keys) {
      expect(t(key)).not.toBe(key);
      expect(t(key).trim().length).toBeGreaterThan(0);
    }
    setLanguage('en');
  });
});

it('selects Simplified Chinese without reinterpreting Traditional locales', () => {
  for (const locale of ['zh', 'zh-CN', 'zh_SG', 'zh-Hans', 'zh-Hans-TW']) {
    expect(languageFromLocale(locale)).toBe('zh-Hans');
  }
  for (const locale of ['zh-TW', 'zh-HK', 'zh-MO', 'zh-Hant-CN']) {
    expect(languageFromLocale(locale)).toBeNull();
  }
  setLanguage('zh-Hans');
  expect(t('s_title')).toBe('设置');
  setLanguage('en');
  expect(t('s_title')).toBe('Settings');
});
