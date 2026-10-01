import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import GlassCard from '../../src/components/GlassCard';
import SquircleButton from '../../src/components/SquircleButton';
import { evaluateEpoch } from '../../src/lib/brain';
import { autofillMicronutrients, estimateFromPhoto } from '../../src/lib/gemini';
import { generateSeedData } from '../../src/lib/seedData';
import { FrequentFood, useStore } from '../../src/store';
import { BorderRadius, Colors, FontSize, Spacing } from '../../src/theme';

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
];

export default function SettingsScreen() {
  const {
    profile, setProfile, dailyLogs, workoutLogs,
    frequentFoods, addFrequentFood, removeFrequentFood, updateFrequentFoods,
    addDailyLog, addWorkoutLog, addEpochSnapshot,
    clearAll,
  } = useStore();

  // New food form
  const [showAddFood, setShowAddFood] = useState(false);
  const [foodName, setFoodName] = useState('');
  const [foodEmoji, setFoodEmoji] = useState('🍽️');
  const [foodUnit, setFoodUnit] = useState<'g' | 'ml' | 'unit' | 'scoop'>('g');
  const [foodDefaultQty, setFoodDefaultQty] = useState('100');
  const [foodCalPer, setFoodCalPer] = useState('');
  const [foodProtPer, setFoodProtPer] = useState('');
  const [foodCarbPer, setFoodCarbPer] = useState('');
  const [foodFatPer, setFoodFatPer] = useState('');
  // Micronutrients
  const [foodFiber, setFoodFiber] = useState('');
  const [foodVitC, setFoodVitC] = useState('');
  const [foodIron, setFoodIron] = useState('');
  const [foodCalcium, setFoodCalcium] = useState('');
  const [foodSodium, setFoodSodium] = useState('');
  const [microLoading, setMicroLoading] = useState(false);

  const [isSupplement, setIsSupplement] = useState(false);
  const [extraMicros, setExtraMicros] = useState<Record<string, string>>({});

  // Photo scanner
  const [scanLoading, setScanLoading] = useState(false);
  const [scanResult, setScanResult] = useState<any>(null);

  const handleAIAutofillMicros = async () => {
    if (!foodName.trim()) { Alert.alert('Enter food name first'); return; }
    setMicroLoading(true);
    try {
      const result = await autofillMicronutrients(foodName, {
        calories: parseFloat(foodCalPer) || 0,
        protein: parseFloat(foodProtPer) || 0,
        carbs: parseFloat(foodCarbPer) || 0,
        fat: parseFloat(foodFatPer) || 0,
        qty: parseFloat(foodDefaultQty) || 1,
        unit: foodUnit,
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
    } catch {
      Alert.alert('Error', 'Failed to autofill.');
    }
    setMicroLoading(false);
  };

  const handleAddFood = async () => {
    if (!foodName.trim()) { Alert.alert('Name required'); return; }
    if (!isSupplement && (!foodCalPer || !foodProtPer)) { Alert.alert('Calories & Protein are mandatory'); return; }
    const qty = parseFloat(foodDefaultQty) || 1;

    // Supplement skip macros
    const c = isSupplement ? 0 : parseFloat(foodCalPer) || 0;
    const p = isSupplement ? 0 : parseFloat(foodProtPer) || 0;
    const ch = isSupplement ? 0 : parseFloat(foodCarbPer) || 0;
    const f = isSupplement ? 0 : parseFloat(foodFatPer) || 0;

    const food: any = {
      id: Date.now().toString(),
      name: foodName.trim(),
      emoji: foodEmoji,
      unit: foodUnit,
      defaultQty: qty,
      isSupplement,
      caloriesPer: c / qty,
      proteinPer: p / qty,
      carbsPer: ch / qty,
      fatPer: f / qty,
      fiberPer: foodFiber ? (parseFloat(foodFiber) || 0) / qty : undefined,
      vitaminCPer: foodVitC ? (parseFloat(foodVitC) || 0) / qty : undefined,
      ironPer: foodIron ? (parseFloat(foodIron) || 0) / qty : undefined,
      calciumPer: foodCalcium ? (parseFloat(foodCalcium) || 0) / qty : undefined,
      sodiumPer: foodSodium ? (parseFloat(foodSodium) || 0) / qty : undefined,
    };

    for (const m of EXTRA_MICROS) {
      const sv = extraMicros[m.key];
      if (sv) {
        const v = parseFloat(sv);
        if (!isNaN(v)) {
          food[`${m.key}Per`] = v / qty;
        }
      }
    }

    await addFrequentFood(food as FrequentFood);
    resetFoodForm();
    Alert.alert('✅ Added', `${food.name} added.`);
  };

  const resetFoodForm = () => {
    setFoodName(''); setFoodCalPer(''); setFoodProtPer(''); setFoodCarbPer(''); setFoodFatPer('');
    setFoodFiber(''); setFoodVitC(''); setFoodIron(''); setFoodCalcium(''); setFoodSodium('');
    setIsSupplement(false); setExtraMicros({});
    setShowAddFood(false);
  };

  const handleRemoveFood = (id: string, name: string) => {
    Alert.alert('Remove', `Remove ${name}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => removeFrequentFood(id) },
    ]);
  };

  // Photo Scanner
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

  // Seed Data
  const [seedLoading, setSeedLoading] = useState(false);
  const handleSeedData = async () => {
    setSeedLoading(true);
    try {
      if (!profile) return;
      const seed = generateSeedData(90);
      for (const log of seed.dailyLogs) await addDailyLog(log);
      for (const w of seed.workoutLogs) await addWorkoutLog(w);
      await updateFrequentFoods(seed.frequentFoods);

      // Pre-evaluate past epochs to populate epochSnapshots for Deep Recovery testing
      for (let i = 0; i < 4; i++) {
        const subDLog = seed.dailyLogs.slice(0, seed.dailyLogs.length - 84 + (i + 1) * 21);
        const evalRes = evaluateEpoch(subDLog, seed.workoutLogs, profile);
        if (evalRes) await addEpochSnapshot(evalRes.snapshot);
      }

      Alert.alert('✅ Done', `Loaded ${seed.dailyLogs.length} days, 4 epochs, ${seed.workoutLogs.length} workouts.`);
    } catch { Alert.alert('Error', 'Failed to load seed data.'); }
    setSeedLoading(false);
  };

  const handleExport = async () => {
    const data = JSON.stringify({ profile, dailyLogs, workoutLogs, frequentFoods }, null, 2);
    try { await Share.share({ message: data, title: 'AuraFit Data Export' }); }
    catch { Alert.alert('Error', 'Failed to export.'); }
  };

  const handleReset = () => {
    Alert.alert('⚠️ Reset All Data', 'Deletes everything.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { await clearAll(); router.replace('/onboarding'); } },
    ]);
  };

  const handleRerunOnboarding = async () => {
    if (!profile) return;
    await setProfile({ ...profile, onboardingComplete: false });
    router.replace('/onboarding');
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
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Settings</Text>

      {/* Profile */}
      {profile && (
        <GlassCard>
          <Text style={styles.sectionTitle}>👤 Profile</Text>
          <View style={styles.profileGrid}>
            <View style={styles.profileItem}><Text style={styles.profileValue}>{profile.height}</Text><Text style={styles.profileLabel}>cm</Text></View>
            <View style={styles.profileItem}><Text style={styles.profileValue}>{profile.weight}</Text><Text style={styles.profileLabel}>kg</Text></View>
            <View style={styles.profileItem}><Text style={styles.profileValue}>{profile.age}</Text><Text style={styles.profileLabel}>yrs</Text></View>
            <View style={styles.profileItem}><Text style={[styles.profileValue, { color: Colors.accent }]}>{profile.calorieBudget}</Text><Text style={styles.profileLabel}>kcal</Text></View>
          </View>
          {profile.learnedExpenditure && <Text style={styles.learnedExp}>🧠 Learned: {profile.learnedExpenditure} kcal</Text>}
          <SquircleButton title="Re-run Onboarding" variant="ghost" size="sm" onPress={handleRerunOnboarding} />
        </GlassCard>
      )}

      {/* 📸 Photo Scanner */}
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

      {/* Frequent Foods */}
      <GlassCard>
        <Text style={styles.sectionTitle}>⚡ Frequent Foods</Text>
        <Text style={styles.sectionDesc}>Smart Tiles for quick logging on the Log screen.</Text>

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
                setFoodDefaultQty('5');
                setFoodUnit('g');
                setFoodEmoji('💊');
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

            {/* Micronutrients section */}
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

                {/* Advanced Array (Only for Supplements) */}
                {isSupplement && (
                  <View style={{ marginTop: Spacing.sm, gap: 8 }}>
                    {EXTRA_MICROS.map(m => renderMicroInput(
                      m.label,
                      extraMicros[m.key] || '',
                      (v) => setExtraMicros(p => ({ ...p, [m.key]: v })),
                      m.unit,
                      m.key
                    ))}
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

      {/* Data */}
      <GlassCard>
        <Text style={styles.sectionTitle}>📦 Data</Text>
        <View style={styles.dataStats}>
          <Text style={styles.dataStat}>{dailyLogs.length} daily logs</Text>
          <Text style={styles.dataStat}>{workoutLogs.length} workouts</Text>
          <Text style={styles.dataStat}>{frequentFoods.length} foods</Text>
        </View>
        <SquircleButton title="Export Data" variant="secondary" onPress={handleExport} />
        <SquircleButton title={seedLoading ? '⏳ Loading...' : '🧪 Load 90 Days Test Data'} variant="ghost" onPress={handleSeedData} loading={seedLoading} style={{ marginTop: Spacing.sm }} />
      </GlassCard>

      {/* Danger Zone */}
      <GlassCard style={{ borderColor: Colors.danger + '33' }}>
        <Text style={[styles.sectionTitle, { color: Colors.danger }]}>⚠️ Danger Zone</Text>
        <SquircleButton title="Reset All Data" variant="danger" onPress={handleReset} />
      </GlassCard>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Spacing.lg, paddingTop: 60 },
  title: { color: Colors.text, fontSize: FontSize.xxl, fontWeight: '800', marginBottom: Spacing.lg },
  sectionTitle: { color: Colors.text, fontSize: FontSize.md, fontWeight: '700', marginBottom: 4 },
  sectionDesc: { color: Colors.textSecondary, fontSize: FontSize.sm, marginBottom: Spacing.md, lineHeight: 20 },

  profileGrid: { flexDirection: 'row', gap: Spacing.md, marginVertical: Spacing.md },
  profileItem: { alignItems: 'center' },
  profileValue: { color: Colors.text, fontSize: FontSize.xl, fontWeight: '800' },
  profileLabel: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '600' },
  learnedExp: { color: Colors.accentLight, fontSize: FontSize.sm, fontWeight: '600', marginBottom: Spacing.md },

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

  // Micronutrient section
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

  dataStats: { flexDirection: 'row', gap: Spacing.lg, marginVertical: Spacing.md },
  dataStat: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '600' },
});
