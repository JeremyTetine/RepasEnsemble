import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { getConfirmedUser } from '@/lib/auth-session';

export default function ConfirmEmailScreen() {
  const { confirmed } = useLocalSearchParams<{ confirmed?: string }>();
  const [status, setStatus] =
    useState<'checking' | 'confirmed' | 'pending' | 'error'>(
      confirmed === '1' ? 'confirmed' : 'checking'
    );

  useEffect(() => {
    let mounted = true;

    if (confirmed === '1') return;

    async function check() {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        const user = data.session
          ? await getConfirmedUser(supabase.auth, data.session.user.id)
          : null;
        if (mounted) setStatus(user ? 'confirmed' : 'pending');
      } catch {
        if (mounted) setStatus('error');
      }
    }

    void check();
    return () => {
      mounted = false;
    };
  }, [confirmed]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.card}>
        {status === 'checking' ? (
          <>
            <ActivityIndicator size="large" color="#B45309" />
            <Text style={styles.title}>Vérification en cours...</Text>
          </>
        ) : status === 'confirmed' ? (
          <>
            <Text style={styles.title}>E-mail confirmé</Text>
            <Text style={styles.message}>
              Ton adresse e-mail a été validée par Supabase.
            </Text>
            <Pressable
              style={styles.button}
              onPress={() => router.replace('/')}
            >
              <Text style={styles.buttonText}>Continuer</Text>
            </Pressable>
          </>
        ) : status === 'pending' ? (
          <>
            <Text style={styles.title}>Confirmation en attente</Text>
            <Text style={styles.message}>
              Ouvre le lien reçu par e-mail. La confirmation sera validée uniquement après validation par Supabase.
            </Text>
            <Pressable
              style={styles.button}
              onPress={() => router.replace('/')}
            >
              <Text style={styles.buttonText}>Retour à la connexion</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.title}>Vérification indisponible</Text>
            <Text style={styles.message}>
              Impossible de vérifier la confirmation auprès de Supabase. Vérifie ta connexion puis réessaie.
            </Text>
            <Pressable
              style={styles.button}
              onPress={() => router.replace('/')}
            >
              <Text style={styles.buttonText}>Retour à la connexion</Text>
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
    padding: 22,
  },
  title: {
    color: '#24352B',
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
  },
  message: {
    color: '#78847B',
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 18,
  },
  button: {
    backgroundColor: '#B45309',
    borderRadius: 13,
    padding: 16,
    alignItems: 'center',
  },
  buttonText: { color: '#FFFFFF', fontWeight: '800' },
});
