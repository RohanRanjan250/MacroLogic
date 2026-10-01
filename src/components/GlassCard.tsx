import React, { useMemo } from 'react';
import { View, StyleSheet, ViewStyle, StyleProp } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BorderRadius, Spacing, ColorPalette } from '../theme';
import { useThemeColors, useGradients } from '../themeContext';

interface Props {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  glow?: boolean;
}

export default function GlassCard({ children, style, glow }: Props) {
  const Colors = useThemeColors();
  const Gradients = useGradients();
  const styles = useMemo(() => makeStyles(Colors), [Colors]);

  if (glow) {
    return (
      <LinearGradient
        colors={Gradients.cardSheen}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.card, styles.glow, style]}
      >
        {children}
      </LinearGradient>
    );
  }
  return (
    <View style={[styles.card, style]}>
      {children}
    </View>
  );
}

const makeStyles = (Colors: ColorPalette) => StyleSheet.create({
  card: {
    backgroundColor: Colors.cardFill,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderTopColor: Colors.cardBorderTop,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    // Reads as real depth on a light background; on black it's effectively
    // invisible (shadows don't show against a background that dark), so this
    // is safe to leave on for both themes rather than branching on mode.
    shadowColor: '#15131C',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
  glow: {
    borderColor: Colors.accentGlow,
    borderTopColor: Colors.accentLight,
    shadowColor: Colors.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 6,
  },
});
