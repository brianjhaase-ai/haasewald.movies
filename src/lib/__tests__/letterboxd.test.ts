import { feedUrl, normalizeUsername, parseFeed, shouldApplyRating, starsToTen } from '../letterboxd';

const feed = `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:letterboxd="https://letterboxd.com" xmlns:tmdb="https://themoviedb.org">
<channel>
<title>Letterboxd - Buddy</title>
<item>
  <title>Wind River, 2017 - ★★★★½</title>
  <letterboxd:watchedDate>2026-12-18</letterboxd:watchedDate>
  <letterboxd:rewatch>No</letterboxd:rewatch>
  <letterboxd:filmTitle>Wind River</letterboxd:filmTitle>
  <letterboxd:filmYear>2017</letterboxd:filmYear>
  <letterboxd:memberRating>4.5</letterboxd:memberRating>
  <tmdb:movieId>395834</tmdb:movieId>
  <description><![CDATA[<p>Great.</p>]]></description>
</item>
<item>
  <title>Tom &amp; Jerry, 2021</title>
  <letterboxd:watchedDate>2026-12-17</letterboxd:watchedDate>
  <letterboxd:filmTitle><![CDATA[Tom & Jerry]]></letterboxd:filmTitle>
  <letterboxd:filmYear>2021</letterboxd:filmYear>
  <tmdb:movieId>587807</tmdb:movieId>
</item>
<item>
  <title>Wind River, 2017 - ★★</title>
  <letterboxd:watchedDate>2025-01-01</letterboxd:watchedDate>
  <letterboxd:filmTitle>Wind River</letterboxd:filmTitle>
  <letterboxd:filmYear>2017</letterboxd:filmYear>
  <letterboxd:memberRating>2.0</letterboxd:memberRating>
  <tmdb:movieId>395834</tmdb:movieId>
</item>
<item>
  <title>My favourite westerns</title>
  <description>A list</description>
</item>
<item>
  <title>Half star</title>
  <letterboxd:filmTitle>Bad Movie</letterboxd:filmTitle>
  <letterboxd:memberRating>0.5</letterboxd:memberRating>
  <tmdb:movieId>12</tmdb:movieId>
</item>
</channel></rss>`;

describe('Letterboxd feed', () => {
  test('films with ratings, unrated logs, newest entry wins, lists skipped', () => {
    const e = parseFeed(feed);
    expect(e).toEqual([
      { mediaType: 'movie', id: 395834, title: 'Wind River', year: 2017, rating: 9, watchedDate: '2026-12-18' },
      { mediaType: 'movie', id: 587807, title: 'Tom & Jerry', year: 2021, watchedDate: '2026-12-17' },
      { mediaType: 'movie', id: 12, title: 'Bad Movie', rating: 1 },
    ]);
  });
  test('empty or broken feed gives nothing', () => {
    expect(parseFeed('')).toEqual([]);
    expect(parseFeed('<html>Not found</html>')).toEqual([]);
  });
  test('stars to the 10-point scale', () => {
    expect([0.5, 1, 2.5, 3, 3.5, 4, 4.5, 5].map(starsToTen)).toEqual([1, 2, 5, 6, 7, 8, 9, 10]);
    expect(starsToTen(0)).toBeUndefined();
    expect(starsToTen(NaN)).toBeUndefined();
  });
});

describe('Letterboxd usernames', () => {
  test('plain, @, profile links; rejects junk', () => {
    expect(normalizeUsername(' Buddy_99 ')).toBe('buddy_99');
    expect(normalizeUsername('@buddy')).toBe('buddy');
    expect(normalizeUsername('https://letterboxd.com/Buddy/films/')).toBe('buddy');
    expect(normalizeUsername('letterboxd.com/buddy')).toBe('buddy');
    expect(normalizeUsername('')).toBeNull();
    expect(normalizeUsername('two words')).toBeNull();
    expect(feedUrl('buddy')).toBe('https://letterboxd.com/buddy/rss/');
  });
});

describe('when a Letterboxd rating replaces the app rating', () => {
  test('rules', () => {
    expect(shouldApplyRating(null, undefined, 8)).toBe(true); // nothing in the app yet
    expect(shouldApplyRating(8, 8, 6)).toBe(true); // changed on Letterboxd since the last sync
    expect(shouldApplyRating(7, 8, 6)).toBe(false); // changed in the app: keep it
    expect(shouldApplyRating(7, undefined, 6)).toBe(false); // rated in the app before syncing
    expect(shouldApplyRating(6, 6, 6)).toBe(false); // nothing to do
  });
});
