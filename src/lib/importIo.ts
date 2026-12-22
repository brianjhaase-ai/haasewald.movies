import { pickTextFile } from './pickFile';
import { batchChanges } from './events';
import { getAllUserTitles, getPersonRatings, getSettings, setPersonRating, upsertUserTitle } from './db/repo';
import { keyOf, mapLimit, rememberFeatures } from './engine';
import { parseImport, pickBestMatch, type ImportRow, type ParsedImport } from './importRatings';
import { tmdb } from './services';
import type { TitleSummary } from './types';

export interface ImportProgress {
  done: number;
  total: number;
}

export interface ImportResult {
  parsed: ParsedImport;
  imported: number;
  alreadyHad: number;
  notFound: string[];
}

export async function pickImportFile(): Promise<ParsedImport | null> {
  const text = await pickTextFile(['text/csv', 'text/comma-separated-values', 'text/plain', '*/*']);
  return text === null ? null : parseImport(text);
}

async function match(row: ImportRow): Promise<TitleSummary | null> {
  if (row.imdbId) return tmdb.findByImdbId(row.imdbId).catch(() => null);
  const r = await tmdb.search(row.title, row.mediaType ?? 'movie').catch(() => null);
  return r ? (pickBestMatch(r.results, row.title, row.year) ?? null) : null;
}

/**
 * Import rows. Never overwrites something you've already rated in this app; seen/watchlist
 * flags are only added, not removed.
 */
export function runImport(parsed: ParsedImport, onProgress: (p: ImportProgress) => void, personId?: number): Promise<ImportResult> {
  return batchChanges(() => importRows(parsed, onProgress, personId));
}

async function importRows(parsed: ParsedImport, onProgress: (p: ImportProgress) => void, personId?: number): Promise<ImportResult> {
  const [existing, settings, personAll] = await Promise.all([getAllUserTitles(), getSettings(), personId != null ? getPersonRatings() : Promise.resolve([])]);
  const have = new Map(existing.map((u) => [keyOf(u), u]));
  const theirs = new Map(personAll.filter((r) => r.personId === personId).map((r) => [keyOf(r), r]));
  let imported = 0;
  let alreadyHad = 0;
  let done = 0;
  const notFound: string[] = [];
  await mapLimit(parsed.rows, 4, async (row) => {
    try {
      const hit = await match(row);
      if (!hit) {
        notFound.push(row.year ? `${row.title} (${row.year})` : row.title);
        return;
      }
      if (personId != null) {
        // Someone added on this phone: only ratings can be kept for them.
        if (row.rating == null || parsed.kind === 'reviews') return;
        if (theirs.get(keyOf(hit))?.rating != null) {
          alreadyHad++;
          return;
        }
        const { detail: d } = await tmdb.detail(hit.mediaType, hit.id, settings.availability.region);
        await rememberFeatures(d);
        await setPersonRating(personId, hit.mediaType, hit.id, d.title, row.rating, 0);
        imported++;
        return;
      }
      const cur = have.get(keyOf(hit));
      const isReview = parsed.kind === 'reviews';
      const wantsRating = (parsed.kind === 'ratings' || isReview) && row.rating != null && cur?.rating == null;
      // A review becomes the private note; an existing note keeps its text and gets the review added once.
      const curNote = cur?.notes?.trim() ?? '';
      const note = isReview && row.note && !curNote.includes(row.note) ? (curNote ? `${curNote}\n\n${row.note}` : row.note) : undefined;
      if (isReview && !note && !wantsRating && cur?.watched) {
        alreadyHad++;
        return;
      }
      if (cur && !isReview && ((parsed.kind === 'ratings' && row.rating != null && cur.rating != null) || (parsed.kind === 'watched' && cur.watched) || (parsed.kind === 'watchlist' && (cur.watchlist || cur.watched)))) {
        alreadyHad++;
        return;
      }
      const { detail } = await tmdb.detail(hit.mediaType, hit.id, settings.availability.region);
      await rememberFeatures(detail);
      await upsertUserTitle(hit.mediaType, hit.id, {
        title: detail.title,
        posterPath: detail.posterPath,
        year: detail.year,
        ...(parsed.kind === 'watchlist' ? { watchlist: true } : { watched: true, watchlist: false }),
        ...(wantsRating ? { rating: row.rating } : {}),
        ...(note ? { notes: note } : {}),
        ...(row.date && parsed.kind !== 'watchlist' && !cur?.watchedAt ? { watchedAt: new Date(row.date).toString() === 'Invalid Date' ? undefined : new Date(row.date).toISOString() } : {}),
      });
      imported++;
    } catch {
      notFound.push(row.title);
    } finally {
      done++;
      onProgress({ done, total: parsed.rows.length });
    }
  });
  return { parsed, imported, alreadyHad, notFound };
}
