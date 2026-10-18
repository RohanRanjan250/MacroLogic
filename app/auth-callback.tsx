import { useEffect } from 'react';
import { router } from 'expo-router';
import { View, ActivityIndicator } from 'react-native';
import { useThemeColors } from '../src/themeContext';

// The actual session exchange happens inside signInWithGoogle() in
// src/auth.tsx, via WebBrowser.openAuthSessionAsync's return value — not
// here. This screen exists only because Android sometimes ALSO delivers the
// aurafit://auth-callback redirect straight to the router as a deep link
// (a race alongside openAuthSessionAsync intercepting it), and without a
// registered route for it, that showed "Unmatched Route" instead of just
// quietly landing back in the app.
export default function AuthCallbackScreen() {
  const Colors = useThemeColors();

  useEffect(() => {
    const t = setTimeout(() => router.replace('/'), 300);
    return () => clearTimeout(t);
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={Colors.accent} size="large" />
    </View>
  );
}
