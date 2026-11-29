import { useCurrentMember } from '@/contexts/UserContext';
import { useEffect, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { supabase } from '@/lib/supabase';
import { signOutCurrentSession } from '@/lib/auth-session';
import { showLogoutFeedback } from '@/lib/logout-feedback';
import { router } from 'expo-router';

type FamilyMember = {
  id: string;
  name: string;
  role: 'admin' | 'member';
};

export default function FamilyScreen() {
  const { currentMember, setCurrentMember } = useCurrentMember();
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);

  async function logout() {
    if (signingOut) return;

    setSigningOut(true);
    try {
      await signOutCurrentSession(supabase.auth);
      setCurrentMember(null);
      router.replace('/');
      showLogoutFeedback(
        'Déconnexion réussie',
        'Vous avez été déconnecté avec succès.'
      );
    } catch (error) {
      showLogoutFeedback(
        'Déconnexion impossible',
        error instanceof Error ? error.message : 'Une erreur inconnue est survenue.'
      );
    } finally {
      setSigningOut(false);
    }
  }

  useEffect(() => {
    async function loadMembers() {
      if (!currentMember?.familyId) {
        setMembers([]);
        setLoading(false);
        return;
      }

      try {
        const { data, error } = await supabase
          .from('family_members')
          .select('id, name, role')
          .eq('family_id', currentMember.familyId)
          .order('name');

        if (error) throw error;
        setMembers((data || []).map(member => ({
          id: member.id,
          name: member.name,
          role: member.role === 'admin' ? 'admin' : 'member',
        })));
      } catch (error: any) {
        Alert.alert(
          'Erreur',
          error.message || 'Impossible de récupérer les membres.'
        );
      } finally {
        setLoading(false);
      }
    }

    loadMembers();

    if (!currentMember?.familyId) return;

    const channel = supabase
      .channel(`family-members-${currentMember.familyId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'family_members',
          filter: `family_id=eq.${currentMember.familyId}`,
        },
        () => {
          void loadMembers();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [currentMember?.familyId]);

  function removeMember(id: string) {
    const member = members.find(item => item.id === id);

    if (!member) return;

    if (member.role === 'admin') {
      Alert.alert(
        'Suppression impossible',
        'L’administrateur ne peut pas être supprimé pour le moment.'
      );
      return;
    }

    Alert.alert(
      'Supprimer ce membre ?',
      'Cette personne sera retirée de la liste.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: async () => {
            if (currentMember?.role !== 'admin') {
              Alert.alert('Autorisation requise', 'Seul l’administrateur peut retirer un membre.');
              return;
            }

            try {
              const { error } = await supabase
                .from('family_members')
                .delete()
                .eq('id', id)
                .eq('family_id', currentMember.familyId);

              if (error) throw error;
              setMembers(members.filter(item => item.id !== id));
            } catch (error: any) {
              Alert.alert('Suppression impossible', error.message || 'Impossible de retirer ce membre.');
            }
          },
        },
      ]
    );
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator size="large" color="#315B45" />
        <Text style={styles.loadingText}>
          Chargement de la famille...
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>REPAS ENSEMBLE</Text>
        <Text style={styles.title}>Ma famille 👨‍👩‍👧‍👦</Text>
        <Image
          source={require('@/assets/images/food/family-table.jpg')}
          style={styles.banner}
          contentFit="cover"
          transition={180}
        />
        <Text style={styles.subtitle}>
          Ajoute les personnes qui participeront à l&apos;organisation des repas.
        </Text>
        {currentMember && (
  <View style={styles.logoutCard}>
    <Text style={styles.connectedText}>
      Connecté en tant que {currentMember.name}
    </Text>

    <Pressable
      style={styles.logoutButton}
      onPress={() => void logout()}
      disabled={signingOut}
    >
      <Text style={styles.logoutButtonText}>
        {signingOut ? 'Déconnexion...' : 'Se déconnecter'}
      </Text>
    </Pressable>
  </View>
)}

        <View style={styles.actionCard}>
          <Pressable
            style={styles.actionButton}
            onPress={() => router.push('/profile')}
          >
            <Text style={styles.actionButtonText}>Mon profil</Text>
          </Pressable>
          <Pressable
            style={[styles.actionButton, styles.secondaryActionButton]}
            onPress={() => router.push('/preferences')}
          >
            <Text style={styles.actionButtonText}>Mes préférences alimentaires</Text>
          </Pressable>
          {currentMember?.role === 'admin' && (
            <Pressable
              style={[styles.actionButton, styles.secondaryActionButton]}
              onPress={() => router.push('/invitations')}
            >
              <Text style={[styles.actionButtonText, styles.secondaryActionText]}>
                Invitations familiales
              </Text>
            </Pressable>
          )}
        </View>

        <View style={styles.listHeader}>
          <Text style={styles.sectionTitle}>Les membres</Text>
          <Text style={styles.counter}>
            {members.length} personne(s)
          </Text>
        </View>

        {members.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyIcon}>🏡</Text>
            <Text style={styles.emptyTitle}>
              Ta famille t&apos;attend !
            </Text>
            <Text style={styles.emptyText}>
              Ajoute le premier membre pour commencer.
            </Text>
          </View>
        ) : (
          members.map(member => (
            <View key={member.id} style={styles.memberCard}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {member.name.charAt(0).toUpperCase()}
                </Text>
              </View>

              <View style={styles.memberInfo}>
                <Text style={styles.memberName}>
                  {member.name}
                </Text>
                <Text style={styles.memberRole}>
                  {member.role === 'admin'
                    ? 'Administrateur de la famille'
                    : 'Membre de la famille'}
                </Text>
              </View>

              {member.role !== 'admin' && (
                <Pressable
                  style={styles.deleteButton}
                  onPress={() => removeMember(member.id)}
                >
                  <Text style={styles.deleteText}>
                    Supprimer
                  </Text>
                </Pressable>
              )}
            </View>
          ))
        )}

        <Text style={styles.footer}>
          Les membres sont synchronisés avec Supabase. ❤️
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  banner: {
    width: '100%',
    height: 150,
    borderRadius: 18,
    marginTop: 16,
    marginBottom: 18,
  },
  actionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E8EDE7',
  },
  actionButton: {
    backgroundColor: '#315B45',
    padding: 15,
    borderRadius: 12,
    alignItems: 'center',
  },
  actionButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryActionButton: {
    backgroundColor: '#E8F0E7',
    marginTop: 9,
  },
  secondaryActionText: {
    color: '#315B45',
  },
    logoutCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E8EDE7',
  },
  connectedText: {
    color: '#263D32',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 12,
  },
  logoutButton: {
    backgroundColor: '#B45D54',
    padding: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  logoutButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  container: {
    flex: 1,
    backgroundColor: '#F7F8F4',
    justifyContent: 'center',
  },
  content: {
    padding: 22,
    paddingBottom: 45,
  },
  loadingText: {
    textAlign: 'center',
    marginTop: 12,
    color: '#315B45',
  },
  eyebrow: {
    color: '#789078',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
    marginTop: 12,
  },
  title: {
    fontSize: 29,
    fontWeight: '800',
    color: '#263D32',
    marginTop: 8,
  },
  subtitle: {
    color: '#78847B',
    fontSize: 14,
    lineHeight: 21,
    marginTop: 9,
    marginBottom: 25,
  },
  form: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 19,
    borderWidth: 1,
    borderColor: '#E8EDE7',
  },
  formTitle: {
    color: '#263D32',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 20,
  },
  label: {
    color: '#526B59',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#F7F8F4',
    borderWidth: 1,
    borderColor: '#E1E8E0',
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    color: '#263D32',
    marginBottom: 17,
  },
  addButton: {
    backgroundColor: '#315B45',
    padding: 16,
    borderRadius: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  addButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 29,
    marginBottom: 14,
  },
  sectionTitle: {
    color: '#263D32',
    fontSize: 20,
    fontWeight: '800',
  },
  counter: {
    color: '#789078',
    fontSize: 12,
    fontWeight: '600',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 25,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E8EDE7',
  },
  emptyIcon: {
    fontSize: 35,
    marginBottom: 12,
  },
  emptyTitle: {
    color: '#263D32',
    fontSize: 16,
    fontWeight: '800',
  },
  emptyText: {
    color: '#87928A',
    fontSize: 13,
    marginTop: 7,
    textAlign: 'center',
  },
  memberCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E8EDE7',
  },
  avatar: {
    width: 43,
    height: 43,
    borderRadius: 22,
    backgroundColor: '#E8F0E7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: '#315B45',
    fontSize: 18,
    fontWeight: '800',
  },
  memberInfo: {
    flex: 1,
    marginLeft: 12,
  },
  memberName: {
    color: '#263D32',
    fontSize: 15,
    fontWeight: '800',
  },
  memberRole: {
    color: '#87928A',
    fontSize: 11,
    marginTop: 4,
  },
  deleteButton: {
    padding: 8,
  },
  deleteText: {
    color: '#B45D54',
    fontSize: 12,
    fontWeight: '700',
  },
  footer: {
    color: '#87928A',
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 19,
    marginTop: 28,
  },
});
