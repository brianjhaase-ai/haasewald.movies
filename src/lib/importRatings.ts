/**
 * Import ratings / watched / watchlist from IMDb or Letterboxd CSV exports.
 * Pure parsing here (unit tested); matching to TMDB and saving happen in importIo.ts.
 *
 * IMDb:       ratings.csv   → Const, Your Rating, Date Rated, Title, Title Type, Year, ...
 *             watchlist.csv → Const, Title, Title Type, Year, ... (no "Your Rating")
 * Letterboxd: ratings.csv   → Date, Name, Year, Letterboxd URI, Rating (0.5–5 stars)
 *             watched.csv   → Date, Name, Year, Letterboxd URI
 *             watchlist.csv → Date, Name, Year, Letterboxd URI
 */

export type ImportSource = 'imdb' | 'letterboxd';
export type ImportKind = 'ratings' | 'watched' | 'watchlist' | 'reviews';

export interface ImportRow {
  imdbId?: string;
  title: string;
  year?: number;
  mediaType?: 'movie' | 'tv';
  rating?: number; // 1–10
  date?: string;
  /** Review text (Letterboxd reviews.csv), kept as the title's private note. */
  note?: string;
}

/** Letterboxd review text to a plain note: tags removed, paragraphs kept, at most 4,000 characters. */
export function cleanReview(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const t = s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return t ? t.slice(0, 4000) : undefined;
}

export interface ParsedImport {
  source: ImportSource;
  kind: ImportKind;
  rows: ImportRow[];
}

/** RFC 4180-ish CSV parser (quotes, escaped quotes, commas and newlines inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

const norm = (h: string) => h.trim().toLowerCase();

function imdbMediaType(titleType: string | undefined): 'movie' | 'tv' | undefined {
  if (!titleType) return undefined;
  const t = titleType.toLowerCase();
  if (t.includes('series') || t.includes('episode') || t.includes('mini')) return 'tv';
  if (t.includes('movie') || t.includes('film') || t.includes('short') || t.includes('special')) return 'movie';
  return undefined;
}

export function parseImport(text: string): ParsedImport {
  const table = parseCsv(text);
  if (table.length < 1) throw new Error('The file is empty.');
  const header = table[0].map(norm);
  const col = (name: string) => header.indexOf(name);
  const body = table.slice(1);

  // IMDb exports always have "Const" (tt…)
  if (col('const') !== -1) {
    const iConst = col('const');
    const iRating = col('your rating');
    const iTitle = col('title');
    const iYear = col('year');
    const iType = col('title type');
    const iDate = col('date rated') !== -1 ? col('date rated') : col('created');
    const kind: ImportKind = iRating !== -1 ? 'ratings' : 'watchlist';
    const rows: ImportRow[] = [];
    for (const r of body) {
      const imdbId = r[iConst]?.trim();
      if (!imdbId || !/^tt\d+$/.test(imdbId)) continue;
      const type = imdbMediaType(r[iType]);
      if (r[iType] && /episode/i.test(r[iType])) continue; // single episodes aren't titles here
      const rating = iRating !== -1 ? parseInt(r[iRating], 10) : NaN;
      rows.push({
        imdbId,
        title: r[iTitle]?.trim() ?? imdbId,
        year: parseInt(r[iYear], 10) || undefined,
        mediaType: type,
        rating: Number.isFinite(rating) && rating >= 1 && rating <= 10 ? rating : undefined,
        date: iDate !== -1 ? r[iDate]?.trim() : undefined,
      });
    }
    return { source: 'imdb', kind, rows };
  }

  // Letterboxd exports have "Letterboxd URI" and "Name"
  if (col('letterboxd uri') !== -1 && col('name') !== -1) {
    const iName = col('name');
    const iYear = col('year');
    const iRating = col('rating');
    const iDate = col('watched date') !== -1 ? col('watched date') : col('date');
    const iReview = col('review');
    const rows: ImportRow[] = [];
    for (const r of body) {
      const title = r[iName]?.trim();
      if (!title) continue;
      const stars = iRating !== -1 ? parseFloat(r[iRating]) : NaN;
      const note = iReview !== -1 ? cleanReview(r[iReview]) : undefined;
      if (iReview !== -1 && !note) continue;
      rows.push({
        title,
        year: parseInt(r[iYear], 10) || undefined,
        mediaType: 'movie',
        rating: Number.isFinite(stars) && stars > 0 ? Math.max(1, Math.min(10, Math.round(stars * 2))) : undefined,
        date: iDate !== -1 ? r[iDate]?.trim() || undefined : undefined,
        ...(note ? { note } : {}),
      });
    }
    // Letterboxd uses separate files; guess which one from the columns present.
    const kind: ImportKind = iReview !== -1 ? 'reviews' : iRating !== -1 ? 'ratings' : 'watched';
    return { source: 'letterboxd', kind, rows };
  }

  throw new Error('This doesn’t look like an IMDb or Letterboxd export. Choose ratings.csv, watched.csv or watchlist.csv.');
}

/** Pick the best TMDB search hit for a title + year (exact title first, then year within ±1). */
export function pickBestMatch<T extends { title: string; year?: number | null; originalTitle?: string }>(
  candidates: T[],
  title: string,
  year?: number,
): T | undefined {
  const clean = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const want = clean(title);
  const yearOk = (c: T) => !year || !c.year || Math.abs(c.year - year) <= 1;
  return (
    candidates.find((c) => (clean(c.title) === want || clean(c.originalTitle ?? '') === want) && yearOk(c) && (!year || c.year === year)) ??
    candidates.find((c) => (clean(c.title) === want || clean(c.originalTitle ?? '') === want) && yearOk(c)) ??
    (year ? candidates.find((c) => yearOk(c) && c.year === year) : undefined)
  );
}
