import * as Speech from 'expo-speech';
import { getLanguage, type LanguageKey } from './i18n';
import { pickVoiceForLanguage } from './speechVoice';

export { pickVoiceForLanguage } from './speechVoice';
export { buildSpokenForecast } from './spokenForecast';
export type { SpokenForecastParts } from './spokenForecast';

/** BCP-47 voice for every app language. */
export const LANGUAGE_TO_SPEECH: Record<LanguageKey, string> = {
  en: 'en-US',
  hi: 'hi-IN',
  bn: 'bn-IN',
  es: 'es-ES',
  fr: 'fr-FR',
  de: 'de-DE',
  nl: 'nl-NL',
  el: 'el-GR',
  hu: 'hu-HU',
  id: 'id-ID',
  it: 'it-IT',
  pt: 'pt-PT',
  pl: 'pl-PL',
  tr: 'tr-TR',
  uk: 'uk-UA',
  ru: 'ru-RU',
};

export interface SpeechCallbacks {
  onDone?: () => void;
  onStopped?: () => void;
  onError?: () => void;
  /**
   * Called instead of speaking when the device has TTS voices but none of them
   * matches the app language. Silence is better than reading Russian text with
   * an unrelated (e.g. Chinese) voice.
   */
  onNoVoice?: () => void;
}

/** Voice listing is stable for the session; cache it (including a failed call). */
let voicesPromise: Promise<ReadonlyArray<Speech.Voice>> | null = null;
let speechRequest = 0;
let cancelActiveSpeech: (() => void) | undefined;

function notifyCancellation(cancel?: () => void): void {
  try {
    cancel?.();
  } catch {
    // A caller's cleanup must not block the next request or escape Stop.
  }
}

function availableVoices(): Promise<ReadonlyArray<Speech.Voice>> {
  if (voicesPromise === null) {
    voicesPromise = Speech.getAvailableVoicesAsync().catch(() => []);
  }
  return voicesPromise;
}

/**
 * Speak the forecast aloud in the active app language.
 *
 * The language hint alone is not enough on Android: when the requested voice is
 * not installed the engine can fall back to the device default (often a voice
 * for a different language). So the installed voices are checked first and the
 * matching one is selected explicitly. If the device lists voices but none match
 * the app language, `onNoVoice` fires and nothing is spoken.
 *
 * Replaces any ongoing speech (expo-speech would otherwise queue). Safe on
 * devices without a TTS engine - failures are swallowed.
 */
export function speakForecast(text: string, callbacks: SpeechCallbacks = {}): void {
  const request = ++speechRequest;
  const isCurrent = () => request === speechRequest;
  const { onDone, onStopped, onError, onNoVoice } = callbacks;
  const previous = cancelActiveSpeech;
  const finish = (callback?: () => void) => {
    if (!isCurrent() || !cancelActiveSpeech) return;
    cancelActiveSpeech = undefined;
    callback?.();
  };
  cancelActiveSpeech = onStopped ?? (() => {});
  notifyCancellation(previous);
  if (!isCurrent()) return;
  const target = LANGUAGE_TO_SPEECH[getLanguage()];

  void (async () => {
    let voice: string | undefined;
    let voicesExist = false;
    try {
      const voices = await availableVoices();
      voicesExist = voices.length > 0;
      voice = pickVoiceForLanguage(voices, target);
    } catch {
      // Listing failed: fall back to the language hint below.
    }

    if (!isCurrent()) return;

    if (voicesExist && !voice) {
      finish(onNoVoice);
      return;
    }

    try {
      await Speech.stop().catch(() => {});
      if (!isCurrent()) return;
      Speech.speak(text, {
        language: target,
        ...(voice ? { voice } : {}),
        rate: 1.0,
        onDone: () => finish(onDone),
        onStopped: () => finish(onStopped),
        onError: () => finish(onError),
      });
    } catch {
      // No TTS available on this device - stay silent rather than crash.
      finish(onError);
    }
  })();
}

/** Halt any ongoing forecast speech. Safe on devices without a TTS engine. */
export function stopForecastSpeech(): void {
  ++speechRequest;
  const cancel = cancelActiveSpeech;
  cancelActiveSpeech = undefined;
  try {
    void Speech.stop().catch(() => {});
  } catch {
    // No TTS available - nothing to stop.
  }
  notifyCancellation(cancel);
}

/** Test-only reset so a cached empty voice list cannot leak between suites. */
export function resetSpeechVoiceCache(): void {
  voicesPromise = null;
}
