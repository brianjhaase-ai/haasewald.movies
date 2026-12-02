import React from 'react';
import { ScrollView } from 'react-native';
import { KeyRow, KeysExplainer } from '@/ui/KeysEditor';
import { C, S } from '@/ui/theme';

export default function Keys() {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <KeysExplainer />
      <KeyRow name="tmdb" />
      <KeyRow name="omdb" />
      <KeyRow name="anthropic" />
      <KeyRow name="rapidapi" />
    </ScrollView>
  );
}
