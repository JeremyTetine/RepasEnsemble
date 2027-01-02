import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { useLocalSearchParams } from 'expo-router';
import {
  deletePollResponse,
  getEventPoll,
  getRespondentId,
  getStoredName,
  savePollResponse,
  storeName,
  type PollEvent,
  type PollResponse,
} from '@/lib/event-poll';
import { showAppAlert } from '@/components/app-alert';

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

// Lot 2-B : `mine` (calculé serveur) prime ; repli transitoire sur
// respondent_id tant que l'étape 1 SQL n'est pas appliquée partout.
function isMyResponse(response: PollResponse, respondentId: string): boolean {
  if (typeof response.mine === 'boolean') return response.mine;
  return response.respondent_id === respondentId;
}

export default function PollTokenScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [event, setEvent] = useState<PollEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [respondentId, setRespondentId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [guestsDraft, setGuestsDraft] = useState<Record<string, string>>({});
  const [savingSlot, setSavingSlot] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const rid = await getRespondentId();
      const [poll, storedName] = await Promise.all([
        getEventPoll(token, rid),
        getStoredName(),
      ]);
      setRespondentId(rid);
      setName(storedName);
      if (!poll) {
        setNotFound(true);
        setEvent(null);
      } else {
        setEvent(poll);
        setGuestsDraft(
          Object.fromEntries(
            poll.responses
              .filter((r) => isMyResponse(r, rid))
              .map((r) => [r.slot_id, String(r.guests || '')])
          )
        );
      }
    } catch (e) {
      setLoadError(
        e instanceof Error ? e.message : 'Chargement impossible. Réessaie.'
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const myResponseBySlot = useMemo(() => {
    const map = new Map<string, PollResponse>();
    if (!event || !respondentId) return map;
    for (const r of event.responses) {
      if (isMyResponse(r, respondentId)) map.set(r.slot_id, r);
    }
    return map;
  }, [event, respondentId]);

  const recap = useMemo(() => {
    if (!event) return [];
    return event.slots.map((slot) => {
      const responses = event.responses.filter((r) => r.slot_id === slot.id);
      const present = responses.filter((r) => r.status === 'present');
      const absent = responses.filter((r) => r.status === 'absent');
      const totalPeople =
        responses.length + present.reduce((sum, r) => sum + (r.guests || 0), 0);
      return { slot, present, absent, totalPeople };
    });
  }, [event]);

  function myGuests(slotId: string): number {
    const draft = guestsDraft[slotId];
    if (draft === undefined) {
      return myResponseBySlot.get(slotId)?.guests ?? 0;
    }
    const n = parseInt(draft, 10);
    return Number.isNaN(n) ? 0 : Math.max(0, Math.min(50, n));
  }

  async function save(slotId: string, status: 'present' | 'absent') {
    if (!token || !respondentId || !event) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setActionError('Indique ton prénom en haut avant de répondre.');
      return;
    }
    setSavingSlot(slotId);
    setActionError(null);
    try {
      await storeName(trimmed);
      const result = await savePollResponse({
        token,
        slotId,
        respondentId,
        name: trimmed,
        status,
        guests: myGuests(slotId),
      });
      if (!result.ok) {
        setActionError(result.message ?? 'Enregistrement impossible.');
        return;
      }
      await load();
    } catch (e) {
      setActionError(
        e instanceof Error ? e.message : 'Enregistrement impossible. Réessaie.'
      );
    } finally {
      setSavingSlot(null);
    }
  }

  async function remove(slotId: string) {
    if (!token || !respondentId) return;
    setSavingSlot(slotId);
    setActionError(null);
    try {
      const result = await deletePollResponse({ token, slotId, respondentId });
      if (!result.ok) {
        setActionError(result.message ?? 'Suppression impossible.');
        return;
      }
      await load();
    } catch (e) {
      setActionError(
        e instanceof Error ? e.message : 'Suppression impossible. Réessaie.'
      );
    } finally {
      setSavingSlot(null);
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#B45309" />
          <Text style={styles.muted}>Chargement du sondage…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (notFound || !event) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <Text style={styles.title}>🔗 Lien invalide</Text>
          <Text style={styles.muted}>
            {loadError ??
              'Ce sondage n’existe pas ou le lien est incomplet. Demande le bon lien à l’organisateur.'}
          </Text>
          {loadError ? (
            <Pressable style={styles.retryButton} onPress={() => void load()}>
              <Text style={styles.retryText}>Réessayer</Text>
            </Pressable>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>{event.title}</Text>
        <Text style={styles.subtitle}>
          Dis ta présence pour chaque date. Tes réponses sont enregistrées
          automatiquement et tu peux les modifier ici.
        </Text>

        <View style={styles.card}>
          <Text style={styles.label}>Ton prénom</Text>
          <TextInput
            style={styles.input}
            placeholder="Ex. Marie"
            placeholderTextColor="#9CA3AF"
            value={name}
            onChangeText={setName}
            onEndEditing={() => void storeName(name.trim())}
            maxLength={40}
            autoCapitalize="words"
          />
          <Text style={styles.hint}>
            Ce prénom apparaît dans le récapitulatif partagé avec
            l’organisateur.
          </Text>
        </View>

        {actionError ? <Text style={styles.error}>{actionError}</Text> : null}

        {event.slots.map((slot) => {
          const mine = myResponseBySlot.get(slot.id);
          const date = formatDate(slot.event_date);
          const saving = savingSlot === slot.id;
          return (
            <View
              key={slot.id}
              style={[styles.card, mine && styles.cardMine]}
            >
              <Text style={styles.slotLabel}>{slot.label}</Text>
              {date ? <Text style={styles.slotDate}>{date}</Text> : null}

              <View style={styles.chipsRow}>
                <Pressable
                  style={[
                    styles.chip,
                    mine?.status === 'present' && styles.chipPresent,
                  ]}
                  onPress={() => void save(slot.id, 'present')}
                  disabled={saving || !respondentId}
                >
                  {saving && mine?.status === 'present' ? (
                    <ActivityIndicator size="small" color="#15803D" />
                  ) : (
                    <Text
                      style={[
                        styles.chipText,
                        mine?.status === 'present' && styles.chipTextOn,
                      ]}
                    >
                      ✅ Présent
                    </Text>
                  )}
                </Pressable>
                <Pressable
                  style={[
                    styles.chip,
                    mine?.status === 'absent' && styles.chipAbsent,
                  ]}
                  onPress={() => void save(slot.id, 'absent')}
                  disabled={saving || !respondentId}
                >
                  {saving && mine?.status === 'absent' ? (
                    <ActivityIndicator size="small" color="#B91C1C" />
                  ) : (
                    <Text
                      style={[
                        styles.chipText,
                        mine?.status === 'absent' && styles.chipTextOn,
                      ]}
                    >
                      ❌ Absent
                    </Text>
                  )}
                </Pressable>
              </View>

              <View style={styles.guestsRow}>
                <Text style={styles.guestsLabel}>Invités en plus :</Text>
                <TextInput
                  style={styles.guestsInput}
                  keyboardType="number-pad"
                  value={
                    guestsDraft[slot.id] ??
                    (mine?.guests ? String(mine.guests) : '')
                  }
                  onChangeText={(v) =>
                    setGuestsDraft((prev) => ({ ...prev, [slot.id]: v }))
                  }
                  onEndEditing={() => {
                    if (mine) void save(slot.id, mine.status);
                  }}
                  placeholder="0"
                  maxLength={2}
                />
              </View>

              {mine ? (
                <View style={styles.mineRow}>
                  <Text style={styles.mineText}>
                    Ta réponse : {mine.status === 'present' ? 'présent' : 'absent'}
                    {mine.guests > 0 ? ` + ${mine.guests} invité(s)` : ''}
                  </Text>
                  <Pressable
                    onPress={() => {
                      setGuestsDraft((prev) => {
                        const next = { ...prev };
                        delete next[slot.id];
                        return next;
                      });
                      showAppAlert(
                        'Retirer ta réponse ?',
                        'Ta présence sur ce créneau sera supprimée.',
                        [
                          { text: 'Annuler', style: 'cancel' },
                          {
                            text: 'Retirer',
                            style: 'destructive',
                            onPress: () => void remove(slot.id),
                          },
                        ]
                      );
                    }}
                    disabled={saving}
                  >
                    <Text style={styles.removeText}>Retirer</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          );
        })}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>📋 Qui est là ?</Text>
          {event.responses.length === 0 ? (
            <Text style={styles.muted}>
              Personne n’a encore répondu. Partage le lien pour commencer !
            </Text>
          ) : (
            recap.map(({ slot, present, absent, totalPeople }) => (
              <View key={slot.id} style={styles.recapSlot}>
                <Text style={styles.recapSlotTitle}>{slot.label}</Text>
                <Text style={styles.recapLine}>
                  ✅ {present.length === 0
                    ? 'personne'
                    : present
                        .map(
                          (r) =>
                            `${r.name}${r.guests > 0 ? ` +${r.guests}` : ''}`
                        )
                        .join(', ')}
                </Text>
                {absent.length > 0 ? (
                  <Text style={styles.recapLineMuted}>
                    ❌ {absent.map((r) => r.name).join(', ')}
                  </Text>
                ) : null}
                <Text style={styles.recapTotal}>
                  Total : {totalPeople} personne{totalPeople > 1 ? 's' : ''}
                </Text>
              </View>
            ))
          )}
        </View>

        <Text style={styles.footer}>
          Ce sondage est public : toute personne ayant le lien peut répondre.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  content: { padding: 16, paddingBottom: 48, gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  title: { fontSize: 22, fontWeight: '800', color: '#431407' },
  subtitle: { fontSize: 14, color: '#7C2D12', marginBottom: 4 },
  muted: { fontSize: 13, color: '#78716C' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: '#FED7AA',
  },
  cardMine: { borderColor: '#86EFAC', backgroundColor: '#F0FDF4' },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#431407' },
  label: { fontSize: 13, fontWeight: '600', color: '#431407' },
  hint: { fontSize: 12, color: '#78716C' },
  input: {
    borderWidth: 1,
    borderColor: '#FED7AA',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#1F2937',
    backgroundColor: '#FFFBEB',
  },
  slotLabel: { fontSize: 16, fontWeight: '700', color: '#431407' },
  slotDate: { fontSize: 13, color: '#B45309', textTransform: 'capitalize' },
  chipsRow: { flexDirection: 'row', gap: 10 },
  chip: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#FED7AA',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: '#FFFBEB',
  },
  chipPresent: { backgroundColor: '#DCFCE7', borderColor: '#86EFAC' },
  chipAbsent: { backgroundColor: '#FEE2E2', borderColor: '#FCA5A5' },
  chipText: { fontSize: 14, fontWeight: '600', color: '#78716C' },
  chipTextOn: { color: '#1F2937' },
  guestsRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  guestsLabel: { fontSize: 13, color: '#7C2D12', flex: 1 },
  guestsInput: {
    width: 64,
    borderWidth: 1,
    borderColor: '#FED7AA',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 14,
    textAlign: 'center',
    color: '#1F2937',
    backgroundColor: '#FFFBEB',
  },
  mineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#FDE68A',
    paddingTop: 8,
  },
  mineText: { fontSize: 12, color: '#166534', flex: 1 },
  removeText: { fontSize: 13, color: '#B91C1C', fontWeight: '600' },
  recapSlot: {
    borderTopWidth: 1,
    borderTopColor: '#FED7AA',
    paddingTop: 8,
    gap: 2,
  },
  recapSlotTitle: { fontSize: 14, fontWeight: '700', color: '#431407' },
  recapLine: { fontSize: 13, color: '#166534' },
  recapLineMuted: { fontSize: 13, color: '#B91C1C' },
  recapTotal: { fontSize: 13, fontWeight: '700', color: '#431407' },
  error: { color: '#B91C1C', fontSize: 13, fontWeight: '600' },
  footer: { fontSize: 12, color: '#78716C', textAlign: 'center', marginTop: 4 },
  retryButton: {
    marginTop: 8,
    backgroundColor: '#B45309',
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  retryText: { color: '#FFFFFF', fontWeight: '700' },
});
