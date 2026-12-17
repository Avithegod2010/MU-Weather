import { useEffect } from 'react';
import {
  cancelScheduledNotificationAsync,
  getPermissionsAsync,
  scheduleNotificationAsync,
} from '../utils/notifications';
import { STATUS_CHANNEL, ensureWeatherChannels } from '../utils/weatherChannels';

/**
 * One stable identifier: reposting with the same id replaces the visible
 * status notification instead of stacking near-identical copies.
 */
const STATUS_NOTIFICATION_ID = 'mu_weather_status';

/** Invalidates in-flight posts on disable/unmount/prop change. */
let postGeneration = 0;

export interface PersistentWeatherOptions {
  enabled: boolean;
  /** Localized title supplied by the caller (main session owns i18n). */
  title: string;
  /** Localized "temperature + condition" body supplied by the caller. */
  body: string;
  /** Optional short glyph shown as the Android subText line. */
  conditionIcon?: string;
}

async function cancelStatus(): Promise<void> {
  postGeneration += 1;
  try {
    await cancelScheduledNotificationAsync(STATUS_NOTIFICATION_ID);
  } catch {
    // Nothing scheduled (or already dismissed) - nothing to do.
  }
}

/**
 * Keeps a single optional current-conditions notification in sync with the
 * weather already fetched by the app. The caller refreshes it by changing the
 * props; there is no repeating trigger, no foreground service and no extra
 * permission prompt. All failures are swallowed - a status line is optional.
 */
export function usePersistentWeather(options: PersistentWeatherOptions): void {
  const { enabled, title, body, conditionIcon } = options;

  useEffect(() => {
    const generation = ++postGeneration;
    if (!enabled) {
      void cancelStatus();
      return undefined;
    }

    void (async () => {
      try {
        const { status } = await getPermissionsAsync();
        if (status !== 'granted' || generation !== postGeneration) return;
        await ensureWeatherChannels();
        if (generation !== postGeneration) return;
        await scheduleNotificationAsync({
          identifier: STATUS_NOTIFICATION_ID,
          content: {
            title,
            body,
            subtitle: conditionIcon,
            sound: false,
            sticky: true,
            autoDismiss: false,
          },
          // SDK 57 selects the channel through the trigger. A channel-only
          // trigger is immediate and non-repeating (no interval/date).
          trigger: { channelId: STATUS_CHANNEL },
        });
      } catch {
        // Best-effort only: never crash the app over a status notification.
      }
    })();
    return undefined;
  }, [enabled, title, body, conditionIcon]);

  useEffect(() => () => {
    void cancelStatus();
  }, []);
}
