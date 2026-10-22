import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView } from 'react-native';
import { showAlert } from '../src/components/ThemedAlert';
import { router } from 'expo-router';
import { useStore } from '../src/store';
import {
  calculatePlan, Goal, BulkStyle, CutStyle,
  deriveIntensity, ACTIVITY_MULT, INTENSITY_LABELS, JOB_ACTIVITY_OPTIONS, JobActivity,
} from '../src/lib/planning';
import { Spacing, FontSize, BorderRadius, ColorPalette } from '../src/theme';
import { useThemeColors } from '../src/themeContext';
import SquircleButton from '../src/components/SquircleButton';
import GlassCard from '../src/components/GlassCard';
import { localDateStr } from '../src/lib/date';

const TRAINING_HOURS_OPTIONS = [0.5, 1, 1.5, 2, 2.5];

export default function GoalEditorScreen() {
  const Colors = useThemeColors();
  const styles = useMemo(() => makeStyles(Colors), [Colors]);
  const { profile, setProfile } = useStore();

  const [goal, setGoal] = useState<Goal>(profile?.goal || 'maintain');
  const [bulkStyle, setBulkStyle] = useState<BulkStyle>(profile?.bulkStyle || 'lean');
  const [cutStyle, setCutStyle] = useState<CutStyle>(profile?.cutStyle || 'lean');
  const [targetWeight, setTargetWeight] = useState(profile?.targetWeight?.toString() || '');
  const [targetMonths, setTargetMonths] = useState(profile?.targetMonths?.toString() || '6');
  const [trainingDays, setTrainingDays] = useState(profile?.trainingDays || 4);
  const [trainingHours, setTrainingHours] = useState(profile?.trainingHoursPerSession || 1);
  const [jobActivity, setJobActivity] = useState<JobActivity>(profile?.jobActivity || 'desk_sedentary');
  const intensity = useMemo(
    () => deriveIntensity(jobActivity, trainingDays, trainingHours),
    [jobActivity, trainingDays, trainingHours]
  );
  const [saving, setSaving] = useState(false);

  const preview = useMemo(() => {
    if (!profile) return null;
    return calculatePlan({
      height: profile.height, weight: profile.weight, age: profile.age, sex: profile.sex,
      intensity, goal, bulkStyle, cutStyle, targetWeight: parseFloat(targetWeight) || undefined, targetMonths: parseInt(targetMonths) || undefined,
    });
  }, [profile, goal, bulkStyle, cutStyle, targetWeight, targetMonths, intensity]);

  const save = async () => {
    if (!profile || !preview) return;
    setSaving(true);
    const today = localDateStr();
    await setProfile({
      ...profile,
      goal, bulkStyle: goal === 'bulk' ? bulkStyle : profile.bulkStyle,
      cutStyle: goal === 'cut' ? cutStyle : profile.cutStyle,
      targetWeight: parseFloat(targetWeight) || undefined,
      targetMonths: parseInt(targetMonths) || undefined,
      // Resets the clock the behind-schedule check measures against — the
      // user just set a fresh timeline, so "elapsed since goal was set" starts over.
      goalSetDate: today,
      trainingDays, trainingHoursPerSession: trainingHours, jobActivity, intensity,
      bmr: preview.bmr, tdee: preview.tdee, calorieBudget: preview.calorieBudget,
      protein: preview.protein, fat: preview.fat, carbs: preview.carbs,
      // A manual edit cancels any pending goal-safety warning — the user just
      // acted, so there's nothing left for the brain to auto-correct.
      lastManualPlanEditDate: today,
      goalWarningIssuedAt: undefined,
      goalWarningReason: undefined,
      // A fresh goal (even back to the same style) deserves its own
      // completion check — otherwise reaching it a second time would stay
      // silent forever since the flag was already used up on the last one.
      goalCompletionHandled: undefined,
    });
    setSaving(false);
    showAlert('Goal updated', `New daily budget: ${preview.calorieBudget} kcal`, [{ text: 'OK', onPress: () => router.back() }]);
  };

  const choice = (opts: { label: string; value: string }[], selected: string, onSelect: (v: any) => void) => (
    <View style={styles.choiceRow}>
      {opts.map(o => (
        <TouchableOpacity key={o.value} style={[styles.choiceBtn, selected === o.value && styles.choiceBtnActive]} onPress={() => onSelect(o.value)}>
          <Text style={[styles.choiceText, selected === o.value && styles.choiceTextActive]}>{o.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Goal</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <GlassCard>
          <Text style={styles.label}>Objective</Text>
          {choice([{ label: 'Bulk', value: 'bulk' }, { label: 'Cut', value: 'cut' }, { label: 'Maintain', value: 'maintain' }], goal, setGoal)}

          {goal === 'bulk' && (
            <>
              <Text style={[styles.label, { marginTop: Spacing.md }]}>Bulk Style</Text>
              {choice([{ label: 'Lean', value: 'lean' }, { label: 'Aggressive', value: 'aggressive' }], bulkStyle, setBulkStyle)}
            </>
          )}
          {goal === 'cut' && (
            <>
              <Text style={[styles.label, { marginTop: Spacing.md }]}>Cut Style</Text>
              {choice([{ label: 'Lean', value: 'lean' }, { label: 'Aggressive', value: 'aggressive' }], cutStyle, setCutStyle)}
              <Text style={styles.styleHint}>
                {cutStyle === 'aggressive'
                  ? 'Faster fat loss, bigger deficit (up to 1000 kcal/day) — more muscle-loss risk.'
                  : 'Slower, muscle-sparing fat loss (250-500 kcal/day deficit).'}
              </Text>
            </>
          )}
        </GlassCard>

        {goal !== 'maintain' && (
          <GlassCard>
            <Text style={styles.label}>Target Weight (kg)</Text>
            <TextInput style={styles.input} value={targetWeight} onChangeText={setTargetWeight} keyboardType="numeric" placeholder="e.g. 75" placeholderTextColor={Colors.textMuted} />
            <Text style={[styles.label, { marginTop: Spacing.md }]}>Timeline (months)</Text>
            <TextInput style={styles.input} value={targetMonths} onChangeText={setTargetMonths} keyboardType="numeric" placeholder="6" placeholderTextColor={Colors.textMuted} />
          </GlassCard>
        )}

        <GlassCard>
          <Text style={styles.label}>Training Days / Week</Text>
          <View style={styles.dayRow}>
            {[1, 2, 3, 4, 5, 6, 7].map(d => (
              <TouchableOpacity key={d} style={[styles.dayBtn, trainingDays === d && styles.dayBtnActive]} onPress={() => setTrainingDays(d)}>
                <Text style={[styles.dayText, trainingDays === d && styles.dayTextActive]}>{d}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.label, { marginTop: Spacing.md }]}>Hours per Session</Text>
          <View style={styles.dayRow}>
            {TRAINING_HOURS_OPTIONS.map(h => (
              <TouchableOpacity key={h} style={[styles.hourBtn, trainingHours === h && styles.dayBtnActive]} onPress={() => setTrainingHours(h)}>
                <Text style={[styles.dayText, trainingHours === h && styles.dayTextActive]}>{h}h</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.label, { marginTop: Spacing.md }]}>Daily Activity (Besides Training)</Text>
          {choice(JOB_ACTIVITY_OPTIONS.map(o => ({ label: `${o.icon} ${o.label}`, value: o.value })), jobActivity, setJobActivity)}

          <View style={styles.computedIntensityCard}>
            <Text style={styles.computedIntensityLabel}>Estimated Activity Level</Text>
            <Text style={styles.computedIntensityValue}>{INTENSITY_LABELS[intensity]}</Text>
          </View>
        </GlassCard>

        {preview && (
          <GlassCard>
            <Text style={styles.label}>New Daily Targets</Text>
            <Text style={styles.previewCal}>{preview.calorieBudget} kcal</Text>
            <View style={styles.previewRow}>
              <Text style={styles.previewMacro}>P {preview.protein}g</Text>
              <Text style={styles.previewMacro}>C {preview.carbs}g</Text>
              <Text style={styles.previewMacro}>F {preview.fat}g</Text>
            </View>
          </GlassCard>
        )}

        <SquircleButton title={saving ? 'Saving…' : 'Save Goal'} variant="success" onPress={save} loading={saving} style={{ marginTop: Spacing.sm }} />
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
  label: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1, marginBottom: Spacing.sm },
  input: { backgroundColor: Colors.surface, borderRadius: BorderRadius.md, padding: Spacing.md, color: Colors.text, fontSize: FontSize.md, borderWidth: 1, borderColor: Colors.border, fontWeight: '600' },
  choiceRow: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' },
  choiceBtn: { flex: 1, minWidth: 90, paddingVertical: 12, borderRadius: BorderRadius.md, backgroundColor: Colors.surface, alignItems: 'center', borderWidth: 1.5, borderColor: Colors.border },
  choiceBtnActive: { borderColor: Colors.accent, backgroundColor: Colors.accentDim },
  choiceText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '700' },
  choiceTextActive: { color: Colors.accent },
  styleHint: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: Spacing.sm, lineHeight: 16 },
  dayRow: { flexDirection: 'row', gap: 8 },
  dayBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.border },
  dayBtnActive: { backgroundColor: Colors.accentDim, borderColor: Colors.accent },
  dayText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '700' },
  dayTextActive: { color: Colors.accent },
  hourBtn: {
    paddingHorizontal: 10, height: 36, borderRadius: 10,
    backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: Colors.border,
  },
  computedIntensityCard: {
    marginTop: Spacing.md, padding: Spacing.md, borderRadius: BorderRadius.lg,
    backgroundColor: Colors.accentDim, borderWidth: 1, borderColor: Colors.accent + '44',
    alignItems: 'center',
  },
  computedIntensityLabel: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1 },
  computedIntensityValue: { color: Colors.accent, fontSize: FontSize.md, fontWeight: '800', marginTop: 4 },
  previewCal: { color: Colors.accent, fontSize: 36, fontWeight: '900', marginVertical: 4 },
  previewRow: { flexDirection: 'row', gap: Spacing.md },
  previewMacro: { color: Colors.text, fontSize: FontSize.sm, fontWeight: '700' },
});
