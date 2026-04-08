import { Stack, useRouter, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { StoreProvider, useStore } from '../src/store';
import { Colors } from '../src/theme';
import { View, ActivityIndicator } from 'react-native';

function RootNavigation() {
  const { profile, loaded } = useStore();
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    if (!loaded) return;

    const isOnboarding = segments[0] === 'onboarding';

    if (!profile?.onboardingComplete && !isOnboarding) {
      router.replace('/onboarding');
    } else if (profile?.onboardingComplete && isOnboarding) {
      router.replace('/(tabs)');
    }
  }, [loaded, profile?.onboardingComplete, segments]);

  if (!loaded) {
    return (
      <View style={{ flex: 1, backgroundColor: Colors.bg, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator color={Colors.accent} size="large" />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: Colors.bg },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
        <Stack.Screen name="(tabs)" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <StoreProvider>
      <RootNavigation />
    </StoreProvider>
  );
}
