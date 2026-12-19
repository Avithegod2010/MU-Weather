import { pickVoiceForLanguage } from '../utils/speechVoice';
import { buildSpokenForecast } from '../utils/spokenForecast';
import { setLanguage } from '../utils/i18n';

describe('pickVoiceForLanguage', () => {
  const mixed = [
    { identifier: 'zh-cn-1', language: 'zh-CN' },
    { identifier: 'ru-ru-1', language: 'ru-RU' },
    { identifier: 'en-us-1', language: 'en-US' },
  ];

  it('prefers an exact tag', () => {
    expect(pickVoiceForLanguage(mixed, 'ru-RU')).toBe('ru-ru-1');
  });

  it('accepts a language-only voice for a region tag', () => {
    expect(pickVoiceForLanguage([{ identifier: 'ru-1', language: 'ru' }], 'ru-RU')).toBe('ru-1');
  });

  it('accepts a region voice for a language-only tag', () => {
    expect(pickVoiceForLanguage([{ identifier: 'ru-by-1', language: 'ru-BY' }], 'ru')).toBe('ru-by-1');
  });

  it('never falls back to an unrelated language', () => {
    // The Android engine would otherwise read Russian text with the device
    // default voice (e.g. Chinese).
    expect(pickVoiceForLanguage([{ identifier: 'zh-cn-1', language: 'zh-CN' }], 'ru-RU')).toBeUndefined();
  });

  it('normalises case and underscores', () => {
    expect(pickVoiceForLanguage([{ identifier: 'ru-1', language: 'RU_ru' }], 'ru-RU')).toBe('ru-1');
  });

  it('returns undefined for an empty voice list', () => {
    expect(pickVoiceForLanguage([], 'ru-RU')).toBeUndefined();
  });
});

describe('buildSpokenForecast', () => {
  afterEach(() => setLanguage('en'));

  it('composes Russian text without leftover placeholders', () => {
    setLanguage('ru');
    const text = buildSpokenForecast({
      city: 'Москва',
      condition: 'Ясно',
      temperature: '5°',
      feelsLike: '3°',
      high: '7°',
      low: '1°',
      rain: '20%',
    });
    expect(text).toContain('Москва');
    expect(text).toMatch(/[А-Яа-я]/);
    expect(text).not.toMatch(/\{[a-z]+\}/);
  });

  it('omits the high/low and rain clauses when they are absent', () => {
    setLanguage('en');
    const text = buildSpokenForecast({
      city: 'London',
      condition: 'Clear',
      temperature: '12°',
      feelsLike: '11°',
    });
    expect(text).toContain('London');
    expect(text).not.toMatch(/\{[a-z]+\}/);
  });
});

it('uses a Simplified Chinese voice without falling back to Traditional Chinese', () => {
  const traditional = { identifier: 'tw', language: 'zh-TW' };
  const simplified = { identifier: 'sg', language: 'zh-Hans-SG' };
  expect(pickVoiceForLanguage([traditional, simplified], 'zh-CN')).toBe('sg');
  expect(pickVoiceForLanguage([traditional], 'zh-CN')).toBeUndefined();
});
