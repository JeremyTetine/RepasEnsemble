import {
  TabList,
  TabListProps,
  Tabs,
  TabSlot,
  TabTrigger,
  TabTriggerSlotProps,
} from 'expo-router/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';
import { FoodAnimation } from './food-animation';

import { MaxContentWidth, Spacing } from '@/constants/theme';

// Navigation web : tous les écrans principaux en onglets visibles
// (choix de Jérémy le 2026-12-15). Sur téléphone (largeur < 700),
// les onglets principaux restent visibles et défilent au doigt ;
// Famille et le compte passent dans un menu hamburger
// (choix de Jérémy le 2026-12-17). Les écrans secondaires sont
// déclarés en déclencheurs masqués pour rester navigables par les
// boutons du planning ; sans déclaration, router.push est inerte.
export default function AppTabs() {
  const { width } = useWindowDimensions();
  const isPhone = width < 700;
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        <CustomTabList>
          <TabTrigger name="home" href="/" asChild>
            <TabButton>Sondage</TabButton>
          </TabTrigger>
          {isPhone ? (
            <TabTrigger name="explore" href="/explore" asChild>
              <HiddenTabButton>Famille</HiddenTabButton>
            </TabTrigger>
          ) : (
            <TabTrigger name="explore" href="/explore" asChild>
              <TabButton>Famille</TabButton>
            </TabTrigger>
          )}
          {isPhone ? (
            <TabTrigger name="calendar" href="/calendar" asChild>
              <HiddenTabButton>Calendrier</HiddenTabButton>
            </TabTrigger>
          ) : (
            <TabTrigger name="calendar" href="/calendar" asChild>
              <TabButton>Calendrier</TabButton>
            </TabTrigger>
          )}
          {isPhone ? (
            <TabTrigger name="history" href="/history" asChild>
              <TabButton>Historique</TabButton>
            </TabTrigger>
          ) : (
            <TabTrigger name="history" href="/history" asChild>
              <HiddenTabButton>Historique</HiddenTabButton>
            </TabTrigger>
          )}
          {/* Recettes, courses et stock ont migré vers
              Recettes Ensemble : routes supprimées. */}
          <TabTrigger name="aide" href={'/aide' as never} asChild>
            <HiddenTabButton>Aide</HiddenTabButton>
          </TabTrigger>
          <TabTrigger name="carte" href={'/carte' as never} asChild>
            <HiddenTabButton>Carte</HiddenTabButton>
          </TabTrigger>
          {/* Écrans masqués de la barre, mais navigables par les boutons */}
          <TabTrigger name="planning" href="/planning" asChild>
            <HiddenTabButton>Planning</HiddenTabButton>
          </TabTrigger>
          <TabTrigger name="preferences" href="/preferences" asChild>
            <HiddenTabButton>Préférences</HiddenTabButton>
          </TabTrigger>
          <TabTrigger name="profile" href="/profile" asChild>
            <HiddenTabButton>Profil</HiddenTabButton>
          </TabTrigger>
          <TabTrigger name="invitations" href="/invitations" asChild>
            <HiddenTabButton>Invitations</HiddenTabButton>
          </TabTrigger>
          <TabTrigger name="invite" href="/invite" asChild>
            <HiddenTabButton>Invitation</HiddenTabButton>
          </TabTrigger>
          <TabTrigger name="stats" href={'/stats' as never} asChild>
            <HiddenTabButton>Statistiques</HiddenTabButton>
          </TabTrigger>
          <TabTrigger name="courses" href={'/courses' as never} asChild>
            <HiddenTabButton>Courses et stock</HiddenTabButton>
          </TabTrigger>
          <TabTrigger name="legal" href={'/legal' as never} asChild>
            <HiddenTabButton>Légal</HiddenTabButton>
          </TabTrigger>
          <TabTrigger name="confirm-login" href={'/confirm-login' as never} asChild>
            <HiddenTabButton>Connexion</HiddenTabButton>
          </TabTrigger>
          <TabTrigger name="confirm-email" href="/confirm-email" asChild>
            <HiddenTabButton>Confirmation</HiddenTabButton>
          </TabTrigger>
          <TabTrigger name="reset-password" href="/reset-password" asChild>
            <HiddenTabButton>Mot de passe</HiddenTabButton>
          </TabTrigger>
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

export function TabButton({
  children,
  isFocused,
  ref: _ref,
  // `href` est retiré volontairement : TabTrigger l'injecte et
  // React Native Web transformerait le Pressable en <a href>, ce
  // qui rechargeait toute la page (navigation native) au lieu de
  // changer d'onglet côté client.
  href: _href,
  ...props
}: TabTriggerSlotProps) {
  return (
    <Pressable
      {...props}
      style={({ pressed }) =>
        pressed ? styles.pressed : undefined
      }
    >
      <ThemedView
        type={isFocused ? 'backgroundSelected' : 'backgroundElement'}
        style={[styles.tabButtonView, isFocused && styles.focusedButtonView]}
      >
        <ThemedText type="small" themeColor={isFocused ? 'text' : 'textSecondary'} style={[styles.tabLabel, isFocused && styles.focusedText]}>
          {children}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

export function HiddenTabButton({
  children,
  isFocused: _isFocused,
  ref: _ref,
  href: _href,
  ...props
}: TabTriggerSlotProps) {
  return (
    <Pressable {...props} style={styles.hiddenTabButton}>
      <Text>{children}</Text>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps) {
  const { width } = useWindowDimensions();
  const isPhone = width < 700;
  const [menuOpen, setMenuOpen] = useState(false);

  function goTo(path: '/explore' | '/calendar' | '/profile' | '/aide') {
    setMenuOpen(false);
    router.push(path as never);
  }

  return (
    <View {...props} style={styles.tabListContainer}>
      <ThemedView type="backgroundElement" style={[styles.innerContainer, isPhone && styles.innerContainerPhone]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Voir la carte mentale du site" onPress={() => router.push('/carte' as never)} style={styles.brandText}>
          <View style={styles.brandRow}>
            <FoodAnimation size={isPhone ? 34 : 42} />
            <ThemedText type="smallBold" style={styles.brandLabel}>Repas Ensemble</ThemedText>
          </View>
        </Pressable>
        {!isPhone ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Voir l'historique des repas" onPress={() => router.push('/history' as never)} style={[styles.modeButton, styles.modeButtonHistorique]}>
            <Text style={styles.modeButtonText}>Historique</Text>
          </Pressable>
        ) : null}

        {isPhone ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.phoneTabs}
              style={styles.phoneScroll}
            >
              {props.children}
            </ScrollView>
            <Pressable
              accessibilityLabel="Menu"
              onPress={() => setMenuOpen(open => !open)}
              style={styles.burgerButton}
            >
              <Text style={styles.burgerText}>{menuOpen ? '✕' : '☰'}</Text>
            </Pressable>
          </>
        ) : (
          props.children
        )}
      </ThemedView>

      {isPhone && menuOpen ? (
        <View style={styles.menuCard}>
          <Pressable style={styles.menuItem} onPress={() => goTo('/explore')}>
            <Text style={styles.menuItemText}>Famille</Text>
          </Pressable>
          <Pressable style={styles.menuItem} onPress={() => goTo('/calendar')}>
            <Text style={styles.menuItemText}>Calendrier</Text>
          </Pressable>
          <Pressable style={styles.menuItem} onPress={() => goTo('/profile')}>
            <Text style={styles.menuItemText}>Mon compte</Text>
          </Pressable>
          <Pressable style={styles.menuItem} onPress={() => goTo('/aide')}>             <Text style={styles.menuItemText}>Aide</Text>           </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tabListContainer: {
    position: 'absolute',
    width: '100%',
    padding: Spacing.three,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'column',
  },
  innerContainer: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.five,
    borderRadius: Spacing.five,
    flexDirection: 'row',
    alignItems: 'center',
    flexGrow: 1,
    gap: Spacing.two,
    maxWidth: MaxContentWidth,
    width: '100%',
  },
  innerContainerPhone: {
    paddingHorizontal: Spacing.two,
    gap: Spacing.one,
  },
  brandText: {
    marginRight: 'auto',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  phoneScroll: {
    flex: 1,
  },
  phoneTabs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingRight: Spacing.two,
  },
  burgerButton: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
    backgroundColor: '#EFECE7',
  },
  burgerText: {
    color: '#44403C',
    fontSize: 16,
    fontWeight: '800',
  },
  menuCard: {
    alignSelf: 'flex-end',
    marginTop: Spacing.two,
    backgroundColor: '#FFFFFF',
    borderRadius: Spacing.three,
    padding: Spacing.two,
    minWidth: 200,
    shadowColor: '#24352B',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  menuItem: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: Spacing.two,
  },
  menuItemText: {
    color: '#24352B',
    fontSize: 16,
    fontWeight: '700',
  },
  modeButton: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999 },
  modeButtonHistorique: { backgroundColor: '#DCE8DD' },
  modeButtonRepas: { backgroundColor: '#F3E2C4' },
  modeButtonText: { color: '#24352B', fontSize: 12, fontWeight: '800' },
  pressed: {
    opacity: 0.7,
  },
  tabButtonView: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.three,
  },
  tabLabel: {
    fontSize: 13,
  },
  brandLabel: {
    fontSize: 13,
  },
  focusedButtonView: {
    backgroundColor: '#44403C',
  },
  focusedText: {
    fontWeight: '800',
    color: '#FFFFFF',
  },
  hiddenTabButton: {
    display: 'none',
  },
});
