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

// Monochrome — black/white/gray as the brand, color reserved for the
// semantic success/danger/warning states only (no purple anywhere).
export const darkColors: ColorPalette = {
  bg: '#000000',
  surface: '#0D0D0D',
  surfaceLight: '#141414',
  surfaceElevated: '#1A1A1A',
  cardFill: 'rgba(255, 255, 255, 0.045)',
  cardBorder: 'rgba(255, 255, 255, 0.08)',
  cardBorderTop: 'rgba(255, 255, 255, 0.12)',

  // On black, the "accent" is light — near-white, so it actually stands out.
  accent: '#F4F4F5',
  accentLight: '#FFFFFF',
  accentDim: 'rgba(244, 244, 245, 0.1)',
  accentGlow: 'rgba(244, 244, 245, 0.25)',
  accentSecondary: '#A1A1AA',

  success: '#22C55E',
  successDim: 'rgba(34, 197, 94, 0.12)',
  danger: '#F87171',
  dangerDim: 'rgba(248, 113, 113, 0.12)',
  warning: '#FBBF24',
  warningDim: 'rgba(251, 191, 36, 0.12)',

  text: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',

  border: 'rgba(255, 255, 255, 0.1)',
  borderLight: 'rgba(255, 255, 255, 0.15)',
  glass: 'rgba(13, 13, 13, 0.85)',
  glassBorder: 'rgba(255, 255, 255, 0.18)',
};

export const lightColors: ColorPalette = {
  // Page bg is a soft neutral gray, NOT pure white — cards (cardFill, pure
  // white) need something to visibly float above, or every card vanishes
  // into the page with only a hairline to notice it by.
  bg: '#F4F4F5',
  surface: '#FFFFFF',
  surfaceLight: '#ECECEE',
  surfaceElevated: '#E4E4E7',
  cardFill: '#FFFFFF',
  cardBorder: 'rgba(24, 24, 27, 0.07)',
  cardBorderTop: 'rgba(255, 255, 255, 0.8)',

  // On white, the "accent" is dark — near-black, so it reads as the brand color.
  accent: '#18181B',
  accentLight: '#3F3F46',
  accentDim: 'rgba(24, 24, 27, 0.06)',
  accentGlow: 'rgba(24, 24, 27, 0.18)',
  accentSecondary: '#52525B',

  success: '#16A34A',
  successDim: 'rgba(22, 163, 74, 0.08)',
  danger: '#DC2626',
  dangerDim: 'rgba(220, 38, 38, 0.08)',
  warning: '#D97706',
  warningDim: 'rgba(217, 119, 6, 0.08)',

  text: '#18181B',
  textSecondary: '#52525B',
  textMuted: '#A1A1AA',

  border: 'rgba(24, 24, 27, 0.08)',
  borderLight: 'rgba(24, 24, 27, 0.1)',
  glass: 'rgba(255, 255, 255, 0.92)',
  glassBorder: 'rgba(24, 24, 27, 0.14)',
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
// Monochrome, so these DO need light/dark variants — a dark-gray-to-black
// gradient (right for pills on a white page) would nearly vanish against a
// black page, and vice versa. Access via useTheme().gradients.
export interface GradientSet {
  heroGlow: readonly [string, string, string];
  cardSheen: readonly [string, string];
  accent: readonly [string, string];
  peacock: readonly [string, string];
}

export const darkGradients: GradientSet = {
  heroGlow: ['rgba(244, 244, 245, 0.30)', 'rgba(161, 161, 170, 0.08)', 'rgba(0, 0, 0, 0)'],
  cardSheen: ['rgba(244, 244, 245, 0.10)', 'rgba(161, 161, 170, 0.03)'],
  accent: ['#FFFFFF', '#D4D4D8'],
  peacock: ['#E4E4E7', '#A1A1AA'],
};

export const lightGradients: GradientSet = {
  heroGlow: ['rgba(24, 24, 27, 0.18)', 'rgba(82, 82, 91, 0.06)', 'rgba(0, 0, 0, 0)'],
  cardSheen: ['rgba(24, 24, 27, 0.08)', 'rgba(82, 82, 91, 0.02)'],
  accent: ['#52525B', '#18181B'],
  peacock: ['#3F3F46', '#18181B'],
};
