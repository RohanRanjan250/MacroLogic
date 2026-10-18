import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ViewStyle, TouchableOpacity } from 'react-native';
import { FontSize, Spacing, ColorPalette } from '../theme';
import { useThemeColors } from '../themeContext';
import GlassCard from './GlassCard';

interface Props {
  label: string;
  value: string | number;
  unit?: string;
  color?: string;
  icon?: string;
  style?: ViewStyle;
  glow?: boolean;
  // When set, shows a small "i" button next to the label that expands this
  // text INSIDE the card itself — so toggling it never changes a sibling
  // card's height (no row-stretch, no overlap).
  infoText?: string;
}

export default function StatCard({ label, value, unit, color, icon, style, glow, infoText }: Props) {
  const Colors = useThemeColors();
  const styles = useMemo(() => makeStyles(Colors), [Colors]);
  const valueColor = color || Colors.accent;
  const [showInfo, setShowInfo] = useState(false);

  return (
    <GlassCard style={[styles.card, style]} glow={glow}>
      <View style={styles.row}>
        {icon && <Text style={styles.icon}>{icon}</Text>}
        <Text style={styles.label}>{label}</Text>
        {infoText && (
          <TouchableOpacity onPress={() => setShowInfo(v => !v)} style={styles.infoBtn}>
            <Text style={styles.infoBtnText}>i</Text>
          </TouchableOpacity>
        )}
      </View>
      <View style={styles.valueRow}>
        <Text style={[styles.value, { color: valueColor }]}>{value}</Text>
        {unit && <Text style={styles.unit}>{unit}</Text>}
      </View>
      {infoText && showInfo && (
        <View style={styles.infoBubble}>
          <Text style={styles.infoBubbleText}>{infoText}</Text>
        </View>
      )}
    </GlassCard>
  );
}

const makeStyles = (Colors: ColorPalette) => StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 140,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  icon: { fontSize: 18 },
  label: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1, flexShrink: 1 },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  value: { fontSize: FontSize.xxl, fontWeight: '800' },
  unit: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: '600' },
  infoBtn: { width: 16, height: 16, borderRadius: 8, backgroundColor: Colors.surfaceElevated, alignItems: 'center', justifyContent: 'center' },
  infoBtnText: { color: Colors.textSecondary, fontSize: 10, fontWeight: '800' },
  infoBubble: { marginTop: 8, backgroundColor: Colors.accentDim, padding: Spacing.sm, borderRadius: 10, borderWidth: 1, borderColor: Colors.accentGlow },
  infoBubbleText: { color: Colors.accentLight, fontSize: 11, lineHeight: 15, fontWeight: '600' },
});
