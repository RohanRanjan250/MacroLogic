import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, Share, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { showAlert } from '../../src/components/ThemedAlert';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassCard from '../../src/components/GlassCard';
import SquircleButton from '../../src/components/SquircleButton';
import { evaluateEpoch } from '../../src/lib/brain';
import { generateSeedData } from '../../src/lib/seedData';
import { useStore } from '../../src/store';
import { useAuth } from '../../src/auth';
import { useTheme } from '../../src/themeContext';
import { healthPlatformLabel } from '../../src/lib/health';
import { isExpoGo } from '../../src/lib/expoGoGuard';
import { requestNotificationPermissions, cancelAllReminders, scheduleWeighInReminders } from '../../src/lib/notifications';
import { BorderRadius, FontSize, Spacing, ColorPalette } from '../../src/theme';

interface RowDef {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  sub?: string;
  onPress: () => void;
  danger?: boolean;
}

export default function SettingsScreen() {
  const { colors: Colors, gradients: Gradients, mode, toggleMode } = useTheme();
  const styles = useMemo(() => makeStyles(Colors, mode), [Colors, mode]);
  const {
    profile, dailyLogs, workoutLogs, frequentFoods,
    addDailyLog, addWorkoutLog, updateFrequentFoods, addEpochSnapshot,
    clearAll, setProfile,
  } = useStore();
  const { session, signOut } = useAuth();

  const [seedLoading, setSeedLoading] = useState(false);

  const toggleNotifications = async (value: boolean) => {
    if (!profile) return;
    if (value) {
      const granted = await requestNotificationPermissions();
      if (!granted) {
        showAlert('Permission needed', 'Allow notifications for AuraFit in your phone settings to turn this on.');
        return;
      }
      await scheduleWeighInReminders();
      await setProfile({ ...profile, notificationsEnabled: true });
    } else {
      await cancelAllReminders();
      await setProfile({ ...profile, notificationsEnabled: false });
    }
  };

  const handleLogout = () => {
    showAlert('Log out?', "Your data stays on this device either way — you just won't sync until you sign back in.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log Out', style: 'destructive', onPress: () => signOut() },
    ]);
  };

  const handleSeedData = async () => {
    setSeedLoading(true);
    try {
      if (!profile) return;
      const seed = generateSeedData(90);
      for (const log of seed.dailyLogs) await addDailyLog(log);
      for (const w of seed.workoutLogs) await addWorkoutLog(w);
      await updateFrequentFoods(seed.frequentFoods);
      for (let i = 0; i < 4; i++) {
        const subDLog = seed.dailyLogs.slice(0, seed.dailyLogs.length - 84 + (i + 1) * 21);
        const evalRes = evaluateEpoch(subDLog, seed.workoutLogs, profile);
        if (evalRes) await addEpochSnapshot(evalRes.snapshot);
      }
      showAlert('✅ Done', `Loaded ${seed.dailyLogs.length} days, 4 epochs, ${seed.workoutLogs.length} workouts.`);
    } catch { showAlert('Error', 'Failed to load seed data.'); }
    setSeedLoading(false);
  };

  const handleExport = async () => {
    const data = JSON.stringify({ profile, dailyLogs, workoutLogs, frequentFoods }, null, 2);
    try { await Share.share({ message: data, title: 'AuraFit Data Export' }); }
    catch { showAlert('Error', 'Failed to export.'); }
  };

  const handleReset = () => {
    showAlert('⚠️ Reset All Data', 'Deletes everything on this device.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { await clearAll(); router.replace('/onboarding'); } },
    ]);
  };

  const accountRows: RowDef[] = [
    { icon: 'person-outline', label: 'Profile', sub: 'Name, email, delete account', onPress: () => router.push('/profile-detail') },
    { icon: 'flag-outline', label: 'Goal', sub: `${profile?.goal || 'Not set'}`, onPress: () => router.push('/goal-editor') },
    { icon: 'heart-outline', label: healthPlatformLabel(), sub: profile?.healthSyncEnabled ? 'Connected' : 'Not connected', onPress: () => router.push('/health-sync') },
  ];

  const nutritionRows: RowDef[] = [
    { icon: 'flash-outline', label: 'Frequent Foods', sub: `${frequentFoods.length} saved`, onPress: () => router.push('/frequent-foods') },
  ];

  const moreRows: RowDef[] = [
    { icon: 'download-outline', label: 'Export Data', onPress: handleExport },
  ];

  // Dev-only tools — seeding fake data and a one-tap full reset make no
  // sense to expose to a real user in a shipped build, same reasoning as
  // the sign-in skip link (see isExpoGo).
  const devRows: RowDef[] = [
    { icon: 'flask-outline', label: seedLoading ? 'Loading…' : 'Load 90 Days Test Data', onPress: handleSeedData },
    { icon: 'trash-outline', label: 'Reset All Data', onPress: handleReset, danger: true },
  ];

  const renderGroup = (title: string, rows: RowDef[]) => (
    <View style={{ marginBottom: Spacing.lg }}>
      <Text style={styles.groupTitle}>{title}</Text>
      <GlassCard style={{ padding: 0 }}>
        {rows.map((r, i) => (
          <TouchableOpacity
            key={r.label}
            style={[styles.row, i === rows.length - 1 && { borderBottomWidth: 0 }]}
            onPress={r.onPress}
          >
            <View style={[styles.rowIcon, r.danger && { backgroundColor: Colors.dangerDim }]}>
              <Ionicons name={r.icon} size={18} color={r.danger ? Colors.danger : Colors.text} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowLabel, r.danger && { color: Colors.danger }]}>{r.label}</Text>
              {r.sub && <Text style={styles.rowSub}>{r.sub}</Text>}
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>
        ))}
      </GlassCard>
    </View>
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Settings</Text>

      {/* Profile summary banner — name, current weight, goal */}
      {profile && (
        <TouchableOpacity activeOpacity={0.9} onPress={() => router.push('/profile-detail')}>
          <LinearGradient colors={Gradients.accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.banner}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarInitial}>{(profile.name || '?').trim().charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.bannerName}>{profile.name || 'Add your name'}</Text>
              <Text style={styles.bannerSub}>{profile.weight}kg · {profile.goal}{profile.calorieBudget ? ` · ${profile.calorieBudget} kcal` : ''}</Text>
            </View>
            <Text style={styles.chevronLight}>›</Text>
          </LinearGradient>
        </TouchableOpacity>
      )}

      {renderGroup('Account', accountRows)}
      {renderGroup('Nutrition', nutritionRows)}

      {/* Preferences — dark mode + reminder notifications */}
      <View style={{ marginBottom: Spacing.lg }}>
        <Text style={styles.groupTitle}>Preferences</Text>
        <GlassCard style={{ padding: 0 }}>
          <View style={styles.row}>
            <View style={styles.rowIcon}><Ionicons name={mode === 'dark' ? 'moon-outline' : 'sunny-outline'} size={18} color={Colors.text} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>Dark Mode</Text>
              <Text style={styles.rowSub}>{mode === 'dark' ? 'On' : 'Off'}</Text>
            </View>
            <Switch value={mode === 'dark'} onValueChange={toggleMode} trackColor={{ false: Colors.border, true: Colors.accent }} thumbColor="#fff" />
          </View>
          <View style={[styles.row, { borderBottomWidth: 0 }]}>
            <View style={styles.rowIcon}><Ionicons name="notifications-outline" size={18} color={Colors.text} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>Reminders</Text>
              <Text style={styles.rowSub}>Meal nudges, weigh-in days, body comp audits</Text>
            </View>
            <Switch value={!!profile?.notificationsEnabled} onValueChange={toggleNotifications} trackColor={{ false: Colors.border, true: Colors.accent }} thumbColor="#fff" />
          </View>
        </GlassCard>
      </View>

      {renderGroup('More', moreRows)}
      {isExpoGo() && renderGroup('Dev Tools', devRows)}

      {/* Account / sign in-out */}
      <GlassCard>
        <Text style={styles.sectionTitle}>Account</Text>
        {session ? (
          <Text style={styles.sectionDesc}>Signed in as {session.user.email || session.user.id}. Your data syncs to the cloud automatically.</Text>
        ) : (
          <Text style={styles.sectionDesc}>Everything is currently stored only on this device. Sign in to back it up and sync across devices.</Text>
        )}
      </GlassCard>

      <TouchableOpacity style={styles.logoutRow} onPress={session ? handleLogout : () => router.push('/sign-in')}>
        <Text style={styles.logoutIcon}>←|</Text>
        <Text style={styles.logoutText}>{session ? 'Log out' : 'Sign in with Google'}</Text>
      </TouchableOpacity>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const makeStyles = (Colors: ColorPalette, mode: 'light' | 'dark') => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Spacing.lg, paddingTop: 60 },
  title: { color: Colors.text, fontSize: FontSize.xxl, fontWeight: '800', marginBottom: Spacing.lg },

  banner: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    borderRadius: BorderRadius.xl, padding: Spacing.lg, marginBottom: Spacing.lg,
  },
  // The banner sits on Gradients.accent, which flips light<->dark between
  // themes (dark pill in light mode, light pill in dark mode) — Colors.bg is
  // always that gradient's correct inverse, so text/icons stay readable
  // either way. (Using a translucent *color*, not View opacity, for the
  // circle fill — opacity would also fade the initial letter inside it.)
  avatarCircle: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: mode === 'dark' ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.2)',
    alignItems: 'center', justifyContent: 'center', borderWidth: 1.5,
    borderColor: mode === 'dark' ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.35)',
  },
  avatarInitial: { color: Colors.bg, fontSize: FontSize.lg, fontWeight: '800' },
  bannerName: { color: Colors.bg, fontSize: FontSize.md, fontWeight: '800' },
  bannerSub: { color: Colors.bg, opacity: 0.75, fontSize: FontSize.xs, fontWeight: '600', marginTop: 2, textTransform: 'capitalize' },
  chevronLight: { color: Colors.bg, opacity: 0.75, fontSize: 22, fontWeight: '700' },

  groupTitle: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1, marginBottom: Spacing.sm, marginLeft: 4 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg,
    borderBottomWidth: 1, borderBottomColor: Colors.cardBorder,
  },
  rowIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: Colors.accentDim, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { color: Colors.text, fontSize: FontSize.md, fontWeight: '700' },
  rowSub: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '600', marginTop: 2, textTransform: 'capitalize' },
  chevron: { color: Colors.textMuted, fontSize: 20, fontWeight: '700' },

  sectionTitle: { color: Colors.text, fontSize: FontSize.md, fontWeight: '700', marginBottom: 4 },
  sectionDesc: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 20 },

  logoutRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: Spacing.lg, padding: Spacing.sm },
  logoutIcon: { color: Colors.danger, fontSize: FontSize.md, fontWeight: '700' },
  logoutText: { color: Colors.danger, fontSize: FontSize.md, fontWeight: '700' },
});
