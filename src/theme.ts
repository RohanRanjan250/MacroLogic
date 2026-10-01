export interface ColorPalette {
  bg: string;
  surface: string;
  surfaceLight: string;
  surfaceElevated: string;
  cardFill: string;
  cardBorder: string;
  cardBorderTop: string;

  accent: string;
  accentLight: string;
  accentDim: string;
  accentGlow: string;
  accentSecondary: string;

  success: string;
  successDim: string;
  danger: string;
  dangerDim: string;
  warning: string;
  warningDim: string;

  text: string;
  textSecondary: string;
  textMuted: string;

  border: string;
  borderLight: string;
  glass: string;
  glassBorder: string;
}

export const darkColors: ColorPalette = {
  bg: '#000000',
  surface: '#0D0D0D',
  surfaceLight: '#141414',
  surfaceElevated: '#1A1A1A',
  cardFill: 'rgba(255, 255, 255, 0.045)',
  cardBorder: 'rgba(255, 255, 255, 0.08)',
  cardBorderTop: 'rgba(255, 255, 255, 0.12)',

  accent: '#A855F7',
  accentLight: '#C084FC',
  accentDim: 'rgba(168, 85, 247, 0.12)',
  accentGlow: 'rgba(168, 85, 247, 0.30)',
  accentSecondary: '#6366F1',

  success: '#22C55E',
  successDim: 'rgba(34, 197, 94, 0.12)',
  danger: '#F87171',
  dangerDim: 'rgba(248, 113, 113, 0.12)',
  warning: '#FBBF24',
  warningDim: 'rgba(251, 191, 36, 0.12)',

  text: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',

  border: 'rgba(168, 85, 247, 0.1)',
  borderLight: 'rgba(168, 85, 247, 0.15)',
  glass: 'rgba(13, 13, 13, 0.85)',
  glassBorder: 'rgba(168, 85, 247, 0.2)',
};

// Clean white aesthetic — same purple/violet accent family (just deepened
// slightly for contrast on white), soft neutral-gray surfaces and hairlines
// instead of the dark theme's white-wash-on-black trick.
export const lightColors: ColorPalette = {
  // Page bg is a soft lavender-gray, NOT pure white — cards (cardFill, pure
  // white) need something to visibly float above, or every card vanishes
  // into the page with only an 8%-opacity hairline to notice it by.
  bg: '#F3F1F9',
  surface: '#FFFFFF',
  surfaceLight: '#ECE9F5',
  surfaceElevated: '#E3DFF2',
  cardFill: '#FFFFFF',
  cardBorder: 'rgba(20, 16, 32, 0.06)',
  cardBorderTop: 'rgba(255, 255, 255, 0.8)',

  accent: '#7C3AED',
  accentLight: '#9333EA',
  accentDim: 'rgba(124, 58, 237, 0.08)',
  accentGlow: 'rgba(124, 58, 237, 0.25)',
  accentSecondary: '#4F46E5',

  success: '#16A34A',
  successDim: 'rgba(22, 163, 74, 0.08)',
  danger: '#DC2626',
  dangerDim: 'rgba(220, 38, 38, 0.08)',
  warning: '#D97706',
  warningDim: 'rgba(217, 119, 6, 0.08)',

  text: '#15131C',
  textSecondary: '#5B5569',
  textMuted: '#9793A3',

  border: 'rgba(20, 16, 32, 0.08)',
  borderLight: 'rgba(20, 16, 32, 0.1)',
  glass: 'rgba(255, 255, 255, 0.92)',
  glassBorder: 'rgba(124, 58, 237, 0.16)',
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

export const FontSize = {
  xs: 11,
  sm: 13,
  md: 15,
  lg: 18,
  xl: 22,
  xxl: 28,
  hero: 42,
};

export const BorderRadius = {
  sm: 8,
  md: 14,
  lg: 18,
  xl: 24,
  full: 999,
};

// Gradient stops for expo-linear-gradient / react-native-svg's <LinearGradient>.
// Self-contained saturated colors on their own surfaces (pills, rings, chart
// bars, the profile banner) — these read fine against either bg, so they
// don't need light/dark variants.
export const Gradients = {
  heroGlow: ['rgba(168, 85, 247, 0.35)', 'rgba(99, 102, 241, 0.08)', 'rgba(0, 0, 0, 0)'] as const,
  cardSheen: ['rgba(168, 85, 247, 0.14)', 'rgba(99, 102, 241, 0.03)'] as const,
  accent: ['#C084FC', '#A855F7', '#6366F1'] as const,
  peacock: ['#0D9488', '#6366F1', '#A855F7'] as const,
};
