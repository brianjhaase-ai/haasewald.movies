import { Redirect, useLocalSearchParams } from 'expo-router';
import React from 'react';

/** Opened from an invite link (haasewald://join?code=…): go to the household screen with the code filled in. */
export default function Join() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  return <Redirect href={{ pathname: '/settings/household', params: code ? { code } : {} }} />;
}
