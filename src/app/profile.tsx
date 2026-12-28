import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCurrentMember } from '@/contexts/UserContext';
import { showAppAlert } from '@/components/app-alert';
import { isReadOnlyMember } from '@/lib/member-access';
import { signOutCurrentSession } from '@/lib/auth-session';
import { showLogoutFeedback } from '@/lib/logout-feedback';
import { supabase } from '@/lib/supabase';
import { useEffect, useState } from 'react';

export default function ProfileScreen() {
  const { currentMember, setCurrentMember, authUserId } = useCurrentMember();
  const readOnly = isReadOnlyMember(currentMember);
  const [signingOut, setSigningOut] = useState(false);
  const [birthDate, setBirthDate] = useState('');
  const [birthMessage, setBirthMessage] = useState('');
  const [dailyKcal, setDailyKcal] = useState('');
  const [preferredUnit, setPreferredUnit] = useState<'kcal' | 'kj' | 'both'>('both');
  const [nutritionMessage, setNutritionMessage] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  useEffect(() => {
    let mounted = true;
    async function load() {
      const { data } = await supabase.from('family_members').select('birth_date').eq('id', currentMember?.id || '').maybeSingle();
      if (mounted && data?.birth_date) { const [y, m, d] = data.birth_date.split('-'); setBirthDate(d + '/' + m + '/' + y); }
const { data: nutrition } = await supabase.from('user_nutrition_settings').select('daily_kcal, preferred_unit').maybeSingle();
      if (mounted && nutrition) {
        setDailyKcal(nutrition.daily_kcal === null ? '' : String(nutrition.daily_kcal));
        if (nutrition.preferred_unit === 'kcal' || nutrition.preferred_unit === 'kj' || nutrition.preferred_unit === 'both') setPreferredUnit(nutrition.preferred_unit);
      }
    }
    if (currentMember?.id) void load();
    return () => { mounted = false; };
  }, [currentMember?.id]);
  async function saveBirthDate() {
    if (readOnly) return;
    const match = birthDate.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!match) { setBirthMessage('Format attendu : jour/mois/année, par exemple 05/03/1998.'); return; }
    const iso = match[3] + '-' + match[2] + '-' + match[1];
    const { error } = await supabase.rpc('set_my_birth_date', { p_birth_date: iso });
    setBirthMessage(error ? 'Enregistrement impossible, réessaie.' : 'Date de naissance enregistrée. Seule ta famille la verra, dans le calendrier.');
  }
async function saveNutritionSettings() {
    if (readOnly) return;
    if (!authUserId) { setNutritionMessage('Reconnecte-toi pour enregistrer.'); return; }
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
    setNutritionMessage(error ? 'Enregistrement impossible, réessaie.' : 'Besoin enregistré. Il reste privé, ta famille ne le voit pas.');
  }

  async function activerNotifications() {
    try {
      if (!authUserId) { setNotifMessage('Reconnecte-toi pour activer les notifications.'); return; }
      if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        setNotifMessage('Notifications non disponibles sur cet appareil. Sur iPhone, installe d abord le site sur ton ecran d accueil.');
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') { setNotifMessage('Notifications refusees. Tu peux les autoriser dans les reglages du navigateur.'); return; }
      const registration = await navigator.serviceWorker.register('/sw.js');
      // subscribe() exige un worker actif : ready résout quand le
      // Service Worker a fini de s'activer (évite le AbortError
      // « no active Service Worker » quand on souscrit trop tôt).
      await navigator.serviceWorker.ready;
      const clePublique = 'BFKr-7xWZqPXuR4TWPD6h_mqWz4oVX03Rlbcbin6KifMSj7cd2QF83OTpmsQFXagOGWr6LG9nLyFA04Au-pTD-A';
      const padding = '='.repeat((4 - (clePublique.length % 4)) % 4);
      const base64 = (clePublique + padding).replace(/-/g, '+').replace(/_/g, '/');
      const raw = window.atob(base64);
      const cle = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) cle[i] = raw.charCodeAt(i);
      const abonnement = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle });
      const json = abonnement.toJSON();
      const { error } = await supabase.from('push_subscriptions').upsert({
        user_id: authUserId,
        endpoint: json.endpoint,
        p256dh: json.keys?.p256dh,
        auth: json.keys?.auth,
        user_agent: navigator.userAgent,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'endpoint' });
      setNotifMessage(error ? 'Activation impossible, reessaie.' : 'Notifications activees sur cet appareil. Rappel dimanche 20 h et jeudi 10 h si tes reponses ne sont pas finies.');
    } catch (erreur) {
      setNotifMessage('Activation impossible : ' + (erreur instanceof Error ? erreur.name + ' ' + erreur.message : String(erreur)));
    }
  }  async function deleteAccount() {
    showAppAlert(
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
            } catch (error: any) {
              showAppAlert(
                'Suppression impossible',
                error.message || 'La fonction de suppression n’est pas encore configurée.'
              );
            }
          },
        },
      ]
    );
  }

  // Ouvre Recettes Ensemble avec une session déjà ouverte : la fonction
  // cross-login-link crée un magic link à usage unique pour ce compte.
  // Repli sur le site nu si la fonction n'est pas encore déployée.
  async function openRecettesEnsemble() {
    const fallback = 'https://recettesensemble.expo.app';
    try {
      const { data, error } = await supabase.functions.invoke(
        'cross-login-link',
        { body: {} }
      );
      const url =
        !error && typeof data?.url === 'string' ? data.url : null;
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
          <TextInput style={styles.input} value={birthDate} onChangeText={setBirthDate} placeholder='jj/mm/aaaa' placeholderTextColor='#9AA79D' keyboardType='numbers-and-punctuation' editable={!readOnly} />
          {!readOnly ? (
            <Pressable style={styles.saveButton} onPress={() => void saveBirthDate()}>
              <Text style={styles.saveText}>Enregistrer ma date de naissance</Text>
            </Pressable>
          ) : null}
          {birthMessage ? <Text style={styles.birthMessage}>{birthMessage}</Text> : null}
<Text style={styles.label}>Mon besoin journalier (privé, facultatif)</Text>
          <Text style={styles.hint}>Sert seulement à comparer les repas à ton besoin, en kcal et en kJ. Ta famille ne le voit pas. Repère indicatif, pas un avis médical.</Text>
          <TextInput style={styles.input} value={dailyKcal} onChangeText={setDailyKcal} placeholder='Ex. : 2200 kcal' placeholderTextColor='#9AA79D' keyboardType='number-pad' editable={!readOnly} />
          <View style={styles.unitRow}>
            {[{ id: 'both' as const, label: 'kcal et kJ' }, { id: 'kcal' as const, label: 'kcal seulement' }, { id: 'kj' as const, label: 'kJ seulement' }].map(item => (
              <Pressable key={item.id} accessibilityRole='button' accessibilityState={{ selected: preferredUnit === item.id }} onPress={() => !readOnly && setPreferredUnit(item.id)} style={[styles.unitChoice, preferredUnit === item.id && styles.unitChoiceSelected, readOnly && { opacity: 0.6 }]}>
                <Text style={[styles.unitText, preferredUnit === item.id && styles.unitTextSelected]}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
          {!readOnly ? (
            <Pressable style={styles.saveButton} onPress={() => void saveNutritionSettings()}>
              <Text style={styles.saveText}>Enregistrer mon besoin journalier</Text>
            </Pressable>
          ) : null}
          {nutritionMessage ? <Text style={styles.birthMessage}>{nutritionMessage}</Text> : null}
          <Text style={styles.label}>Notifications sur cet appareil</Text>
          <Text style={styles.hint}>Rappel dimanche 20 h et jeudi 10 h, seulement si tes 14 reponses ne sont pas finies. Sur iPhone, installe d abord le site sur ton ecran d accueil.</Text>
          <Pressable style={styles.saveButton} onPress={() => void activerNotifications()}>
            <Text style={styles.saveText}>Activer les notifications</Text>
          </Pressable>
          {notifMessage ? <Text style={styles.birthMessage}>{notifMessage}</Text> : null}

        <View style={styles.sisterCard}>
          <Text style={styles.sisterTitle}>🍽️ Recettes Ensemble</Text>
          <Text style={styles.sisterHint}>
            Le site compagnon pour tes recettes : catalogue personnel,
            favoris et recettes de la communauté. Même compte, même
            adresse e-mail et mot de passe.
          </Text>
          <Pressable
            style={styles.sisterButton}
            onPress={() => void openRecettesEnsemble()}
          >
            <Text style={styles.sisterButtonText}>Ouvrir Recettes Ensemble</Text>
          </Pressable>
        </View>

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
  container: { flex: 1, backgroundColor: 'transparent' },
  content: { padding: 22, paddingBottom: 40 },
  backButton: { alignSelf: 'flex-start', marginBottom: 10 },
  backText: { color: '#57534E', fontSize: 16, fontWeight: '700' },
  title: { color: '#24352B', fontSize: 28, fontWeight: '800' },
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
    color: '#24352B',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
  },
  identifier: { fontSize: 12 },
  input: { borderWidth: 1, borderColor: '#D8E2D8', borderRadius: 10, padding: 12, marginTop: 6, fontSize: 16, color: '#24352B' },
  saveButton: { backgroundColor: '#E8E4DE', padding: 12, borderRadius: 10, alignItems: 'center', marginTop: 10 },
  saveText: { color: '#57534E', fontWeight: '800' },
  birthMessage: { color: '#57534E', marginTop: 8, fontSize: 14 },
  hint: { color: '#78847B', fontSize: 12, lineHeight: 18, marginTop: 4 },
  unitRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 10 },
  unitChoice: { backgroundColor: '#F0EDE8', borderRadius: 18, paddingHorizontal: 11, paddingVertical: 8 },
  unitChoiceSelected: { backgroundColor: '#57534E' },
  unitText: { color: '#6B655C', fontSize: 12, fontWeight: '700' },
  unitTextSelected: { color: '#FFFFFF' },
  sisterCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#F5D3DF',
    padding: 16,
    marginTop: 16,
  },
  sisterTitle: { color: '#BE123C', fontSize: 16, fontWeight: '800' },
  sisterHint: { color: '#78847B', fontSize: 13, lineHeight: 19, marginTop: 6 },
  sisterButton: {
    backgroundColor: '#BE123C',
    padding: 14,
    borderRadius: 13,
    alignItems: 'center',
    marginTop: 12,
  },
  sisterButtonText: { color: '#FFFFFF', fontWeight: '800' },
  preferencesButton: {
    backgroundColor: '#57534E',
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
  logoutText: { color: '#D64541', fontWeight: '800' },
  deleteButton: {
    padding: 14,
    alignItems: 'center',
  },
  deleteText: { color: '#A43D35', fontWeight: '800' },
});