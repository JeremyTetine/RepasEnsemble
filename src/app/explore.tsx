import {
  useCurrentMember,
  FamilyMembership,
} from '@/contexts/UserContext';
import { isFamilyAdmin, isReadOnlyMember } from '@/lib/member-access';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { FoodAnimation } from '@/components/food-animation';
import { showAppAlert } from '@/components/app-alert';
import { supabase } from '@/lib/supabase';
import { signOutCurrentSession } from '@/lib/auth-session';
import { showLogoutFeedback } from '@/lib/logout-feedback';
import {
  getPhoneAuthErrorMessage,
  maskPhoneNumber,
  normalizePhoneNumber,
  PHONE_OTP_RESEND_SECONDS,
} from '@/lib/phone-auth';

type MemberRow = {
  id: string;
  name: string;
  role: string;
  access_role: string | null;
  auth_user_id: string | null;
  is_super_admin?: boolean | null;
};

type FoodPreferenceRow = {
  member_id: string;
  preferences: string[];
  allergies: string[];
  dislikes: string[];
  restrictions: string[];
};

const AVATAR_COLORS = [
  '#DB2777', '#2563EB', '#059669', '#D97706',
  '#7C3AED', '#DC2626', '#0891B2', '#65A30D',
];

function avatarColor(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function roleLabel(member: MemberRow) {
  if (member.is_super_admin) return 'Superadministrateur';
  if (member.role === 'admin') return 'Administrateur';
  if (member.access_role === 'invite') return 'Invité (lecture seule)';
  return 'Membre';
}

function roleHelp(member: MemberRow) {
  if (member.is_super_admin)
    return 'Accès administrateur à toutes les familles, ajouté automatiquement.';
  if (member.role === 'admin')
    return 'Gère la famille, les invitations et les paramètres.';
  if (member.access_role === 'invite')
    return 'Consulte le planning et répond, sans rien modifier d’autre.';
  return 'Participe aux repas, menus et courses de la famille.';
}

type Tab = 'famille' | 'compte';

export default function FamilyScreen() {
  const {
    currentMember,
    setCurrentMember,
    authUserId,
    memberships,
    selectFamily,
    refreshMemberships,
  } = useCurrentMember();
  const readOnly = isReadOnlyMember(currentMember);
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(
    params.tab === 'compte' ? 'compte' : 'famille'
  );
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.tabBar}>
        {(
          [
            ['famille', '👨‍👩‍👧 Ma famille'],
            ['compte', '👤 Mon compte'],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <Pressable
            key={id}
            style={[styles.tabButton, tab === id && styles.tabButtonActive]}
            onPress={() => setTab(id)}
            accessibilityRole="button"
            accessibilityState={{ selected: tab === id }}
          >
            <Text
              style={[
                styles.tabButtonText,
                tab === id && styles.tabButtonTextActive,
              ]}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      {tab === 'famille' ? (
        <FamilyPanel
          currentMember={currentMember}
          readOnly={readOnly}
          memberships={memberships}
          onSelectFamily={selectFamily}
        />
      ) : (
        <AccountPanel
          currentMember={currentMember}
          setCurrentMember={setCurrentMember}
          authUserId={authUserId}
          readOnly={readOnly}
          refreshMemberships={refreshMemberships}
        />
      )}
    </SafeAreaView>
  );
}

/* ------------------------------------------------------------------ */
/* Onglet « Ma famille »                                               */
/* ------------------------------------------------------------------ */

function membershipRoleLabel(member: FamilyMembership['member']) {
  if (member.role === 'admin') return 'Administrateur';
  if (member.accessRole === 'invite') return 'Invité (lecture seule)';
  return 'Membre';
}

function FamilyPanel({
  currentMember,
  readOnly,
  memberships,
  onSelectFamily,
}: {
  currentMember: ReturnType<typeof useCurrentMember>['currentMember'];
  readOnly: boolean;
  memberships: FamilyMembership[];
  onSelectFamily: (familyId: string) => void;
}) {
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [preferences, setPreferences] = useState<FoodPreferenceRow[]>([]);
  const [familyName, setFamilyName] = useState('');
  const [pendingInvites, setPendingInvites] = useState(0);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const [menuMember, setMenuMember] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const isAdmin = isFamilyAdmin(currentMember);

  async function load() {
    if (!currentMember?.familyId) {
      setMembers([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [membersResult, prefsResult, familyResult, invitesResult] =
        await Promise.all([
          supabase
            .from('family_members')
            .select('id, name, role, access_role, auth_user_id, is_super_admin')
            .eq('family_id', currentMember.familyId)
            .order('name'),
          supabase
            .from('food_preferences')
            .select('member_id, preferences, allergies, dislikes, restrictions')
            .eq('family_id', currentMember.familyId),
          supabase
            .from('families')
            .select('name')
            .eq('id', currentMember.familyId)
            .maybeSingle(),
          isAdmin
            ? supabase
                .from('family_invitations')
                .select('id, expires_at, used_at, revoked_at')
                .eq('family_id', currentMember.familyId)
            : Promise.resolve({ data: [], error: null }),
        ]);

      const queryError =
        membersResult.error || prefsResult.error || familyResult.error;
      if (queryError) throw queryError;

      setMembers((membersResult.data || []) as MemberRow[]);
      setPreferences((prefsResult.data || []) as FoodPreferenceRow[]);
      setFamilyName(familyResult.data?.name || '');
      setNameDraft(familyResult.data?.name || '');

      const now = Date.now();
      const pending = ((invitesResult as { data?: {
        expires_at: string; used_at: string | null; revoked_at: string | null;
      }[] }).data || []).filter(
        invite =>
          !invite.used_at &&
          !invite.revoked_at &&
          new Date(invite.expires_at).getTime() > now
      ).length;
      setPendingInvites(pending);
      setNotice(null);
    } catch {
      setNotice('Impossible de charger la famille. Réessaie dans un instant.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(load);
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
        () => void load()
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentMember?.familyId]);

  async function saveFamilyName() {
    const name = nameDraft.trim();
    if (!isAdmin || !currentMember?.familyId || !name || name === familyName) {
      setNameDraft(familyName);
      return;
    }
    const { error } = await supabase.rpc('rename_family', {
      p_family_id: currentMember.familyId,
      p_name: name,
    });
    if (error) {
      setNotice('Impossible de renommer la famille. Réessaie.');
      setNameDraft(familyName);
      return;
    }
    setFamilyName(name);
    setNotice('Nom de la famille enregistré.');
  }

  async function toggleInviteRole(member: MemberRow) {
    if (!isAdmin || readOnly || !currentMember?.familyId) return;
    if (member.is_super_admin) return;
    const nextRole = member.access_role === 'invite' ? 'membre' : 'invite';
    const { error } = await supabase.rpc('set_member_access_role', {
      p_member_id: member.id,
      p_access_role: nextRole,
    });
    if (error) {
      setNotice(
        'Changement de rôle impossible : ' +
          (error.message || 'réessaie dans un instant.')
      );
      return;
    }
    setMembers(previous =>
      previous.map(item =>
        item.id === member.id ? { ...item, access_role: nextRole } : item
      )
    );
    setMenuMember(null);
    setNotice(
      nextRole === 'invite'
        ? `${member.name} est maintenant invité (lecture seule).`
        : `${member.name} est de nouveau membre complet.`
    );
  }

  async function confirmRemoveMember(member: MemberRow) {
    if (!isAdmin || readOnly || !currentMember?.familyId) return;
    if (member.role === 'admin' || member.is_super_admin) {
      setNotice('Ce membre ne peut pas être modifié.');
      return;
    }
    try {
      const { error } = await supabase.rpc('remove_family_member', {
        p_member_id: member.id,
      });
      if (error) throw error;
      setMembers(previous => previous.filter(item => item.id !== member.id));
      setPendingRemove(null);
      setMenuMember(null);
      setNotice(`${member.name} a été retiré de la famille.`);
    } catch {
      setNotice('Impossible de retirer ce membre. Réessaie.');
    }
  }

  const prefsByMember = useMemo(() => {
    const map = new Map<string, FoodPreferenceRow>();
    for (const pref of preferences) map.set(pref.member_id, pref);
    return map;
  }, [preferences]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#A16207" />
        <Text style={styles.loadingText}>Chargement de la famille…</Text>
      </View>
    );
  }

  if (!currentMember?.familyId) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyText}>Aucune famille associée à ce compte.</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.eyebrow}>REPAS ENSEMBLE</Text>
      <Text style={styles.title}>Ma famille</Text>

      {/* En-tête : nom + membres */}
      <View style={styles.headerCard}>
        {isAdmin ? (
          <TextInput
            style={styles.familyNameInput}
            value={nameDraft}
            onChangeText={setNameDraft}
            onEndEditing={() => void saveFamilyName()}
            onBlur={() => void saveFamilyName()}
            placeholder="Nom de la famille"
            placeholderTextColor="#A8A29E"
            accessibilityLabel="Nom de la famille"
          />
        ) : (
          <Text style={styles.familyName}>
            {familyName || 'Ma famille'}
          </Text>
        )}
        <Text style={styles.familyMeta}>
          {members.length} {members.length > 1 ? 'membres' : 'membre'}
        </Text>
        <View style={styles.avatarRow}>
          {members.slice(0, 12).map(member => (
            <View
              key={member.id}
              style={[
                styles.miniAvatar,
                { backgroundColor: avatarColor(member.id) },
              ]}
            >
              <Text style={styles.miniAvatarText}>
                {member.name.charAt(0).toUpperCase()}
              </Text>
            </View>
          ))}
          {members.length > 12 ? (
            <Text style={styles.avatarMore}>+{members.length - 12}</Text>
          ) : null}
        </View>
      </View>

      {/* Changement de famille (comptes multi-familles) */}
      {memberships.length > 1 ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>🔀 Changer de famille</Text>
          <Text style={styles.cardHint}>
            Ton compte appartient à plusieurs familles. Choisis celle dont
            tu veux voir le planning, les menus et l’historique.
          </Text>
          {memberships.map(membership => {
            const active =
              membership.member.familyId === currentMember?.familyId;
            return (
              <Pressable
                key={membership.member.familyId}
                style={[styles.familyChoice, active && styles.familyChoiceActive]}
                onPress={() => {
                  if (active) return;
                  onSelectFamily(membership.member.familyId);
                  setNotice(`Tu affiches maintenant ${membership.familyName}.`);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <View
                  style={[
                    styles.miniAvatar,
                    { backgroundColor: avatarColor(membership.member.id) },
                  ]}
                >
                  <Text style={styles.miniAvatarText}>
                    {membership.familyName.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.familyChoiceInfo}>
                  <Text style={styles.familyChoiceName}>
                    {membership.familyName}
                  </Text>
                  <Text style={styles.familyChoiceRole}>
                    {membershipRoleLabel(membership.member)}
                    {membership.member.name
                      ? ` · ${membership.member.name}`
                      : ''}
                  </Text>
                </View>
                {active ? (
                  <Text style={styles.familyChoiceCheck}>✓</Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {notice ? (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      ) : null}

      {/* Accueil premier membre */}
      {members.length <= 1 ? (
        <View style={styles.welcomeCard}>
          <FoodAnimation size={90} />
          <Text style={styles.welcomeTitle}>Invitez votre première personne</Text>
          <Text style={styles.welcomeText}>
            Envoyez un lien ou un QR code : votre proche répondra au sondage
            et choisira les menus avec vous.
          </Text>
          {isAdmin ? (
            <Pressable
              style={styles.primaryButton}
              onPress={() => router.push('/invitations' as never)}
            >
              <Text style={styles.primaryButtonText}>Créer une invitation</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Invitations (admin) */}
      {isAdmin ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>✉️ Inviter quelqu’un</Text>
          <Text style={styles.cardHint}>
            QR code, lien ou e-mail — l’invité doit utiliser exactement
            l’adresse e-mail invitée.
            {pendingInvites > 0
              ? ` ${pendingInvites} invitation${pendingInvites > 1 ? 's' : ''} en attente.`
              : ''}
          </Text>
          <View style={styles.inviteButtons}>
            <Pressable
              style={styles.inviteButton}
              onPress={() => router.push('/invitations' as never)}
            >
              <Text style={styles.inviteButtonText}>📱 QR code</Text>
            </Pressable>
            <Pressable
              style={styles.inviteButton}
              onPress={() => router.push('/invitations' as never)}
            >
              <Text style={styles.inviteButtonText}>🔗 Lien</Text>
            </Pressable>
            <Pressable
              style={styles.inviteButton}
              onPress={() => router.push('/invitations' as never)}
            >
              <Text style={styles.inviteButtonText}>✉️ E-mail</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Membres */}
      <Text style={styles.sectionTitle}>
        Les membres ({members.length})
      </Text>
      {members.map(member => {
        const prefs = prefsByMember.get(member.id);
        const isSelf = member.id === currentMember?.id;
        const pills = [
          ...(prefs?.allergies || []).map(term => ({ term, kind: 'allergy' })),
          ...(prefs?.dislikes || []).map(term => ({ term, kind: 'dislike' })),
          ...(prefs?.restrictions || []).map(term => ({ term, kind: 'restriction' })),
        ];
        const canMenu =
          isAdmin &&
          !readOnly &&
          !isSelf &&
          member.role !== 'admin' &&
          !member.is_super_admin;
        return (
          <View key={member.id} style={styles.memberCard}>
            <View style={styles.memberTop}>
              <View
                style={[
                  styles.avatar,
                  { backgroundColor: avatarColor(member.id) },
                ]}
              >
                <Text style={styles.avatarText}>
                  {member.name.charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={styles.memberInfo}>
                <Text style={styles.memberName}>
                  {member.name}
                  {isSelf ? ' (toi)' : ''}
                </Text>
                <Text style={styles.memberRole}>{roleLabel(member)}</Text>
              </View>
              {!member.auth_user_id ? (
                <Text style={styles.noAccount}>Pas de connexion</Text>
              ) : null}
              {canMenu ? (
                <Pressable
                  accessibilityLabel={`Options pour ${member.name}`}
                  onPress={() =>
                    setMenuMember(menuMember === member.id ? null : member.id)
                  }
                  style={styles.menuButton}
                >
                  <Text style={styles.menuButtonText}>⋯</Text>
                </Pressable>
              ) : null}
            </View>
            <Text style={styles.roleHelp}>{roleHelp(member)}</Text>
            {pills.length > 0 ? (
              <View style={styles.pillRow}>
                {pills.slice(0, 8).map(pill => (
                  <View
                    key={`${pill.kind}-${pill.term}`}
                    style={[
                      styles.pill,
                      pill.kind === 'allergy' && styles.pillAllergy,
                      pill.kind === 'dislike' && styles.pillDislike,
                      pill.kind === 'restriction' && styles.pillRestriction,
                    ]}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        pill.kind === 'allergy' && styles.pillTextAllergy,
                      ]}
                    >
                      {pill.term}
                    </Text>
                  </View>
                ))}
                {pills.length > 8 ? (
                  <Text style={styles.pillMore}>+{pills.length - 8}</Text>
                ) : null}
              </View>
            ) : null}

            {canMenu && menuMember === member.id ? (
              <View style={styles.memberActions}>
                <Pressable
                  style={styles.actionLink}
                  onPress={() => void toggleInviteRole(member)}
                >
                  <Text style={styles.actionLinkText}>
                    {member.access_role === 'invite'
                      ? 'Rendre membre complet'
                      : 'Passer en invité (lecture seule)'}
                  </Text>
                </Pressable>
                {pendingRemove === member.id ? (
                  <View style={styles.confirmRow}>
                    <Pressable
                      style={styles.confirmButton}
                      onPress={() => void confirmRemoveMember(member)}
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
                    style={styles.actionLinkDanger}
                    onPress={() => setPendingRemove(member.id)}
                  >
                    <Text style={styles.actionLinkDangerText}>
                      Retirer de la famille
                    </Text>
                  </Pressable>
                )}
              </View>
            ) : null}
          </View>
        );
      })}

      <Text style={styles.roleLegend}>
        Administrateur : gère tout · Membre : participe aux repas · Invité :
        consulte et répond en lecture seule.
      </Text>
    </ScrollView>
  );
}

/* ------------------------------------------------------------------ */
/* Onglet « Mon compte »                                               */
/* ------------------------------------------------------------------ */

function AccountPanel({
  currentMember,
  setCurrentMember,
  authUserId,
  readOnly,
  refreshMemberships,
}: {
  currentMember: ReturnType<typeof useCurrentMember>['currentMember'];
  setCurrentMember: (member: ReturnType<typeof useCurrentMember>['currentMember']) => void;
  authUserId: string | null;
  readOnly: boolean;
  refreshMemberships: (preferredFamilyId?: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [birthMessage, setBirthMessage] = useState('');
  const [dailyKcal, setDailyKcal] = useState('');
  const [preferredUnit, setPreferredUnit] = useState<'kcal' | 'kj' | 'both'>('both');
  const [nutritionMessage, setNutritionMessage] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [leavingFamily, setLeavingFamily] = useState(false);
  const [linkedPhone, setLinkedPhone] = useState('');
  const [linkPhoneInput, setLinkPhoneInput] = useState('');
  const [linkPhoneCode, setLinkPhoneCode] = useState('');
  const [linkPhoneSent, setLinkPhoneSent] = useState(false);
  const [linkPhoneMessage, setLinkPhoneMessage] = useState('');
  const [linkPhoneBusy, setLinkPhoneBusy] = useState(false);
  const [linkPhoneSecondsLeft, setLinkPhoneSecondsLeft] = useState(0);

  useEffect(() => {
    let mounted = true;
    async function load() {
      const { data } = await supabase.auth.getUser();
      if (mounted && data.user?.email) setEmail(data.user.email);
      if (mounted) setLinkedPhone(data.user?.phone || '');
      const { data: member } = await supabase
        .from('family_members')
        .select('birth_date')
        .eq('id', currentMember?.id || '')
        .maybeSingle();
      if (mounted && member?.birth_date) {
        const [y, m, d] = member.birth_date.split('-');
        setBirthDate(`${d}/${m}/${y}`);
      }
      const { data: nutrition } = await supabase
        .from('user_nutrition_settings')
        .select('daily_kcal, preferred_unit')
        .maybeSingle();
      if (mounted && nutrition) {
        setDailyKcal(
          nutrition.daily_kcal === null ? '' : String(nutrition.daily_kcal)
        );
        if (
          nutrition.preferred_unit === 'kcal' ||
          nutrition.preferred_unit === 'kj' ||
          nutrition.preferred_unit === 'both'
        ) {
          setPreferredUnit(nutrition.preferred_unit);
        }
      }
    }
    if (currentMember?.id) void load();
    return () => {
      mounted = false;
    };
  }, [currentMember?.id]);

  // Compte à rebours avant de pouvoir renvoyer le code SMS.
  useEffect(() => {
    if (linkPhoneSecondsLeft <= 0) return;
    const timer = setTimeout(
      () => setLinkPhoneSecondsLeft(seconds => seconds - 1),
      1000,
    );
    return () => clearTimeout(timer);
  }, [linkPhoneSecondsLeft]);

  async function saveBirthDate() {
    if (readOnly || !currentMember?.familyId) return;
    const match = birthDate.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!match) {
      setBirthMessage('Format attendu : jour/mois/année, par exemple 05/03/1998.');
      return;
    }
    const iso = `${match[3]}-${match[2]}-${match[1]}`;
    const { error } = await supabase.rpc('set_my_birth_date', {
      p_birth_date: iso,
      p_family_id: currentMember.familyId,
    });
    setBirthMessage(
      error
        ? 'Enregistrement impossible, réessaie.'
        : 'Date de naissance enregistrée. Seule ta famille la verra, dans le calendrier.'
    );
  }

  async function saveNutritionSettings() {
    if (readOnly) return;
    if (!authUserId) {
      setNutritionMessage('Reconnecte-toi pour enregistrer.');
      return;
    }
    const value = dailyKcal.trim() === '' ? null : Number(dailyKcal);
    if (value !== null && (!Number.isInteger(value) || value < 800 || value > 6000)) {
      setNutritionMessage('Indique un besoin entre 800 et 6000 kcal, ou laisse le champ vide.');
      return;
    }
    const { error } = await supabase.from('user_nutrition_settings').upsert({
      user_id: authUserId,
      daily_kcal: value,
      preferred_unit: preferredUnit,
      updated_at: new Date().toISOString(),
    });
    setNutritionMessage(
      error ? 'Enregistrement impossible, réessaie.' : 'Besoin enregistré. Il reste privé, ta famille ne le voit pas.'
    );
  }

  async function activerNotifications() {
    try {
      if (!authUserId) {
        setNotifMessage('Reconnecte-toi pour activer les notifications.');
        return;
      }
      if (
        typeof window === 'undefined' ||
        !('serviceWorker' in navigator) ||
        !('PushManager' in window) ||
        !('Notification' in window)
      ) {
        setNotifMessage(
          'Notifications non disponibles sur cet appareil. Sur iPhone, installe d’abord le site sur ton écran d’accueil.'
        );
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setNotifMessage('Notifications refusées. Tu peux les autoriser dans les réglages du navigateur.');
        return;
      }
      const registration = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const clePublique =
        'BFKr-7xWZqPXuR4TWPD6h_mqWz4oVX03Rlbcbin6KifMSj7cd2QF83OTpmsQFXagOGWr6LG9nLyFA04Au-pTD-A';
      const padding = '='.repeat((4 - (clePublique.length % 4)) % 4);
      const base64 = (clePublique + padding).replace(/-/g, '+').replace(/_/g, '/');
      const raw = window.atob(base64);
      const cle = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i += 1) cle[i] = raw.charCodeAt(i);
      const abonnement = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: cle,
      });
      const json = abonnement.toJSON();
      const { error } = await supabase.from('push_subscriptions').upsert(
        {
          user_id: authUserId,
          endpoint: json.endpoint,
          p256dh: json.keys?.p256dh,
          auth: json.keys?.auth,
          user_agent: navigator.userAgent,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'endpoint' }
      );
      setNotifMessage(
        error
          ? 'Activation impossible, réessaie.'
          : 'Notifications activées sur cet appareil. Rappel dimanche 20 h et jeudi 10 h si tes réponses ne sont pas finies.'
      );
    } catch (erreur) {
      setNotifMessage(
        'Activation impossible : ' +
          (erreur instanceof Error ? `${erreur.name} ${erreur.message}` : String(erreur))
      );
    }
  }

  async function changePassword() {
    if (readOnly) return;
    if (newPassword.length < 8) {
      setPasswordMessage('Choisis un mot de passe d’au moins 8 caractères.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setPasswordBusy(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setPasswordBusy(false);
    if (error) {
      setPasswordMessage('Changement impossible : ' + error.message);
      return;
    }
    setNewPassword('');
    setConfirmPassword('');
    setPasswordMessage('Mot de passe modifié.');
  }

  function resetLinkPhone() {
    setLinkPhoneInput('');
    setLinkPhoneCode('');
    setLinkPhoneSent(false);
    setLinkPhoneMessage('');
  }

  // Le numéro est associé au compte connecté après vérification du
  // code SMS : jamais à partir d'un simple numéro saisi.
  async function sendLinkPhoneCode() {
    if (readOnly) return;
    const normalized = normalizePhoneNumber(linkPhoneInput);
    if (!normalized) {
      setLinkPhoneMessage(
        'Numéro invalide. Utilise le format international, par exemple +33 6 12 34 56 78.',
      );
      return;
    }
    setLinkPhoneBusy(true);
    setLinkPhoneMessage('');
    const { error } = await supabase.auth.updateUser({ phone: normalized });
    setLinkPhoneBusy(false);
    if (error) {
      setLinkPhoneMessage(getPhoneAuthErrorMessage(error));
      return;
    }
    setLinkPhoneSent(true);
    setLinkPhoneSecondsLeft(PHONE_OTP_RESEND_SECONDS);
    setLinkPhoneMessage(`Code envoyé par SMS au ${maskPhoneNumber(normalized)}.`);
  }

  async function confirmLinkPhone() {
    if (readOnly) return;
    const normalized = normalizePhoneNumber(linkPhoneInput);
    const code = linkPhoneCode.trim();
    if (!normalized || !code) {
      setLinkPhoneMessage('Entre le numéro et le code reçu par SMS.');
      return;
    }
    setLinkPhoneBusy(true);
    setLinkPhoneMessage('');
    const { error } = await supabase.auth.verifyOtp({
      phone: normalized,
      token: code,
      type: 'phone_change',
    });
    setLinkPhoneBusy(false);
    if (error) {
      setLinkPhoneMessage(getPhoneAuthErrorMessage(error));
      return;
    }
    setLinkedPhone(normalized);
    resetLinkPhone();
    setLinkPhoneMessage(
      'Numéro associé à ton compte. Tu peux désormais te connecter par SMS.',
    );
  }

  async function deleteAccount() {
    showAppAlert(
      'Supprimer définitivement ton compte ?',
      'Cette action retire ton accès et ton membre actuel. Tes réponses et tes données personnelles seront effacées.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: async () => {
            const { data: session } = await supabase.auth.getSession();
            if (!session.session) {
              showAppAlert('Session requise', 'Reconnecte-toi.');
              return;
            }
            try {
              const response = await fetch(
                `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/delete-account`,
                {
                  method: 'POST',
                  headers: {
                    Authorization: `Bearer ${session.session.access_token}`,
                    apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '',
                  },
                }
              );
              if (!response.ok) {
                const body = await response.json().catch(() => null);
                throw new Error(body?.error || 'Suppression impossible.');
              }
              await supabase.auth.signOut();
              setCurrentMember(null);
              router.replace('/');
            } catch (error: unknown) {
              showAppAlert(
                'Suppression impossible',
                error instanceof Error
                  ? error.message
                  : 'La fonction de suppression n’est pas encore configurée.'
              );
            }
          },
        },
      ]
    );
  }

  function leaveFamily() {
    showAppAlert(
      'Quitter ta famille ?',
      'Tu perdras l’accès au planning et aux repas partagés. Tes réponses passées restent dans l’historique de la famille. Si tu es le dernier membre, la famille sera supprimée.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Quitter',
          style: 'destructive',
          onPress: async () => {
            if (!currentMember?.familyId) return;
            setLeavingFamily(true);
            try {
              const { error } = await supabase.rpc('leave_family', {
                p_family_id: currentMember.familyId,
              });
              if (error) throw error;
              refreshMemberships();
            } catch (error: unknown) {
              const message =
                error instanceof Error ? error.message : '';
              showAppAlert(
                'Impossible de quitter',
                message.includes('superadmin')
                  ? 'Ton accès superadministrateur est automatique : tu ne peux pas quitter une famille.'
                  : message.includes('owner')
                    ? 'Tu es administrateur d’une famille qui a encore des membres : transfère d’abord le rôle ou retire les autres membres.'
                    : 'La fonction de sortie n’est pas encore activée sur le serveur. Réessaie plus tard.'
              );
            } finally {
              setLeavingFamily(false);
            }
          },
        },
      ]
    );
  }

  async function openRecettesEnsemble() {
    const fallback = 'https://recettesensemble.expo.app';
    try {
      const { data, error } = await supabase.functions.invoke('cross-login-link', {
        body: {},
      });
      const url = !error && typeof data?.url === 'string' ? data.url : null;
      await Linking.openURL(url || fallback);
    } catch {
      await Linking.openURL(fallback).catch(() => {});
    }
  }

  async function logout() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOutCurrentSession(supabase.auth);
      setCurrentMember(null);
      router.replace('/');
      showLogoutFeedback('Déconnexion réussie', 'Vous avez été déconnecté avec succès.');
    } catch (error) {
      showLogoutFeedback(
        'Déconnexion impossible',
        error instanceof Error ? error.message : 'Une erreur inconnue est survenue.'
      );
    } finally {
      setSigningOut(false);
    }
  }

  const memberRoleLabel = currentMember?.isSuperAdmin
    ? 'Superadministrateur'
    : currentMember?.role === 'admin'
      ? 'Administrateur'
      : currentMember?.accessRole === 'invite'
        ? 'Invité (lecture seule)'
        : 'Membre';
  const initials = (currentMember?.name || '?')
    .split(/\s+/)
    .map(part => part.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {/* En-tête profil */}
      <View style={styles.profileCard}>
        <View
          style={[
            styles.profileAvatar,
            { backgroundColor: avatarColor(currentMember?.id || 'moi') },
          ]}
        >
          <Text style={styles.profileAvatarText}>{initials}</Text>
        </View>
        <View style={styles.profileInfo}>
          <Text style={styles.profileName}>
            {currentMember?.name || 'Mon compte'}
          </Text>
          <Text style={styles.profileEmail}>{email || ' '}</Text>
          <View style={styles.roleChip}>
            <Text style={styles.roleChipText}>{memberRoleLabel}</Text>
          </View>
        </View>
      </View>

      {/* Préférences */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Préférences alimentaires</Text>
        <Text style={styles.cardHint}>
          Tes goûts, aliments évités et allergies. Ils servent aux alertes
          affichées sur les menus de la semaine.
        </Text>
        <Pressable
          style={styles.actionButton}
          onPress={() => router.push('/preferences' as never)}
        >
          <Text style={styles.actionButtonText}>Modifier mes préférences</Text>
        </Pressable>
      </View>

      {/* Dates et nutrition */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Dates et besoins</Text>
        <Text style={styles.fieldLabel}>Date de naissance</Text>
        <Text style={styles.fieldHint}>
          Visible par ta famille, dans le calendrier des anniversaires.
        </Text>
        <TextInput
          style={styles.input}
          value={birthDate}
          onChangeText={setBirthDate}
          placeholder="jj/mm/aaaa"
          placeholderTextColor="#9AA79D"
          keyboardType="numbers-and-punctuation"
          editable={!readOnly}
        />
        {!readOnly ? (
          <Pressable style={styles.smallButton} onPress={() => void saveBirthDate()}>
            <Text style={styles.smallButtonText}>Enregistrer ma date de naissance</Text>
          </Pressable>
        ) : null}
        {birthMessage ? <Text style={styles.message}>{birthMessage}</Text> : null}

        <View style={styles.divider} />
        <Text style={styles.fieldLabel}>Besoin journalier en calories</Text>
        <Text style={styles.fieldHint}>
          Sert à comparer les repas à ton besoin, en kcal et en kJ. Privé :
          ta famille ne le voit pas. Repère indicatif, pas un avis médical.
        </Text>
        <TextInput
          style={styles.input}
          value={dailyKcal}
          onChangeText={setDailyKcal}
          placeholder="Ex. : 2200 kcal"
          placeholderTextColor="#9AA79D"
          keyboardType="number-pad"
          editable={!readOnly}
        />
        <View style={styles.unitRow}>
          {(
            [
              { id: 'both' as const, label: 'kcal et kJ' },
              { id: 'kcal' as const, label: 'kcal seulement' },
              { id: 'kj' as const, label: 'kJ seulement' },
            ]
          ).map(item => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityState={{ selected: preferredUnit === item.id }}
              onPress={() => !readOnly && setPreferredUnit(item.id)}
              style={[
                styles.unitChoice,
                preferredUnit === item.id && styles.unitChoiceSelected,
                readOnly && { opacity: 0.6 },
              ]}
            >
              <Text
                style={[
                  styles.unitText,
                  preferredUnit === item.id && styles.unitTextSelected,
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>
        {!readOnly ? (
          <Pressable
            style={styles.smallButton}
            onPress={() => void saveNutritionSettings()}
          >
            <Text style={styles.smallButtonText}>Enregistrer mon besoin</Text>
          </Pressable>
        ) : null}
        {nutritionMessage ? <Text style={styles.message}>{nutritionMessage}</Text> : null}
      </View>

      {/* Notifications */}
      {Platform.OS === 'web' ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Notifications</Text>
          <Text style={styles.cardHint}>
            Reçois un rappel dimanche 20 h et jeudi 10 h si tes réponses ne
            sont pas finies. Sur iPhone, installe d’abord le site sur ton
            écran d’accueil.
          </Text>
          <Pressable style={styles.actionButton} onPress={() => void activerNotifications()}>
            <Text style={styles.actionButtonText}>Activer les notifications</Text>
          </Pressable>
          {notifMessage ? <Text style={styles.message}>{notifMessage}</Text> : null}
        </View>
      ) : null}

      {/* Recettes Ensemble */}
      <View style={styles.sisterCard}>
        <View style={styles.sisterHeader}>
          <Text style={styles.sisterEmoji}>🍽️</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.sisterTitle}>Recettes Ensemble</Text>
            <Text style={styles.sisterHint}>
              Catalogue, favoris et recettes de la communauté.
            </Text>
          </View>
        </View>
        <Pressable style={styles.sisterButton} onPress={() => void openRecettesEnsemble()}>
          <Text style={styles.sisterButtonText}>Ouvrir Recettes Ensemble</Text>
        </Pressable>
      </View>

      {/* Sécurité */}
      {!readOnly ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Sécurité</Text>
          <Text style={styles.cardHint}>
            Choisis un nouveau mot de passe pour ton compte, 8 caractères
            minimum.
          </Text>
          <Text style={styles.fieldLabel}>Nouveau mot de passe</Text>
          <TextInput
            style={styles.input}
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder="8 caractères minimum"
            placeholderTextColor="#9AA79D"
            secureTextEntry
            autoCapitalize="none"
          />
          <Text style={styles.fieldLabel}>Confirmer le mot de passe</Text>
          <TextInput
            style={styles.input}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="Répète le mot de passe"
            placeholderTextColor="#9AA79D"
            secureTextEntry
            autoCapitalize="none"
          />
          <Pressable
            style={styles.smallButton}
            onPress={() => void changePassword()}
            disabled={passwordBusy}
          >
            <Text style={styles.smallButtonText}>
              {passwordBusy ? 'Modification…' : 'Changer mon mot de passe'}
            </Text>
          </Pressable>
          {passwordMessage ? (
            <Text style={styles.message}>{passwordMessage}</Text>
          ) : null}
        </View>
      ) : null}

      {/* Téléphone */}
      {!readOnly ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Numéro de téléphone</Text>
          <Text style={styles.cardHint}>
            Associe ton numéro pour te connecter par SMS. Le numéro est
            rattaché à ton compte existant après vérification du code :
            tes données familiales sont conservées.
          </Text>
          {linkedPhone ? (
            <Text style={styles.cardHint}>
              Numéro associé : {maskPhoneNumber(linkedPhone)}
            </Text>
          ) : null}
          <Text style={styles.fieldLabel}>
            Numéro (format international)
          </Text>
          <TextInput
            style={styles.input}
            value={linkPhoneInput}
            onChangeText={value => {
              setLinkPhoneInput(value);
              setLinkPhoneSent(false);
              setLinkPhoneCode('');
            }}
            placeholder="+33 6 12 34 56 78"
            placeholderTextColor="#9AA79D"
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
          />
          {linkPhoneSent ? (
            <>
              <Text style={styles.fieldLabel}>Code reçu par SMS</Text>
              <TextInput
                style={styles.input}
                value={linkPhoneCode}
                onChangeText={setLinkPhoneCode}
                placeholder="Code à 6 chiffres"
                placeholderTextColor="#9AA79D"
                keyboardType="number-pad"
                autoComplete="sms-otp"
                maxLength={8}
                returnKeyType="done"
              />
              <Pressable
                style={styles.smallButton}
                onPress={() => void confirmLinkPhone()}
                disabled={linkPhoneBusy}
              >
                <Text style={styles.smallButtonText}>
                  {linkPhoneBusy ? 'Vérification…' : 'Confirmer le code'}
                </Text>
              </Pressable>
              <Pressable
                style={styles.smallButton}
                onPress={() => void sendLinkPhoneCode()}
                disabled={linkPhoneBusy || linkPhoneSecondsLeft > 0}
              >
                <Text style={styles.smallButtonText}>
                  {linkPhoneSecondsLeft > 0
                    ? `Renvoyer le code (${linkPhoneSecondsLeft}s)`
                    : 'Renvoyer le code'}
                </Text>
              </Pressable>
            </>
          ) : (
            <Pressable
              style={styles.smallButton}
              onPress={() => void sendLinkPhoneCode()}
              disabled={linkPhoneBusy}
            >
              <Text style={styles.smallButtonText}>
                {linkPhoneBusy ? 'Envoi…' : 'Associer mon numéro'}
              </Text>
            </Pressable>
          )}
          {linkPhoneMessage ? (
            <Text style={styles.message}>{linkPhoneMessage}</Text>
          ) : null}
        </View>
      ) : null}

      {/* Données */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Confidentialité</Text>
        <Text style={styles.cardHint}>
          Consulte ce que l’application stocke et comment exercer tes droits.
        </Text>
        <Pressable
          style={styles.actionButton}
          onPress={() => router.push('/legal' as never)}
        >
          <Text style={styles.actionButtonText}>
            Lire la politique de confidentialité
          </Text>
        </Pressable>
      </View>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Exporter mes données</Text>
        <Text style={styles.cardHint}>
          Récupère l’historique de tes repas au format CSV ou PDF.
        </Text>
        <Pressable
          style={styles.actionButton}
          onPress={() => router.push('/history' as never)}
        >
          <Text style={styles.actionButtonText}>Exporter mes repas</Text>
        </Pressable>
      </View>

      {/* Déconnexion */}
      <Pressable
        style={styles.logoutButton}
        onPress={() => void logout()}
        disabled={signingOut}
      >
        <Text style={styles.logoutText}>
          {signingOut ? 'Déconnexion…' : 'Se déconnecter'}
        </Text>
      </Pressable>

      {/* Zone sensible */}
      <View style={styles.dangerZone}>
        <Text style={styles.dangerTitle}>Zone sensible</Text>
        <Pressable
          style={styles.dangerButton}
          onPress={leaveFamily}
          disabled={leavingFamily}
        >
          <Text style={styles.dangerButtonText}>
            {leavingFamily ? 'Chargement…' : 'Quitter ma famille'}
          </Text>
        </Pressable>
        <Text style={styles.dangerHint}>
          Tu perdras l’accès au planning partagé ; tes réponses passées
          restent dans l’historique.
        </Text>
        <Pressable style={styles.dangerLink} onPress={deleteAccount}>
          <Text style={styles.dangerLinkText}>Supprimer mon compte</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  tabBar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 18,
    paddingTop: 96,
    paddingBottom: 10,
    maxWidth: 860,
    width: '100%',
    alignSelf: 'center',
  },
  tabButton: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderColor: '#E7E5E4',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  tabButtonActive: { backgroundColor: '#A16207', borderColor: '#A16207' },
  tabButtonText: { fontSize: 14, fontWeight: '700', color: '#57534E' },
  tabButtonTextActive: { color: '#FFFFFF' },
  content: {
    padding: 18,
    paddingBottom: 44,
    maxWidth: 860,
    width: '100%',
    alignSelf: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: { color: '#78847B', marginTop: 10 },
  emptyText: { color: '#78847B', fontSize: 14 },
  eyebrow: {
    color: '#78847B',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  title: { color: '#24352B', fontSize: 26, fontWeight: '800', marginTop: 4 },
  headerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F0E4C8',
    padding: 16,
    marginTop: 12,
    marginBottom: 12,
  },
  familyNameInput: {
    fontSize: 20,
    fontWeight: '800',
    color: '#24352B',
    borderBottomWidth: 1,
    borderBottomColor: '#F0E4C8',
    paddingBottom: 6,
  },
  familyName: { fontSize: 20, fontWeight: '800', color: '#24352B' },
  familyMeta: { color: '#78847B', fontSize: 13, marginTop: 4 },
  avatarRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  miniAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniAvatarText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  avatarMore: { color: '#78847B', fontSize: 12, alignSelf: 'center' },
  noticeCard: {
    backgroundColor: '#F8DEE9',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#EBC9D8',
  },
  noticeText: { color: '#DB2777', fontSize: 13, lineHeight: 19 },
  welcomeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F0E4C8',
    padding: 18,
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  welcomeTitle: { color: '#24352B', fontSize: 17, fontWeight: '800' },
  welcomeText: { color: '#78847B', fontSize: 13, lineHeight: 19, textAlign: 'center' },
  primaryButton: {
    backgroundColor: '#A16207',
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 11,
    marginTop: 4,
  },
  primaryButtonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F0E4C8',
    padding: 16,
    marginBottom: 12,
  },
  cardTitle: { color: '#24352B', fontSize: 16, fontWeight: '800', marginBottom: 6 },
  cardHint: { color: '#78847B', fontSize: 13, lineHeight: 19, marginBottom: 10 },
  inviteButtons: { flexDirection: 'row', gap: 8 },
  inviteButton: {
    flex: 1,
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  inviteButtonText: { fontSize: 13, fontWeight: '800', color: '#78350F' },
  familyChoice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#F0E4C8',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    backgroundColor: '#FFFBEB',
  },
  familyChoiceActive: { borderColor: '#A16207', backgroundColor: '#FEF3C7' },
  familyChoiceInfo: { flex: 1 },
  familyChoiceName: { color: '#24352B', fontSize: 15, fontWeight: '800' },
  familyChoiceRole: { color: '#78847B', fontSize: 12, marginTop: 2 },
  familyChoiceCheck: { color: '#A16207', fontSize: 18, fontWeight: '800' },
  sectionTitle: {
    color: '#24352B',
    fontSize: 17,
    fontWeight: '800',
    marginTop: 8,
    marginBottom: 10,
  },
  memberCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#F0E4C8',
    padding: 14,
    marginBottom: 10,
  },
  memberTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontWeight: '800', fontSize: 18 },
  memberInfo: { flex: 1 },
  memberName: { color: '#24352B', fontSize: 15, fontWeight: '800' },
  memberRole: { color: '#78847B', fontSize: 12, marginTop: 2 },
  roleHelp: { color: '#A8A29E', fontSize: 11, marginTop: 6, fontStyle: 'italic' },
  noAccount: {
    color: '#92400E',
    fontSize: 11,
    fontWeight: '700',
    backgroundColor: '#FEF3C7',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  menuButton: { padding: 8 },
  menuButtonText: { fontSize: 18, fontWeight: '800', color: '#57534E' },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillAllergy: { backgroundColor: '#FEE2E2', borderWidth: 1, borderColor: '#FCA5A5' },
  pillDislike: { backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#FDE68A' },
  pillRestriction: { backgroundColor: '#DBEAFE', borderWidth: 1, borderColor: '#BFDBFE' },
  pillText: { fontSize: 12, fontWeight: '700', color: '#57534E' },
  pillTextAllergy: { color: '#991B1B' },
  pillMore: { color: '#78847B', fontSize: 12, alignSelf: 'center' },
  memberActions: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F3EDE0',
    gap: 8,
  },
  actionLink: { alignSelf: 'flex-start' },
  actionLinkText: { color: '#315B45', fontSize: 13, fontWeight: '700' },
  actionLinkDanger: { alignSelf: 'flex-start' },
  actionLinkDangerText: { color: '#9B453E', fontSize: 13, fontWeight: '700' },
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
  roleLegend: {
    color: '#A8A29E',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 14,
    textAlign: 'center',
  },
  /* Compte */
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#F0E4C8',
    padding: 18,
    marginTop: 12,
    marginBottom: 12,
  },
  profileAvatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileAvatarText: { color: '#FFFFFF', fontWeight: '800', fontSize: 24 },
  profileInfo: { flex: 1 },
  profileName: { color: '#24352B', fontSize: 20, fontWeight: '800' },
  profileEmail: {
    color: '#78847B',
    fontSize: 13,
    marginTop: 2,
  },
  roleChip: {
    alignSelf: 'flex-start',
    backgroundColor: '#FEF3C7',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 8,
  },
  roleChipText: { color: '#78350F', fontSize: 12, fontWeight: '800' },
  fieldLabel: {
    color: '#24352B',
    fontSize: 14,
    fontWeight: '800',
    marginTop: 12,
  },
  fieldHint: { color: '#78847B', fontSize: 12, lineHeight: 17, marginTop: 2 },
  divider: {
    height: 1,
    backgroundColor: '#F3EDE0',
    marginVertical: 16,
  },
  actionButton: {
    backgroundColor: '#315B45',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 14,
  },
  actionButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  input: {
    borderWidth: 1,
    borderColor: '#D8E2D8',
    borderRadius: 10,
    padding: 12,
    marginTop: 6,
    fontSize: 16,
    color: '#24352B',
    backgroundColor: '#FFFFFF',
  },
  message: { color: '#57534E', marginTop: 8, fontSize: 13 },
  smallButton: {
    backgroundColor: '#E8E4DE',
    padding: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  smallButtonText: { color: '#57534E', fontWeight: '800', fontSize: 13 },
  unitRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 10 },
  unitChoice: {
    backgroundColor: '#F0EDE8',
    borderRadius: 18,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  unitChoiceSelected: { backgroundColor: '#57534E' },
  unitText: { color: '#6B655C', fontSize: 12, fontWeight: '700' },
  unitTextSelected: { color: '#FFFFFF' },
  sisterCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F5D3DF',
    padding: 16,
    marginBottom: 12,
  },
  sisterHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sisterEmoji: { fontSize: 22 },
  sisterTitle: { color: '#BE123C', fontSize: 16, fontWeight: '800' },
  sisterHint: { color: '#78847B', fontSize: 13, lineHeight: 19, marginTop: 6 },
  sisterButton: {
    backgroundColor: '#BE123C',
    padding: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  sisterButtonText: { color: '#FFFFFF', fontWeight: '800' },
  logoutButton: {
    backgroundColor: '#F7EAE8',
    padding: 15,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 12,
  },
  logoutText: { color: '#D64541', fontWeight: '800' },
  dangerZone: {
    borderWidth: 1,
    borderColor: '#F0D8D4',
    borderRadius: 14,
    padding: 14,
    marginBottom: 20,
    backgroundColor: '#FFF8F7',
  },
  dangerTitle: { color: '#9B453E', fontSize: 13, fontWeight: '800' },
  dangerButton: {
    backgroundColor: '#F7EAE8',
    borderRadius: 10,
    padding: 12,
    alignItems: 'center',
    marginTop: 10,
  },
  dangerButtonText: { color: '#D64541', fontWeight: '800', fontSize: 14 },
  dangerHint: { color: '#A8A29E', fontSize: 12, marginTop: 8, lineHeight: 17 },
  dangerLink: { alignItems: 'center', marginTop: 12, padding: 6 },
  dangerLinkText: { color: '#A43D35', fontWeight: '800', fontSize: 13 },
});
