import { useCallback, useEffect, useState } from 'react';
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
import { router } from 'expo-router';
import { useCurrentMember } from '@/contexts/UserContext';
import { isReadOnlyMember } from '@/lib/member-access';
import {
  buildMealHistory,
  formatWeekRange,
  getHistoryDayLabel,
  getWeekEndKey,
  HistoryMenuRow,
  HistoryResponseRow,
  HistoryWeek,
} from '@/lib/history';
import { getParisWeek } from '@/lib/week';
import { buildHistoryCsv, buildHistoryPrintHtml } from '@/lib/history-export';
import { supabase } from '@/lib/supabase';

const DAY_INDEXES = [0, 1, 2, 3, 4, 5, 6];
const MEAL_COLUMNS = [
  { id: 'lunch', label: 'Déjeuner' },
  { id: 'dinner', label: 'Dîner' },
];

function plural(count: number, singular: string, pluralForm: string) {
  return count > 1 ? pluralForm : singular;
}
type UpcomingMeal = {
  dish: string;
  people: number;
  names: string[];
};

type UpcomingWeek = {
  weekStart: string;
  label: string;
  meals: Record<string, UpcomingMeal>;
};

function addDaysKey(weekStart: string, days: number) {
  const date = new Date(`${weekStart}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
type MealNote = {
  id: string | null;
  rating: number | null;
  notes: string;
};

export default function HistoryScreen() {
  const { currentMember, authUserId } = useCurrentMember();
  const familyId = currentMember?.familyId;
  const admin = currentMember?.role === 'admin';
  const readOnly = isReadOnlyMember(currentMember);
  const [weeks, setWeeks] = useState<HistoryWeek[]>([]);
  const [upcoming, setUpcoming] = useState<UpcomingWeek[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openWeeks, setOpenWeeks] = useState<Record<string, boolean>>({});
  const [mealNotes, setMealNotes] = useState<Record<string, MealNote>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [openNoteKey, setOpenNoteKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const isWeekOpen = (weekStart: string) =>
    openWeeks[weekStart] ?? weekStart === currentWeekStart;
  const toggleWeek = (weekStart: string) =>
    setOpenWeeks(previous => ({
      ...previous,
      [weekStart]: !(previous[weekStart] ?? weekStart === currentWeekStart),
    }));

  const currentWeekStart = getParisWeek(new Date()).startKey;

  const load = useCallback(async () => {
    if (!familyId) return;
    setLoading(true);
    try {
      const nextWeekStart = addDaysKey(currentWeekStart, 7);
      const [responsesResult, menusResult, upcomingResponses, upcomingMenus, membersResult, historyNotesResult] =
        await Promise.all([
          supabase
            .from('meal_responses')
            .select('week_start, day_index, meal_id, status, guests')
            .eq('family_id', familyId)
            .lt('week_start', currentWeekStart)
            .order('week_start', { ascending: false })
            .limit(1000),
          supabase
            .from('weekly_menus')
            .select('week_start, day_index, meal_id, dish')
            .eq('family_id', familyId)
            .lt('week_start', currentWeekStart)
            .order('week_start', { ascending: false })
            .limit(1000),
          supabase
            .from('meal_responses')
            .select('member_id, week_start, day_index, meal_id, status, guests')
            .eq('family_id', familyId)
            .gte('week_start', currentWeekStart)
            .order('week_start', { ascending: true })
            .limit(1000),
          supabase
            .from('weekly_menus')
            .select('week_start, day_index, meal_id, dish')
            .eq('family_id', familyId)
            .gte('week_start', currentWeekStart)
            .order('week_start', { ascending: true })
            .limit(1000),
          supabase
            .from('family_members')
            .select('id, name')
            .eq('family_id', familyId),
          supabase
            .from('meal_history')
            .select('id, meal_date, meal_id, rating, notes')
            .eq('family_id', familyId)
            .order('meal_date', { ascending: false })
            .limit(2000),
        ]);

      const queryError =
        responsesResult.error ||
        menusResult.error ||
        upcomingResponses.error ||
        upcomingMenus.error ||
        membersResult.error ||
        historyNotesResult.error;
      if (queryError) throw queryError;

      setError(null);
      setWeeks(
        buildMealHistory(
          (responsesResult.data || []) as HistoryResponseRow[],
          (menusResult.data || []) as HistoryMenuRow[],
          currentWeekStart
        )
      );

      const memberNames = new Map(
        (membersResult.data || []).map(member => [member.id, member.name])
      );
      const buildUpcoming = (weekStart: string, label: string): UpcomingWeek => {
        const meals: Record<string, UpcomingMeal> = {};
        for (const menu of upcomingMenus.data || []) {
          if (menu.week_start !== weekStart || !menu.dish?.trim()) continue;
          const key = `${menu.day_index}-${menu.meal_id}`;
          meals[key] = meals[key] || { dish: '', people: 0, names: [] };
          meals[key].dish = menu.dish.trim();
        }
        for (const response of upcomingResponses.data || []) {
          if (response.week_start !== weekStart || response.status !== 'present') continue;
          const key = `${response.day_index}-${response.meal_id}`;
          meals[key] = meals[key] || { dish: '', people: 0, names: [] };
          const guests = Math.max(0, Math.trunc(response.guests || 0));
          meals[key].people += 1 + guests;
          const name = memberNames.get(response.member_id) || 'Membre';
          meals[key].names.push(guests > 0 ? `${name} +${guests}` : name);
        }
        return { weekStart, label, meals };
      };
      const upcomingStarts = Array.from(
        new Set([
          currentWeekStart,
          nextWeekStart,
          ...(upcomingResponses.data || []).map(response => response.week_start),
          ...(upcomingMenus.data || []).map(menu => menu.week_start),
        ])
      ).sort();
      const notes: Record<string, MealNote> = {};
      for (const row of historyNotesResult.data || []) {
        notes[`${row.meal_date}-${row.meal_id}`] = {
          id: row.id,
          rating: row.rating ?? null,
          notes: row.notes || '',
        };
      }
      setMealNotes(notes);
      setNoteDrafts(
        Object.fromEntries(
          Object.entries(notes).map(([key, note]) => [key, note.notes])
        )
      );

      setUpcoming(
        upcomingStarts.map(weekStart =>
          buildUpcoming(
            weekStart,
            weekStart === currentWeekStart
              ? 'Cette semaine'
              : weekStart === nextWeekStart
                ? 'Semaine prochaine'
                : 'Semaine à venir'
          )
        )
      );
    } catch {
      setError("Impossible de charger l'historique des repas. Réessaie dans un instant.");
    } finally {
      setLoading(false);
    }
  }, [currentWeekStart, familyId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  function exportCsv() {
    const csv = buildHistoryCsv(weeks);
    if (Platform.OS === 'web') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'historique-repas.csv';
      link.click();
      URL.revokeObjectURL(url);
      return;
    }
    void Share.share({ message: csv });
  }

  function exportPdf() {
    if (Platform.OS !== 'web' || weeks.length === 0) return;
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(buildHistoryPrintHtml(weeks));
    win.document.close();
    win.focus();
    win.print();
  }

  function mealNoteKey(mealDate: string, mealId: string) {
    return `${mealDate}-${mealId}`;
  }

  async function saveMealNote(
    mealDate: string,
    mealId: string,
    changes: { rating?: number | null; notes?: string }
  ) {
    if (!familyId || !authUserId || readOnly) return;
    const key = mealNoteKey(mealDate, mealId);
    const existing = mealNotes[key];
    const next: MealNote = {
      id: existing?.id ?? null,
      rating: changes.rating !== undefined ? changes.rating : existing?.rating ?? null,
      notes: changes.notes !== undefined ? changes.notes : existing?.notes || '',
    };
    if (next.rating === null && !next.notes.trim()) {
      if (existing?.id) {
        const { error } = await supabase
          .from('meal_history')
          .delete()
          .eq('id', existing.id)
          .eq('family_id', familyId);
        if (error) return;
        setMealNotes(previous => {
          const copy = { ...previous };
          delete copy[key];
          return copy;
        });
      }
      return;
    }
    setBusyKey(`note-${key}`);
    try {
      if (existing?.id) {
        const { error } = await supabase
          .from('meal_history')
          .update({ rating: next.rating, notes: next.notes || null })
          .eq('id', existing.id)
          .eq('family_id', familyId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from('meal_history')
          .insert({
            family_id: familyId,
            meal_date: mealDate,
            meal_id: mealId,
            rating: next.rating,
            notes: next.notes || null,
            created_by: authUserId,
          })
          .select('id')
          .single();
        if (error) throw error;
        next.id = data?.id ?? null;
      }
      setMealNotes(previous => ({ ...previous, [key]: next }));
    } catch {
      setNotice('Impossible d’enregistrer la note. Réessaie.');
    } finally {
      setBusyKey(null);
    }
  }

  async function remakeDish(weekStart: string, dayIndex: number, mealId: string, dish: string) {
    if (!familyId || !admin) return;
    const slotKey = `${weekStart}-${dayIndex}-${mealId}`;
    setBusyKey(`remake-${slotKey}`);
    setNotice(null);
    try {
      const { error } = await supabase.from('weekly_menus').upsert(
        {
          family_id: familyId,
          week_start: currentWeekStart,
          day_index: dayIndex,
          meal_id: mealId,
          dish,
        },
        { onConflict: 'family_id,week_start,day_index,meal_id' }
      );
      if (error) throw error;
      setNotice(`« ${dish} » reporté dans la semaine en cours.`);
    } catch {
      setNotice('Impossible de reporter le plat. Réessaie.');
    } finally {
      setBusyKey(null);
    }
  }

  function renderMealExtras(
    mealDate: string,
    mealId: string,
    weekStart: string,
    dayIndex: number,
    dish: string | null | undefined
  ) {
    const key = mealNoteKey(mealDate, mealId);
    const note = mealNotes[key];
    const rating = note?.rating ?? null;
    const noteOpen = openNoteKey === key;
    return (
      <View style={styles.mealExtras}>
        <View style={styles.mealExtrasRow}>
          {[1, 2, 3, 4, 5].map(star => (
            <Pressable
              key={star}
              accessibilityLabel={`Noter ${star} sur 5`}
              disabled={readOnly || busyKey === `note-${key}`}
              onPress={() =>
                void saveMealNote(mealDate, mealId, {
                  rating: rating === star ? null : star,
                })
              }
              hitSlop={4}
            >
              <Text style={styles.star}>
                {rating !== null && star <= rating ? '★' : '☆'}
              </Text>
            </Pressable>
          ))}
          <Pressable
            accessibilityLabel={noteOpen ? 'Masquer la note' : 'Ajouter une note'}
            onPress={() =>
              setOpenNoteKey(noteOpen ? null : key)
            }
          >
            <Text style={styles.noteToggle}>
              {note?.notes ? '💬' : '✏️'}
            </Text>
          </Pressable>
          {admin && dish?.trim() ? (
            <Pressable
              accessibilityLabel={`Refaire ${dish}`}
              disabled={busyKey === `remake-${weekStart}-${dayIndex}-${mealId}`}
              onPress={() =>
                void remakeDish(weekStart, dayIndex, mealId, dish.trim())
              }
            >
              <Text style={styles.remakeText}>↻ Refaire</Text>
            </Pressable>
          ) : null}
        </View>
        {noteOpen ? (
          <TextInput
            style={styles.noteInput}
            value={noteDrafts[key] ?? note?.notes ?? ''}
            onChangeText={value =>
              setNoteDrafts(previous => ({ ...previous, [key]: value }))
            }
            onEndEditing={() =>
              void saveMealNote(mealDate, mealId, {
                notes: noteDrafts[key] ?? note?.notes ?? '',
              })
            }
            placeholder="Note familiale (goût, variante…)"
            placeholderTextColor="#A8A29E"
            multiline
          />
        ) : null}
      </View>
    );
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#A16207" />
          <Text style={styles.loadingText}>Chargement de l&apos;historique...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>MÉMOIRE DES REPAS</Text>
        <Text style={styles.title}>Historique</Text>
        <Text style={styles.subtitle}>
          Retrouve les plats servis et le nombre de convives des périodes
          précédentes.
        </Text>

        {weeks.length > 0 ? (
          <View style={styles.exportRow}>
            <Pressable
              accessibilityRole="button"
              onPress={exportCsv}
              style={styles.exportButton}
            >
              <Text style={styles.exportButtonText}>⬇ CSV</Text>
            </Pressable>
            {Platform.OS === 'web' ? (
              <Pressable
                accessibilityRole="button"
                onPress={exportPdf}
                style={styles.exportButton}
              >
                <Text style={styles.exportButtonText}>🖨 PDF</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/stats' as never)}
              style={styles.exportButton}
            >
              <Text style={styles.exportButtonText}>📊 Stats</Text>
            </Pressable>
          </View>
        ) : null}

        {upcoming.map(week => (
          <View key={week.weekStart} style={styles.weekCard}>
            <Pressable accessibilityRole="button" onPress={() => toggleWeek(week.weekStart)}>
            <Text style={styles.weekTitle}>
              {isWeekOpen(week.weekStart) ? '▾ ' : '▸ '}{week.label} ·{' '}
              {formatWeekRange(week.weekStart, getWeekEndKey(week.weekStart))}
            </Text>
            <Text style={styles.weekMeta}>
              Qui mange, pour prévoir les proportions
            </Text>
            </Pressable>
            <View style={[styles.table, !isWeekOpen(week.weekStart) && { display: 'none' }]}>
              <View style={[styles.tableRow, styles.tableHeaderRow]}>
                <Text style={[styles.dayCell, styles.headerCell]}>Jour</Text>
                {MEAL_COLUMNS.map(column => (
                  <Text key={column.id} style={[styles.mealCell, styles.headerCell]}>
                    {column.label}
                  </Text>
                ))}
              </View>
              {DAY_INDEXES.map(dayIndex => (
                <View
                  key={dayIndex}
                  style={[styles.tableRow, dayIndex % 2 === 1 && styles.tableRowAlt]}
                >
                  <Text style={styles.dayCell}>
                    {getHistoryDayLabel(week.weekStart, dayIndex)}
                  </Text>
                  {MEAL_COLUMNS.map(column => {
                    const meal = week.meals[`${dayIndex}-${column.id}`];
                    return (
                      <View key={column.id} style={styles.mealCell}>
                        {meal && (meal.people > 0 || meal.dish) ? (
                          <>
                            <Text style={styles.mealDish}>
                              {meal.dish || 'Plat à définir'}
                            </Text>
                            <Text style={styles.mealPeople}>
                              {meal.people}{' '}
                              {plural(meal.people, 'personne', 'personnes')}
                            </Text>
                            {meal.names.length > 0 && (
                              <Text style={styles.mealNames}>
                                {meal.names.join(', ')}
                              </Text>
                            )}
                          </>
                        ) : (
                          <Text style={styles.mealEmpty}>—</Text>
                        )}
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>
          </View>
        ))}
        {notice ? (
          <View style={styles.noticeCard}>
            <Text style={styles.noticeText}>{notice}</Text>
            <Pressable onPress={() => setNotice(null)} accessibilityLabel="Fermer">
              <Text style={styles.noticeClose}>✕</Text>
            </Pressable>
          </View>
        ) : null}
        {error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Historique indisponible</Text>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void load()}
              style={styles.retryButton}
            >
              <Text style={styles.retryText}>Réessayer</Text>
            </Pressable>
          </View>
        ) : weeks.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Aucune période passée</Text>
            <Text style={styles.emptyText}>
              Les périodes terminées apparaîtront ici avec les plats prévus et
              les présences confirmées.
            </Text>
          </View>
        ) : (
          weeks.map(week => (
            <View key={week.weekStart} style={styles.weekCard}>
              <Pressable accessibilityRole="button" onPress={() => toggleWeek(week.weekStart)}>
              <Text style={styles.weekTitle}>
                {isWeekOpen(week.weekStart) ? '▾ ' : '▸ '}{formatWeekRange(week.weekStart, getWeekEndKey(week.weekStart))}
              </Text>
              <Text style={styles.weekMeta}>
                {week.plannedMeals}{' '}
                {plural(week.plannedMeals, 'plat prévu', 'plats prévus')} ·{' '}
                {week.totalPeople}{' '}
                {plural(week.totalPeople, 'présence confirmée', 'présences confirmées')}
              </Text>
              </Pressable>
              <View style={[styles.table, !isWeekOpen(week.weekStart) && { display: 'none' }]}>
                <View style={[styles.tableRow, styles.tableHeaderRow]}>
                  <Text style={[styles.dayCell, styles.headerCell]}>Jour</Text>
                  {MEAL_COLUMNS.map(column => (
                    <Text key={column.id} style={[styles.mealCell, styles.headerCell]}>
                      {column.label}
                    </Text>
                  ))}
                </View>
                {DAY_INDEXES.map(dayIndex => (
                  <View key={dayIndex} style={[styles.tableRow, dayIndex % 2 === 1 && styles.tableRowAlt]}>
                    <Text style={styles.dayCell}>
                      {getHistoryDayLabel(week.weekStart, dayIndex)}
                    </Text>
                    {MEAL_COLUMNS.map(column => {
                      const meal = week.meals.find(
                        item => item.dayIndex === dayIndex && item.mealId === column.id
                      );
                      return (
                        <View key={column.id} style={styles.mealCell}>
                          {meal ? (
                            <>
                              <Text style={styles.mealDish}>
                                {meal.dish || 'Aucun plat noté'}
                              </Text>
                              <Text style={styles.mealPeople}>
                                {meal.people}{' '}
                                {plural(meal.people, 'personne', 'personnes')}
                              </Text>
                              {renderMealExtras(
                                addDaysKey(week.weekStart, dayIndex),
                                column.id,
                                week.weekStart,
                                dayIndex,
                                meal.dish
                              )}
                            </>
                          ) : (
                            <Text style={styles.mealEmpty}>—</Text>
                          )}
                        </View>
                      );
                    })}
                  </View>
                ))}
              </View>
            </View>
          ))
        )}
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/')}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>Retour au planning</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  content: {
    padding: 18,
    paddingTop: 96,
    paddingBottom: 44,
    maxWidth: 860,
    width: '100%',
    alignSelf: 'center',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'transparent',
    gap: 10,
  },
  loadingText: { color: '#78847B' },
  eyebrow: {
    color: '#78847B',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  title: { color: '#24352B', fontSize: 28, fontWeight: '800', marginTop: 4 },
  subtitle: {
    color: '#78847B',
    lineHeight: 20,
    marginTop: 6,
    marginBottom: 18,
  },
  weekCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#F0E4C8',
  },
  weekTitle: {
    color: '#24352B',
    fontSize: 17,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  weekMeta: { color: '#78847B', fontSize: 12, marginTop: 5, marginBottom: 10 },
  exportRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  exportButton: {
    backgroundColor: '#F3E7C8',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  exportButtonText: { color: '#A16207', fontWeight: '800', fontSize: 13 },
  table: {
    borderWidth: 1,
    borderColor: '#F3E7C8',
    borderRadius: 12,
    overflow: 'hidden',
  },
  tableRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#F0E4C8',
  },
  tableRowAlt: { backgroundColor: '#F7EFD8' },
  tableHeaderRow: {
    backgroundColor: '#A16207',
    borderTopWidth: 0,
  },
  headerCell: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  dayCell: {
    width: 92,
    padding: 10,
    color: '#A16207',
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  mealCell: {
    flex: 1,
    padding: 10,
    borderLeftWidth: 1,
    borderLeftColor: '#F0E4C8',
  },
  mealDish: { color: '#24352B', fontSize: 14, fontWeight: '700' },
  mealPeople: { color: '#78847B', fontSize: 12, marginTop: 3 },
  mealEmpty: { color: '#B9C4B9', fontSize: 14 },
  mealNames: { color: '#A16207', fontSize: 12, marginTop: 3 },
  mealExtras: { marginTop: 6, gap: 6 },
  mealExtrasRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  star: { fontSize: 15, color: '#D97706' },
  noteToggle: { fontSize: 14 },
  remakeText: { color: '#315B45', fontSize: 12, fontWeight: '800' },
  noteInput: {
    backgroundColor: '#F7F8F4',
    borderColor: '#E8EDE7',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    color: '#263D32',
    minHeight: 56,
    textAlignVertical: 'top',
  },
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#EFF7EF',
    borderColor: '#B7D9C3',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  noticeText: { color: '#315B45', fontWeight: '700', fontSize: 13, flex: 1 },
  noticeClose: { color: '#315B45', fontWeight: '800', marginLeft: 10 },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#F0E4C8',
    padding: 17,
  },
  emptyTitle: { color: '#24352B', fontWeight: '800' },
  emptyText: { color: '#78847B', fontSize: 13, lineHeight: 19, marginTop: 5 },
  errorCard: {
    backgroundColor: '#FFF5F3',
    borderColor: '#F0D8D4',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  errorTitle: { color: '#9B453E', fontWeight: '800' },
  errorText: { color: '#7D5B57', fontSize: 12, marginTop: 4 },
  retryButton: { alignSelf: 'flex-start', paddingTop: 10 },
  retryText: { color: '#9B453E', fontWeight: '800' },
  backButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#F3E7C8',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginTop: 6,
  },
  backButtonText: { color: '#A16207', fontWeight: '700' },
});
