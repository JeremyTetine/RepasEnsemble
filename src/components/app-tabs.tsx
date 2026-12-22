import { Tabs } from 'expo-router';
import { Image, Text, useColorScheme } from 'react-native';

import { Colors } from '@/constants/theme';

// Onglets classiques (JavaScript) plutôt que NativeTabs :
// avec NativeTabs, un onglet masqué (hidden) ne peut pas être
// atteint du tout, même par router.push. C'est ce qui rendait
// les boutons Recettes, Courses, Historique et Préférences inertes.
// Choix de Jérémy le 2026-12-15 : tous les écrans principaux en
// onglets visibles ; les écrans secondaires restent masqués de la
// barre (href: null) mais navigables par les boutons.
export default function AppTabs() {
  const scheme = useColorScheme();
  const colors = Colors[scheme ?? 'light'];

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: '#8A958D',
        tabBarStyle: {
          backgroundColor: colors.background,
          borderTopColor: colors.backgroundElement,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Sondage',
          tabBarIcon: ({ color }) => (
            <Image
              source={require('@/assets/images/tabIcons/home.png')}
              style={{ width: 24, height: 24, tintColor: color }}
              resizeMode="contain"
            />
          ),
        }}
      />

      <Tabs.Screen
        name="explore"
        options={{
          title: 'Famille',
          tabBarIcon: ({ color }) => (
            <Image
              source={require('@/assets/images/tabIcons/explore.png')}
              style={{ width: 24, height: 24, tintColor: color }}
              resizeMode="contain"
            />
          ),
        }}
      />

      <Tabs.Screen
        name="calendar"
        options={{
          title: 'Calendrier',
          tabBarIcon: () => <Text style={{ fontSize: 20 }}>🗓️</Text>,
        }}
      />

      {/* Recettes familiales : route conservée (bouton admin des
          courses) mais retirée de la barre — les recettes
          personnelles vivent sur Recettes Ensemble. */}
      <Tabs.Screen name="recipes" options={{ href: null }} />

      <Tabs.Screen
        name="shopping-list"
        options={{
          title: 'Courses',
          tabBarIcon: () => <Text style={{ fontSize: 20 }}>🛒</Text>,
        }}
      />

      <Tabs.Screen
        name="history"
        options={{
          title: 'Historique',
          tabBarIcon: () => <Text style={{ fontSize: 20 }}>🕘</Text>,
        }}
      />

      {/* Écrans masqués de la barre, mais navigables par les boutons */}
      <Tabs.Screen name="planning" options={{ href: null }} />
      <Tabs.Screen name="preferences" options={{ href: null }} />
      <Tabs.Screen name="profile" options={{ href: null }} />
      <Tabs.Screen name="invitations" options={{ href: null }} />
      <Tabs.Screen name="invite" options={{ href: null }} />
      <Tabs.Screen name="confirm-email" options={{ href: null }} />
      <Tabs.Screen name="reset-password" options={{ href: null }} />
    </Tabs>
  );
}