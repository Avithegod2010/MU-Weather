import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import appJson from '../app.json';
import { fetchLatestRelease, isNewerVersion, type UpdateInfo } from '../utils/appUpdate';
import { downloadAndInstall } from '../utils/installUpdate';

/** In-app update state. `available` is the only state that offers an install. */
export type UpdateStatus =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'current'; checkedAt: number }
  | { kind: 'available'; info: UpdateInfo }
  | { kind: 'downloading'; info: UpdateInfo; progress: number }
  | { kind: 'error'; reason: 'offline' | 'http' | 'shape' | 'permission' | 'download' };

const CHECK_STAMP_KEY = '@mu_weather/update_check_v1';
/** Do not hit the Releases API more than once every six hours on its own. */
const AUTO_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

export const CURRENT_VERSION: string = appJson.expo.version;
export const PACKAGE_NAME: string = appJson.expo.android.package;

async function readLastCheck(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(CHECK_STAMP_KEY);
    if (!raw) return 0;
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const at = (parsed as { at?: unknown }).at;
      if (typeof at === 'number' && Number.isFinite(at)) return at;
    }
    return 0;
  } catch {
    return 0;
  }
}

async function writeLastCheck(at: number): Promise<void> {
  try {
    await AsyncStorage.setItem(CHECK_STAMP_KEY, JSON.stringify({ at }));
  } catch {
    // Non-critical: the worst case is one extra request.
  }
}

export interface AppUpdateState {
  status: UpdateStatus;
  currentVersion: string;
  /** Manual check, ignores the throttle. */
  check: () => Promise<void>;
  /** Downloads and opens the system installer for the available update. */
  install: () => Promise<void>;
}

export function useAppUpdate(autoCheck: boolean): AppUpdateState {
  const [status, setStatus] = useState<UpdateStatus>({ kind: 'idle' });
  const running = useRef(false);

  const runCheck = useCallback(async (respectThrottle: boolean) => {
    if (running.current) return;
    running.current = true;
    setStatus({ kind: 'checking' });
    try {
      if (respectThrottle) {
        const last = await readLastCheck();
        if (Date.now() - last < AUTO_CHECK_INTERVAL_MS) {
          // Recently checked and nothing changed in between: stay quiet rather
          // than flashing a spinner on every launch.
          setStatus({ kind: 'idle' });
          return;
        }
      }
      const result = await fetchLatestRelease();
      const at = Date.now();
      void writeLastCheck(at);
      if (!result.ok) {
        setStatus({ kind: 'error', reason: result.reason });
        return;
      }
      setStatus(
        isNewerVersion(result.info.version, CURRENT_VERSION)
          ? { kind: 'available', info: result.info }
          : { kind: 'current', checkedAt: at },
      );
    } finally {
      running.current = false;
    }
  }, []);

  const check = useCallback(() => runCheck(false), [runCheck]);

  const install = useCallback(async () => {
    if (status.kind !== 'available') return;
    const info = status.info;
    setStatus({ kind: 'downloading', info, progress: 0 });
    const result = await downloadAndInstall(info, (progress) => {
      const ratio =
        progress.total > 0 ? Math.min(1, progress.received / progress.total) : 0;
      setStatus({ kind: 'downloading', info, progress: ratio });
    });
    if (!result.ok) {
      setStatus({
        kind: 'error',
        // Anything that is not the install-permission case is reported as a
        // download failure; the row then offers the release page as a fallback.
        reason: result.reason === 'permission' ? 'permission' : 'download',
      });
      return;
    }
    // The installer is now in front of the user; keep the offer visible so a
    // cancelled install can be retried.
    setStatus({ kind: 'available', info });
  }, [status]);

  useEffect(() => {
    if (autoCheck) void runCheck(true);
  }, [autoCheck, runCheck]);

  return { status, currentVersion: CURRENT_VERSION, check, install };
}
