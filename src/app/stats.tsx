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
  buildDishStats,
  buildMemberStats,
  type DishStat,
  type MemberStat,
} from '@/lib/stats';
import { supabase } from '@/lib/supabase';

const TOP_DISHES = 10;

export default function StatsScreen() {
  const { currentMember } = useCurrentMember();
  const familyId = currentMember?.familyId;
  const [dishes, setDishes] = useState<DishStat[]>([]);
  const [members, setMembers] = useState<MemberStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!familyId) return;
    setLoading(true);
    try {
      const [responsesResult, menusResult, membersResult] = await Promise.all([
        supabase
          .from('meal_responses')
          .select('member_id, week_start, day_index, meal_id, status, guests')
          .eq('family_id', familyId)
          .order('week_start', { ascending: false })
          .limit(5000),
        supabase
          .from('weekly_menus')
          .select('week_start, day_index, meal_id, dish')
          .eq('family_id', familyId)
          .order('week_start', { ascending: false })
          .limit(5000),
        supabase
          .from('family_members')
          .select('id, name')
          .eq('family_id', familyId),
      ]);

      const queryError =
        responsesResult.error || menusResult.error || membersResult.error;
      if (queryError) throw queryError;

      const responses = responsesResult.data || [];
      const menus = menusResult.data || [];
      const memberRows = membersResult.data || [];

      setError(null);
      setDishes(buildDishStats(menus, responses).slice(0, TOP_DISHES));
      setMembers(buildMemberStats(memberRows, responses));
    } catch {
      setError('Impossible de charger les statistiques. Réessaie dans un instant.');
    } finally {
      setLoading(false);
    }
  }, [familyId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>REPAS ENSEMBLE</Text>
        <Text style={styles.title}>Statistiques</Text>
        <Text style={styles.subtitle}>
          Les plats les plus servis et la participation de chacun sur
          toutes les périodes enregistrées.
        </Text>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#A16207" />
          </View>
        ) : error ? (
          <View style={styles.card}>
            <Text style={styles.error}>{error}</Text>
            <Pressable onPress={() => void load()} style={styles.button}>
              <Text style={styles.buttonText}>Réessayer</Text>
            </Pressable>
          </View>
        ) : dishes.length === 0 && members.every(m => m.answeredSlots === 0) ? (
          <View style={styles.card}>
            <Text style={styles.message}>
              Pas encore de données : les statistiques se remplissent au fur
              et à mesure des semaines.
            </Text>
          </View>
        ) : (
          <>
            <Text style={styles.sectionTitle}>🍽️ Repas les plus servis</Text>
            {dishes.length === 0 ? (
              <Text style={styles.message}>Aucun menu enregistré pour le moment.</Text>
            ) : (
              dishes.map((dish, index) => (
                <View key={dish.dish} style={styles.row}>
                  <Text style={styles.rank}>{index + 1}</Text>
                  <View style={styles.rowInfo}>
                    <Text style={styles.rowTitle}>{dish.dish}</Text>
                    <Text style={styles.rowMeta}>
                      {dish.timesServed} service{dish.timesServed > 1 ? 's' : ''}
                      {dish.totalPeople > 0
                        ? ` · ${dish.totalPeople} convives au total · ~${dish.averagePeople}/repas`
                        : ''}
                    </Text>
                  </View>
                </View>
              ))
            )}

            <Text style={styles.sectionTitle}>👥 Participation</Text>
            {members.map(member => (
              <View key={member.memberId} style={styles.memberCard}>
                <View style={styles.memberHeader}>
                  <Text style={styles.memberName}>{member.name}</Text>
                  <Text style={styles.memberRate}>{member.responseRate} %</Text>
                </View>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      { width: `${Math.min(100, member.responseRate)}%` },
                    ]}
                  />
                </View>
                <Text style={styles.memberMeta}>
                  {member.present} présent{member.present > 1 ? 's' : ''} ·{' '}
                  {member.absent} absent{member.absent > 1 ? 's' : ''} ·{' '}
                  {member.uncertain} incertain{member.uncertain > 1 ? 's' : ''}
                  {member.guestsTotal > 0
                    ? ` · +${member.guestsTotal} invité${member.guestsTotal > 1 ? 's' : ''} amené${member.guestsTotal > 1 ? 's' : ''}`
                    : ''}
                </Text>
              </View>
            ))}
          </>
        )}

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/history' as never)}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>Retour à l’historique</Text>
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
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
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
  sectionTitle: {
    color: '#24352B',
    fontSize: 17,
    fontWeight: '800',
    marginTop: 10,
    marginBottom: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#F0E4C8',
    padding: 12,
    marginBottom: 8,
  },
  rank: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#A16207',
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 26,
    overflow: 'hidden',
  },
  rowInfo: { flex: 1 },
  rowTitle: { color: '#24352B', fontWeight: '800', fontSize: 14 },
  rowMeta: { color: '#78847B', fontSize: 12, marginTop: 2 },
  memberCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#F0E4C8',
    padding: 12,
    marginBottom: 8,
  },
  memberHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  memberName: { color: '#24352B', fontWeight: '800', fontSize: 14 },
  memberRate: { color: '#A16207', fontWeight: '800', fontSize: 14 },
  barTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#F0E4C8',
    marginTop: 8,
    overflow: 'hidden',
  },
  barFill: { height: 8, borderRadius: 4, backgroundColor: '#A16207' },
  memberMeta: { color: '#78847B', fontSize: 12, marginTop: 8 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#F0E4C8',
    padding: 16,
  },
  message: { color: '#78847B', fontSize: 14, lineHeight: 20 },
  error: { color: '#9B453E', fontWeight: '700', marginBottom: 10 },
  button: { alignSelf: 'flex-start', paddingTop: 8 },
  buttonText: { color: '#9B453E', fontWeight: '800' },
  backButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#F3E7C8',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginTop: 14,
  },
  backButtonText: { color: '#A16207', fontWeight: '700' },
});
