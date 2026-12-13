import { NOT_FOR_ME_LABEL } from '../notForMe';
import type { ScoredTitle } from '../engine';
import type { Profile } from '../recommend/profile';
import { EMPTY_INTENT } from '../search/intent';
import type { AppSettings } from '../db/repo';
import { selectAndExplain, type AiPick } from './assistant';
import { phoneAiReady, phoneAiStatus, phoneSelect } from './phone';
import { claudeKey } from './which';

/** What you did with a title during this Quick pick session (the AI uses it to narrow down). */
export interface PickNote {
  title: string;
  genres: string[];
  action: 'passed' | 'not-for-me' | 'saved';
  reasons?: string[];
}

export const ASSIST_PICKS = 3;

/** The request sent to the AI: what tonight's choices so far say, in plain words. */
export function pickAssistMessage(notes: PickNote[], opts: { maxMins?: number | null; tv: boolean; together: boolean }): string {
  const line = (n: PickNote) =>
    `${n.title}${n.genres.length ? ` (${n.genres.slice(0, 3).join('/')})` : ''}${n.reasons?.length ? `: ${n.reasons.map((r) => NOT_FOR_ME_LABEL[r] ?? r).join(', ')}` : ''}`;
  const passed = notes.filter((n) => n.action === 'passed').slice(-8).map(line);
  const no = notes.filter((n) => n.action === 'not-for-me').slice(-6).map(line);
  const saved = notes.filter((n) => n.action === 'saved').slice(-4).map(line);
  return [
    `Choose the ${ASSIST_PICKS} ${opts.tv ? 'TV shows' : 'movies'} they are most likely to start watching tonight${opts.together ? ', watching together with others' : ''}${opts.maxMins ? (opts.tv ? `, episodes under ${opts.maxMins} minutes` : `, under ${opts.maxMins} minutes`) : ''}.`,
    passed.length ? `Tonight they skipped: ${passed.join('; ')}.` : '',
    no.length ? `They said "not for me" to: ${no.join('; ')}.` : '',
    saved.length ? `They saved for later (liked the look of): ${saved.join('; ')}.` : '',
    passed.length || no.length ? 'Steer away from what they skipped; pick something clearly different where the skips share a pattern.' : '',
    'Each reason: why this one fits them tonight.',
  ]
    .filter(Boolean)
    .join(' ');
}

export type AssistResult = { intro: string; picks: AiPick[] } | { unavailable: string };

/** Ask the phone's AI (or, without one, Claude with the saved key) to choose from the next titles in the queue. */
export async function narrowDown(
  candidates: ScoredTitle[],
  profile: Profile,
  settings: AppSettings,
  message: string,
  onStatus: (s: string) => void,
  opts: { auto?: boolean } = {},
): Promise<AssistResult> {
  if (!settings.aiEnabled) return { unavailable: 'The AI assistant is off. Turn it on in Profile › AI Assistant.' };
  const intent = { ...EMPTY_INTENT, count: ASSIST_PICKS };
  // Your Anthropic key (Claude) first when one is saved; the phone's own AI otherwise, or if Claude fails.
  // The automatic re-sort after skips only uses Claude when that is switched on (it costs money); the free phone AI may still do it.
  const key = opts.auto && !settings.aiAutoSort ? null : await claudeKey(settings);
  let claudeError = '';
  if (key) {
    try {
      onStatus('Claude is choosing…');
      const r = await selectAndExplain(key, settings.aiModel, message, intent, candidates, profile);
      return { intro: r.intro, picks: r.picks };
    } catch (e) {
      claudeError = (e as Error).message;
    }
  }
  const st = await phoneAiStatus();
  // In the background, never start the phone AI's one-time setup or wait for it.
  if (opts.auto && st !== 'available' && st !== 'unavailable') return { unavailable: 'The phone’s AI isn’t ready yet.' };
  if (st !== 'unavailable') {
    if (st !== 'available') onStatus('Getting your phone’s AI ready (one time)…');
    if (await phoneAiReady()) {
      onStatus('Your phone’s AI is choosing…');
      const r = await phoneSelect(message, intent, candidates, profile);
      return { intro: r.intro, picks: r.picks };
    }
  }
  if (claudeError) return { unavailable: `Claude couldn’t answer (${claudeError}).` };
  return { unavailable: 'No AI is ready: this phone’s built-in AI isn’t available and no Anthropic key is saved (Settings › API Keys).' };
}
