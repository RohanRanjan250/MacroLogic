import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { Colors, FontSize, Spacing, BorderRadius } from '../theme';
import GlassCard from './GlassCard';

interface Props {
  label: string;
  value: string | number;
  unit?: string;
  color?: string;
  icon?: string;
  style?: ViewStyle;
  glow?: boolean;
}

export default function StatCard({ label, value, unit, color = Colors.accent, icon, style, glow }: Props) {
  return (
    <GlassCard style={[styles.card, style]} glow={glow}>
      <View style={styles.row}>
        {icon && <Text style={styles.icon}>{icon}</Text>}
        <Text style={styles.label}>{label}</Text>
      </View>
      <View style={styles.valueRow}>
        <Text style={[styles.value, { color }]}>{value}</Text>
        {unit && <Text style={styles.unit}>{unit}</Text>}
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 140,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  icon: { fontSize: 18 },
  label: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 1 },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  value: { fontSize: FontSize.xxl, fontWeight: '800' },
  unit: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: '600' },
});
