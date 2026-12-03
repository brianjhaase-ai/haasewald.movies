import { Redirect, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { getSecret } from '@/lib/secrets';
import { useAsync } from '@/ui/hooks';

/** Opened from an invite link (haasewald://join?code=…): go to the household screen with the code filled in. */
export default function Join() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const key = useAsync(() => getSecret('tmdb'), []);
  if (key.loading) return null;
  // A brand-new install joins from the setup screen (and gets the household's keys there).
  return <Redirect href={{ pathname: key.data ? '/settings/household' : '/setup', params: code ? { code } : {} }} />;
}
