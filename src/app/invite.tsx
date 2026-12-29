import { useCurrentMember } from '@/contexts/UserContext';
import { authStorage } from '@/lib/auth-storage';
import {
  acceptFamilyInvitationOnce,
  clearPendingFamilyInvitation,
  assertInvitationFamilyMatch,
  InvitationAcceptedCleanupError,
  getFamilyInvitationErrorMessage,
  navigateToPlanningAfterInvitation,
  savePendingFamilyInvitation,
} from '@/lib/family-invitation';
import { getConfirmedUser } from '@/lib/auth-session';
import { registerPushToken } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';
import { Image } from 'expo-image';
import { FoodAnimation } from '@/components/food-animation';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function InviteScreen() {
  const { token: routeToken } = useLocalSearchParams<{
    token?: string | string[];
  }>();
  const token =
    typeof routeToken === 'string' ? routeToken.trim() || null : null;
  const { authUserId, setCurrentMember, currentMember, refreshMemberships } =
    useCurrentMember();
  const [accepting, setAccepting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [emailMismatch, setEmailMismatch] = useState(false);
  const [canLeaveAndJoin, setCanLeaveAndJoin] = useState(false);
  const [leavingFamily, setLeavingFamily] = useState(false);
  const [acceptedInvitation, setAcceptedInvitation] = useState<{
    userId: string;
    token: string;
    familyId: string;
  } | null>(null);
  const acceptanceInFlight = useRef(false);
  const autoAcceptAttempted = useRef<string | null>(null);
  const acceptedFamilyId =
    acceptedInvitation?.userId === authUserId &&
    acceptedInvitation.token === token
      ? acceptedInvitation.familyId
      : null;

  const currentFamilyId = currentMember?.familyId;
  const missingTokenNotice = !token
    ? 'Ce lien ne contient aucun code d’invitation.'
    : null;

  const acceptInvitation = useCallback(async () => {
    if (!token || acceptanceInFlight.current) return;
    acceptanceInFlight.current = true;

    if (!authUserId) {
      try {
        await savePendingFamilyInvitation(authStorage, token);
        router.replace('/');
      } catch (error) {
        setNotice(
          error instanceof Error
            ? `Invitation non enregistrée : ${error.message}`
            : 'Impossible de conserver ce lien sur cet appareil.'
        );
      } finally {
        acceptanceInFlight.current = false;
      }
      return;
    }

    let familyId = acceptedFamilyId;
    try {
      await savePendingFamilyInvitation(authStorage, token);
      setAccepting(true);
      const user = await getConfirmedUser(supabase.auth, authUserId);
      if (!user) {
        setNotice(
          'Confirme ton adresse e-mail avant d’accepter cette invitation.'
        );
        return;
      }

      try {
        familyId = await acceptFamilyInvitationOnce(
          authStorage,
          token,
          async invitationToken => {
            const { data, error } = await supabase.rpc(
              'accept_family_invitation',
              { p_token: invitationToken }
            );
            if (error) throw error;
            return typeof data === 'string' ? data : null;
          },
          user.id
        );
        setAcceptedInvitation({ userId: user.id, token, familyId });
      } catch (error) {
        if (error instanceof InvitationAcceptedCleanupError) {
          familyId = error.familyId;
          setAcceptedInvitation({ userId: user.id, token, familyId });
        } else {
          throw error;
        }
      }

      if (!familyId) {
        throw new Error('Supabase n’a pas confirmé la famille à rejoindre.');
      }
      const confirmedFamilyId = familyId;

      const memberLoaded = await navigateToPlanningAfterInvitation(
        confirmedFamilyId,
        async () => {
          const { data: member, error: memberError } = await supabase
            .from('family_members')
            .select('id, name, role, family_id, is_super_admin')
            .eq('auth_user_id', user.id)
            .eq('family_id', confirmedFamilyId)
            .maybeSingle();

          if (memberError) throw memberError;
          if (!member) return false;
          assertInvitationFamilyMatch(member.family_id, confirmedFamilyId);

          setCurrentMember({
            id: member.id,
            name: member.name,
            role: member.role === 'admin' ? 'admin' : 'member',
            familyId: member.family_id,
            isSuperAdmin: member.is_super_admin === true,
          });
          try {
            await registerPushToken(member.family_id, member.id);
          } catch {
            // Push registration remains optional until infrastructure is configured.
          }
          return true;
        },
        route => router.replace(route)
      );
      if (!memberLoaded) {
        throw new Error('Membre introuvable après l’invitation.');
      }
      refreshMemberships(confirmedFamilyId);
    } catch (error: unknown) {
      const message = getFamilyInvitationErrorMessage(error);
      if (!familyId && message.includes('autre adresse')) {
        setEmailMismatch(true);
        try {
          await clearPendingFamilyInvitation(authStorage, token);
        } catch {
          // Le bouton Ignorer permettra de repartir quand meme.
        }
      }
      if (!familyId && message.includes('déjà associé à une famille')) {
        setCanLeaveAndJoin(true);
      }
      setNotice(
        familyId
          ? `Invitation acceptée, mais le planning n’a pas pu être chargé : ${
              error instanceof Error
                ? error.message
                : 'réessaie de recharger l’application.'
            }`
          : getFamilyInvitationErrorMessage(error)
      );
    } finally {
      setAccepting(false);
      acceptanceInFlight.current = false;
    }
  }, [acceptedFamilyId, authUserId, setCurrentMember, refreshMemberships, token]);

  // Cas « déjà dans une famille » : on quitte la famille actuelle
  // (supprimée si l'utilisateur est le seul membre) puis on retente
  // l'acceptation de l'invitation.
  const leaveAndJoin = useCallback(async () => {
    if (!token || leavingFamily || !currentFamilyId) return;
    setLeavingFamily(true);
    setNotice(null);
    try {
      const { error } = await supabase.rpc('leave_family', {
        p_family_id: currentFamilyId,
      });
      if (error) {
        const raw = String(error.message || '').toLowerCase();
        setNotice(
          raw.includes('other members remain')
            ? 'Tu es propriétaire d’une famille avec d’autres membres : transfère d’abord la gestion ou demande à un membre de créer une nouvelle famille.'
            : getFamilyInvitationErrorMessage(error)
        );
        return;
      }
      refreshMemberships();
      setCanLeaveAndJoin(false);
      await acceptInvitation();
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : 'Impossible de quitter ta famille actuelle.'
      );
    } finally {
      setLeavingFamily(false);
    }
  }, [
    acceptInvitation,
    currentFamilyId,
    leavingFamily,
    refreshMemberships,
    token,
  ]);

  useEffect(() => {
    if (!authUserId || !token) return;

    const attemptKey = JSON.stringify([authUserId, token]);
    if (autoAcceptAttempted.current === attemptKey) return;
    autoAcceptAttempted.current = attemptKey;
    void acceptInvitation();
  }, [acceptInvitation, authUserId, token]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.card}>
        <Image
          source={require('@/assets/images/food/family-table.jpg')}
          style={styles.banner}
          contentFit="cover"
          transition={180}
        />
        <FoodAnimation size={120} />
        <Text style={styles.title}>Invitation familiale</Text>
        <Text style={styles.subtitle}>
          Utilise ce lien uniquement si tu as été invité.
        </Text>
        {missingTokenNotice ? (
          <Text accessibilityRole="alert" style={styles.notice}>
            {missingTokenNotice}
          </Text>
        ) : notice ? (
          <Text accessibilityRole="alert" style={styles.notice}>
            {notice}
          </Text>
        ) : null}
        {canLeaveAndJoin ? (
          <>
            <Text style={styles.leaveHint}>
              Tu es déjà dans une famille. Pour rejoindre celle-ci,
              quitte d’abord la tienne : si tu es le seul membre, elle
              sera supprimée.
            </Text>
            <Pressable
              style={[styles.leaveButton, leavingFamily && styles.disabled]}
              onPress={() => void leaveAndJoin()}
              disabled={leavingFamily}
            >
              {leavingFamily ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>
                  Quitter ma famille et rejoindre
                </Text>
              )}
            </Pressable>
          </>
        ) : null}
        <Pressable
          style={[styles.button, accepting && styles.disabled]}
          onPress={emailMismatch ? () => router.replace('/') : acceptInvitation}
          disabled={accepting || leavingFamily || (!token && !emailMismatch)}
        >
          {accepting || leavingFamily ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.buttonText}>
              {emailMismatch ? 'Ignorer et aller au planning' : acceptedFamilyId ? 'Réessayer le chargement' : 'Rejoindre la famille'}
            </Text>
          )}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
    padding: 22,
    justifyContent: 'center',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 22,
  },
  title: { color: '#24352B', fontSize: 26, fontWeight: '800' },
  banner: {
    width: '100%',
    height: 150,
    borderRadius: 16,
    marginBottom: 16,
  },
  subtitle: { color: '#78847B', marginTop: 8, marginBottom: 20 },
  notice: { color: '#D64541', lineHeight: 20, marginBottom: 16 },
  button: {
    backgroundColor: '#B45309',
    padding: 16,
    borderRadius: 13,
    alignItems: 'center',
  },
  disabled: { opacity: 0.6 },
  buttonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
  leaveHint: {
    color: '#78847B',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 12,
  },
  leaveButton: {
    backgroundColor: '#8A5A44',
    padding: 14,
    borderRadius: 13,
    alignItems: 'center',
    marginBottom: 10,
  },
});
