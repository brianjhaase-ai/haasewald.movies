import { ASPECTS, ASPECT_BY_KEY, extractFeatures, suggestTags } from '../recommend/features';
import { NOT_FOR_ME_GROUPS } from '../notForMe';
import { buildProfile } from '../recommend/profile';
import type { TitleDetail, UserTitle } from '../types';


const detail = (over: Partial<TitleDetail>): TitleDetail =>
  ({ mediaType: 'movie', id: 1, title: 'X', year: 2015, genres: [], keywords: [], directors: [], creators: [], writers: [], cast: [], originCountries: [], originalLanguage: 'en', runtime: 100, ...over }) as unknown as TitleDetail;

describe('reasons', () => {
  it('has unique aspect keys', () => {
    expect(new Set(ASPECTS.map((a) => a.key)).size).toBe(ASPECTS.length);
  });

  it('every "Not for me" reason is a real taste tag', () => {
    for (const g of NOT_FOR_ME_GROUPS) for (const i of g.items) expect(ASPECT_BY_KEY[i.key]).toBeDefined();
  });

  it('spots the new traits on unseen titles', () => {
    const f = extractFeatures(detail({ genres: [{ id: 27, name: 'Horror' }, { id: 16, name: 'Animation' }], keywords: [{ id: 1, name: 'superhero' }], originalLanguage: 'ko', year: 1975 }));
    expect(f['aspect:scary']).toBeGreaterThan(0);
    expect(f['aspect:animated']).toBe(1);
    expect(f['aspect:superhero']).toBeGreaterThan(0);
    expect(f['aspect:subtitles']).toBeGreaterThan(0);
    expect(f['aspect:old']).toBeGreaterThan(0);
  });

  it('suggests the new tags from what you write', () => {
    const s = suggestTags('Boring, too much swearing and the characters were unlikeable');
    expect(s).toEqual(expect.arrayContaining(['boring', 'swearing', 'flat-characters']));
    expect(suggestTags('Great characters and the soundtrack was amazing')).toEqual(expect.arrayContaining(['great-characters', 'great-music']));
  });

  it('keeps sci-fi and fantasy apart', () => {
    const sf = extractFeatures(detail({ genres: [{ id: 878, name: 'Science Fiction' }], keywords: [{ id: 2, name: 'time travel' }] }));
    expect(sf['aspect:scifi']).toBeGreaterThan(0);
    expect(sf['aspect:fantasy']).toBeUndefined();
    const fa = extractFeatures(detail({ genres: [{ id: 14, name: 'Fantasy' }], keywords: [{ id: 3, name: 'dragon' }] }));
    expect(fa['aspect:fantasy']).toBeGreaterThan(0);
    expect(fa['aspect:scifi']).toBeUndefined();
    const old = { mediaType: 'movie', id: 2, title: 'Y', notInterested: true, tags: ['fantasy-scifi'] } as UserTitle;
    const p = buildProfile([{ user: old, features: { 'genre:Fantasy': 1 } }]);
    expect(p.features['aspect:scifi'].learned).toBeLessThan(0);
    expect(p.features['aspect:fantasy'].learned).toBeLessThan(0);
  });

  it('a "Not for me" with reasons teaches those traits', () => {
    const u = { mediaType: 'movie', id: 1, title: 'X', notInterested: true, tags: ['scary', 'sexual'] } as UserTitle;
    const p = buildProfile([{ user: u, features: { 'genre:Horror': 1, 'aspect:scary': 0.8 } }]);
    expect(p.features['aspect:scary'].learned).toBeLessThan(0);
    expect(p.features['aspect:sexual'].learned).toBeLessThan(0);
  });
});
