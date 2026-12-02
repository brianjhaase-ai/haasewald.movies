import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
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
        tabBarStyle: { backgroundColor: '#0D0D13', borderTopColor: C.border, height: 62, paddingTop: 6 },
        tabBarLabelStyle: { fontSize: 10.5, fontWeight: '600', marginBottom: 4 },
        sceneStyle: { backgroundColor: C.bg },
      }}
    >
      <Tabs.Screen name="index" options={tab('Home', 'home-outline', 'home')} />
      <Tabs.Screen name="search" options={tab('Search', 'search-outline', 'search')} />
      <Tabs.Screen name="assistant" options={tab('Assistant', 'sparkles-outline', 'sparkles')} />
      <Tabs.Screen name="watchlist" options={tab('Watchlist', 'bookmark-outline', 'bookmark')} />
      <Tabs.Screen name="library" options={tab('My Ratings', 'star-outline', 'star')} />
      <Tabs.Screen name="settings" options={tab('Settings', 'settings-outline', 'settings')} />
    </Tabs>
  );
}
