
import { useEffect, useRef, useState } from 'react';
import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
  router,
} from 'expo-router';
import {
  Platform,
  useColorScheme,
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Alert,
  ScrollView,
} from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import * as Linking from 'expo-linking';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import {
  UserContext,
  FamilyMember,
} from '@/contexts/UserContext';
import {
  PasswordRecoveryContext,
  PasswordRecoveryState,
} from '@/contexts/PasswordRecoveryContext';
import { supabase } from '@/lib/supabase';
import { registerPushToken } from '@/lib/notifications';
import { authStorage } from '@/lib/auth-storage';
import {
  consumeSignupSignInEvent,
  getConfirmedUser,
  signOutCurrentSession,
  signUpForManualLogin,
} from '@/lib/auth-session';
import ResetPasswordScreen from './reset-password';
import {
  establishPasswordRecoverySession,
  getPasswordRecoveryErrorMessage,
  getPasswordRecoveryRedirectUrl,
  parsePasswordRecoveryCallback,
} from '@/lib/password-recovery';

SplashScreen.preventAutoHideAsync();

export default function TabLayout() {
  const colorScheme = useColorScheme();

  const [currentMember, setCurrentMember] =
    useState<FamilyMember | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [authMode, setAuthMode] =
    useState<'login' | 'signup'>('login');
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [familyName, setFamilyName] = useState('');
  const [creatingFamily, setCreatingFamily] = useState(false);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [pendingConfirmationEmail, setPendingConfirmationEmail] =
    useState<string | null>(null);
  const [signupNotice, setSignupNotice] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);
  const signupSessionPending = useRef(false);
  const signupConfirmationPending = useRef(false);
  const recoverySessionPending = useRef(false);
  const recoveryFlowActive = useRef(false);
  const [passwordRecoveryState, setPasswordRecoveryState] =
    useState<PasswordRecoveryState>({ status: 'checking' });

  function getAuthErrorMessage(error: any, action: 'login' | 'signup' | 'reset') {
    const code = String(error?.code || '').toLowerCase();
    const message = String(error?.message || '').toLowerCase();

    if (
      code === 'email_not_confirmed' ||
      message.includes('email_not_confirmed') ||
      message.includes('email not confirmed') ||
      message.includes('confirm your email')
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
      return 'Erreur d’envoi e-mail. Vérifie la configuration SMTP de Supabase ou réessaie plus tard.';
    }
    if (action === 'signup') {
      return error?.message || 'Impossible de créer le compte.';
    }
    if (action === 'reset') {
      return error?.message || 'Impossible d’envoyer le lien de réinitialisation.';
    }
    return error?.message || 'Impossible de se connecter.';
  }

  async function loadMember(userId: string) {
    const { data, error } = await supabase
      .from('family_members')
      .select('id, name, role, family_id')
      .eq('auth_user_id', userId)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!data) {
      setCurrentMember(null);
      setAuthUserId(userId);
      return;
    }

    setCurrentMember({
      id: data.id,
      name: data.name,
      role: data.role === 'admin' ? 'admin' : 'member',
      familyId: data.family_id,
    });
    try {
      await registerPushToken(data.family_id, data.id);
    } catch {
      // Push tokens require the migration push_tokens and an Expo/EAS project.
    }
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
            setPendingConfirmationEmail(data.session.user.email ?? null);
            return;
          }

          setAuthUserId(user.id);
          const pendingToken =
            await authStorage.getItem('@repas_pending_invitation');
          if (pendingToken) {
            const { error: invitationError } = await supabase.rpc(
              'accept_family_invitation',
              { p_token: pendingToken }
            );
            if (!invitationError) {
              await authStorage.removeItem('@repas_pending_invitation');
            }
          }
          await loadMember(user.id);
        }
      } catch (error: any) {
        if (mounted) {
          Alert.alert(
            'Connexion',
            error.message || 'Impossible de charger votre compte.'
          );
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
          Alert.alert(
            'Lien d’authentification invalide',
            getAuthErrorMessage(error, 'reset')
          );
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
        recoveryFlowActive.current = false;
        signupConfirmationPending.current = false;
        setCurrentMember(null);
        setAuthUserId(null);
        setPendingConfirmationEmail(null);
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
              Alert.alert(
                'Vérification du compte impossible',
                getAuthErrorMessage(error, 'login')
              );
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
      setSignupNotice({
        type: 'error',
        message:
          'Saisis ton adresse e-mail avant de demander la réinitialisation.',
      });
      return;
    }

    try {
      setConnecting(true);
      setSignupNotice(null);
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
      setSignupNotice({
        type: 'success',
        message:
          'Si ce compte existe, un lien de réinitialisation a été envoyé.',
      });
    } catch (error: any) {
      setSignupNotice({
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
      Alert.alert(
        'Informations manquantes',
        'Entre ton adresse e-mail et ton mot de passe.'
      );
      return;
    }

    try {
      setConnecting(true);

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
        throw new Error(
          'EMAIL_NOT_CONFIRMED'
        );
      }

      setAuthUserId(user.id);
      const pendingToken = await authStorage.getItem('@repas_pending_invitation');
      if (pendingToken) {
        const { error: invitationError } = await supabase.rpc(
          'accept_family_invitation',
          { p_token: pendingToken }
        );
        if (!invitationError) {
          await authStorage.removeItem('@repas_pending_invitation');
        }
      }
      await loadMember(user.id);
      setPassword('');
    } catch (error: any) {
      Alert.alert(
        'Connexion impossible',
        getAuthErrorMessage(error, 'login')
      );
      setPassword('');
    } finally {
      setConnecting(false);
    }
  }

  async function signup() {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();

    if (!cleanName || !cleanEmail || !password) {
      setSignupNotice({
        type: 'error',
        message: 'Entre ton prénom, ton adresse e-mail et ton mot de passe.',
      });
      return;
    }

    if (password.length < 6) {
      setSignupNotice({
        type: 'error',
        message: 'Utilise au moins 6 caractères pour ton mot de passe.',
      });
      return;
    }

    try {
      signupSessionPending.current = true;
      setSignupNotice(null);
      setConnecting(true);
      const outcome = await signUpForManualLogin(supabase.auth, {
        email: cleanEmail,
        password,
        options: {
          data: { name: cleanName },
          emailRedirectTo: Linking.createURL('/confirm-email'),
        },
      });

      setPassword('');
      if (outcome === 'confirmation-required') {
        setPendingConfirmationEmail(cleanEmail);
        setSignupNotice({
          type: 'info',
          message: `Un e-mail de confirmation a été envoyé à ${cleanEmail}. Ouvre le lien avant de te connecter.`,
        });
        return;
      }

      setPendingConfirmationEmail(null);
      setAuthMode('login');
      setSignupNotice({
        type: 'success',
        message: 'Votre compte a bien été créé ! Vous pouvez maintenant vous connecter.',
      });
    } catch (error: any) {
      setSignupNotice({
        type: 'error',
        message: getAuthErrorMessage(error, 'signup'),
      });
      setPassword('');
    } finally {
      signupSessionPending.current = false;
      setConnecting(false);
    }
  }

  async function resendConfirmation() {
    if (!pendingConfirmationEmail) return;

    try {
      setConnecting(true);
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: pendingConfirmationEmail,
        options: {
          emailRedirectTo: Linking.createURL('/confirm-email'),
        },
      });
      if (error) throw error;
      Alert.alert(
        'Nouvel e-mail envoyé',
        `Le lien de confirmation a été renvoyé à ${pendingConfirmationEmail}.`
      );
    } catch (error: any) {
      Alert.alert(
        'Renvoi impossible',
        getAuthErrorMessage(error, 'signup')
      );
    } finally {
      setConnecting(false);
    }
  }

  async function createFamily() {
    const cleanName = familyName.trim();
    if (!authUserId) {
      Alert.alert('Compte manquant', 'Connecte-toi avant de créer une famille.');
      return;
    }
    if (!cleanName) {
      Alert.alert('Nom manquant', 'Entre le nom de ta famille.');
      return;
    }

    try {
      setCreatingFamily(true);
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
        .select('id, name, role, family_id')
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

      setCurrentMember({
        id: familyMember.id,
        name: familyMember.name,
        role: familyMember.role === 'admin' ? 'admin' : 'member',
        familyId: familyMember.family_id,
      });
      try {
        await registerPushToken(familyMember.family_id, familyMember.id);
      } catch {
        // Push registration is optional until the migration and EAS credentials exist.
      }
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
      Alert.alert(
        'Création impossible',
        `La création n’a pas pu être confirmée. Recharge l’application et vérifie si la famille existe avant de réessayer.\n\nDétail : ${detail}`
      );
    } finally {
      setCreatingFamily(false);
    }
  }

  return (
    <ThemeProvider
      value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}
    >
      <UserContext.Provider
        value={{ currentMember, setCurrentMember, authUserId }}
      >
        <PasswordRecoveryContext.Provider
          value={{
            state: passwordRecoveryState,
            setState: setPasswordRecoveryState,
          }}
        >
          <AnimatedSplashOverlay />

        {passwordRecoveryState.status !== 'idle' &&
        passwordRecoveryState.status !== 'checking' ? (
          <ResetPasswordScreen />
        ) : loading || passwordRecoveryState.status === 'checking' ? (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color="#315B45" />
            <Text style={styles.message}>
              Chargement...
            </Text>
          </View>
        ) : currentMember ? (
          <AppTabs />
        ) : authUserId ? (
          <ScrollView
            contentContainerStyle={styles.loginContainer}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.logo}>🏡</Text>
            <Text style={styles.title}>Créer ta famille</Text>
            <Text style={styles.subtitle}>
              Aucun membre n’est encore associé à ce compte.
            </Text>
            <View style={styles.card}>
              <Text style={styles.heading}>Nom de la famille</Text>
              <TextInput
                style={styles.input}
                value={familyName}
                onChangeText={setFamilyName}
                placeholder="Exemple : Famille Martin"
                autoCapitalize="words"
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
            </View>
          </ScrollView>
        ) : (
          <ScrollView
            contentContainerStyle={styles.loginContainer}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.logo}>🍽️</Text>

            <Text style={styles.title}>
              Repas Ensemble
            </Text>

            <Text style={styles.subtitle}>
              Bienvenue dans votre espace familial !
            </Text>

            <View style={styles.card}>
              <Text style={styles.heading}>
                {authMode === 'login'
                  ? 'Se connecter'
                  : 'Créer un compte'}
              </Text>

              {signupNotice && (
                <Text
                  accessibilityRole="alert"
                  style={[
                    styles.signupNotice,
                    signupNotice.type === 'error' && styles.signupError,
                    signupNotice.type === 'info' && styles.signupInfo,
                  ]}
                >
                  {signupNotice.message}
                </Text>
              )}

              {authMode === 'signup' && (
                <>
                  <Text style={styles.label}>Prénom</Text>
                  <TextInput
                    style={styles.input}
                    value={name}
                    onChangeText={setName}
                    placeholder="Ton prénom"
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
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
              />

              <Text style={styles.label}>
                Mot de passe
              </Text>

              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                placeholder="Ton mot de passe"
                secureTextEntry
                autoCapitalize="none"
                autoComplete="password"
              />

              <Pressable
                style={[
                  styles.loginButton,
                  connecting && styles.disabledButton,
                ]}
                onPress={authMode === 'login' ? login : signup}
                disabled={connecting}
              >
                {connecting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.loginButtonText}>
                    {authMode === 'login'
                      ? 'Se connecter'
                      : 'Créer mon compte'}
                  </Text>
                )}
              </Pressable>

              <Pressable
                style={styles.switchAuthButton}
                onPress={() =>
                  {
                    setSignupNotice(null);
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
            </View>

            <Text style={styles.footer}>
              Votre famille, vos repas, vos moments partagés ❤️
            </Text>
          </ScrollView>
        )}
        </PasswordRecoveryContext.Provider>
      </UserContext.Provider>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F7F8F4',
  },
  loginContainer: {
    flexGrow: 1,
    backgroundColor: '#F7F8F4',
    padding: 22,
    justifyContent: 'center',
  },
  logo: {
    fontSize: 48,
    textAlign: 'center',
    marginBottom: 8,
  },
  title: {
    fontSize: 29,
    fontWeight: '800',
    color: '#263D32',
    textAlign: 'center',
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
    borderColor: '#E8EDE7',
  },
  heading: {
    color: '#263D32',
    fontSize: 19,
    fontWeight: '800',
    marginBottom: 20,
  },
  signupNotice: {
    color: '#315B45',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  signupError: {
    color: '#B45D54',
  },
  signupInfo: {
    color: '#78847B',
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
    fontSize: 16,
    color: '#263D32',
    marginBottom: 17,
  },
  loginButton: {
    backgroundColor: '#315B45',
    padding: 16,
    borderRadius: 13,
    alignItems: 'center',
    marginTop: 5,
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
    color: '#315B45',
    fontSize: 13,
    fontWeight: '700',
  },
  message: {
    color: '#68766E',
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 21,
  },
  footer: {
    color: '#87928A',
    textAlign: 'center',
    fontSize: 12,
    marginTop: 12,
    lineHeight: 20,
  },
});
