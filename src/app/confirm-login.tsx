import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';

// Échange le token_hash d'un magic link cross-site (Recettes
// Ensemble) contre une session Supabase normale. verifyOtp
// déclenche SIGNED_IN : le layout racine reprend le flux habituel
// (récupération du membre/famille) puis on rentre à l'accueil.
export default function ConfirmLoginScreen() {
  const { token_hash, type } = useLocalSearchParams<{
    token_hash?: string;
    type?: string;
  }>();
  const [error, setError] = useState<string | null>(null);
  const attempted = useRef(false);

  useEffect(() => {
    if (attempted.current) return;
    attempted.current = true;

    async function confirm() {
      if (!token_hash) {
        setError('Lien de connexion invalide.');
        return;
      }
      const { error: verifyError } = await supabase.auth.verifyOtp({
        token_hash,
        type: type === 'magiclink' ? 'magiclink' : 'email',
      });
      if (verifyError) {
        setError(
          'Ce lien de connexion a expiré ou a déjà été utilisé. ' +
            'Connecte-toi avec ton adresse e-mail et ton mot de passe.'
        );
        return;
      }
      router.replace('/');
    }

    void Promise.resolve().then(confirm);
  }, [token_hash, type]);

  return (
    <View style={styles.container}>
      {error ? (
        <>
          <Text style={styles.error}>{error}</Text>
          <Pressable onPress={() => router.replace('/')} style={styles.button}>
            <Text style={styles.buttonText}>Aller à la connexion</Text>
          </Pressable>
        </>
      ) : (
        <>
          <ActivityIndicator size="large" color="#57534E" />
          <Text style={styles.message}>Connexion en cours…</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
    gap: 16,
  },
  message: { color: '#78847B', fontSize: 15 },
  error: {
    color: '#D64541',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
    maxWidth: 420,
  },
  button: {
    backgroundColor: '#57534E',
    borderRadius: 11,
    padding: 12,
    paddingHorizontal: 24,
  },
  buttonText: { color: '#FFFFFF', fontWeight: '800' },
});
