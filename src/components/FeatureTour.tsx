// A short sequential walkthrough shown once right after onboarding — "this
// is for this, this is for this" — so a first-time user knows what each
// major area does before they start poking around. Dismissed permanently
// once Profile.hasSeenFeatureTour is set (see app/(tabs)/index.tsx).
import React, { useState } from 'react';
import { Modal, View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import SquircleButton from './SquircleButton';
import { Spacing, FontSize, BorderRadius, ColorPalette } from '../theme';
import { useThemeColors } from '../themeContext';

interface Step {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
}

const STEPS: Step[] = [
  {
    icon: 'stats-chart-outline',
    title: 'Dashboard',
    body: "Your daily macro bars, weight and body-fat trends, and a notification bell for what the Brain has noticed all live here.",
  },
  {
    icon: 'restaurant-outline',
    title: 'Log',
    body: "Log food by describing it to AI, scanning a nutrition label, tapping your frequent-food tiles, or typing it in manually — whichever's fastest.",
  },
  {
    icon: 'barbell-outline',
    title: 'Gym',
    body: "Track Push/Pull/Legs sessions set by set, or just tap the mic and say your sets out loud — AuraFit fills them in for you.",
  },
  {
    icon: 'heart-outline',
    title: 'Health Connect',
    body: "Connect in Settings to auto-sync your weight and body fat % from an InBody scale or similar, instead of typing them in by hand.",
  },
  {
    icon: 'settings-outline',
    title: 'Settings',
    body: "Edit your goal and profile, turn on reminder notifications, and manage everything else from here.",
  },
];

interface Props {
  onDone: () => void;
}

export default function FeatureTour({ onDone }: Props) {
  const Colors = useThemeColors();
  const styles = React.useMemo(() => makeStyles(Colors), [Colors]);
  const [index, setIndex] = useState(0);
  const step = STEPS[index];
  const isLast = index === STEPS.length - 1;

  const next = () => {
    if (isLast) { onDone(); return; }
    setIndex(i => i + 1);
  };

  return (
    <Modal visible transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons name={step.icon} size={28} color={Colors.accent} />
          </View>
          <Text style={styles.title}>{step.title}</Text>
          <Text style={styles.body}>{step.body}</Text>

          <View style={styles.dotsRow}>
            {STEPS.map((_, i) => (
              <View key={i} style={[styles.dot, i === index && styles.dotActive]} />
            ))}
          </View>

          <SquircleButton title={isLast ? "Let's go" : 'OK'} onPress={next} style={{ width: '100%' }} />
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (Colors: ColorPalette) => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: Spacing.xl },
  card: {
    backgroundColor: Colors.surfaceElevated, borderRadius: BorderRadius.lg,
    padding: Spacing.xl, width: '100%', maxWidth: 360, alignItems: 'center',
    borderWidth: 1, borderColor: Colors.cardBorder,
  },
  iconCircle: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: Colors.accentDim,
    alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.md,
  },
  title: { color: Colors.text, fontSize: FontSize.lg, fontWeight: '800', marginBottom: Spacing.sm },
  body: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 21, textAlign: 'center', marginBottom: Spacing.lg },
  dotsRow: { flexDirection: 'row', gap: 6, marginBottom: Spacing.lg },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.border },
  dotActive: { backgroundColor: Colors.accent, width: 18 },
});
