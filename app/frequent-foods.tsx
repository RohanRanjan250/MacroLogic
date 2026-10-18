import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import GlassCard from '../src/components/GlassCard';
import SquircleButton from '../src/components/SquircleButton';
import { autofillMicronutrients, estimateFromPhoto } from '../src/lib/gemini';
import { FrequentFood, useStore } from '../src/store';
import { BorderRadius, FontSize, Spacing, ColorPalette } from '../src/theme';
import { useThemeColors } from '../src/themeContext';

const EMOJI_OPTIONS = ['🥛', '🍌', '🥣', '🫓', '🥤', '🍳', '🍗', '🥜', '🍚', '🥦', '🧀', '🍞', '🥩', '🐟', '🥑', '💊', '🪄', '⚡️'];

const EXTRA_MICROS = [
  { key: 'vitaminB1', label: 'Vit B1', unit: 'mg' },
  { key: 'vitaminB2', label: 'Vit B2', unit: 'mg' },
  { key: 'vitaminB3', label: 'Vit B3', unit: 'mg' },
  { key: 'vitaminB5', label: 'Vit B5', unit: 'mg' },
  { key: 'vitaminB6', label: 'Vit B6', unit: 'mg' },
  { key: 'biotin', label: 'Biotin', unit: 'mcg' },
  { key: 'folicAcid', label: 'FolicA', unit: 'mcg' },
  { key: 'vitaminD2', label: 'Vit D2', unit: 'mcg' },
  { key: 'vitaminE', label: 'Vit E', unit: 'mg' },
  { key: 'vitaminK1', label: 'Vit K1', unit: 'mcg' },
  { key: 'zinc', label: 'Zinc', unit: 'mg' },
  { key: 'magnesium', label: 'Magnes.', unit: 'mg' },
  { key: 'phosphorus', label: 'Phosp.', unit: 'mg' },
  { key: 'copper', label: 'Copper', unit: 'mg' },
  { key: 'potassium', label: 'Potass.', unit: 'mg' },
  { key: 'chromium', label: 'Chrom.', unit: 'mcg' },
  { key: 'selenium', label: 'Selen.', unit: 'mcg' },
  { key: 'manganese', label: 'Mangan.', unit: 'mg' },
  { key: 'molybdenum', label: 'Molyb.', unit: 'mcg' },
  { key: 'satFat', label: 'Sat Fat', unit: 'g' },
  { key: 'monoFat', label: 'MUFA', unit: 'g' },
  { key: 'polyFat', label: 'PUFA', unit: 'g' },
  { key: 'transFat', label: 'Trans', unit: 'g' },
  { key: 'omega3', label: 'Omega-3', unit: 'g' },
  { key: 'choline', label: 'Choline', unit: 'mg' },
  { key: 'iodine', label: 'Iodine', unit: 'mcg' },
  { key: 'addedSugar', label: 'Add.Sugar', unit: 'g' },
];

export default function FrequentFoodsScreen() {
  const Colors = useThemeColors();
  const styles = useMemo(() => makeStyles(Colors), [Colors]);
  const { frequentFoods, addFrequentFood, removeFrequentFood } = useStore();

  const [showAddFood, setShowAddFood] = useState(false);
  const [foodName, setFoodName] = useState('');
  const [foodEmoji, setFoodEmoji] = useState('🍽️');
  const [foodUnit, setFoodUnit] = useState<'g' | 'ml' | 'unit' | 'scoop'>('g');
  const [foodDefaultQty, setFoodDefaultQty] = useState('100');
  const [foodCalPer, setFoodCalPer] = useState('');
  const [foodProtPer, setFoodProtPer] = useState('');
  const [foodCarbPer, setFoodCarbPer] = useState('');
  const [foodFatPer, setFoodFatPer] = useState('');
  const [foodFiber, setFoodFiber] = useState('');
  const [foodVitC, setFoodVitC] = useState('');
  const [foodIron, setFoodIron] = useState('');
  const [foodCalcium, setFoodCalcium] = useState('');
  const [foodSodium, setFoodSodium] = useState('');
  const [microLoading, setMicroLoading] = useState(false);
  const [isSupplement, setIsSupplement] = useState(false);
  const [extraMicros, setExtraMicros] = useState<Record<string, string>>({});
  const [scanLoading, setScanLoading] = useState(false);
  const [scanResult, setScanResult] = useState<any>(null);

  const handleAIAutofillMicros = async () => {
    if (!foodName.trim()) { Alert.alert('Enter food name first'); return; }
    setMicroLoading(true);
    try {
      const result = await autofillMicronutrients(foodName, {
        calories: parseFloat(foodCalPer) || 0, protein: parseFloat(foodProtPer) || 0,
        carbs: parseFloat(foodCarbPer) || 0, fat: parseFloat(foodFatPer) || 0,
        qty: parseFloat(foodDefaultQty) || 1, unit: foodUnit,
      });
      setFoodFiber(result.fiber > 0 ? result.fiber.toString() : '');
      setFoodVitC(result.vitaminC > 0 ? result.vitaminC.toString() : '');
      setFoodIron(result.iron > 0 ? result.iron.toString() : '');
      setFoodCalcium(result.calcium > 0 ? result.calcium.toString() : '');
      setFoodSodium(result.sodium > 0 ? result.sodium.toString() : '');
      const extras: Record<string, string> = {};
      for (const m of EXTRA_MICROS) {
        const val = (result as any)[m.key];
        if (val && val > 0) extras[m.key] = val.toString();
      }
      setExtraMicros(prev => ({ ...prev, ...extras }));
      Alert.alert('✅ Autofilled', 'Micronutrients estimated by AI. Review and adjust if needed.');
    } catch { Alert.alert('Error', 'Failed to autofill.'); }
    setMicroLoading(false);
  };

  const resetFoodForm = () => {
    setFoodName(''); setFoodCalPer(''); setFoodProtPer(''); setFoodCarbPer(''); setFoodFatPer('');
    setFoodFiber(''); setFoodVitC(''); setFoodIron(''); setFoodCalcium(''); setFoodSodium('');
    setIsSupplement(false); setExtraMicros({});
    setShowAddFood(false);
  };

  const handleAddFood = async () => {
    if (!foodName.trim()) { Alert.alert('Name required'); return; }
    if (!isSupplement && (!foodCalPer || !foodProtPer)) { Alert.alert('Calories & Protein are mandatory'); return; }
    const qty = parseFloat(foodDefaultQty) || 1;
    const c = isSupplement ? 0 : parseFloat(foodCalPer) || 0;
    const p = isSupplement ? 0 : parseFloat(foodProtPer) || 0;
    const ch = isSupplement ? 0 : parseFloat(foodCarbPer) || 0;
    const f = isSupplement ? 0 : parseFloat(foodFatPer) || 0;

    const food: any = {
      id: Date.now().toString(), name: foodName.trim(), emoji: foodEmoji, unit: foodUnit,
      defaultQty: qty, isSupplement,
      caloriesPer: c / qty, proteinPer: p / qty, carbsPer: ch / qty, fatPer: f / qty,
      fiberPer: foodFiber ? (parseFloat(foodFiber) || 0) / qty : undefined,
      vitaminCPer: foodVitC ? (parseFloat(foodVitC) || 0) / qty : undefined,
      ironPer: foodIron ? (parseFloat(foodIron) || 0) / qty : undefined,
      calciumPer: foodCalcium ? (parseFloat(foodCalcium) || 0) / qty : undefined,
      sodiumPer: foodSodium ? (parseFloat(foodSodium) || 0) / qty : undefined,
    };
    for (const m of EXTRA_MICROS) {
      const sv = extraMicros[m.key];
      if (sv) { const v = parseFloat(sv); if (!isNaN(v)) food[`${m.key}Per`] = v / qty; }
    }
    await addFrequentFood(food as FrequentFood);
    resetFoodForm();
    Alert.alert('✅ Added', `${food.name} added.`);
  };

  const handleRemoveFood = (id: string, name: string) => {
    Alert.alert('Remove', `Remove ${name}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => removeFrequentFood(id) },
    ]);
  };

  const handlePhotoScan = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) { Alert.alert('Permission needed'); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.7 });
      if (result.canceled || !result.assets?.[0]?.base64) return;
      setScanLoading(true);
      const macros = await estimateFromPhoto(result.assets[0].base64);
      if (macros.calories === 0 && macros.protein === 0) { Alert.alert('Could not read', 'Try a clearer photo.'); setScanLoading(false); return; }
      setScanResult(macros);
    } catch { Alert.alert('Error', 'Photo scan failed.'); }
    setScanLoading(false);
  };

  const addScanToQuickLog = async () => {
    if (!scanResult) return;
    const food: FrequentFood = {
      id: Date.now().toString(), name: scanResult.description || 'Scanned Food', emoji: '📸',
      unit: 'unit', defaultQty: 1,
      caloriesPer: scanResult.calories, proteinPer: scanResult.protein,
      carbsPer: scanResult.carbs, fatPer: scanResult.fat,
      fiberPer: scanResult.fiber || undefined, vitaminCPer: scanResult.vitaminC || undefined,
      ironPer: scanResult.iron || undefined, calciumPer: scanResult.calcium || undefined,
      sodiumPer: scanResult.sodium || undefined,
    };
    await addFrequentFood(food);
    setScanResult(null);
    Alert.alert('✅ Added', `${food.name} added to Quick Log.`);
  };

  const renderInput = (label: string, value: string, onChangeText: (t: string) => void, unit?: string, kbType: any = 'numeric') => (
    <View style={styles.inputGroup}>
      <Text style={styles.inputLabel}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput style={styles.input} value={value} onChangeText={onChangeText} keyboardType={kbType} placeholderTextColor={Colors.textMuted} placeholder="0" />
        {unit && <Text style={styles.inputUnit}>{unit}</Text>}
      </View>
    </View>
  );

  const renderMicroInput = (label: string, value: string, onChange: (t: string) => void, unit: string, key?: string) => (
    <View key={key} style={styles.microInputGroup}>
      <Text style={styles.microLabel}>{label}</Text>
      <TextInput style={styles.microInput} value={value} onChangeText={onChange} keyboardType="numeric" placeholderTextColor={Colors.textMuted} placeholder="—" />
      <Text style={styles.microUnit}>{unit}</Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Frequent Foods</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <GlassCard glow>
          <Text style={styles.sectionTitle}>📸 Scan Nutrition Label</Text>
          <Text style={styles.sectionDesc}>Scan a label and add it directly to your Quick Log tiles.</Text>
          <SquircleButton title={scanLoading ? 'Scanning...' : '📸 Choose Photo'} variant="secondary" onPress={handlePhotoScan} loading={scanLoading} />
          {scanResult && (
            <View style={styles.scanResult}>
              <Text style={styles.scanName}>{scanResult.description}</Text>
              <View style={styles.scanMacros}>
                <Text style={[styles.scanMacro, { color: Colors.accent }]}>{scanResult.calories} kcal</Text>
                <Text style={[styles.scanMacro, { color: Colors.danger }]}>P: {scanResult.protein}g</Text>
                <Text style={[styles.scanMacro, { color: Colors.success }]}>C: {scanResult.carbs}g</Text>
                <Text style={[styles.scanMacro, { color: Colors.warning }]}>F: {scanResult.fat}g</Text>
              </View>
              <SquircleButton title="📌 Add to Quick Log" variant="success" onPress={addScanToQuickLog} style={{ marginTop: Spacing.sm }} />
            </View>
          )}
        </GlassCard>

        <GlassCard>
          <Text style={styles.sectionTitle}>⚡ Your Frequent Foods</Text>
          <Text style={styles.sectionDesc}>Smart Tiles for quick logging.</Text>

          {frequentFoods.map(food => (
            <View key={food.id} style={styles.foodRow}>
              <Text style={styles.foodEmoji}>{food.emoji}</Text>
              <View style={styles.foodInfo}>
                <Text style={styles.foodName}>{food.name}</Text>
                <Text style={styles.foodMeta}>{food.defaultQty}{food.unit} · {Math.round(food.caloriesPer * food.defaultQty)} kcal</Text>
              </View>
              <TouchableOpacity onPress={() => handleRemoveFood(food.id, food.name)}>
                <Text style={styles.foodRemove}>✕</Text>
              </TouchableOpacity>
            </View>
          ))}

          {!showAddFood ? (
            <SquircleButton title="+ Add Frequent Food" variant="ghost" size="sm" onPress={() => setShowAddFood(true)} style={{ marginTop: Spacing.sm }} />
          ) : (
            <View style={styles.addFoodForm}>
              <Text style={styles.formTitle}>New Food</Text>
              <View style={styles.unitRow}>
                <TouchableOpacity style={[styles.unitBtn, !isSupplement && styles.unitBtnActive]} onPress={() => setIsSupplement(false)}>
                  <Text style={[styles.unitBtnText, !isSupplement && styles.unitBtnTextActive]}>🍔 Food</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.unitBtn, isSupplement && styles.unitBtnActive]} onPress={() => setIsSupplement(true)}>
                  <Text style={[styles.unitBtnText, isSupplement && styles.unitBtnTextActive]}>💊 Supplement</Text>
                </TouchableOpacity>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.emojiRow}>
                {EMOJI_OPTIONS.map(e => (
                  <TouchableOpacity key={e} style={[styles.emojiBtn, foodEmoji === e && styles.emojiBtnActive]} onPress={() => setFoodEmoji(e)}>
                    <Text style={{ fontSize: 22 }}>{e}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              {renderInput('Name *', foodName, (t) => {
                setFoodName(t);
                if (isSupplement && t.toLowerCase().includes('creatine')) {
                  setFoodDefaultQty('5'); setFoodUnit('g'); setFoodEmoji('💊');
                }
              }, '', 'default')}
              <Text style={styles.inputLabel}>Unit</Text>
              <View style={styles.unitRow}>
                {(['g', 'ml', 'unit', 'scoop'] as const).map(u => (
                  <TouchableOpacity key={u} style={[styles.unitBtn, foodUnit === u && styles.unitBtnActive]} onPress={() => setFoodUnit(u)}>
                    <Text style={[styles.unitBtnText, foodUnit === u && styles.unitBtnTextActive]}>{u}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {renderInput(`Default Qty (${foodUnit})`, foodDefaultQty, setFoodDefaultQty)}

              {!isSupplement && (
                <>
                  <Text style={[styles.inputLabel, { marginTop: 4, marginBottom: 0, color: Colors.textMuted }]}>
                    Macros per {foodDefaultQty || '1'} {foodUnit} (required):
                  </Text>
                  {renderInput('Calories *', foodCalPer, setFoodCalPer, 'kcal')}
                  {renderInput('Protein *', foodProtPer, setFoodProtPer, 'g')}
                  {renderInput('Carbs *', foodCarbPer, setFoodCarbPer, 'g')}
                  {renderInput('Fat *', foodFatPer, setFoodFatPer, 'g')}
                </>
              )}

              <View style={styles.microSection}>
                <View style={styles.microHeader}>
                  <Text style={styles.microTitle}>{isSupplement ? '💊 Master Trace Array' : '🧪 Micronutrients (optional)'}</Text>
                  {!isSupplement && (
                    <TouchableOpacity style={styles.aiBtn} onPress={handleAIAutofillMicros} disabled={microLoading}>
                      <Text style={styles.aiBtnText}>{microLoading ? '⏳...' : '🤖 AI Fill'}</Text>
                    </TouchableOpacity>
                  )}
                </View>
                <View style={styles.microGrid}>
                  {!isSupplement && renderMicroInput('Fiber', foodFiber, setFoodFiber, 'g')}
                  {renderMicroInput('Vit C', foodVitC, setFoodVitC, 'mg')}
                  {renderMicroInput('Iron', foodIron, setFoodIron, 'mg')}
                  {renderMicroInput('Calcium', foodCalcium, setFoodCalcium, 'mg')}
                  {renderMicroInput('Sodium', foodSodium, setFoodSodium, 'mg')}
                  {isSupplement && (
                    <View style={{ marginTop: Spacing.sm, gap: 8 }}>
                      {EXTRA_MICROS.map(m => renderMicroInput(m.label, extraMicros[m.key] || '', (v) => setExtraMicros(p => ({ ...p, [m.key]: v })), m.unit, m.key))}
                    </View>
                  )}
                </View>
              </View>

              <View style={styles.formActions}>
                <SquircleButton title="Cancel" variant="ghost" size="sm" onPress={resetFoodForm} style={{ flex: 1 }} />
                <SquircleButton title="Add Food" variant="success" size="sm" onPress={handleAddFood} style={{ flex: 1 }} />
              </View>
            </View>
          )}
        </GlassCard>
      </ScrollView>
    </View>
  );
}

const makeStyles = (Colors: ColorPalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingTop: 60, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md,
  },
  backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  backIcon: { color: Colors.text, fontSize: 22, fontWeight: '700' },
  headerTitle: { color: Colors.text, fontSize: FontSize.lg, fontWeight: '800' },
  content: { padding: Spacing.lg, paddingTop: 0, paddingBottom: 60 },
  sectionTitle: { color: Colors.text, fontSize: FontSize.md, fontWeight: '700', marginBottom: 4 },
  sectionDesc: { color: Colors.textSecondary, fontSize: FontSize.sm, marginBottom: Spacing.md, lineHeight: 20 },

  scanResult: { marginTop: Spacing.md, backgroundColor: Colors.surface, borderRadius: BorderRadius.md, padding: Spacing.md },
  scanName: { color: Colors.text, fontSize: FontSize.md, fontWeight: '700', marginBottom: 8 },
  scanMacros: { flexDirection: 'row', gap: Spacing.md, flexWrap: 'wrap' },
  scanMacro: { fontSize: FontSize.sm, fontWeight: '700' },

  foodRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.border },
  foodEmoji: { fontSize: 24 },
  foodInfo: { flex: 1 },
  foodName: { color: Colors.text, fontSize: FontSize.md, fontWeight: '700' },
  foodMeta: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '600', marginTop: 2 },
  foodRemove: { color: Colors.danger, fontSize: 16, fontWeight: '700', padding: 8 },

  addFoodForm: { marginTop: Spacing.md, backgroundColor: Colors.surfaceLight, borderRadius: BorderRadius.md, padding: Spacing.md },
  formTitle: { color: Colors.accent, fontSize: FontSize.md, fontWeight: '700', marginBottom: Spacing.md },
  emojiRow: { marginBottom: Spacing.md },
  emojiBtn: { width: 42, height: 42, borderRadius: 12, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center', marginRight: 8, borderWidth: 1.5, borderColor: Colors.border },
  emojiBtnActive: { borderColor: Colors.accent, backgroundColor: Colors.accentDim },
  unitRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  unitBtn: { flex: 1, paddingVertical: 10, borderRadius: BorderRadius.md, backgroundColor: Colors.surface, alignItems: 'center', borderWidth: 1.5, borderColor: Colors.border },
  unitBtnActive: { borderColor: Colors.accent, backgroundColor: Colors.accentDim },
  unitBtnText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '700' },
  unitBtnTextActive: { color: Colors.accent },
  formActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },

  inputGroup: { marginBottom: Spacing.md },
  inputLabel: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 },
  inputRow: { flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, backgroundColor: Colors.surface, borderRadius: BorderRadius.md, padding: Spacing.md, color: Colors.text, fontSize: FontSize.md, borderWidth: 1, borderColor: Colors.border, fontWeight: '600' },
  inputUnit: { color: Colors.textMuted, fontSize: FontSize.sm, marginLeft: Spacing.sm, fontWeight: '600' },

  microSection: { marginTop: Spacing.md, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border },
  microHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.md },
  microTitle: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '700' },
  aiBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: BorderRadius.md, backgroundColor: Colors.accentDim, borderWidth: 1, borderColor: Colors.accent },
  aiBtnText: { color: Colors.accent, fontSize: FontSize.xs, fontWeight: '700' },
  microGrid: { gap: 8 },
  microInputGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  microLabel: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '700', width: 55 },
  microInput: { flex: 1, backgroundColor: Colors.surface, borderRadius: BorderRadius.sm, padding: 10, color: Colors.text, fontSize: FontSize.sm, borderWidth: 1, borderColor: Colors.border, fontWeight: '600', textAlign: 'center' },
  microUnit: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '600', width: 25 },
});
