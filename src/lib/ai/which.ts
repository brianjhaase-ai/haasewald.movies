import type { AppSettings } from '../db/repo';
import { getSecret } from '../secrets';

/**
 * The Anthropic key to use, or null when the phone's own AI should answer: AI is off, no key is
 * saved, or you chose the phone's AI in Settings. With a key, Claude answers everywhere the app
 * uses AI (Ask, Help me choose, the taste review).
 */
export async function claudeKey(settings: Pick<AppSettings, 'aiEnabled' | 'aiProvider'>): Promise<string | null> {
  if (!settings.aiEnabled || settings.aiProvider === 'phone') return null;
  return (await getSecret('anthropic').catch(() => null)) || null;
}
