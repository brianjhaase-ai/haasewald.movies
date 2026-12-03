import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import { checkForUpdate, type UpdateInfo } from './updates';

export function currentVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

export function checkNow(): Promise<UpdateInfo | null> {
  return checkForUpdate(currentVersion());
}

/**
 * Download the APK into the app's cache and hand it to Android's installer.
 * Android then shows its own "Install update?" confirmation (required by the OS).
 */
export async function downloadAndInstall(info: UpdateInfo): Promise<void> {
  const target = new File(Paths.cache, info.apkName);
  if (target.exists) target.delete();
  const file = await File.downloadFileAsync(info.apkUrl, target);
  const FLAG_GRANT_READ_URI_PERMISSION = 1;
  const FLAG_ACTIVITY_NEW_TASK = 0x10000000;
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: file.contentUri,
    type: 'application/vnd.android.package-archive',
    flags: FLAG_GRANT_READ_URI_PERMISSION | FLAG_ACTIVITY_NEW_TASK,
  });
}
