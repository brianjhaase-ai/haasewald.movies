import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Modal, ScrollView, View } from 'react-native';
import { Text } from './Text';
import type { UpdateInfo } from '@/lib/updates';
import { checkNow, currentVersion, downloadAndInstall } from '@/lib/updatesIo';
import { Button } from './components';
import { C, T } from './theme';

const RESUME_GAP_MS = 5 * 60 * 1000; // re-check when returning to the app after 5+ minutes away

/**
 * Checks GitHub Releases every time the app is opened (cold start, or coming back after a
 * few minutes away). If a newer version exists, asks right away. Never notifies outside the app.
 */
export function UpdatePrompt({ firstCheckDelayMs = 4000 }: { firstCheckDelayMs?: number } = {}) {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [state, setState] = useState<'idle' | 'downloading' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const lastCheck = useRef(0);
  const backgroundedAt = useRef<number | null>(null);

  const check = useCallback(async () => {
    lastCheck.current = Date.now();
    try {
      const found = await checkNow();
      if (found) {
        setInfo(found);
        setState('idle');
        setError(null);
      }
    } catch {
      // Offline or GitHub unreachable: stay quiet; the About page can check manually.
    }
  }, []);

  useEffect(() => {
    // Check on open (async network call; state is set after it resolves).
    // A few seconds after opening, so it doesn't compete with the first screen.
    const first = setTimeout(() => check(), firstCheckDelayMs);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') backgroundedAt.current = Date.now();
      if (s === 'active') {
        const away = backgroundedAt.current ? Date.now() - backgroundedAt.current : 0;
        if (away >= RESUME_GAP_MS || Date.now() - lastCheck.current > 6 * 3600_000) check();
      }
    });
    return () => {
      clearTimeout(first);
      sub.remove();
    };
  }, [check, firstCheckDelayMs]);

  const update = async () => {
    if (!info) return;
    setState('downloading');
    try {
      await downloadAndInstall(info);
      setInfo(null);
      setState('idle');
    } catch (e) {
      setState('error');
      setError((e as Error).message);
    }
  };

  if (!info) return null;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => setInfo(null)}>
      <View style={{ flex: 1, backgroundColor: '#000000AA', justifyContent: 'center', padding: 24 }}>
        <View style={{ backgroundColor: C.surface, borderRadius: 18, padding: 20, borderWidth: 1, borderColor: C.border, maxHeight: '80%' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Ionicons name="arrow-up-circle" size={28} color={C.accent} />
            <Text style={[T.h2, { marginLeft: 8, flex: 1 }]}>Update available</Text>
          </View>
          <Text style={[T.body, { marginTop: 8 }]}>
            Version {info.version} is ready (you have {currentVersion()}).
            {info.sizeBytes ? ` Download size ${(info.sizeBytes / 1048576).toFixed(0)} MB.` : ''}
          </Text>
          {info.notes ? (
            <ScrollView style={{ maxHeight: 180, marginTop: 10 }}>
              <Text style={T.small}>{info.notes}</Text>
            </ScrollView>
          ) : null}
          <Text style={[T.small, { marginTop: 10 }]}>Your ratings, lists and settings are kept. Android will ask you to confirm the install.</Text>
          {state === 'downloading' && (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 14 }}>
              <ActivityIndicator color={C.accent} />
              <Text style={[T.body, { marginLeft: 10 }]}>Downloading…</Text>
            </View>
          )}
          {state === 'error' && <Text style={[T.small, { color: C.danger, marginTop: 10 }]}>Download failed: {error}</Text>}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
            <Button label="Later" kind="secondary" style={{ flex: 1 }} onPress={() => setInfo(null)} disabled={state === 'downloading'} />
            <Button label={state === 'error' ? 'Try again' : 'Update now'} icon="download-outline" style={{ flex: 1 }} onPress={update} loading={state === 'downloading'} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
