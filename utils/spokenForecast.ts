/**
 * Pure composer for the spoken forecast. Kept apart from utils/speech.ts so it
 * can be unit-tested without loading the expo-speech native module.
 */
import { t } from './i18n';

export interface SpokenForecastParts {
  city: string;
  condition: string;
  temperature: string;
  feelsLike: string;
  high?: string;
  low?: string;
  rain?: string;
}

/** Replace every `{token}` placeholder. split/join avoids `$` pattern pitfalls in values. */
function fill(template: string, values: Record<string, string>): string {
  let out = template;
  for (const [token, value] of Object.entries(values)) {
    out = out.split(`{${token}}`).join(value);
  }
  return out;
}

/** Compose the spoken forecast sentence from translated templates. */
export function buildSpokenForecast(parts: SpokenForecastParts): string {
  let spoken = fill(t('speech_text'), {
    city: parts.city,
    condition: parts.condition,
    temp: parts.temperature,
    feels: parts.feelsLike,
  });
  if (parts.high !== undefined && parts.low !== undefined) {
    spoken += ` ${fill(t('speech_hilo'), { high: parts.high, low: parts.low })}`;
  }
  if (parts.rain !== undefined) {
    spoken += ` ${fill(t('speech_rain'), { rain: parts.rain })}`;
  }
  return spoken;
}
