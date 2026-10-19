import { Stack, useRouter, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { StoreProvider, useStore } from '../src/store';
import { AuthProvider, useAuth } from '../src/auth';
import { ThemeProvider, useTheme } from '../src/themeContext';
import SyncManager from '../src/components/SyncManager';
import { ThemedAlertHost } from '../src/components/ThemedAlert';
import { View, ActivityIndicator } from 'react-native';

function RootNavigation() {
  const { profile, loaded, setProfile } = useStore();
  const { session, skipped, loading: authLoading } = useAuth();
  const { colors: Colors, mode } = useTheme();
  const router = useRouter();
  const segments = useSegments();

  // Google sign-in gives us a display name for free — fill it in once a
  // profile exists and doesn't already have one (covers both: a returning
  // user whose profile predates this, and a freshly onboarded one, since
  // onboarding itself never asks for a name).
  useEffect(() => {
    if (!session || !profile || profile.name) return;
    const googleName = session.user.user_metadata?.full_name || session.user.user_metadata?.name;
    if (googleName) setProfile({ ...profile, name: googleName });
  }, [session, profile]);

  useEffect(() => {
    if (!loaded || authLoading) return;

    const isOnboarding = segments[0] === 'onboarding';
    const isSignIn = segments[0] === 'sign-in';
    const signedInOrSkipped = !!session || skipped;

    if (!signedInOrSkipped) {
      if (!isSignIn) router.replace('/sign-in');
    } else if (!profile?.onboardingComplete) {
      if (!isOnboarding) router.replace('/onboarding');
    } else if (isOnboarding || isSignIn) {
      router.replace('/(tabs)');
    }
  }, [loaded, authLoading, session, skipped, profile?.onboardingComplete, segments]);

  if (!loaded || authLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: Colors.bg, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator color={Colors.accent} size="large" />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <SyncManager />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: Colors.bg },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="sign-in" options={{ animation: 'fade' }} />
        <Stack.Screen name="auth-callback" options={{ animation: 'fade' }} />
        <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="quick-add" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="profile-detail" />
        <Stack.Screen name="goal-editor" />
        <Stack.Screen name="frequent-foods" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="health-sync" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <StoreProvider>
        <AuthProvider>
          <RootNavigation />
          <ThemedAlertHost />
        </AuthProvider>
      </StoreProvider>
    </ThemeProvider>
  );
}
