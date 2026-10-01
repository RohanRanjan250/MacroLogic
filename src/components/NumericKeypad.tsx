import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Spacing, FontSize, BorderRadius, ColorPalette } from '../theme';
import { useThemeColors } from '../themeContext';

interface Props {
  onPress: (digit: string) => void;
  onDelete: () => void;
  onClear: () => void;
}

export default function NumericKeypad({ onPress, onDelete, onClear }: Props) {
  const Colors = useThemeColors();
  const styles = useMemo(() => makeStyles(Colors), [Colors]);

  const renderKey = (label: string, value: string = label, isAction = false) => (
    <TouchableOpacity
      style={[styles.key, isAction && styles.keyAction]}
      onPress={() => {
        if (value === 'del') onDelete();
        else if (value === 'clear') onClear();
        else onPress(value);
      }}
    >
      <Text style={[styles.keyText, isAction && styles.keyTextAction]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        {renderKey('1')}
        {renderKey('2')}
        {renderKey('3')}
      </View>
      <View style={styles.row}>
        {renderKey('4')}
        {renderKey('5')}
        {renderKey('6')}
      </View>
      <View style={styles.row}>
        {renderKey('7')}
        {renderKey('8')}
        {renderKey('9')}
      </View>
      <View style={styles.row}>
        {renderKey('C', 'clear', true)}
        {renderKey('0')}
        {renderKey('⌫', 'del', true)}
      </View>
    </View>
  );
}

const makeStyles = (Colors: ColorPalette) => StyleSheet.create({
  container: {
    padding: Spacing.md,
    backgroundColor: Colors.surfaceElevated,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingBottom: 40, // safe area padding
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  key: {
    flex: 1,
    height: 56,
    backgroundColor: Colors.surfaceLight,
    borderRadius: BorderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  keyAction: {
    backgroundColor: Colors.accentDim,
  },
  keyText: {
    color: Colors.text,
    fontSize: FontSize.xl,
    fontWeight: '800',
  },
  keyTextAction: {
    color: Colors.accent,
  },
});
