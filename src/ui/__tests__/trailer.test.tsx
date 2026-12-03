import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { TrailerPlayer, orderVideos, playerHtml } from '../TrailerPlayer';

const videos = [
  { key: 'clip123456', site: 'YouTube', type: 'Clip', name: 'A clip' },
  { key: 'teaser12345', site: 'YouTube', type: 'Teaser', name: 'Teaser' },
  { key: 'trailer1234', site: 'YouTube', type: 'Trailer', name: 'Official Trailer' },
  { key: 'bad key!', site: 'YouTube', type: 'Trailer', name: 'Broken' },
  { key: 'vimeo12345', site: 'Vimeo', type: 'Trailer', name: 'Elsewhere' },
];

test('trailers come first; broken and non-YouTube videos are skipped', () => {
  expect(orderVideos(videos).map((v) => v.key)).toEqual(['trailer1234', 'teaser12345', 'clip123456']);
});

test('the player page plays the chosen video with our web address as its origin', () => {
  const html = playerHtml('trailer1234');
  expect(html).toContain("videoId:'trailer1234'");
  expect(html).toContain("origin:'https://brianjhaase-ai.github.io'");
});

test('plays inside the app and switches between videos', async () => {
  await render(<TrailerPlayer title="Heat" videos={videos} visible onClose={() => {}} />);
  expect(screen.getByText('Official Trailer')).toBeTruthy();
  expect(screen.getByTestId('webview')).toBeTruthy();
  await fireEvent.press(screen.getByText('Teaser'));
  expect(screen.getAllByText('Teaser')).toHaveLength(2); // the chip and the video's name below the player
});
