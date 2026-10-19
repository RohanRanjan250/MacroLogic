import React, { useMemo, useRef } from 'react';
import {
  TouchableOpacity,
  Text,
  StyleSheet,
  Animated,
  ViewStyle,
  TextStyle,
  ActivityIndicator,
} from 'react-native';
import { BorderRadius, Spacing, FontSize, ColorPalette } from '../theme';
import { useThemeColors } from '../themeContext';

interface Props {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'success' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
  icon?: React.ReactNode;
}

export default function SquircleButton({
  title, onPress, variant = 'primary', size = 'md',
  disabled, loading, style, textStyle, icon,
}: Props) {
  const Colors = useThemeColors();
  const styles = useMemo(() => makeStyles(Colors), [Colors]);
  const scale = useRef(new Animated.Value(1)).current;

  const onPressIn = () => {
    Animated.spring(scale, { toValue: 0.95, useNativeDriver: true, speed: 50 }).start();
  };
  const onPressOut = () => {
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 50 }).start();
  };

  const bgColor = {
    primary: Colors.accent,
    secondary: Colors.surfaceLight,
    danger: Colors.danger,
    success: Colors.success,
    ghost: 'transparent',
  }[variant];

  // 'primary' sits on Colors.accent, which is monochrome and flips between
  // themes (near-black in light mode, near-white in dark mode) — a fixed
  // white label works in light mode but goes invisible (white-on-white) in
  // dark mode. Colors.bg is always that gradient's correct inverse.
  const txtColor = variant === 'ghost' ? Colors.accent
    : variant === 'secondary' ? Colors.text
    : variant === 'primary' ? Colors.bg
    : '#FFFFFF';
  const borderStyle = variant === 'ghost' ? { borderWidth: 1, borderColor: Colors.accent } : {};

  const padV = { sm: 10, md: 14, lg: 18 }[size];
  const padH = { sm: 16, md: 24, lg: 32 }[size];
  const fontSize = { sm: FontSize.sm, md: FontSize.md, lg: FontSize.lg }[size];

  return (
    // alignSelf: 'stretch' guarantees this wrapper always has a definite
    // cross-axis size from its parent (e.g. full card width when centered
    // in a column) — without it, a lone percentage width on the inner
    // button below has nothing reliable to resolve against. The caller's
    // `style` (flex/width/minWidth/margin and friends) stays on the INNER
    // button only, same as before, since those values are written assuming
    // they apply directly to the button's own box model.
    <Animated.View style={{ transform: [{ scale }], alignSelf: 'stretch' }}>
      <TouchableOpacity
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        disabled={disabled || loading}
        activeOpacity={0.85}
        style={[
          styles.btn,
          { backgroundColor: bgColor, paddingVertical: padV, paddingHorizontal: padH },
          borderStyle,
          disabled && styles.disabled,
          style,
        ]}
      >
        {loading ? (
          <ActivityIndicator color={txtColor} size="small" />
        ) : (
          <>
            {icon}
            <Text style={[styles.text, { color: txtColor, fontSize }, textStyle]}>{title}</Text>
          </>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
}

const makeStyles = (Colors: ColorPalette) => StyleSheet.create({
  btn: {
    borderRadius: BorderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  text: {
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  disabled: {
    opacity: 0.5,
  },
});
