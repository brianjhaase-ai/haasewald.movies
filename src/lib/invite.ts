import { formatCode, joinLink } from './household/model';

/** Invitations to install Family Feature on someone else's phone. */
export const DOWNLOAD_URL = 'https://github.com/brianjhaase-ai/haasewald.movies/releases/latest/download/family-feature.apk';
export const RELEASES_URL = 'https://github.com/brianjhaase-ai/haasewald.movies/releases/latest';

export function inviteMessage(fromName?: string, toName?: string, householdCode?: string): string {
  const hi = toName?.trim() ? `Hi ${toName.trim()}! ` : '';
  const from = fromName?.trim() ? ` – ${fromName.trim()}` : '';
  return [
    `${hi}I'm using Family Feature to find movies and shows on our streaming services. Get it for your Android phone:`,
    '',
    DOWNLOAD_URL,
    '',
    'Tap the link, then open the downloaded file and tap Install (if your phone asks, allow installs from your browser).',
    'On first launch it asks for a free TMDB key (themoviedb.org → Settings → API) and which services you have.',
    ...(householdCode
      ? [
          '',
          'Then join our household so we share ratings, seen movies and one watchlist: tap this link on your phone',
          joinLink(householdCode),
          `or open Profile → Household & Invites → Join a household, and enter the code ${formatCode(householdCode)}`,
        ]
      : []),
  ].join('\n') + from;
}
