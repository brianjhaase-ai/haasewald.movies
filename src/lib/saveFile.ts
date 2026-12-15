import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Save text as a file and offer it to the phone's share sheet (Drive, email, Files…). */
export async function saveTextFile(name: string, text: string, mimeType: string): Promise<string> {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(text);
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: 'Save your backup' });
  return file.uri;
}
