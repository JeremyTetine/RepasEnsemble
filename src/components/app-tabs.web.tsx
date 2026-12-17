import {
  TabList,
  TabListProps,
  Tabs,
  TabSlot,
  TabTrigger,
  TabTriggerSlotProps,
} from 'expo-router/ui';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ThemedText } from './themed-text';
import { useCurrentMember } from '@/contexts/UserContext';
import { ThemedView } from './themed-view';

import { MaxContentWidth, Spacing } from '@/constants/theme';

// Navigation web : tous les écrans principaux en onglets visibles
// (choix de Jérémy le 2026-12-15). Les écrans secondaires sont
// déclarés en déclencheurs masqués pour rester navigables par les
// boutons du planning ; sans déclaration, router.push est inerte.
export default function AppTabs() {
  const { currentMember } = useCurrentMember();
  const isAdmin = currentMember?.role === 'admin';
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        <CustomTabList>
          <TabTrigger name="home" href="/" asChild>
            <TabButton>Sondage</TabButton>
          </TabTrigger>
          <TabTrigger name="explore" href="/explore" asChild>
            <TabButton>Famille</TabButton>
          </TabTrigger>
          <TabTrigger name="calendar" href="/calendar" asChild>
            <TabButton>Calendrier</TabButton>
          </TabTrigger>
          <TabTrigger name="recipes" href="/recipes" asChild>
            <TabButton>Recettes</TabButton>
          </TabTrigger>
          <TabTrigger name="shopping-list" href="/shopping-list" asChild>
            <TabButton>Courses</TabButton>
          </TabTrigger>
          <TabTrigger name="stock" href={'/stock' as never} asChild>
            <TabButton>Stock</TabButton>
          </TabTrigger>
          <TabTrigger name="history" href="/history" asChild>
            <TabButton>Historique</TabButton>
          </TabTrigger>

          {isAdmin ? (
            <TabTrigger name="affaires" href={'/affaires' as never} asChild>
              <TabButton>Mes affaires</TabButton>
            </TabTrigger>
          ) : (
            <TabTrigger name="affaires" href={'/affaires' as never} asChild>
              <HiddenTabButton>Mes affaires</HiddenTabButton>
            </TabTrigger>
          )}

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
  const isSurvey = String(children) === 'Sondage';
  return (
    <Pressable
      {...props}
      style={({ pressed }) =>
        pressed ? styles.pressed : undefined
      }
    >
      <ThemedView
        type={isFocused ? 'backgroundSelected' : 'backgroundElement'}
        style={[styles.tabButtonView, isSurvey && styles.surveyButtonView]}
      >
        <ThemedText
          type="small"
          themeColor={isFocused ? 'text' : 'textSecondary'}
          style={isSurvey ? styles.surveyText : undefined}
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

export function CustomTabList(props: TabListProps) {
  return (
    <View {...props} style={styles.tabListContainer}>
      <ThemedView type="backgroundElement" style={styles.innerContainer}>
        <ThemedText type="smallBold" style={styles.brandText}>
          Repas Ensemble
        </ThemedText>

        {props.children}
      </ThemedView>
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
    flexDirection: 'row',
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
  },
  brandText: {
    marginRight: 'auto',
  },
  pressed: {
    opacity: 0.7,
  },
  tabButtonView: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
  },
  surveyButtonView: {
    backgroundColor: '#315B45',
  },
  surveyText: {
    fontWeight: '800',
  },
  hiddenTabButton: {
    display: 'none',
  },
});