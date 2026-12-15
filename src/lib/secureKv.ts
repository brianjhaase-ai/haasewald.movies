import * as SecureStore from 'expo-secure-store';

/** Small secret values (API keys, sign-in tokens). Android Keystore-backed on the phone; see secureKv.web.ts for the browser. */
export const kvGet = (key: string): Promise<string | null> => SecureStore.getItemAsync(key);
export const kvSet = (key: string, value: string): Promise<void> => SecureStore.setItemAsync(key, value);
export const kvDelete = (key: string): Promise<void> => SecureStore.deleteItemAsync(key);
