import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Share, View } from 'react-native';
import { Text } from '@/ui/Text';
import { addPerson, getPeople, getPersonRatings, removePerson, renamePerson } from '@/lib/db/repo';
import { inviteMessage } from '@/lib/invite';
import { Button, Card, Input, SectionTitle } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { C, S, T } from '@/ui/theme';

export default function Household() {
  const q = useAsync(async () => ({ people: await getPeople(), ratings: await getPersonRatings() }), [], ['profile', 'user', 'restore']);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [editName, setEditName] = useState('');

  const invite = async (to?: string) => {
    try {
      await Share.share({ message: inviteMessage(undefined, to), title: 'Join me on Double Feature' });
    } catch {
      // Share sheet closed or unavailable; nothing to do.
    }
  };

  const add = async () => {
    const n = name.trim();
    if (!n) return;
    await addPerson(n);
    setName('');
    Alert.alert(`Invite ${n}?`, `Send ${n} a link to install Double Feature on their own phone.`, [
      { text: 'Not now', style: 'cancel' },
      { text: 'Send invite', onPress: () => invite(n) },
    ]);
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <Text style={T.body}>
        Add someone you watch with. They can rate movies too (pick their name when rating), and Home can recommend for them or for both of you. Your own ratings and profile stay separate.
      </Text>

      <Button label="Invite someone to Double Feature" icon="paper-plane-outline" onPress={() => invite()} style={{ marginTop: 16 }} />
      <Text style={[T.small, { marginTop: 8 }]}>
        Opens your share menu (text, email, WhatsApp…) with a download link. Their app is separate: each phone keeps its own ratings and needs its own free TMDB key.
      </Text>

      <SectionTitle>People</SectionTitle>
      {q.data?.people.length === 0 && <Text style={T.small}>Nobody added yet.</Text>}
      {q.data?.people.map((p) => {
        const count = q.data!.ratings.filter((r) => r.personId === p.id).length;
        return (
          <Card key={p.id} style={{ marginBottom: 10 }}>
            {editing === p.id ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Input value={editName} onChangeText={setEditName} style={{ flex: 1 }} autoFocus />
                <Button
                  label="Save"
                  onPress={async () => {
                    if (editName.trim()) await renamePerson(p.id, editName);
                    setEditing(null);
                  }}
                />
              </View>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Ionicons name="person-circle-outline" size={28} color={C.accent} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={T.h3}>{p.name}</Text>
                  <Text style={T.small}>{count} rating{count === 1 ? '' : 's'}</Text>
                </View>
                <Pressable hitSlop={8} onPress={() => invite(p.name)} style={{ marginRight: 14 }} accessibilityRole="button" accessibilityLabel={`Invite ${p.name}`}>
                  <Ionicons name="paper-plane-outline" size={20} color={C.accent} />
                </Pressable>
                <Pressable
                  hitSlop={8}
                  onPress={() => {
                    setEditing(p.id);
                    setEditName(p.name);
                  }}
                  style={{ marginRight: 14 }}
                >
                  <Ionicons name="create-outline" size={20} color={C.textDim} />
                </Pressable>
                <Pressable
                  hitSlop={8}
                  onPress={() =>
                    Alert.alert(`Remove ${p.name}?`, `This deletes ${p.name}’s ${count} rating${count === 1 ? '' : 's'}. Your own ratings are not affected.`, [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Remove', style: 'destructive', onPress: () => removePerson(p.id) },
                    ])
                  }
                >
                  <Ionicons name="trash-outline" size={20} color={C.danger} />
                </Pressable>
              </View>
            )}
          </Card>
        );
      })}

      <SectionTitle>Add someone</SectionTitle>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Input value={name} onChangeText={setName} placeholder="Name" style={{ flex: 1 }} onSubmitEditing={add} returnKeyType="done" />
        <Button label="Add" icon="person-add-outline" onPress={add} disabled={!name.trim()} />
      </View>
      <Text style={[T.small, { marginTop: 14 }]}>
        “Both of you” on Home uses the first person listed: it favors what you both like, avoids anything either of you dislikes, and leaves out what either of you has seen.
      </Text>
    </ScrollView>
  );
}
