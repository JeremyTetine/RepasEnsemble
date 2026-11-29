import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useCurrentMember } from '@/contexts/UserContext';
import {
  buildMealHistory,
  formatWeekRange,
  HistoryMenuRow,
  HistoryResponseRow,
  HistoryWeek,
} from '@/lib/history';
import { getParisWeek } from '@/lib/week';
import { MEALS } from '@/lib/meals';
import { supabase } from '@/lib/supabase';

const DAYS = [
  'Lundi',
  'Mardi',
  'Mercredi',
  'Jeudi',
  'Vendredi',
  'Samedi',
  'Dimanche',
];

function getMealLabel(mealId: string) {
  return MEALS.find(meal => meal.id === mealId)?.label || mealId;
}

function getWeekEndKey(weekStart: string) {
  const start = new Date(`${weekStart}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() + 6);
  return start.toISOString().slice(0, 10);
}

export default function HistoryScreen() {
  const { currentMember } = useCurrentMember();
  const familyId = currentMember?.familyId;
  const [weeks, setWeeks] = useState<HistoryWeek[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const currentWeekStart = getParisWeek(new Date()).startKey;

  const load = useCallback(async () => {
    if (!familyId) return;
    setLoading(true);
    try {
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

      setError(null);
      setWeeks(
        buildMealHistory(
          (responsesResult.data || []) as HistoryResponseRow[],
          (menusResult.data || []) as HistoryMenuRow[],
          currentWeekStart
        )
      );
    } catch (loadError: any) {
      setError(
        loadError?.message || "Impossible de charger l'historique des repas."
      );
    } finally {
      setLoading(false);
    }
  }, [currentWeekStart, familyId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#315B45" />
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
          Retrouve les plats servis et le nombre de convives des semaines
          précédentes.
        </Text>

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
            <Text style={styles.emptyTitle}>Aucune semaine passée</Text>
            <Text style={styles.emptyText}>
              Les semaines terminées apparaîtront ici avec les plats prévus et
              les présences confirmées.
            </Text>
          </View>
        ) : (
          weeks.map(week => (
            <View key={week.weekStart} style={styles.weekCard}>
              <Text style={styles.weekTitle}>
                {formatWeekRange(week.weekStart, getWeekEndKey(week.weekStart))}
              </Text>
              <Text style={styles.weekMeta}>
                {week.plannedMeals} plat(s) prévu(s) · {week.totalPeople}{' '}
                présence(s) confirmée(s)
              </Text>

              {week.meals.map(meal => (
                <View
                  key={`${meal.dayIndex}-${meal.mealId}`}
                  style={styles.mealRow}
                >
                  <Text style={styles.mealDay}>
                    {DAYS[meal.dayIndex] || 'Jour'} ·{' '}
                    {getMealLabel(meal.mealId)}
                  </Text>
                  <Text style={styles.mealDish}>
                    {meal.dish || 'Aucun plat noté'}
                  </Text>
                  <Text style={styles.mealPeople}>
                    {meal.people} personne(s)
                  </Text>
                </View>
              ))}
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
  container: { flex: 1, backgroundColor: '#F7F8F4' },
  content: { padding: 18, paddingBottom: 44 },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F7F8F4',
    gap: 10,
  },
  loadingText: { color: '#78847B' },
  eyebrow: {
    color: '#78847B',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  title: { color: '#263D32', fontSize: 28, fontWeight: '800', marginTop: 4 },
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
    borderColor: '#E8EDE7',
  },
  weekTitle: {
    color: '#263D32',
    fontSize: 17,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  weekMeta: { color: '#78847B', fontSize: 12, marginTop: 5, marginBottom: 10 },
  mealRow: {
    backgroundColor: '#F7F8F4',
    borderRadius: 11,
    padding: 11,
    marginBottom: 7,
  },
  mealDay: { color: '#315B45', fontSize: 12, fontWeight: '800' },
  mealDish: { color: '#263D32', fontSize: 15, fontWeight: '700', marginTop: 4 },
  mealPeople: { color: '#78847B', fontSize: 12, marginTop: 4 },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#E8EDE7',
    padding: 17,
  },
  emptyTitle: { color: '#263D32', fontWeight: '800' },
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
    backgroundColor: '#E8F0E7',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginTop: 6,
  },
  backButtonText: { color: '#315B45', fontWeight: '700' },
});
