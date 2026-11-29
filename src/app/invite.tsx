import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useCurrentMember } from '@/contexts/UserContext';
import { supabase } from '@/lib/supabase';
import { registerPushToken } from '@/lib/notifications';
import { Image } from 'expo-image';
import { authStorage } from '@/lib/auth-storage';

export default function InviteScreen() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const { authUserId, setCurrentMember } = useCurrentMember();
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    if (!token) {
      Alert.alert('Invitation invalide', 'Ce lien ne contient aucun code.');
      return;
    }
    if (!authUserId && typeof token === 'string') {
      void authStorage.setItem('@repas_pending_invitation', token);
    }
  }, [authUserId, token]);

  async function acceptInvitation() {
    if (!token || typeof token !== 'string') return;
    if (!authUserId) {
      router.replace('/');
      return;
    }

    setAccepting(true);
    try {
      const { data: familyId, error } = await supabase.rpc(
        'accept_family_invitation',
        { p_token: token }
      );

      if (error) throw error;
      if (!familyId) throw new Error('Invitation non acceptée.');

      const { data: member, error: memberError } = await supabase
        .from('family_members')
        .select('id, name, role, family_id')
        .eq('auth_user_id', authUserId)
        .maybeSingle();

      if (memberError) throw memberError;
      if (!member) throw new Error('Membre introuvable après l’invitation.');

      setCurrentMember({
        id: member.id,
        name: member.name,
        role: member.role === 'admin' ? 'admin' : 'member',
        familyId: member.family_id,
      });
      try {
        await registerPushToken(member.family_id, member.id);
      } catch {
        // Push registration remains optional until infrastructure is configured.
      }
      Alert.alert('Bienvenue', 'Tu as rejoint la famille.');
      router.replace('/');
    } catch (error: any) {
      Alert.alert(
        'Invitation impossible',
        error.message || 'Le lien est invalide, expiré ou déjà utilisé.'
      );
    } finally {
      setAccepting(false);
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.card}>
        <Image
          source={require('@/assets/images/food/family-table.jpg')}
          style={styles.banner}
          contentFit="cover"
          transition={180}
        />
        <Text style={styles.title}>Invitation familiale</Text>
        <Text style={styles.subtitle}>
          Utilise ce lien uniquement si tu as été invité.
        </Text>
        <Pressable
          style={[styles.button, accepting && styles.disabled]}
          onPress={acceptInvitation}
          disabled={accepting || !token}
        >
          {accepting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.buttonText}>Rejoindre la famille</Text>
          )}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F8F4',
    padding: 22,
    justifyContent: 'center',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 22,
  },
  title: { color: '#263D32', fontSize: 26, fontWeight: '800' },
  banner: {
    width: '100%',
    height: 150,
    borderRadius: 16,
    marginBottom: 16,
  },
  subtitle: { color: '#78847B', marginTop: 8, marginBottom: 20 },
  button: {
    backgroundColor: '#315B45',
    padding: 16,
    borderRadius: 13,
    alignItems: 'center',
  },
  disabled: { opacity: 0.6 },
  buttonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
});
