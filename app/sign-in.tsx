import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../src/auth';
import { Spacing, FontSize, ColorPalette } from '../src/theme';
import { useThemeColors, useGradients } from '../src/themeContext';

export default function SignInScreen() {
  const Colors = useThemeColors();
  const Gradients = useGradients();
  const styles = useMemo(() => makeStyles(Colors), [Colors]);
  const { signInWithGoogle, skipSignIn } = useAuth();
  const [loading, setLoading] = useState(false);

  const handleGoogle = async () => {
    setLoading(true);
    const { error } = await signInWithGoogle();
    setLoading(false);
    if (error) Alert.alert('Sign-in failed', error);
    // On success, the session change flows through AuthProvider -> root layout
    // redirects automatically; nothing else to do here.
  };

  const handleSkip = async () => {
    await skipSignIn();
    router.replace('/');
  };

  return (
    <View style={styles.container}>
      <LinearGradient colors={Gradients.peacock} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.logoCircle}>
        <Text style={styles.logoText}>🍎</Text>
      </LinearGradient>
      <Text style={styles.title}>AuraFit</Text>
      <Text style={styles.subtitle}>Sign in to sync your logs and progress across devices.</Text>

      <TouchableOpacity style={styles.googleBtn} onPress={handleGoogle} disabled={loading} activeOpacity={0.85}>
        <Text style={styles.googleIcon}>G</Text>
        <Text style={styles.googleText}>{loading ? 'Signing in…' : 'Continue with Google'}</Text>
      </TouchableOpacity>

      <TouchableOpacity onPress={handleSkip} style={{ marginTop: Spacing.lg }}>
        <Text style={styles.skipText}>Continue without signing in</Text>
      </TouchableOpacity>

      <Text style={styles.footnote}>Your data is stored on this device either way — signing in just keeps it backed up and in sync.</Text>
    </View>
  );
}

const makeStyles = (Colors: ColorPalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl },
  logoCircle: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.lg },
  logoText: { fontSize: 40 },
  title: { color: Colors.text, fontSize: FontSize.xxl, fontWeight: '800', marginBottom: Spacing.sm },
  subtitle: { color: Colors.textSecondary, fontSize: FontSize.md, textAlign: 'center', marginBottom: Spacing.xl, lineHeight: 22 },
  googleBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    backgroundColor: '#fff', paddingVertical: 14, paddingHorizontal: Spacing.xl,
    borderRadius: 999, width: '100%',
    borderWidth: 1, borderColor: Colors.cardBorder,
  },
  googleIcon: { fontSize: FontSize.lg, fontWeight: '800', color: '#4285F4' },
  googleText: { color: '#1F1F1F', fontSize: FontSize.md, fontWeight: '700' },
  skipText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '600', textDecorationLine: 'underline' },
  footnote: { color: Colors.textMuted, fontSize: FontSize.xs, textAlign: 'center', marginTop: Spacing.xl, lineHeight: 18, paddingHorizontal: Spacing.lg },
});
