/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#000000',
    background: '#ffffff',
    backgroundElement: '#F0F0F3',
    backgroundSelected: '#E0E1E6',
    textSecondary: '#60646C',
  },
  dark: {
    text: '#ffffff',
    background: '#000000',
    backgroundElement: '#212225',
    backgroundSelected: '#2E3135',
    textSecondary: '#B0B4BA',
  },
} as const;

// Intensité des cases du calendrier Historique : 4 niveaux de vert
// selon le nombre de convives (présents + invités) sur la journée.
// Chaque niveau définit fond ET texte pour garantir le contraste
// en mode clair comme en mode sombre.
export const CalendarDayLevels = {
  light: [
    { bg: '#FFFFFF', fg: '#24352B' }, // aucun repas — neutre
    { bg: '#DFF0E6', fg: '#1F4A33' }, // peu de monde
    { bg: '#8FCFA9', fg: '#14301F' }, // monde moyen
    { bg: '#2F7D4F', fg: '#FFFFFF' }, // beaucoup de monde
  ],
  dark: [
    { bg: '#232826', fg: '#E6EBE7' }, // aucun repas — neutre
    { bg: '#1E3A2B', fg: '#CFE8D8' }, // peu de monde
    { bg: '#2C5C40', fg: '#DFF0E4' }, // monde moyen
    { bg: '#4C9A6E', fg: '#0E2418' }, // beaucoup de monde
  ],
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
