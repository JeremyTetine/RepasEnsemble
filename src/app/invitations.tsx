
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import QRCode from 'react-native-qrcode-svg';
import { useCurrentMember } from '@/contexts/UserContext';
import { isFamilyAdmin } from '@/lib/member-access';
import { supabase } from '@/lib/supabase';
import { sendFamilyInvitationEmail } from '@/lib/family-invitation-email';
import { trackActivation } from '@/lib/activation';
import {
  copyFamilyInvitationLink,
  getFamilyInvitationUrl,
} from '@/lib/family-invitation-link';
import {
  buildFamilyInvitationShareText,
  buildSmsInvitationUrl,
  buildWhatsAppInvitationUrl,
} from '@/lib/family-invitation-share';

type Invitation = {
  id: string;
  token: string;
  invited_email: string | null;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
};

type InvitationDisplay = {
  id: string;
  url: string;
};

export default function InvitationsScreen() {
  const { currentMember } = useCurrentMember();

  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [pendingRevoke, setPendingRevoke] = useState<string | null>(null);
  const [now, setNow] = useState<number>(0);
  const [invitedEmail, setInvitedEmail] = useState('');
  const [linkToShow, setLinkToShow] =
    useState<InvitationDisplay | null>(null);
  const [qrToShow, setQrToShow] =
    useState<InvitationDisplay | null>(null);
  const [invitationNotice, setInvitationNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const loadInvitations = useCallback(async () => {
    if (!currentMember?.familyId || !isFamilyAdmin(currentMember)) {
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
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : typeof error === 'object' &&
              error !== null &&
              'message' in error &&
              typeof error.message === 'string'
            ? error.message
            : 'Impossible de charger les invitations.';

      setInvitationNotice({ type: 'error', message });
    } finally {
      setLoading(false);
    }
  }, [currentMember]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setNow(Date.now());
      void loadInvitations();
    }, 0);

    return () => clearTimeout(timer);
  }, [loadInvitations]);

  async function createInvitation() {
    if (!currentMember?.familyId) {
      setInvitationNotice({
        type: 'error',
        message: 'Aucune famille active pour ce compte.',
      });
      return;
    }

    const email = invitedEmail.trim().toLowerCase();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setInvitationNotice({
        type: 'error',
        message: 'Entre une adresse e-mail valide.',
      });
      return;
    }

    setCreating(true);
    setInvitationNotice(null);

    try {
      await sendFamilyInvitationEmail(
        supabase,
        currentMember.familyId,
        email
      );

      setInvitedEmail('');
      await loadInvitations();
      trackActivation('invitation_sent');

      setInvitationNotice({
        type: 'success',
        message: `Le fournisseur e-mail a accepté l’envoi à ${email}. La réception dépend du service et du domaine d’expédition.`,
      });
    } catch (error: unknown) {
      await loadInvitations();

      const message =
        error instanceof Error
          ? error.message
          : typeof error === 'object' &&
              error !== null &&
              'message' in error &&
              typeof error.message === 'string'
            ? error.message
            : 'Le service d’invitation a échoué.';

      setInvitationNotice({
        type: 'error',
        message,
      });
    } finally {
      setCreating(false);
    }
  }

  async function createQrInvitation() {
    if (!currentMember?.familyId) {
      setInvitationNotice({
        type: 'error',
        message: 'Aucune famille active pour ce compte.',
      });
      return;
    }

    setCreating(true);
    setInvitationNotice(null);
    setQrToShow(null);

    try {
      const { data, error } = await supabase.rpc(
        'create_family_invitation',
        {
          p_family_id: currentMember.familyId,
          p_invited_email: null,
        }
      );

      if (error) throw error;

      const created = Array.isArray(data) ? data[0] : data;

      if (
        !created ||
        typeof created.id !== 'string' ||
        typeof created.token !== 'string' ||
        !created.token
      ) {
        throw new Error(
          'Supabase n’a pas renvoyé les informations nécessaires pour créer le QR code.'
        );
      }

      const url = getFamilyInvitationUrl(created.token);

      await loadInvitations();

      setQrToShow({
        id: created.id,
        url,
      });

      setLinkToShow({
        id: created.id,
        url,
      });

      setInvitationNotice({
        type: 'success',
        message:
          'Invitation QR créée. Présente ce code uniquement au membre que tu souhaites inviter.',
      });
      trackActivation('invitation_sent');
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : typeof error === 'object' &&
              error !== null &&
              'message' in error &&
              typeof error.message === 'string'
            ? error.message
            : 'Impossible de créer l’invitation QR.';

      setInvitationNotice({
        type: 'error',
        message,
      });
    } finally {
      setCreating(false);
    }
  }

  async function createGenericInvitation() {
    if (!currentMember?.familyId) {
      setInvitationNotice({
        type: 'error',
        message: 'Aucune famille active pour ce compte.',
      });
      return;
    }

    setCreating(true);
    setInvitationNotice(null);

    try {
      const { data, error } = await supabase.rpc(
        'create_family_invitation',
        {
          p_family_id: currentMember.familyId,
          p_invited_email: null,
        }
      );

      if (error) throw error;

      const created = Array.isArray(data) ? data[0] : data;
      if (
        !created ||
        typeof created.id !== 'string' ||
        typeof created.token !== 'string' ||
        !created.token
      ) {
        throw new Error('Invitation non créée.');
      }

      await loadInvitations();
      setInvitationNotice({
        type: 'success',
        message: 'Lien familial créé. Partage-le en un geste ci-dessus.',
      });
      trackActivation('invitation_sent');
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : typeof error === 'object' &&
              error !== null &&
              'message' in error &&
              typeof error.message === 'string'
            ? error.message
            : 'Impossible de créer le lien familial.';
      setInvitationNotice({ type: 'error', message });
    } finally {
      setCreating(false);
    }
  }

  async function confirmRevokeInvitation(invitation: Invitation) {
    try {
      if (!currentMember?.familyId) {
        throw new Error('Aucune famille active.');
      }
      const { data, error } = await supabase
        .from('family_invitations')
        .update({ revoked_at: new Date().toISOString() })
        .eq('id', invitation.id)
        .eq('family_id', currentMember.familyId)
        .is('revoked_at', null)
        .is('used_at', null)
        .select('id, revoked_at');
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error(
          "Aucune invitation n'a été révoquée. Elle est peut-être déjà utilisée ou révoquée."
        );
      }
      if (qrToShow?.id === invitation.id) setQrToShow(null);
      if (linkToShow?.id === invitation.id) setLinkToShow(null);
      setPendingRevoke(null);
      await loadInvitations();
      setInvitationNotice({
        type: 'success',
        message: 'Invitation révoquée.',
      });
    } catch {
      setInvitationNotice({
        type: 'error',
        message: 'Révocation impossible. Réessaie dans un instant.',
      });
    }
  }
  async function copyInvitation(invitation: Invitation) {
    let link: string;

    try {
      link = getFamilyInvitationUrl(invitation.token);
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';

      setInvitationNotice({
        type: 'error',
        message: detail
          ? `Impossible de préparer le lien d’invitation : ${detail}`
          : 'Impossible de préparer le lien d’invitation.',
      });

      return;
    }

    setLinkToShow({
      id: invitation.id,
      url: link,
    });

    setInvitationNotice(null);

    try {
      await copyFamilyInvitationLink(link, Platform.OS);

      setInvitationNotice({
        type: 'success',
        message: 'Lien copié. Il reste affiché sous l’invitation.',
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';

      setInvitationNotice({
        type: 'error',
        message: `Copie automatique indisponible${
          detail ? ` (${detail})` : ''
        }. Le lien est affiché sous l’invitation : sélectionne-le puis copie-le.`,
      });
    }
  }

  const [sharingToken, setSharingToken] = useState<string | null>(null);

  async function shareInvitation(invitation: Invitation) {
    setSharingToken(invitation.id);
    setInvitationNotice(null);
    try {
      const message = buildFamilyInvitationShareText(invitation.token);
      const url = getFamilyInvitationUrl(invitation.token);

      if (Platform.OS === 'web') {
        const nav = navigator as Navigator & {
          share?: (data: { text: string; url?: string }) => Promise<void>;
          clipboard?: { writeText?: (text: string) => Promise<void> };
        };
        if (nav.share) {
          try {
            await nav.share({ text: message, url });
            return;
          } catch (error) {
            if (error instanceof Error && error.name === 'AbortError') return;
          }
        }
        if (nav.clipboard?.writeText) {
          await nav.clipboard.writeText(message);
          setInvitationNotice({
            type: 'success',
            message: 'Message copié. Colle-le dans WhatsApp ou SMS pour l’envoyer.',
          });
          return;
        }
        setInvitationNotice({
          type: 'error',
          message: 'Le partage n’est pas disponible ici. Copie le lien ou utilise WhatsApp / SMS.',
        });
        return;
      }

      const result = await Share.share({ message, url });
      if (result.action !== Share.sharedAction) return;
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';
      setInvitationNotice({
        type: 'error',
        message: detail
          ? `Partage impossible : ${detail}`
          : 'Partage impossible. Réessaie dans un instant.',
      });
    } finally {
      setSharingToken(null);
    }
  }

  function openChannelInvitation(
    invitation: Invitation,
    channel: 'whatsapp' | 'sms'
  ) {
    try {
      const message = buildFamilyInvitationShareText(invitation.token);
      const target =
        channel === 'whatsapp'
          ? buildWhatsAppInvitationUrl(message)
          : buildSmsInvitationUrl(message);

      if (Platform.OS === 'web') {
        window.open(
          target,
          channel === 'whatsapp' ? '_blank' : '_self',
          'noopener'
        );
        return;
      }
      void Linking.openURL(target).catch(error => {
        const detail = error instanceof Error ? error.message : '';
        setInvitationNotice({
          type: 'error',
          message: detail
            ? `Impossible d’ouvrir ${
                channel === 'whatsapp' ? 'WhatsApp' : 'Messages'
              } : ${detail}`
            : `Impossible d’ouvrir ${
                channel === 'whatsapp' ? 'WhatsApp' : 'Messages'
              }.`,
        });
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';
      setInvitationNotice({
        type: 'error',
        message: detail
          ? `Impossible de préparer le message : ${detail}`
          : 'Impossible de préparer le message.',
      });
    }
  }

  function showQrCode(invitation: Invitation) {
    try {
      const url = getFamilyInvitationUrl(invitation.token);

      setQrToShow({
        id: invitation.id,
        url,
      });

      setLinkToShow({
        id: invitation.id,
        url,
      });

      setInvitationNotice(null);
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';

      setInvitationNotice({
        type: 'error',
        message: detail
          ? `Impossible de préparer le QR code : ${detail}`
          : 'Impossible de préparer le QR code.',
      });
    }
  }

  const genericInvitation = invitations.find(invitation => {
    const expired =
      now > 0 && new Date(invitation.expires_at).getTime() <= now;
    return (
      !invitation.used_at &&
      !invitation.revoked_at &&
      !expired &&
      !invitation.invited_email
    );
  });

  let genericInvitationUrl = '';
  if (genericInvitation) {
    try {
      genericInvitationUrl = getFamilyInvitationUrl(
        genericInvitation.token
      );
    } catch {
      genericInvitationUrl = '';
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color="#0369A1" />
      </SafeAreaView>
    );
  }

  if (!currentMember || !isFamilyAdmin(currentMember)) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.emptyTitle}>Accès réservé</Text>
        <Text style={styles.emptyText}>
          Seul l’administrateur de la famille peut gérer les invitations.
        </Text>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>‹ Retour</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          onPress={() => router.push('/explore')}
          style={styles.backButton}
        >
          <Text style={styles.backText}>‹ Retour à la famille</Text>
        </Pressable>

        <Text style={styles.eyebrow}>REPAS ENSEMBLE</Text>
        <Text style={styles.title}>Invitations</Text>

        <Image
          source={require('@/assets/images/food/family-table.jpg')}
          style={styles.banner}
          contentFit="cover"
          transition={180}
        />

        <Text style={styles.subtitle}>
          Invite les membres de ta famille par e-mail ou par QR code. Chaque lien est personnel et valable 7 jours.
        </Text>

        {isFamilyAdmin(currentMember) ? (
          <View style={styles.heroCard}>
            <Text style={styles.heroTitle}>🔗 Lien familial à partager</Text>
            <Text style={styles.heroText}>
              Un seul lien pour toute la famille : envoie-le par WhatsApp ou
              SMS, ou copie-le pour le coller où tu veux.
            </Text>
            {genericInvitation && genericInvitationUrl ? (
              <>
                <Text selectable style={styles.heroLink}>
                  {genericInvitationUrl}
                </Text>
                <View style={styles.heroButtons}>
                  <Pressable
                    style={[styles.heroButton, styles.heroButtonPrimary]}
                    disabled={sharingToken === genericInvitation.id}
                    onPress={() =>
                      void openChannelInvitation(genericInvitation, 'whatsapp')
                    }
                  >
                    {sharingToken === genericInvitation.id ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <Text style={styles.heroButtonPrimaryText}>
                        WhatsApp
                      </Text>
                    )}
                  </Pressable>
                  <Pressable
                    style={styles.heroButton}
                    disabled={sharingToken === genericInvitation.id}
                    onPress={() => void shareInvitation(genericInvitation)}
                  >
                    <Text style={styles.heroButtonText}>Partager…</Text>
                  </Pressable>
                  <Pressable
                    style={styles.heroButton}
                    disabled={sharingToken === genericInvitation.id}
                    onPress={() => void copyInvitation(genericInvitation)}
                  >
                    <Text style={styles.heroButtonText}>Copier</Text>
                  </Pressable>
                  <Pressable
                    style={styles.heroButton}
                    disabled={sharingToken === genericInvitation.id}
                    onPress={() =>
                      void openChannelInvitation(genericInvitation, 'sms')
                    }
                  >
                    <Text style={styles.heroButtonText}>SMS</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <Pressable
                style={[styles.heroButtonPrimary, styles.heroButtonFull]}
                disabled={creating}
                onPress={() => void createGenericInvitation()}
              >
                {creating ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.heroButtonPrimaryText}>
                    Créer le lien familial
                  </Text>
                )}
              </Pressable>
            )}
          </View>
        ) : null}

        {isFamilyAdmin(currentMember) ? (
          <View style={styles.formCard}>
            {invitationNotice ? (
              <Text
                accessibilityRole="alert"
                style={[
                  styles.invitationNotice,
                  invitationNotice.type === 'error'
                    ? styles.invitationError
                    : styles.invitationSuccess,
                ]}
              >
                {invitationNotice.message}
              </Text>
            ) : null}

            <Text style={styles.label}>Adresse e-mail du membre</Text>
            <TextInput
              style={styles.emailInput}
              value={invitedEmail}
              onChangeText={value => {
                setInvitedEmail(value);
                setInvitationNotice(null);
              }}
              placeholder="Adresse e-mail du membre"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!creating}
            />

            <Pressable
              style={[
                styles.createButton,
                creating && styles.disabled,
              ]}
              onPress={() => void createInvitation()}
              disabled={creating}
            >
              {creating ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.createText}>
                  Inviter par e-mail
                </Text>
              )}
            </Pressable>

            <Pressable
              style={[
                styles.qrCreateButton,
                creating && styles.disabled,
              ]}
              onPress={() => void createQrInvitation()}
              disabled={creating}
            >
              {creating ? (
                <ActivityIndicator color="#0369A1" />
              ) : (
                <Text style={styles.qrCreateText}>
                  + Créer une invitation par QR code
                </Text>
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
            <Text style={styles.emptyTitle}>
              Aucune invitation
            </Text>
            <Text style={styles.emptyText}>
              Les nouveaux liens apparaîtront ici.
            </Text>
          </View>
        ) : (
          <>
            <Text style={styles.sectionTitle}>Invitations envoyées</Text>
            <View style={styles.tableHeader}>
              <Text style={[styles.headerCell, styles.cellInvite]}>Invitation</Text>
              <Text style={[styles.headerCell, styles.cellStatus]}>Statut</Text>
              <Text style={[styles.headerCell, styles.cellExpiry]}>Expire le</Text>
            </View>
            {invitations.map(invitation => {
            const expired =
              now > 0 &&
              new Date(invitation.expires_at).getTime() <= now;

            const used = Boolean(invitation.used_at);
            const revoked = Boolean(invitation.revoked_at);
            const active = !used && !revoked && !expired;

            return (
              <View
                key={invitation.id}
                style={styles.invitationCard}
              >
                <View style={styles.rowTop}>
                  <View style={styles.cellInvite}>
                    <Text style={styles.invitationType}>
                      {invitation.invited_email
                        ? 'Invitation par e-mail'
                        : 'Invitation par QR code'}
                    </Text>
                    {invitation.invited_email ? (
                      <Text style={styles.invitedEmail}>
                        {invitation.invited_email}
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.cellStatus}>
                    <Text
                      style={[
                        styles.statusPill,
                        active
                          ? styles.statusActive
                          : styles.statusInactive,
                      ]}
                    >
                      {used
                        ? 'Utilisée'
                        : revoked
                          ? 'Révoquée'
                          : expired
                            ? 'Expirée'
                            : 'Active'}
                    </Text>
                  </View>
                  <Text style={[styles.expiry, styles.cellExpiry]}>
                    {new Date(invitation.expires_at).toLocaleDateString(
                      'fr-FR',
                      { day: 'numeric', month: 'short' }
                    )}
                  </Text>
                </View>

                {active && (
                  <View style={styles.actions}>
                    <Pressable
                      style={[styles.actionButton, styles.shareButton]}
                      disabled={sharingToken === invitation.id}
                      onPress={() => void shareInvitation(invitation)}
                    >
                      {sharingToken === invitation.id ? (
                        <ActivityIndicator color="#0369A1" size="small" />
                      ) : (
                        <Text style={[styles.actionText, styles.shareText]}>
                          Partager…
                        </Text>
                      )}
                    </Pressable>

                    <Pressable
                      style={styles.actionButton}
                      disabled={sharingToken === invitation.id}
                      onPress={() => void openChannelInvitation(invitation, 'whatsapp')}
                    >
                      <Text style={styles.actionText}>WhatsApp</Text>
                    </Pressable>

                    <Pressable
                      style={styles.actionButton}
                      disabled={sharingToken === invitation.id}
                      onPress={() => void openChannelInvitation(invitation, 'sms')}
                    >
                      <Text style={styles.actionText}>SMS</Text>
                    </Pressable>

                    <Pressable
                      style={styles.actionButton}
                      onPress={() => void copyInvitation(invitation)}
                    >
                      <Text style={styles.actionText}>
                        Copier le lien
                      </Text>
                    </Pressable>

                    <Pressable
                      style={styles.actionButton}
                      onPress={() => showQrCode(invitation)}
                    >
                      <Text style={styles.actionText}>
                        Afficher le QR
                      </Text>
                    </Pressable>

                    <Pressable
                      style={[
                        styles.actionButton,
                        styles.revokeButton,
                      ]}
                      onPress={() => setPendingRevoke(invitation.id)}
                    >
                      <Text
                        style={[
                          styles.actionText,
                          styles.revokeText,
                        ]}
                      >
                        Révoquer
                      </Text>
                    </Pressable>
                  </View>
                )}

                {pendingRevoke === invitation.id ? (
                  <View style={styles.confirmBox}>
                    <Text style={styles.confirmText}>
                      Révoquer ce lien ? Il ne pourra plus être utilisé.
                    </Text>
                    <View style={styles.actions}>
                      <Pressable
                        style={[styles.actionButton, styles.revokeButton]}
                        onPress={() =>
                          void confirmRevokeInvitation(invitation)
                        }
                      >
                        <Text style={[styles.actionText, styles.revokeText]}>
                          Oui, révoquer
                        </Text>
                      </Pressable>
                      <Pressable
                        style={styles.actionButton}
                        onPress={() => setPendingRevoke(null)}
                      >
                        <Text style={styles.actionText}>Annuler</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}
                {qrToShow?.id === invitation.id && active ? (
                  <View style={styles.qrContainer}>
                    <Text style={styles.qrTitle}>
                      Fais scanner ce code pour rejoindre la famille
                    </Text>

                    <View style={styles.qrFrame}>
                      <QRCode
                        value={qrToShow.url}
                        size={210}
                        color="#24352B"
                        backgroundColor="#FFFFFF"
                      />
                    </View>

                    <Text style={styles.qrHint}>
                      Ce lien est personnel à la personne qui le reçoit,
                      utilisable une seule fois et valable 7 jours.
                    </Text>

                    <Pressable
                      style={styles.hideQrButton}
                      onPress={() => setQrToShow(null)}
                    >
                      <Text style={styles.hideQrText}>
                        Masquer le QR code
                      </Text>
                    </Pressable>
                  </View>
                ) : null}

                {linkToShow?.id === invitation.id ? (
                  <Text
                    selectable
                    style={styles.invitationLink}
                  >
                    {linkToShow.url}
                  </Text>
                ) : null}
              </View>
            );
            })}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: 18,
    paddingTop: 96,
    maxWidth: 860,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 40,
  },
  backButton: {
    alignSelf: 'flex-start',
    marginBottom: 10,
  },
  backText: {
    color: '#0369A1',
    fontSize: 16,
    fontWeight: '700',
  },
  title: {
    color: '#24352B',
    fontSize: 28,
    fontWeight: '800',
  },
  banner: {
    width: '100%',
    height: 140,
    borderRadius: 16,
    marginTop: 14,
    marginBottom: 18,
  },
  subtitle: {
    color: '#78847B',
    marginTop: 8,
    marginBottom: 20,
  },
  label: {
    color: '#24352B',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
  },
  emailInput: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DDE4DC',
    borderWidth: 1,
    borderRadius: 13,
    padding: 14,
    marginBottom: 10,
    color: '#24352B',
  },
  createButton: {
    backgroundColor: '#0369A1',
    padding: 16,
    borderRadius: 13,
    alignItems: 'center',
  },
  qrCreateButton: {
    backgroundColor: '#DCEEF8',
    padding: 15,
    borderRadius: 13,
    alignItems: 'center',
    marginTop: 10,
  },
  disabled: {
    opacity: 0.6,
  },
  createText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
  },
  qrCreateText: {
    color: '#0369A1',
    fontWeight: '800',
    fontSize: 15,
  },
  invitationNotice: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  invitationError: {
    color: '#D64541',
  },
  invitationSuccess: {
    color: '#0369A1',
  },
  hint: {
    color: '#78847B',
    textAlign: 'center',
    marginVertical: 18,
  },
  emptyCard: {
    marginTop: 18,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
  },
  emptyTitle: {
    color: '#24352B',
    fontWeight: '800',
    fontSize: 16,
  },
  emptyText: {
    color: '#78847B',
    marginTop: 6,
    textAlign: 'center',
  },
  invitationCard: {
    marginTop: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
  },
  invitationType: {
    color: '#0369A1',
    fontWeight: '800',
    marginBottom: 5,
  },
  status: {
    color: '#24352B',
    fontWeight: '800',
  },
  invitedEmail: {
    color: '#78847B',
    marginBottom: 5,
  },
  invitationLink: {
    color: '#0369A1',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 12,
    padding: 10,
    backgroundColor: '#EAF4FB',
    borderRadius: 8,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  actionButton: {
    flexGrow: 1,
    flexBasis: '30%',
    backgroundColor: '#DCEEF8',
    borderRadius: 10,
    padding: 11,
    alignItems: 'center',
  },
  revokeButton: {
    backgroundColor: '#F7EAE8',
  },
  actionText: {
    color: '#0369A1',
    fontWeight: '700',
  },
  revokeText: {
    color: '#D64541',
  },
  qrContainer: {
    alignItems: 'center',
    marginTop: 18,
    padding: 14,
    backgroundColor: '#F7F8F4',
    borderRadius: 14,
  },
  qrTitle: {
    color: '#24352B',
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 14,
  },
  qrFrame: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 12,
  },
  qrHint: {
    color: '#78847B',
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 12,
  },
  hideQrButton: {
    marginTop: 12,
    padding: 10,
  },
  hideQrText: {
    color: '#0369A1',
    fontWeight: '700',
  },
  eyebrow: {
    color: '#78847B',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    padding: 14,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#E8F3FA',
  },
  sectionTitle: {
    color: '#24352B',
    fontSize: 18,
    fontWeight: '800',
    marginTop: 22,
    marginBottom: 10,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#0369A1',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  headerCell: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  cellInvite: {
    flex: 2.2,
    paddingRight: 8,
  },
  cellStatus: {
    flex: 1.1,
    alignItems: 'flex-start',
    paddingRight: 8,
  },
  cellExpiry: {
    flex: 0.9,
    textAlign: 'right',
  },
  statusPill: {
    fontSize: 12,
    fontWeight: '800',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  statusActive: {
    backgroundColor: '#DCEEF8',
    color: '#0369A1',
  },
  statusInactive: {
    backgroundColor: '#EEF0EC',
    color: '#78847B',
  },
  expiry: {
    color: '#52606E',
    fontSize: 13,
    fontWeight: '700',
    paddingTop: 4,
  },
  confirmBox: {
    marginTop: 12,
    backgroundColor: '#FFF5F3',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#F0D8D4',
  },
  confirmText: {
    color: '#7A3B34',
    fontWeight: '700',
    marginBottom: 4,
  },
  shareButton: {
    backgroundColor: '#DCEEF8',
    borderWidth: 1,
    borderColor: '#B9D2E8',
  },
  shareText: {
    color: '#0369A1',
  },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#0369A1',
    padding: 18,
    marginBottom: 18,
  },
  heroTitle: {
    color: '#0369A1',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 6,
  },
  heroText: {
    color: '#52606E',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  heroLink: {
    color: '#0369A1',
    fontSize: 13,
    fontWeight: '600',
    backgroundColor: '#F2F9FC',
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  heroButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  heroButton: {
    backgroundColor: '#F2F9FC',
    borderWidth: 1,
    borderColor: '#B9D2E8',
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  heroButtonPrimary: {
    backgroundColor: '#0369A1',
    borderColor: '#0369A1',
  },
  heroButtonFull: {
    alignSelf: 'stretch',
    paddingVertical: 14,
  },
  heroButtonText: {
    color: '#0369A1',
    fontWeight: '800',
    fontSize: 14,
  },
  heroButtonPrimaryText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
  },});