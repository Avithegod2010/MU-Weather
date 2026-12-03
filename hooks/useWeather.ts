import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { ApiError, fetchWeather } from '../api/openMeteo';
import type { GeoLocation, WeatherBundle } from '../api/types';
import { loadLastWeather, saveLastWeather } from '../utils/storage';
import { logForecast } from '../utils/forecastLog';
import { refreshWeatherWidgets } from '../widget/weatherWidgetTask';
import { traceAsync, traceSync } from '../utils/performanceTracing';
import { transitionWeatherOffline } from '../utils/weatherOfflinePolicy';

export type WeatherStatus = 'idle' | 'loading' | 'refreshing' | 'success' | 'error';

/** The cache holds the last fetched city only; never show it for another one. */
function isSameLocation(a: GeoLocation, b: GeoLocation): boolean {
  return a.latitude === b.latitude && a.longitude === b.longitude;
}

export function useWeather(
  location: GeoLocation | null,
  refreshMinutes = 60,
  lowDataMode = false,
) {
  const [data, setData] = useState<WeatherBundle | null>(null);
  const [status, setStatus] = useState<WeatherStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  /** True once a network-kind failure hit, cleared by the next successful fetch. */
  const [offline, setOffline] = useState(false);
  const requestId = useRef(0);
  /** Aborts the previous request so an obsolete fetch stops on the wire. */
  const controllerRef = useRef<AbortController | null>(null);
  /** True once a live fetch has landed for the current location round. */
  const freshRef = useRef(false);

  const load = useCallback(
    async (target: GeoLocation | null, isRefresh: boolean) => {
      if (!target) {
        setStatus('idle');
        return;
      }
      const id = ++requestId.current;
      // A location change or a manual refresh supersedes the previous request.
      // Aborting matters here: without it five quick city taps leave five
      // concurrent forecast+AQI pairs running against a keyless public API.
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setStatus(isRefresh ? 'refreshing' : 'loading');
      setErrorMessage(null);
      try {
        const bundle = await fetchWeather(target, controller.signal);
        if (requestId.current !== id) return;
        traceSync('app.weather-accept-response', () => {
          freshRef.current = true;
          setData(bundle);
          setStatus('success');
          setOffline((previous) => transitionWeatherOffline(previous, 'success'));
        });
        // Non-critical: persist for the next cold start, record the daily
        // predictions for forecast-vs-actual, and redraw the home-screen widget.
        // Keep the work off the fetch path while exposing its duration to a
        // development Android trace when profiling is enabled.
        void traceAsync('app.weather-post-fetch-side-effects', async () => {
          await Promise.allSettled([
            traceAsync('app.weather-cache-write', () => saveLastWeather(bundle)),
            traceAsync('app.forecast-log-write', () => logForecast(bundle)),
            traceAsync('app.widget-refresh', () => refreshWeatherWidgets()),
          ]);
        }).catch(() => undefined);
      } catch (error) {
        if (requestId.current !== id || controller.signal.aborted) return;
        if (error instanceof ApiError && error.kind === 'network') {
          setErrorMessage('No internet connection. Check your network and try again.');
          setOffline((previous) => transitionWeatherOffline(previous, 'network-failure'));
        } else if (error instanceof ApiError && error.kind === 'server') {
          setErrorMessage('The weather service is having trouble right now.');
          setOffline((previous) => transitionWeatherOffline(previous, 'other-failure'));
        } else {
          setErrorMessage('Could not load the weather. Please try again.');
          setOffline((previous) => transitionWeatherOffline(previous, 'other-failure'));
        }
        setStatus('error');
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    // Hydrate from the cached bundle for this location before the fetch
    // resolves, so the UI renders instantly with the last known conditions.
    // Cache failure or a slow response must never break the live flow.
    void (async () => {
      const cached = await traceAsync('app.weather-cache-read', () => loadLastWeather());
      if (cancelled || freshRef.current) return;
      if (cached && location && isSameLocation(cached.location, location)) {
        setData(cached);
      }
    })();
    freshRef.current = false;
    setData(null);
    void load(location, false);
    return () => {
      cancelled = true;
    };
  }, [location, load]);

  // Abort on unmount as well: navigation between screens must not leave a
  // forecast request running with no consumer.
  useEffect(() => () => controllerRef.current?.abort(), []);

  // User-controlled open-app refresh cadence. The old app only fetched on
  // location change or manual refresh, so a long-lived dashboard silently went
  // stale. Low-data mode additionally skips refreshes while backgrounded.
  useEffect(() => {
    if (!location || !Number.isFinite(refreshMinutes) || refreshMinutes <= 0) return;
    const timer = setInterval(() => {
      if (lowDataMode && AppState.currentState !== 'active') return;
      void load(location, true);
    }, refreshMinutes * 60_000);
    return () => clearInterval(timer);
  }, [location, refreshMinutes, lowDataMode, load]);

  const refresh = useCallback(() => {
    void load(location, true);
  }, [location, load]);

  const hasData = data !== null;

  return { data, status, errorMessage, refresh, offline, hasStaleData: hasData };
}
