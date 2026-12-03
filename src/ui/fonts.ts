import { DMSerifDisplay_400Regular } from '@expo-google-fonts/dm-serif-display/400Regular';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter/800ExtraBold';

/** Font files loaded at startup (see app/_layout.tsx). */
export const FONT_FILES = {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  DMSerifDisplay_400Regular,
};

/** Font families. UI text uses Inter; big titles and the wordmark use DM Serif Display. */
export const F = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  extrabold: 'Inter_800ExtraBold',
  display: 'DMSerifDisplay_400Regular',
};

/** Map a fontWeight to the matching Inter file (Android needs one family per weight). */
export function familyForWeight(w: string | number | undefined): string {
  switch (String(w ?? '400')) {
    case '500':
      return F.medium;
    case '600':
      return F.semibold;
    case '700':
    case 'bold':
      return F.bold;
    case '800':
    case '900':
      return F.extrabold;
    default:
      return F.regular;
  }
}
