import React from 'react';
import { FlatList, View } from 'react-native';
import { Text } from '@/ui/Text';
import { newOnYourServices } from '@/lib/newOnServices';
import { Empty, ErrorBox, Loading, TitleListItem } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { C, S, T } from '@/ui/theme';

/** Everything that arrived on your services this week, best matches first. */
export default function NewOnServicesScreen() {
  const q = useAsync(newOnYourServices, [], ['subscriptions', 'restore']);
  const d = q.data;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {q.loading && !d ? <Loading label="Checking what’s new on your services…" /> : null}
      {q.error && !d ? <ErrorBox error={q.error} onRetry={q.reload} /> : null}
      {d ? (
        <FlatList
          data={d.items}
          keyExtractor={(t) => t.key}
          ListHeaderComponent={
            <Text style={[T.small, { paddingHorizontal: S.pad, paddingVertical: 10 }]}>
              {d.source === 'reports' ? 'Added to your services in the last 7 days, best matches first.' : 'New on your services since last week, best matches first.'}
            </Text>
          }
          renderItem={({ item }) => (
            <TitleListItem t={item} footer={d.services[item.key] ? <Text style={[T.small, { color: C.accent, marginTop: 6 }]}>New on {d.services[item.key]}</Text> : undefined} />
          )}
          ListEmptyComponent={
            <Empty
              icon="sparkles-outline"
              title={d.waiting ? 'Check back next week' : 'Nothing new for you this week'}
              body={d.waiting ? 'The app just took its first look at your services. Next week it can tell you what’s new.' : 'Nothing that arrived this week matches your services and taste. You’ll see new arrivals here as they come.'}
            />
          }
        />
      ) : null}
    </View>
  );
}
