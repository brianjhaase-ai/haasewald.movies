/* Design preview: in-memory personal data with a realistic starting state. */
import { emitChange } from '../lib/events';
import { extractFeatures, type FeatureVec } from '../lib/recommend/features';
import type { FeatureOverride } from '../lib/recommend/profile';
import type { SearchCriteria } from '../lib/search/criteria';
import type { MediaType, Subscription, UserTitle } from '../lib/types';
import { DEFAULT_SETTINGS, type AppSettings, type HistoryEntry, type Person, type PersonRating, type SavedSearch, type UserTitlePatch } from '../lib/db/repo';
import { SAMPLES } from './catalog';
import { sampleDetail } from './services';

export { AI_MODELS, DEFAULT_SETTINGS, episodeKey } from '../lib/db/repo';
export type { AppSettings, HistoryEntry, Person, PersonRating, SavedSearch, UserTitlePatch } from '../lib/db/repo';

let settings: AppSettings = { ...DEFAULT_SETTINGS, onboarded: true };
let subs: Subscription[] = [
  [8, 'Netflix'], [2100, 'Amazon Prime Video with Ads'], [526, 'AMC+'], [1899, 'HBO Max'], [15, 'Hulu'], [386, 'Peacock Premium'],
  [43, 'Starz'], [73, 'Tubi TV'], [300, 'Pluto TV'], [207, 'The Roku Channel'], [538, 'Plex'],
].map(([providerId, name]) => ({ providerId: providerId as number, name: name as string, logoPath: `http://localhost:8099/img/l${providerId}.png`, isChannel: false }));
const t = (id: number, mt: MediaType = 'movie') => {
  const s = SAMPLES.find((x) => x.id === id && x.mt === mt)!;
  return { mediaType: mt, id, title: s.title, year: s.year, posterPath: `http://localhost:8099/img/p${id}.png` };
};
let users: UserTitle[] = [
  { ...t(2), rating: 9, watched: true, watchedAt: '2026-11-20T20:00:00Z', tags: ['great-acting', 'tense'], feedback: 'Loved the tension and the acting.' },
  { ...t(5), rating: 9, watched: true, watchedAt: '2026-11-02T20:00:00Z', favorite: true },
  { ...t(10), thumb: 1, watched: true, watchedAt: '2026-10-11T20:00:00Z' },
  { ...t(8), watchlist: true, watchlistAddedAt: '2026-11-28T10:00:00Z' },
  { ...t(7), watchlist: true, watchlistAddedAt: '2026-11-25T10:00:00Z' },
  { ...t(9), watchlist: true, watchlistAddedAt: '2026-11-21T10:00:00Z' },
];
let people: Person[] = [{ id: 1, name: 'Jen' }];
let personRatings: PersonRating[] = [{ personId: 1, mediaType: 'movie', id: 10, title: 'Mud', rating: 8, thumb: 1 }];
let episodes: { tvId: number; season: number; episode: number }[] = [1, 2, 3].map((e) => ({ tvId: 101, season: 1, episode: e }));
const history: HistoryEntry[] = [];

export async function getSettings() { return settings; }
export async function updateSettings(p: Partial<AppSettings>) { settings = { ...settings, ...p }; emitChange('settings'); return settings; }
export function invalidateSettingsCache() {}
export async function getSubscriptions() { return subs; }
export async function setSubscribed(s: Subscription, on: boolean) { subs = on ? [...subs, s] : subs.filter((x) => x.providerId !== s.providerId); emitChange('subscriptions'); }
export async function getUserTitle(mt: MediaType, id: number) { return users.find((u) => u.mediaType === mt && u.id === id) ?? null; }
export async function getAllUserTitles() { return users; }
export async function upsertUserTitle(mt: MediaType, id: number, patch: UserTitlePatch) {
  const cur = users.find((u) => u.mediaType === mt && u.id === id);
  const next = { ...(cur ?? { mediaType: mt, id, title: patch.title }), ...patch, mediaType: mt, id } as UserTitle;
  users = [...users.filter((u) => u !== cur), next];
  emitChange('user');
  return next;
}
export async function getHistory() { return history; }
export async function saveTitleFeatures() {}
export async function getAllTitleFeatures() {
  const m = new Map<string, { features: FeatureVec; runtime: number | null; year: number | null }>();
  for (const s of SAMPLES) {
    const d = sampleDetail(s);
    m.set(`${s.mt}:${s.id}`, { features: extractFeatures(d), runtime: d.runtime ?? null, year: d.year ?? null });
  }
  return m;
}
let overrides: FeatureOverride[] = [];
export async function getOverrides(): Promise<FeatureOverride[]> { return overrides; }
export async function setOverride(o: FeatureOverride | { feature: string; remove: true }) {
  overrides = overrides.filter((x) => x.feature !== o.feature);
  if (!('remove' in o)) overrides.push(o);
  emitChange('profile');
}
export async function getSavedSearches(): Promise<SavedSearch[]> { return [{ id: 1, name: 'Crime + Thriller · 2010–now · ≤ 120 min', criteria: { mediaType: 'movie' } as SearchCriteria, createdAt: '' }]; }
export async function saveSearch() {}
export async function deleteSavedSearch() {}
export async function getAssistantMessages<T>(): Promise<{ id: number; role: string; content: T; at: string }[]> { return []; }
export async function addAssistantMessage() {}
export async function clearAssistantMessages() {}
export async function getPeople() { return people; }
export async function addPerson(name: string) { people = [...people, { id: people.length + 1, name }]; emitChange('profile'); }
export async function renamePerson() {}
export async function removePerson() {}
export async function getPersonRatings() { return personRatings; }
export async function setPersonRating(personId: number, mediaType: MediaType, id: number, title: string, rating: number | null, thumb: -1 | 0 | 1) {
  personRatings = [...personRatings.filter((r) => !(r.personId === personId && r.id === id)), { personId, mediaType, id, title, rating, thumb }];
  emitChange('user');
}
export async function getEpisodesSeen(tvId: number) { return new Set(episodes.filter((e) => e.tvId === tvId).map((e) => `${e.season}:${e.episode}`)); }
export async function getEpisodeCounts() {
  const m = new Map<number, { count: number; lastAt: string }>();
  for (const e of episodes) m.set(e.tvId, { count: (m.get(e.tvId)?.count ?? 0) + 1, lastAt: '2026-12-01' });
  return m;
}
export async function setEpisodesSeen(tvId: number, eps: { season: number; episode: number }[], seen: boolean) {
  const drop = new Set(eps.map((e) => `${e.season}:${e.episode}`));
  episodes = episodes.filter((e) => !(e.tvId === tvId && drop.has(`${e.season}:${e.episode}`)));
  if (seen) episodes = [...episodes, ...eps.map((e) => ({ tvId, ...e }))];
  emitChange('user');
}
export async function applyRemoteMembers() {}
export async function removeRemotePeople() {}
