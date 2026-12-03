import { formatCode, joinLink } from './household/model';

/** Invitations to install Family Feature on someone else's phone. */
export const DOWNLOAD_URL = 'https://github.com/brianjhaase-ai/haasewald.movies/releases/latest/download/family-feature.apk';
export const RELEASES_URL = 'https://github.com/brianjhaase-ai/haasewald.movies/releases/latest';

export function inviteMessage(fromName?: string, toName?: string, householdCode?: string): string {
  const hi = toName?.trim() ? `Hi ${toName.trim()}! ` : '';
  const lines = householdCode
    ? [`${hi}Join me on Family Feature, our movie app. Tap to install and join:`, joinLink(householdCode), '', `(Household code: ${formatCode(householdCode)})`]
    : [`${hi}Join me on Family Feature, our movie app. Install it here:`, DOWNLOAD_URL];
  if (fromName?.trim()) lines.push('', `– ${fromName.trim()}`);
  return lines.join('\n');
}
