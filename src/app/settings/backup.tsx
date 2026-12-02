import React, { useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import { Text } from '@/ui/Text';
import { exportBackupAndShare, pickAndRestore } from '@/lib/backupIo';
import { backfillFeatures } from '@/lib/engine';
import { Button, Card, SectionTitle } from '@/ui/components';
import { C, S, T } from '@/ui/theme';

export default function Backup() {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const doExport = async () => {
    setBusy('export');
    setMsg(null);
    try {
      await exportBackupAndShare();
      setMsg('Backup created. Save it somewhere safe (Google Drive, email to yourself…).');
    } catch (e) {
      setMsg(`Export failed: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  const doRestore = (mode: 'replace' | 'merge') => {
    Alert.alert(
      mode === 'replace' ? 'Replace all data?' : 'Merge backup?',
      mode === 'replace' ? 'Your current ratings, lists and settings will be replaced by the backup.' : 'Backup entries are added; where both have the same title, the backup wins.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Choose file',
          onPress: async () => {
            setBusy(mode);
            setMsg(null);
            try {
              const counts = await pickAndRestore(mode);
              if (counts) {
                setMsg(`Restored: ${Object.entries(counts).map(([k, v]) => `${v} ${k.replace('_', ' ')}`).join(', ')}. Rebuilding your profile in the background…`);
                backfillFeatures(200).catch(() => {});
              }
            } catch (e) {
              setMsg(`Restore failed: ${(e as Error).message}`);
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 60 }}>
      <Text style={T.body}>
        Everything personal lives only on this phone. App updates keep it, but uninstalling (or installing an APK signed with a different key) erases it. Export a backup now and then.
      </Text>
      <SectionTitle>Export</SectionTitle>
      <Card>
        <Text style={T.small}>Includes: services, settings, ratings, feedback, notes, watchlist, history, saved searches, profile overrides. Excludes API keys and cached data.</Text>
        <Button label="Export backup" icon="share-outline" onPress={doExport} loading={busy === 'export'} style={{ marginTop: 12 }} />
      </Card>
      <SectionTitle>Restore</SectionTitle>
      <Card>
        <Button label="Merge from backup" kind="secondary" icon="git-merge-outline" onPress={() => doRestore('merge')} loading={busy === 'merge'} />
        <Button label="Replace with backup" kind="danger" icon="cloud-download-outline" onPress={() => doRestore('replace')} loading={busy === 'replace'} style={{ marginTop: 10 }} />
        <Text style={[T.small, { marginTop: 10 }]}>API keys are not in backups. Re-enter them in Settings → API Keys on a new phone.</Text>
      </Card>
      {msg ? <Text style={[T.body, { marginTop: 16, color: C.text }]}>{msg}</Text> : null}
    </ScrollView>
  );
}
