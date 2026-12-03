import React from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { Text } from '@/ui/Text';
import { imageUrl } from '@/lib/api/tmdb';
import { leavingLabel, leavingSoon, daysLeft, LEAVING_DAYS } from '@/lib/leavingSoon';
import { Empty, ErrorBox, Loading, openTitle } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { C, S, T } from '@/ui/theme';

/** Watchlist titles leaving your services in the next 30 days, soonest first. */
export default function LeavingSoonScreen() {
  const q = useAsync(leavingSoon, [], ['user', 'subscriptions', 'keys', 'restore']);
  const d = q.data;
  if (q.loading && !d) return <Loading label="Checking what’s leaving your services…" />;
  if (q.error && !d) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!d) return null;
  if (!d.available) {
    return (
      <Empty
        icon="time-outline"
        title="Needs the Streaming Availability key"
        body="Leaving dates come from the Streaming Availability service. Add its key in Profile › API Keys and this list fills in by itself."
      />
    );
  }
  return (
    <FlatList
      style={{ flex: 1, backgroundColor: C.bg }}
      data={d.items}
      keyExtractor={(t) => t.key}
      ListHeaderComponent={<Text style={[T.small, { paddingHorizontal: S.pad, paddingVertical: 10 }]}>{`On your watchlist and leaving your services in the next ${LEAVING_DAYS} days.`}</Text>}
      renderItem={({ item }) => {
        const urgent = daysLeft(item.leavesAt) <= 7;
        return (
          <Pressable onPress={() => openTitle(item.mediaType, item.id)} style={({ pressed }) => [{ flexDirection: 'row', paddingHorizontal: S.pad, paddingVertical: 10, gap: 12, alignItems: 'center' }, pressed && { backgroundColor: C.cardHi }]}>
            <Image source={{ uri: imageUrl(item.posterPath, 'w185') }} style={{ width: 54, height: 81, borderRadius: 6, backgroundColor: C.card }} contentFit="cover" />
            <View style={{ flex: 1 }}>
              <Text style={T.h3} numberOfLines={2}>
                {item.title}
              </Text>
              <Text style={[T.small, { color: urgent ? C.warn : C.accent, marginTop: 4 }]}>{leavingLabel(item)}</Text>
            </View>
          </Pressable>
        );
      }}
      ListEmptyComponent={<Empty icon="checkmark-circle-outline" title="Nothing leaving soon" body="None of your watchlist titles are leaving your services in the next 30 days." />}
    />
  );
}
