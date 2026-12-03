import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { checkBackupVersion, exportData, importData, validateBackup } from './backup';
import { getDb } from './db';
import { getSettings, invalidateSettingsCache, updateSettings } from './db/repo';
import { MIGRATIONS } from './db/schema';
import { emitChange } from './events';

async function backupJson(): Promise<string> {
  const db = await getDb();
  return JSON.stringify(await exportData(db as never, MIGRATIONS.length), null, 1);
}

export async function exportBackupAndShare(): Promise<string> {
  const name = `family-feature-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(await backupJson());
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save your backup' });
  }
  return file.uri;
}

export async function pickAndRestore(mode: 'replace' | 'merge'): Promise<Record<string, number> | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.length) return null;
  const file = new File(res.assets[0].uri);
  const text = await file.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  const backup = validateBackup(json);
  checkBackupVersion(backup, MIGRATIONS.length);
  const db = await getDb();
  const counts = await importData(db as never, backup, mode);
  invalidateSettingsCache();
  emitChange('restore');
  return counts;
}

// ---------------- Automatic daily backup ----------------

const AUTO_PREFIX = 'family-feature-auto-backup-';
const KEEP = 3;
const DAY_MS = 24 * 3600_000;

/** Ask which folder to keep the daily backup in (e.g. Download), then back up right away. */
export async function chooseAutoBackupFolder(): Promise<void> {
  const dir = await Directory.pickDirectoryAsync();
  await updateSettings({ autoBackup: { dir: dir.uri, dirName: dir.name || 'the folder you chose', last: null, error: null } });
  await runAutoBackup(true);
}

export async function turnOffAutoBackup(): Promise<void> {
  await updateSettings({ autoBackup: null });
}

/**
 * Write the backup file into the chosen folder (replacing yesterday's), at most once a day unless
 * forced. The folder is outside the app, so the file survives uninstalling.
 */
export async function runAutoBackup(force = false): Promise<void> {
  const ab = (await getSettings()).autoBackup;
  if (!ab) return;
  if (!force && ab.last && Date.now() - Date.parse(ab.last) < DAY_MS) return;
  try {
    // A new dated file each time (overwriting files in a picked folder isn't reliable on Android),
    // then only the newest few are kept.
    const dir = new Directory(ab.dir);
    const name = `${AUTO_PREFIX}${new Date().toISOString().slice(0, 10)}.json`;
    const today = dir.list().find((f): f is File => f instanceof File && f.name === name);
    if (today) today.delete();
    const file = dir.createFile(name, 'application/json');
    await file.write(await backupJson());
    const old = dir
      .list()
      .filter((f): f is File => f instanceof File && f.name.startsWith(AUTO_PREFIX))
      .sort((a, b) => b.name.localeCompare(a.name))
      .slice(KEEP);
    for (const f of old) {
      try {
        f.delete();
      } catch {
        // leave it
      }
    }
    await updateSettings({ autoBackup: { ...ab, last: new Date().toISOString(), error: null } });
  } catch (e) {
    await updateSettings({ autoBackup: { ...ab, error: `Couldn’t write the backup (${(e as Error).message}). Choose the folder again.` } });
  }
}
