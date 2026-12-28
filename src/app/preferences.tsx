import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { useCurrentMember } from '@/contexts/UserContext';
import { isReadOnlyMember } from '@/lib/member-access';
import { showAppAlert } from '@/components/app-alert';
import { supabase } from '@/lib/supabase';

function splitValues(value: string) {
  return value
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
}

export default function PreferencesScreen() {
  const { currentMember } = useCurrentMember();
  const readOnly = isReadOnlyMember(currentMember);
  const [preferences, setPreferences] = useState('');
  const [allergies, setAllergies] = useState('');
  const [dislikes, setDislikes] = useState('');
  const [restrictions, setRestrictions] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [migrationUnavailable, setMigrationUnavailable] = useState(false);

  useEffect(() => {
    async function load() {
      if (!currentMember?.familyId || !currentMember.id) {
        setLoading(false);
        return;
      }

      try {
        const { data, error } = await supabase
          .from('food_preferences')
          .select('preferences, allergies, dislikes, restrictions, notes')
          .eq('family_id', currentMember.familyId)
          .eq('member_id', currentMember.id)
          .maybeSingle();

        if (error) throw error;
        setPreferences((data?.preferences || []).join(', '));
        setAllergies((data?.allergies || []).join(', '));
        setDislikes((data?.dislikes || []).join(', '));
        setRestrictions((data?.restrictions || []).join(', '));
        setNotes(data?.notes || '');
      } catch (error: any) {
        if (error.code === 'PGRST205') {
          setMigrationUnavailable(true);
        } else {
          showAppAlert(
            'Préférences indisponibles',
            error.message || 'Impossible de charger les préférences.'
          );
        }
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, [currentMember?.familyId, currentMember?.id]);

  async function save() {
    if (readOnly) return;
    if (!currentMember?.familyId || !currentMember.id) return;

    setSaving(true);
    try {
      const { error } = await supabase
        .from('food_preferences')
        .upsert(
          {
            family_id: currentMember.familyId,
            member_id: currentMember.id,
            preferences: splitValues(preferences),
            allergies: splitValues(allergies),
            dislikes: splitValues(dislikes),
            restrictions: splitValues(restrictions),
            notes: notes.trim() || null,
          },
          { onConflict: 'family_id,member_id' }
        );

      if (error) throw error;
      showAppAlert('Préférences enregistrées', 'Tes préférences sont synchronisées.');
    } catch (error: any) {
      showAppAlert(
        'Sauvegarde impossible',
        error.message || 'Vérifie que la migration des préférences est appliquée.'
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color="#57534E" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>‹ Retour</Text>
        </Pressable>
        <Text style={styles.title}>Préférences alimentaires</Text>
        <Image
          source={require('@/assets/images/food/preferences.jpg')}
          style={styles.banner}
          contentFit="cover"
          transition={180}
        />
        <Text style={styles.subtitle}>
          Sépare chaque élément par une virgule.
        </Text>

        {migrationUnavailable ? (
          <View style={styles.card}>
            <Text style={styles.unavailableTitle}>
              Préférences non disponibles
            </Text>
            <Text style={styles.unavailableMessage}>
              La table Supabase « food_preferences » n’existe pas encore dans le projet configuré. La migration préparée doit être vérifiée puis appliquée avant de pouvoir enregistrer ces informations.
            </Text>
          </View>
        ) : (
        <View style={styles.card}>
          {readOnly ? (
            <Text style={styles.readOnlyNotice}>
              Consultation seule — ton accès est en lecture seule
            </Text>
          ) : null}
          <Text style={styles.label}>Préférences</Text>
          <TextInput
            style={styles.input}
            value={preferences}
            onChangeText={setPreferences}
            placeholder="Exemple : légumes, poisson"
            editable={!readOnly}
          />

          <Text style={styles.label}>Allergies</Text>
          <TextInput
            style={styles.input}
            value={allergies}
            onChangeText={setAllergies}
            placeholder="Exemple : arachides"
            editable={!readOnly}
          />

          <Text style={styles.label}>Aliments évités</Text>
          <TextInput
            style={styles.input}
            value={dislikes}
            onChangeText={setDislikes}
            placeholder="Exemple : champignons"
            editable={!readOnly}
          />

          <Text style={styles.label}>Restrictions alimentaires</Text>
          <TextInput
            style={styles.input}
            value={restrictions}
            onChangeText={setRestrictions}
            placeholder="Exemple : végétarien, halal"
            editable={!readOnly}
          />

          <Text style={styles.label}>Notes</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            value={notes}
            onChangeText={setNotes}
            placeholder="Informations utiles"
            multiline
            textAlignVertical="top"
            editable={!readOnly}
          />

          {!readOnly ? (
            <Pressable
              style={[styles.saveButton, saving && styles.disabled]}
              onPress={save}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.saveText}>Enregistrer</Text>
              )}
            </Pressable>
          ) : null}
        </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 22, paddingBottom: 40 },
  backButton: { alignSelf: 'flex-start', marginBottom: 10 },
  backText: { color: '#57534E', fontSize: 16, fontWeight: '700' },
  title: { color: '#24352B', fontSize: 28, fontWeight: '800' },
  banner: {
    width: '100%',
    height: 140,
    borderRadius: 16,
    marginTop: 14,
    marginBottom: 18,
  },
  subtitle: { color: '#78847B', marginTop: 8, marginBottom: 20 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#EFECE7',
  },
  label: {
    color: '#6B655C',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#EDE9E3',
    borderWidth: 1,
    borderColor: '#E8E4DE',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    color: '#24352B',
  },
  textArea: { minHeight: 100 },
  readOnlyNotice: {
    color: '#6B655C',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 14,
  },
  saveButton: {
    backgroundColor: '#57534E',
    padding: 16,
    borderRadius: 13,
    alignItems: 'center',
  },
  disabled: { opacity: 0.6 },
  saveText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
  unavailableTitle: {
    color: '#24352B',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 10,
  },
  unavailableMessage: {
    color: '#68766E',
    fontSize: 14,
    lineHeight: 21,
  },
});
