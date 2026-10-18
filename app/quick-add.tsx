// Standalone modal for the tab bar's "+" button — lets you log a frequent
// food/supplement in a couple of taps from anywhere in the app, then closes
// itself. Deliberately self-contained (doesn't share state with the Log
// screen's own Quick tab) since it's reached via a modal route, not a tab.
import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert } from 'react-native';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import GlassCard from '../src/components/GlassCard';
import SquircleButton from '../src/components/SquircleButton';
import { useStore, FoodEntry } from '../src/store';
import { Spacing, FontSize, BorderRadius, ColorPalette } from '../src/theme';
import { useThemeColors } from '../src/themeContext';

const EXTRA_MICRO_KEYS = [
  'vitaminB1', 'vitaminB2', 'vitaminB3', 'vitaminB5', 'vitaminB6', 'biotin', 'folicAcid',
  'vitaminD2', 'vitaminE', 'vitaminK1', 'zinc', 'magnesium', 'phosphorus', 'copper',
  'potassium', 'chromium', 'selenium', 'manganese', 'molybdenum',
  'satFat', 'monoFat', 'polyFat', 'transFat', 'omega3', 'choline', 'iodine', 'addedSugar',
] as const;

function recalcTotals(entries: FoodEntry[]) {
  let cal = 0, prot = 0, carb = 0, fat = 0, fiber = 0;
  let vitA = 0, vitC = 0, vitD = 0, vitB12 = 0, iron = 0, calcium = 0, sodium = 0;
  const ext: Record<string, number> = {};
  for (const k of EXTRA_MICRO_KEYS) ext[k] = 0;

  for (const e of entries) {
    cal += e.calories; prot += e.protein; carb += e.carbs; fat += e.fat;
    fiber += e.fiber || 0; vitA += e.vitaminA || 0; vitC += e.vitaminC || 0;
    vitD += e.vitaminD || 0; vitB12 += e.vitaminB12 || 0;
    iron += e.iron || 0; calcium += e.calcium || 0; sodium += e.sodium || 0;
    for (const k of EXTRA_MICRO_KEYS) if ((e as any)[k]) ext[k] += (e as any)[k];
  }

  const result: any = {
    calories: Math.round(cal), protein: Math.round(prot), carbs: Math.round(carb), fat: Math.round(fat),
    fiber: Math.round(fiber), vitaminA: Math.round(vitA), vitaminC: Math.round(vitC),
    vitaminD: Math.round(vitD * 10) / 10, vitaminB12: Math.round(vitB12 * 10) / 10,
    iron: Math.round(iron * 10) / 10, calcium: Math.round(calcium), sodium: Math.round(sodium),
  };
  for (const k of EXTRA_MICRO_KEYS) result[k] = Math.round(ext[k] * 10) / 10;
  return result;
}

export default function QuickAddModal() {
  const Colors = useThemeColors();
  const styles = useMemo(() => makeStyles(Colors), [Colors]);
  const { frequentFoods, getOrCreateDailyLog, addDailyLog } = useStore();
  const today = new Date().toISOString().split('T')[0];
  const todayLog = getOrCreateDailyLog(today);

  const [qtys, setQtys] = useState<Record<string, number>>({});
  const activeCount = Object.values(qtys).filter(q => q > 0).length;

  const totals = useMemo(() => {
    let cal = 0;
    for (const food of frequentFoods) {
      const qty = qtys[food.id] || 0;
      if (qty > 0) cal += food.caloriesPer * food.defaultQty * qty;
    }
    return { calories: Math.round(cal) };
  }, [qtys, frequentFoods]);

  const changeQty = (id: string, qty: number) => setQtys(prev => ({ ...prev, [id]: Math.max(0, qty) }));

  const close = () => router.back();

  const addSelection = async () => {
    if (activeCount === 0) return;
    const now = new Date();
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    const newEntries: FoodEntry[] = [];
    let creatineFlag = todayLog.creatine;

    for (const food of frequentFoods) {
      const qty = qtys[food.id] || 0;
      if (qty <= 0) continue;
      if ((food as any).isSupplement && food.name.toLowerCase().includes('creatine')) creatineFlag = true;

      const e: any = {
        id: `${Date.now()}_${food.id}`,
        time,
        description: `${food.emoji || ''} ${food.name} (${food.defaultQty * qty}${food.unit})`,
        calories: Math.round(food.caloriesPer * food.defaultQty * qty),
        protein: Math.round(food.proteinPer * food.defaultQty * qty),
        carbs: Math.round(food.carbsPer * food.defaultQty * qty),
        fat: Math.round(food.fatPer * food.defaultQty * qty),
        fiber: food.fiberPer ? Math.round(food.fiberPer * food.defaultQty * qty * 10) / 10 : undefined,
        vitaminC: food.vitaminCPer ? Math.round(food.vitaminCPer * food.defaultQty * qty) : undefined,
        iron: food.ironPer ? Math.round(food.ironPer * food.defaultQty * qty * 10) / 10 : undefined,
        calcium: food.calciumPer ? Math.round(food.calciumPer * food.defaultQty * qty) : undefined,
        sodium: food.sodiumPer ? Math.round(food.sodiumPer * food.defaultQty * qty) : undefined,
        source: 'tile',
      };
      for (const k of EXTRA_MICRO_KEYS) {
        const per = (food as any)[`${k}Per`];
        if (per) e[k] = Math.round(per * food.defaultQty * qty * 10) / 10;
      }
      newEntries.push(e as FoodEntry);
    }

    const entries = [...todayLog.foodEntries, ...newEntries];
    const dayTotals = recalcTotals(entries);
    await addDailyLog({ ...todayLog, ...dayTotals, foodEntries: entries, creatine: creatineFlag });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    close();
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>⚡ Quick Add</Text>
        <TouchableOpacity style={styles.closeBtn} onPress={close}>
          <Text style={styles.closeIcon}>✕</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {frequentFoods.length > 0 ? (
          <GlassCard style={{ padding: 0 }}>
            {frequentFoods.map((food, idx) => {
              const qty = qtys[food.id] || 0;
              return (
                <View key={food.id} style={[styles.row, idx === frequentFoods.length - 1 && { borderBottomWidth: 0 }]}>
                  <Text style={styles.emoji}>{food.emoji || '🍽️'}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{food.name}</Text>
                    <Text style={styles.meta}>{Math.round(food.caloriesPer * food.defaultQty)} kcal · {food.defaultQty}{food.unit}</Text>
                  </View>
                  <View style={styles.stepper}>
                    {qty > 0 && (
                      <TouchableOpacity style={styles.stepperBtn} onPress={() => changeQty(food.id, qty - 1)}>
                        <Text style={styles.stepperText}>−</Text>
                      </TouchableOpacity>
                    )}
                    {/* The box works in the food's own unit (e.g. grams), not a
                        raw serving multiplier — typing "105" for oats means
                        105g, matching what the meta line above already shows. */}
                    <TextInput
                      style={styles.stepperInput}
                      value={qty > 0 ? String(Math.round(qty * food.defaultQty * 10) / 10) : ''}
                      onChangeText={t => changeQty(food.id, (parseFloat(t) || 0) / food.defaultQty)}
                      keyboardType="decimal-pad"
                      placeholder="0"
                      placeholderTextColor={Colors.textMuted}
                    />
                    <Text style={styles.stepperX}>{food.unit}</Text>
                    <TouchableOpacity style={[styles.stepperBtn, styles.stepperBtnAdd]} onPress={() => changeQty(food.id, qty + 1)}>
                      <Text style={styles.stepperTextAdd}>+</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </GlassCard>
        ) : (
          <GlassCard><Text style={styles.empty}>No frequent foods set up yet. Add some in Settings → Frequent Foods.</Text></GlassCard>
        )}
      </ScrollView>

      {activeCount > 0 && (
        <View style={styles.footer}>
          <View>
            <Text style={styles.footerItems}>{activeCount} item{activeCount > 1 ? 's' : ''} selected</Text>
            <Text style={styles.footerCals}>{totals.calories} kcal</Text>
          </View>
          <SquircleButton title="Add & Close" variant="success" onPress={addSelection} style={{ flex: 1 }} />
        </View>
      )}
    </View>
  );
}

const makeStyles = (Colors: ColorPalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingTop: 20, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md,
  },
  title: { color: Colors.text, fontSize: FontSize.xl, fontWeight: '800' },
  closeBtn: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: Colors.cardFill,
    borderWidth: 1, borderColor: Colors.cardBorder, alignItems: 'center', justifyContent: 'center',
  },
  closeIcon: { color: Colors.textSecondary, fontSize: 15, fontWeight: '800' },
  content: { padding: Spacing.lg, paddingTop: 0, paddingBottom: 100 },
  empty: { color: Colors.textMuted, fontSize: FontSize.sm, textAlign: 'center', padding: Spacing.md },

  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg,
    borderBottomWidth: 1, borderBottomColor: Colors.cardBorder,
  },
  emoji: { fontSize: 26 },
  name: { color: Colors.text, fontSize: FontSize.md, fontWeight: '700' },
  meta: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '600', marginTop: 2 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepperBtn: {
    width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.surfaceElevated, borderWidth: 1, borderColor: Colors.cardBorder,
  },
  stepperBtnAdd: { backgroundColor: Colors.accentDim, borderColor: Colors.accent },
  stepperText: { color: Colors.textSecondary, fontSize: 16, fontWeight: '800' },
  stepperTextAdd: { color: Colors.accent, fontSize: 16, fontWeight: '800' },
  stepperValue: { color: Colors.text, fontSize: FontSize.sm, fontWeight: '800', minWidth: 22, textAlign: 'center' },
  stepperInput: {
    color: Colors.text, fontSize: FontSize.sm, fontWeight: '800', minWidth: 34, textAlign: 'center',
    backgroundColor: Colors.surface, borderRadius: BorderRadius.sm, borderWidth: 1, borderColor: Colors.cardBorder, paddingVertical: 4,
  },
  stepperX: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '700' },

  footer: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    padding: Spacing.lg, paddingBottom: 36,
    backgroundColor: 'rgba(10,10,12,0.97)', borderTopWidth: 1, borderTopColor: Colors.cardBorder,
  },
  footerItems: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '700' },
  footerCals: { color: Colors.accentLight, fontSize: FontSize.lg, fontWeight: '800' },
});
