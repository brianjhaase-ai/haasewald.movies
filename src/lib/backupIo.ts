import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { checkBackupVersion, exportData, importData, validateBackup } from './backup';
import { getDb } from './db';
import { invalidateSettingsCache } from './db/repo';
import { MIGRATIONS } from './db/schema';
import { emitChange } from './events';

export async function exportBackupAndShare(): Promise<string> {
  const db = await getDb();
  const data = await exportData(db as never, MIGRATIONS.length);
  const name = `family-feature-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(JSON.stringify(data, null, 1));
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
