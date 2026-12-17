/**
 * Android notification channels used by MU Weather.
 *
 * Channels are immutable after creation except for name/description, so the
 * importance and sound choices here are permanent for an install. Keeping the
 * definitions in one place stops the alert, digest and status paths from
 * silently creating three near-identical channels with different behaviour.
 *
 * All strings are literal English by precedent: channel names appear in
 * Android's own Settings UI, which is outside the app's 16-catalog switcher.
 */
import {
  AndroidImportance,
  setNotificationChannelAsync,
} from './notifications';

export const ALERT_CHANNEL = 'weather-alerts';
export const DIGEST_CHANNEL = 'weather-digest';
export const STATUS_CHANNEL = 'weather-status';

let ensured = false;

/** Idempotent per process; Android itself keeps the channel across restarts. */
export async function ensureWeatherChannels(): Promise<void> {
  if (ensured) return;
  await Promise.all([
    setNotificationChannelAsync(ALERT_CHANNEL, {
      name: 'Weather alerts',
      description: 'Severe weather and opt-in warnings',
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#3D6FD8',
    }),
    setNotificationChannelAsync(DIGEST_CHANNEL, {
      name: 'Daily forecast',
      description: 'The spoken or written daily forecast',
      importance: AndroidImportance.DEFAULT,
      sound: 'default',
      showBadge: false,
    }),
    setNotificationChannelAsync(STATUS_CHANNEL, {
      name: 'Weather status',
      description: 'Optional ongoing current-conditions notification',
      importance: AndroidImportance.LOW,
      showBadge: false,
    }),
  ]).catch(() => undefined);
  ensured = true;
}
