jest.mock('@/lib/services', () => ({}));
jest.mock('../services', () => ({}));
jest.mock('../db', () => ({ sqliteCache: { get: jest.fn(), set: jest.fn() } }));
jest.mock('../db/repo', () => ({}));

// eslint-disable-next-line import/first
import { languageOk } from '../engine';

describe('English only', () => {
  const on = { settings: { englishOnly: true } } as Parameters<typeof languageOk>[0];
  const off = { settings: { englishOnly: false } } as Parameters<typeof languageOk>[0];
  it('keeps English and unknown-language titles when on', () => {
    expect(languageOk(on, { originalLanguage: 'en' })).toBe(true);
    expect(languageOk(on, { originalLanguage: null })).toBe(true);
    expect(languageOk(on, { originalLanguage: 'ko' })).toBe(false);
  });
  it('keeps everything when off', () => {
    expect(languageOk(off, { originalLanguage: 'ko' })).toBe(true);
  });
});
