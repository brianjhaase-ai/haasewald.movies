import React from 'react';
import { ScrollView } from 'react-native';
import { ServicesEditor } from '@/ui/ServicesEditor';
import { C, S } from '@/ui/theme';

export default function Services() {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <ServicesEditor />
    </ScrollView>
  );
}
