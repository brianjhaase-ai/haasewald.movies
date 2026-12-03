import type { AvailabilityClass } from '@/lib/types';

export const C = {
  bg: '#020A26',
  surface: '#081538',
  card: '#0D1D47',
  cardHi: '#142757',
  border: '#1C3267',
  text: '#F5F7FC',
  textDim: '#BFC8E0',
  muted: '#97A3C6', // readable secondary text on the navy background
  accent: '#F8B818', // gold from the Family Feature logo
  accentDim: '#9A6E0A',
  danger: '#EF6461',
  ok: '#3DDC97',
  info: '#59A5F5',
  warn: '#F2A541',
};

export const AVAIL_COLOR: Record<AvailabilityClass, string> = {
  included: C.ok,
  free_ads: C.info,
  channel: C.warn,
  not_subscribed: C.muted,
  rent: C.danger,
  buy: C.danger,
  unknown: C.muted,
};

export const S = {
  pad: 16,
  radius: 14,
};

export const T = {
  // Big cinematic titles use the display serif; everything else is Inter (see ui/fonts.ts).
  display: { fontSize: 34, fontFamily: 'DMSerifDisplay_400Regular', color: C.text, letterSpacing: 0.2, lineHeight: 38 },
  brand: { fontSize: 20, fontFamily: 'DMSerifDisplay_400Regular', color: C.accent, letterSpacing: 0.5 },
  h1: { fontSize: 26, fontWeight: '800' as const, color: C.text, letterSpacing: -0.4 },
  h2: { fontSize: 19, fontWeight: '700' as const, color: C.text },
  h3: { fontSize: 16, fontWeight: '700' as const, color: C.text },
  body: { fontSize: 15, color: C.textDim, lineHeight: 22 },
  small: { fontSize: 13.5, color: C.muted, lineHeight: 19 },
  label: { fontSize: 12, fontWeight: '700' as const, color: C.muted, letterSpacing: 1.2, textTransform: 'uppercase' as const },
};
