let saved: string | null = 'sk-ant-test';
jest.mock('../secrets', () => ({ getSecret: jest.fn(async () => saved) }));

/* eslint-disable import/first */
import { claudeKey } from '../ai/which';

describe('Which AI answers', () => {
  beforeEach(() => {
    saved = 'sk-ant-test';
  });
  it('uses Claude whenever a key is saved and AI is on', async () => {
    expect(await claudeKey({ aiEnabled: true, aiProvider: 'claude' })).toBe('sk-ant-test');
  });
  it('uses the phone’s AI when you choose it, when AI is off, or with no key', async () => {
    expect(await claudeKey({ aiEnabled: true, aiProvider: 'phone' })).toBeNull();
    expect(await claudeKey({ aiEnabled: false, aiProvider: 'claude' })).toBeNull();
    saved = null;
    expect(await claudeKey({ aiEnabled: true, aiProvider: 'claude' })).toBeNull();
  });
});
