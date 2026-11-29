import { useEffect, useState } from 'react';
import {
  View, Text, TextInput, Pressable, ScrollView,
  StyleSheet, Alert, ActivityIndicator,
} from 'react-native';
import { router } from 'expo-router';
import { useCurrentMember } from '@/contexts/UserContext';
import { getParisWeek, isResponsesClosed } from '@/lib/week';
import { MEALS, MealId } from '@/lib/meals';
import { supabase } from '@/lib/supabase';
import { Image } from 'expo-image';

type Status = 'present' | 'absent' | 'uncertain';

type Response = {
  status: Status;
  guests: number;
  mealWish: string;
};

type MealResponseRow = {
  family_id: string;
  member_id: string;
  week_start: string;
  day_index: number;
  meal_id: string;
  status: Status;
  guests: number;
  meal_wish?: string | null;
};

type WeeklyMenuRow = {
  family_id: string;
  week_start: string;
  day_index: number;
  meal_id: string;
  dish: string;
};

type FamilyMemberRow = {
  id: string;
  name: string;
};

type FoodPreferenceRow = {
  member_id: string;
  preferences: string[];
  allergies: string[];
  dislikes: string[];
  restrictions: string[];
  notes: string | null;
};

const days = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const mealPresentation: Record<
  MealId,
  { emoji: string; backgroundColor: string; accentColor: string }
> = {
  breakfast: {
    emoji: '🥐',
    backgroundColor: '#FFF8E8',
    accentColor: '#9A6B18',
  },
  lunch: {
    emoji: '🥗',
    backgroundColor: '#EFF7EF',
    accentColor: '#315B45',
  },
  dinner: {
    emoji: '🍽️',
    backgroundColor: '#F2EFF9',
    accentColor: '#61518B',
  },
};
const meals = MEALS.map(meal => ({
  ...meal,
  ...mealPresentation[meal.id],
}));

export default function PlanningScreen() {
  const { currentMember } = useCurrentMember();
  const [now, setNow] = useState(() => new Date());
  const week = getParisWeek(now);
  const WEEK_KEY = week.startKey;
  const [responses, setResponses] = useState<Record<string, Response>>({});
  const [menus, setMenus] = useState<Record<string, string>>({});
  const [members, setMembers] = useState<FamilyMemberRow[]>([]);
  const [memberLoadError, setMemberLoadError] = useState<string | null>(null);
  const [foodPreferences, setFoodPreferences] = useState<FoodPreferenceRow[]>([]);
  const [preferencesAvailable, setPreferencesAvailable] = useState(true);
  const [preferencesError, setPreferencesError] = useState<string | null>(null);
  const [mealWishesAvailable, setMealWishesAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const responsesClosed = isResponsesClosed(now);

  const admin = currentMember?.role === 'admin';

  function updateResponseDraft(
    dayIndex: number,
    mealId: string,
    changes: Partial<Response>
  ) {
    if (!currentMember?.id) return;
    const responseKey = `${dayIndex}-${mealId}-${currentMember.id}`;

    setResponses(previous => ({
      ...previous,
      [responseKey]: {
        ...(previous[responseKey] || {
          status: 'uncertain',
          guests: 0,
          mealWish: '',
        }),
        ...changes,
      },
    }));
  }

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    async function load() {
      if (!currentMember?.familyId) {
        setResponses({});
        setMenus({});
        setMembers([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      setLoadError(null);
      try {
        const [responsesResult, menusResult] = await Promise.all([
          supabase
            .from('meal_responses')
            .select('member_id, week_start, day_index, meal_id, status, guests, meal_wish')
            .eq('family_id', currentMember.familyId)
            .eq('week_start', WEEK_KEY),
          supabase
            .from('weekly_menus')
            .select('week_start, day_index, meal_id, dish')
            .eq('family_id', currentMember.familyId)
            .eq('week_start', WEEK_KEY),
        ]);

        if (menusResult.error) throw menusResult.error;

        let responseRows: MealResponseRow[];
        let hasMealWishes = true;
        if (
          responsesResult.error?.code === '42703' &&
          responsesResult.error.message.includes('meal_wish')
        ) {
          const fallbackResult = await supabase
            .from('meal_responses')
            .select('member_id, week_start, day_index, meal_id, status, guests')
            .eq('family_id', currentMember.familyId)
            .eq('week_start', WEEK_KEY);
          if (fallbackResult.error) throw fallbackResult.error;
          responseRows = (fallbackResult.data || []) as MealResponseRow[];
          hasMealWishes = false;
        } else {
          if (responsesResult.error) throw responsesResult.error;
          responseRows = (responsesResult.data || []) as MealResponseRow[];
        }

        setMealWishesAvailable(hasMealWishes);

        const loadedResponses: Record<string, Response> = {};
        for (const row of responseRows) {
          loadedResponses[`${row.day_index}-${row.meal_id}-${row.member_id}`] = {
            status: row.status,
            guests: row.guests || 0,
            mealWish: row.meal_wish || '',
          };
        }
        setResponses(loadedResponses);

        const loadedMenus: Record<string, string> = {};
        for (const row of (menusResult.data || []) as WeeklyMenuRow[]) {
          loadedMenus[`${row.day_index}-${row.meal_id}`] = row.dish || '';
        }
        setMenus(loadedMenus);

        if (admin) {
          const membersResult = await supabase
            .from('family_members')
            .select('id, name')
            .eq('family_id', currentMember.familyId)
            .order('name');

          if (membersResult.error) {
            setMemberLoadError(membersResult.error.message);
            setMembers([]);
          } else {
            setMemberLoadError(null);
            setMembers((membersResult.data || []) as FamilyMemberRow[]);
          }

          const preferencesResult = await supabase
            .from('food_preferences')
            .select('member_id, preferences, allergies, dislikes, restrictions, notes')
            .eq('family_id', currentMember.familyId);

          if (preferencesResult.error?.code === 'PGRST205') {
            setPreferencesAvailable(false);
            setFoodPreferences([]);
            setPreferencesError(null);
          } else if (preferencesResult.error) {
            setPreferencesAvailable(true);
            setFoodPreferences([]);
            setPreferencesError(preferencesResult.error.message);
          } else {
            setPreferencesAvailable(true);
            setPreferencesError(null);
            setFoodPreferences(
              (preferencesResult.data || []) as FoodPreferenceRow[]
            );
          }
        } else {
          setMembers([]);
          setMemberLoadError(null);
          setFoodPreferences([]);
          setPreferencesError(null);
        }
      } catch (error: any) {
        setLoadError(error.message || 'Impossible de charger le planning.');
      } finally {
        setLoading(false);
      }
    }

    load();

    if (!currentMember?.familyId) return;

    const responseChannel = supabase
      .channel(`meal-responses-${currentMember.familyId}-${WEEK_KEY}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'meal_responses',
          filter: `family_id=eq.${currentMember.familyId}`,
        },
        () => void load()
      )
      .subscribe();

    const menuChannel = supabase
      .channel(`weekly-menus-${currentMember.familyId}-${WEEK_KEY}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'weekly_menus',
          filter: `family_id=eq.${currentMember.familyId}`,
        },
        () => void load()
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(responseChannel);
      void supabase.removeChannel(menuChannel);
    };
  }, [WEEK_KEY, currentMember?.familyId, admin]);

  async function saveResponse(
    dayIndex: number,
    mealId: string,
    changes: Partial<Response>
  ) {
    if (!currentMember?.familyId || !currentMember.id) return;
    if (isResponsesClosed()) {
      setNow(new Date());
      Alert.alert(
        'Réponses fermées',
        'Les réponses sont closes depuis vendredi à 21 h (Europe/Paris).'
      );
      return;
    }

    const responseKey = `${dayIndex}-${mealId}-${currentMember.id}`;
    if (changes.mealWish !== undefined && !mealWishesAvailable) {
      Alert.alert(
        'Envies indisponibles',
        'La migration Supabase nécessaire aux envies de repas n’est pas encore appliquée.'
      );
      return;
    }

    const old = responses[responseKey] || {
      status: 'uncertain' as Status,
      guests: 0,
      mealWish: '',
    };
    const next = { ...old, ...changes };

    setResponses(previous => ({ ...previous, [responseKey]: next }));
    setSavingKey(responseKey);

    try {
      const responseData = {
        family_id: currentMember.familyId,
        member_id: currentMember.id,
        week_start: WEEK_KEY,
        day_index: dayIndex,
        meal_id: mealId,
        status: next.status,
        guests: next.guests,
        ...(mealWishesAvailable ? { meal_wish: next.mealWish } : {}),
      };
      const { error } = await supabase
        .from('meal_responses')
        .upsert(responseData, {
          onConflict: 'family_id,member_id,week_start,day_index,meal_id',
        });

      if (error) throw error;
    } catch (error: any) {
      setResponses(previous => ({ ...previous, [responseKey]: old }));
      Alert.alert(
        'Sauvegarde impossible',
        error.message || 'Impossible d’enregistrer ta réponse.'
      );
    } finally {
      setSavingKey(null);
    }
  }

  async function deleteResponse(dayIndex: number, mealId: string) {
    if (!currentMember?.familyId) return;
    if (isResponsesClosed()) {
      setNow(new Date());
      Alert.alert(
        'Réponses fermées',
        'Les réponses ne sont plus modifiables depuis vendredi à 21 h (Europe/Paris).'
      );
      return;
    }

    const responseKey = `${dayIndex}-${mealId}-${currentMember.id}`;

    try {
      const { error } = await supabase
        .from('meal_responses')
        .delete()
        .eq('family_id', currentMember.familyId)
        .eq('member_id', currentMember.id)
        .eq('week_start', WEEK_KEY)
        .eq('day_index', dayIndex)
        .eq('meal_id', mealId);

      if (error) throw error;
      setResponses(previous => {
        const next = { ...previous };
        delete next[responseKey];
        return next;
      });
    } catch (error: any) {
      Alert.alert(
        'Suppression impossible',
        error.message || 'Impossible de supprimer la réponse.'
      );
    }
  }

  async function saveMenu(dayIndex: number, mealId: string, dish: string) {
    if (!currentMember?.familyId || currentMember.role !== 'admin') return;
    if (isResponsesClosed()) {
      setNow(new Date());
      Alert.alert(
        'Menus verrouillés',
        'Les menus sont verrouillés depuis vendredi à 21 h (Europe/Paris).'
      );
      return;
    }

    const menuKey = `${dayIndex}-${mealId}`;
    setMenus(previous => ({ ...previous, [menuKey]: dish }));
    setSavingKey(menuKey);

    try {
      const { error } = await supabase
        .from('weekly_menus')
        .upsert(
          {
            family_id: currentMember.familyId,
            week_start: WEEK_KEY,
            day_index: dayIndex,
            meal_id: mealId,
            dish,
          },
          { onConflict: 'family_id,week_start,day_index,meal_id' }
        );

      if (error) throw error;
    } catch (error: any) {
      Alert.alert(
        'Menu impossible',
        error.message || 'Impossible d’enregistrer le plat.'
      );
    } finally {
      setSavingKey(null);
    }
  }

  if (loading) {
    return <View style={styles.center}>
      <ActivityIndicator size="large" color="#315B45" />
      <Text>Chargement du planning...</Text>
    </View>;
  }

  if (loadError) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>Planning indisponible</Text>
        <Text style={styles.errorText}>{loadError}</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.eyebrow}>REPAS ENSEMBLE</Text>
      <Text style={styles.title}>Planning familial 📅</Text>
      <Text style={styles.subtitle}>
        Bonjour {currentMember?.name} ! Semaine du {week.startKey} au {week.endKey}.
      </Text>
      <Image
        source={require('@/assets/images/food/planning-meal.jpg')}
        style={styles.banner}
        contentFit="cover"
        transition={180}
      />

      <View style={styles.notice}>
        <Text style={styles.noticeText}>
          {responsesClosed
            ? 'Le sondage et les menus sont verrouillés depuis vendredi à 21 h (Europe/Paris).'
            : 'Le sondage et les menus sont modifiables jusqu’au vendredi à 21 h (Europe/Paris). Les totaux incluent les invités.'}
        </Text>
      </View>

      <Pressable
        style={styles.preferencesButton}
        onPress={() => router.push('/preferences')}
      >
        <Text style={styles.preferencesButtonText}>
          Mes préférences alimentaires
        </Text>
      </Pressable>
      <Pressable
        style={styles.preferencesButton}
        onPress={() => router.push('/shopping-list')}
      >
        <Text style={styles.preferencesButtonText}>Liste de courses</Text>
      </Pressable>
      <Pressable
        style={styles.preferencesButton}
        onPress={() => router.push('/recipes')}
      >
        <Text style={styles.preferencesButtonText}>Carnet de recettes</Text>
      </Pressable>
      <Pressable
        style={styles.preferencesButton}
        onPress={() => router.push('/history')}
      >
        <Text style={styles.preferencesButtonText}>Historique des repas</Text>
      </Pressable>

      {admin && (
        <View style={styles.adminCard}>
          <Text style={styles.adminTitle}>Préférences de la famille</Text>
          {!preferencesAvailable ? (
            <Text style={styles.hint}>
              Indisponibles : la migration Supabase des préférences n’est pas appliquée.
            </Text>
          ) : preferencesError ? (
            <Text style={styles.errorText}>
              Impossible de charger les préférences : {preferencesError}
            </Text>
          ) : foodPreferences.length === 0 ? (
            <Text style={styles.hint}>
              Aucun membre n’a encore enregistré de préférence.
            </Text>
          ) : (
            foodPreferences.map(preference => {
              const memberName =
                members.find(member => member.id === preference.member_id)?.name ||
                'Membre';
              const details = [
                preference.preferences.length > 0
                  ? `Préférences : ${preference.preferences.join(', ')}`
                  : '',
                preference.allergies.length > 0
                  ? `Allergies : ${preference.allergies.join(', ')}`
                  : '',
                preference.dislikes.length > 0
                  ? `Évite : ${preference.dislikes.join(', ')}`
                  : '',
                preference.restrictions.length > 0
                  ? `Restrictions : ${preference.restrictions.join(', ')}`
                  : '',
                preference.notes || '',
              ].filter(Boolean);

              return (
                <View key={preference.member_id} style={styles.memberResponse}>
                  <Text style={styles.memberResponseText}>
                    {memberName} : {details.join(' · ') || 'Aucune précision'}
                  </Text>
                </View>
              );
            })
          )}
        </View>
      )}

      {!mealWishesAvailable && (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            Les envies de repas seront activées après application de la migration Supabase préparée.
          </Text>
        </View>
      )}

      {days.map((day, dayIndex) => (
        <View key={day} style={styles.dayCard}>
          <Text style={styles.dayTitle}>{day}</Text>

          {meals.map(meal => {
            const key = `${dayIndex}-${meal.id}`;
            const responseKey = `${dayIndex}-${meal.id}-${currentMember?.id}`;
            const response = responses[responseKey] ||
              { status: 'uncertain' as Status, guests: 0, mealWish: '' };

            const people = Object.entries(responses)
              .filter(([storedKey, value]) =>
                storedKey.startsWith(`${key}-`) && value.status === 'present'
              )
              .reduce((total, [, value]) => total + 1 + (value.guests || 0), 0);

            const uncertain = Object.entries(responses)
              .filter(([storedKey, value]) =>
                storedKey.startsWith(`${key}-`) && value.status === 'uncertain'
              ).length;

            return (
              <View
                key={meal.id}
                style={[
                  styles.mealCard,
                  {
                    backgroundColor: meal.backgroundColor,
                    borderLeftColor: meal.accentColor,
                  },
                ]}
              >
                <Text style={[styles.mealTitle, { color: meal.accentColor }]}>
                  {meal.emoji} {meal.label}
                </Text>

                <Text style={styles.label}>Ta présence</Text>
                <View style={styles.row}>
                  {([
                    ['present', 'Présent'],
                    ['absent', 'Absent'],
                    ['uncertain', 'Incertain'],
                  ] as [Status, string][]).map(([status, label]) => (
                    <Pressable
                      key={status}
                      style={[
                        styles.status,
                        response.status === status && styles.selected,
                        response.status === status && status === 'absent' && styles.absent,
                        response.status === status && status === 'uncertain' && styles.uncertain,
                        responsesClosed && styles.disabledStatus,
                      ]}
                      onPress={() => saveResponse(dayIndex, meal.id, { status })}
                      disabled={responsesClosed}
                    >
                      <Text style={[
                        styles.statusText,
                        response.status === status && styles.whiteText,
                      ]}>{label}</Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={styles.label}>Invités supplémentaires</Text>
                <TextInput
                  style={styles.input}
                  value={String(response.guests)}
                  keyboardType="number-pad"
                  onChangeText={value =>
                    updateResponseDraft(dayIndex, meal.id, {
                      guests: Number(value.replace(/[^0-9]/g, '')) || 0,
                    })
                  }
                  onEndEditing={() =>
                    void saveResponse(dayIndex, meal.id, {
                      guests: responses[responseKey]?.guests ?? response.guests,
                    })
                  }
                  editable={!responsesClosed}
                  placeholder="0"
                />
                {response.status !== 'uncertain' && (
                  <Pressable
                    style={styles.deleteResponseButton}
                    onPress={() => {
                      Alert.alert(
                        'Supprimer la réponse ?',
                        'Ta présence et tes invités seront retirés pour ce repas.',
                        [
                          { text: 'Annuler', style: 'cancel' },
                          {
                            text: 'Supprimer',
                            style: 'destructive',
                            onPress: () => void deleteResponse(dayIndex, meal.id),
                          },
                        ]
                      );
                    }}
                    disabled={responsesClosed}
                  >
                    <Text style={styles.deleteResponseText}>Supprimer ma réponse</Text>
                  </Pressable>
                )}
                {savingKey === responseKey && (
                  <Text style={styles.savingText}>Sauvegarde...</Text>
                )}

                <Text style={styles.total}>
                  {people} personne(s) confirmée(s)
                </Text>
                {uncertain > 0 && (
                  <Text style={styles.uncertainText}>
                    {uncertain} réponse(s) incertaine(s)
                  </Text>
                )}

                <Text style={styles.label}>Envie pour ce repas</Text>
                <TextInput
                  style={[
                    styles.input,
                    (!mealWishesAvailable || responsesClosed) && styles.readOnly,
                  ]}
                  value={response.mealWish}
                  onChangeText={mealWish =>
                    updateResponseDraft(dayIndex, meal.id, { mealWish })
                  }
                  onEndEditing={() =>
                    void saveResponse(dayIndex, meal.id, {
                      mealWish:
                        responses[responseKey]?.mealWish ?? response.mealWish,
                    })
                  }
                  editable={mealWishesAvailable && !responsesClosed}
                  placeholder={
                    mealWishesAvailable
                      ? 'Exemple : pâtes, soupe...'
                      : 'Migration Supabase requise'
                  }
                />

                {admin && (
                  <View style={styles.adminResponses}>
                    <Text style={styles.label}>Réponses des membres</Text>
                    {memberLoadError ? (
                      <Text style={styles.errorText}>
                        Liste des membres indisponible : {memberLoadError}
                      </Text>
                    ) : (
                      members.map(member => {
                        const memberResponse =
                          responses[`${key}-${member.id}`];
                        const statusLabels: Record<Status, string> = {
                          present: 'Présent',
                          absent: 'Absent',
                          uncertain: 'Incertain',
                        };

                        return (
                          <View key={member.id} style={styles.memberResponse}>
                            <Text style={styles.memberResponseText}>
                              {member.name} : {memberResponse
                                ? `${statusLabels[memberResponse.status]}${memberResponse.status === 'present' && memberResponse.guests > 0 ? ` · ${memberResponse.guests} invité(s)` : ''}`
                                : 'Sans réponse'}
                            </Text>
                            {memberResponse?.mealWish ? (
                              <Text style={styles.memberWish}>
                                Envie : {memberResponse.mealWish}
                              </Text>
                            ) : null}
                          </View>
                        );
                      })
                    )}
                  </View>
                )}

                <Text style={styles.label}>Plat prévu</Text>
                <TextInput
                  style={[
                    styles.input,
                    (!admin || responsesClosed) && styles.readOnly,
                  ]}
                  value={menus[key] || ''}
                  editable={admin && !responsesClosed}
                  onChangeText={value =>
                    setMenus(previous => ({ ...previous, [key]: value }))
                  }
                  onEndEditing={() =>
                    void saveMenu(dayIndex, meal.id, menus[key] || '')
                  }
                  placeholder={
                    !admin
                      ? 'Pas encore de plat prévu'
                      : responsesClosed
                        ? 'Menus verrouillés'
                        : 'Saisir le plat prévu...'
                  }
                />
                {savingKey === key && (
                  <Text style={styles.savingText}>Sauvegarde...</Text>
                )}
                {!admin && (
                  <Text style={styles.hint}>Seul l&apos;administrateur peut modifier le menu.</Text>
                )}
                {admin && responsesClosed && (
                  <Text style={styles.hint}>
                    Les menus sont verrouillés depuis vendredi à 21 h (Europe/Paris).
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F8F4' },
  banner: {
    width: '100%',
    height: 150,
    borderRadius: 16,
    marginTop: 14,
    marginBottom: 18,
  },
  content: { padding: 20, paddingBottom: 45 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  errorTitle: { color: '#263D32', fontSize: 20, fontWeight: '800' },
  errorText: { color: '#B45D54', fontSize: 12, lineHeight: 18, marginTop: 5 },
  eyebrow: { color: '#789078', fontSize: 11, fontWeight: '800', letterSpacing: 2 },
  title: { fontSize: 28, fontWeight: '800', color: '#263D32', marginTop: 8 },
  subtitle: { color: '#78847B', marginTop: 8, marginBottom: 18 },
  notice: { backgroundColor: '#E8F0E7', padding: 14, borderRadius: 13, marginBottom: 18 },
  noticeText: { color: '#315B45', fontWeight: '600' },
  preferencesButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 18,
  },
  preferencesButtonText: { color: '#315B45', fontWeight: '700' },
  adminCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#E8EDE7',
  },
  adminTitle: { color: '#263D32', fontSize: 17, fontWeight: '800' },
  adminResponses: {
    marginTop: 12,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E1E8E0',
  },
  memberResponse: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 9,
    marginTop: 6,
  },
  memberResponseText: { color: '#526B59', fontSize: 12, lineHeight: 18 },
  memberWish: { color: '#78847B', fontSize: 12, marginTop: 3 },
  dayCard: { backgroundColor: '#FFFFFF', borderRadius: 17, padding: 14, marginBottom: 18, borderWidth: 1, borderColor: '#E8EDE7' },
  dayTitle: { fontSize: 21, fontWeight: '800', color: '#263D32', marginBottom: 12 },
  mealCard: { backgroundColor: '#F7F8F4', borderRadius: 13, padding: 12, marginBottom: 12, borderLeftWidth: 4 },
  mealTitle: { fontSize: 16, fontWeight: '800', color: '#263D32', marginBottom: 10 },
  label: { color: '#526B59', fontSize: 12, fontWeight: '700', marginTop: 9, marginBottom: 7 },
  row: { flexDirection: 'row', gap: 5 },
  status: { flex: 1, padding: 10, borderRadius: 9, backgroundColor: '#FFFFFF', alignItems: 'center', borderWidth: 1, borderColor: '#E1E8E0' },
  selected: { backgroundColor: '#315B45', borderColor: '#315B45' },
  absent: { backgroundColor: '#B45D54', borderColor: '#B45D54' },
  uncertain: { backgroundColor: '#A47A35', borderColor: '#A47A35' },
  disabledStatus: { opacity: 0.55 },
  statusText: { fontSize: 11, fontWeight: '700', color: '#526B59' },
  whiteText: { color: '#FFFFFF' },
  input: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E1E8E0', borderRadius: 9, padding: 11, color: '#263D32' },
  readOnly: { backgroundColor: '#F0F1ED', color: '#78847B' },
  total: { color: '#315B45', fontWeight: '800', marginTop: 12 },
  uncertainText: { color: '#A47A35', fontSize: 12, marginTop: 4 },
  deleteResponseButton: {
    alignSelf: 'flex-start',
    marginTop: 10,
  },
  deleteResponseText: {
    color: '#B45D54',
    fontSize: 12,
    fontWeight: '700',
  },
  savingText: {
    color: '#789078',
    fontSize: 11,
    marginTop: 6,
  },
  hint: { color: '#87928A', fontSize: 11, marginTop: 5 },
});