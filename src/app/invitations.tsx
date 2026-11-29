import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { useCurrentMember } from '@/contexts/UserContext';
import { supabase } from '@/lib/supabase';

type Invitation = {
  id: string;
  token: string;
  invited_email: string | null;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
};

export default function InvitationsScreen() {
  const { currentMember } = useCurrentMember();
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [now, setNow] = useState<number>(0);
  const [invitedEmail, setInvitedEmail] = useState('');

  async function loadInvitations() {
    if (!currentMember?.familyId || currentMember.role !== 'admin') {
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('family_invitations')
        .select('id, token, invited_email, expires_at, used_at, revoked_at')
        .eq('family_id', currentMember.familyId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setInvitations(data || []);
    } catch (error: any) {
      Alert.alert(
        'Invitations indisponibles',
        error.message || 'Applique d’abord la migration des invitations.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      setNow(Date.now());
      if (!currentMember?.familyId || currentMember.role !== 'admin') {
        setLoading(false);
        return;
      }

      void supabase
        .from('family_invitations')
        .select('id, token, invited_email, expires_at, used_at, revoked_at')
        .eq('family_id', currentMember.familyId)
        .order('created_at', { ascending: false })
        .then(({ data, error }) => {
          if (error) {
            Alert.alert('Invitations indisponibles', error.message);
            setLoading(false);
            return;
          }
          setInvitations(data || []);
          setLoading(false);
        });
    }, 0);
    return () => clearTimeout(timer);
  }, [currentMember?.familyId, currentMember?.role]);

  async function createInvitation() {
    if (!currentMember?.familyId) return;
    const email = invitedEmail.trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      Alert.alert('Adresse invalide', 'Entre l’adresse e-mail du membre invité.');
      return;
    }
    setCreating(true);

    try {
      const { data, error } = await supabase.rpc(
        'create_family_invitation',
        {
          p_family_id: currentMember.familyId,
          p_invited_email: email,
        }
      );

      if (error) throw error;
      await loadInvitations();
      setInvitedEmail('');

      const invitation = Array.isArray(data) ? data[0] : null;
      if (!invitation?.token) {
        throw new Error('Invitation non créée.');
      }

      const link = Linking.createURL('/invite', {
        queryParams: { token: invitation.token },
      });

      Alert.alert(
        'Invitation créée',
        'Utilise Copier le lien ou Partager dans la liste.',
        [
          {
            text: 'Partager',
            onPress: () => {
              void Share.share({
                title: 'Invitation RepasEnsemble',
                message: `Rejoins notre famille sur RepasEnsemble : ${link}`,
              });
            },
          },
          { text: 'OK' },
        ]
      );
    } catch (error: any) {
      Alert.alert(
        'Création impossible',
        error.message || 'Vérifie que la migration des invitations est appliquée.'
      );
    } finally {
      setCreating(false);
    }
  }

  async function revokeInvitation(invitation: Invitation) {
    Alert.alert(
      'Révoquer l’invitation ?',
      'Ce lien ne pourra plus être utilisé.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Révoquer',
          style: 'destructive',
          onPress: async () => {
            try {
              const { error } = await supabase
                .from('family_invitations')
                .update({ revoked_at: new Date().toISOString() })
                .eq('id', invitation.id)
                .eq('family_id', currentMember?.familyId);

              if (error) throw error;
              await loadInvitations();
            } catch (error: any) {
              Alert.alert('Révocation impossible', error.message);
            }
          },
        },
      ]
    );
  }

  async function copyInvitation(token: string) {
    const link = Linking.createURL('/invite', {
      queryParams: { token },
    });
    await Clipboard.setStringAsync(link);
    Alert.alert('Lien copié', 'Le lien d’invitation est dans le presse-papiers.');
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color="#315B45" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>‹ Retour</Text>
        </Pressable>
        <Text style={styles.title}>Invitations</Text>
        <Image
          source={require('@/assets/images/food/family-table.jpg')}
          style={styles.banner}
          contentFit="cover"
          transition={180}
        />
        <Text style={styles.subtitle}>
          Jusqu’à cinq testeurs peuvent rejoindre la famille.
        </Text>

        {currentMember?.role === 'admin' ? (
          <View>
            <TextInput
              style={styles.emailInput}
              value={invitedEmail}
              onChangeText={setInvitedEmail}
              placeholder="Adresse e-mail du membre"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!creating}
            />
            <Pressable
              style={[styles.createButton, creating && styles.disabled]}
              onPress={createInvitation}
              disabled={creating}
            >
              {creating ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.createText}>Créer une invitation</Text>
              )}
            </Pressable>
          </View>
        ) : (
          <Text style={styles.hint}>
            Seul l’administrateur peut gérer les invitations.
          </Text>
        )}

        {invitations.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Aucune invitation</Text>
            <Text style={styles.emptyText}>
              Les nouveaux liens apparaîtront ici.
            </Text>
          </View>
        ) : (
          invitations.map(invitation => {
            const expired =
              now > 0 &&
              new Date(invitation.expires_at).getTime() <= now;
            const used = Boolean(invitation.used_at);
            const revoked = Boolean(invitation.revoked_at);

            return (
              <View key={invitation.id} style={styles.invitationCard}>
                {invitation.invited_email ? (
                  <Text style={styles.invitedEmail}>
                    Pour : {invitation.invited_email}
                  </Text>
                ) : null}
                <Text style={styles.status}>
                  {used
                    ? 'Utilisée'
                    : revoked
                      ? 'Révoquée'
                      : expired
                        ? 'Expirée'
                        : 'Active'}
                </Text>
                {!used && !revoked && !expired && (
                  <View style={styles.actions}>
                    <Pressable
                      style={styles.actionButton}
                      onPress={() => void copyInvitation(invitation.token)}
                    >
                      <Text style={styles.actionText}>Copier le lien</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.actionButton, styles.revokeButton]}
                      onPress={() => void revokeInvitation(invitation)}
                    >
                      <Text style={[styles.actionText, styles.revokeText]}>
                        Révoquer
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F8F4' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 22, paddingBottom: 40 },
  backButton: { alignSelf: 'flex-start', marginBottom: 10 },
  backText: { color: '#315B45', fontSize: 16, fontWeight: '700' },
  title: { color: '#263D32', fontSize: 28, fontWeight: '800' },
  banner: {
    width: '100%',
    height: 140,
    borderRadius: 16,
    marginTop: 14,
    marginBottom: 18,
  },
  subtitle: { color: '#78847B', marginTop: 8, marginBottom: 20 },
  emailInput: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE4DC',
    borderWidth: 1,
    borderRadius: 13,
    padding: 14,
    marginBottom: 10,
    color: '#263D32',
  },
  createButton: {
    backgroundColor: '#315B45',
    padding: 16,
    borderRadius: 13,
    alignItems: 'center',
  },
  disabled: { opacity: 0.6 },
  createText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
  hint: { color: '#78847B', textAlign: 'center', marginVertical: 18 },
  emptyCard: {
    marginTop: 18,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
  },
  emptyTitle: { color: '#263D32', fontWeight: '800', fontSize: 16 },
  emptyText: { color: '#78847B', marginTop: 6, textAlign: 'center' },
  invitationCard: {
    marginTop: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
  },
  status: { color: '#263D32', fontWeight: '800' },
  invitedEmail: { color: '#78847B', marginBottom: 5 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  actionButton: {
    flex: 1,
    backgroundColor: '#E8F0E7',
    borderRadius: 10,
    padding: 11,
    alignItems: 'center',
  },
  revokeButton: { backgroundColor: '#F7EAE8' },
  actionText: { color: '#315B45', fontWeight: '700' },
  revokeText: { color: '#B45D54' },
});
