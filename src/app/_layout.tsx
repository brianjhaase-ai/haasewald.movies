import { IS_WEB } from '@/lib/platform';
import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider, router, useRootNavigationState } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { Text } from '@/ui/Text';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { runAutoBackup } from '@/lib/backupIo';
import { getDb, pruneCache } from '@/lib/db';
import { getSettings } from '@/lib/db/repo';
import { backfillFeatures, warmPick } from '@/lib/engine';
import { adoptDefaultKeys, publishDefaultKeys } from '@/lib/household/defaultKeys';
import { startHouseholdAutoSync } from '@/lib/household/syncIo';
import { startLetterboxdAutoSync } from '@/lib/letterboxdIo';
import { getSecret } from '@/lib/secrets';
import { F, FONT_FILES } from '@/ui/fonts';
import { C, T } from '@/ui/theme';
import { UpdatePrompt } from '@/ui/UpdatePrompt';

SplashScreen.preventAutoHideAsync().catch(() => {});

const navTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: C.bg, card: C.bg, text: C.text, border: C.border, primary: C.accent },
};

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const setupShown = useRef(false);
  // Opened from an invite link on the web (…/?code=…): keep the code for the setup screen.
  const inviteCode = useRef<string | null>(typeof window !== 'undefined' && IS_WEB ? new URLSearchParams(window.location.search).get('code') : null);
  const [fatal, setFatal] = useState<string | null>(null);
  const navState = useRootNavigationState();
  const [fontsLoaded, fontError] = useFonts(FONT_FILES);
  const fontsReady = fontsLoaded || !!fontError; // never block the app on fonts

  // Navigate only once the root navigator is mounted.
  useEffect(() => {
    if (ready && needsSetup && navState?.key && !setupShown.current) {
      setupShown.current = true;
      router.push({ pathname: '/setup', params: inviteCode.current ? { code: inviteCode.current } : {} });
    }
  }, [ready, needsSetup, navState?.key]);

  useEffect(() => {
    (async () => {
      try {
        await getDb();
        const [settings, existingKey] = await Promise.all([getSettings(), getSecret('tmdb')]);
        // New phone in the family: take the shared keys instead of asking for them.
        const tmdbKey = existingKey || (await Promise.race([adoptDefaultKeys(), new Promise<boolean>((r) => setTimeout(() => r(false), 8000))]));
        setReady(true);
        if (!tmdbKey || !settings.onboarded) {
          setNeedsSetup(true);
        } else {
          // Housekeeping waits a few seconds so the first screen gets the phone's full attention.
          setTimeout(() => {
            pruneCache().catch(() => {});
            backfillFeatures().catch(() => {});
            startHouseholdAutoSync();
            startLetterboxdAutoSync();
            publishDefaultKeys().catch(() => {});
            runAutoBackup().catch(() => {});
          }, 4000);
          // Then get Pick for tonight ready, once Home has had its turn.
          setTimeout(() => warmPick().catch(() => {}), 12000);
          AppState.addEventListener('change', (st) => {
            if (st === 'active') runAutoBackup().catch(() => {});
          });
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
  if (!ready || !fontsReady) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  return (
    <SafeAreaProvider>
      <ThemeProvider value={navTheme}>
        <StatusBar style="light" />
        <UpdatePrompt />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: C.bg },
            headerTintColor: C.text,
            headerTitleStyle: { fontFamily: F.bold },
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
          <Stack.Screen name="episodes/[id]/[season]" options={{ title: 'Episodes' }} />
          <Stack.Screen name="settings/household" options={{ title: 'Household' }} />
          <Stack.Screen name="settings/import" options={{ title: 'Import Ratings' }} />
          <Stack.Screen name="join" options={{ headerShown: false }} />
          <Stack.Screen name="stats" options={{ title: 'Family Stats' }} />
          <Stack.Screen name="leaving" options={{ title: 'Leaving Soon' }} />
          <Stack.Screen name="pick" options={{ title: 'Pick for Tonight' }} />
          {/* Ask has its own header with a back arrow. (It was a hidden tab, but Expo Router 58 sends hidden tabs back to Home.) */}
          <Stack.Screen name="assistant" options={{ headerShown: false }} />
          <Stack.Screen name="poll" options={{ title: 'Movie Night Poll' }} />
          <Stack.Screen name="new" options={{ title: 'New on Your Services' }} />
          <Stack.Screen name="quickrate" options={{ title: 'Mark What You’ve Seen' }} />
        </Stack>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
