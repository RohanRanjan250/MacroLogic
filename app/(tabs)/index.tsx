import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LineChart } from 'react-native-chart-kit';
import GlassCard from '../../src/components/GlassCard';
import SquircleButton from '../../src/components/SquircleButton';
import StatCard from '../../src/components/StatCard';
import SvgRing from '../../src/components/SvgRing';
import FeatureTour from '../../src/components/FeatureTour';
import { evaluateEpoch, generateInsights, runTruthCheck, getNextBlockStrategy, recomputeTargets, checkGoalSafety, checkGoalCompletion } from '../../src/lib/brain';
import { calcExpenditure, checkAutoAdjust, getCalorieStreak, getCreatineStreak, getProteinStreak, getWaterStreak, getWeightTrend, getBodyFatTrend } from '../../src/lib/expenditure';
import { readLatestBodyComposition } from '../../src/lib/health';
import { refreshMealReminders, refreshBodyCompReminder } from '../../src/lib/notifications';
import { useStore } from '../../src/store';
import { BorderRadius, FontSize, Spacing, ColorPalette } from '../../src/theme';
import { useThemeColors } from '../../src/themeContext';
import { localDateStr } from '../../src/lib/date';

const SCREEN_W = Dimensions.get('window').width;

type ChartRange = '1W' | '1M' | '6M' | '1Y' | 'All';

/** Slices a {dates,raw,smoothed} trend to the selected range and derives the
 *  average/difference/date-range summary shown above the chart. Shared by
 *  the weight and body-fat charts, which are otherwise identical in shape. */
function buildChartRangeData(trend: { dates: string[]; raw: number[]; smoothed: number[] }, graphRange: ChartRange) {
  let days = 30;
  if (graphRange === '1W') days = 7;
  if (graphRange === '1M') days = 30;
  if (graphRange === '6M') days = 180;
  if (graphRange === '1Y') days = 365;
  if (graphRange === 'All') days = trend.dates.length;

  const sliceDates = trend.dates.slice(-days);
  const sliceSmoothed = trend.smoothed.slice(-days);
  const sliceRaw = trend.raw.slice(-days);

  const validRaw = sliceRaw.filter(r => r > 0);
  const average = validRaw.length > 0 ? (validRaw.reduce((a, b) => a + b, 0) / validRaw.length).toFixed(1) : '—';
  const difference = validRaw.length > 1 ? (validRaw[validRaw.length - 1] - validRaw[0]).toFixed(1) : '—';
  const dateStr = sliceDates.length > 1 ? `${sliceDates[0]} - ${sliceDates[sliceDates.length - 1]}` : '—';

  return { dates: sliceDates, smoothed: sliceSmoothed, raw: sliceRaw, average, difference, dateStr };
}

export default function DashboardScreen() {
  const Colors = useThemeColors();
  const styles = useMemo(() => makeStyles(Colors), [Colors]);
  const { profile, dailyLogs, workoutLogs, insights, epochSnapshots, addInsight, setProfile, addEpochSnapshot, updateDailyLog } = useStore();

  const expenditure = useMemo(() => calcExpenditure(dailyLogs), [dailyLogs]);
  const trend = useMemo(() => getWeightTrend(dailyLogs), [dailyLogs]);
  const bodyFatTrend = useMemo(() => getBodyFatTrend(dailyLogs), [dailyLogs]);
  const proteinStreak = useMemo(() => getProteinStreak(dailyLogs, profile?.protein || 150), [dailyLogs, profile]);
  const calorieStreak = useMemo(() => getCalorieStreak(dailyLogs, profile?.calorieBudget || 2500), [dailyLogs, profile]);
  const waterStreak = useMemo(() => getWaterStreak(dailyLogs), [dailyLogs]);
  const creatineStreak = useMemo(() => getCreatineStreak(dailyLogs), [dailyLogs]);

  const autoAdj = useMemo(
    () => profile ? checkAutoAdjust(dailyLogs, profile) : null,
    [dailyLogs, profile]
  );

  const [graphRange, setGraphRange] = React.useState<'1W' | '1M' | '6M' | '1Y' | 'All'>('1M');
  // One shared "i" popup for the whole screen — opened as a real overlay
  // (not an inline expanding bubble) and dismissed the moment the user
  // scrolls, instead of sitting open until tapped again.
  const [activeInfoPopup, setActiveInfoPopup] = React.useState<string | null>(null);

  useEffect(() => {
    if (!profile || dailyLogs.length < 3) return;

    let profileUpdates: Partial<typeof profile> = {};
    let shouldUpdateProfile = false;
    let targetsRecomputedThisRun = false;

    // Keep profile.weight synced to the latest smoothed weigh-in. Protein
    // sizing and the bulk/cut rate sizing below both key off current body
    // weight — previously this stayed frozen at whatever was entered during
    // onboarding, so as someone actually gained or lost weight, their
    // protein target and surplus/deficit sizing silently went stale.
    const latestSmoothedWeight = trend.smoothed.length
      ? Math.round(trend.smoothed[trend.smoothed.length - 1] * 10) / 10
      : null;
    let workingProfile = profile;
    if (latestSmoothedWeight != null && Math.abs(latestSmoothedWeight - profile.weight) >= 0.1) {
      profileUpdates.weight = latestSmoothedWeight;
      shouldUpdateProfile = true;
      workingProfile = { ...profile, weight: latestSmoothedWeight };
    }

    // Day 7: first real measurement, unlocks the rest of the system.
    if (dailyLogs.length >= 7 && !workingProfile.firstWeekLockout) {
      const firstWeek = dailyLogs.slice(0, 7);
      const validCals = firstWeek.filter(l => l.calories > 0);
      const validWeights = firstWeek.filter(l => l.weight != null);
      if (validCals.length >= 5 && validWeights.length >= 2) {
         const startW = validWeights[0].weight!;
         const endW = validWeights[validWeights.length - 1].weight!;
         const weightDelta = endW - startW;
         const totalCals = validCals.reduce((s, l) => s + l.calories, 0);
         const days = validCals.length;
         const trueTDEE = Math.round((totalCals - (weightDelta * 7700)) / days);

         const recomputed = recomputeTargets(workingProfile, trueTDEE, epochSnapshots.length);
         profileUpdates.firstWeekLockout = true;
         profileUpdates.learnedExpenditure = recomputed.tdee;
         profileUpdates.calorieBudget = recomputed.calorieBudget;
         profileUpdates.protein = recomputed.protein;
         profileUpdates.fat = recomputed.fat;
         profileUpdates.carbs = recomputed.carbs;
         shouldUpdateProfile = true;
         targetsRecomputedThisRun = true;
      }
    }

    // Every 21 days: the structural block review (quality score, strategy
    // insight) — still feeds the SAME recomputeTargets path as everything
    // else now, instead of its own separate ad hoc rewrite.
    let latestEpoch = epochSnapshots.length ? epochSnapshots[epochSnapshots.length - 1] : null;
    if (dailyLogs.length >= 21) {
      const evalRes = evaluateEpoch(dailyLogs, workoutLogs, workingProfile);
      if (evalRes && !epochSnapshots.some(e => e.id === evalRes.snapshot.id)) {
        addEpochSnapshot(evalRes.snapshot);
        latestEpoch = evalRes.snapshot;
        if (evalRes.hardBaselineLock) {
          const { snapshot, hardBaselineLock } = evalRes;
          const strategyInsight = getNextBlockStrategy(snapshot);
          const recomputed = recomputeTargets(workingProfile, hardBaselineLock, epochSnapshots.length + 1);

          let calorieBudget = recomputed.calorieBudget;
          if (strategyInsight?.title.includes('Dirty Bulk Warning')) calorieBudget -= 200;
          if (strategyInsight?.title.includes('Stagnant Strength')) calorieBudget += 150;
          if (strategyInsight?.title.includes('EMERGENCY MUSCLE SPARING')) calorieBudget = recomputed.calorieBudget; // drop back to the plain recompute

          profileUpdates.learnedExpenditure = recomputed.tdee;
          profileUpdates.calorieBudget = Math.round(calorieBudget);
          profileUpdates.protein = strategyInsight?.title.includes('EMERGENCY MUSCLE SPARING')
            ? Math.round(workingProfile.weight * 2.6)
            : recomputed.protein;
          profileUpdates.fat = recomputed.fat;
          profileUpdates.carbs = recomputed.carbs;
          shouldUpdateProfile = true;
          targetsRecomputedThisRun = true;
        }
      }
    }

    const newInsights = generateInsights(dailyLogs, workoutLogs, workingProfile, epochSnapshots);
    for (const ins of newInsights) {
      if (ins) addInsight(ins);
    }

    // Metabolic Mirror — now runs the SAME recompute path on every change,
    // not just at day-7/day-21. This is what makes the target move
    // continuously instead of sitting frozen for ~3 weeks at a time. It's
    // also how weight gain/loss AND training changes actually show up here:
    // runTruthCheck measures expenditure purely from calories-in vs.
    // weight-trend-out, so a heavier body (or a harder training block)
    // needing more calories to hold steady raises the measured number
    // automatically — no separate "weight effect" or "exercise effect" term
    // is needed, it's baked into the measurement itself.
    const truth = runTruthCheck(dailyLogs, workingProfile);
    if (truth && truth.delta !== 0 && !targetsRecomputedThisRun) {
      const recomputed = recomputeTargets(workingProfile, truth.newExpenditure, epochSnapshots.length);
      profileUpdates.learnedExpenditure = recomputed.tdee;
      profileUpdates.calorieBudget = recomputed.calorieBudget;
      profileUpdates.protein = recomputed.protein;
      profileUpdates.fat = recomputed.fat;
      profileUpdates.carbs = recomputed.carbs;
      shouldUpdateProfile = true;
    }

    // Goal safety rail — warn, then auto-correct if ignored for 7 days.
    const safety = checkGoalSafety({ ...workingProfile, ...profileUpdates }, latestEpoch);
    if (safety.warning) addInsight(safety.warning);
    if (safety.autoCorrection) addInsight(safety.autoCorrection);
    if (Object.keys(safety.profileUpdates).length > 0) {
      profileUpdates = { ...profileUpdates, ...safety.profileUpdates };
      shouldUpdateProfile = true;
    }

    // Goal completion — within tolerance of targetWeight switches to
    // maintenance automatically and asks (once) for a new target; ignoring
    // that prompt just means maintenance continues, which is the intended
    // fallback, not an error state.
    const completion = checkGoalCompletion({ ...workingProfile, ...profileUpdates });
    if (completion.insight) addInsight(completion.insight);
    if (Object.keys(completion.profileUpdates).length > 0) {
      const maintainProfile = { ...workingProfile, ...profileUpdates, ...completion.profileUpdates };
      const recomputed = recomputeTargets(maintainProfile, workingProfile.learnedExpenditure || workingProfile.tdee, epochSnapshots.length);
      profileUpdates = {
        ...profileUpdates, ...completion.profileUpdates,
        calorieBudget: recomputed.calorieBudget, protein: recomputed.protein,
        fat: recomputed.fat, carbs: recomputed.carbs,
      };
      shouldUpdateProfile = true;
    }

    if (shouldUpdateProfile) {
      setProfile({ ...profile, ...profileUpdates });
    }
  }, [dailyLogs.length, workoutLogs.length]);

  // Unread insight count, for the notification bell badge
  const unreadInsightCount = useMemo(
    () => insights.filter(i => !i.dismissed).length,
    [insights]
  );

  // Time & Selection
  const today = localDateStr();
  const [selectedDate, setSelectedDate] = React.useState(today);

  const selectedLog = dailyLogs.find(l => l.date === selectedDate);
  const budget = profile?.calorieBudget || 2500;
  const consumed = selectedLog?.calories || 0;
  const remaining = Math.max(0, budget - consumed);

  const displayExpenditure = profile?.learnedExpenditure || expenditure || 2500;
  const calDifference = consumed - displayExpenditure;
  const expenditureInfoText = `Expenditure is what you burn at maintenance — your daily budget already adds your ${profile?.goal === 'cut' ? 'cut deficit' : profile?.goal === 'bulk' ? 'bulk surplus' : 'maintenance'} on top of it, which is why the two numbers differ.`;

  // Body Composition Audit Logic
  const oldestLog = dailyLogs.length > 0 ? dailyLogs[0].date : today;
  const daysSinceStart = Math.floor((new Date(today).getTime() - new Date(oldestLog).getTime()) / (1000 * 60 * 60 * 24));

  const logsWithComp = dailyLogs.filter(l => l.bodyFat && l.muscleMass);
  const lastCompLog = logsWithComp.length > 0 ? logsWithComp[logsWithComp.length - 1].date : oldestLog;
  const daysSinceLastComp = Math.floor((new Date(today).getTime() - new Date(lastCompLog).getTime()) / (1000 * 60 * 60 * 24));

  const needsPassiveComp = daysSinceStart >= 7 && daysSinceLastComp >= 7;
  const needsMandatoryComp = daysSinceStart >= 21 && daysSinceLastComp >= 21;

  const [inputFat, setInputFat] = React.useState('');
  const [inputMuscle, setInputMuscle] = React.useState('');
  const [bodyFatFromHealth, setBodyFatFromHealth] = React.useState(false);
  const [healthSyncChecked, setHealthSyncChecked] = React.useState(false);

  // If Health Connect/Apple Health is linked, try to auto-fill body fat %
  // the moment this card becomes relevant — so most of the time the user
  // only has to type in the one field that never comes through a health
  // store anyway (skeletal muscle mass).
  const attemptHealthSync = React.useCallback(async () => {
    if (!profile?.healthSyncEnabled) return;
    const reading = await readLatestBodyComposition();
    if (reading.bodyFat != null) {
      setInputFat(String(reading.bodyFat));
      setBodyFatFromHealth(true);
    }
  }, [profile?.healthSyncEnabled]);

  React.useEffect(() => {
    if (needsPassiveComp && !healthSyncChecked) {
      setHealthSyncChecked(true);
      attemptHealthSync();
    }
  }, [needsPassiveComp, healthSyncChecked, attemptHealthSync]);

  // Reminder notifications — re-evaluated whenever today's log or the
  // body-comp audit state changes, so they always reflect current reality
  // instead of a schedule set once and forgotten.
  React.useEffect(() => {
    if (!profile?.notificationsEnabled) return;
    const todayLog = dailyLogs.find(l => l.date === today);
    refreshMealReminders(todayLog);
    refreshBodyCompReminder(needsPassiveComp, needsMandatoryComp);
  }, [profile?.notificationsEnabled, dailyLogs, needsPassiveComp, needsMandatoryComp]);

  const [showSegmental, setShowSegmental] = React.useState(false);
  const [segRightArm, setSegRightArm] = React.useState('');
  const [segLeftArm, setSegLeftArm] = React.useState('');
  const [segTrunk, setSegTrunk] = React.useState('');
  const [segRightLeg, setSegRightLeg] = React.useState('');
  const [segLeftLeg, setSegLeftLeg] = React.useState('');

  const submitBodyComp = async () => {
    const bf = parseFloat(inputFat);
    const smm = parseFloat(inputMuscle);
    if (isNaN(bf) || isNaN(smm)) return;

    if (profile) {
      const currentWeight = dailyLogs.find(l => l.date === today)?.weight || profile.weight;
      const lbm = currentWeight * (1 - bf / 100);
      const newBmr = Math.round(370 + (21.6 * lbm));

      let mult = 1.2;
      if (profile.intensity === 'light') mult = 1.375;
      if (profile.intensity === 'moderate') mult = 1.55;
      if (profile.intensity === 'very_active') mult = 1.725;
      if (profile.intensity === 'extra_active') mult = 1.9;

      const newTdee = Math.round(newBmr * mult);
      await setProfile({
        ...profile,
        weight: currentWeight,
        bmr: newBmr,
        tdee: newTdee,
        katchMcardleActive: true
      });
    }

    const segValues = [segRightArm, segLeftArm, segTrunk, segRightLeg, segLeftLeg].map(parseFloat);
    const segmentalFat = segValues.every(v => !isNaN(v))
      ? { rightArm: segValues[0], leftArm: segValues[1], trunk: segValues[2], rightLeg: segValues[3], leftLeg: segValues[4] }
      : undefined;

    await updateDailyLog(today, { bodyFat: bf, muscleMass: smm, ...(segmentalFat ? { segmentalFat } : {}) });
    setInputFat('');
    setInputMuscle('');
    setBodyFatFromHealth(false);
    setSegRightArm(''); setSegLeftArm(''); setSegTrunk(''); setSegRightLeg(''); setSegLeftLeg('');
  };

  // Week-range history — groups days into Mon-Sun weeks (earliest log, or ~12
  // weeks back if there's no history yet, through the current week), used by
  // both the date-range scroller and the dynamic macro-bar grid below.
  const weekScrollRef = useRef<ScrollView>(null);
  const todayStr = localDateStr();

  const mondayOf = (d: Date) => {
    const nd = new Date(d);
    const dow = nd.getDay();
    nd.setDate(nd.getDate() + (dow === 0 ? -6 : 1 - dow));
    nd.setHours(0, 0, 0, 0);
    return nd;
  };

  const weeks = useMemo(() => {
    const dayLetters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    const earliestLogDate = dailyLogs.length > 0 ? dailyLogs[0].date : null;
    const currentWeekStart = mondayOf(new Date());
    const naturalStart = earliestLogDate
      ? mondayOf(new Date(earliestLogDate))
      : new Date(currentWeekStart.getTime() - 11 * 7 * 86400000);
    // Always at least 4 weeks of range, even with little/no logged history —
    // a 1-week-wide scroller with empty space around it looked broken.
    const MIN_WEEKS = 4;
    const naturalWeekCount = Math.round((currentWeekStart.getTime() - naturalStart.getTime()) / (7 * 86400000)) + 1;
    const weekCount = Math.max(MIN_WEEKS, naturalWeekCount);
    const startWeekStart = naturalWeekCount >= MIN_WEEKS
      ? naturalStart
      : new Date(currentWeekStart.getTime() - (MIN_WEEKS - 1) * 7 * 86400000);

    return Array.from({ length: weekCount }).map((_, wi) => {
      const wStart = new Date(startWeekStart);
      wStart.setDate(wStart.getDate() + wi * 7);
      const days = Array.from({ length: 7 }).map((_, di) => {
        const d = new Date(wStart);
        d.setDate(d.getDate() + di);
        const ds = localDateStr(d);
        return { date: ds, letter: dayLetters[di], log: dailyLogs.find(l => l.date === ds), isFuture: ds > todayStr };
      });
      const label = `${wStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${new Date(days[6].date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
      return { startDate: days[0].date, endDate: days[6].date, label, days };
    });
  }, [dailyLogs]);

  const [selectedWeekIdx, setSelectedWeekIdx] = useState<number | null>(null);
  const effectiveWeekIdx = Math.min(selectedWeekIdx ?? weeks.length - 1, weeks.length - 1);
  const currentWeek = weeks[effectiveWeekIdx];

  // Land on the current week (the right edge) on first render, without animating the jump.
  useEffect(() => {
    requestAnimationFrame(() => weekScrollRef.current?.scrollToEnd({ animated: false }));
  }, [weeks.length > 0]);

  const MACRO_BARS = [
    { key: 'calories' as const, label: '🔥', color: '#3B82F6', target: budget },
    { key: 'protein' as const, label: 'P', color: Colors.danger, target: profile?.protein || 150 },
    { key: 'fat' as const, label: 'F', color: Colors.warning, target: profile?.fat || 70 },
    { key: 'carbs' as const, label: 'C', color: Colors.success, target: profile?.carbs || 250 },
  ];

  const chartData = useMemo(() => buildChartRangeData(trend, graphRange), [trend, graphRange]);
  const bodyFatChartData = useMemo(() => buildChartRangeData(bodyFatTrend, graphRange), [bodyFatTrend, graphRange]);

  return (
    <>
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      onScroll={() => activeInfoPopup && setActiveInfoPopup(null)}
      scrollEventThrottle={16}
    >
      <View style={styles.headerRow}>
        <Text style={styles.greetingTitle}>AuraFit</Text>
        <View style={styles.headerRight}>
          <TouchableOpacity style={styles.bellBtn} onPress={() => router.push('/notifications')}>
            <Ionicons name="notifications-outline" size={18} color={Colors.text} />
            {unreadInsightCount > 0 && (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>{unreadInsightCount > 9 ? '9+' : unreadInsightCount}</Text>
              </View>
            )}
          </TouchableOpacity>
          <View style={styles.streakBadge}>
            <Text style={styles.flameIconMini}>{calorieStreak} Days</Text>
          </View>
        </View>
      </View>

      {/* ——— DATE RANGE SCROLLER (one chip per week) ——— */}
      <ScrollView
        ref={weekScrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.calendarScroll}
        contentContainerStyle={styles.weekScrollContent}
      >
        {weeks.map((w, i) => {
          const isActive = i === effectiveWeekIdx;
          return (
            <TouchableOpacity
              key={w.startDate}
              style={[styles.weekChip, isActive && styles.weekChipActive]}
              onPress={() => setSelectedWeekIdx(i)}
            >
              <Text style={[styles.weekChipText, isActive && styles.weekChipTextActive]}>{w.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {needsPassiveComp && (
        <GlassCard style={[styles.bodyCompCard, { borderColor: needsMandatoryComp ? Colors.danger : Colors.accentSecondary }]}>
          <Text style={styles.bodyCompTitle}>Body Comp Audit</Text>
          <Text style={styles.bodyCompDesc}>
            {needsMandatoryComp
              ? "It's been 21 days — a body composition log is needed to unlock your insights again. Enter your body fat % and muscle mass below."
              : "It's been 7 days since your last body composition log."}
          </Text>

          {bodyFatFromHealth && (
            <Text style={styles.bodyCompSyncNote}>
              Body Fat % synced from Health — edit it below if you took a newer reading.
            </Text>
          )}
          <View style={styles.bodyCompInputRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Body Fat %"
              placeholderTextColor={Colors.textMuted}
              keyboardType="numeric"
              value={inputFat}
              onChangeText={t => { setInputFat(t); setBodyFatFromHealth(false); }}
            />
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Muscle Mass (kg)"
              placeholderTextColor={Colors.textMuted}
              keyboardType="numeric"
              value={inputMuscle}
              onChangeText={setInputMuscle}
            />
          </View>
          {profile?.healthSyncEnabled && (
            <TouchableOpacity onPress={attemptHealthSync} style={styles.bodyCompSyncBtn}>
              <Text style={styles.bodyCompSyncLink}>Measure & Sync from Health</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity onPress={() => setShowSegmental(v => !v)} style={styles.bodyCompToggleBtn}>
            <Text style={styles.bodyCompToggle}>
              {showSegmental ? 'Hide regional breakdown ▲' : 'Add regional breakdown (optional) ▼'}
            </Text>
          </TouchableOpacity>
          {showSegmental && (
            <View style={styles.bodyCompSegmental}>
              <Text style={styles.bodyCompHint}>
                From your InBody printout's per-body-part fat %. Fill in all five to track which region is changing fastest.
              </Text>
              <View style={styles.bodyCompInputRow}>
                <TextInput style={[styles.input, { flex: 1 }]} placeholder="Right Arm %" placeholderTextColor={Colors.textMuted} keyboardType="numeric" value={segRightArm} onChangeText={setSegRightArm} />
                <TextInput style={[styles.input, { flex: 1 }]} placeholder="Left Arm %" placeholderTextColor={Colors.textMuted} keyboardType="numeric" value={segLeftArm} onChangeText={setSegLeftArm} />
              </View>
              <TextInput style={[styles.input, { marginBottom: Spacing.sm }]} placeholder="Trunk %" placeholderTextColor={Colors.textMuted} keyboardType="numeric" value={segTrunk} onChangeText={setSegTrunk} />
              <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
                <TextInput style={[styles.input, { flex: 1 }]} placeholder="Right Leg %" placeholderTextColor={Colors.textMuted} keyboardType="numeric" value={segRightLeg} onChangeText={setSegRightLeg} />
                <TextInput style={[styles.input, { flex: 1 }]} placeholder="Left Leg %" placeholderTextColor={Colors.textMuted} keyboardType="numeric" value={segLeftLeg} onChangeText={setSegLeftLeg} />
              </View>
            </View>
          )}

          <SquircleButton title="Save Composition" onPress={submitBodyComp} variant={needsMandatoryComp ? 'danger' : 'primary'} />
        </GlassCard>
      )}

      {/* Dynamic weekly macro bars — replaces the old standalone calorie ring
          card entirely; calories is just the first row here now. */}
      <GlassCard>
        <View style={styles.barsWidgetRow}>
          <View style={styles.barsGrid}>
            {currentWeek.days.map(day => {
              const isSelectedDay = day.date === selectedDate;
              return (
                <TouchableOpacity
                  key={day.date}
                  style={[styles.barsCol, isSelectedDay && styles.barsColActive]}
                  onPress={() => setSelectedDate(day.date)}
                  disabled={day.isFuture}
                >
                  {MACRO_BARS.map(m => {
                    const value = day.log ? (day.log as any)[m.key] || 0 : 0;
                    const ratio = m.target > 0 ? Math.max(0, Math.min(1, value / m.target)) : 0;
                    const hasData = !!day.log && value > 0;
                    const metTarget = m.target > 0 && value >= m.target;
                    return (
                      <View key={m.key} style={styles.barTrack}>
                        {hasData && <View style={[styles.barFill, { height: `${ratio * 100}%`, backgroundColor: m.color }]} />}
                        {/* Target line — a flat gray mark until that day's target is actually hit, then solid dark/"done". */}
                        {hasData && <View style={[styles.barTick, metTarget ? { backgroundColor: Colors.text, opacity: 1 } : { backgroundColor: Colors.textMuted, opacity: 0.6 }]} />}
                        {!hasData && !day.isFuture && <View style={styles.barEmptyDash} />}
                      </View>
                    );
                  })}
                  <Text style={[styles.barsDayLabel, isSelectedDay && styles.barsDayLabelActive]}>{day.letter}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.barsNumbers}>
            <View>
              <Text style={styles.barsNumValue}>{Math.round(selectedLog?.calories || 0)} <Text style={styles.barsNumHeader}>CAL</Text></Text>
              <Text style={styles.barsNumTarget}>of {budget}</Text>
            </View>
            <View>
              <Text style={[styles.barsNumValue, { color: Colors.danger }]}>{Math.round(selectedLog?.protein || 0)} P</Text>
              <Text style={styles.barsNumTarget}>of {profile?.protein || 150}</Text>
            </View>
            <View>
              <Text style={[styles.barsNumValue, { color: Colors.warning }]}>{Math.round(selectedLog?.fat || 0)} F</Text>
              <Text style={styles.barsNumTarget}>of {profile?.fat || 70}</Text>
            </View>
            <View>
              <Text style={[styles.barsNumValue, { color: Colors.success }]}>{Math.round(selectedLog?.carbs || 0)} C</Text>
              <Text style={styles.barsNumTarget}>of {profile?.carbs || 250}</Text>
            </View>
          </View>
        </View>
      </GlassCard>

      {/* Primary Stats */}
      <View style={styles.statRow}>
        <StatCard
          label="Expenditure" value={displayExpenditure} unit="kcal" color={Colors.accent}
          infoText={expenditureInfoText}
          onInfoPress={() => setActiveInfoPopup(expenditureInfoText)}
        />
        <StatCard label="Protein Streak" value={proteinStreak} unit="days" color={Colors.success} />
      </View>

      {/* Core Habit Streaks */}
      <View style={[styles.statRow, { marginTop: 0 }]}>
        <StatCard label="Water (> 3.5L)" value={waterStreak} unit="days" color={Colors.accentLight} />
        <StatCard label="Creatine" value={creatineStreak} unit="days" color={Colors.warning} />
      </View>



      {/* ——— EXPENDITURE GAP ——— */}
      {consumed > 0 && (
        <GlassCard style={{ marginBottom: Spacing.md }}>
          <View style={styles.heroRowNumbers}>
            <Text style={[styles.heroConsumed, { fontSize: 28, color: calDifference > 0 ? Colors.danger : Colors.success }]}>
              {calDifference > 0 ? '+' : ''}{Math.round(calDifference)}
            </Text>
            <Text style={styles.heroTarget}> kcal Diff</Text>
          </View>
          <Text style={styles.heroLabel}>
            Difference from your true expenditure ({Math.round(displayExpenditure)}).
            {calDifference > 0 ? ' (Surplus)' : ' (Deficit)'}
          </Text>
        </GlassCard>
      )}

      {/* ——— INSIGHTS & DATA (Trend calculations) ——— */}
      <View style={{ marginTop: Spacing.lg }}>
        <Text style={[styles.insightHeader, { marginTop: 0, marginBottom: Spacing.sm }]}>Insights & Data</Text>
        {needsMandatoryComp ? (
          <GlassCard style={styles.lockedCard}>
            <Text style={styles.lockedTitle}>Insights Locked</Text>
            <Text style={styles.lockedDesc}>It's been {daysSinceLastComp} days since your last body composition log. The Metabolic Brain needs a fresh audit to calculate your next strategy — enter your details above to unlock.</Text>
          </GlassCard>
        ) : (
          <GlassCard>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.md }}>
              <Text style={[styles.cardTitle, { marginBottom: 0 }]}>Expenditure Changes</Text>
              <TouchableOpacity
                onPress={() => setActiveInfoPopup('Shows raw metabolic deviation (how your body is adapting) by tracking your true expenditure shifts over a 3-day and 7-day trailing window.')}
                style={styles.infoBtn}
              >
                <Text style={styles.infoBtnText}>i</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.trendChangeRow}>
              <Text style={styles.trendChangeLabel}>3-day</Text>
              {chartData.raw.length >= 3 ? (
                <Text style={styles.trendChangeValue}>{Number((chartData.raw[chartData.raw.length - 1] - chartData.raw[chartData.raw.length - 3]).toFixed(1)) > 0 ? '+' : ''}{(chartData.raw[chartData.raw.length - 1] - chartData.raw[chartData.raw.length - 3]).toFixed(1)} kcal</Text>
              ) : (
                <Text style={styles.trendChangeValue}>—</Text>
              )}
            </View>
            <View style={[styles.trendChangeRow, { marginTop: Spacing.sm }]}>
              <Text style={styles.trendChangeLabel}>7-day</Text>
              {chartData.raw.length >= 7 ? (
                <Text style={styles.trendChangeValue}>{Number((chartData.raw[chartData.raw.length - 1] - chartData.raw[chartData.raw.length - 7]).toFixed(1)) > 0 ? '+' : ''}{(chartData.raw[chartData.raw.length - 1] - chartData.raw[chartData.raw.length - 7]).toFixed(1)} kcal</Text>
              ) : (
                <Text style={styles.trendChangeValue}>—</Text>
              )}
            </View>
          </GlassCard>
        )}
      </View>

      {/* Weight Trend Chart */}
      {chartData.dates.length > 1 && (
        <GlassCard>
          <View style={styles.graphHeader}>
            <View>
              <Text style={styles.graphSmallLabel}>Average</Text>
              <Text style={styles.graphStatStr}>{chartData.average} <Text style={{ fontSize: 12 }}>kg</Text></Text>
              <Text style={styles.graphDateStr}>{chartData.dateStr}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.graphSmallLabel}>Difference</Text>
              <Text style={styles.graphStatStr}>{Number(chartData.difference) > 0 ? '+' : ''}{chartData.difference} <Text style={{ fontSize: 12 }}>kg</Text></Text>
            </View>
          </View>

          <LineChart
            data={{
              labels: graphRange === '1W' ? chartData.dates : chartData.dates.filter((_, i) => i % Math.ceil(chartData.dates.length / 5) === 0),
              datasets: [
                { data: chartData.smoothed, color: () => Colors.accent, strokeWidth: 3 },
                { data: chartData.raw, color: () => Colors.textMuted, strokeWidth: 1 },
              ],
            }}
            width={SCREEN_W - Spacing.lg * 2 - Spacing.lg * 2}
            height={180}
            withDots={false}
            withInnerLines={false}
            withOuterLines={false}
            withShadow={false}
            formatXLabel={() => graphRange === '1W' ? '' : '' /* Handled implicitly by missing labels */}
            withHorizontalLabels={true}
            withVerticalLabels={graphRange === '1W'}
            chartConfig={{
              backgroundColor: 'transparent',
              backgroundGradientFrom: Colors.accentSecondary,
              backgroundGradientFromOpacity: 0.1,
              backgroundGradientTo: Colors.bg,
              backgroundGradientToOpacity: 0,
              decimalPlaces: 1,
              color: () => Colors.accent,
              labelColor: () => Colors.textMuted,
              propsForBackgroundLines: { stroke: Colors.border },
              fillShadowGradientOpacity: 0,
              fillShadowGradientToOpacity: 0,
            }}
            bezier
            style={{ marginLeft: -16, marginTop: 16 }}
          />

          <View style={styles.segmentedControl}>
            {['1W', '1M', '6M', '1Y', 'All'].map(seg => (
              <TouchableOpacity key={seg} onPress={() => setGraphRange(seg as any)} style={[styles.segmentBtn, graphRange === seg && styles.segmentBtnActive]}>
                <Text style={[styles.segmentText, graphRange === seg && styles.segmentTextActive]}>{seg}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </GlassCard>
      )}

      {/* Body Fat Trend Chart — same shape as the weight chart, same range selector */}
      {bodyFatChartData.dates.length > 1 && (
        <GlassCard>
          <View style={styles.graphHeader}>
            <View>
              <Text style={styles.graphSmallLabel}>Body Fat — Average</Text>
              <Text style={styles.graphStatStr}>{bodyFatChartData.average} <Text style={{ fontSize: 12 }}>%</Text></Text>
              <Text style={styles.graphDateStr}>{bodyFatChartData.dateStr}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.graphSmallLabel}>Difference</Text>
              <Text style={styles.graphStatStr}>{Number(bodyFatChartData.difference) > 0 ? '+' : ''}{bodyFatChartData.difference} <Text style={{ fontSize: 12 }}>%</Text></Text>
            </View>
          </View>

          <LineChart
            data={{
              labels: graphRange === '1W' ? bodyFatChartData.dates : bodyFatChartData.dates.filter((_, i) => i % Math.ceil(bodyFatChartData.dates.length / 5) === 0),
              datasets: [
                { data: bodyFatChartData.smoothed, color: () => Colors.warning, strokeWidth: 3 },
                { data: bodyFatChartData.raw, color: () => Colors.textMuted, strokeWidth: 1 },
              ],
            }}
            width={SCREEN_W - Spacing.lg * 2 - Spacing.lg * 2}
            height={180}
            withDots={false}
            withInnerLines={false}
            withOuterLines={false}
            withShadow={false}
            formatXLabel={() => graphRange === '1W' ? '' : ''}
            withHorizontalLabels={true}
            withVerticalLabels={graphRange === '1W'}
            chartConfig={{
              backgroundColor: 'transparent',
              backgroundGradientFrom: Colors.warning,
              backgroundGradientFromOpacity: 0.1,
              backgroundGradientTo: Colors.bg,
              backgroundGradientToOpacity: 0,
              decimalPlaces: 1,
              color: () => Colors.warning,
              labelColor: () => Colors.textMuted,
              propsForBackgroundLines: { stroke: Colors.border },
              fillShadowGradientOpacity: 0,
              fillShadowGradientToOpacity: 0,
            }}
            bezier
            style={{ marginLeft: -16, marginTop: 16 }}
          />
        </GlassCard>
      )}

      {/* Auto-adjustment notice */}
      {autoAdj?.shouldAdjust && (
        <GlassCard>
          <Text style={styles.adjustTitle}>Budget Adjustment</Text>
          <Text style={styles.adjustText}>{autoAdj.reason}</Text>
          <Text style={styles.adjustNew}>New budget: {autoAdj.newBudget} kcal</Text>
        </GlassCard>
      )}

      <View style={{ height: 40 }} />
    </ScrollView>

    {/* Shared "i" popup — a real overlay, not an inline bubble, and dismissed
        automatically on scroll (see onScroll above). */}
    <Modal visible={!!activeInfoPopup} transparent animationType="fade" onRequestClose={() => setActiveInfoPopup(null)}>
      <TouchableOpacity style={styles.infoPopupOverlay} activeOpacity={1} onPress={() => setActiveInfoPopup(null)}>
        <View style={styles.infoPopupCard}>
          <Text style={styles.infoPopupText}>{activeInfoPopup}</Text>
        </View>
      </TouchableOpacity>
    </Modal>

    {profile && !profile.hasSeenFeatureTour && (
      <FeatureTour onDone={() => setProfile({ ...profile, hasSeenFeatureTour: true })} />
    )}
    </>
  );
}

const makeStyles = (Colors: ColorPalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Spacing.lg, paddingTop: 60 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.xl },
  greetingTitle: { color: Colors.text, fontSize: FontSize.xxl, fontWeight: '800' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bellBtn: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.surface,
    borderWidth: 1, borderColor: Colors.borderLight, alignItems: 'center', justifyContent: 'center',
  },
  bellBadge: {
    position: 'absolute', top: -4, right: -4, minWidth: 16, height: 16, borderRadius: 8,
    backgroundColor: Colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3,
  },
  bellBadgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800' },
  streakBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.surface, paddingHorizontal: 12, paddingVertical: 6, borderRadius: BorderRadius.full, borderWidth: 1, borderColor: Colors.borderLight },
  flameIconMini: { fontSize: FontSize.md, fontWeight: '800', color: Colors.text },

  // Date Scroller
  calendarScroll: { marginBottom: Spacing.xl },
  calendarScrollContent: { flexDirection: 'row', gap: 14, paddingHorizontal: 4 },

  weekScrollContent: { flexDirection: 'row', gap: 10, paddingHorizontal: 4 },
  weekChip: {
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: BorderRadius.full,
    backgroundColor: Colors.cardFill, borderWidth: 1, borderColor: Colors.cardBorder,
  },
  weekChipActive: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  weekChipText: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '700' },
  weekChipTextActive: { color: Colors.bg },

  // Dynamic weekly macro bars — big, boxy (sharp-cornered) fill gauges, not
  // pills. Numbers panel is a fixed width so the bars genuinely get the rest
  // of the row instead of splitting it with a flexible neighbor.
  barsWidgetRow: { flexDirection: 'row', gap: Spacing.md },
  barsGrid: { flex: 1, flexDirection: 'row', justifyContent: 'space-between' },
  barsCol: { flex: 1, alignItems: 'center', gap: 5, paddingVertical: 4, borderRadius: BorderRadius.sm, borderWidth: 1.5, borderColor: 'transparent' },
  barsColActive: { borderColor: Colors.text },
  barTrack: { width: 16, height: 72, borderRadius: 4, backgroundColor: Colors.surfaceElevated, overflow: 'hidden', justifyContent: 'flex-end' },
  barFill: { width: '100%', borderRadius: 4 },
  barTick: { position: 'absolute', top: 2, left: 1, right: 1, height: 2, backgroundColor: Colors.bg, opacity: 0.5, borderRadius: 1 },
  barEmptyDash: { width: '100%', height: 3, borderRadius: 1, backgroundColor: Colors.border, alignSelf: 'center', marginTop: 'auto', marginBottom: 'auto' },
  barsDayLabel: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '700', marginTop: 4 },
  barsDayLabelActive: { color: Colors.accent },
  barsNumbers: { width: 92, gap: 14, justifyContent: 'center' },
  barsNumValue: { color: Colors.text, fontSize: FontSize.lg, fontWeight: '800', textAlign: 'right' },
  barsNumTarget: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '600', textAlign: 'right' },
  barsNumHeader: { fontSize: FontSize.xs, fontWeight: '900' },
  calendarScrollerItem: { alignItems: 'center', gap: 8 },
  calendarDayText: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '700' },
  calendarCircleIcon: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  calendarCircleToday: { backgroundColor: Colors.text, borderColor: Colors.text },
  calendarNumText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '800' },
  calendarNumToday: { color: Colors.bg },

  // Brain Insights
  insightHeader: { color: Colors.text, fontSize: FontSize.lg, fontWeight: '800', marginBottom: Spacing.md, marginTop: Spacing.lg },
  insightCard: { borderRadius: BorderRadius.lg, borderWidth: 1, padding: Spacing.md, marginBottom: Spacing.sm },
  insightTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  insightIcon: { fontSize: 18, marginRight: 8 },
  insightTitle: { flex: 1, fontSize: FontSize.sm, fontWeight: '800' },
  dismissBtn: { width: 24, height: 24, borderRadius: 12, backgroundColor: Colors.cardFill, alignItems: 'center', justifyContent: 'center' },
  dismissText: { color: Colors.textMuted, fontSize: 11, fontWeight: '700' },
  insightBody: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 20 },
  insightWhyToggle: { fontSize: FontSize.xs, fontWeight: '700', marginTop: 8 },
  insightDetails: { color: Colors.textMuted, fontSize: FontSize.xs, lineHeight: 18, marginTop: 6, fontStyle: 'italic' },

  statRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.sm, alignItems: 'flex-start' },

  cardTitle: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1, marginBottom: Spacing.md },
  infoBtn: { width: 22, height: 22, borderRadius: 11, backgroundColor: Colors.surfaceElevated, alignItems: 'center', justifyContent: 'center' },
  infoBtnText: { color: Colors.textMuted, fontSize: 12, fontWeight: '800', fontStyle: 'italic' },
  infoPopupOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: Spacing.xl },
  infoPopupCard: { backgroundColor: Colors.surfaceElevated, borderRadius: BorderRadius.lg, padding: Spacing.lg, borderWidth: 1, borderColor: Colors.accentGlow, maxWidth: 340 },
  infoPopupText: { color: Colors.text, fontSize: FontSize.sm, lineHeight: 20, fontWeight: '600' },

  // Central Hero Horizontal Card
  heroCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: Spacing.xl, borderRadius: BorderRadius.xl },
  heroTextCol: { flex: 1 },
  heroRowNumbers: { flexDirection: 'row', alignItems: 'baseline', marginBottom: 4 },
  heroConsumed: { fontSize: 44, fontWeight: '800', color: Colors.text, letterSpacing: -1 },
  heroTarget: { fontSize: 18, fontWeight: '700', color: Colors.textSecondary },
  heroLabel: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.textMuted },
  heroRingCol: { alignItems: 'center', justifyContent: 'center' },
  heroRingIcon: { fontSize: 24 },

  // Micro Cards
  microCardRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  microCard: { flex: 1, padding: Spacing.md, borderRadius: BorderRadius.lg, alignItems: 'flex-start' },
  microNumRow: { flexDirection: 'row', alignItems: 'baseline', marginBottom: 2 },
  microCardValue: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text },
  microCardTarget: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.textSecondary },
  microCardLabel: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.textMuted, marginBottom: Spacing.lg },
  microRingWrapper: { width: '100%', alignItems: 'center' },

  // Graph Data Overlay
  graphHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.sm },
  graphSmallLabel: { fontSize: FontSize.xs, color: Colors.textMuted, fontWeight: '700', textTransform: 'uppercase' },
  graphStatStr: { fontSize: 28, fontWeight: '800', color: Colors.text, marginTop: 2 },
  graphDateStr: { fontSize: 13, color: Colors.textSecondary, fontWeight: '600', marginTop: 4 },

  segmentedControl: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12, backgroundColor: Colors.surface, borderRadius: 8, padding: 4 },
  segmentBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 6 },
  segmentBtnActive: { backgroundColor: Colors.surfaceElevated },
  segmentText: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '700' },
  segmentTextActive: { color: Colors.text, fontWeight: '800' },

  trendChangeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  trendChangeLabel: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '700' },
  trendChangeValue: { color: Colors.text, fontSize: FontSize.sm, fontWeight: '800' },

  adjustTitle: { color: Colors.accent, fontSize: FontSize.md, fontWeight: '700', marginBottom: 6 },
  adjustText: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 20 },
  adjustNew: { color: Colors.success, fontSize: FontSize.lg, fontWeight: '800', marginTop: 8 },

  input: { backgroundColor: Colors.surface, borderRadius: BorderRadius.md, padding: Spacing.md, color: Colors.text, fontSize: FontSize.md, borderWidth: 1, borderColor: Colors.border, fontWeight: '600' },

  bodyCompCard: { marginBottom: Spacing.lg, borderWidth: 1 },
  bodyCompTitle: { color: Colors.text, fontSize: FontSize.md, fontWeight: '800', marginBottom: 4 },
  bodyCompDesc: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 19, marginBottom: Spacing.md },
  bodyCompSyncNote: { color: Colors.success, fontSize: FontSize.xs, fontWeight: '700', marginBottom: Spacing.sm },
  bodyCompInputRow: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.sm },
  bodyCompSyncBtn: { marginBottom: Spacing.md },
  bodyCompSyncLink: { color: Colors.accent, fontSize: FontSize.xs, fontWeight: '700' },
  bodyCompToggleBtn: { marginBottom: Spacing.sm },
  bodyCompToggle: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '700' },
  bodyCompSegmental: { marginBottom: Spacing.md },
  bodyCompHint: { color: Colors.textMuted, fontSize: 11, lineHeight: 16, marginBottom: Spacing.sm },
  lockedCard: { borderColor: Colors.danger, borderWidth: 1 },
  lockedTitle: { color: Colors.danger, fontSize: FontSize.md, fontWeight: '800', marginBottom: 6 },
  lockedDesc: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 19 },
});
