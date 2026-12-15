/** Browser version: values live in this browser's own storage (localStorage), on this device only. */
const PREFIX = 'ff_';
function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
export async function kvGet(key: string): Promise<string | null> {
  return store()?.getItem(PREFIX + key) ?? null;
}
export async function kvSet(key: string, value: string): Promise<void> {
  store()?.setItem(PREFIX + key, value);
}
export async function kvDelete(key: string): Promise<void> {
  store()?.removeItem(PREFIX + key);
}
