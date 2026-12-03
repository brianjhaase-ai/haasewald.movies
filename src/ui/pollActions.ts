import { router } from 'expo-router';
import { Alert } from 'react-native';
import { getSettings } from '@/lib/db/repo';
import { POLL_MAX } from '@/lib/household/model';
import { addToPoll } from '@/lib/household/syncIo';
import type { MediaType } from '@/lib/types';
import { useAsync } from './hooks';

/** True when this phone is in a household (polls need one). */
export function useInHousehold(): boolean {
  return !!useAsync(async () => !!(await getSettings()).household, [], ['household', 'settings', 'restore']).data;
}

/** Add a title to tonight's poll and say what happened, with a shortcut to the poll. */
export async function addToPollWithFeedback(t: { mediaType: MediaType; id: number; title: string; posterPath?: string | null; year?: number | null }) {
  try {
    const r = await addToPoll(t);
    const msg = r === 'added' ? `“${t.title}” is in tonight’s poll.` : r === 'already' ? `“${t.title}” is already in the poll.` : `The poll already has ${POLL_MAX} options.`;
    Alert.alert('Movie night poll', msg, [
      { text: 'OK', style: 'cancel' },
      { text: 'Open poll', onPress: () => router.push('/poll') },
    ]);
  } catch (e) {
    Alert.alert('Couldn’t add to the poll', (e as Error).message);
  }
}
