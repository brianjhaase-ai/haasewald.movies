import { DarkTheme, Stack, ThemeProvider, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getDb, pruneCache } from '@/lib/db';
import { getSettings } from '@/lib/db/repo';
import { backfillFeatures } from '@/lib/engine';
import { getSecret } from '@/lib/secrets';
import { C, T } from '@/ui/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

const navTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: C.bg, card: C.bg, text: C.text, border: C.border, primary: C.accent },
};

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        await getDb();
        const [settings, tmdbKey] = await Promise.all([getSettings(), getSecret('tmdb')]);
        setReady(true);
        if (!tmdbKey || !settings.onboarded) {
          setTimeout(() => router.push('/setup'), 0);
        } else {
          // Housekeeping in the background.
          pruneCache().catch(() => {});
          backfillFeatures().catch(() => {});
        }
      } catch (e) {
        setFatal((e as Error).message);
      } finally {
        SplashScreen.hideAsync().catch(() => {});
      }
    })();
  }, []);

  if (fatal) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, justifyContent: 'center', padding: 24 }}>
        <Text style={T.h2}>Could not open the local database</Text>
        <Text style={[T.body, { marginTop: 8 }]}>{fatal}</Text>
      </View>
    );
  }
  if (!ready) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  return (
    <SafeAreaProvider>
      <ThemeProvider value={navTheme}>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: C.bg },
            headerTintColor: C.text,
            headerTitleStyle: { fontWeight: '700' },
            contentStyle: { backgroundColor: C.bg },
            headerShadowVisible: false,
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="title/[type]/[id]" options={{ headerTransparent: true, title: '', headerTintColor: '#fff' }} />
          <Stack.Screen name="feedback/[type]/[id]" options={{ presentation: 'modal', title: 'Your take' }} />
          <Stack.Screen name="setup" options={{ title: 'Welcome', headerBackVisible: false, gestureEnabled: false }} />
          <Stack.Screen name="settings/services" options={{ title: 'Streaming Services' }} />
          <Stack.Screen name="settings/keys" options={{ title: 'API Keys' }} />
          <Stack.Screen name="settings/profile" options={{ title: 'Taste Profile' }} />
          <Stack.Screen name="settings/weights" options={{ title: 'Recommendation Weights' }} />
          <Stack.Screen name="settings/backup" options={{ title: 'Backup & Restore' }} />
          <Stack.Screen name="settings/about" options={{ title: 'About & Data Sources' }} />
          <Stack.Screen name="quickrate" options={{ title: 'Rate Some Titles' }} />
        </Stack>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
