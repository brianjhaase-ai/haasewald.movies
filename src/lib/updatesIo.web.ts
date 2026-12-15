import Constants from 'expo-constants';
import type { UpdateInfo } from './updates';

export function currentVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

/** The web version updates itself when the page reloads. */
export async function checkNow(): Promise<UpdateInfo | null> {
  return null;
}

export async function downloadAndInstall(): Promise<void> {}
