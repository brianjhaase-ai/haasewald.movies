jest.mock('../../../modules/on-device-ai', () => ({ OnDeviceAi: null }));
jest.mock('../secrets', () => ({ getSecret: jest.fn(async () => null) }));

/* eslint-disable import/first */
import { limitsSummary, profileSummary } from '../ai/assistant';
import { pickAssistMessage } from '../ai/pickAssist';
import { buildProfile } from '../recommend/profile';
import type { UserTitle } from '../types';

describe('AI help with tonight’s pick', () => {
  it('tells the AI what was skipped tonight and why', () => {
    const msg = pickAssistMessage(
      [
        { title: 'Frozen', genres: ['Animation', 'Family'], action: 'not-for-me', reasons: ['kids', 'animated'] },
        { title: 'Notting Hill', genres: ['Romance'], action: 'passed' },
        { title: 'Heat', genres: ['Crime'], action: 'saved' },
      ],
      { short: true, tv: false, together: false },
    );
    expect(msg).toContain('3 movies');
    expect(msg).toContain('under 2 hours');
    expect(msg).toContain('Frozen (Animation/Family): Made for kids, Animated');
    expect(msg).toContain('Tonight they skipped: Notting Hill (Romance)');
    expect(msg).toContain('Heat');
  });

  it('works with nothing skipped yet', () => {
    expect(pickAssistMessage([], { short: false, tv: true, together: true })).toMatch(/^Choose the 3 TV shows .* together/);
  });

  it('gives the AI the never-show list and the ratings you lean to', () => {
    const r = (id: number, rating: number, rated: string) => ({ user: { mediaType: 'movie', id, title: `T${id}`, rating } as UserTitle, features: { 'genre:Drama': 1, [`rated:${rated}`]: 0.5 } });
    const p = buildProfile([r(1, 9, 'r'), r(2, 9, 'r'), r(3, 2, 'g')], [{ feature: 'aspect:kids', weight: -0.8 }]);
    const s = limitsSummary(p);
    expect(s).toContain('Never show them: Made for kids');
    expect(s).toContain('lean to: Rated R / TV-MA');
    expect(s).toContain('avoid: Rated G / TV-G');
    expect(profileSummary(p)).toContain(s);
  });
});
