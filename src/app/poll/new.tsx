import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import {
  createEventPoll,
  newPollToken,
  type PollSlotInput,
} from '@/lib/event-poll';
import { showAppAlert } from '@/components/app-alert';

interface SlotDraft {
  key: string;
  label: string;
  eventDate: string;
}

function newSlotDraft(): SlotDraft {
  return {
    key: Math.random().toString(36).slice(2),
    label: '',
    eventDate: '',
  };
}

function pollUrl(token: string): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/poll?token=${token}`;
  }
  return `/poll?token=${token}`;
}

export default function PollNewScreen() {
  const [title, setTitle] = useState('');
  const [slots, setSlots] = useState<SlotDraft[]>([
    newSlotDraft(),
    newSlotDraft(),
  ]);
  const [creating, setCreating] = useState(false);
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canCreate = useMemo(
    () =>
      title.trim().length >= 2 &&
      slots.length >= 1 &&
      slots.every((s) => s.label.trim().length >= 1) &&
      !creating,
    [title, slots, creating]
  );

  function updateSlot(key: string, patch: Partial<SlotDraft>) {
    setSlots((prev) =>
      prev.map((s) => (s.key === key ? { ...s, ...patch } : s))
    );
  }

  function removeSlot(key: string) {
    setSlots((prev) => (prev.length > 1 ? prev.filter((s) => s.key !== key) : prev));
  }

  async function create() {
    if (!canCreate) return;
    setCreating(true);
    setError(null);
    try {
      const token = newPollToken();
      const payload: PollSlotInput[] = slots.map((s) => ({
        label: s.label.trim(),
        eventDate: /^\d{4}-\d{2}-\d{2}$/.test(s.eventDate.trim())
          ? s.eventDate.trim()
          : null,
      }));
      await createEventPoll(token, title.trim(), payload);
      setCreatedUrl(pollUrl(token));
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Création impossible. Réessaie.'
      );
    } finally {
      setCreating(false);
    }
  }

  async function share() {
    if (!createdUrl) return;
    const message = `Rejoins mon sondage « ${title.trim()} » : ${createdUrl}`;
    if (Platform.OS === 'web') {
      try {
        await navigator.share({ title: title.trim(), text: message, url: createdUrl });
        return;
      } catch {
        // Annulé ou non supporté : on copie le lien.
      }
    }
    try {
      await Share.share({ message });
    } catch {
      // L'utilisateur a annulé.
    }
  }

  async function copyLink() {
    if (!createdUrl) return;
    await Clipboard.setStringAsync(createdUrl);
    showAppAlert('Lien copié', 'Le lien du sondage est dans le presse-papiers.');
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>📊 Sondage express</Text>
        <Text style={styles.subtitle}>
          Crée un événement, partage le lien : chacun répond présent ou absent
          par date, sans compte.
        </Text>

        {createdUrl ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>✅ Sondage créé !</Text>
            <Text style={styles.cardBody}>
              Envoie ce lien à tes invités. Ils pourront répondre depuis leur
              téléphone, sans installer ni créer de compte.
            </Text>
            <Text selectable style={styles.linkText}>
              {createdUrl}
            </Text>
            <Pressable style={styles.primaryButton} onPress={() => void share()}>
              <Text style={styles.primaryButtonText}>📤 Partager le lien</Text>
            </Pressable>
            <Pressable style={styles.secondaryButton} onPress={() => void copyLink()}>
              <Text style={styles.secondaryButtonText}>📋 Copier le lien</Text>
            </Pressable>
            <Pressable
              style={styles.ghostButton}
              onPress={() =>
                router.push(
                  `/poll?token=${createdUrl.split('token=')[1]}` as never
                )
              }
            >
              <Text style={styles.ghostButtonText}>👁️ Voir le sondage</Text>
            </Pressable>
            <Pressable
              style={styles.ghostButton}
              onPress={() => {
                setCreatedUrl(null);
                setTitle('');
                setSlots([newSlotDraft(), newSlotDraft()]);
              }}
            >
              <Text style={styles.ghostButtonText}>➕ Créer un autre sondage</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.card}>
              <Text style={styles.label}>Titre de l’événement</Text>
              <TextInput
                style={styles.input}
                placeholder="Ex. Dîner de famille du dimanche"
                placeholderTextColor="#9CA3AF"
                value={title}
                onChangeText={setTitle}
                maxLength={120}
              />
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Dates ou repas</Text>
              {slots.map((slot, index) => (
                <View key={slot.key} style={styles.slotRow}>
                  <View style={styles.slotFields}>
                    <TextInput
                      style={styles.input}
                      placeholder={`Créneau ${index + 1} — ex. Dîner`}
                      placeholderTextColor="#9CA3AF"
                      value={slot.label}
                      onChangeText={(v) => updateSlot(slot.key, { label: v })}
                      maxLength={120}
                    />
                    <TextInput
                      style={[styles.input, styles.dateInput]}
                      placeholder="Date (AAAA-MM-JJ, optionnel)"
                      placeholderTextColor="#9CA3AF"
                      value={slot.eventDate}
                      onChangeText={(v) => updateSlot(slot.key, { eventDate: v })}
                      autoCapitalize="none"
                      maxLength={10}
                    />
                  </View>
                  {slots.length > 1 ? (
                    <Pressable
                      onPress={() => removeSlot(slot.key)}
                      accessibilityLabel="Retirer ce créneau"
                      style={styles.removeSlot}
                    >
                      <Text style={styles.removeSlotText}>✕</Text>
                    </Pressable>
                  ) : null}
                </View>
              ))}
              <Pressable
                style={styles.addSlot}
                onPress={() => setSlots((prev) => [...prev, newSlotDraft()])}
              >
                <Text style={styles.addSlotText}>➕ Ajouter une date</Text>
              </Pressable>
            </View>

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <Pressable
              style={[styles.primaryButton, !canCreate && styles.disabledButton]}
              onPress={() => void create()}
              disabled={!canCreate}
            >
              {creating ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>Créer le sondage</Text>
              )}
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  content: { padding: 16, paddingBottom: 48, gap: 12 },
  title: { fontSize: 22, fontWeight: '800', color: '#431407' },
  subtitle: { fontSize: 14, color: '#7C2D12', marginBottom: 4 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: '#FED7AA',
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#431407' },
  cardBody: { fontSize: 13, color: '#7C2D12' },
  label: { fontSize: 13, fontWeight: '600', color: '#431407' },
  input: {
    borderWidth: 1,
    borderColor: '#FED7AA',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#1F2937',
    backgroundColor: '#FFFBEB',
  },
  dateInput: { marginTop: 8 },
  slotRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  slotFields: { flex: 1 },
  removeSlot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  removeSlotText: { color: '#B91C1C', fontWeight: '700' },
  addSlot: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#FDBA74',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  addSlotText: { color: '#B45309', fontWeight: '600', fontSize: 14 },
  linkText: {
    fontSize: 13,
    color: '#1D4ED8',
    backgroundColor: '#EFF6FF',
    borderRadius: 8,
    padding: 10,
  },
  primaryButton: {
    backgroundColor: '#B45309',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryButtonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  secondaryButton: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FDBA74',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryButtonText: { color: '#B45309', fontWeight: '700', fontSize: 14 },
  ghostButton: { alignItems: 'center', paddingVertical: 8 },
  ghostButtonText: { color: '#7C2D12', fontWeight: '600', fontSize: 14 },
  disabledButton: { opacity: 0.5 },
  error: { color: '#B91C1C', fontSize: 13, fontWeight: '600' },
});
