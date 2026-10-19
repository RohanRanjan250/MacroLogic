import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView } from 'react-native';
import { showAlert } from '../src/components/ThemedAlert';
import { router } from 'expo-router';
import { useStore } from '../src/store';
import { useAuth } from '../src/auth';
import { deleteRemoteData } from '../src/lib/sync';
import { Spacing, FontSize, BorderRadius, ColorPalette } from '../src/theme';
import { useThemeColors } from '../src/themeContext';
import SquircleButton from '../src/components/SquircleButton';
import GlassCard from '../src/components/GlassCard';

export default function ProfileDetailScreen() {
  const Colors = useThemeColors();
  const styles = useMemo(() => makeStyles(Colors), [Colors]);
  const { profile, setProfile, clearAll } = useStore();
  const { session, signOut } = useAuth();

  const [name, setName] = useState(profile?.name || '');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const saveName = async () => {
    if (!profile) return;
    setSaving(true);
    await setProfile({ ...profile, name: name.trim() || undefined });
    setSaving(false);
    showAlert('✅ Saved');
  };

  const handleDelete = () => {
    showAlert(
      'Delete account?',
      session
        ? 'This erases your logs, workouts, and profile from the cloud and this device, then signs you out. This cannot be undone.'
        : 'This erases all your data on this device. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Everything', style: 'destructive', onPress: async () => {
            setDeleting(true);
            try {
              if (session) {
                await deleteRemoteData(session.user.id);
                await signOut();
              }
              await clearAll();
              router.replace('/sign-in');
            } catch (e) {
              showAlert('Error', 'Could not fully delete your data — check your connection and try again.');
              setDeleting(false);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Profile</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <GlassCard>
          <Text style={styles.label}>Name</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Your name" placeholderTextColor={Colors.textMuted} />
          <SquircleButton title={saving ? 'Saving…' : 'Save Name'} onPress={saveName} loading={saving} style={{ marginTop: Spacing.md }} />
        </GlassCard>

        <GlassCard>
          <Text style={styles.label}>Email</Text>
          <Text style={styles.readOnlyValue}>{session?.user?.email || 'Not signed in'}</Text>
        </GlassCard>

        <GlassCard style={{ borderColor: Colors.danger + '33' }}>
          <Text style={[styles.label, { color: Colors.danger }]}>Danger Zone</Text>
          <Text style={styles.dangerDesc}>Permanently deletes your logs, workouts, and profile.</Text>
          <SquircleButton title={deleting ? 'Deleting…' : 'Delete Account'} variant="danger" onPress={handleDelete} loading={deleting} style={{ marginTop: Spacing.sm }} />
        </GlassCard>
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
  content: { padding: Spacing.lg, paddingTop: 0 },
  label: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1, marginBottom: Spacing.sm },
  input: { backgroundColor: Colors.surface, borderRadius: BorderRadius.md, padding: Spacing.md, color: Colors.text, fontSize: FontSize.md, borderWidth: 1, borderColor: Colors.border, fontWeight: '600' },
  readOnlyValue: { color: Colors.text, fontSize: FontSize.md, fontWeight: '600' },
  dangerDesc: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 20 },
});
