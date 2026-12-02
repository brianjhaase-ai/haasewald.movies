import type { AvailabilityClass } from '@/lib/types';

export const C = {
  bg: '#09090D',
  surface: '#121219',
  card: '#1A1A24',
  cardHi: '#232331',
  border: '#2A2A38',
  text: '#F3F1EC',
  textDim: '#B7B4C2',
  muted: '#9794A6', // brighter for readable secondary text on the dark background
  accent: '#E5B454', // marquee gold
  accentDim: '#8C6A2A',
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
