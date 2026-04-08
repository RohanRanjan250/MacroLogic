import React, { useMemo, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, Dimensions, TouchableOpacity } from 'react-native';
import { Colors, Spacing, FontSize, BorderRadius } from '../../src/theme';
import { useStore } from '../../src/store';
import GlassCard from '../../src/components/GlassCard';
import StatCard from '../../src/components/StatCard';
import ProgressBar from '../../src/components/ProgressBar';
import { calcExpenditure, getWeightTrend, getProteinStreak, checkAutoAdjust } from '../../src/lib/expenditure';
import { generateInsights, runTruthCheck } from '../../src/lib/brain';
import { LineChart } from 'react-native-chart-kit';

const SCREEN_W = Dimensions.get('window').width;

export default function DashboardScreen() {
  const { profile, dailyLogs, workoutLogs, insights, addInsight, dismissInsight, setProfile } = useStore();

  const expenditure = useMemo(() => calcExpenditure(dailyLogs), [dailyLogs]);
  const trend = useMemo(() => getWeightTrend(dailyLogs), [dailyLogs]);
  const proteinStreak = useMemo(
    () => getProteinStreak(dailyLogs, profile?.protein || 150),
    [dailyLogs, profile]
  );
  const autoAdj = useMemo(
    () => profile ? checkAutoAdjust(dailyLogs, profile) : null,
    [dailyLogs, profile]
  );

  // Run brain on mount / data change
  useEffect(() => {
    if (!profile || dailyLogs.length < 3) return;

    const newInsights = generateInsights(dailyLogs, workoutLogs, profile);
    for (const ins of newInsights) {
      addInsight(ins);
    }

    // Also update learned expenditure
    const truth = runTruthCheck(dailyLogs, profile);
    if (truth && truth.delta !== 0) {
      setProfile({ ...profile, learnedExpenditure: truth.newExpenditure });
    }
  }, [dailyLogs.length, workoutLogs.length]);

  // Active (non-dismissed) insights
  const activeInsights = useMemo(
    () => insights.filter(i => !i.dismissed).slice(-5),
    [insights]
  );

  // Today's log
  const today = new Date().toISOString().split('T')[0];
  const todayLog = dailyLogs.find(l => l.date === today);
  const budget = profile?.calorieBudget || 2500;
  const consumed = todayLog?.calories || 0;
  const remaining = Math.max(0, budget - consumed);

  const displayExpenditure = profile?.learnedExpenditure || expenditure;

  const insightColors: Record<string, { bg: string; border: string; icon: string }> = {
    metabolic: { bg: Colors.accentDim, border: Colors.accent, icon: '🧠' },
    deload: { bg: Colors.dangerDim, border: Colors.danger, icon: '⚠️' },
    plateau: { bg: Colors.warningDim, border: Colors.warning, icon: '📉' },
    nutrient: { bg: Colors.successDim, border: Colors.success, icon: '🥗' },
    performance: { bg: Colors.accentDim, border: Colors.accentSecondary, icon: '⚡' },
    suggestion: { bg: Colors.accentDim, border: Colors.accent, icon: '💡' },
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.greeting}>Dashboard</Text>
      <Text style={styles.subtitle}>
        {profile?.goal === 'bulk' ? '💪 Bulk Mode' : profile?.goal === 'cut' ? '🔪 Cut Mode' : '⚖️ Maintain'} · Day {dailyLogs.length}
      </Text>

      {/* ——— BRAIN INSIGHTS ——— */}
      {activeInsights.length > 0 && (
        <>
          <Text style={styles.insightHeader}>🧠 Brain Insights</Text>
          {activeInsights.map(insight => {
            const colors = insightColors[insight.type] || insightColors.suggestion;
            return (
              <View
                key={insight.id}
                style={[styles.insightCard, { backgroundColor: colors.bg, borderColor: colors.border }]}
              >
                <View style={styles.insightTop}>
                  <Text style={styles.insightIcon}>{colors.icon}</Text>
                  <Text style={[styles.insightTitle, { color: colors.border }]}>{insight.title}</Text>
                  <TouchableOpacity
                    style={styles.dismissBtn}
                    onPress={() => dismissInsight(insight.id)}
                  >
                    <Text style={styles.dismissText}>✕</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.insightBody}>{insight.body}</Text>
              </View>
            );
          })}
        </>
      )}

      {/* Top stat cards */}
      <View style={styles.statRow}>
        <StatCard
          label="Expenditure"
          value={displayExpenditure != null ? displayExpenditure : '—'}
          unit="kcal"
          color={Colors.accent}
          icon="⚡"
          glow
        />
        <StatCard
          label="Protein Streak"
          value={proteinStreak}
          unit="days"
          color={Colors.success}
          icon="🔥"
        />
      </View>

      {/* Today's budget */}
      <GlassCard>
        <Text style={styles.cardTitle}>Today's Budget</Text>
        <View style={styles.budgetRow}>
          <View style={styles.budgetItem}>
            <Text style={styles.budgetValue}>{budget}</Text>
            <Text style={styles.budgetLabel}>Target</Text>
          </View>
          <View style={styles.budgetDivider} />
          <View style={styles.budgetItem}>
            <Text style={[styles.budgetValue, { color: Colors.success }]}>{consumed}</Text>
            <Text style={styles.budgetLabel}>Consumed</Text>
          </View>
          <View style={styles.budgetDivider} />
          <View style={styles.budgetItem}>
            <Text style={[styles.budgetValue, { color: remaining > 0 ? Colors.accent : Colors.danger }]}>
              {remaining}
            </Text>
            <Text style={styles.budgetLabel}>Remaining</Text>
          </View>
        </View>
        <ProgressBar value={consumed / budget} color={consumed > budget ? Colors.danger : Colors.accent} />
      </GlassCard>

      {/* Macros progress */}
      {todayLog && (
        <GlassCard>
          <Text style={styles.cardTitle}>Today's Macros</Text>
          <ProgressBar
            label="Protein"
            value={(todayLog.protein || 0) / (profile?.protein || 150)}
            color={Colors.danger}
            showPercent
          />
          <ProgressBar
            label="Carbs"
            value={(todayLog.carbs || 0) / (profile?.carbs || 250)}
            color={Colors.success}
            showPercent
          />
          <ProgressBar
            label="Fat"
            value={(todayLog.fat || 0) / (profile?.fat || 70)}
            color={Colors.warning}
            showPercent
          />
        </GlassCard>
      )}

      {/* Weight Trend Chart */}
      {trend.dates.length > 1 && (
        <GlassCard>
          <Text style={styles.cardTitle}>Weight Trend</Text>
          <LineChart
            data={{
              labels: trend.dates.length > 7
                ? trend.dates.filter((_, i) => i % Math.ceil(trend.dates.length / 7) === 0)
                : trend.dates,
              datasets: [
                { data: trend.smoothed, color: () => Colors.accent, strokeWidth: 3 },
                { data: trend.raw, color: () => 'rgba(255,255,255,0.15)', strokeWidth: 1 },
              ],
            }}
            width={SCREEN_W - Spacing.lg * 2 - Spacing.lg * 2}
            height={180}
            withDots={false}
            withInnerLines={false}
            withOuterLines={false}
            chartConfig={{
              backgroundColor: 'transparent',
              backgroundGradientFrom: 'transparent',
              backgroundGradientTo: 'transparent',
              decimalPlaces: 1,
              color: () => Colors.accent,
              labelColor: () => Colors.textMuted,
              propsForBackgroundLines: { stroke: Colors.border },
            }}
            bezier
            style={{ marginLeft: -16, marginTop: 8 }}
          />
        </GlassCard>
      )}

      {/* Auto-adjustment notice */}
      {autoAdj?.shouldAdjust && (
        <GlassCard glow>
          <Text style={styles.adjustTitle}>📊 Budget Adjustment</Text>
          <Text style={styles.adjustText}>{autoAdj.reason}</Text>
          <Text style={styles.adjustNew}>New budget: {autoAdj.newBudget} kcal</Text>
        </GlassCard>
      )}

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Spacing.lg, paddingTop: 60 },
  greeting: { color: Colors.text, fontSize: FontSize.xxl, fontWeight: '800' },
  subtitle: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '600', marginTop: 4, marginBottom: Spacing.lg },

  // Brain Insights
  insightHeader: {
    color: Colors.text, fontSize: FontSize.lg, fontWeight: '800', marginBottom: Spacing.md,
  },
  insightCard: {
    borderRadius: BorderRadius.lg, borderWidth: 1, padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  insightTop: {
    flexDirection: 'row', alignItems: 'center', marginBottom: 6,
  },
  insightIcon: { fontSize: 18, marginRight: 8 },
  insightTitle: { flex: 1, fontSize: FontSize.sm, fontWeight: '800' },
  dismissBtn: {
    width: 24, height: 24, borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center',
  },
  dismissText: { color: Colors.textMuted, fontSize: 11, fontWeight: '700' },
  insightBody: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 20 },

  statRow: { flexDirection: 'row', gap: Spacing.sm },
  cardTitle: {
    color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: 1, marginBottom: Spacing.md,
  },
  budgetRow: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: Spacing.md },
  budgetItem: { alignItems: 'center' },
  budgetValue: { color: Colors.text, fontSize: FontSize.xl, fontWeight: '800' },
  budgetLabel: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '600', marginTop: 2 },
  budgetDivider: { width: 1, backgroundColor: Colors.border, marginVertical: 4 },
  adjustTitle: { color: Colors.accent, fontSize: FontSize.md, fontWeight: '700', marginBottom: 6 },
  adjustText: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 20 },
  adjustNew: { color: Colors.success, fontSize: FontSize.lg, fontWeight: '800', marginTop: 8 },
});
