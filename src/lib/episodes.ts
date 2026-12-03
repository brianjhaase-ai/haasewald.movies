import type { SeasonSummary } from './types';

export interface Progress {
  seen: number;
  total: number;
  next: { season: number; episode: number } | null;
}

/**
 * Progress through a show from season episode counts (specials, season 0, are left out).
 * "Next" is the first unseen episode after the furthest one you've watched, or the very first
 * unseen episode if you haven't started.
 */
export function showProgress(seasons: SeasonSummary[] | undefined, seen: Set<string>): Progress {
  const regular = (seasons ?? []).filter((s) => s.seasonNumber > 0 && s.episodeCount > 0).sort((a, b) => a.seasonNumber - b.seasonNumber);
  const all: { season: number; episode: number }[] = [];
  for (const s of regular) for (let e = 1; e <= s.episodeCount; e++) all.push({ season: s.seasonNumber, episode: e });
  let lastSeen = -1;
  let count = 0;
  all.forEach((x, i) => {
    if (seen.has(`${x.season}:${x.episode}`)) {
      count++;
      lastSeen = i;
    }
  });
  const after = all.slice(lastSeen + 1).find((x) => !seen.has(`${x.season}:${x.episode}`));
  const next = after ?? all.find((x) => !seen.has(`${x.season}:${x.episode}`)) ?? null;
  return { seen: count, total: all.length, next };
}

export const epLabel = (season: number, episode: number) => `S${season} E${episode}`;
