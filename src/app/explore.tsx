import { useCurrentMember } from '@/contexts/UserContext';
import { useEffect, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { FoodAnimation } from '@/components/food-animation';
import { supabase } from '@/lib/supabase';
import { signOutCurrentSession } from '@/lib/auth-session';
import { showLogoutFeedback } from '@/lib/logout-feedback';
import { router } from 'expo-router';

type FamilyMember = {
  id: string;
  name: string;
  role: 'admin' | 'member';
  accessRole: string;
};

type FoodPreferenceRow = {
  member_id: string;
  preferences: string[];
  allergies: string[];
  restrictions: string[];
};
export default function FamilyScreen() {
  const { currentMember, setCurrentMember } = useCurrentMember();
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [foodPreferences, setFoodPreferences] = useState<FoodPreferenceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);

  async function logout() {
    if (signingOut) return;

    setSigningOut(true);
    try {
      await signOutCurrentSession(supabase.auth);
      setCurrentMember(null);
      router.replace('/');
      showLogoutFeedback(
        'Déconnexion réussie',
        'Tu as été déconnecté avec succès.'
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
          .select('id, name, role, access_role')
          .eq('family_id', currentMember.familyId)
          .order('name');

        if (error) throw error;
        const preferencesResult = await supabase
          .from('food_preferences')
          .select('member_id, preferences, allergies, restrictions')
          .eq('family_id', currentMember.familyId);
        if (!preferencesResult.error) {
          setFoodPreferences(
            (preferencesResult.data || []) as FoodPreferenceRow[]
          );
        }
        setMembers((data || []).map(member => ({
          id: member.id,
          name: member.name,
          role: member.role === 'admin' ? 'admin' : 'member',
          accessRole: member.access_role || 'membre_complet',
        })));
      } catch {
        setNotice('Impossible de récupérer les membres. Réessaie dans un instant.');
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

  async function confirmRemoveMember(id: string) {
    const member = members.find(item => item.id === id);
    if (!member || !currentMember) return;
    if (member.role === 'admin') {
      setNotice("L'administrateur ne peut pas être retiré pour le moment.");
      return;
    }
    if (currentMember.role !== 'admin') {
      setNotice("Seul l'administrateur peut retirer un membre.");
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
      setPendingRemove(null);
      setNotice(`${member.name} a été retiré de la famille.`);
    } catch {
      setNotice('Impossible de retirer ce membre. Réessaie dans un instant.');
    }
  }
  async function changerRole(id: string, accessRole: string) {
    if (!currentMember || currentMember.role !== 'admin') return;
    const { error } = await supabase.from('family_members').update({ access_role: accessRole }).eq('id', id).eq('family_id', currentMember.familyId);
    if (error) { setNotice('Impossible de changer le role. Reessaie dans un instant.'); return; }
    setMembers(members.map(item => item.id === id ? { ...item, accessRole } : item));
  }
  const libellesRoles: Record<string, string> = { admin: 'Administrateur', membre_repas: 'Membre Repas', membre_recettes: 'Membre Recettes', membre_complet: 'Membre complet', invite: 'Invite' };  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator size="large" color="#DB2777" />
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

        {notice && (
          <View style={styles.noticeCard}>
            <Text style={styles.noticeText}>{notice}</Text>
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
            <Text style={[styles.actionButtonText, styles.secondaryActionText]}>Mes préférences alimentaires</Text>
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
            {members.length} {members.length > 1 ? 'personnes' : 'personne'}
          </Text>
        </View>

        {members.length === 0 ? (
          <View style={styles.emptyCard}>
            <FoodAnimation size={110} />
            <Text style={styles.emptyTitle}>
              Ta famille t&apos;attend !
            </Text>
            <Text style={styles.emptyText}>
              Ajoute le premier membre pour commencer.
            </Text>
          </View>
        ) : (
          <View style={styles.table}>
            <View style={[styles.tableRow, styles.tableHeaderRow]}>
              <Text style={[styles.memberCell, styles.headerCell]}>Membre</Text>
              <Text style={[styles.infoCell, styles.headerCell]}>Préférences</Text>
              <Text style={[styles.infoCell, styles.headerCell]}>Allergies</Text>
              <Text style={[styles.infoCell, styles.headerCell]}>Restrictions</Text>
            </View>
            {members.map((member, index) => {
              const prefs = foodPreferences.find(
                item => item.member_id === member.id
              );
              const joinList = (list?: string[]) =>
                list && list.length > 0 ? list.join(', ') : '—';
              return (
                <View
                  key={member.id}
                  style={[styles.tableRow, index % 2 === 1 && styles.tableRowAlt]}
                >
                  <View style={styles.memberCell}>
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>
                        {member.name.charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <Text style={styles.memberName}>{member.name}</Text>
                    <Text style={styles.memberRole}>
                      {member.id === currentMember?.id
                        ? "C'est toi"
                        : member.role === 'admin'
                          ? 'Administrateur'
                          : libellesRoles[member.accessRole] || 'Membre'}
                    </Text>
                    {member.role !== 'admin' && currentMember?.role === 'admin' && (
                      <View style={styles.roleChips}>
                        {(['membre_repas', 'membre_recettes', 'membre_complet', 'invite'] as string[]).map(r => (
                          <Pressable key={r} style={[styles.roleChip, member.accessRole === r && styles.roleChipSelected]} onPress={() => void changerRole(member.id, r)}>
                            <Text style={[styles.roleChipText, member.accessRole === r && styles.roleChipTextSelected]}>{libellesRoles[r]}</Text>
                          </Pressable>
                        ))}
                      </View>
                    )}                    {member.role !== 'admin' &&
                      currentMember?.role === 'admin' &&
                      (pendingRemove === member.id ? (
                        <View style={styles.confirmRow}>
                          <Pressable
                            style={styles.confirmButton}
                            onPress={() => void confirmRemoveMember(member.id)}
                          >
                            <Text style={styles.confirmText}>Retirer</Text>
                          </Pressable>
                          <Pressable
                            style={styles.cancelButton}
                            onPress={() => setPendingRemove(null)}
                          >
                            <Text style={styles.cancelText}>Annuler</Text>
                          </Pressable>
                        </View>
                      ) : (
                        <Pressable
                          style={styles.deleteButton}
                          onPress={() => setPendingRemove(member.id)}
                        >
                          <Text style={styles.deleteText}>Retirer</Text>
                        </Pressable>
                      ))}
                  </View>
                  <Text style={styles.infoCell}>{joinList(prefs?.preferences)}</Text>
                  <Text style={styles.infoCell}>{joinList(prefs?.allergies)}</Text>
                  <Text style={styles.infoCell}>{joinList(prefs?.restrictions)}</Text>
                </View>
              );
            })}
          </View>
        )}

        <Text style={styles.footer}>
          Ta famille, tes repas, tes moments partagés ❤️
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  roleChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  roleChip: { paddingVertical: 5, paddingHorizontal: 9, borderRadius: 999, backgroundColor: '#FBE9F0' },
  roleChipSelected: { backgroundColor: '#DB2777' },
  roleChipText: { color: '#24352B', fontSize: 12, fontWeight: '700' },
  roleChipTextSelected: { color: '#FFFFFF' },
  container: { flex: 1, backgroundColor: '#FDF2F7', justifyContent: 'center' },
  content: {
    padding: 18,
    paddingTop: 96,
    paddingBottom: 44,
    maxWidth: 860,
    width: '100%',
    alignSelf: 'center',
  },
  loadingText: { textAlign: 'center', marginTop: 12, color: '#DB2777' },
  eyebrow: {
    color: '#78847B',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  title: { color: '#24352B', fontSize: 28, fontWeight: '800', marginTop: 4 },
  banner: {
    width: '100%',
    height: 150,
    borderRadius: 17,
    marginTop: 16,
    marginBottom: 14,
  },
  subtitle: {
    color: '#78847B',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 18,
  },
  logoutCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#FBE9F0',
  },
  connectedText: {
    color: '#24352B',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 12,
  },
  logoutButton: {
    backgroundColor: '#FFF5F3',
    borderWidth: 1,
    borderColor: '#F0D8D4',
    padding: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  logoutButtonText: { color: '#D64541', fontSize: 14, fontWeight: '800' },
  noticeCard: {
    backgroundColor: '#F8DEE9',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#EBC9D8',
  },
  noticeText: { color: '#DB2777', fontSize: 13, lineHeight: 19 },
  actionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FBE9F0',
  },
  actionButton: {
    backgroundColor: '#DB2777',
    padding: 15,
    borderRadius: 12,
    alignItems: 'center',
  },
  actionButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  secondaryActionButton: { backgroundColor: '#F8DEE9', marginTop: 9 },
  secondaryActionText: { color: '#DB2777' },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 24,
    marginBottom: 12,
  },
  sectionTitle: { color: '#24352B', fontSize: 20, fontWeight: '800' },
  counter: { color: '#78847B', fontSize: 12, fontWeight: '600' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    padding: 25,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#FBE9F0',
  },
  emptyIcon: { fontSize: 35, marginBottom: 12 },
  emptyTitle: { color: '#24352B', fontSize: 16, fontWeight: '800' },
  emptyText: {
    color: '#78847B',
    fontSize: 13,
    marginTop: 7,
    textAlign: 'center',
  },
  memberCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#FBE9F0',
  },
  avatar: {
    width: 43,
    height: 43,
    borderRadius: 22,
    backgroundColor: '#F8DEE9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { color: '#DB2777', fontSize: 18, fontWeight: '800' },
  memberInfo: { flex: 1, marginLeft: 12 },
  memberName: { color: '#24352B', fontSize: 15, fontWeight: '800' },
  memberRole: { color: '#78847B', fontSize: 12, marginTop: 4 },
  deleteButton: { padding: 8 },
  deleteText: { color: '#D64541', fontSize: 12, fontWeight: '700' },
  confirmRow: { flexDirection: 'row', gap: 8 },
  confirmButton: {
    backgroundColor: '#D64541',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  confirmText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  cancelButton: {
    backgroundColor: '#F8DEE9',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  cancelText: { color: '#DB2777', fontSize: 12, fontWeight: '800' },
  table: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F8DEE9',
    borderRadius: 12,
    overflow: 'hidden',
  },
  tableRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#FBE9F0',
  },
  tableRowAlt: { backgroundColor: '#FDF2F7' },
  tableHeaderRow: { backgroundColor: '#DB2777', borderTopWidth: 0 },
  headerCell: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  memberCell: { width: 150, padding: 10 },
  infoCell: {
    flex: 1,
    padding: 10,
    borderLeftWidth: 1,
    borderLeftColor: '#FBE9F0',
    color: '#24352B',
    fontSize: 13,
    lineHeight: 18,
  },  footer: {
    color: '#87928A',
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 19,
    marginTop: 24,
  },
});