import * as SecureStore from 'expo-secure-store';
import { emitChange } from './events';

/**
 * API keys live in the Android Keystore-backed secure store, never in SQLite,
 * never in backups, never in the repository.
 */
export type SecretName = 'tmdb' | 'omdb' | 'anthropic' | 'rapidapi';

export const SECRET_INFO: Record<SecretName, { label: string; required: boolean; help: string; url: string }> = {
  tmdb: {
    label: 'TMDB API key or Read Access Token',
    required: true,
    help: 'Required. Free. Powers all movie/TV data and streaming availability (JustWatch data).',
    url: 'https://www.themoviedb.org/settings/api',
  },
  omdb: {
    label: 'OMDb API key',
    required: false,
    help: 'Optional. Free (1,000 lookups/day). Adds IMDb ratings and enables IMDb filters.',
    url: 'https://www.omdbapi.com/apikey.aspx',
  },
  anthropic: {
    label: 'Anthropic API key',
    required: false,
    help: 'Optional. Pay-as-you-go. Powers the AI Assistant. Set a spend limit in the Claude Console.',
    url: 'https://platform.claude.com/settings/keys',
  },
  rapidapi: {
    label: 'RapidAPI key (Streaming Availability)',
    required: false,
    help: 'Optional. Free tier 100/day. Adds a second availability source and direct app links on title pages.',
    url: 'https://rapidapi.com/movie-of-the-night-movie-of-the-night-default/api/streaming-availability',
  },
};

const mem: Partial<Record<SecretName, string | null>> = {};
const storeKey = (n: SecretName) => `apikey_${n}`;

export async function getSecret(name: SecretName): Promise<string | null> {
  if (name in mem) return mem[name] ?? null;
  const v = await SecureStore.getItemAsync(storeKey(name));
  mem[name] = v;
  return v;
}

export async function setSecret(name: SecretName, value: string | null): Promise<void> {
  const v = value?.trim() || null;
  if (v) await SecureStore.setItemAsync(storeKey(name), v);
  else await SecureStore.deleteItemAsync(storeKey(name));
  mem[name] = v;
  emitChange('keys');
}

export function maskSecret(v: string | null): string {
  if (!v) return 'Not set';
  return v.length <= 8 ? '••••' : `${v.slice(0, 4)}••••${v.slice(-4)}`;
}
