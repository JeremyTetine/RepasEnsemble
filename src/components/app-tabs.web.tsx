import {
  TabList,
  TabListProps,
  Tabs,
  TabSlot,
  TabTrigger,
  TabTriggerSlotProps,
} from 'expo-router/ui';
import { router } from 'expo-router';
import { useCurrentMember } from '@/contexts/UserContext';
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

import { MaxContentWidth, Spacing } from '@/constants/theme';

// Navigation web : tous les écrans principaux en onglets visibles
// (choix de Jérémy le 2026-12-15). Sur téléphone (largeur < 700),
// les onglets principaux restent visibles et défilent au doigt ;
// Famille et le compte passent dans un menu hamburger
// (choix de Jérémy le 2026-12-17). Les écrans secondaires sont
// déclarés en déclencheurs masqués pour rester navigables par les
// boutons du planning ; sans déclaration, router.push est inerte.
export default function AppTabs() {
  const [modeChoisi, setModeRecettes] = useState<boolean>(() => {
    try { return typeof window !== 'undefined' && window.localStorage.getItem('repas-ensemble-mode') === 'recettes'; } catch { return false; }
  });
  const { currentMember } = useCurrentMember();
  const roleAcces = currentMember?.accessRole || 'membre_complet';
  const modeVerrouille = roleAcces === 'membre_repas' || roleAcces === 'membre_recettes';
  const modeRecettes = roleAcces === 'membre_recettes' ? true : roleAcces === 'membre_repas' ? false : modeChoisi;
  function basculerMode() {
    const prochain = !modeRecettes;
    setModeRecettes(prochain);
    try { window.localStorage.setItem('repas-ensemble-mode', prochain ? 'recettes' : 'repas'); } catch {}
    router.push((prochain ? '/recipes' : '/') as never);
  }
  const { width } = useWindowDimensions();
  const isPhone = width < 700;
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        <CustomTabList modeRecettes={modeRecettes} onBasculerMode={basculerMode} verrouille={modeVerrouille}>
          <TabTrigger name="home" href="/" asChild>
            {modeRecettes ? <HiddenTabButton>Sondage</HiddenTabButton> : <TabButton>Sondage</TabButton>}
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
          <TabTrigger name="calendar" href="/calendar" asChild>
            {modeRecettes ? <HiddenTabButton>Calendrier</HiddenTabButton> : <TabButton>Calendrier</TabButton>}
          </TabTrigger>
          <TabTrigger name="recipes" href="/recipes" asChild>
            {modeRecettes ? <TabButton>Recettes</TabButton> : <HiddenTabButton>Recettes</HiddenTabButton>}
          </TabTrigger>
          <TabTrigger name="shopping-list" href="/shopping-list" asChild>
            {modeRecettes ? <TabButton>Courses</TabButton> : <HiddenTabButton>Courses</HiddenTabButton>}
          </TabTrigger>
          <TabTrigger name="stock" href={'/stock' as never} asChild>
            {modeRecettes ? <TabButton>Stock</TabButton> : <HiddenTabButton>Stock</HiddenTabButton>}
          </TabTrigger>
          <TabTrigger name="history" href="/history" asChild>
            {modeRecettes ? <HiddenTabButton>Historique</HiddenTabButton> : <TabButton>Historique</TabButton>}
          </TabTrigger>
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
        <ThemedText
          type="small"
          themeColor={isFocused ? 'text' : 'textSecondary'}
          style={isFocused ? styles.focusedText : undefined}
        >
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
  ...props
}: TabTriggerSlotProps) {
  return (
    <Pressable {...props} style={styles.hiddenTabButton}>
      <Text>{children}</Text>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps & { modeRecettes?: boolean; onBasculerMode?: () => void; verrouille?: boolean }) {
  const { width } = useWindowDimensions();
  const isPhone = width < 700;
  const [menuOpen, setMenuOpen] = useState(false);

  function goTo(path: '/explore' | '/profile' | '/aide') {
    setMenuOpen(false);
    router.push(path as never);
  }

  return (
    <View {...props} style={styles.tabListContainer}>
      <ThemedView type="backgroundElement" style={styles.innerContainer}>
        <Pressable accessibilityRole="button" accessibilityLabel="Voir la carte mentale du site" onPress={() => router.push('/carte' as never)} style={styles.brandText}>
          <ThemedText type="smallBold">{props.modeRecettes ? "📖 Recettes Ensemble" : "🍽️ Repas Ensemble"}</ThemedText>
        </Pressable>
        {!props.verrouille ? (<Pressable accessibilityRole="button" accessibilityLabel="Basculer de mode" onPress={props.onBasculerMode} style={[styles.modeButton, props.modeRecettes ? styles.modeButtonRepas : styles.modeButtonRecettes]}>
          <Text style={styles.modeButtonText}>{props.modeRecettes ? "⇄ Repas" : "⇄ Recettes"}</Text>
        </Pressable>) : null}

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
  brandText: {
    marginRight: 'auto',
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
    fontSize: 18,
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
  modeButtonRecettes: { backgroundColor: '#F8D9E4' },
  modeButtonRepas: { backgroundColor: '#F3E2C4' },
  modeButtonText: { color: '#24352B', fontSize: 14, fontWeight: '800' },
  pressed: {
    opacity: 0.7,
  },
  tabButtonView: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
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
