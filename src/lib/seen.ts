import type { UserTitle } from './types';

/** You've seen a title if you marked it watched, rated it, or gave it a thumbs up/down. */
export function isSeen(u: UserTitle | null | undefined): boolean {
  return !!u && (!!u.watched || u.rating != null || (u.thumb ?? 0) !== 0);
}
