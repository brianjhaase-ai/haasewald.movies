import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Text } from './Text';
import { testAnthropicKey } from '@/lib/ai/assistant';
import { getSettings } from '@/lib/db/repo';
import { IS_WEB } from '@/lib/platform';
import { SECRET_INFO, getSecret, maskSecret, setSecret, type SecretName } from '@/lib/secrets';
import { omdb, tmdb } from '@/lib/services';
import { Button, Card, Input } from './components';
import { useAsync } from './hooks';
import { C, T } from './theme';

async function test(name: SecretName, value: string): Promise<string> {
  switch (name) {
    case 'tmdb':
      await tmdb.testKey(value);
      return 'TMDB key works.';
    case 'omdb':
      await omdb.testKey(value);
      return 'OMDb key works.';
    case 'anthropic': {
      const s = await getSettings();
      await testAnthropicKey(value, s.aiModel);
      return 'Anthropic key works.';
    }
    default:
      return 'Saved (this key is checked the first time it is used).';
  }
}

export function KeyRow({ name }: { name: SecretName }) {
  const info = SECRET_INFO[name];
  const cur = useAsync(() => getSecret(name), [name], ['keys']);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async () => {
    const v = value.trim();
    if (!v) return;
    setBusy(true);
    setMsg(null);
    try {
      const text = await test(name, v);
      await setSecret(name, v);
      setValue('');
      setMsg({ ok: true, text });
    } catch (e) {
      setMsg({ ok: false, text: `${(e as Error).message}. Not saved.` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={[T.h3, { flex: 1 }]}>{info.label}</Text>
        {info.required ? <Text style={[T.small, { color: C.accent }]}>Required</Text> : <Text style={T.small}>Optional</Text>}
      </View>
      <Text style={[T.small, { marginTop: 4 }]}>{info.help}</Text>
      <Pressable onPress={() => Linking.openURL(info.url)}>
        <Text style={[T.small, { color: C.accent, marginTop: 4 }]}>Get a key ›</Text>
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
        <Ionicons name={cur.data ? 'lock-closed' : 'lock-open-outline'} size={14} color={cur.data ? C.ok : C.muted} />
        <Text style={[T.small, { marginLeft: 6, flex: 1 }]}>Current: {maskSecret(cur.data ?? null)}</Text>
        {cur.data ? (
          <Pressable onPress={() => setSecret(name, null).then(() => setMsg({ ok: true, text: 'Removed.' }))} hitSlop={8}>
            <Text style={{ color: C.danger, fontSize: 13, fontWeight: '600' }}>Remove</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
        <Input value={value} onChangeText={setValue} placeholder={cur.data ? 'Paste a new key to replace' : 'Paste key'} autoCapitalize="none" autoCorrect={false} secureTextEntry style={{ flex: 1 }} />
        <Button label="Save" onPress={save} loading={busy} disabled={!value.trim()} />
      </View>
      {msg ? <Text style={[T.small, { marginTop: 6, color: msg.ok ? C.ok : C.danger }]}>{msg.text}</Text> : null}
    </Card>
  );
}

export function KeysExplainer() {
  return (
    <Text style={[T.small, { marginBottom: 12 }]}>
      Keys are stored {IS_WEB ? 'in this browser, on this device only' : 'encrypted on this phone (Android Keystore via SecureStore)'}. They are never included in backups or the app’s source code, and each key is only sent to its own service over HTTPS. Anyone with root access to your unlocked phone could extract them, so set spending limits on paid keys.
    </Text>
  );
}
