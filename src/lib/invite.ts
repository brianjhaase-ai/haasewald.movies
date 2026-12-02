/** Invitations to install Double Feature on someone else's phone. */
export const DOWNLOAD_URL = 'https://github.com/brianjhaase-ai/haasewald.movies/releases/latest/download/double-feature.apk';
export const RELEASES_URL = 'https://github.com/brianjhaase-ai/haasewald.movies/releases/latest';

export function inviteMessage(fromName?: string, toName?: string): string {
  const hi = toName?.trim() ? `Hi ${toName.trim()}! ` : '';
  const from = fromName?.trim() ? ` – ${fromName.trim()}` : '';
  return [
    `${hi}I'm using Double Feature to find movies and shows on our streaming services. Get it for your Android phone:`,
    '',
    DOWNLOAD_URL,
    '',
    'Tap the link, then open the downloaded file and tap Install (if your phone asks, allow installs from your browser).',
    'On first launch it asks for a free TMDB key (themoviedb.org → Settings → API) and which services you have.' + from,
  ].join('\n');
}
