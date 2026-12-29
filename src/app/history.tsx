import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useCurrentMember } from '@/contexts/UserContext';
import { countsTowardTable, isReadOnlyMember } from '@/lib/member-access';
import {
  buildMealHistory,
  HistoryMenuRow,
  HistoryResponseRow,
  HistoryWeek,
} from '@/lib/history';
import {
  buildMonthDays,
  buildMonthGrid,
  dayIntensityLevel,
  formatDayTitle,
  formatMonthTitle,
  monthDateRange,
  monthStats,
  type CalendarDay,
  type CalendarResponseRow,
} from '@/lib/history-calendar';
import { getParisWeek } from '@/lib/week';
import { buildHistoryCsv, buildHistoryPrintHtml } from '@/lib/history-export';
import { CalendarDayLevels } from '@/constants/theme';
import { supabase } from '@/lib/supabase';

const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

const MEAL_LABELS: Record<string, string> = {
  breakfast: 'Petit-déjeuner',
  lunch: 'Déjeuner',
  dinner: 'Dîner',
};

const AVATAR_COLORS = [
  '#DB2777', '#2563EB', '#059669', '#D97706',
  '#7C3AED', '#DC2626', '#0891B2', '#65A30D',
];

function avatarColor(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function plural(count: number, singular: string, pluralForm: string) {
  return count > 1 ? pluralForm : singular;
}

type MealNote = {
  id: string | null;
  rating: number | null;
  notes: string;
};

// Date du jour au format 'YYYY-MM-DD' dans le fuseau de Paris.
function parisTodayKey() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (type: string) =>
    parts.find(part => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function addDaysKey(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function mealLabel(mealId: string) {
  return MEAL_LABELS[mealId] || mealId;
}

function mealNoteKey(mealDate: string, mealId: string) {
  return `${mealDate}-${mealId}`;
}

export default function HistoryScreen() {
  const { currentMember, authUserId } = useCurrentMember();
  const familyId = currentMember?.familyId;
  const readOnly = isReadOnlyMember(currentMember);
  const colorScheme = useColorScheme();
  const dayLevels =
    CalendarDayLevels[colorScheme === 'dark' ? 'dark' : 'light'];

  const todayKey = parisTodayKey();
  const [cursor, setCursor] = useState(() => {
    const [year, month] = todayKey.slice(0, 7).split('-').map(Number);
    return { year, month };
  });
  const currentMonthKey = todayKey.slice(0, 7);
  const cursorMonthKey = `${cursor.year}-${String(cursor.month).padStart(2, '0')}`;
  const isCurrentMonth = cursorMonthKey === currentMonthKey;

  const [days, setDays] = useState<Map<string, CalendarDay>>(new Map());
  const [familySize, setFamilySize] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(
    todayKey
  );
  const [mealNotes, setMealNotes] = useState<Record<string, MealNote>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [openNoteKey, setOpenNoteKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const grid = useMemo(
    () => buildMonthGrid(cursor.year, cursor.month, days),
    [cursor, days]
  );
  const stats = useMemo(() => monthStats(days), [days]);
  const selectedDay = selectedDate ? days.get(selectedDate) ?? null : null;

  const load = useCallback(
    async (year: number, month: number) => {
      if (!familyId) return;
      setLoading(true);
      setError(null);
      try {
        const { startKey, endKey } = monthDateRange(year, month);
        // week_start peut précéder le 1er du mois (jour calendaire =
        // week_start + day_index) : on élargit la requête de 7 jours
        // puis on filtre exactement sur le mois dans buildMonthDays.
        const weekFrom = addDaysKey(startKey, -7);
        const [responsesResult, membersResult, notesResult] =
          await Promise.all([
            supabase
              .from('meal_responses')
              .select('member_id, week_start, day_index, meal_id, status, guests')
              .eq('family_id', familyId)
              .eq('status', 'present')
              .gte('week_start', weekFrom)
              .lte('week_start', endKey)
              .limit(5000),
            supabase
              .from('family_members')
              .select('id, name, access_role, is_super_admin')
              .eq('family_id', familyId),
            supabase
              .from('meal_history')
              .select('id, meal_date, meal_id, rating, notes')
              .eq('family_id', familyId)
              .gte('meal_date', startKey)
              .lte('meal_date', endKey)
              .limit(1000),
          ]);

        const queryError =
          responsesResult.error || membersResult.error || notesResult.error;
        if (queryError) throw queryError;

        // Taille de table : seuls les membres qui mangent réellement
        // (ni invité lecture seule, ni ligne superadmin).
        setFamilySize(
          (membersResult.data || []).filter(member =>
            countsTowardTable({
              accessRole: (member.access_role as string | null) ?? undefined,
              isSuperAdmin: member.is_super_admin === true,
            })
          ).length
        );
        const memberNames = new Map(
          (membersResult.data || []).map(member => [
            member.id as string,
            member.name as string,
          ])
        );
        setDays(
          buildMonthDays(
            (responsesResult.data || []) as CalendarResponseRow[],
            memberNames,
            year,
            month
          )
        );

        const notes: Record<string, MealNote> = {};
        for (const row of notesResult.data || []) {
          notes[mealNoteKey(row.meal_date, row.meal_id)] = {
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
      } catch {
        setError(
          "Impossible de charger l'historique du mois. Réessaie dans un instant."
        );
      } finally {
        setLoading(false);
      }
    },
    [familyId]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void load(cursor.year, cursor.month);
    }, 0);
    return () => clearTimeout(timer);
  }, [load, cursor]);

  function shiftMonth(delta: number) {
    const date = new Date(Date.UTC(cursor.year, cursor.month - 1 + delta, 1));
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const key = `${year}-${String(month).padStart(2, '0')}`;
    // Interdit d'aller dans le futur au-delà du mois en cours.
    if (key > currentMonthKey) return;
    setCursor({ year, month });
    setSelectedDate(key === currentMonthKey ? todayKey : null);
  }

  function backToToday() {
    const [year, month] = todayKey.slice(0, 7).split('-').map(Number);
    setCursor({ year, month });
    setSelectedDate(todayKey);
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
      rating:
        changes.rating !== undefined
          ? changes.rating
          : existing?.rating ?? null,
      notes:
        changes.notes !== undefined ? changes.notes : existing?.notes || '',
    };
    if (next.rating === null && !next.notes.trim()) {
      if (existing?.id) {
        const { error: deleteError } = await supabase
          .from('meal_history')
          .delete()
          .eq('id', existing.id)
          .eq('family_id', familyId);
        if (deleteError) return;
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
        const { error: updateError } = await supabase
          .from('meal_history')
          .update({ rating: next.rating, notes: next.notes || null })
          .eq('id', existing.id)
          .eq('family_id', familyId);
        if (updateError) throw updateError;
      } else {
        const { data, error: insertError } = await supabase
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
        if (insertError) throw insertError;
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
            onPress={() => setOpenNoteKey(noteOpen ? null : key)}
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

  // Les exports portent sur TOUT l'historique : on charge les données
  // passées uniquement au clic, pour garder l'écran léger (mois seul).
  async function loadHistoryWeeks(): Promise<HistoryWeek[]> {
    if (!familyId) return [];
    const currentWeekStart = getParisWeek(new Date()).startKey;
    const [responsesResult, menusResult] = await Promise.all([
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
    ]);
    const queryError = responsesResult.error || menusResult.error;
    if (queryError) throw queryError;
    return buildMealHistory(
      (responsesResult.data || []) as HistoryResponseRow[],
      (menusResult.data || []) as HistoryMenuRow[],
      currentWeekStart
    );
  }

  async function exportCsv() {
    setExporting(true);
    try {
      const weeks = await loadHistoryWeeks();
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
    } catch {
      setNotice('Impossible de préparer l’export. Réessaie.');
    } finally {
      setExporting(false);
    }
  }

  async function exportPdf() {
    setExporting(true);
    try {
      const weeks = await loadHistoryWeeks();
      if (Platform.OS !== 'web' || weeks.length === 0) return;
      const win = window.open('', '_blank');
      if (!win) return;
      win.document.write(buildHistoryPrintHtml(weeks));
      win.document.close();
      win.focus();
      win.print();
    } catch {
      setNotice('Impossible de préparer l’export. Réessaie.');
    } finally {
      setExporting(false);
    }
  }

  if (loading && days.size === 0) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#B45309" />
          <Text style={styles.loadingText}>
            Chargement de l&apos;historique...
          </Text>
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
          Le calendrier des présences, mois par mois.
        </Text>

        <View style={styles.monthBar}>
          <View style={styles.monthStats}>
            <Text style={styles.statValue}>{stats.mealCount}</Text>
            <Text style={styles.statLabel}>
              {plural(stats.mealCount, 'repas', 'repas')}
            </Text>
          </View>
          <View style={styles.monthNav}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mois précédent"
              onPress={() => shiftMonth(-1)}
              style={styles.navButton}
            >
              <Text style={styles.navButtonText}>‹</Text>
            </Pressable>
            <Text style={styles.monthTitle}>
              {formatMonthTitle(cursor.year, cursor.month)}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mois suivant"
              onPress={() => shiftMonth(1)}
              disabled={isCurrentMonth}
              style={[
                styles.navButton,
                isCurrentMonth && styles.navButtonDisabled,
              ]}
            >
              <Text style={styles.navButtonText}>›</Text>
            </Pressable>
          </View>
          <View style={styles.monthStats}>
            <Text style={styles.statValue}>{stats.averagePeople}</Text>
            <Text style={styles.statLabel}>convives / repas</Text>
          </View>
        </View>
        {!isCurrentMonth ? (
          <Pressable
            accessibilityRole="button"
            onPress={backToToday}
            style={styles.todayButton}
          >
            <Text style={styles.todayButtonText}>📍 Aujourd&apos;hui</Text>
          </Pressable>
        ) : null}

        {error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorIcon}>⚠️</Text>
            <Text style={styles.errorTitle}>Historique indisponible</Text>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void load(cursor.year, cursor.month)}
              style={styles.retryButton}
            >
              <Text style={styles.retryText}>Réessayer</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.weekdayRow}>
              {WEEKDAY_LABELS.map(label => (
                <Text key={label} style={styles.weekdayLabel}>
                  {label}
                </Text>
              ))}
            </View>
            {grid.map((row, rowIndex) => (
              <View key={rowIndex} style={styles.weekRow}>
                {row.map((cell, cellIndex) => {
                  if (!cell.dateKey) {
                    return <View key={cellIndex} style={styles.dayCellEmpty} />;
                  }
                  const isToday = cell.dateKey === todayKey;
                  const isFuture = cell.dateKey > todayKey;
                  const level = isFuture
                    ? 0
                    : dayIntensityLevel(cell.day?.people ?? 0, familySize);
                  const palette = dayLevels[level];
                  const isSelected = cell.dateKey === selectedDate;
                  const convives = cell.day?.people ?? 0;
                  return (
                    <Pressable
                      key={cell.dateKey}
                      accessibilityRole="button"
                      accessibilityLabel={`${formatDayTitle(
                        cell.dateKey
                      )}, ${convives} ${plural(
                        convives,
                        'convive',
                        'convives'
                      )}`}
                      onPress={() => setSelectedDate(cell.dateKey)}
                      style={[
                        styles.dayCell,
                        {
                          backgroundColor: palette.bg,
                          borderColor: isSelected
                            ? '#B45309'
                            : isToday
                              ? '#A16207'
                              : 'transparent',
                          borderWidth: isSelected || isToday ? 2 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.dayNumber, { color: palette.fg }]}>
                        {Number(cell.dateKey.slice(8, 10))}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
            <Text style={styles.legend}>
              Plus la case est foncée, plus il y avait de monde à table.
            </Text>
          </>
        )}

        {selectedDate && !error ? (
          <View style={styles.dayDetail}>
            <Text style={styles.dayDetailTitle}>
              {formatDayTitle(selectedDate)}
            </Text>
            {!selectedDay || selectedDay.meals.length === 0 ? (
              <Text style={styles.dayDetailEmpty}>
                Aucun repas ce jour-là
              </Text>
            ) : (
              selectedDay.meals.map(meal => {
                const key = mealNoteKey(selectedDate, meal.mealId);
                const note = mealNotes[key];
                const noteOpen = openNoteKey === key;
                return (
                  <View key={meal.mealId} style={styles.mealCard}>
                    <Text style={styles.mealTitle}>
                      {mealLabel(meal.mealId)} · {meal.people}{' '}
                      {plural(meal.people, 'personne', 'personnes')}
                    </Text>
                    <View style={styles.namesRow}>
                      {meal.names.map((name, index) => (
                        <View key={`${name}-${index}`} style={styles.nameChip}>
                          <View
                            style={[
                              styles.avatar,
                              { backgroundColor: avatarColor(name) },
                            ]}
                          >
                            <Text style={styles.avatarText}>
                              {name.replace(/\s*\+\d+$/, '').charAt(0).toUpperCase()}
                            </Text>
                          </View>
                          <Text style={styles.nameText}>{name}</Text>
                        </View>
                      ))}
                    </View>
                    {renderMealExtras(
                      selectedDate,
                      meal.mealId,
                      note?.rating ?? null,
                      note?.notes || '',
                      noteOpen
                    )}
                  </View>
                );
              })
            )}
          </View>
        ) : null}

        {notice ? (
          <View style={styles.noticeCard}>
            <Text style={styles.noticeText}>{notice}</Text>
            <Pressable onPress={() => setNotice(null)} accessibilityLabel="Fermer">
              <Text style={styles.noticeClose}>✕</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.toolbar}>
          <View style={styles.exportRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => void exportCsv()}
              disabled={exporting}
              style={[styles.exportButton, exporting && styles.exportDisabled]}
            >
              <Text style={styles.exportButtonText}>
                {exporting ? '…' : '⬇ CSV'}
              </Text>
            </Pressable>
            {Platform.OS === 'web' ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void exportPdf()}
                disabled={exporting}
                style={[styles.exportButton, exporting && styles.exportDisabled]}
              >
                <Text style={styles.exportButtonText}>
                  {exporting ? '…' : '🖨 PDF'}
                </Text>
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
        </View>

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
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 6,
  },
  monthStats: { alignItems: 'center', minWidth: 74 },
  statValue: { color: '#24352B', fontSize: 22, fontWeight: '800' },
  statLabel: { color: '#78847B', fontSize: 11, fontWeight: '700', marginTop: 2 },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    justifyContent: 'center',
  },
  navButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderColor: '#E4CFA9',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navButtonDisabled: { opacity: 0.4 },
  navButtonText: { color: '#A16207', fontSize: 22, fontWeight: '800' },
  monthTitle: {
    color: '#24352B',
    fontSize: 18,
    fontWeight: '800',
    textTransform: 'capitalize',
    minWidth: 150,
    textAlign: 'center',
  },
  todayButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderColor: '#E4CFA9',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginBottom: 12,
  },
  todayButtonText: { color: '#A16207', fontWeight: '700', fontSize: 13 },
  weekdayRow: { flexDirection: 'row', marginBottom: 6 },
  weekdayLabel: {
    flex: 1,
    textAlign: 'center',
    color: '#9AA79D',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  weekRow: { flexDirection: 'row', marginBottom: 6 },
  dayCellEmpty: { flex: 1, minHeight: 48 },
  dayCell: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 2,
  },
  dayNumber: { fontSize: 14, fontWeight: '700' },
  legend: {
    color: '#9AA79D',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 6,
  },
  dayDetail: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#F0E4C8',
    padding: 16,
    marginTop: 8,
    marginBottom: 14,
  },
  dayDetailTitle: {
    color: '#24352B',
    fontSize: 17,
    fontWeight: '800',
    textTransform: 'capitalize',
    marginBottom: 12,
  },
  dayDetailEmpty: { color: '#78847B', fontSize: 14 },
  mealCard: {
    backgroundColor: '#FBF9F3',
    borderWidth: 1,
    borderColor: '#F0E4C8',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  mealTitle: {
    color: '#24352B',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 8,
    textTransform: 'capitalize',
  },
  namesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  nameChip: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  avatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  nameText: { color: '#4B5563', fontSize: 13, fontWeight: '600' },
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
  toolbar: { marginTop: 4, marginBottom: 10 },
  exportRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  exportButton: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E4CFA9',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  exportDisabled: { opacity: 0.5 },
  exportButtonText: { color: '#A16207', fontWeight: '800', fontSize: 13 },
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
