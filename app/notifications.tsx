import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { useStore, BrainInsight } from '../src/store';
import { Spacing, FontSize, BorderRadius, ColorPalette } from '../src/theme';
import { useThemeColors } from '../src/themeContext';
import GlassCard from '../src/components/GlassCard';

const INSIGHT_COLORS: Record<BrainInsight['type'], { bgKey: 'accentDim' | 'dangerDim' | 'warningDim' | 'successDim'; borderKey: 'accent' | 'danger' | 'warning' | 'success' | 'accentSecondary'; icon: string }> = {
  metabolic: { bgKey: 'accentDim', borderKey: 'accent', icon: '🧠' },
  deload: { bgKey: 'dangerDim', borderKey: 'danger', icon: '⚠️' },
  plateau: { bgKey: 'warningDim', borderKey: 'warning', icon: '📉' },
  nutrient: { bgKey: 'successDim', borderKey: 'success', icon: '🥗' },
  performance: { bgKey: 'accentDim', borderKey: 'accentSecondary', icon: '⚡' },
  suggestion: { bgKey: 'accentDim', borderKey: 'accent', icon: '💡' },
  'goal-safety': { bgKey: 'dangerDim', borderKey: 'danger', icon: '🛡️' },
  'regional-fat': { bgKey: 'warningDim', borderKey: 'warning', icon: '📍' },
  imbalance: { bgKey: 'warningDim', borderKey: 'warning', icon: '⚖️' },
};

export default function NotificationsScreen() {
  const Colors = useThemeColors();
  const styles = useMemo(() => makeStyles(Colors), [Colors]);
  const { insights, dismissInsight } = useStore();
  const [expandedInsightId, setExpandedInsightId] = useState<string | null>(null);

  const sorted = useMemo(
    () => [...insights].sort((a, b) => b.date.localeCompare(a.date)),
    [insights]
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {sorted.length === 0 ? (
          <GlassCard><Text style={styles.empty}>No insights yet — the brain will post updates here as it learns your metabolism.</Text></GlassCard>
        ) : (
          sorted.map(insight => {
            const c = INSIGHT_COLORS[insight.type] || INSIGHT_COLORS.suggestion;
            const isExpanded = expandedInsightId === insight.id;
            return (
              <View
                key={insight.id}
                style={[
                  styles.card,
                  { backgroundColor: Colors[c.bgKey], borderColor: Colors[c.borderKey] },
                  insight.dismissed && styles.cardDismissed,
                ]}
              >
                <View style={styles.cardTop}>
                  <Text style={styles.cardIcon}>{c.icon}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{insight.title}</Text>
                    <Text style={styles.cardDate}>{insight.date}</Text>
                  </View>
                  {!insight.dismissed && (
                    <TouchableOpacity onPress={() => dismissInsight(insight.id)} style={styles.dismissBtn}>
                      <Text style={styles.dismissIcon}>✕</Text>
                    </TouchableOpacity>
                  )}
                </View>

                <Text style={styles.cardBody}>{insight.body}</Text>

                {insight.details && (
                  <>
                    <TouchableOpacity onPress={() => setExpandedInsightId(isExpanded ? null : insight.id)}>
                      <Text style={styles.whyToggle}>{isExpanded ? 'Hide details ▲' : 'Why? ▼'}</Text>
                    </TouchableOpacity>
                    {isExpanded && (
                      <View style={styles.detailsBox}>
                        <Text style={styles.detailsText}>{insight.details}</Text>
                      </View>
                    )}
                  </>
                )}
              </View>
            );
          })
        )}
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
  content: { padding: Spacing.lg, paddingTop: 0, gap: Spacing.md },
  empty: { color: Colors.textMuted, fontSize: FontSize.sm, textAlign: 'center', padding: Spacing.md },

  card: { borderRadius: BorderRadius.lg, borderWidth: 1, padding: Spacing.md },
  cardDismissed: { opacity: 0.5 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, marginBottom: Spacing.sm },
  cardIcon: { fontSize: 20 },
  cardTitle: { color: Colors.text, fontSize: FontSize.md, fontWeight: '800' },
  cardDate: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '600', marginTop: 2 },
  dismissBtn: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  dismissIcon: { color: Colors.textMuted, fontSize: 13, fontWeight: '800' },
  cardBody: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 20, fontWeight: '600' },
  whyToggle: { color: Colors.text, fontSize: FontSize.xs, fontWeight: '800', marginTop: Spacing.sm },
  detailsBox: { marginTop: Spacing.sm, backgroundColor: Colors.surface, borderRadius: BorderRadius.md, padding: Spacing.sm, borderWidth: 1, borderColor: Colors.cardBorder },
  detailsText: { color: Colors.textSecondary, fontSize: 12, lineHeight: 18, fontWeight: '600' },
});
