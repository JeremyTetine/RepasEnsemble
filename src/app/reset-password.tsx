import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { usePasswordRecovery } from '@/contexts/PasswordRecoveryContext';
import { signOutCurrentSession } from '@/lib/auth-session';
import { supabase } from '@/lib/supabase';
import {
  getPasswordRecoveryErrorMessage,
  updateRecoveredPassword,
} from '@/lib/password-recovery';

export default function ResetPasswordScreen() {
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [returning, setReturning] = useState(false);
  const [sessionClosed, setSessionClosed] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { state, setState } = usePasswordRecovery();

  async function updatePassword() {
    if (password.length < 6) {
      setFormError('Utilisez au moins 6 caractères pour votre mot de passe.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      await updateRecoveredPassword(supabase.auth, password);
      setPassword('');
      let didCloseSession = false;
      try {
        await signOutCurrentSession(supabase.auth);
        setSessionClosed(true);
        didCloseSession = true;
      } catch {
        setSessionClosed(false);
      }
      setState({
        status: 'success',
        message: didCloseSession
          ? 'Votre mot de passe a été modifié. Vous pouvez vous connecter.'
          : 'Votre mot de passe a été modifié. Sélectionnez « Retour à la connexion » pour terminer.',
      });
    } catch (error) {
      setState({
        status: 'error',
        message: getPasswordRecoveryErrorMessage(error),
      });
    } finally {
      setSaving(false);
    }
  }

  async function returnToLogin() {
    if (state.status === 'success' && !sessionClosed) {
      setReturning(true);
      try {
        await signOutCurrentSession(supabase.auth);
        setSessionClosed(true);
      } catch (error) {
        setState({
          status: 'error',
          message: `Votre mot de passe a été modifié, mais la fermeture de session a échoué : ${getPasswordRecoveryErrorMessage(error)}`,
        });
        setReturning(false);
        return;
      }
    }

    setPassword('');
    setState({ status: 'idle' });
    router.replace('/');
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.card}>
        {state.status === 'checking' ? (
          <>
            <ActivityIndicator size="large" color="#B45309" />
            <Text style={styles.message}>
              Vérification du lien de récupération...
            </Text>
          </>
        ) : state.status === 'ready' ? (
          <>
            <Text style={styles.title}>Nouveau mot de passe</Text>
            <Text style={styles.message}>
              Choisissez un nouveau mot de passe pour votre compte.
            </Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              onChange={() => setFormError(null)}
              placeholder="Au moins 6 caractères"
              secureTextEntry
              autoComplete="new-password"
              autoCapitalize="none"
            />
            <Pressable
              style={[styles.button, saving && styles.disabled]}
              onPress={() => void updatePassword()}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>Modifier le mot de passe</Text>
              )}
            </Pressable>
            {formError && (
              <Text accessibilityRole="alert" style={styles.error}>
                {formError}
              </Text>
            )}
          </>
        ) : (
          <>
            <Text style={styles.title}>
              {state.status === 'success'
                ? 'Mot de passe modifié'
                : 'Lien de récupération'}
            </Text>
            <Text
              accessibilityRole="alert"
              style={[
                styles.message,
                state.status === 'error' && styles.error,
              ]}
            >
              {state.status === 'success'
                ? state.message
                : state.status === 'error'
                  ? state.message
                  : 'Ce lien de récupération n’est pas valide.'}
            </Text>
            <Pressable
              style={[styles.button, returning && styles.disabled]}
              onPress={() => void returnToLogin()}
              disabled={returning}
            >
              {returning ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>Retour à la connexion</Text>
              )}
            </Pressable>
          </>
        )}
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
    padding: 18,
  },
  title: {
    color: '#24352B',
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 14,
  },
  message: {
    color: '#6B5B45',
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 18,
  },
  error: {
    color: '#D64541',
  },
  input: {
    backgroundColor: '#FAF3E8',
    borderWidth: 1,
    borderColor: '#E4CFA9',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
  },
  button: {
    backgroundColor: '#B45309',
    padding: 16,
    borderRadius: 13,
    alignItems: 'center',
  },
  disabled: { opacity: 0.6 },
  buttonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
});
