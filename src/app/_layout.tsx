import * as Linking from 'expo-linking';
import { LinearGradient } from 'expo-linear-gradient';
import {
  DarkTheme,
  DefaultTheme,
  router,
  ThemeProvider,
  usePathname,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Component, ReactNode, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AppAlertHost } from '@/components/app-alert';
import AppTabs from '@/components/app-tabs';
import { FamilyPicker } from '@/components/family-picker';
import { FoodAnimation } from '@/components/food-animation';
import { InstallPrompt } from '@/components/install-prompt';
import AideScreen from './aide';
import PollNewScreen from './poll/new';
import PollTokenScreen from './poll';
import {
  PasswordRecoveryContext,
  PasswordRecoveryState,
} from '@/contexts/PasswordRecoveryContext';
import {
  FamilyMember,
  FamilyMembership,
  UserContext,
} from '@/contexts/UserContext';
import {
  consumeSignupSignInEvent,
  getConfirmedUser,
  signOutCurrentSession,
  signUpForManualLogin,
} from '@/lib/auth-session';
import { authStorage } from '@/lib/auth-storage';
import {
  buildFamilyInvitationMessage,
  buildWhatsAppInvitationUrl,
} from '@/lib/family-invitation-share';
import { getFamilyInvitationUrl } from '@/lib/family-invitation-link';
import { getFamilyInvitationErrorMessage } from '@/lib/family-invitation';
import {
  getPhoneAuthErrorMessage,
  normalizePhoneNumber,
  PHONE_OTP_RESEND_SECONDS,
} from '@/lib/phone-auth';
import { trackActivation } from '@/lib/activation';
import { useOnlineStatus } from '@/lib/use-online-status';
import { LandingScreen } from '@/components/landing-screen';
import { registerPushToken } from '@/lib/notifications';
import {
  establishPasswordRecoverySession,
  getPasswordRecoveryErrorMessage,
  getPasswordRecoveryRedirectUrl,
  parsePasswordRecoveryCallback,
} from '@/lib/password-recovery';
import {
  consumeWebOAuthCallback,
  signInWithGoogle,
} from '@/lib/oauth';
import { supabase } from '@/lib/supabase';
import ResetPasswordScreen from './reset-password';

SplashScreen.preventAutoHideAsync();

type Notice = {
  type: 'success' | 'error' | 'info';
  message: string;
} | null;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Force du mot de passe : 0 = vide, 1 = faible, 2 = correct, 3 = fort.
function passwordStrength(value: string): 0 | 1 | 2 | 3 {
  if (!value) return 0;
  if (value.length < 8) return 1;
  const hasLetter = /[a-zA-ZÀ-ÿ]/.test(value);
  const hasDigit = /\d/.test(value);
  if (value.length >= 12 || (hasLetter && hasDigit)) return 3;
  return 2;
}

const STRENGTH_LABELS = ['', 'Faible', 'Correct', 'Fort'];
const STRENGTH_COLORS = ['', '#D64541', '#C98A1B', '#166534'];

// Sur le web, Alert.alert n'affiche rien : on montre les erreurs dans
// l'interface à la place, et ce filet de sécurité évite la page blanche
// si un écran connecté plante au chargement.
const MEMBER_CACHE_KEY = '@repas_cached_member';

async function cacheMember(member: FamilyMember) {
  try {
    await authStorage.setItem(MEMBER_CACHE_KEY, JSON.stringify(member));
  } catch {
    // Le cache est un confort, pas une obligation.
  }
}

async function readCachedMember(): Promise<FamilyMember | null> {
  try {
    const raw = await authStorage.getItem(MEMBER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.id && parsed?.familyId && parsed?.name) {
      return {
        id: parsed.id,
        name: parsed.name,
        role: parsed.role === 'admin' ? 'admin' : 'member',
        familyId: parsed.familyId,
        accessRole:
          typeof parsed.accessRole === 'string' ? parsed.accessRole : undefined,
        isSuperAdmin: parsed.isSuperAdmin === true,
      };
    }
  } catch {
    // Cache illisible, on repart proprement.
  }
  return null;
}

async function clearCachedMember() {
  try {
    await authStorage.removeItem(MEMBER_CACHE_KEY);
  } catch {
    // Rien de bloquant.
  }
}
class AppErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <View style={styles.loading}>
          <Text style={styles.title}>Oups, quelque chose a planté</Text>
          <Text style={styles.message}>
            Recharge la page pour réessayer. Si ça recommence, envoie ce
            message à Jérémy :
          </Text>
          <Text style={styles.errorDetail}>{this.state.error.message}</Text>
          {Platform.OS === 'web' && (
            <Pressable
              style={styles.loginButton}
              onPress={() => {
                if (typeof window !== 'undefined') window.location.reload();
              }}
            >
              <Text style={styles.loginButtonText}>Recharger la page</Text>
            </Pressable>
          )}
        </View>
      );
    }
    return this.props.children;
  }
}

export default function TabLayout() {
  const colorScheme = useColorScheme();

  const [currentMember, setCurrentMember] =
    useState<FamilyMember | null>(null);
  const [memberships, setMemberships] = useState<FamilyMembership[]>([]);

  const [email, setEmail] = useState('');
  const pathname = usePathname();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [authMode, setAuthMode] =
    useState<'login' | 'signup'>('login');
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [familyName, setFamilyName] = useState('');
  const [inviteLink, setInviteLink] = useState('');
  const [inviteFamilyName, setInviteFamilyName] = useState<string | null>(null);
  const [inviterName, setInviterName] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState<string | null>(null);
  const [inviteMessage, setInviteMessage] = useState('');
  const [joiningFamily, setJoiningFamily] = useState(false);
  const [creatingFamily, setCreatingFamily] = useState(false);
  const [familyJustCreated, setFamilyJustCreated] = useState(false);
  const [createdFamilyName, setCreatedFamilyName] = useState('');
  const [invitingFirstMembers, setInvitingFirstMembers] = useState(false);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [pendingConfirmationEmail, setPendingConfirmationEmail] =
    useState<string | null>(null);
  const [hasPendingInvite, setHasPendingInvite] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [familyChoiceConfirmed, setFamilyChoiceConfirmed] = useState(false);
  const online = useOnlineStatus();
  const [notice, setNotice] = useState<Notice>(null);
  const [phoneMode, setPhoneMode] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [phoneCode, setPhoneCode] = useState('');
  const [phoneCodeSent, setPhoneCodeSent] = useState(false);
  const [phoneSecondsLeft, setPhoneSecondsLeft] = useState(0);
  const signupSessionPending = useRef(false);
  const signupConfirmationPending = useRef(false);
  const recoverySessionPending = useRef(false);
  const recoveryFlowActive = useRef(false);
  const [passwordRecoveryState, setPasswordRecoveryState] =
    useState<PasswordRecoveryState>({ status: 'checking' });

  // Compte à rebours avant de pouvoir renvoyer le code SMS.
  useEffect(() => {
    if (phoneSecondsLeft <= 0) return;
    const timer = setTimeout(
      () => setPhoneSecondsLeft(seconds => seconds - 1),
      1000,
    );
    return () => clearTimeout(timer);
  }, [phoneSecondsLeft]);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Repas Ensemble';
    }
    // Retour du consentement Google : crée la session si l'URL
    // contient les tokens OAuth.
    void consumeWebOAuthCallback();
    // Enregistre le Service Worker au démarrage pour que les
    // notifications push soient prêtes sans attendre le premier clic.
    if (
      Platform.OS === 'web' &&
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator
    ) {
      void navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  function getAuthErrorMessage(error: any, action: 'login' | 'signup' | 'reset') {
    const code = String(error?.code || '').toLowerCase();
    const message = String(error?.message || '').toLowerCase();

    if (
      code === 'email_not_confirmed' ||
      message.includes('email_not_confirmed') ||
      message.includes('email not confirmed') ||
      message.includes('confirm your email') ||
      message === 'email_not_confirmed'
    ) {
      return 'Ton adresse e-mail n’a pas encore été confirmée. Ouvre le lien reçu par e-mail.';
    }
    if (
      code === 'invalid_credentials' ||
      code === 'invalid_grant' ||
      message.includes('invalid login credentials')
    ) {
      return 'Adresse e-mail ou mot de passe incorrect.';
    }
    if (
      code === 'user_already_exists' ||
      code === 'email_exists' ||
      message.includes('already been registered') ||
      message.includes('already exists')
    ) {
      return 'Un compte existe déjà avec cette adresse e-mail.';
    }
    if (
      code === 'over_email_send_rate_limit' ||
      code === 'over_request_rate_limit' ||
      message.includes('rate limit') ||
      message.includes('retry after')
    ) {
      return 'Plusieurs e-mails ont été demandés trop rapidement. Attends quelques minutes avant de réessayer.';
    }
    if (
      code === 'otp_expired' ||
      message.includes('token expired') ||
      message.includes('otp expired')
    ) {
      return 'Le lien a expiré. Demande un nouveau lien.';
    }
    if (
      code === 'email_address_invalid' ||
      message.includes('invalid email')
    ) {
      return 'Cette adresse e-mail n’est pas valide.';
    }
    if (
      code === 'weak_password' ||
      message.includes('password should be')
    ) {
      return 'Le mot de passe est trop faible. Utilise au moins 6 caractères.';
    }
    if (
      code === 'unexpected_failure' ||
      message.includes('smtp') ||
      message.includes('email rate limit') ||
      message.includes('error sending')
    ) {
      return 'L’e-mail n’a pas pu être envoyé. Réessaie dans quelques minutes.';
    }
    if (
      error instanceof TypeError ||
      message.includes('failed to fetch') ||
      message.includes('networkerror') ||
      message.includes('network request failed')
    ) {
      return 'Pas de connexion internet. Vérifie ton réseau et réessaie.';
    }
    if (action === 'signup') {
      return 'Impossible de créer le compte. Réessaie dans quelques minutes.';
    }
    if (action === 'reset') {
      return 'Impossible d’envoyer le lien de réinitialisation. Réessaie dans quelques minutes.';
    }
    return 'Impossible de te connecter. Vérifie ta connexion internet et réessaie.';
  }

  async function loadMember(userId: string, preferredFamilyId?: string) {
    const { data: rows, error } = await supabase
      .from('family_members')
      .select('id, name, role, family_id, access_role, is_super_admin')
      .eq('auth_user_id', userId);

    if (error) {
      throw error;
    }

    const memberRows = rows || [];
    if (memberRows.length === 0) {
      setCurrentMember(null);
      setMemberships([]);
      setAuthUserId(userId);
      void clearCachedMember();
      return;
    }

    const familyIds = [...new Set(memberRows.map(row => row.family_id))];
    const { data: familyRows } = await supabase
      .from('families')
      .select('id, name')
      .in('id', familyIds);
    const familyNames = new Map(
      (familyRows || []).map(row => [row.id as string, row.name as string])
    );

    const list: FamilyMembership[] = memberRows.map(row => ({
      member: {
        id: row.id,
        name: row.name,
        role: row.role === 'admin' ? 'admin' : 'member',
        familyId: row.family_id,
        accessRole: row.access_role || 'membre',
        isSuperAdmin: row.is_super_admin === true,
      },
      familyName: familyNames.get(row.family_id) || 'Famille',
    }));
    setMemberships(list);

    const cached = await readCachedMember();
    const active =
      list.find(item => item.member.familyId === preferredFamilyId) ||
      list.find(item => item.member.familyId === cached?.familyId) ||
      list[0];

    setCurrentMember(active.member);
    setAuthUserId(userId);
    void cacheMember(active.member);
    try {
      await registerPushToken(active.member.familyId, active.member.id);
    } catch {
      // Les notifications push sont optionnelles sur le web.
    }
  }

  function selectFamily(familyId: string) {
    const membership = memberships.find(
      item => item.member.familyId === familyId
    );
    if (!membership) return;
    setCurrentMember(membership.member);
    void cacheMember(membership.member);
    try {
      void registerPushToken(membership.member.familyId, membership.member.id);
    } catch {
      // Les notifications push sont optionnelles sur le web.
    }
  }

  function refreshMemberships(preferredFamilyId?: string) {
    if (!authUserId) return;
    void loadMember(authUserId, preferredFamilyId).catch(() => {
      // Le prochain chargement de session réessaiera.
    });
  }

  useEffect(() => {
    let mounted = true;
    let authVerificationTimer: ReturnType<typeof setTimeout> | null = null;
    let lastRecoveryUrl: string | null = null;

    async function restoreSession() {
      try {
        const { data, error } = await supabase.auth.getSession();

        if (error) throw error;

        if (data.session?.user) {
          const user = await getConfirmedUser(
            supabase.auth,
            data.session.user.id
          );
          if (!user) {
            setCurrentMember(null);
            void clearCachedMember();
            setPendingConfirmationEmail(data.session.user.email ?? null);
            return;
          }

          setAuthUserId(user.id);
          const pendingToken =
            await authStorage.getItem('@repas_pending_invitation');
          let preferredFamilyId: string | undefined;
          if (pendingToken) {
            const { data: joinedFamilyId, error: invitationError } =
              await supabase.rpc('accept_family_invitation', {
                p_token: pendingToken,
              });
            if (!invitationError) {
              await authStorage.removeItem('@repas_pending_invitation');
              setHasPendingInvite(false);
              if (typeof joinedFamilyId === 'string') {
                preferredFamilyId = joinedFamilyId;
              }
            } else {
              setHasPendingInvite(true);
            }
          } else {
            setHasPendingInvite(false);
          }
          await loadMember(user.id, preferredFamilyId);
        } else {
          setCurrentMember(null);
          void clearCachedMember();
        }
      } catch {
        if (mounted) {
          setNotice({
            type: 'error',
            message:
              'Impossible de charger ton compte. Recharge la page et réessaie.',
          });
        }
      }
    }

    async function handleAuthUrl(url: string) {
      let isRecoveryFlow = false;
      try {
        if (!url) return;

        const recoveryCallback = parsePasswordRecoveryCallback(url);
        if (
          recoveryCallback &&
          (recoveryCallback.isResetRoute || recoveryCallback.isRecovery)
        ) {
          isRecoveryFlow = true;
          if (lastRecoveryUrl === url) return;
          lastRecoveryUrl = url;
          recoveryFlowActive.current = false;
          setCurrentMember(null);
          setAuthUserId(null);
          setPendingConfirmationEmail(null);
          setPasswordRecoveryState({ status: 'checking' });

          if (recoveryCallback.error) {
            throw new Error(recoveryCallback.error);
          }
          if (!recoveryCallback.isRecovery) {
            throw new Error('The recovery link is invalid or has expired.');
          }

          await establishPasswordRecoverySession(
            supabase.auth,
            url,
            recoveryCallback,
            pending => {
              recoverySessionPending.current = pending;
            }
          );

          recoveryFlowActive.current = true;
          setPasswordRecoveryState({ status: 'ready' });
          router.replace('/reset-password');
          return;
        }

        const isSignupConfirmation =
          url.includes('/confirm-email') || url.includes('type=signup');
        if (isSignupConfirmation) {
          signupConfirmationPending.current = true;
        }

        if (url.includes('code=')) {
          const { error } = await supabase.auth.exchangeCodeForSession(url);
          if (error) throw error;
        }

        const fragmentIndex = url.indexOf('#');
        const fragment =
          fragmentIndex >= 0 ? url.slice(fragmentIndex + 1) : '';
        if (fragment.includes('access_token=')) {
          const params = new URLSearchParams(fragment);
          const accessToken = params.get('access_token');
          const refreshToken = params.get('refresh_token');
          if (accessToken && refreshToken) {
            const { error } = await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });
            if (error) throw error;
          }
        }
        if (isSignupConfirmation) {
          try {
            await signOutCurrentSession(supabase.auth);
          } finally {
            signupConfirmationPending.current = false;
          }
          router.replace({
            pathname: '/confirm-email',
            params: { confirmed: '1' },
          });
        }
      } catch (error) {
        if (!isRecoveryFlow) {
          setNotice({
            type: 'error',
            message:
              'Ce lien n’est plus valable. Demande un nouveau lien et réessaie.',
          });
          return;
        }

        recoveryFlowActive.current = false;
        setPasswordRecoveryState({
          status: 'error',
          message: getPasswordRecoveryErrorMessage(error),
        });
        router.replace('/reset-password');
      }
    }

    const linkingSubscription =
      Linking.addEventListener('url', event => {
        void handleAuthUrl(event.url);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (consumeSignupSignInEvent(event, signupSessionPending)) return;
      if (event === 'SIGNED_IN' && signupConfirmationPending.current) return;
      if (event === 'SIGNED_IN' && recoverySessionPending.current) {
        recoverySessionPending.current = false;
        return;
      }
      if (event === 'PASSWORD_RECOVERY') return;
      if (event === 'USER_UPDATED' && recoveryFlowActive.current) return;

      if (event === 'SIGNED_OUT') {
        void clearCachedMember();
        recoveryFlowActive.current = false;
        signupConfirmationPending.current = false;
        setCurrentMember(null);
        setAuthUserId(null);
        setPendingConfirmationEmail(null);
        setFamilyChoiceConfirmed(false);
        setLoading(false);
        router.replace('/');
      }
      if (
        (event === 'SIGNED_IN' || event === 'USER_UPDATED') &&
        session?.user
      ) {
        setLoading(true);
        setCurrentMember(null);
        setAuthUserId(null);
        setFamilyChoiceConfirmed(false);
        if (authVerificationTimer) clearTimeout(authVerificationTimer);
        authVerificationTimer = setTimeout(() => {
          if (!mounted) return;
          void (async () => {
            try {
              const user = await getConfirmedUser(
                supabase.auth,
                session.user.id
              );
              if (!mounted) return;
              if (!user) {
                setPendingConfirmationEmail(session.user.email ?? null);
                return;
              }

              setPendingConfirmationEmail(null);
              setAuthUserId(user.id);
              await loadMember(user.id);
            } catch (error: any) {
              if (!mounted) return;
              setNotice({
                type: 'error',
                message: getAuthErrorMessage(error, 'login'),
              });
            } finally {
              if (mounted) setLoading(false);
            }
          })();
        }, 0);
      }
    });

    async function initialize() {
      try {
        const initialUrl = await Linking.getInitialURL();
        const callback = initialUrl
          ? parsePasswordRecoveryCallback(initialUrl)
          : null;
        if (
          initialUrl &&
          callback &&
          (callback.isResetRoute || callback.isRecovery)
        ) {
          await handleAuthUrl(initialUrl);
        } else {
          setPasswordRecoveryState({ status: 'idle' });
          const cachedMember = await readCachedMember();
          if (cachedMember && mounted) {
            setCurrentMember(cachedMember);
            setLoading(false);
            await SplashScreen.hideAsync();
          }
          await restoreSession();
          if (initialUrl) await handleAuthUrl(initialUrl);
        }
      } finally {
        if (mounted) {
          setLoading(false);
          await SplashScreen.hideAsync();
        }
      }
    }

    void initialize();

    return () => {
      mounted = false;
      recoverySessionPending.current = false;
      if (authVerificationTimer) clearTimeout(authVerificationTimer);
      subscription.unsubscribe();
      linkingSubscription.remove();
    };
  }, []);

  async function resetPassword() {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setNotice({
        type: 'error',
        message:
          'Saisis ton adresse e-mail avant de demander la réinitialisation.',
      });
      return;
    }

    try {
      setConnecting(true);
      setNotice(null);
      const redirectTo = getPasswordRecoveryRedirectUrl(
        Platform.OS,
        Platform.OS === 'web' && typeof window !== 'undefined'
          ? window.location.origin
          : null,
        path => Linking.createURL(path)
      );
      const { error } = await supabase.auth.resetPasswordForEmail(
        cleanEmail,
        { redirectTo }
      );
      if (error) throw error;
      setNotice({
        type: 'success',
        message:
          'Si ce compte existe, un lien de réinitialisation a été envoyé.',
      });
    } catch (error: any) {
      setNotice({
        type: 'error',
        message: getAuthErrorMessage(error, 'reset'),
      });
    } finally {
      setConnecting(false);
    }
  }

  async function login() {
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !password) {
      setNotice({
        type: 'error',
        message: 'Entre ton adresse e-mail et ton mot de passe.',
      });
      return;
    }

    if (!EMAIL_REGEX.test(cleanEmail)) {
      setNotice({
        type: 'error',
        message: 'Cette adresse e-mail n’est pas valide.',
      });
      return;
    }

    try {
      setConnecting(true);
      setNotice(null);

      const { data, error } =
        await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

      if (error) throw error;

      if (!data.user) {
        throw new Error('Utilisateur introuvable.');
      }

      const user = await getConfirmedUser(supabase.auth, data.user.id);
      if (!user) {
        throw new Error('EMAIL_NOT_CONFIRMED');
      }

      setAuthUserId(user.id);
      let preferredFamilyId: string | undefined;
      const pendingToken = await authStorage.getItem('@repas_pending_invitation');
      if (pendingToken) {
        const { data: joinedFamilyId, error: invitationError } =
          await supabase.rpc('accept_family_invitation', {
            p_token: pendingToken,
          });
        if (!invitationError) {
          await authStorage.removeItem('@repas_pending_invitation');
          setHasPendingInvite(false);
          if (typeof joinedFamilyId === 'string') {
            preferredFamilyId = joinedFamilyId;
          }
        } else {
          setHasPendingInvite(true);
        }
      } else {
        setHasPendingInvite(false);
      }
      await loadMember(user.id, preferredFamilyId);
      setPassword('');
    } catch (error: any) {
      setNotice({
        type: 'error',
        message: getAuthErrorMessage(error, 'login'),
      });
      setPassword('');
    } finally {
      setConnecting(false);
    }
  }

  async function signup() {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();

    if (!cleanName || !cleanEmail || !password) {
      setNotice({
        type: 'error',
        message: 'Entre ton prénom, ton adresse e-mail et ton mot de passe.',
      });
      return;
    }

    if (!EMAIL_REGEX.test(cleanEmail)) {
      setNotice({
        type: 'error',
        message: 'Cette adresse e-mail n’est pas valide.',
      });
      return;
    }

    if (password.length < 6) {
      setNotice({
        type: 'error',
        message: 'Utilise au moins 6 caractères pour ton mot de passe.',
      });
      return;
    }

    try {
      signupSessionPending.current = true;
      setNotice(null);
      setConnecting(true);
      const outcome = await signUpForManualLogin(supabase.auth, {
        email: cleanEmail,
        password,
        options: {
          data: { name: cleanName },
          emailRedirectTo: Linking.createURL('/confirm-email'),
        },
      });

      trackActivation('signup');
      setPassword('');
      if (outcome === 'confirmation-required') {
        setPendingConfirmationEmail(cleanEmail);
        setNotice({
          type: 'info',
          message: `Un e-mail de confirmation a été envoyé à ${cleanEmail}. Ouvre le lien avant de te connecter.`,
        });
        return;
      }

      setPendingConfirmationEmail(null);
      setAuthMode('login');
      setNotice({
        type: 'success',
        message: 'Ton compte a bien été créé ! Tu peux maintenant te connecter.',
      });
    } catch (error: any) {
      setNotice({
        type: 'error',
        message: getAuthErrorMessage(error, 'signup'),
      });
      setPassword('');
    } finally {
      signupSessionPending.current = false;
      setConnecting(false);
    }
  }

  async function loginWithGoogle() {
    try {
      setConnecting(true);
      setNotice(null);
      const result = await signInWithGoogle();
      if (!result.ok) {
        setConnecting(false);
        if (result.message) {
          setNotice({ type: 'error', message: result.message });
        }
      }
      // Sur le web, ok === true signifie que le navigateur part
      // vers Google : on garde le spinner le temps de la redirection.
    } catch {
      setNotice({
        type: 'error',
        message: 'Impossible de lancer la connexion Google. Réessaie.',
      });
      setConnecting(false);
    }
  }

  function resetPhoneAuth() {
    setPhoneMode(false);
    setPhoneNumber('');
    setPhoneCode('');
    setPhoneCodeSent(false);
    setPhoneSecondsLeft(0);
  }

  async function sendPhoneCode() {
    const phone = normalizePhoneNumber(phoneNumber);
    if (!phone) {
      setNotice({
        type: 'error',
        message:
          'Numéro invalide. Utilise le format international, par exemple +33 6 12 34 56 78.',
      });
      return;
    }

    try {
      setConnecting(true);
      setNotice(null);
      // shouldCreateUser: false → jamais de doublon de compte. Le SMS
      // ne sert qu'à se connecter avec un numéro déjà associé via
      // « Mon compte → Numéro de téléphone ».
      const { error } = await supabase.auth.signInWithOtp({
        phone,
        options: { shouldCreateUser: false },
      });
      if (error) throw error;
      setPhoneCodeSent(true);
      setPhoneSecondsLeft(PHONE_OTP_RESEND_SECONDS);
      setNotice({
        type: 'success',
        message: `Code envoyé par SMS au ${phone}.`,
      });
    } catch (error) {
      setNotice({
        type: 'error',
        message: getPhoneAuthErrorMessage(error),
      });
    } finally {
      setConnecting(false);
    }
  }

  async function verifyPhoneCode() {
    const phone = normalizePhoneNumber(phoneNumber);
    const code = phoneCode.trim();
    if (!phone || !code) {
      setNotice({
        type: 'error',
        message: 'Entre le numéro et le code reçu par SMS.',
      });
      return;
    }

    try {
      setConnecting(true);
      setNotice(null);
      const { data, error } = await supabase.auth.verifyOtp({
        phone,
        token: code,
        type: 'sms',
      });
      if (error) throw error;
      if (!data.user) {
        throw new Error('Aucun utilisateur retourné.');
      }

      // Le code SMS fait office de confirmation : pas de check
      // email_confirmed_at (les comptes téléphone n'ont pas d'e-mail).
      setAuthUserId(data.user.id);
      let preferredFamilyId: string | undefined;
      const pendingToken = await authStorage.getItem(
        '@repas_pending_invitation',
      );
      if (pendingToken) {
        const { data: joinedFamilyId, error: invitationError } =
          await supabase.rpc('accept_family_invitation', {
            p_token: pendingToken,
          });
        if (!invitationError) {
          await authStorage.removeItem('@repas_pending_invitation');
          setHasPendingInvite(false);
          if (typeof joinedFamilyId === 'string') {
            preferredFamilyId = joinedFamilyId;
          }
        } else {
          setHasPendingInvite(true);
        }
      } else {
        setHasPendingInvite(false);
      }
      await loadMember(data.user.id, preferredFamilyId);
      resetPhoneAuth();
    } catch (error) {
      setNotice({
        type: 'error',
        message: getPhoneAuthErrorMessage(error),
      });
    } finally {
      setConnecting(false);
    }
  }

  async function resendConfirmation() {
    if (!pendingConfirmationEmail) return;

    try {
      setConnecting(true);
      setNotice(null);
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: pendingConfirmationEmail,
        options: {
          emailRedirectTo: Linking.createURL('/confirm-email'),
        },
      });
      if (error) throw error;
      setNotice({
        type: 'success',
        message: `Le lien de confirmation a été renvoyé à ${pendingConfirmationEmail}.`,
      });
    } catch (error: any) {
      setNotice({
        type: 'error',
        message: getAuthErrorMessage(error, 'signup'),
      });
    } finally {
      setConnecting(false);
    }
  }

  function extractInviteToken(value: string) {
    const clean = value.trim();
    const match = clean.match(/token=([^&\s]+)/);
    return match ? decodeURIComponent(match[1]) : clean;
  }

  async function checkInviteLink() {
    const token = extractInviteToken(inviteLink);
    if (!token) { setInviteFamilyName(null); setInviteEmail(null); setInviteMessage('Colle le lien d’invitation reçu.'); return; }
    const { data, error } = await supabase.rpc('get_invitation_details', { p_token: token });
    const details = Array.isArray(data) ? data[0] : null;
    if (error || !details?.family_name) { setInviteFamilyName(null); setInviteEmail(null); setInviteMessage('Ce lien n’est plus valable. Demande un nouveau lien à ta famille.'); return; }
    setInviteFamilyName(details.family_name);
    setInviterName(details.inviter_name || null);
    setInviteEmail(details.invited_email || null);
    setInviteMessage('');
  }

  async function joinFamily() {
    const token = extractInviteToken(inviteLink);
    if (!token || !inviteFamilyName || !authUserId) return;
    try {
      setJoiningFamily(true);
      const { data: joinedFamilyId, error } = await supabase.rpc('accept_family_invitation', { p_token: token });
      if (error) throw error;
      await loadMember(
        authUserId,
        typeof joinedFamilyId === 'string' ? joinedFamilyId : undefined
      );
      setInviteMessage('Bienvenue dans la famille ' + inviteFamilyName + ' !');
    } catch (error) {
      setInviteMessage(getFamilyInvitationErrorMessage(error));
    } finally {
      setJoiningFamily(false);
    }
  }

  async function createFamily() {
    const cleanName = familyName.trim();
    if (!authUserId) {
      setNotice({
        type: 'error',
        message: 'Connecte-toi avant de créer une famille.',
      });
      return;
    }
    if (!cleanName) {
      setNotice({
        type: 'error',
        message: 'Entre le nom de ta famille.',
      });
      return;
    }

    try {
      setCreatingFamily(true);
      setNotice(null);
      const { data, error } = await supabase.rpc(
        'create_family',
        { p_name: cleanName }
      );
      if (error) throw error;

      const created = Array.isArray(data) ? data[0] : null;
      if (!created?.family_id || !created?.member_id) {
        throw new Error('Famille non créée.');
      }

      const { data: member, error: memberError } = await supabase
        .from('family_members')
        .select('id, name, role, family_id, access_role')
        .eq('id', created.member_id)
        .maybeSingle();

      if (memberError) throw memberError;
      if (!member) throw new Error('Membre administrateur non créé.');

      const familyMember: {
        id: string;
        name: string;
        role: string;
        family_id: string;
      } = member;

      await loadMember(authUserId, familyMember.family_id);
      setCreatedFamilyName(cleanName);
      setFamilyJustCreated(true);
      trackActivation('family_created');
      setFamilyName('');
    } catch (error: unknown) {
      const detail =
        error instanceof Error
          ? error.message
          : typeof error === 'object' &&
              error !== null &&
              'message' in error &&
              typeof error.message === 'string'
            ? error.message
          : 'Erreur inconnue.';
      setNotice({
        type: 'error',
        message: `La création n’a pas pu être confirmée. Recharge la page et vérifie si ta famille existe avant de réessayer. Détail : ${detail}`,
      });
    } finally {
      setCreatingFamily(false);
    }
  }

  async function inviteFirstMembers(channel: 'whatsapp' | 'share') {
    if (!currentMember?.familyId) return;
    setInvitingFirstMembers(true);
    setNotice(null);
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
      if (!created?.token) throw new Error('Invitation non créée.');
      trackActivation('invitation_sent');

      const url = getFamilyInvitationUrl(created.token);
      const message = buildFamilyInvitationMessage(url);

      if (channel === 'share') {
        if (Platform.OS === 'web') {
          const nav = navigator as Navigator & {
            share?: (data: { text: string; url?: string }) => Promise<void>;
            clipboard?: { writeText?: (text: string) => Promise<void> };
          };
          if (nav.share) {
            try {
              await nav.share({ text: message, url });
              return;
            } catch (shareError) {
              if (
                shareError instanceof Error &&
                shareError.name === 'AbortError'
              ) {
                return;
              }
            }
          }
          if (nav.clipboard?.writeText) {
            await nav.clipboard.writeText(message);
            setNotice({
              type: 'success',
              message:
                'Message copié. Colle-le dans WhatsApp ou SMS pour l’envoyer.',
            });
            return;
          }
          setNotice({
            type: 'info',
            message:
              'Le partage n’est pas disponible ici. Utilise le bouton WhatsApp.',
          });
          return;
        }
        const result = await Share.share({ message, url });
        if (result.action === Share.sharedAction) return;
        return;
      }

      const target = buildWhatsAppInvitationUrl(message);
      if (Platform.OS === 'web') {
        window.open(target, '_blank', 'noopener');
        return;
      }
      await Linking.openURL(target);
    } catch {
      setNotice({
        type: 'error',
        message:
          'Invitation impossible pour le moment. Tu pourras inviter depuis l’onglet Famille.',
      });
    } finally {
      setInvitingFirstMembers(false);
    }
  }

  const noticeElement = notice ? (
    <Text
      accessibilityRole="alert"
      style={[
        styles.notice,
        notice.type === 'error' && styles.noticeError,
        notice.type === 'info' && styles.noticeInfo,
      ]}
    >
      {notice.message}
    </Text>
  ) : null;

  return (
    <ThemeProvider
      value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}
    >
      <UserContext.Provider
        value={{
          currentMember,
          setCurrentMember,
          authUserId,
          memberships,
          selectFamily,
          refreshMemberships,
        }}
      >
        <PasswordRecoveryContext.Provider
          value={{
            state: passwordRecoveryState,
            setState: setPasswordRecoveryState,
          }}
        >
          <AnimatedSplashOverlay />
          <AppAlertHost />

        <LinearGradient
          colors={['#FFF8E6', '#FFE3B8', '#FFCB8F']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.appGradient}
        >
        {online === false ? (
          <View style={styles.offlineBanner}>
            <Text style={styles.offlineBannerText}>
              Hors connexion : les données peuvent ne pas être à jour.
            </Text>
          </View>
        ) : null}
        {passwordRecoveryState.status !== 'idle' &&
        passwordRecoveryState.status !== 'checking' ? (
          <ResetPasswordScreen />
        ) : loading || passwordRecoveryState.status === 'checking' ? (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color="#B45309" />
            <Text style={styles.message}>
              Chargement...
            </Text>
          </View>
        ) : pathname === '/poll/new' ? (
          <PollNewScreen />
        ) : pathname === '/poll' ? (
          <PollTokenScreen />
        ) : pathname === '/aide' && !currentMember ? (
          <AideScreen />
        ) : currentMember ? (
          familyJustCreated ? (
            <ScrollView
              contentContainerStyle={styles.loginContainer}
              keyboardShouldPersistTaps="handled"
            >
              <FoodAnimation />
              <Text style={styles.title}>C’est parti ! 🎉</Text>
              <Text style={styles.subtitle}>
                {createdFamilyName
                  ? `${createdFamilyName} est créée.`
                  : 'Ta famille est créée.'}{' '}
                Voici comment démarrer en 3 gestes :
              </Text>

              <View style={styles.card}>
                <View style={styles.welcomeStep}>
                  <Text style={styles.welcomeStepEmoji}>✅</Text>
                  <View style={styles.welcomeStepText}>
                    <Text style={styles.welcomeStepTitle}>
                      Étape 1 · Famille créée
                    </Text>
                    <Text style={styles.welcomeStepDetail}>
                      {createdFamilyName
                        ? `« ${createdFamilyName} » est prête.`
                        : 'Ton foyer est prêt.'}{' '}
                      Tu peux inviter tes proches pour qu’ils confirment leurs présences.
                    </Text>
                  </View>
                </View>

                <View style={styles.welcomeStep}>
                  <Text style={styles.welcomeStepEmoji}>👥</Text>
                  <View style={styles.welcomeStepText}>
                    <Text style={styles.welcomeStepTitle}>Étape 2 · Ajoute tes proches</Text>
                    <Text style={styles.welcomeStepDetail}>
                      Envoie une invitation : chacun utilise l’adresse e-mail invitée.
                    </Text>
                  </View>
                </View>

                <View style={styles.welcomeStep}>
                  <Text style={styles.welcomeStepEmoji}>📅</Text>
                  <View style={styles.welcomeStepText}>
                    <Text style={styles.welcomeStepTitle}>Étape 3 · Première semaine</Text>
                    <Text style={styles.welcomeStepDetail}>
                      Réponds au sondage, choisis les menus : la liste de courses se fait toute seule.
                    </Text>
                  </View>
                </View>
              </View>

              {noticeElement}

              <Pressable
                style={[
                  styles.loginButton,
                  invitingFirstMembers && styles.disabledButton,
                ]}
                onPress={() => void inviteFirstMembers('whatsapp')}
                disabled={invitingFirstMembers}
              >
                {invitingFirstMembers ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.loginButtonText}>
                    Inviter par WhatsApp
                  </Text>
                )}
              </Pressable>
              <Pressable
                style={styles.secondaryActionButton}
                onPress={() => void inviteFirstMembers('share')}
                disabled={invitingFirstMembers}
              >
                <Text style={styles.secondaryActionText}>Partager autrement…</Text>
              </Pressable>
              <Pressable
                style={styles.loginButton}
                onPress={() => {
                  setFamilyJustCreated(false);
                  router.push('/planning');
                }}
              >
                <Text style={styles.loginButtonText}>
                  Commencer ma première semaine →
                </Text>
              </Pressable>
              <Pressable
                style={styles.backToLogin}
                onPress={() => setFamilyJustCreated(false)}
              >
                <Text style={styles.backToLoginText}>
                  Explorer l’app d’abord
                </Text>
              </Pressable>
            </ScrollView>
          ) : currentMember?.isSuperAdmin &&
            memberships.length > 1 &&
            !familyChoiceConfirmed ? (
            <FamilyPicker
              currentMember={currentMember}
              memberships={memberships}
              onSelect={familyId => {
                selectFamily(familyId);
                setFamilyChoiceConfirmed(true);
              }}
            />
          ) : (
            <AppErrorBoundary>
              <AppTabs />
            </AppErrorBoundary>
          )
        ) : authUserId ? (
          <ScrollView
            contentContainerStyle={styles.loginContainer}
            keyboardShouldPersistTaps="handled"
          >
            <FoodAnimation />
            <Text style={styles.title}>Créer ta famille</Text>
            <Text style={styles.subtitle}>
              {name ? `Bienvenue ${name} ! ` : ''}
              Donne un nom à ton foyer pour commencer.
            </Text>

            {noticeElement}

            {hasPendingInvite ? (
              <Text style={styles.pendingInviteHint}>
                ⚠️ Tu as une invitation en attente : si un proche t’a invité,
                ouvre d’abord son lien pour rejoindre sa famille. Créer ta
                propre famille t’empêcherait de la rejoindre.
              </Text>
            ) : null}

            <View style={styles.card}>
              <View style={styles.stepHeader}>
                <View style={styles.stepNumber}>
                  <Text style={styles.stepNumberText}>1</Text>
                </View>
                <Text style={styles.stepTitle}>Crée ta famille</Text>
              </View>
              <Text style={styles.helperText}>
                Ce nom est visible par tes proches, par exemple dans les menus partagés.
              </Text>
              <TextInput
                style={styles.input}
                value={familyName}
                onChangeText={setFamilyName}
                placeholder="Exemple : Famille Martin"
                placeholderTextColor="#9AA79D"
                autoCapitalize="words"
                autoFocus
              />
              <Pressable
                style={[
                  styles.loginButton,
                  creatingFamily && styles.disabledButton,
                ]}
                onPress={createFamily}
                disabled={creatingFamily}
              >
                {creatingFamily ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.loginButtonText}>
                    Créer ma famille
                  </Text>
                )}
              </Pressable>
              <Text style={styles.helperText}>
                Ensuite, invite tes proches depuis l’onglet Famille → Invitations.
              </Text>
            </View>

            <View style={styles.card}>
              <View style={styles.stepHeader}>
                <View style={[styles.stepNumber, styles.stepNumberAlt]}>
                  <Text style={styles.stepNumberText}>2</Text>
                </View>
                <Text style={styles.stepTitle}>Ou rejoins une famille</Text>
              </View>
              <Text style={styles.helperText}>
                Un proche t’a envoyé un lien d’invitation ? Colle-le ici.
              </Text>
              <TextInput
                style={styles.input}
                value={inviteLink}
                onChangeText={value => { setInviteLink(value); setInviteFamilyName(null); setInviteEmail(null); }}
                placeholder="Colle ton lien d’invitation"
                placeholderTextColor="#9AA79D"
                autoCapitalize="none"
              />
              <Pressable style={styles.secondaryActionButton} onPress={() => void checkInviteLink()}>
                <Text style={styles.secondaryActionText}>Vérifier le lien</Text>
              </Pressable>
              {inviteFamilyName && inviterName ? <Text style={styles.subtitle}>{inviterName} t’invite à rejoindre la famille {inviteFamilyName}.</Text> : null}
              {inviteEmail ? (
                <Text style={styles.helperText}>
                  Cette invitation est réservée à l’adresse {inviteEmail} :
                  connecte-toi avec ce compte pour pouvoir la accepter.
                </Text>
              ) : null}
              {inviteFamilyName ? (
                <Pressable style={[styles.loginButton, joiningFamily && styles.disabledButton]} onPress={() => void joinFamily()} disabled={joiningFamily}>
                  {joiningFamily ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.loginButtonText}>Rejoindre la famille {inviteFamilyName}</Text>}
                </Pressable>
              ) : null}
              {inviteMessage ? <Text style={styles.subtitle}>{inviteMessage}</Text> : null}
            </View>

            <Pressable
              style={styles.backToLogin}
              onPress={() => void signOutCurrentSession(supabase.auth)}
            >
              <Text style={styles.backToLoginText}>← Retour à la connexion</Text>
            </Pressable>
          </ScrollView>
        ) : showAuth || pendingConfirmationEmail ? (
          <LinearGradient
            colors={['#FFF8E6', '#FFE3B8', '#FFCB8F']}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={styles.loginGradient}
          >
          <ScrollView
            contentContainerStyle={styles.loginContainer}
            keyboardShouldPersistTaps="handled"
          >
            <FoodAnimation />

            <Text style={styles.title}>
              <Text style={styles.titleWarm}>Repas</Text>
              <Text style={styles.titleGreen}> Ensemble</Text>
            </Text>

            <Text style={styles.tagline}>
              Toute la famille d&apos;accord sur le menu — en 2 minutes.
            </Text>

            <View style={styles.valueChips}>
              {[
                { text: '✅ Présences en 1 tap', bg: '#E4F3EA', border: '#B4DCC3', color: '#2E7D5B' },
                { text: '🍽️ Menus choisis ensemble', bg: '#E2EFFE', border: '#B4CFF2', color: '#2F6391' },
                { text: '🛒 Courses automatiques', bg: '#FFF1D6', border: '#F0CC8E', color: '#A05E0B' },
              ].map(chip => (
                <View
                  key={chip.text}
                  style={[styles.valueChip, { backgroundColor: chip.bg, borderColor: chip.border }]}
                >
                  <Text style={[styles.valueChipText, { color: chip.color }]}>{chip.text}</Text>
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <Text style={styles.heading}>
                {authMode === 'login'
                  ? 'Bon retour 👋'
                  : 'Créer ton compte'}
              </Text>

              {noticeElement}

              {authMode === 'signup' && (
                <>
                  <Text style={styles.label}>Prénom</Text>
                  <TextInput
                    style={styles.input}
                    value={name}
                    onChangeText={setName}
                    placeholder="Ton prénom"
                    placeholderTextColor="#9AA79D"
                    autoCapitalize="words"
                  />
                </>
              )}

              <Text style={styles.label}>
                Adresse e-mail
              </Text>

              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="exemple@email.com"
                placeholderTextColor="#9AA79D"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
              />

              <Text style={styles.label}>
                Mot de passe
              </Text>

              <View style={styles.passwordRow}>
                <TextInput
                  style={[styles.input, styles.passwordInput]}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Ton mot de passe"
                  placeholderTextColor="#9AA79D"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoComplete="password"
                  textContentType={
                    authMode === 'signup' ? 'newPassword' : 'password'
                  }
                  returnKeyType="go"
                  onSubmitEditing={() =>
                    void (authMode === 'login' ? login() : signup())
                  }
                />
                <Pressable
                  style={styles.passwordToggle}
                  onPress={() => setShowPassword(previous => !previous)}
                  accessibilityLabel={
                    showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'
                  }
                >
                  <Text style={styles.passwordToggleText}>
                    {showPassword ? '🙈' : '👁️'}
                  </Text>
                </Pressable>
              </View>

              {authMode === 'signup' && password.length > 0 && (
                <View style={styles.strengthRow}>
                  {[1, 2, 3].map(level => (
                    <View
                      key={level}
                      style={[
                        styles.strengthBar,
                        {
                          backgroundColor:
                            passwordStrength(password) >= level
                              ? STRENGTH_COLORS[
                                  passwordStrength(password)
                                ]
                              : '#E4CFA9',
                        },
                      ]}
                    />
                  ))}
                  <Text style={styles.strengthText}>
                    {STRENGTH_LABELS[passwordStrength(password)]}
                  </Text>
                </View>
              )}

              <Pressable
                style={[
                  styles.loginButton,
                  styles.loginButtonGradientWrap,
                  connecting && styles.disabledButton,
                ]}
                onPress={authMode === 'login' ? login : signup}
                disabled={connecting}
              >
                {connecting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <LinearGradient
                    colors={['#F6A21E', '#D97706']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.loginButtonGradient}
                  >
                    <Text style={styles.loginButtonText}>
                      {authMode === 'login'
                        ? 'Se connecter'
                        : 'Créer mon compte'}
                    </Text>
                  </LinearGradient>
                )}
              </Pressable>

              <View style={styles.oauthDivider}>
                <View style={styles.oauthDividerLine} />
                <Text style={styles.oauthDividerText}>ou</Text>
                <View style={styles.oauthDividerLine} />
              </View>

              <Pressable
                style={[
                  styles.oauthButton,
                  connecting && styles.disabledButton,
                ]}
                onPress={() => void loginWithGoogle()}
                disabled={connecting}
              >
                {connecting ? (
                  <ActivityIndicator color="#B45309" />
                ) : (
                  <>
                    <Text style={styles.oauthGoogleBadge}>G</Text>
                    <Text style={styles.oauthButtonText}>
                      Continuer avec Google
                    </Text>
                  </>
                )}
              </Pressable>

              <Pressable
                style={[
                  styles.oauthButton,
                  connecting && styles.disabledButton,
                ]}
                onPress={() => {
                  setNotice(null);
                  setPhoneMode(enabled => !enabled);
                }}
                disabled={connecting}
              >
                <Text style={styles.oauthButtonText}>
                  📱 Continuer avec mon numéro
                </Text>
              </Pressable>

              {phoneMode && (
                <View style={styles.phoneSection}>
                  <Text style={styles.label}>
                    Numéro de téléphone
                  </Text>
                  <Text style={styles.helperText}>
                    Réservé aux numéros déjà associés à ton compte
                    (Mon compte → Numéro de téléphone). Pas encore associé ?
                    Crée d’abord ton compte par e-mail, puis rattache ton
                    numéro depuis ton profil.
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={phoneNumber}
                    onChangeText={value => {
                      setPhoneNumber(value);
                      setPhoneCodeSent(false);
                      setPhoneCode('');
                    }}
                    placeholder="+33 6 12 34 56 78"
                    placeholderTextColor="#9AA79D"
                    keyboardType="phone-pad"
                    autoComplete="tel"
                    textContentType="telephoneNumber"
                  />

                  {!phoneCodeSent ? (
                    <Pressable
                      style={[
                        styles.loginButton,
                        connecting && styles.disabledButton,
                      ]}
                      onPress={() => void sendPhoneCode()}
                      disabled={connecting}
                    >
                      {connecting ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={styles.loginButtonText}>
                          Recevoir le code par SMS
                        </Text>
                      )}
                    </Pressable>
                  ) : (
                    <>
                      <Text style={styles.helperText}>
                        Entre le code reçu par SMS
                        {normalizePhoneNumber(phoneNumber)
                          ? ` au ${normalizePhoneNumber(phoneNumber)}`
                          : ''}
                        .
                      </Text>
                      <TextInput
                        style={styles.input}
                        value={phoneCode}
                        onChangeText={setPhoneCode}
                        placeholder="Code à 6 chiffres"
                        placeholderTextColor="#9AA79D"
                        keyboardType="number-pad"
                        autoComplete="sms-otp"
                        maxLength={8}
                        returnKeyType="go"
                        onSubmitEditing={() => void verifyPhoneCode()}
                      />
                      <Pressable
                        style={[
                          styles.loginButton,
                          connecting && styles.disabledButton,
                        ]}
                        onPress={() => void verifyPhoneCode()}
                        disabled={connecting}
                      >
                        {connecting ? (
                          <ActivityIndicator color="#FFFFFF" />
                        ) : (
                          <Text style={styles.loginButtonText}>
                            Se connecter
                          </Text>
                        )}
                      </Pressable>
                      <Pressable
                        style={styles.switchAuthButton}
                        onPress={() => void sendPhoneCode()}
                        disabled={connecting || phoneSecondsLeft > 0}
                      >
                        <Text
                          style={[
                            styles.switchAuthText,
                            phoneSecondsLeft > 0 && styles.disabledText,
                          ]}
                        >
                          {phoneSecondsLeft > 0
                            ? `Renvoyer le code (${phoneSecondsLeft}s)`
                            : 'Renvoyer le code'}
                        </Text>
                      </Pressable>
                    </>
                  )}

                  <Pressable
                    style={styles.switchAuthButton}
                    onPress={resetPhoneAuth}
                    disabled={connecting}
                  >
                    <Text style={styles.switchAuthText}>
                      ← Retour à la connexion par e-mail
                    </Text>
                  </Pressable>
                </View>
              )}

              {authMode === 'signup' && (
                <Text style={styles.subtitle}>
                  Après la création de ton compte, tu recevras un e-mail de confirmation, pense a regarder tes courriers indesirables (spams).
                </Text>
              )}
              <Pressable
                style={styles.switchAuthButton}
                onPress={() =>
                  {
                    setNotice(null);
                    setAuthMode(authMode === 'login' ? 'signup' : 'login');
                  }
                }
                disabled={connecting}
              >
                <Text style={styles.switchAuthText}>
                  {authMode === 'login'
                    ? 'Pas encore de compte ? Inscris-toi'
                    : 'Déjà inscrit ? Se connecter'}
                </Text>
              </Pressable>

              <Pressable
                style={styles.switchAuthButton}
                onPress={() => router.push('/aide' as never)}
              >
                <Text style={styles.switchAuthText}>
                  Découvrir le tutoriel
                </Text>
              </Pressable>

              <Pressable
                style={styles.switchAuthButton}
                onPress={() => router.push('/poll/new' as never)}
              >
                <Text style={styles.switchAuthText}>
                  📊 Créer un sondage express (sans compte)
                </Text>
              </Pressable>

              {authMode === 'login' && (
                <Pressable
                  style={styles.switchAuthButton}
                  onPress={resetPassword}
                  disabled={connecting}
                >
                  <Text style={styles.switchAuthText}>
                    Mot de passe oublié ?
                  </Text>
                </Pressable>
              )}

              {pendingConfirmationEmail && (
                <Pressable
                  style={styles.switchAuthButton}
                  onPress={resendConfirmation}
                  disabled={connecting}
                >
                  <Text style={styles.switchAuthText}>
                    Renvoyer l’e-mail de confirmation
                  </Text>
                </Pressable>
              )}

              <View style={styles.inviteDivider}>
                <View style={styles.inviteDividerLine} />
                <Text style={styles.inviteDividerText}>ou</Text>
                <View style={styles.inviteDividerLine} />
              </View>
              <Pressable
                style={styles.inviteCtaButton}
                onPress={() => {
                  setNotice(null);
                  setAuthMode('signup');
                }}
                disabled={connecting}
              >
                <Text style={styles.inviteCtaText}>
                  🔗 J&apos;ai reçu un lien d&apos;invitation
                </Text>
              </Pressable>
              <Text style={styles.inviteCtaHint}>
                Crée ton compte, puis colle le lien pour rejoindre la famille.
              </Text>
            </View>

            <InstallPrompt />

            <Text style={styles.footer}>
              Ta famille, tes repas, tes moments partagés ❤️
            </Text>
          </ScrollView>
          </LinearGradient>
        ) : (
          <LandingScreen
            onCreate={() => {
              setNotice(null);
              setAuthMode('signup');
              setShowAuth(true);
            }}
            onLogin={() => {
              setNotice(null);
              setAuthMode('login');
              setShowAuth(true);
            }}
          />
        )}
        </LinearGradient>
        </PasswordRecoveryContext.Provider>
      </UserContext.Provider>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  appGradient: {
    flex: 1,
  },
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FAF3E8',
    padding: 22,
  },
  loginGradient: {
    flex: 1,
  },
  loginContainer: {
    flexGrow: 1,
    backgroundColor: 'transparent',
    padding: 22,
    justifyContent: 'center',
    alignSelf: 'center',
    width: '100%',
    maxWidth: 520,
  },
  logo: {
    fontSize: 48,
    textAlign: 'center',
    marginBottom: 8,
  },
  title: {
    fontSize: 29,
    fontWeight: '800',
    color: '#24352B',
    textAlign: 'center',
  },
  titleWarm: {
    color: '#B45309',
  },
  titleGreen: {
    color: '#0F766E',
  },
  tagline: {
    color: '#6B5B45',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 14,
    lineHeight: 22,
  },
  valueChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 20,
  },
  valueChip: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#EFE0C8',
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  valueChipText: {
    color: '#6B5B45',
    fontSize: 12,
    fontWeight: '700',
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 17,
  },
  passwordInput: {
    flex: 1,
    marginBottom: 0,
  },
  passwordToggle: {
    marginLeft: 8,
    padding: 8,
  },
  passwordToggleText: {
    fontSize: 18,
  },
  strengthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: -8,
    marginBottom: 14,
  },
  strengthBar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  strengthText: {
    color: '#78847B',
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 6,
  },
  oauthDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 14,
    gap: 10,
  },
  oauthDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#EFE0C8',
  },
  oauthDividerText: {
    color: '#9AA79D',
    fontSize: 12,
    fontWeight: '700',
  },
  oauthButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4CFA9',
    borderRadius: 13,
    paddingVertical: 13,
    gap: 10,
    marginBottom: 6,
  },
  oauthGoogleBadge: {
    color: '#4285F4',
    fontSize: 17,
    fontWeight: '800',
  },
  oauthButtonText: {
    color: '#24352B',
    fontSize: 15,
    fontWeight: '800',
  },
  phoneSection: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#EFE0C8',
  },
  disabledText: {
    color: '#9AA79D',
  },
  inviteDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 18,
    marginBottom: 12,
  },
  inviteDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#EFE0C8',
  },
  inviteDividerText: {
    color: '#9AA79D',
    fontSize: 12,
    fontWeight: '700',
  },
  inviteCtaButton: {
    borderWidth: 1,
    borderColor: '#B45309',
    borderRadius: 13,
    padding: 14,
    alignItems: 'center',
  },
  inviteCtaText: {
    color: '#B45309',
    fontSize: 14,
    fontWeight: '800',
  },
  inviteCtaHint: {
    color: '#78847B',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 17,
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#B45309',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberAlt: {
    backgroundColor: '#0F766E',
  },
  stepNumberText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  stepTitle: {
    color: '#24352B',
    fontSize: 18,
    fontWeight: '800',
  },
  helperText: {
    color: '#78847B',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 12,
  },
  pendingInviteHint: {
    color: '#92400E',
    fontSize: 13,
    lineHeight: 19,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  offlineBanner: {
    backgroundColor: '#7F1D1D',
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  offlineBannerText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  secondaryActionButton: {
    borderWidth: 1,
    borderColor: '#B45309',
    borderRadius: 12,
    padding: 13,
    alignItems: 'center',
    marginBottom: 14,
  },
  secondaryActionText: {
    color: '#B45309',
    fontSize: 14,
    fontWeight: '800',
  },
  backToLogin: {
    alignSelf: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  backToLoginText: {
    color: '#B45309',
    fontSize: 14,
    fontWeight: '700',
  },
  welcomeStep: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 8,
  },
  welcomeStepEmoji: {
    fontSize: 20,
  },
  welcomeStepText: {
    flex: 1,
  },
  welcomeStepTitle: {
    color: '#24352B',
    fontSize: 15,
    fontWeight: '800',
  },
  welcomeStepDetail: {
    color: '#78847B',
    fontSize: 13,
    marginTop: 2,
    lineHeight: 18,
  },
  subtitle: {
    color: '#78847B',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 25,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#EFE0C8',
  },
  heading: {
    color: '#24352B',
    fontSize: 19,
    fontWeight: '800',
    marginBottom: 20,
  },
  notice: {
    color: '#B45309',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  noticeError: {
    color: '#D64541',
  },
  noticeInfo: {
    color: '#78847B',
  },
  label: {
    color: '#6B5B45',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#F3E7D2',
    borderWidth: 1,
    borderColor: '#E4CFA9',
    borderRadius: 12,
    padding: 14,
    fontSize: 16,
    color: '#24352B',
    marginBottom: 17,
  },
  loginButton: {
    backgroundColor: '#B45309',
    padding: 16,
    borderRadius: 13,
    alignItems: 'center',
    marginTop: 5,
    paddingHorizontal: 24,
  },
  loginButtonGradientWrap: {
    backgroundColor: 'transparent',
    padding: 0,
    paddingHorizontal: 0,
    overflow: 'hidden',
  },
  loginButtonGradient: {
    paddingVertical: 16,
    paddingHorizontal: 24,
    alignItems: 'center',
    width: '100%',
  },
  disabledButton: {
    opacity: 0.6,
  },
  loginButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  switchAuthButton: {
    marginTop: 14,
    alignItems: 'center',
  },
  switchAuthText: {
    color: '#B45309',
    fontSize: 13,
    fontWeight: '700',
  },
  message: {
    color: '#68766E',
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 21,
  },
  errorDetail: {
    color: '#D64541',
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 16,
    lineHeight: 20,
    fontSize: 13,
  },
  footer: {
    color: '#87928A',
    textAlign: 'center',
    fontSize: 12,
    marginTop: 12,
    lineHeight: 20,
  },
});
