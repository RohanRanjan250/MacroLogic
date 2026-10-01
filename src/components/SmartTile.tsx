import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity } from 'react-native';
import { Spacing, FontSize, BorderRadius, ColorPalette } from '../theme';
import { useThemeColors } from '../themeContext';
import { FrequentFood } from '../store';
import * as Haptics from 'expo-haptics';

interface Props {
  food: FrequentFood;
  onQtyChange: (qty: number) => void;
  checked: boolean;
  qty: number;
}

export default function SmartTile({ food, onQtyChange, checked, qty }: Props) {
  const Colors = useThemeColors();
  const styles = useMemo(() => makeStyles(Colors), [Colors]);

  const unitLabel = {
    g: 'gm',
    ml: 'ml',
    unit: food.name.length > 6 ? 'qty' : 'pcs',
    scoop: 'scp',
  }[food.unit];

  const isCountable = food.unit === 'unit' || food.unit === 'scoop';

  const increment = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const step = isCountable ? 1 : (food.unit === 'ml' ? 50 : 10);
    onQtyChange(qty + step);
  };

  const decrement = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const step = isCountable ? 1 : (food.unit === 'ml' ? 50 : 10);
    onQtyChange(Math.max(0, qty - step));
  };

  const cals = Math.round((qty / (food.defaultQty || 1)) * food.caloriesPer * food.defaultQty);

  return (
    <View style={[styles.tile, checked && qty > 0 && styles.tileActive]}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.emoji}>{food.emoji || '🍽️'}</Text>
        <Text style={styles.name} numberOfLines={1}>{food.name}</Text>
      </View>

      {/* Quick input */}
      <View style={styles.inputRow}>
        <TouchableOpacity style={styles.stepBtn} onPress={decrement}>
          <Text style={styles.stepBtnText}>−</Text>
        </TouchableOpacity>

        <TextInput
          style={styles.qtyInput}
          value={qty > 0 ? qty.toString() : ''}
          onChangeText={t => {
            const n = parseFloat(t) || 0;
            onQtyChange(n);
          }}
          keyboardType="numeric"
          placeholder={food.defaultQty.toString()}
          placeholderTextColor={Colors.textMuted}
        />

        <TouchableOpacity style={styles.stepBtn} onPress={increment}>
          <Text style={styles.stepBtnText}>+</Text>
        </TouchableOpacity>
      </View>

      {/* Unit label + estimated cals */}
      <Text style={styles.unit}>{unitLabel}</Text>
      {qty > 0 && (
        <Text style={styles.cals}>{cals} kcal</Text>
      )}
    </View>
  );
}

const makeStyles = (Colors: ColorPalette) => StyleSheet.create({
  tile: {
    flex: 1,
    minWidth: '46%' as any,
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.xl, // Squircle card
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  tileActive: {
    borderColor: Colors.accent,
    backgroundColor: Colors.accentDim,
  },
  header: {
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  emoji: {
    fontSize: 32,
    marginBottom: 4,
  },
  name: {
    color: Colors.text,
    fontSize: FontSize.sm,
    fontWeight: '800',
    textAlign: 'center',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginVertical: 6,
  },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: Colors.surfaceLight,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  stepBtnText: {
    color: Colors.accentLight,
    fontSize: 18,
    fontWeight: '700',
    marginTop: -1,
  },
  qtyInput: {
    width: 48,
    height: 32,
    backgroundColor: Colors.bg,
    borderRadius: BorderRadius.sm,
    color: Colors.text,
    fontSize: FontSize.md,
    fontWeight: '700',
    textAlign: 'center',
    borderWidth: 1,
    borderColor: Colors.borderLight,
    paddingVertical: 2,
  },
  unit: {
    color: Colors.textMuted,
    fontSize: FontSize.sm,
    fontWeight: '700',
    marginTop: 2,
  },
  cals: {
    color: Colors.accentLight,
    fontSize: FontSize.sm,
    fontWeight: '800',
    marginTop: 4,
  },
});
