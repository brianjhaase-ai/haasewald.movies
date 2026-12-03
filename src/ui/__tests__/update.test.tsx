import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

const info = { version: '0.2.0', notes: 'Better things', apkUrl: 'https://x/a.apk', apkName: 'a.apk', sizeBytes: 37000000, pageUrl: '', publishedAt: '' };
const mockCheckNow = jest.fn();
const mockDownloadAndInstall = jest.fn(async (_info: unknown) => {});
jest.mock('@/lib/updatesIo', () => ({
  checkNow: () => mockCheckNow(),
  currentVersion: () => '0.1.1',
  downloadAndInstall: (i: unknown) => mockDownloadAndInstall(i),
}));

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

describe('in-app update prompt', () => {
  test('asks when a newer version exists, and Update now starts the download', async () => {
    mockCheckNow.mockResolvedValue(info);
    const { UpdatePrompt } = require('@/ui/UpdatePrompt');
    await render(<UpdatePrompt firstCheckDelayMs={0} />);
    expect(await screen.findByText('Update available')).toBeTruthy();
    expect(screen.getByText(/Version 0.2.0 is ready \(you have 0.1.1\)/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Update now'));
    await waitFor(() => expect(mockDownloadAndInstall).toHaveBeenCalledWith(info));
  });

  test('stays quiet when up to date or offline', async () => {
    mockCheckNow.mockResolvedValueOnce(null);
    const { UpdatePrompt } = require('@/ui/UpdatePrompt');
    await render(<UpdatePrompt firstCheckDelayMs={0} />);
    await settle();
    expect(screen.queryByText('Update available')).toBeNull();
    mockCheckNow.mockRejectedValueOnce(new Error('offline'));
    await render(<UpdatePrompt firstCheckDelayMs={0} />);
    await settle();
    expect(screen.queryByText('Update available')).toBeNull();
  });

  test('Later dismisses it', async () => {
    mockCheckNow.mockResolvedValue(info);
    const { UpdatePrompt } = require('@/ui/UpdatePrompt');
    await render(<UpdatePrompt firstCheckDelayMs={0} />);
    await fireEvent.press(await screen.findByText('Later'));
    await waitFor(() => expect(screen.queryByText('Update available')).toBeNull());
  });
});
