import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Platform } from 'react-native';
import { showAlert } from '../src/components/ThemedAlert';
import { router } from 'expo-router';
import { useStore } from '../src/store';
import {
  healthPlatformLabel, isHealthSupported, isHealthAvailable,
  requestHealthPermissions, readLatestBodyComposition,
} from '../src/lib/health';
import { Spacing, FontSize, BorderRadius, ColorPalette } from '../src/theme';
import { useThemeColors } from '../src/themeContext';
import SquircleButton from '../src/components/SquircleButton';
import GlassCard from '../src/components/GlassCard';

export default function HealthSyncScreen() {
  const Colors = useThemeColors();
  const styles = useMemo(() => makeStyles(Colors), [Colors]);
  const { profile, setProfile } = useStore();
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastReading, setLastReading] = useState<{ weight?: number; bodyFat?: number; date?: string } | null>(null);

  const platformLabel = healthPlatformLabel();
  const connected = !!profile?.healthSyncEnabled;

  const connect = async () => {
    setConnecting(true);
    try {
      const available = await isHealthAvailable();
      if (!available) {
        showAlert(
          `${platformLabel} unavailable`,
          Platform.OS === 'android'
            ? "This needs a build of AuraFit made with a real native build (not Expo Go), and the Health Connect app installed on your phone."
            : "This needs a build of AuraFit made with a real native build (not Expo Go)."
        );
        setConnecting(false);
        return;
      }
      const granted = await requestHealthPermissions();
      if (granted && profile) {
        await setProfile({ ...profile, healthSyncEnabled: true });
        showAlert('Connected', `AuraFit can now read your weight and body fat % from ${platformLabel}.`);
      } else {
        showAlert('Permission not granted', `Allow AuraFit to read weight and body fat in ${platformLabel} to finish connecting.`);
      }
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = async () => {
    if (profile) await setProfile({ ...profile, healthSyncEnabled: false });
    setLastReading(null);
  };

  const syncNow = async () => {
    setSyncing(true);
    try {
      const reading = await readLatestBodyComposition();
      setLastReading(reading);
      if (reading.weight == null && reading.bodyFat == null) {
        showAlert('Nothing found', `No recent weight or body fat reading found in ${platformLabel}.`);
      }
    } finally {
      setSyncing(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{platformLabel}</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <GlassCard>
          <Text style={styles.label}>How it works</Text>
          <Text style={styles.body}>
            AuraFit doesn't talk to InBody (or any scale maker) directly — their app already writes your weight and body
            fat % to {platformLabel}, which is {Platform.OS === 'android' ? 'a shared store built into Android' : "Apple's shared health store"}.
            Once you connect here, AuraFit reads whatever's most recent from there automatically — at your 3x/week
            weigh-in and at your periodic Body Comp Audit — instead of asking you to type it in by hand.
          </Text>
        </GlassCard>

        <GlassCard>
          <Text style={styles.label}>Setup</Text>
          {Platform.OS === 'android' ? (
            <>
              <Text style={styles.step}>1. Open the InBody app on your phone.</Text>
              <Text style={styles.step}>2. Go to Settings → Health Connect Linking.</Text>
              <Text style={styles.step}>3. Turn on "Body Composition Data" sync.</Text>
              <Text style={styles.step}>4. Install the Health Connect app from the Play Store if you don't already have it.</Text>
              <Text style={styles.step}>5. Tap Connect below and allow AuraFit to read your data.</Text>
            </>
          ) : (
            <>
              <Text style={styles.step}>1. Open the InBody app on your phone and make sure it's set to write to Apple Health (usually a toggle in its own settings).</Text>
              <Text style={styles.step}>2. Tap Connect below and allow AuraFit to read your data.</Text>
            </>
          )}
          <Text style={styles.note}>
            Note: skeletal muscle mass almost never makes it into {platformLabel} — you'll still enter that one manually from your InBody printout. Weight and body fat % sync automatically.
          </Text>
        </GlassCard>

        <GlassCard style={{ alignItems: 'center' }}>
          <View style={[styles.statusDot, { backgroundColor: connected ? Colors.success : Colors.textMuted }]} />
          <Text style={styles.statusText}>{connected ? 'Connected' : 'Not connected'}</Text>
          {!isHealthSupported() && (
            <Text style={styles.note}>Health sync isn't available on this platform.</Text>
          )}
          <SquircleButton
            title={connecting ? 'Connecting…' : connected ? 'Reconnect' : 'Connect'}
            onPress={connect}
            loading={connecting}
            style={{ marginTop: Spacing.md, width: '100%' }}
          />
          {connected && (
            <>
              <SquircleButton title={syncing ? 'Syncing…' : 'Sync Now'} variant="ghost" onPress={syncNow} loading={syncing} style={{ marginTop: Spacing.sm, width: '100%' }} />
              <TouchableOpacity onPress={disconnect} style={{ marginTop: Spacing.md }}>
                <Text style={{ color: Colors.danger, fontSize: FontSize.sm, fontWeight: '700' }}>Disconnect</Text>
              </TouchableOpacity>
            </>
          )}
        </GlassCard>

        {lastReading && (
          <GlassCard>
            <Text style={styles.label}>Last Sync</Text>
            <Text style={styles.body}>
              {lastReading.weight != null ? `Weight: ${lastReading.weight}kg` : 'Weight: not found'}
              {'\n'}
              {lastReading.bodyFat != null ? `Body Fat: ${lastReading.bodyFat}%` : 'Body Fat: not found'}
              {lastReading.date ? `\nReading date: ${lastReading.date}` : ''}
            </Text>
          </GlassCard>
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
  label: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1, marginBottom: Spacing.sm },
  body: { color: Colors.text, fontSize: FontSize.sm, lineHeight: 20, fontWeight: '500' },
  step: { color: Colors.text, fontSize: FontSize.sm, lineHeight: 20, fontWeight: '500', marginBottom: 6 },
  note: { color: Colors.textMuted, fontSize: 12, lineHeight: 17, marginTop: Spacing.sm },
  statusDot: { width: 10, height: 10, borderRadius: 5, marginBottom: 6 },
  statusText: { color: Colors.text, fontSize: FontSize.md, fontWeight: '800' },
});
