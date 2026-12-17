/**
 * Download-and-install half of the self-update.
 *
 * Everything here is Android-specific and goes through the system installer:
 * the app never installs anything silently. If the device has not allowed
 * "install unknown apps" for MU Weather, the call fails and we offer to open
 * that settings screen instead of leaving the person with a dead button.
 */
import * as IntentLauncher from 'expo-intent-launcher';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { UPDATE_FILE_NAME, type UpdateInfo } from './appUpdate';

/** `Intent.FLAG_GRANT_READ_URI_PERMISSION` - the installer must be able to read our file. */
const FLAG_GRANT_READ_URI_PERMISSION = 1;
const APK_MIME = 'application/vnd.android.package-archive';

export type InstallResult =
  | { ok: true }
  | { ok: false; reason: 'unsupported' | 'download' | 'permission' | 'failed' };

export type DownloadResult =
  | { ok: true; uri: string }
  | { ok: false; reason: 'unsupported' | 'download' | 'permission' };

export interface InstallProgress {
  received: number;
  total: number;
}

/**
 * Downloads the update APK to the cache and stops there, so the UI can offer an
 * explicit "Install" step. The system installer is opened only by
 * `installDownloaded`, and it always shows Android's own confirmation.
 *
 * The APK is removed on the next launch by the OS cache policy, and is only
 * written after the download reports success, so a half-file is never handed
 * to the installer.
 */
export async function downloadUpdate(
  info: UpdateInfo,
  onProgress?: (progress: InstallProgress) => void,
): Promise<DownloadResult> {
  if (Platform.OS !== 'android') return { ok: false, reason: 'unsupported' };
  if (!info.asset) return { ok: false, reason: 'download' };

  const target = `${FileSystem.cacheDirectory ?? ''}${UPDATE_FILE_NAME}`;
  if (!FileSystem.cacheDirectory) return { ok: false, reason: 'download' };

  try {
    // Remove a previous attempt first: downloadAsync refuses to overwrite in
    // some file-system versions, and a stale APK must never be installed.
    try {
      await FileSystem.deleteAsync(target, { idempotent: true });
    } catch {
      // Nothing to delete.
    }

    const download = FileSystem.createDownloadResumable(
      info.asset.url,
      target,
      {},
      (progress) => {
        onProgress?.({
          received: progress.totalBytesWritten,
          total: progress.totalBytesExpectedToWrite,
        });
      },
    );
    const result = await download.downloadAsync();
    if (!result || !result.uri) return { ok: false, reason: 'download' };
    return { ok: true, uri: result.uri };
  } catch {
    return { ok: false, reason: 'download' };
  }
}

/** Opens the Android installer for an already-downloaded APK. */
export async function installDownloaded(uri: string): Promise<InstallResult> {
  if (Platform.OS !== 'android') return { ok: false, reason: 'unsupported' };
  try {
    const contentUri = await FileSystem.getContentUriAsync(uri);
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: contentUri,
      type: APK_MIME,
      flags: FLAG_GRANT_READ_URI_PERMISSION,
    });
    return { ok: true };
  } catch {
    // The usual cause is the "install unknown apps" switch being off, which
    // surfaces as a SecurityException from the installer.
    return { ok: false, reason: 'permission' };
  }
}

/** Convenience for callers that want the old one-shot behaviour. */
export async function downloadAndInstall(
  info: UpdateInfo,
  onProgress?: (progress: InstallProgress) => void,
): Promise<InstallResult> {
  const downloaded = await downloadUpdate(info, onProgress);
  if (!downloaded.ok) return downloaded;
  return installDownloaded(downloaded.uri);
}

/** Opens the system screen that lets this app install packages. */
export async function openInstallPermissionSettings(packageName: string): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    await IntentLauncher.startActivityAsync('android.settings.MANAGE_UNKNOWN_APP_SOURCES', {
      data: `package:${packageName}`,
    });
    return true;
  } catch {
    try {
      await IntentLauncher.startActivityAsync('android.settings.SETTINGS');
      return true;
    } catch {
      return false;
    }
  }
}
