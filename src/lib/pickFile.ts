import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

/** Let the person choose a text file (backup .json, ratings .csv) and return its text; null if they cancel. */
export async function pickTextFile(types: string[]): Promise<string | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.length) return null;
  return new File(res.assets[0].uri).text();
}
