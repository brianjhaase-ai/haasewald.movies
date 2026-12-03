import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { getAllUserTitles, getSettings, upsertUserTitle } from './db/repo';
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
  const res = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'], copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.length) return null;
  const text = await new File(res.assets[0].uri).text();
  return parseImport(text);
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
export async function runImport(parsed: ParsedImport, onProgress: (p: ImportProgress) => void): Promise<ImportResult> {
  const [existing, settings] = await Promise.all([getAllUserTitles(), getSettings()]);
  const have = new Map(existing.map((u) => [keyOf(u), u]));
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
      const cur = have.get(keyOf(hit));
      const wantsRating = parsed.kind === 'ratings' && row.rating != null;
      if (cur && ((wantsRating && cur.rating != null) || (parsed.kind === 'watched' && cur.watched) || (parsed.kind === 'watchlist' && (cur.watchlist || cur.watched)))) {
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
