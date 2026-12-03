import React from 'react';
import { Text as RNText, StyleSheet, type TextProps } from 'react-native';
import { familyForWeight } from './fonts';

/**
 * App-wide Text: picks the Inter file matching the requested fontWeight (custom fonts on
 * Android need one family per weight). An explicit fontFamily (e.g. the display serif) wins.
 */
export function Text({ style, ...rest }: TextProps) {
  const flat = StyleSheet.flatten(style) ?? {};
  if (flat.fontFamily) return <RNText {...rest} style={style} />;
  return <RNText {...rest} style={[style, { fontFamily: familyForWeight(flat.fontWeight as string | undefined), fontWeight: 'normal' }]} />;
}
