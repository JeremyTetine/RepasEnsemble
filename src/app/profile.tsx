import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCurrentMember } from '@/contexts/UserContext';
import { signOutCurrentSession } from '@/lib/auth-session';
import { showLogoutFeedback } from '@/lib/logout-feedback';
import { supabase } from '@/lib/supabase';
import { useEffect, useState } from 'react';

export default function ProfileScreen() {
  const { currentMember, setCurrentMember } = useCurrentMember();
  const [signingOut, setSigningOut] = useState(false);
  const [birthDate, setBirthDate] = useState('');
  const [birthMessage, setBirthMessage] = useState('');
  useEffect(() => {
    let mounted = true;
    async function load() {
      const { data } = await supabase.from('family_members').select('birth_date').eq('id', currentMember?.id || '').maybeSingle();
      if (mounted && data?.birth_date) { const [y, m, d] = data.birth_date.split('-'); setBirthDate(d + '/' + m + '/' + y); }
    }
    if (currentMember?.id) void load();
    return () => { mounted = false; };
  }, [currentMember?.id]);
  async function saveBirthDate() {
    const match = birthDate.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!match) { setBirthMessage('Format attendu : jour/mois/année, par exemple 05/03/1998.'); return; }
    const iso = match[3] + '-' + match[2] + '-' + match[1];
    const { error } = await supabase.rpc('set_my_birth_date', { p_birth_date: iso });
    setBirthMessage(error ? 'Enregistrement impossible, réessaie.' : 'Date de naissance enregistrée. Seule ta famille la verra, dans le calendrier.');
  }

  async function deleteAccount() {
    Alert.alert(
      'Supprimer définitivement ton compte ?',
      'Cette action retire ton accès et ton membre actuel.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: async () => {
            const { data: session } = await supabase.auth.getSession();
            if (!session.session) {
              Alert.alert('Session requise', 'Reconnecte-toi.');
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
            } catch (error: any) {
              Alert.alert(
                'Suppression impossible',
                error.message || 'La fonction de suppression n’est pas encore configurée.'
              );
            }
          },
        },
      ]
    );
  }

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

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>‹ Retour</Text>
        </Pressable>

        <Text style={styles.title}>Mon profil</Text>
        <Image
          source={require('@/assets/images/food/family-table.jpg')}
          style={styles.banner}
          contentFit="cover"
          transition={180}
        />

        <View style={styles.card}>
          <Text style={styles.label}>Prénom</Text>
          <Text style={styles.value}>{currentMember?.name || 'Non renseigné'}</Text>

          <Text style={styles.label}>Rôle</Text>
          <Text style={styles.value}>
            {currentMember?.role === 'admin'
              ? 'Administrateur'
              : 'Membre'}
          </Text>

          <Text style={styles.label}>Identifiant membre</Text>
          <Text style={[styles.value, styles.identifier]}>
            {currentMember?.id || 'Non renseigné'}
          </Text>
        </View>
          <Text style={styles.label}>Date de naissance (visible par ta famille)</Text>
          <TextInput style={styles.input} value={birthDate} onChangeText={setBirthDate} placeholder='jj/mm/aaaa' placeholderTextColor='#9AA79D' keyboardType='numbers-and-punctuation' />
          <Pressable style={styles.saveButton} onPress={() => void saveBirthDate()}>
            <Text style={styles.saveText}>Enregistrer ma date de naissance</Text>
          </Pressable>
          {birthMessage ? <Text style={styles.birthMessage}>{birthMessage}</Text> : null}

        <Pressable
          style={styles.preferencesButton}
          onPress={() => router.push('/preferences')}
        >
          <Text style={styles.preferencesText}>Préférences alimentaires</Text>
        </Pressable>

        <Pressable
          style={styles.logoutButton}
          onPress={() => void logout()}
          disabled={signingOut}
        >
          <Text style={styles.logoutText}>
            {signingOut ? 'Déconnexion...' : 'Se déconnecter'}
          </Text>
        </Pressable>
        <Pressable style={styles.deleteButton} onPress={deleteAccount}>
          <Text style={styles.deleteText}>Supprimer mon compte</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F8F4' },
  content: { padding: 22, paddingBottom: 40 },
  backButton: { alignSelf: 'flex-start', marginBottom: 10 },
  backText: { color: '#315B45', fontSize: 16, fontWeight: '700' },
  title: { color: '#263D32', fontSize: 28, fontWeight: '800' },
  banner: {
    width: '100%',
    height: 150,
    borderRadius: 16,
    marginTop: 14,
    marginBottom: 18,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
  },
  label: {
    color: '#78847B',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 8,
  },
  value: {
    color: '#263D32',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
  },
  identifier: { fontSize: 12 },
  input: { borderWidth: 1, borderColor: '#D8E2D8', borderRadius: 10, padding: 12, marginTop: 6, fontSize: 16, color: '#263D32' },
  saveButton: { backgroundColor: '#E9EFE9', padding: 12, borderRadius: 10, alignItems: 'center', marginTop: 10 },
  saveText: { color: '#315B45', fontWeight: '800' },
  birthMessage: { color: '#315B45', marginTop: 8, fontSize: 14 },
  preferencesButton: {
    backgroundColor: '#315B45',
    padding: 16,
    borderRadius: 13,
    alignItems: 'center',
    marginTop: 16,
  },
  preferencesText: { color: '#FFFFFF', fontWeight: '800' },
  logoutButton: {
    backgroundColor: '#F7EAE8',
    padding: 16,
    borderRadius: 13,
    alignItems: 'center',
    marginTop: 10,
  },
  logoutText: { color: '#B45D54', fontWeight: '800' },
  deleteButton: {
    padding: 14,
    alignItems: 'center',
  },
  deleteText: { color: '#A43D35', fontWeight: '800' },
});