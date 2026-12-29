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
  { id: 'lunch', label: 'Déjeuner', icon: '🍽️' },
  { id: 'dinner', label: 'Dîner', icon: '🌙' },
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

// Libellé court du jour pour les lignes d'historique (« lun. 12 »).
function getDayShortLabel(weekStart: string, dayIndex: number) {
  const date = new Date(`${weekStart}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + dayIndex);
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export default function HistoryScreen() {
  const { currentMember, authUserId } = useCurrentMember();
  const familyId = currentMember?.familyId;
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
  const setAllWeeks = (open: boolean) => {
    const next: Record<string, boolean> = {};
    for (const week of weeks) next[week.weekStart] = open;
    for (const week of upcoming) next[week.weekStart] = open;
    setOpenWeeks(next);
  };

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

  function renderMealExtras(
    mealDate: string,
    mealId: string,
    rating: number | null,
    notesText: string,
    noteOpen: boolean
  ) {
    const key = mealNoteKey(mealDate, mealId);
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
              <Text style={[styles.star, star <= (rating ?? 0) && styles.starFilled]}>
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
            <Text style={[styles.noteToggle, notesText ? styles.noteToggleActive : null]}>
              {notesText ? '💬' : '✏️'}
            </Text>
          </Pressable>
        </View>
        {noteOpen ? (
          <TextInput
            style={styles.noteInput}
            value={noteDrafts[key] ?? notesText}
            onChangeText={value =>
              setNoteDrafts(previous => ({ ...previous, [key]: value }))
            }
            onEndEditing={() =>
              void saveMealNote(mealDate, mealId, {
                notes: noteDrafts[key] ?? notesText,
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
          <ActivityIndicator size="large" color="#B45309" />
          <Text style={styles.loadingText}>Chargement de l&apos;historique...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={styles.headerIcon}>
            <Text style={styles.headerIconText}>🗓️</Text>
          </View>
          <View style={styles.headerText}>
            <Text style={styles.eyebrow}>MÉMOIRE DES REPAS</Text>
            <Text style={styles.title}>Historique</Text>
          </View>
        </View>
        <Text style={styles.subtitle}>
          Retrouve les plats servis et le nombre de convives des périodes
          précédentes.
        </Text>

        {weeks.length > 0 ? (
          <View style={styles.toolbar}>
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
            <View style={styles.expandRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setAllWeeks(true)}
                style={styles.expandButton}
              >
                <Text style={styles.expandButtonText}>Tout déplier</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setAllWeeks(false)}
                style={styles.expandButton}
              >
                <Text style={styles.expandButtonText}>Tout replier</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {upcoming.length > 0 ? (
          <>
            <Text style={styles.sectionLabel}>À VENIR</Text>
            {upcoming.map(week => {
              const open = isWeekOpen(week.weekStart);
              return (
                <View key={week.weekStart} style={[styles.weekCard, styles.weekCardUpcoming]}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => toggleWeek(week.weekStart)}
                    style={styles.weekHeader}
                  >
                    <View style={styles.weekHeaderLeft}>
                      <View style={[styles.weekBadge, styles.weekBadgeUpcoming]}>
                        <Text style={styles.weekBadgeText}>🔮</Text>
                      </View>
                      <View style={styles.weekHeaderText}>
                        <Text style={styles.weekTitle}>{week.label}</Text>
                        <Text style={styles.weekRange}>
                          {formatWeekRange(week.weekStart, getWeekEndKey(week.weekStart))}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.chevron}>{open ? '▾' : '▸'}</Text>
                  </Pressable>
                  <Text style={styles.weekMeta}>
                    Qui mange, pour prévoir les proportions
                  </Text>
                  {open ? (
                    <View style={styles.daysList}>
                      {DAY_INDEXES.map(dayIndex => (
                        <View key={dayIndex} style={styles.dayRow}>
                          <Text style={styles.dayLabel}>
                            {getDayShortLabel(week.weekStart, dayIndex)}
                          </Text>
                          <View style={styles.dayMeals}>
                            {MEAL_COLUMNS.map(column => {
                              const meal = week.meals[`${dayIndex}-${column.id}`];
                              return (
                                <View key={column.id} style={styles.mealBlock}>
                                  <Text style={styles.mealColumnLabel}>
                                    {column.icon} {column.label}
                                  </Text>
                                  {meal && (meal.people > 0 || meal.dish) ? (
                                    <>
                                      <Text style={styles.mealDish}>
                                        {meal.dish || 'Plat à définir'}
                                      </Text>
                                      <Text style={styles.mealPeople}>
                                        👥 {meal.people}{' '}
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
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </>
        ) : null}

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
            <Text style={styles.errorIcon}>⚠️</Text>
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
            <Text style={styles.emptyIcon}>🍽️</Text>
            <Text style={styles.emptyTitle}>Aucune période passée</Text>
            <Text style={styles.emptyText}>
              Les périodes terminées apparaîtront ici avec les plats prévus et
              les présences confirmées.
            </Text>
          </View>
        ) : (
          <>
            <Text style={styles.sectionLabel}>SEMAINES PASSÉES</Text>
            {weeks.map(week => {
              const open = isWeekOpen(week.weekStart);
              return (
                <View key={week.weekStart} style={styles.weekCard}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => toggleWeek(week.weekStart)}
                    style={styles.weekHeader}
                  >
                    <View style={styles.weekHeaderLeft}>
                      <View style={styles.weekBadge}>
                        <Text style={styles.weekBadgeText}>🗓️</Text>
                      </View>
                      <View style={styles.weekHeaderText}>
                        <Text style={styles.weekTitle}>
                          Semaine {formatWeekRange(week.weekStart, getWeekEndKey(week.weekStart))}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.weekHeaderRight}>
                      <View style={styles.metaChip}>
                        <Text style={styles.metaChipText}>
                          🍽️ {week.plannedMeals}
                        </Text>
                      </View>
                      <View style={[styles.metaChip, styles.metaChipPeople]}>
                        <Text style={styles.metaChipText}>
                          👥 {week.totalPeople}
                        </Text>
                      </View>
                      <Text style={styles.chevron}>{open ? '▾' : '▸'}</Text>
                    </View>
                  </Pressable>
                  {open ? (
                    <View style={styles.daysList}>
                      {DAY_INDEXES.map(dayIndex => (
                        <View key={dayIndex} style={styles.dayRow}>
                          <Text style={styles.dayLabel}>
                            {getDayShortLabel(week.weekStart, dayIndex)}
                          </Text>
                          <View style={styles.dayMeals}>
                            {MEAL_COLUMNS.map(column => {
                              const meal = week.meals.find(
                                item => item.dayIndex === dayIndex && item.mealId === column.id
                              );
                              return (
                                <View key={column.id} style={styles.mealBlock}>
                                  <Text style={styles.mealColumnLabel}>
                                    {column.icon} {column.label}
                                  </Text>
                                  {meal ? (
                                    <>
                                      <Text style={styles.mealDish}>
                                        {meal.dish || 'Aucun plat noté'}
                                      </Text>
                                      <Text style={styles.mealPeople}>
                                        👥 {meal.people}{' '}
                                        {plural(meal.people, 'personne', 'personnes')}
                                      </Text>
                                      {(() => {
                                        const mealDate = addDaysKey(week.weekStart, dayIndex);
                                        const key = mealNoteKey(mealDate, column.id);
                                        const note = mealNotes[key];
                                        return renderMealExtras(
                                          mealDate,
                                          column.id,
                                          note?.rating ?? null,
                                          note?.notes || '',
                                          openNoteKey === key
                                        );
                                      })()}
                                    </>
                                  ) : (
                                    <Text style={styles.mealEmpty}>—</Text>
                                  )}
                                </View>
                              );
                            })}
                          </View>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </>
        )}
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/')}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Retour au planning</Text>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 4,
  },
  headerIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: '#FBEED3',
    borderWidth: 1,
    borderColor: '#F0DDB8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIconText: { fontSize: 22 },
  headerText: { flex: 1 },
  eyebrow: {
    color: '#B45309',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  title: { color: '#24352B', fontSize: 28, fontWeight: '800', marginTop: 2 },
  subtitle: {
    color: '#78847B',
    lineHeight: 20,
    marginTop: 6,
    marginBottom: 18,
  },
  sectionLabel: {
    color: '#9AA79D',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginTop: 8,
    marginBottom: 10,
  },
  toolbar: { marginBottom: 16, gap: 10 },
  exportRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  exportButton: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E4CFA9',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  exportButtonText: { color: '#A16207', fontWeight: '800', fontSize: 13 },
  expandRow: { flexDirection: 'row', gap: 10 },
  expandButton: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  expandButtonText: {
    color: '#78847B',
    fontWeight: '700',
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  weekCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#F0E4C8',
  },
  weekCardUpcoming: {
    borderColor: '#CBE3D2',
    backgroundColor: '#FBFDF9',
  },
  weekHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  weekHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  weekHeaderRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  weekHeaderText: { flex: 1 },
  weekBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#FBEED3',
    borderWidth: 1,
    borderColor: '#F0DDB8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekBadgeUpcoming: {
    backgroundColor: '#E4F3EA',
    borderColor: '#B4DCC3',
  },
  weekBadgeText: { fontSize: 17 },
  weekTitle: {
    color: '#24352B',
    fontSize: 16,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  weekRange: {
    color: '#A16207',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
    textTransform: 'capitalize',
  },
  weekMeta: {
    color: '#78847B',
    fontSize: 12,
    marginTop: 10,
    marginBottom: 2,
  },
  metaChip: {
    backgroundColor: '#F7EFD8',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  metaChipPeople: { backgroundColor: '#E4F3EA' },
  metaChipText: { color: '#6B5B45', fontSize: 12, fontWeight: '800' },
  chevron: { color: '#A16207', fontSize: 16, fontWeight: '800', marginLeft: 4 },
  daysList: { marginTop: 8 },
  dayRow: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#F6EFDF',
  },
  dayLabel: {
    width: 64,
    color: '#A16207',
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'capitalize',
    paddingTop: 2,
  },
  dayMeals: { flex: 1, flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  mealBlock: {
    flex: 1,
    minWidth: 140,
    backgroundColor: '#FBF9F3',
    borderWidth: 1,
    borderColor: '#F0E4C8',
    borderRadius: 12,
    padding: 10,
  },
  mealColumnLabel: {
    color: '#9AA79D',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  mealDish: { color: '#24352B', fontSize: 14, fontWeight: '700' },
  mealPeople: { color: '#78847B', fontSize: 12, marginTop: 3 },
  mealEmpty: { color: '#D6CDBB', fontSize: 13 },
  mealNames: { color: '#A16207', fontSize: 12, marginTop: 3 },
  mealExtras: { marginTop: 6, gap: 6 },
  mealExtrasRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  star: { fontSize: 15, color: '#D6CDBB' },
  starFilled: { color: '#F59E0B' },
  noteToggle: { fontSize: 14, opacity: 0.55 },
  noteToggleActive: { opacity: 1 },
  noteInput: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E8EDE7',
    borderWidth: 1,
    borderRadius: 10,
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
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  noticeText: { color: '#315B45', fontWeight: '700', fontSize: 13, flex: 1 },
  noticeClose: { color: '#315B45', fontWeight: '800', marginLeft: 10 },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#F0E4C8',
    padding: 22,
    alignItems: 'center',
  },
  emptyIcon: { fontSize: 30, marginBottom: 8 },
  emptyTitle: { color: '#24352B', fontWeight: '800', fontSize: 16 },
  emptyText: {
    color: '#78847B',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 5,
    textAlign: 'center',
  },
  errorCard: {
    backgroundColor: '#FFF5F3',
    borderColor: '#F0D8D4',
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    alignItems: 'flex-start',
  },
  errorIcon: { fontSize: 24, marginBottom: 4 },
  errorTitle: { color: '#9B453E', fontWeight: '800' },
  errorText: { color: '#7D5B57', fontSize: 12, marginTop: 4 },
  retryButton: {
    marginTop: 10,
    backgroundColor: '#FFFFFF',
    borderColor: '#F0D8D4',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  retryText: { color: '#9B453E', fontWeight: '800', fontSize: 13 },
  backButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderColor: '#E4CFA9',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 8,
  },
  backButtonText: { color: '#A16207', fontWeight: '700', fontSize: 14 },
});
