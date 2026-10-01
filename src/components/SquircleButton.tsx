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

  const txtColor = variant === 'ghost' ? Colors.accent : variant === 'secondary' ? Colors.text : '#FFFFFF';
  const borderStyle = variant === 'ghost' ? { borderWidth: 1, borderColor: Colors.accent } : {};

  const padV = { sm: 10, md: 14, lg: 18 }[size];
  const padH = { sm: 16, md: 24, lg: 32 }[size];
  const fontSize = { sm: FontSize.sm, md: FontSize.md, lg: FontSize.lg }[size];

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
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
          <ActivityIndicator color={variant === 'ghost' ? Colors.accent : '#fff'} size="small" />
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
