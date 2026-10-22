import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, KeyboardAvoidingView, Platform, TouchableOpacity, Modal, Dimensions, LayoutAnimation } from 'react-native';
import { showAlert } from '../../src/components/ThemedAlert';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, FontSize, BorderRadius, ColorPalette } from '../../src/theme';
import { useThemeColors, useGradients } from '../../src/themeContext';
import { useStore, FoodEntry, DailyLog } from '../../src/store';
import GlassCard from '../../src/components/GlassCard';
import SquircleButton from '../../src/components/SquircleButton';
import ProgressBar from '../../src/components/ProgressBar';
import SmartTile from '../../src/components/SmartTile';
import { estimateMacros } from '../../src/lib/gemini';
import { readLatestBodyComposition } from '../../src/lib/health';
import { LineChart } from 'react-native-chart-kit';
import { LinearGradient } from 'expo-linear-gradient';
import { localDateStr } from '../../src/lib/date';

const SCREEN_W = Dimensions.get('window').width;
const WATER_STEP = 250;
const CHART_W = SCREEN_W - Spacing.lg * 4;

const EXTRA_MICROS = [
  { key: 'vitaminB1', label: 'Vit B1', unit: 'mg', target: 1.2 },
  { key: 'vitaminB2', label: 'Vit B2', unit: 'mg', target: 1.3 },
  { key: 'vitaminB3', label: 'Vit B3', unit: 'mg', target: 16 },
  { key: 'vitaminB5', label: 'Vit B5', unit: 'mg', target: 5 },
  { key: 'vitaminB6', label: 'Vit B6', unit: 'mg', target: 1.3 },
  { key: 'biotin', label: 'Biotin', unit: 'mcg', target: 30 },
  { key: 'folicAcid', label: 'FolicA', unit: 'mcg', target: 400 },
  { key: 'vitaminD2', label: 'Vit D2', unit: 'mcg', target: 15 },
  { key: 'vitaminE', label: 'Vit E', unit: 'mg', target: 15 },
  { key: 'vitaminK1', label: 'Vit K1', unit: 'mcg', target: 120 },
  { key: 'zinc', label: 'Zinc', unit: 'mg', target: 11 },
  { key: 'magnesium', label: 'Magnes.', unit: 'mg', target: 400 },
  { key: 'phosphorus', label: 'Phosp.', unit: 'mg', target: 700 },
  { key: 'copper', label: 'Copper', unit: 'mg', target: 0.9 },
  { key: 'potassium', label: 'Potass.', unit: 'mg', target: 3400 },
  { key: 'chromium', label: 'Chrom.', unit: 'mcg', target: 35 },
  { key: 'selenium', label: 'Selen.', unit: 'mcg', target: 55 },
  { key: 'manganese', label: 'Mangan.', unit: 'mg', target: 2.3 },
  { key: 'molybdenum', label: 'Molyb.', unit: 'mcg', target: 45 },
  // Fat-quality + the rest of what DIET.md tracks that a single "fat" total can't show.
  // For sat/trans fat the "target" is really a ceiling (stay under), not a goal to hit —
  // same progress-bar mechanic, just read as "% of your cap used" instead of "% reached".
  { key: 'satFat', label: 'Sat Fat', unit: 'g', target: 33 },
  { key: 'monoFat', label: 'MUFA', unit: 'g', target: 25 },
  { key: 'polyFat', label: 'PUFA', unit: 'g', target: 15 },
  { key: 'transFat', label: 'Trans', unit: 'g', target: 0.1 },
  { key: 'omega3', label: 'Omega-3', unit: 'g', target: 1 },
  { key: 'choline', label: 'Choline', unit: 'mg', target: 550 },
  { key: 'iodine', label: 'Iodine', unit: 'mcg', target: 150 },
  { key: 'addedSugar', label: 'Add.Sugar', unit: 'g', target: 25 },
];

type TimeRange = '1W' | '1M' | '3M';
type LogSection = 'budget' | 'quick' | 'ai' | 'eaten' | 'macros' | 'micros';

const SECTIONS: { key: LogSection; label: string }[] = [
  { key: 'budget', label: 'Budget' },
  { key: 'quick', label: 'Quick' },
  { key: 'ai', label: 'AI' },
  { key: 'eaten', label: 'Eaten' },
  { key: 'macros', label: 'Macros' },
  { key: 'micros', label: 'Micros' },
];

export default function LogScreen() {
  const Colors = useThemeColors();
  const Gradients = useGradients();
  const styles = useMemo(() => makeStyles(Colors), [Colors]);
  const {
    profile, dailyLogs, getDailyLog, getOrCreateDailyLog, addDailyLog, updateDailyLog,
    frequentFoods, setProfile,
  } = useStore();
  const today = localDateStr();
  const todayLog = getOrCreateDailyLog(today);

  // ——— Date backfill — lets someone log a day they forgot, instead of
  // every entry silently landing on "today" regardless of what it was
  // actually eaten on. Capped at 13 days back; the weigh-in popup below
  // stays tied to the real `today` on purpose (it's a live nudge, not
  // something you backfill). ———
  const MAX_BACKFILL_DAYS = 13;
  const addDaysToDateStr = (dateStr: string, delta: number): string => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + delta);
    return localDateStr(dt);
  };
  const [selectedDate, setSelectedDate] = useState(today);
  const selectedLog = getOrCreateDailyLog(selectedDate);
  const isToday = selectedDate === today;
  const minBackfillDate = addDaysToDateStr(today, -MAX_BACKFILL_DAYS);
  const canGoBack = selectedDate > minBackfillDate;
  const canGoForward = selectedDate < today;
  const goPrevDay = () => { if (canGoBack) setSelectedDate(addDaysToDateStr(selectedDate, -1)); };
  const goNextDay = () => { if (canGoForward) setSelectedDate(addDaysToDateStr(selectedDate, 1)); };
  const selectedDateLabel = (() => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  })();

  // Active section
  const [activeSection, setActiveSection] = useState<LogSection>('budget');

  // ——— Weight + body fat popup — 3x/week, but flexible 2-day windows
  // (Mon-or-Tue, Wed-or-Thu, Fri-or-Sat) instead of rigid fixed days, so
  // missing one day doesn't skip the whole check-in ———
  const [showWeightPopup, setShowWeightPopup] = useState(false);
  const [popupWeight, setPopupWeight] = useState('');
  const [popupBodyFat, setPopupBodyFat] = useState('');
  const [weightFromHealth, setWeightFromHealth] = useState(false);
  const [bodyFatFromHealth, setBodyFatFromHealth] = useState(false);

  const tryHealthSync = async () => {
    if (!profile?.healthSyncEnabled) return false;
    const reading = await readLatestBodyComposition();
    if (reading.weight != null) { setPopupWeight(String(reading.weight)); setWeightFromHealth(true); }
    if (reading.bodyFat != null) { setPopupBodyFat(String(reading.bodyFat)); setBodyFatFromHealth(true); }
    // Both came through — save directly, no need to show the popup at all.
    if (reading.weight != null && reading.bodyFat != null && profile) {
      await updateDailyLog(today, { weight: reading.weight, bodyFat: reading.bodyFat });
      await setProfile({ ...profile, lastWeightPromptDate: today });
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (!profile) return;
    const todayDate = new Date(today);
    const dow = todayDate.getDay(); // 0=Sun..6=Sat

    // Which window (if any) does today fall in? Each window is identified by
    // its first day-of-week. Sunday is a deliberate buffer day — no prompt.
    let windowStartDow: number | null = null;
    if (dow === 1 || dow === 2) windowStartDow = 1; // Mon or Tue
    else if (dow === 3 || dow === 4) windowStartDow = 3; // Wed or Thu
    else if (dow === 5 || dow === 6) windowStartDow = 5; // Fri or Sat
    if (windowStartDow === null) return;

    const windowStart = new Date(todayDate);
    windowStart.setDate(windowStart.getDate() - (dow - windowStartDow));
    const windowStartStr = localDateStr(windowStart);

    // Already handled (logged or explicitly skipped) earlier in this same window?
    const alreadyHandledThisWindow = profile.lastWeightPromptDate && profile.lastWeightPromptDate >= windowStartStr;
    if (alreadyHandledThisWindow || todayLog.weight) return;

    (async () => {
      const autoSaved = await tryHealthSync();
      if (!autoSaved) setShowWeightPopup(true);
    })();
  }, [profile, today, todayLog.weight]);

  const submitWeight = async () => {
    const w = parseFloat(popupWeight);
    const bf = parseFloat(popupBodyFat);
    if (!w || !profile) { setShowWeightPopup(false); return; }
    await updateDailyLog(today, { weight: w, bodyFat: !isNaN(bf) && bf > 0 ? bf : todayLog.bodyFat });
    await setProfile({ ...profile, lastWeightPromptDate: today });
    setShowWeightPopup(false);
    setPopupBodyFat('');
    setWeightFromHealth(false);
    setBodyFatFromHealth(false);
  };

  const skipWeight = async () => {
    if (profile) await setProfile({ ...profile, lastWeightPromptDate: today });
    setShowWeightPopup(false);
    setWeightFromHealth(false);
    setBodyFatFromHealth(false);
  };

  // ——— Smart Tiles (with micro carry-over) ———
  const [tileQtys, setTileQtys] = useState<Record<string, number>>({});
  const handleTileQtyChange = useCallback((foodId: string, qty: number) => {
    setTileQtys(prev => ({ ...prev, [foodId]: qty }));
  }, []);

  const activeTileCount = Object.values(tileQtys).filter(q => q > 0).length;
  const tileTotals = useMemo(() => {
    let cal = 0, prot = 0, carb = 0, fatG = 0;
    for (const food of frequentFoods) {
      const qty = tileQtys[food.id] || 0;
      if (qty <= 0) continue;
      const mult = qty;
      cal += food.caloriesPer * food.defaultQty * mult;
      prot += food.proteinPer * food.defaultQty * mult;
      carb += food.carbsPer * food.defaultQty * mult;
      fatG += food.fatPer * food.defaultQty * mult;
    }
    return { calories: Math.round(cal), protein: Math.round(prot), carbs: Math.round(carb), fat: Math.round(fatG) };
  }, [tileQtys, frequentFoods]);

  const syncTiles = async () => {
    if (activeTileCount === 0) return;
    const now = new Date();
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    const newEntries: FoodEntry[] = [];
    let creatineFlag = selectedLog.creatine;

    for (const food of frequentFoods) {
      const qty = tileQtys[food.id] || 0;
      if (qty <= 0) continue;
      const mult = qty;

      if ((food as any).isSupplement && food.name.toLowerCase().includes('creatine')) {
        creatineFlag = true;
      }

      const e: any = {
        id: Date.now().toString() + food.id,
        time,
        description: `${food.emoji || ''} ${food.name} (${food.defaultQty * mult}${food.unit})`,
        calories: Math.round(food.caloriesPer * food.defaultQty * mult),
        protein: Math.round(food.proteinPer * food.defaultQty * mult),
        carbs: Math.round(food.carbsPer * food.defaultQty * mult),
        fat: Math.round(food.fatPer * food.defaultQty * mult),
        fiber: food.fiberPer ? Math.round((food.fiberPer * food.defaultQty * mult) * 10) / 10 : undefined,
        vitaminC: food.vitaminCPer ? Math.round(food.vitaminCPer * food.defaultQty * mult) : undefined,
        iron: food.ironPer ? Math.round((food.ironPer * food.defaultQty * mult) * 10) / 10 : undefined,
        calcium: food.calciumPer ? Math.round(food.calciumPer * food.defaultQty * mult) : undefined,
        sodium: food.sodiumPer ? Math.round(food.sodiumPer * food.defaultQty * mult) : undefined,
        source: 'tile',
      };
      
      for (const m of EXTRA_MICROS) {
         if ((food as any)[`${m.key}Per`]) {
            e[m.key] = Math.round(((food as any)[`${m.key}Per`] * food.defaultQty * mult) * 10) / 10;
         }
      }

      newEntries.push(e as FoodEntry);
    }
    const entries = [...selectedLog.foodEntries, ...newEntries];
    const totals = recalcTotals(entries);
    await addDailyLog({ ...selectedLog, ...totals, foodEntries: entries, creatine: creatineFlag });
    setTileQtys({});
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    showAlert('✅ Synced!', `Added ${newEntries.length} items.`);
  };

  // ——— AI Food Logger ———
  const [aiInput, setAiInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<any>(null);

  const handleAiEstimate = async () => {
    if (!aiInput.trim()) return;
    setAiLoading(true);
    try { 
      setAiResult(await estimateMacros(aiInput)); 
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    catch { 
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      showAlert('Error', 'Failed to estimate macros.'); 
    }
    setAiLoading(false);
  };

  const addAiResult = async () => {
    if (!aiResult) return;
    const now = new Date();
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    const entry: FoodEntry = {
      id: Date.now().toString(), time,
      description: aiResult.description,
      calories: aiResult.calories, protein: aiResult.protein,
      carbs: aiResult.carbs, fat: aiResult.fat,
      fiber: aiResult.fiber, vitaminA: aiResult.vitaminA,
      vitaminC: aiResult.vitaminC, vitaminD: aiResult.vitaminD,
      vitaminB12: aiResult.vitaminB12, iron: aiResult.iron,
      calcium: aiResult.calcium, sodium: aiResult.sodium,
      source: 'ai',
    };
    const entries = [...selectedLog.foodEntries, entry];
    const totals = recalcTotals(entries);
    await addDailyLog({ ...selectedLog, ...totals, foodEntries: entries });
    setAiResult(null); setAiInput('');
    showAlert('✅ Added', `${entry.description} logged.`);
  };

  // ——— Water ———
  const currentWaterLiters = selectedLog.water || ((selectedLog.waterMl || 0) / 1000);
  const addWater = async () => await updateDailyLog(selectedDate, { water: currentWaterLiters + 0.25 });
  const removeWater = async () => await updateDailyLog(selectedDate, { water: Math.max(0, currentWaterLiters - 0.25) });

  // ——— Rest day ———
  const toggleRestDay = async () => await updateDailyLog(selectedDate, { isRestDay: !selectedLog.isRestDay });

  // ——— HISTORY CHARTS ———
  const [calorieRange, setCalorieRange] = useState<TimeRange>('1W');
  const [microRange, setMicroRange] = useState<TimeRange>('1W');

  const rangeDays = (r: TimeRange) => r === '1W' ? 7 : r === '1M' ? 30 : 90;

  function getChartData(key: keyof DailyLog, range: TimeRange) {
    const days = rangeDays(range);
    const now = new Date();
    const data: number[] = [];
    const labels: string[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now); d.setDate(d.getDate() - i);
      const ds = localDateStr(d);
      const log = getDailyLog(ds);
      data.push((log as any)?.[key] || 0);
      const step = days <= 7 ? 1 : days <= 30 ? 5 : 15;
      labels.push(i % step === 0 ? ds.slice(5) : '');
    }
    return { data: data.length > 0 ? data : [0], labels };
  }

  const calorieChart = useMemo(() => getChartData('calories', calorieRange), [dailyLogs, calorieRange]);
  const proteinChart = useMemo(() => getChartData('protein', calorieRange), [dailyLogs, calorieRange]);
  const carbChart = useMemo(() => getChartData('carbs', calorieRange), [dailyLogs, calorieRange]);
  const fatChart = useMemo(() => getChartData('fat', calorieRange), [dailyLogs, calorieRange]);
  const waterChart = useMemo(() => getChartData('waterMl', calorieRange), [dailyLogs, calorieRange]);

  const vitCChart = useMemo(() => getChartData('vitaminC', microRange), [dailyLogs, microRange]);
  const ironChart = useMemo(() => getChartData('iron', microRange), [dailyLogs, microRange]);
  const calciumChart = useMemo(() => getChartData('calcium', microRange), [dailyLogs, microRange]);
  const fiberChart = useMemo(() => getChartData('fiber', microRange), [dailyLogs, microRange]);

  const budget = profile?.calorieBudget || 2500;
  const waterGlasses = Math.floor(currentWaterLiters / 0.25);

  const chartConfig = {
    backgroundColor: 'transparent', backgroundGradientFrom: 'transparent', backgroundGradientTo: 'transparent',
    decimalPlaces: 0, color: () => Colors.accent, labelColor: () => Colors.textMuted,
    propsForBackgroundLines: { stroke: Colors.border },
    // THE actual bug: chart-kit defaults backgroundGradientFrom/ToOpacity to
    // 1.0 unless given explicitly — the 'transparent' color strings above
    // were rendered at full opacity, and apparently aren't parsed as actually
    // transparent, so the chart's base panel painted solid black regardless.
    backgroundGradientFromOpacity: 0,
    backgroundGradientToOpacity: 0,
    // Also zero the area-under-curve fill (separate gradient, same issue).
    fillShadowGradientOpacity: 0,
    fillShadowGradientToOpacity: 0,
  };

  function RangeSelector({ value, onChange }: { value: TimeRange; onChange: (v: TimeRange) => void }) {
    return (
      <View style={styles.rangeRow}>
        {(['1W', '1M', '3M'] as TimeRange[]).map(r => (
          <TouchableOpacity key={r} style={[styles.rangeBtn, value === r && styles.rangeBtnActive]} onPress={() => onChange(r)}>
            <Text style={[styles.rangeBtnText, value === r && styles.rangeBtnTextActive]}>{r}</Text>
          </TouchableOpacity>
        ))}
      </View>
    );
  }

  function MiniChart({ data, labels, color, height = 120 }: { data: number[]; labels: string[]; color: string; height?: number }) {
    if (!data || data.length === 0 || data.every(d => d === 0)) {
      return <Text style={styles.noData}>No data yet</Text>;
    }
    return (
      <LineChart
        // react-native-chart-kit doesn't reliably redraw when the data array's
        // length changes (switching 1W/1M/3M goes 7 -> 30 -> 90 points) — it
        // can keep showing the old layout. Keying on the length forces React
        // to remount the chart fresh instead of trying to patch it in place.
        key={`chart-${data.length}`}
        data={{ labels, datasets: [{ data, color: () => color, strokeWidth: 2 }] }}
        width={CHART_W} height={height}
        withDots={false} withInnerLines={false} withOuterLines={false}
        withShadow={false}
        chartConfig={{ ...chartConfig, color: () => color }}
        bezier
        style={{ marginLeft: -16, marginTop: 4 }}
      />
    );
  }

  // ——— Section Renderers ———
  const renderBudget = () => (
    <>
      <GlassCard>
        <View style={styles.budgetHeader}>
          <Text style={styles.budgetLabel}>Remaining</Text>
          <Text style={[styles.budgetValue, { color: selectedLog.calories > budget ? Colors.danger : Colors.accent }]}>
            {Math.max(0, budget - selectedLog.calories)} kcal
          </Text>
        </View>
        <ProgressBar value={selectedLog.calories / budget} color={selectedLog.calories > budget ? Colors.danger : Colors.accent} />
        <View style={styles.macroMini}>
          <Text style={[styles.macroTag, { color: Colors.danger }]}>P: {Math.round(selectedLog.protein)}g</Text>
          <Text style={[styles.macroTag, { color: Colors.success }]}>C: {Math.round(selectedLog.carbs)}g</Text>
          <Text style={[styles.macroTag, { color: Colors.warning }]}>F: {Math.round(selectedLog.fat)}g</Text>
          {(selectedLog.fiber || 0) > 0 && <Text style={[styles.macroTag, { color: Colors.textSecondary }]}>Fiber: {Math.round(selectedLog.fiber || 0)}g</Text>}
        </View>
      </GlassCard>
      {/* Water */}
      <GlassCard>
        <View style={styles.waterHeader}>
          <Text style={styles.sectionTitle}>Water</Text>
          <Text style={styles.waterAmount}>{currentWaterLiters.toFixed(2)} / 3.0 L</Text>
        </View>
        <ProgressBar value={currentWaterLiters / 3.0} color="#38BDF8" />
        <View style={styles.waterRow}>
          <View style={styles.waterGlasses}>
            {Array.from({ length: 12 }).map((_, i) => (
              <Text key={i} style={{ fontSize: 16, opacity: i < waterGlasses ? 1 : 0.15 }}>💧</Text>
            ))}
          </View>
          <View style={styles.waterBtns}>
            <TouchableOpacity style={styles.waterBtn} onPress={removeWater}>
              <Text style={styles.waterBtnText}>−</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.waterBtn, styles.waterBtnAdd]} onPress={addWater}>
              <Text style={[styles.waterBtnText, { color: '#38BDF8' }]}>+0.25L</Text>
            </TouchableOpacity>
          </View>
        </View>
      </GlassCard>
    </>
  );

  const handleInstantAdd = async (food: any) => {
    const now = new Date();
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    
    let creatineFlag = selectedLog.creatine;
    if (food.isSupplement && food.name.toLowerCase().includes('creatine')) {
      creatineFlag = true;
    }

    const e: any = {
      id: Date.now().toString() + food.id,
      time,
      description: `${food.emoji || ''} ${food.name} (${food.defaultQty}${food.unit})`,
      calories: Math.round(food.caloriesPer * food.defaultQty),
      protein: Math.round(food.proteinPer * food.defaultQty),
      carbs: Math.round(food.carbsPer * food.defaultQty),
      fat: Math.round(food.fatPer * food.defaultQty),
      fiber: food.fiberPer ? Math.round((food.fiberPer * food.defaultQty) * 10) / 10 : undefined,
      vitaminC: food.vitaminCPer ? Math.round(food.vitaminCPer * food.defaultQty) : undefined,
      iron: food.ironPer ? Math.round((food.ironPer * food.defaultQty) * 10) / 10 : undefined,
      calcium: food.calciumPer ? Math.round(food.calciumPer * food.defaultQty) : undefined,
      sodium: food.sodiumPer ? Math.round(food.sodiumPer * food.defaultQty) : undefined,
      source: 'manual',
    };
    
    for (const m of EXTRA_MICROS) {
      if (food[`${m.key}Per`]) {
        e[m.key] = Math.round((food[`${m.key}Per`] * food.defaultQty) * 10) / 10;
      }
    }

    const entries = [...selectedLog.foodEntries, e as FoodEntry];
    const totals = recalcTotals(entries);
    await addDailyLog({ ...selectedLog, ...totals, foodEntries: entries, creatine: creatineFlag });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const renderQuickLog = () => (
    <GlassCard style={{ padding: 0 }}>
      {frequentFoods.length > 0 ? (
        <>
          {frequentFoods.map((food, idx) => {
            const qty = tileQtys[food.id] || 0;
            const mult = qty > 0 ? qty : 1;
            
            const cal = Math.round(food.caloriesPer * food.defaultQty * mult);
            const p = Math.round(food.proteinPer * food.defaultQty * mult);
            const c = Math.round(food.carbsPer * food.defaultQty * mult);
            const f = Math.round(food.fatPer * food.defaultQty * mult);

            return (
              <View key={food.id} style={[styles.quickListItem, idx === frequentFoods.length - 1 && activeTileCount === 0 && { borderBottomWidth: 0 }]}>
                <Text style={styles.quickListEmoji}>{food.emoji || '🍽️'}</Text>
                <View style={styles.quickListCenter}>
                  <Text style={styles.quickListName}>{food.name}</Text>
                  <View style={styles.quickListMacros}>
                    <Text style={[styles.quickListMacroText, qty > 0 && { color: Colors.accent, fontWeight: '800' }]}>{cal} kcal</Text>
                    <Text style={styles.quickListMacroDot}> • </Text>
                    <Text style={styles.quickListMacroText}>{p}P {f}F {c}C</Text>
                    <Text style={styles.quickListMacroDot}> • </Text>
                    <Text style={[styles.quickListMacroText, qty > 0 && { color: Colors.text, fontWeight: '700' }]}>{food.defaultQty * mult}{food.unit}</Text>
                  </View>
                </View>
                <View style={styles.stepperContainer}>
                  {qty > 0 && (
                    <TouchableOpacity style={styles.stepperBtn} onPress={() => handleTileQtyChange(food.id, qty - 1)}>
                      <Text style={styles.stepperIcon}>−</Text>
                    </TouchableOpacity>
                  )}
                  {/* The box works in the food's own unit (e.g. grams), not a
                      raw serving multiplier — typing "105" for oats means
                      105g, matching the "Xg" shown in the macro line above. */}
                  <TextInput
                    style={styles.stepperInput}
                    value={qty > 0 ? String(Math.round(qty * food.defaultQty * 10) / 10) : ''}
                    onChangeText={t => handleTileQtyChange(food.id, (parseFloat(t) || 0) / food.defaultQty)}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    placeholderTextColor={Colors.textMuted}
                  />
                  <TouchableOpacity style={[styles.stepperBtn, styles.stepperBtnAdd]} onPress={() => handleTileQtyChange(food.id, qty + 1)}>
                    <Text style={styles.stepperIconAdd}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
          {/* Floats as a fixed bar at the bottom of the screen instead (see
              quickSyncRow render below the ScrollView) — with many frequent
              foods, this used to sit below the fold until the user scrolled
              all the way down past every tile. */}
        </>
      ) : (
        <View style={{ padding: Spacing.lg }}>
          <Text style={styles.emptyText}>No frequent foods set up. Add them in Settings → Frequent Foods.</Text>
        </View>
      )}
    </GlassCard>
  );

  const renderAiLogger = () => (
    <GlassCard>
      <View style={styles.aiHeader}>
        <Text style={styles.sectionTitle}>AI Deviation Log</Text>
        <View style={styles.scannerRow}>
          <Ionicons name="camera-outline" size={14} color={Colors.accent} />
          <Text style={styles.scannerIcon}>Scan Label</Text>
        </View>
      </View>
      <TextInput
        style={[styles.input, styles.aiInput]}
        value={aiInput} onChangeText={setAiInput}
        placeholder="Tell me what you ate..."
        placeholderTextColor={Colors.textMuted} multiline
      />
      <SquircleButton title={aiLoading ? 'Estimating...' : 'Estimate Macros'} onPress={handleAiEstimate} loading={aiLoading} style={{ marginTop: 8 }} />
      {aiResult && (
        <View style={styles.aiResult}>
          <Text style={styles.aiResultTitle}>{aiResult.description}</Text>
          <View style={styles.aiMacroRow}>
            <Text style={[styles.aiMacro, { color: Colors.accent }]}>{aiResult.calories} kcal</Text>
            <Text style={[styles.aiMacro, { color: Colors.danger }]}>P: {aiResult.protein}g</Text>
            <Text style={[styles.aiMacro, { color: Colors.success }]}>C: {aiResult.carbs}g</Text>
            <Text style={[styles.aiMacro, { color: Colors.warning }]}>F: {aiResult.fat}g</Text>
          </View>
          {(aiResult.fiber || aiResult.vitaminC || aiResult.iron || aiResult.calcium) ? (
            <View style={styles.microRow}>
              {aiResult.fiber > 0 && <Text style={styles.microTag}>Fiber: {aiResult.fiber}g</Text>}
              {aiResult.vitaminC > 0 && <Text style={styles.microTag}>Vit C: {aiResult.vitaminC}mg</Text>}
              {aiResult.vitaminB12 > 0 && <Text style={styles.microTag}>B12: {aiResult.vitaminB12}mcg</Text>}
              {aiResult.iron > 0 && <Text style={styles.microTag}>Iron: {aiResult.iron}mg</Text>}
              {aiResult.calcium > 0 && <Text style={styles.microTag}>Ca: {aiResult.calcium}mg</Text>}
            </View>
          ) : null}
          <SquircleButton title="Add to Today" variant="success" onPress={addAiResult} style={{ marginTop: Spacing.sm }} />
        </View>
      )}
    </GlassCard>
  );

  const renderEaten = () => (
    <>
      {selectedLog.foodEntries.length > 0 ? (
        <GlassCard>
          {selectedLog.foodEntries.map((entry, idx) => (
            <View key={entry.id || idx} style={styles.foodLogItem}>
              <View style={styles.foodLogLeft}>
                <Text style={styles.foodLogTime}>{entry.time}</Text>
              </View>
              <View style={styles.foodLogCenter}>
                <Text style={styles.foodLogName} numberOfLines={1}>{entry.description}</Text>
                <View style={styles.foodLogMacros}>
                  <Text style={[styles.foodLogMacro, { color: Colors.accent }]}>{entry.calories}kcal</Text>
                  <Text style={[styles.foodLogMacro, { color: Colors.danger }]}>P:{entry.protein}</Text>
                  <Text style={[styles.foodLogMacro, { color: Colors.success }]}>C:{entry.carbs}</Text>
                  <Text style={[styles.foodLogMacro, { color: Colors.warning }]}>F:{entry.fat}</Text>
                </View>
              </View>
            </View>
          ))}
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={[styles.totalValue, { color: Colors.accent }]}>{selectedLog.calories} kcal</Text>
            <Text style={[styles.totalValue, { color: Colors.danger }]}>P: {Math.round(selectedLog.protein)}g</Text>
            <Text style={[styles.totalValue, { color: Colors.success }]}>C: {Math.round(selectedLog.carbs)}g</Text>
          </View>
        </GlassCard>
      ) : (
        <GlassCard>
          <Text style={styles.emptyText}>{isToday ? 'Nothing logged yet today.' : `Nothing logged for ${selectedDateLabel}.`} Use Quick Log or AI Logger!</Text>
        </GlassCard>
      )}
    </>
  );

  const renderMacros = () => (
    <>
      <RangeSelector value={calorieRange} onChange={setCalorieRange} />
      <GlassCard><Text style={styles.chartLabel}>Calories</Text><MiniChart data={calorieChart.data} labels={calorieChart.labels} color={Colors.accent} /></GlassCard>
      <GlassCard><Text style={styles.chartLabel}>Protein (g)</Text><MiniChart data={proteinChart.data} labels={proteinChart.labels} color={Colors.danger} /></GlassCard>
      <GlassCard><Text style={styles.chartLabel}>Carbs (g)</Text><MiniChart data={carbChart.data} labels={carbChart.labels} color={Colors.success} /></GlassCard>
      <GlassCard><Text style={styles.chartLabel}>Fat (g)</Text><MiniChart data={fatChart.data} labels={fatChart.labels} color={Colors.warning} /></GlassCard>
      <GlassCard><Text style={styles.chartLabel}>Water (ml)</Text><MiniChart data={waterChart.data} labels={waterChart.labels} color="#38BDF8" /></GlassCard>
    </>
  );

  const renderMicros = () => (
    <>
      <GlassCard>
        <Text style={styles.chartLabel}>{isToday ? 'Today' : selectedDateLabel}</Text>
        <VitaminBar name="Vitamin C" value={selectedLog.vitaminC || 0} unit="mg" target={90} />
        <VitaminBar name="Vitamin B12" value={selectedLog.vitaminB12 || 0} unit="mcg" target={2.4} />
        <VitaminBar name="Iron" value={selectedLog.iron || 0} unit="mg" target={8} />
        <VitaminBar name="Calcium" value={selectedLog.calcium || 0} unit="mg" target={1000} />
        <VitaminBar name="Fiber" value={selectedLog.fiber || 0} unit="g" target={25} />
        <VitaminBar name="Sodium" value={selectedLog.sodium || 0} unit="mg" target={2300} />

        {/* Dynamic Extended Supplements */}
        {EXTRA_MICROS.map(m => {
          const val = (selectedLog as any)[m.key];
          if (!val || val <= 0) return null;
          return <VitaminBar key={m.key} name={m.label} value={val} unit={m.unit} target={m.target} />;
        })}
      </GlassCard>
      <RangeSelector value={microRange} onChange={setMicroRange} />
      <GlassCard><Text style={styles.chartLabel}>Vitamin C (mg)</Text><MiniChart data={vitCChart.data} labels={vitCChart.labels} color="#FB923C" /></GlassCard>
      <GlassCard><Text style={styles.chartLabel}>Iron (mg)</Text><MiniChart data={ironChart.data} labels={ironChart.labels} color={Colors.danger} /></GlassCard>
      <GlassCard><Text style={styles.chartLabel}>Calcium (mg)</Text><MiniChart data={calciumChart.data} labels={calciumChart.labels} color="#E2E8F0" /></GlassCard>
      <GlassCard><Text style={styles.chartLabel}>Fiber (g)</Text><MiniChart data={fiberChart.data} labels={fiberChart.labels} color={Colors.success} /></GlassCard>
    </>
  );

  const sectionContent: Record<LogSection, () => React.ReactNode> = {
    budget: renderBudget,
    quick: renderQuickLog,
    ai: renderAiLogger,
    eaten: renderEaten,
    macros: renderMacros,
    micros: renderMicros,
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Daily Log</Text>
            <View style={styles.dateNavRow}>
              <TouchableOpacity onPress={goPrevDay} disabled={!canGoBack} style={styles.dateNavBtn}>
                <Ionicons name="chevron-back" size={18} color={canGoBack ? Colors.text : Colors.textMuted} />
              </TouchableOpacity>
              <Text style={styles.date}>{isToday ? 'Today' : selectedDateLabel}</Text>
              <TouchableOpacity onPress={goNextDay} disabled={!canGoForward} style={styles.dateNavBtn}>
                <Ionicons name="chevron-forward" size={18} color={canGoForward ? Colors.text : Colors.textMuted} />
              </TouchableOpacity>
            </View>
          </View>
          <TouchableOpacity
            style={[styles.restDayBtn, selectedLog.isRestDay && styles.restDayBtnActive]}
            onPress={toggleRestDay}
          >
            <Ionicons name={selectedLog.isRestDay ? 'bed-outline' : 'barbell-outline'} size={16} color={selectedLog.isRestDay ? Colors.warning : Colors.textSecondary} />
            {selectedLog.isRestDay && <Text style={styles.restDayText}>Rest</Text>}
          </TouchableOpacity>
        </View>

        {!isToday && (
          <TouchableOpacity style={styles.backToTodayPill} onPress={() => setSelectedDate(today)}>
            <Ionicons name="time-outline" size={13} color={Colors.accent} />
            <Text style={styles.backToTodayText}>Editing a past day — tap to return to Today</Text>
          </TouchableOpacity>
        )}

        {/* ═══════ SECTION GRID — all 6 visible at once, no scrolling to discover them ═══════ */}
        <View style={styles.tabGrid}>
          {SECTIONS.map(sec => {
            const isActive = activeSection === sec.key;
            const onPress = () => {
              LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
              Haptics.selectionAsync();
              setActiveSection(sec.key);
            };
            if (isActive) {
              return (
                <TouchableOpacity key={sec.key} style={styles.tabGridItem} onPress={onPress}>
                  <LinearGradient colors={Gradients.accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.tabPill}>
                    <Text style={[styles.tabLabel, styles.tabLabelActive]}>{sec.label}</Text>
                  </LinearGradient>
                </TouchableOpacity>
              );
            }
            return (
              <TouchableOpacity key={sec.key} style={styles.tabGridItem} onPress={onPress}>
                <View style={styles.tabPill}>
                  <Text style={styles.tabLabel}>{sec.label}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Active section content */}
        {sectionContent[activeSection]()}

        <View style={{ height: activeSection === 'quick' && activeTileCount > 0 ? 100 : 40 }} />
      </ScrollView>

      {/* Fixed "Add Selection" bar for Quick Log — stays visible without
          scrolling, regardless of how many frequent-food tiles there are. */}
      {activeSection === 'quick' && activeTileCount > 0 && (
        <View style={styles.quickSyncRow}>
          <View style={styles.quickSyncDetails}>
            <Text style={styles.quickSyncItems}>{activeTileCount} items pending</Text>
            <Text style={styles.quickSyncCals}>{tileTotals.calories} kcal total</Text>
          </View>
          <SquircleButton title="Add Selection" variant="success" onPress={() => { syncTiles(); }} style={{ flex: 1 }} />
        </View>
      )}

      {/* Weight Popup */}
      <Modal visible={showWeightPopup} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <GlassCard style={styles.weightCard}>
            <Text style={styles.weightTitle}>Weigh-In Time</Text>
            <Text style={styles.weightDesc}>About 3x a week — log your weight (and body fat %, if you've got a reading) to keep the brain accurate.</Text>
            {(weightFromHealth || bodyFatFromHealth) && (
              <Text style={styles.healthSyncNote}>
                {weightFromHealth && bodyFatFromHealth ? 'Weight & body fat synced from Health.' : weightFromHealth ? 'Weight synced from Health — add body fat if you have it.' : 'Body fat synced from Health — add your weight.'}
              </Text>
            )}
            <TextInput
              style={[styles.input, styles.weightInput]}
              value={popupWeight} onChangeText={t => { setPopupWeight(t); setWeightFromHealth(false); }}
              keyboardType="numeric" placeholder="e.g. 75.5"
              placeholderTextColor={Colors.textMuted} autoFocus={!weightFromHealth}
            />
            <Text style={styles.weightUnit}>kg</Text>
            <TextInput
              style={[styles.input, styles.weightInput, { marginTop: Spacing.sm }]}
              value={popupBodyFat} onChangeText={t => { setPopupBodyFat(t); setBodyFatFromHealth(false); }}
              keyboardType="numeric" placeholder="Body fat % (optional)"
              placeholderTextColor={Colors.textMuted}
            />
            {profile?.healthSyncEnabled && !(weightFromHealth && bodyFatFromHealth) && (
              <TouchableOpacity onPress={tryHealthSync} style={styles.healthSyncBtn}>
                <Text style={styles.healthSyncLink}>Measure & Sync from Health</Text>
              </TouchableOpacity>
            )}
            <View style={styles.weightActions}>
              <TouchableOpacity style={styles.skipBtn} onPress={skipWeight}>
                <Text style={styles.skipText}>Skip</Text>
              </TouchableOpacity>
              <SquircleButton title="Save Weight" onPress={submitWeight} style={{ flex: 1 }} />
            </View>
          </GlassCard>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

// ——— Vitamin Progress Bar (Neon Purple Fill) ———
function VitaminBar({ name, value, unit, target }: { name: string; value: number; unit: string; target: number }) {
  const Colors = useThemeColors();
  const vitStyles = useMemo(() => makeVitStyles(Colors), [Colors]);
  const pct = Math.min(100, Math.round((value / target) * 100));
  // Replace typical green/red with Neon Purple fill effect.
  const color = Colors.accent;
  return (
    <View style={vitStyles.row}>
      <View style={[vitStyles.barBg, { width: `${pct}%`, backgroundColor: Colors.accentDim }]} />
      <View style={vitStyles.content}>
        <Text style={vitStyles.name}>{name}</Text>
        <Text style={[vitStyles.value, { color }]}>
          {typeof value === 'number' && value % 1 !== 0 ? value.toFixed(1) : value}{unit} <Text style={vitStyles.pctTag}>({pct}%)</Text>
        </Text>
      </View>
    </View>
  );
}

function recalcTotals(entries: FoodEntry[]) {
  let cal = 0, prot = 0, carb = 0, fat = 0, fiber = 0;
  let vitA = 0, vitC = 0, vitD = 0, vitB12 = 0, iron = 0, calcium = 0, sodium = 0;
  
  const ext: Record<string, number> = {};
  for (const m of EXTRA_MICROS) ext[m.key] = 0;

  for (const e of entries) {
    cal += e.calories; prot += e.protein; carb += e.carbs; fat += e.fat;
    fiber += e.fiber || 0; vitA += e.vitaminA || 0; vitC += e.vitaminC || 0;
    vitD += e.vitaminD || 0; vitB12 += e.vitaminB12 || 0;
    iron += e.iron || 0; calcium += e.calcium || 0; sodium += e.sodium || 0;
    
    for (const m of EXTRA_MICROS) {
      if ((e as any)[m.key]) ext[m.key] += (e as any)[m.key];
    }
  }
  
  const result: any = {
    calories: Math.round(cal), protein: Math.round(prot), carbs: Math.round(carb), fat: Math.round(fat),
    fiber: Math.round(fiber), vitaminA: Math.round(vitA), vitaminC: Math.round(vitC),
    vitaminD: Math.round(vitD * 10) / 10, vitaminB12: Math.round(vitB12 * 10) / 10,
    iron: Math.round(iron * 10) / 10, calcium: Math.round(calcium), sodium: Math.round(sodium),
  };
  
  for (const m of EXTRA_MICROS) {
    result[m.key] = Math.round(ext[m.key] * 10) / 10;
  }
  
  return result;
}

const makeVitStyles = (Colors: ColorPalette) => StyleSheet.create({
  row: { height: 44, justifyContent: 'center', marginBottom: 8, borderRadius: BorderRadius.md, backgroundColor: Colors.surfaceLight, overflow: 'hidden' },
  barBg: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRightWidth: 1, borderRightColor: Colors.accent },
  content: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.md },
  name: { color: Colors.text, fontSize: FontSize.sm, fontWeight: '700' },
  value: { fontSize: FontSize.sm, fontWeight: '800' },
  pctTag: { color: Colors.textMuted, fontSize: FontSize.xs },
});

const makeStyles = (Colors: ColorPalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Spacing.lg, paddingTop: 60 },

  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.sm },
  title: { color: Colors.text, fontSize: FontSize.xxl, fontWeight: '800' },
  date: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '600' },
  dateNavRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  dateNavBtn: { padding: 2 },
  backToTodayPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    backgroundColor: Colors.accentDim, borderRadius: BorderRadius.full,
    paddingHorizontal: 12, paddingVertical: 6, marginBottom: Spacing.md,
    borderWidth: 1, borderColor: Colors.accentGlow,
  },
  backToTodayText: { color: Colors.accentLight, fontSize: 11, fontWeight: '700' },

  restDayBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: BorderRadius.md, backgroundColor: Colors.surface, borderWidth: 1.5, borderColor: Colors.border },
  restDayBtnActive: { borderColor: Colors.warning, backgroundColor: Colors.warningDim },
  restDayText: { color: Colors.text, fontSize: FontSize.sm, fontWeight: '700' },

  // Section grid — 3 columns x 2 rows, every option visible without scrolling
  tabGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: Spacing.lg, rowGap: 8 },
  tabGridItem: { width: '32%' },
  tabPill: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 10, paddingHorizontal: 8, borderRadius: BorderRadius.full,
    backgroundColor: Colors.cardFill, borderWidth: 1, borderColor: Colors.cardBorder,
  },
  tabIcon: { fontSize: 15 },
  tabLabel: { color: Colors.textSecondary, fontSize: 12, fontWeight: '700' },
  // Colors.bg (not a fixed white) — the monochrome accent gradient flips
  // light<->dark between themes, and bg is always its correct inverse.
  tabLabelActive: { color: Colors.bg },

  budgetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  budgetLabel: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '600' },
  budgetValue: { fontSize: FontSize.lg, fontWeight: '800' },
  macroMini: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.sm },
  macroTag: { fontSize: FontSize.xs, fontWeight: '700' },

  waterHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  waterAmount: { color: '#38BDF8', fontSize: FontSize.sm, fontWeight: '700' },
  waterRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.sm },
  waterGlasses: { flexDirection: 'row', flexWrap: 'wrap', gap: 2, flex: 1 },
  waterBtns: { flexDirection: 'row', gap: 6 },
  waterBtn: { width: 36, height: 36, borderRadius: 12, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.border },
  waterBtnAdd: { width: 'auto' as any, paddingHorizontal: 12, borderColor: '#38BDF8' },
  waterBtnText: { color: Colors.text, fontSize: 16, fontWeight: '700' },

  sectionTitle: { color: Colors.text, fontSize: FontSize.md, fontWeight: '700', marginBottom: Spacing.md },
  
  // Quick List (Image 2 Match)
  quickListItem: { flexDirection: 'row', alignItems: 'center', padding: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border },
  quickListEmoji: { fontSize: 28, marginRight: Spacing.md },
  quickListCenter: { flex: 1, justifyContent: 'center' },
  quickListName: { color: Colors.text, fontSize: FontSize.md, fontWeight: '600', marginBottom: 4 },
  quickListMacros: { flexDirection: 'row', alignItems: 'center' },
  quickListMacroText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '500' },
  quickListMacroDot: { color: Colors.textMuted, fontSize: FontSize.sm },
  stepperContainer: { flexDirection: 'row', alignItems: 'center' },
  stepperBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.border },
  stepperBtnAdd: { backgroundColor: Colors.surfaceLight, borderColor: Colors.surfaceLight },
  stepperIcon: { color: Colors.text, fontSize: 16, fontWeight: '700', marginTop: -2 },
  stepperIconAdd: { color: Colors.text, fontSize: 18, fontWeight: '700', marginTop: -2 },
  stepperInput: {
    color: Colors.text, fontSize: FontSize.sm, fontWeight: '800', minWidth: 36, textAlign: 'center',
    backgroundColor: Colors.surface, borderRadius: BorderRadius.sm, borderWidth: 1, borderColor: Colors.border, paddingVertical: 4, marginHorizontal: 4,
  },
  stepperValue: { width: 30, textAlign: 'center', color: Colors.text, fontSize: FontSize.md, fontWeight: '800' },
  quickSyncRow: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    flexDirection: 'row', alignItems: 'center',
    padding: Spacing.md, paddingBottom: 36,
    borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.surfaceLight,
  },
  quickSyncDetails: { marginRight: Spacing.md },
  quickSyncItems: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '800', textTransform: 'uppercase' },
  quickSyncCals: { color: Colors.accent, fontSize: FontSize.md, fontWeight: '900' },

  input: { backgroundColor: Colors.surface, borderRadius: BorderRadius.md, padding: Spacing.md, color: Colors.text, fontSize: FontSize.md, borderWidth: 1, borderColor: Colors.border, fontWeight: '600' },
  aiInput: { minHeight: 50, textAlignVertical: 'top' },
  aiResult: { marginTop: Spacing.md, backgroundColor: Colors.surface, borderRadius: BorderRadius.md, padding: Spacing.md },
  aiResultTitle: { color: Colors.text, fontSize: FontSize.md, fontWeight: '700', marginBottom: 8 },
  aiMacroRow: { flexDirection: 'row', gap: Spacing.md, flexWrap: 'wrap' },
  aiMacro: { fontSize: FontSize.sm, fontWeight: '700' },
  microRow: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap', marginTop: 8 },
  microTag: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '600', backgroundColor: Colors.surfaceLight, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },

  foodLogItem: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  foodLogLeft: { alignItems: 'center', width: 40 },
  foodLogTime: { color: Colors.textMuted, fontSize: 10, fontWeight: '700' },
  foodLogCenter: { flex: 1 },
  foodLogName: { color: Colors.text, fontSize: FontSize.sm, fontWeight: '700' },
  foodLogMacros: { flexDirection: 'row', gap: 8, marginTop: 3 },
  foodLogMacro: { fontSize: 10, fontWeight: '700' },
  totalRow: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.md, paddingTop: Spacing.sm },
  totalLabel: { color: Colors.text, fontSize: FontSize.sm, fontWeight: '800' },
  totalValue: { fontSize: FontSize.sm, fontWeight: '700' },
  emptyText: { color: Colors.textMuted, fontSize: FontSize.sm, textAlign: 'center', paddingVertical: Spacing.lg },

  aiHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  scannerRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  scannerIcon: { color: Colors.accent, fontSize: FontSize.sm, fontWeight: '800' },

  // Charts
  rangeRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  rangeBtn: { flex: 1, paddingVertical: 8, borderRadius: BorderRadius.md, backgroundColor: Colors.surface, alignItems: 'center', borderWidth: 1, borderColor: Colors.border },
  rangeBtnActive: { borderColor: Colors.accent, backgroundColor: Colors.accentDim },
  rangeBtnText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '700' },
  rangeBtnTextActive: { color: Colors.accent },
  chartLabel: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '800', marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.5 },
  noData: { color: Colors.textMuted, fontSize: FontSize.sm, textAlign: 'center', paddingVertical: Spacing.lg },

  // Weight popup
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center', padding: Spacing.xl },
  weightCard: { width: '100%', alignItems: 'center', padding: Spacing.xl },
  weightTitle: { color: Colors.text, fontSize: FontSize.xl, fontWeight: '800', marginBottom: 8 },
  weightDesc: { color: Colors.textSecondary, fontSize: FontSize.sm, textAlign: 'center', marginBottom: Spacing.lg },
  healthSyncNote: { color: Colors.success, fontSize: FontSize.xs, fontWeight: '700', marginBottom: Spacing.sm },
  healthSyncBtn: { marginTop: Spacing.sm },
  healthSyncLink: { color: Colors.accent, fontSize: FontSize.xs, fontWeight: '700' },
  weightInput: { width: 150, textAlign: 'center', fontSize: FontSize.xl, fontWeight: '800' },
  weightUnit: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: '700', marginTop: 4 },
  weightActions: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.lg, width: '100%' },
  skipBtn: { flex: 0.5, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },
  skipText: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: '700' },
});
