import { Tabs, router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { BorderRadius, ColorPalette, GradientSet } from '../../src/theme';
import { useThemeColors, useGradients } from '../../src/themeContext';
import { Text, View, TouchableOpacity } from 'react-native';
import * as Haptics from 'expo-haptics';

function PlusTabButton({ Colors, Gradients }: { Colors: ColorPalette; Gradients: GradientSet }) {
  // Floats slightly above the bar so it reads as an action button, not just another tab.
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <TouchableOpacity
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          router.push('/quick-add');
        }}
        activeOpacity={0.85}
      >
        <LinearGradient
          colors={Gradients.accent}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{
            width: 52, height: 52, borderRadius: 26, marginTop: -22,
            alignItems: 'center', justifyContent: 'center',
            shadowColor: Colors.accent, shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.5, shadowRadius: 12, elevation: 8,
            borderWidth: 3, borderColor: Colors.bg,
          }}
        >
          <Text style={{ fontSize: 26, color: Colors.bg, fontWeight: '700', marginTop: -2 }}>+</Text>
        </LinearGradient>
      </TouchableOpacity>
    </View>
  );
}

function TabIcon({
  name, focused, Gradients, Colors,
}: { name: keyof typeof Ionicons.glyphMap; focused: boolean; Gradients: GradientSet; Colors: ColorPalette }) {
  if (focused) {
    return (
      <LinearGradient
        colors={Gradients.accent}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ width: 46, height: 32, borderRadius: BorderRadius.full, alignItems: 'center', justifyContent: 'center' }}
      >
        <Ionicons name={name} size={18} color={Colors.bg} />
      </LinearGradient>
    );
  }
  return (
    <View style={{ width: 46, height: 32, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={`${name}-outline` as keyof typeof Ionicons.glyphMap} size={20} color={Colors.textMuted} />
    </View>
  );
}

export default function TabLayout() {
  const Colors = useThemeColors();
  const Gradients = useGradients();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: Colors.glass,
          borderTopWidth: 1,
          borderTopColor: Colors.cardBorder,
          borderTopLeftRadius: BorderRadius.xl,
          borderTopRightRadius: BorderRadius.xl,
          height: 85,
          paddingBottom: 28,
          paddingTop: 10,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: -6 },
          shadowOpacity: 0.15,
          shadowRadius: 20,
          elevation: 12,
        },
        tabBarActiveTintColor: Colors.accent,
        tabBarInactiveTintColor: Colors.textMuted,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
          letterSpacing: 0.5,
          marginTop: 4,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Dashboard',
          tabBarIcon: ({ focused }) => <TabIcon name="stats-chart" focused={focused} Gradients={Gradients} Colors={Colors} />,
        }}
      />
      <Tabs.Screen
        name="log"
        options={{
          title: 'Log',
          tabBarIcon: ({ focused }) => <TabIcon name="restaurant" focused={focused} Gradients={Gradients} Colors={Colors} />,
        }}
      />
      {/* Dead-center of the 5 tabs on purpose — it's the one meant to grab the eye. */}
      <Tabs.Screen
        name="quick"
        options={{
          title: '',
          tabBarButton: () => <PlusTabButton Colors={Colors} Gradients={Gradients} />,
        }}
        listeners={{
          tabPress: (e) => {
            // Always open the quick-add modal instead of actually switching
            // tabs — tapping it should feel like a shortcut, not navigation,
            // and closing it should return you to whatever tab you were on.
            e.preventDefault();
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            router.push('/quick-add');
          },
        }}
      />
      <Tabs.Screen
        name="gym"
        options={{
          title: 'Gym',
          tabBarIcon: ({ focused }) => <TabIcon name="barbell" focused={focused} Gradients={Gradients} Colors={Colors} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ focused }) => <TabIcon name="settings" focused={focused} Gradients={Gradients} Colors={Colors} />,
        }}
      />
    </Tabs>
  );
}
