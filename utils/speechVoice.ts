/**
 * Pure voice-selection helpers for text-to-speech.
 *
 * Kept separate from utils/speech.ts so they can be unit-tested without loading
 * the expo-speech native module.
 */

import { isSimplifiedChineseLocale } from './chineseLocale';

/** Normalise BCP-47-ish tags: lowercase, `_` treated as `-`. */
export function normalizeSpeechTag(tag: string): string {
  return tag.toLowerCase().replace(/_/g, '-');
}

/**
 * Pick the best installed voice for a BCP-47 tag.
 *
 * Exact tag first (`ru-RU`), then any voice for the same language (`ru`,
 * `ru-RU`, `ru-BY`). A voice for a different language is never returned: on
 * Android the engine would otherwise fall back to the device default and read,
 * for example, Russian text with a Chinese voice.
 */
export function pickVoiceForLanguage(
  voices: ReadonlyArray<{ identifier: string; language: string }>,
  target: string,
): string | undefined {
  const wanted = normalizeSpeechTag(target);
  const prefix = wanted.split('-')[0];

  const exact = voices.find((voice) => normalizeSpeechTag(voice.language) === wanted);
  if (exact) return exact.identifier;

  const sameLanguage = voices.find((voice) => {
    const tag = normalizeSpeechTag(voice.language);
    if (isSimplifiedChineseLocale(wanted)) return isSimplifiedChineseLocale(tag);
    return tag === prefix || tag.startsWith(`${prefix}-`);
  });
  return sameLanguage?.identifier;
}
