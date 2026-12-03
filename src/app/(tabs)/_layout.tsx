import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { F } from '@/ui/fonts';
import { C } from '@/ui/theme';

type Icon = React.ComponentProps<typeof Ionicons>['name'];

const tab = (title: string, icon: Icon, iconActive: Icon) => ({
  title,
  tabBarIcon: ({ color, focused }: { color: unknown; focused: boolean }) => (
    <Ionicons name={focused ? iconActive : icon} size={22} color={String(color)} />
  ),
});

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.accent,
        tabBarInactiveTintColor: C.muted,
        tabBarStyle: { backgroundColor: '#0D0D13', borderTopColor: C.border },
        tabBarLabelStyle: { fontSize: 10.5, fontFamily: F.semibold },
        sceneStyle: { backgroundColor: C.bg },
      }}
    >
      <Tabs.Screen name="index" options={tab('Home', 'home-outline', 'home')} />
      <Tabs.Screen name="search" options={tab('Search', 'search-outline', 'search')} />
      {/* Assistant opens from Home ("Ask for something specific"); it has no tab of its own. */}
      <Tabs.Screen name="assistant" options={{ href: null, title: 'Assistant' }} />
      <Tabs.Screen name="watchlist" options={tab('Watchlist', 'bookmark-outline', 'bookmark')} />
      <Tabs.Screen name="library" options={tab('Diary', 'book-outline', 'book')} />
      <Tabs.Screen name="settings" options={tab('Profile', 'person-circle-outline', 'person-circle')} />
    </Tabs>
  );
}
