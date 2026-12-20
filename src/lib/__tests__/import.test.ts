import { cleanReview, parseCsv, parseImport, pickBestMatch } from '../importRatings';

describe('CSV parsing', () => {
  test('quotes, commas and newlines inside quotes, BOM, CRLF', () => {
    const t = '﻿a,b,c\r\n"x, y","he said ""hi""","line1\nline2"\r\n\r\n1,2,3';
    expect(parseCsv(t)).toEqual([
      ['a', 'b', 'c'],
      ['x, y', 'he said "hi"', 'line1\nline2'],
      ['1', '2', '3'],
    ]);
  });
});

describe('IMDb import', () => {
  const csv = [
    'Const,Your Rating,Date Rated,Title,Original Title,URL,Title Type,IMDb Rating,Runtime (mins),Year,Genres,Num Votes,Release Date,Directors',
    'tt5362988,9,2023-01-02,Wind River,Wind River,https://www.imdb.com/title/tt5362988/,Movie,7.7,107,2017,"Crime, Drama, Mystery",300000,2017-08-04,Taylor Sheridan',
    'tt0903747,10,2022-05-01,Breaking Bad,Breaking Bad,https://x,TV Series,9.5,49,2008,Drama,2000000,2008-01-20,',
    'tt1234567,8,2022-05-01,Some Episode,Some Episode,https://x,TV Episode,8,40,2010,Drama,100,2010-01-01,',
  ].join('\n');
  test('ratings with movie/TV types; episodes skipped', () => {
    const p = parseImport(csv);
    expect(p.source).toBe('imdb');
    expect(p.kind).toBe('ratings');
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]).toMatchObject({ imdbId: 'tt5362988', title: 'Wind River', year: 2017, mediaType: 'movie', rating: 9 });
    expect(p.rows[1]).toMatchObject({ imdbId: 'tt0903747', mediaType: 'tv', rating: 10 });
  });
  test('watchlist export (no Your Rating column)', () => {
    const p = parseImport('Position,Const,Created,Modified,Description,Title,URL,Title Type\n1,tt0111161,2024-01-01,,,"The Shawshank Redemption",u,Movie');
    expect(p.kind).toBe('watchlist');
    expect(p.rows[0]).toMatchObject({ imdbId: 'tt0111161', title: 'The Shawshank Redemption' });
    expect(p.rows[0].rating).toBeUndefined();
  });
});

describe('Letterboxd import', () => {
  test('ratings: stars x2, rounded', () => {
    const p = parseImport('Date,Name,Year,Letterboxd URI,Rating\n2024-01-01,Sicario,2015,https://boxd.it/a,4.5\n2024-01-02,"Hell or High Water",2016,https://boxd.it/b,0.5');
    expect(p).toMatchObject({ source: 'letterboxd', kind: 'ratings' });
    expect(p.rows.map((r) => r.rating)).toEqual([9, 1]);
  });
  test('watched (no rating column)', () => {
    const p = parseImport('Date,Name,Year,Letterboxd URI\n2024-01-01,Heat,1995,https://boxd.it/c');
    expect(p.kind).toBe('watched');
    expect(p.rows[0]).toMatchObject({ title: 'Heat', year: 1995 });
  });
  test('unknown files are rejected clearly', () => {
    expect(() => parseImport('foo,bar\n1,2')).toThrow(/IMDb or Letterboxd/);
  });
});

describe('matching', () => {
  const cands = [
    { title: 'Heat', year: 1986 },
    { title: 'Heat', year: 1995 },
    { title: 'The Heat', year: 2013 },
  ];
  test('exact title and year win', () => {
    expect(pickBestMatch(cands, 'Heat', 1995)?.year).toBe(1995);
  });
  test('year off by one still matches; wrong title does not', () => {
    expect(pickBestMatch(cands, 'Heat', 1996)?.year).toBe(1995);
    expect(pickBestMatch([{ title: 'Other', year: 2000 }], 'Heat', 1995)).toBeUndefined();
  });
});

describe('Letterboxd reviews import', () => {
  test('reviews.csv becomes notes; blank reviews skipped; HTML cleaned', () => {
    const csv = [
      'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date',
      '2026-12-01,Wind River,2017,https://boxd.it/a,4.5,,"Loved the <i>snow</i>.<br/>Second line &amp; more.",,2026-11-30',
      '2026-12-02,Empty One,2020,https://boxd.it/b,3,,,,2026-12-02',
      '2026-12-03,No Stars,2019,https://boxd.it/c,,,"Just a note",,',
    ].join('\n');
    const p = parseImport(csv);
    expect(p.source).toBe('letterboxd');
    expect(p.kind).toBe('reviews');
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]).toMatchObject({ title: 'Wind River', year: 2017, rating: 9, date: '2026-11-30', note: 'Loved the snow.\nSecond line & more.' });
    expect(p.rows[1]).toMatchObject({ title: 'No Stars', note: 'Just a note' });
    expect(p.rows[1].rating).toBeUndefined();
  });
  test('cleanReview', () => {
    expect(cleanReview('<p>One</p><p>Two</p>')).toBe('One\n\nTwo');
    expect(cleanReview('   ')).toBeUndefined();
    expect(cleanReview(undefined)).toBeUndefined();
  });
});
