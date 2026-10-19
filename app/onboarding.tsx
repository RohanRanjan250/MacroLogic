import React, { useState, useRef, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, Animated, Dimensions, KeyboardAvoidingView, Platform } from 'react-native';
import { showAlert } from '../src/components/ThemedAlert';
import { Spacing, FontSize, BorderRadius, ColorPalette } from '../src/theme';
import { useThemeColors } from '../src/themeContext';
import { useStore, Profile } from '../src/store';
import {
  calculateDynamicSurplus, calculateDynamicDeficit, deriveIntensity,
  ACTIVITY_MULT, INTENSITY_LABELS, JOB_ACTIVITY_OPTIONS, JobActivity, getSafeRateRange,
} from '../src/lib/planning';
import SquircleButton from '../src/components/SquircleButton';
import GlassCard from '../src/components/GlassCard';
import { router } from 'expo-router';
import { localDateStr } from '../src/lib/date';

const { width: SCREEN_W } = Dimensions.get('window');
const STEPS = ['Bio-Stats', 'Activity', 'Goal', 'Timeline', 'Your Plan'];

const TRAINING_HOURS_OPTIONS = [0.5, 1, 1.5, 2, 2.5];

export default function OnboardingScreen() {
  const Colors = useThemeColors();
  const styles = useMemo(() => makeStyles(Colors), [Colors]);
  const { setProfile } = useStore();
  const [step, setStep] = useState(0);
  const slideAnim = useRef(new Animated.Value(0)).current;

  // Bio Stats
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [age, setAge] = useState('');
  const [bodyFat, setBodyFat] = useState('');
  const [sex, setSex] = useState<'male' | 'female'>('male');

  // Activity
  const [trainingDays, setTrainingDays] = useState(4);
  const [trainingHours, setTrainingHours] = useState(1);
  const [jobActivity, setJobActivity] = useState<JobActivity>('desk_sedentary');
  const intensity = useMemo(
    () => deriveIntensity(jobActivity, trainingDays, trainingHours),
    [jobActivity, trainingDays, trainingHours]
  );

  // Goal
  const [goal, setGoal] = useState<'bulk' | 'cut' | 'maintain'>('bulk');
  const [bulkStyle, setBulkStyle] = useState<'lean' | 'aggressive'>('lean');
  const [cutStyle, setCutStyle] = useState<'lean' | 'aggressive'>('lean');

  // Timeline
  const [targetWeight, setTargetWeight] = useState('');
  const [targetMonths, setTargetMonths] = useState('6');

  const animateSlide = (toStep: number) => {
    Animated.timing(slideAnim, {
      toValue: -toStep * SCREEN_W,
      duration: 300,
      useNativeDriver: true,
    }).start();
    setStep(toStep);
  };

  const next = () => { if (step < STEPS.length - 1) animateSlide(step + 1); };
  const back = () => { if (step > 0) animateSlide(step - 1); };

  // ——— Core calculations ———
  const calcMacros = useMemo(() => {
    const h = parseFloat(height) || 170;
    const w = parseFloat(weight) || 70;
    const a = parseInt(age) || 25;
    const bf = parseFloat(bodyFat);

    // BMR Calculation (Katch-McArdle if bodyFat exists, else Mifflin-St Jeor)
    let bmr = 0;
    if (!isNaN(bf) && bf > 0 && bf < 100) {
      const lbm = w * (1 - bf / 100);
      bmr = 370 + (21.6 * lbm);
    } else {
      bmr = sex === 'male'
        ? 10 * w + 6.25 * h - 5 * a + 5
        : 10 * w + 6.25 * h - 5 * a - 161;
    }

    const mult = ACTIVITY_MULT[intensity];
    const tdee = Math.round(bmr * mult);

    let surplus = 0;
    if (goal === 'bulk') {
      surplus = calculateDynamicSurplus(w, parseFloat(targetWeight) || w, parseInt(targetMonths) || 0, bulkStyle);
    } else if (goal === 'cut') {
      surplus = -calculateDynamicDeficit(w, parseFloat(targetWeight) || w, parseInt(targetMonths) || 0, cutStyle);
    }

    const calorieBudget = tdee + surplus;

    // Dynamic protein: higher during cut, lower during bulk
    const proteinMult = goal === 'cut' ? 2.4 : goal === 'bulk' ? 2.0 : 2.2;
    const protein = Math.round(w * proteinMult);

    // Fat: clamped between 0.8–1.2 g/kg body weight
    const fatFromPct = Math.round((calorieBudget * 0.25) / 9);
    const fatFloor = Math.round(w * 0.8);
    const fatCeiling = Math.round(w * 1.2);
    const fat = Math.max(fatFloor, Math.min(fatCeiling, fatFromPct));

    // Carbs: fill the rest
    const carbCals = calorieBudget - (protein * 4) - (fat * 9);
    const carbs = Math.max(0, Math.round(carbCals / 4));

    return { bmr: Math.round(bmr), tdee, calorieBudget, protein, fat, carbs, surplus, proteinMult };
  }, [height, weight, age, bodyFat, sex, intensity, goal, bulkStyle, cutStyle, targetWeight, targetMonths]);

  // ——— Goal Feasibility Warnings ———
  // Instead of a flat "that's too fast" warning, tell the user the actual
  // minimum timeline their selected style can safely achieve — derived from
  // the same lean/aggressive safe-rate caps the brain itself enforces
  // (getSafeRateRange), so a lean bulk and an aggressive bulk correctly
  // report different minimums for the same weight goal.
  const feasibilityWarnings = useMemo(() => {
    const w = parseFloat(weight) || 70;
    const h = parseFloat(height) || 170;
    const tw = parseFloat(targetWeight) || 0;
    const tm = parseInt(targetMonths) || 6;
    const warnings: string[] = [];

    if (tw > 0) {
      const heightM = h / 100;
      const targetBMI = tw / (heightM * heightM);

      if (goal === 'cut' && targetBMI < 18.5) {
        warnings.push(`Target weight ${tw}kg gives you a BMI of ${targetBMI.toFixed(1)}, which is underweight. Consider a higher target.`);
      }

      const weightDelta = Math.abs(tw - w);
      if (weightDelta > 0 && (goal === 'bulk' || goal === 'cut')) {
        const style = goal === 'bulk' ? bulkStyle : cutStyle;
        const { max } = getSafeRateRange(goal, style);
        const maxKgPerWeek = (max * 7) / 7700;
        const minMonthsNeeded = weightDelta / maxKgPerWeek / 4.345;

        if (tm < minMonthsNeeded) {
          const rounded = Math.ceil(minMonthsNeeded * 10) / 10;
          const verb = goal === 'bulk' ? 'gain' : 'lose';
          const suggestion = style === 'lean'
            ? `You can switch to Aggressive for a faster (but riskier) pace, or extend your timeline to at least ~${rounded} months.`
            : `This is already the faster, more aggressive pace — extend your timeline to at least ~${rounded} months.`;
          warnings.push(`To ${verb} ${weightDelta.toFixed(1)}kg safely with a ${style} ${goal}, you need at least ~${rounded} months. ${suggestion}`);
        }
      }
    }

    return warnings;
  }, [weight, height, targetWeight, targetMonths, goal, bulkStyle, cutStyle]);

  const calculateAndSave = async () => {
    const h = parseFloat(height) || 170;
    const w = parseFloat(weight) || 70;
    const a = parseInt(age) || 25;
    const bf = parseFloat(bodyFat);
    const useKatch = !isNaN(bf) && bf > 0 && bf < 100;

    const profile: Profile = {
      height: h, weight: w, age: a, sex,
      trainingDays, trainingHoursPerSession: trainingHours, jobActivity, intensity, goal, bulkStyle, cutStyle,
      targetWeight: parseFloat(targetWeight) || undefined,
      targetMonths: parseInt(targetMonths) || undefined,
      goalSetDate: localDateStr(),
      bmr: calcMacros.bmr, tdee: calcMacros.tdee, calorieBudget: calcMacros.calorieBudget,
      protein: calcMacros.protein, fat: calcMacros.fat, carbs: calcMacros.carbs,
      onboardingComplete: true,
      katchMcardleActive: useKatch,
    };

    await setProfile(profile);
    router.replace('/(tabs)');
  };

  const renderInput = (label: string, value: string, onChangeText: (t: string) => void, unit?: string, kbType: any = 'numeric') => (
    <View style={styles.inputGroup}>
      <Text style={styles.inputLabel}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
          keyboardType={kbType}
          placeholderTextColor={Colors.textMuted}
          placeholder="0"
        />
        {unit && <Text style={styles.inputUnit}>{unit}</Text>}
      </View>
    </View>
  );

  const renderChoice = (options: { label: string; value: string; icon?: string }[], selected: string, onSelect: (v: any) => void) => (
    <View style={styles.choiceRow}>
      {options.map(opt => (
        <TouchableOpacity
          key={opt.value}
          style={[styles.choiceCard, selected === opt.value && styles.choiceActive]}
          onPress={() => onSelect(opt.value)}
        >
          {opt.icon && <Text style={styles.choiceIcon}>{opt.icon}</Text>}
          <Text style={[styles.choiceLabel, selected === opt.value && styles.choiceLabelActive]}>
            {opt.label}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  const renderStep0 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Your Bio-Stats</Text>
      <Text style={styles.stepDesc}>Let's start with the basics to calculate your baseline metabolism.</Text>
      {renderInput('Height', height, setHeight, 'cm')}
      {renderInput('Weight', weight, setWeight, 'kg')}
      {renderInput('Age', age, setAge, 'yrs')}
      {renderInput('Body Fat % (Optional)', bodyFat, setBodyFat, '%')}
      <Text style={styles.inputLabel}>Sex</Text>
      {renderChoice(
        [{ label: 'Male', value: 'male', icon: '♂️' }, { label: 'Female', value: 'female', icon: '♀️' }],
        sex, setSex
      )}
    </View>
  );

  const renderStep1 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Training Activity</Text>
      <Text style={styles.stepDesc}>How often and how hard do you train?</Text>
      <Text style={styles.inputLabel}>Training Days / Week</Text>
      <View style={styles.sliderRow}>
        {[1, 2, 3, 4, 5, 6, 7].map(d => (
          <TouchableOpacity
            key={d}
            style={[styles.dayBtn, trainingDays === d && styles.dayBtnActive]}
            onPress={() => setTrainingDays(d)}
          >
            <Text style={[styles.dayBtnText, trainingDays === d && styles.dayBtnTextActive]}>{d}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={[styles.inputLabel, { marginTop: Spacing.lg }]}>Hours per Session</Text>
      <View style={styles.sliderRow}>
        {TRAINING_HOURS_OPTIONS.map(h => (
          <TouchableOpacity
            key={h}
            style={[styles.hourBtn, trainingHours === h && styles.dayBtnActive]}
            onPress={() => setTrainingHours(h)}
          >
            <Text style={[styles.dayBtnText, trainingHours === h && styles.dayBtnTextActive]}>{h}h</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: Spacing.lg, marginBottom: Spacing.sm }}>
        <Text style={[styles.inputLabel, { marginTop: 0, marginBottom: 0 }]}>Daily Activity (Besides Training)</Text>
        <TouchableOpacity style={{ marginLeft: 8 }} onPress={() => showAlert('Why we ask this', 'Someone with a desk job and someone with a physically demanding job burn very different amounts of energy even if they train the exact same way — so we ask about your day job separately from your training, then combine both to estimate your true activity level automatically.')}>
          <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: Colors.surfaceElevated, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: Colors.textSecondary, fontSize: 12, fontWeight: '800' }}>i</Text>
          </View>
        </TouchableOpacity>
      </View>
      {JOB_ACTIVITY_OPTIONS.map(opt => (
        <TouchableOpacity
          key={opt.value}
          style={[styles.activityCard, jobActivity === opt.value && styles.activityCardActive]}
          onPress={() => setJobActivity(opt.value)}
        >
          <Text style={styles.activityIcon}>{opt.icon}</Text>
          <View style={styles.activityInfo}>
            <Text style={[styles.activityLabel, jobActivity === opt.value && styles.activityLabelActive]}>
              {opt.label}
            </Text>
            <Text style={styles.activityDesc}>{opt.desc}</Text>
          </View>
        </TouchableOpacity>
      ))}

      <View style={styles.computedIntensityCard}>
        <Text style={styles.computedIntensityLabel}>Estimated Activity Level</Text>
        <Text style={styles.computedIntensityValue}>{INTENSITY_LABELS[intensity]}</Text>
      </View>
    </View>
  );

  const renderStep2 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Your Objective</Text>
      <Text style={styles.stepDesc}>What are you training for?</Text>
      {renderChoice(
        [
          { label: 'Bulk', value: 'bulk' },
          { label: 'Cut', value: 'cut' },
          { label: 'Maintain', value: 'maintain' },
        ],
        goal, setGoal
      )}
      {goal === 'bulk' && (
        <>
          <Text style={[styles.inputLabel, { marginTop: Spacing.lg }]}>Bulk Style</Text>
          {renderChoice(
            [
              { label: 'Lean', value: 'lean' },
              { label: 'Aggressive', value: 'aggressive' },
            ],
            bulkStyle, setBulkStyle
          )}
        </>
      )}
      {goal === 'cut' && (
        <>
          <Text style={[styles.inputLabel, { marginTop: Spacing.lg }]}>Cut Style</Text>
          {renderChoice(
            [
              { label: 'Lean', value: 'lean' },
              { label: 'Aggressive', value: 'aggressive' },
            ],
            cutStyle, setCutStyle
          )}
        </>
      )}
      {/* Dynamic info based on goal */}
      <GlassCard style={{ marginTop: Spacing.lg }}>
        <Text style={styles.goalInfo}>
          {goal === 'bulk'
            ? `Protein: ${calcMacros.proteinMult}g/kg — Lower during surplus because energy from carbs protects muscle.`
            : goal === 'cut'
            ? `Protein: ${calcMacros.proteinMult}g/kg — Higher during deficit to prevent muscle breakdown.`
            : `Protein: ${calcMacros.proteinMult}g/kg — Standard maintenance ratio.`
          }
        </Text>
        <Text style={styles.goalInfo}>
          Fat: clamped to 0.8–1.2 g/kg for hormonal health. Extra calories go to carbs for gym fuel.
        </Text>
      </GlassCard>
    </View>
  );

  const renderStep3 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Timeline</Text>
      <Text style={styles.stepDesc}>Set a target to track your progress.</Text>
      {renderInput('Target Weight', targetWeight, setTargetWeight, 'kg')}
      {renderInput('Time to reach goal', targetMonths, setTargetMonths, 'months')}

      {parseFloat(targetWeight) > 0 && parseInt(targetMonths) > 0 && parseFloat(weight) > 0 && (
        <GlassCard style={{ marginTop: Spacing.sm }}>
          <Text style={styles.gainPreviewLabel}>Live Weekly Gain Preview</Text>
          <Text style={styles.gainPreviewValue}>
            {((parseFloat(targetWeight) - parseFloat(weight)) / (parseInt(targetMonths) * 4.34)).toFixed(2)} kg / week
          </Text>
        </GlassCard>
      )}

      {/* Goal feasibility warnings */}
      {feasibilityWarnings.map((w, i) => (
        <GlassCard key={i} style={{ marginTop: Spacing.md, borderColor: Colors.warning + '66' }}>
          <Text style={styles.warningText}>{w}</Text>
        </GlassCard>
      ))}
    </View>
  );

  const renderStep4 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Your Plan</Text>
      <Text style={styles.stepDesc}>Here's your personalized daily budget.</Text>

      <GlassCard glow>
        <Text style={styles.resultLabel}>Daily Calorie Budget</Text>
        <Text style={styles.resultHero}>{calcMacros.calorieBudget}</Text>
        <Text style={styles.resultUnit}>kcal / day</Text>
      </GlassCard>

      <View style={styles.macroRow}>
        <GlassCard style={styles.macroCard}>
          <Text style={[styles.macroValue, { color: Colors.danger }]}>{calcMacros.protein}g</Text>
          <Text style={styles.macroLabel}>Protein</Text>
          <Text style={styles.macroSub}>{calcMacros.proteinMult}g/kg</Text>
        </GlassCard>
        <GlassCard style={styles.macroCard}>
          <Text style={[styles.macroValue, { color: Colors.warning }]}>{calcMacros.fat}g</Text>
          <Text style={styles.macroLabel}>Fat</Text>
          <Text style={styles.macroSub}>Clamped</Text>
        </GlassCard>
        <GlassCard style={styles.macroCard}>
          <Text style={[styles.macroValue, { color: Colors.success }]}>{calcMacros.carbs}g</Text>
          <Text style={styles.macroLabel}>Carbs</Text>
          <Text style={styles.macroSub}>Fuel</Text>
        </GlassCard>
      </View>

      <GlassCard>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>BMR</Text>
          <Text style={styles.infoValue}>{calcMacros.bmr} kcal</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>TDEE</Text>
          <Text style={styles.infoValue}>{calcMacros.tdee} kcal</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>{goal === 'cut' ? 'Deficit' : 'Surplus'}</Text>
          <Text style={[styles.infoValue, { color: calcMacros.surplus > 0 ? Colors.success : calcMacros.surplus < 0 ? Colors.danger : Colors.textSecondary }]}>
            {calcMacros.surplus > 0 ? '+' : ''}{calcMacros.surplus} kcal
          </Text>
        </View>
      </GlassCard>

      {/* Brain disclaimer */}
      <GlassCard style={{ marginTop: Spacing.md, borderColor: Colors.accent + '44' }}>
        <Text style={styles.brainDisclaimer}>
          These are <Text style={{ color: Colors.accent, fontWeight: '800' }}>baseline estimates</Text>. After 21 days of logging, the AuraFit Brain will override these formulas with your actual measured expenditure.
        </Text>
      </GlassCard>

      {/* Feasibility warnings carried over */}
      {feasibilityWarnings.map((w, i) => (
        <GlassCard key={i} style={{ marginTop: Spacing.sm, borderColor: Colors.warning + '66' }}>
          <Text style={styles.warningText}>{w}</Text>
        </GlassCard>
      ))}
    </View>
  );

  const steps = [renderStep0, renderStep1, renderStep2, renderStep3, renderStep4];

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Progress */}
      <View style={styles.header}>
        <View style={styles.progressRow}>
          {STEPS.map((s, i) => (
            <View key={i} style={[styles.progressDot, i <= step && styles.progressDotActive]} />
          ))}
        </View>
        <Text style={styles.stepLabel}>{STEPS[step]}</Text>
      </View>

      {/* Sliding pages */}
      <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <Animated.View style={[styles.slider, { transform: [{ translateX: slideAnim }] }]}>
          {steps.map((renderFn, i) => (
            <View key={i} style={{ width: SCREEN_W, paddingHorizontal: Spacing.lg }}>
              {renderFn()}
            </View>
          ))}
        </Animated.View>
      </ScrollView>

      {/* Navigation */}
      <View style={styles.navRow}>
        {step > 0 && (
          <SquircleButton title="Back" variant="ghost" onPress={back} style={{ flex: 1, marginRight: Spacing.sm }} />
        )}
        {step < STEPS.length - 1 ? (
          <SquircleButton title="Continue" onPress={next} style={{ flex: step > 0 ? 1 : undefined, minWidth: step === 0 ? '100%' as any : undefined }} />
        ) : (
          <SquircleButton title="Let's Go" variant="success" onPress={calculateAndSave} style={{ flex: 1 }} />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (Colors: ColorPalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  header: { paddingTop: 60, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md },
  progressRow: { flexDirection: 'row', gap: 6, marginBottom: Spacing.sm },
  progressDot: {
    flex: 1, height: 4, borderRadius: 2,
    backgroundColor: Colors.surfaceLight,
  },
  progressDotActive: { backgroundColor: Colors.accent },
  stepLabel: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '600' },
  scrollView: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  slider: { flexDirection: 'row' },
  stepContent: { paddingTop: Spacing.lg, paddingBottom: Spacing.xxl },
  stepEmoji: { fontSize: 48, marginBottom: Spacing.sm },
  stepTitle: { color: Colors.text, fontSize: FontSize.xxl, fontWeight: '800', marginBottom: Spacing.xs },
  stepDesc: { color: Colors.textSecondary, fontSize: FontSize.md, marginBottom: Spacing.xl, lineHeight: 22 },
  inputGroup: { marginBottom: Spacing.lg },
  inputLabel: {
    color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: 1, marginBottom: Spacing.sm,
  },
  inputRow: { flexDirection: 'row', alignItems: 'center' },
  input: {
    flex: 1, backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    padding: Spacing.md, color: Colors.text, fontSize: FontSize.lg,
    borderWidth: 1, borderColor: Colors.border, fontWeight: '600',
  },
  inputUnit: { color: Colors.textMuted, fontSize: FontSize.md, marginLeft: Spacing.sm, fontWeight: '600' },
  choiceRow: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' },
  choiceCard: {
    flex: 1, minWidth: 100, backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg, padding: Spacing.md,
    alignItems: 'center', borderWidth: 1.5, borderColor: Colors.border,
  },
  choiceActive: { borderColor: Colors.accent, backgroundColor: Colors.accentDim },
  choiceIcon: { fontSize: 24, marginBottom: 4 },
  choiceLabel: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '700' },
  choiceLabelActive: { color: Colors.accent },
  sliderRow: { flexDirection: 'row', gap: 8 },
  dayBtn: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: Colors.border,
  },
  dayBtnActive: { backgroundColor: Colors.accentDim, borderColor: Colors.accent },
  dayBtnText: { color: Colors.textSecondary, fontSize: FontSize.md, fontWeight: '700' },
  dayBtnTextActive: { color: Colors.accent },
  hourBtn: {
    paddingHorizontal: 12, height: 40, borderRadius: 12,
    backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: Colors.border,
  },
  computedIntensityCard: {
    marginTop: Spacing.lg, padding: Spacing.md, borderRadius: BorderRadius.lg,
    backgroundColor: Colors.accentDim, borderWidth: 1, borderColor: Colors.accent + '44',
    alignItems: 'center',
  },
  computedIntensityLabel: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1 },
  computedIntensityValue: { color: Colors.accent, fontSize: FontSize.md, fontWeight: '800', marginTop: 4 },
  navRow: {
    flexDirection: 'row', paddingHorizontal: Spacing.lg,
    paddingBottom: 40, paddingTop: Spacing.md,
  },

  // 5-tier activity cards
  activityCard: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    padding: Spacing.md, borderRadius: BorderRadius.lg,
    backgroundColor: Colors.surface, borderWidth: 1.5, borderColor: Colors.border,
    marginBottom: Spacing.sm,
  },
  activityCardActive: { borderColor: Colors.accent, backgroundColor: Colors.accentDim },
  activityIcon: { fontSize: 28 },
  activityInfo: { flex: 1 },
  activityLabel: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '700' },
  activityLabelActive: { color: Colors.accent },
  activityDesc: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },
  activityMult: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: '700' },

  // Goal info
  goalInfo: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 20, marginBottom: 6 },

  // Warnings
  warningText: { color: Colors.warning, fontSize: FontSize.sm, fontWeight: '600', lineHeight: 20 },

  // Brain disclaimer
  brainDisclaimer: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 20, textAlign: 'center' },

  // Results step
  resultLabel: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '600', textAlign: 'center', textTransform: 'uppercase', letterSpacing: 1 },
  resultHero: { color: Colors.accent, fontSize: 56, fontWeight: '900', textAlign: 'center', marginVertical: 4 },
  resultUnit: { color: Colors.textMuted, fontSize: FontSize.sm, textAlign: 'center', fontWeight: '600' },
  macroRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  macroCard: { flex: 1, alignItems: 'center', padding: Spacing.md },
  macroValue: { fontSize: FontSize.xl, fontWeight: '800' },
  macroLabel: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '600', marginTop: 2, textTransform: 'uppercase' },
  macroSub: { color: Colors.textMuted, fontSize: 10, fontWeight: '600', marginTop: 1 },
  gainPreviewLabel: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '600' },
  gainPreviewValue: { color: Colors.accent, fontSize: FontSize.md, fontWeight: '800', marginTop: 4 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.border },
  infoLabel: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '600' },
  infoValue: { color: Colors.text, fontSize: FontSize.sm, fontWeight: '700' },
});
