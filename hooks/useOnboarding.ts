import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const ONBOARDED_KEY = '@mu_weather/onboarded_v1';

export interface OnboardingState {
  /** null = still loading the flag; false = show the setup flow; true = seen it. */
  done: boolean | null;
  /** Persist the flag and close the flow. Never throws. */
  complete: () => void;
  /**
   * Show the flow again from Settings. The flag is written as well, so a
   * force-close halfway through reopens the setup instead of silently keeping
   * a half-finished configuration.
   */
  restart: () => void;
}

/**
 * First-launch setup flag. Purely local: one AsyncStorage string set when the
 * person finishes (or skips) the flow, so it never shows again on its own.
 *
 * An existing install already has '1' stored from the earlier three-slide
 * intro, so upgrading never re-opens setup for someone who is already using
 * the app.
 */
export function useOnboarding(): OnboardingState {
  const [done, setDone] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(ONBOARDED_KEY);
        if (!cancelled) setDone(raw === '1');
      } catch {
        if (!cancelled) setDone(true); // storage broken - never trap the user
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const complete = useCallback(() => {
    setDone(true);
    void AsyncStorage.setItem(ONBOARDED_KEY, '1').catch(() => undefined);
  }, []);

  const restart = useCallback(() => {
    setDone(false);
    void AsyncStorage.setItem(ONBOARDED_KEY, '0').catch(() => undefined);
  }, []);

  return { done, complete, restart };
}
