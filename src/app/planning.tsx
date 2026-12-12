
import { useCurrentMember } from '@/contexts/UserContext';
import { SURVEY_MEALS, type MealId } from '@/lib/meals';
import { supabase } from '@/lib/supabase';
import {
  didSurveyCloseToday,
  getParisWeek,
  getPreviousParisWeek,
  isSurveyPeriodClosed,
} from '@/lib/week';
import {
  getSurveyMealsForDay,
  isSurveySlot,
  SURVEY_DAYS,
  type SurveySlot,
} from '@/lib/survey-slots';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState, useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable, ScrollView,
  StyleSheet,
  Text, TextInput,
  View,
  Dimensions,
} from 'react-native';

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

const days = SURVEY_DAYS;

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

const meals = SURVEY_MEALS.map(meal => ({
  ...meal,
  ...mealPresentation[meal.id],
}));

const WINDOW_WIDTH = Dimensions.get('window').width;
const IS_TABLET = WINDOW_WIDTH >= 768;

export default function PlanningScreen() {
  const { currentMember } = useCurrentMember();
  const [selectedWeek, setSelectedWeek] = useState<Date>(() => new Date());
  const week = getParisWeek(selectedWeek);
  const WEEK_KEY = week.startKey;
  const previousPeriodClosedToday = didSurveyCloseToday(selectedWeek);
  const surveyClosed = isSurveyPeriodClosed(WEEK_KEY, selectedWeek);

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

  const admin = currentMember?.role === 'admin';

  const previousWeek = useCallback(() => {
    setSelectedWeek(prev => {
      const d = new Date(prev);
      d.setUTCDate(d.getUTCDate() - 7);
      return d;
    });
  }, []);

  const nextWeek = useCallback(() => {
    setSelectedWeek(prev => {
      const d = new Date(prev);
      d.setUTCDate(d.getUTCDate() + 7);
      return d;
    });
  }, []);

  const canGoNext = useCallback(() => {
    const nextStart = new Date(week.startDate);
    nextStart.setUTCDate(nextStart.getUTCDate() + 7);
    return nextStart <= new Date();
  }, [week.startDate]);

  function updateResponseDraft(
    dayIndex: number,
    mealId: string,
    changes: Partial<Response>
  ) {
    if (
      !currentMember?.id ||
      !isSurveySlot(dayIndex, mealId) ||
      isSurveyPeriodClosed(WEEK_KEY, new Date())
    ) return;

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
    const timer = setInterval(() => setSelectedWeek(prev => {
      const d = new Date(prev);
      d.setSeconds(d.getSeconds() + 30);
      return d;
    }), 30_000);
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

    void load();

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
    mealId: string
  ) {
    if (
      !currentMember?.familyId ||
      !currentMember.id ||
      !isSurveySlot(dayIndex, mealId)
    ) return;
    if (isSurveyPeriodClosed(WEEK_KEY, new Date())) {
      Alert.alert('Sondage clôturé', 'Les réponses sont fermées depuis jeudi à 14 h (heure de Paris).');
      return;
    }

    const responseKey = `${dayIndex}-${mealId}-${currentMember.id}`;

    const response = responses[responseKey] || {
      status: 'uncertain' as Status,
      guests: 0,
      mealWish: '',
    };

    const responseData = {
      family_id: currentMember.familyId,
      member_id: currentMember.id,
      week_start: WEEK_KEY,
      day_index: dayIndex,
      meal_id: mealId,
      status: response.status,
      guests: response.guests,
      ...(mealWishesAvailable ? { meal_wish: response.mealWish } : {}),
    };

    setSavingKey(responseKey);

    try {
      const { error } = await supabase
        .from('meal_responses')
        .upsert(responseData, {
          onConflict: 'family_id,member_id,week_start,day_index,meal_id',
        });

      if (error) throw error;

      Alert.alert(
        'Réponse enregistrée',
        'Ta réponse pour ce repas a bien été enregistrée.'
      );
    } catch (error: any) {
      Alert.alert(
        'Sauvegarde impossible',
        error.message || 'Impossible d’enregistrer ta réponse.'
      );
    } finally {
      setSavingKey(null);
    }
  }

  async function deleteResponse(dayIndex: number, mealId: string) {
    if (
      !currentMember?.familyId ||
      !currentMember.id ||
      !isSurveySlot(dayIndex, mealId)
    ) return;
    if (isSurveyPeriodClosed(WEEK_KEY, new Date())) {
      Alert.alert('Sondage clôturé', 'Les réponses ne peuvent plus être supprimées après jeudi à 14 h (heure de Paris).');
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
    if (
      !currentMember?.familyId ||
      currentMember.role !== 'admin' ||
      !isSurveySlot(dayIndex, mealId)
    ) return;
    if (isSurveyPeriodClosed(WEEK_KEY, new Date())) {
      Alert.alert('Planning clôturé', 'Les menus de cette période ne peuvent plus être modifiés après jeudi à 14 h (heure de Paris).');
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
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#315B45" />
        <Text>Chargement du planning...</Text>
      </View>
    );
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
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <Pressable
          style={styles.navButton}
          disabled={!canGoNext()}
          onPress={previousWeek}
        >
          <Text style={styles.navButtonText}>←</Text>
        </Pressable>

        <View style={styles.weekInfo}>
          <Text style={styles.eyebrow}>REPAS ENSEMBLE</Text>
          <Text style={styles.title}>Planning familial 📅</Text>
          <Text style={styles.subtitle}>
            {week.startKey} → {week.endKey}
          </Text>
        </View>

        <Pressable
          style={[styles.navButton, !canGoNext() && styles.navButtonDisabled]}
          disabled={!canGoNext()}
          onPress={() => canGoNext() && nextWeek()}
        >
          <Text style={[styles.navButtonText, !canGoNext() && styles.navButtonDisabledText]}>
            →
          </Text>
        </Pressable>
      </View>

      <Text style={styles.greeting}>
        Bonjour {currentMember?.name} !
      </Text>

      <View style={styles.notice}>
        <Text style={styles.noticeText}>
          Le sondage couvre du jeudi 14 h au jeudi suivant 14 h (heure de Paris). Les réponses et les menus se clôturent le jeudi {week.endKey} à 14 h.
        </Text>
      </View>
      {surveyClosed ? (
        <View style={styles.noticeClosed}>
          <Text style={styles.noticeTextClosed}>
            Cette période est clôturée. Les réponses enregistrées restent consultables dans l’historique.
          </Text>
        </View>
      ) : null}
      {previousPeriodClosedToday ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            La période précédente est clôturée. Le nouveau sondage est ouvert ; ses réponses sont conservées séparément.
          </Text>
        </View>
      ) : null}

      <View style={styles.quickActions}>
        <Pressable
          style={styles.quickActionButton}
          onPress={() => router.push('/preferences')}
        >
          <Text style={styles.quickActionText}>Mes préférences alimentaires</Text>
        </Pressable>
        <Pressable
          style={styles.quickActionButton}
          onPress={() => router.push('/shopping-list')}
        >
          <Text style={styles.quickActionText}>Liste de courses</Text>
        </Pressable>
        <Pressable
          style={styles.quickActionButton}
          onPress={() => router.push('/recipes')}
        >
          <Text style={styles.quickActionText}>Carnet de recettes</Text>
        </Pressable>
        <Pressable
          style={styles.quickActionButton}
          onPress={() => router.push('/history')}
        >
          <Text style={styles.quickActionText}>Historique des repas</Text>
        </Pressable>
      </View>

      {admin && (
        <View style={styles.adminCard}>
          <View style={styles.adminHeader}>
            <Text style={styles.adminTitle}>Préférences de la famille</Text>
          </View>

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

      <View style={styles.weekGrid}>
        {days.map((day, dayIndex) => {
        const dayMeals = meals.filter(meal =>
          getSurveyMealsForDay(dayIndex).some(slotMeal => slotMeal.id === meal.id)
        );

        return (
          <View key={`${day}-${dayIndex}`} style={styles.dayColumn}>
            <View style={styles.dayHeader}>
              <Text style={styles.dayName}>{day}</Text>
              <Text style={styles.dayDate}>{week.startKey}</Text>
            </View>

            {dayMeals.map(meal => {
            const key = `${dayIndex}-${meal.id}`;
            const responseKey = `${dayIndex}-${meal.id}-${currentMember?.id}`;

            const response = responses[responseKey] || {
              status: 'uncertain' as Status,
              guests: 0,
              mealWish: '',
            };

            const summary = buildMealSummary(dayIndex, meal.id);

            return (
              <Pressable
                key={meal.id}
                style={[
                  styles.mealCard,
                  {
                    backgroundColor: meal.backgroundColor,
                    borderLeftColor: meal.accentColor,
                  },
                ]}
                disabled={surveyClosed || savingKey === responseKey || savingKey === key}
              >
                <View style={styles.mealCardHeader}>
                  <Text style={[styles.mealEmoji, { color: meal.accentColor }]}>
                    {meal.emoji}
                  </Text>
                  <Text style={[styles.mealTitle, { color: meal.accentColor }]}>
                    {meal.label}
                  </Text>

                {(summary.uncertain > 0 || summary.absent > 0) && (
                  <View style={styles.incompleteBadge}>
                    <Text style={styles.incompleteBadgeText}>
                      {summary.uncertain > 0 ? '⚠' : '✓'}
                    </Text>
                  </View>
                )}

              </View>

              <View style={styles.mealBody}>
                <View style={styles.myResponseSection}>
                  <Text style={styles.sectionLabel}>Ta présence</Text>
                  <View style={styles.statusRow}>
                    {([
                      ['present', 'Présent'],
                      ['absent', 'Absent'],
                      ['uncertain', 'Incertain'],
                    ] as [Status, string][]).map(([status, label]) => (
                      <Pressable
                        key={status}
                        style={[
                          styles.statusChip,
                          response.status === status && styles.statusChipSelected,
                          response.status === status &&
                            status === 'absent' && styles.statusChipAbsent,
                          response.status === status &&
                            status === 'uncertain' && styles.statusChipUncertain,
                        ]}
                        disabled={surveyClosed || savingKey === responseKey}
                        onPress={() =>
                          updateResponseDraft(dayIndex, meal.id, { status })
                        }
                      >
                        <Text style={[styles.statusChipText, response.status === status && styles.statusChipTextSelected]}>
                          {label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  <View style={styles.guestsSection}>
                    <Text style={styles.sectionLabel}>Invités supplémentaires</Text>
                    <TextInput
                      style={styles.input}
                      value={String(response.guests)}
                      keyboardType="number-pad"
                      onChangeText={value =>
                        updateResponseDraft(dayIndex, meal.id, {
                          guests:
                            Number(value.replace(/[^0-9]/g, '')) || 0,
                        })
                      }
                      editable={!surveyClosed}
                      placeholder="0"
                    />
                  </View>

                  {response.status !== 'uncertain' && (
                    <Pressable
                      style={styles.deleteResponseButton}
                      disabled={surveyClosed}
                      onPress={() => {
                        Alert.alert(
                          'Supprimer la réponse ?',
                          'Ta présence et tes invités seront retirés pour ce repas.',
                          [
                            { text: 'Annuler', style: 'cancel' },
                            {
                              text: 'Supprimer',
                              style: 'destructive',
                              onPress: () =>
                                void deleteResponse(dayIndex, meal.id),
                            },
                          ]
                        );
                      }}
                    >
                      <Text style={styles.deleteResponseText}>
                        Supprimer ma réponse
                      </Text>
                    </Pressable>
                  )}
                </View>

                <View style={styles.mealWishSection}>
                  <Text style={styles.sectionLabel}>Envie pour ce repas</Text>

                  <TextInput
                    style={[
                      styles.input,
                      !mealWishesAvailable && styles.readOnly,
                      surveyClosed && styles.readOnly,
                    ]}
                    value={response.mealWish}
                    onChangeText={mealWish =>
                      updateResponseDraft(dayIndex, meal.id, { mealWish })
                    }
                    editable={mealWishesAvailable && !surveyClosed}
                    placeholder={
                      mealWishesAvailable
                        ? 'Ex. : pâtes, soupe…'
                        : 'Migration Supabase requise'
                    }
                  />

                  <Pressable
                    style={[
                      styles.validateButton,
                      savingKey === responseKey && styles.validateButtonDisabled,
                      surveyClosed && styles.validateButtonDisabled,
                    ]}
                    disabled={surveyClosed || savingKey === responseKey}
                    onPress={() => void saveResponse(dayIndex, meal.id)}
                  >
                    {savingKey === responseKey ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <Text style={styles.validateButtonText}>
                        Valider ma réponse
                      </Text>
                    )}
                  </Pressable>
                </View>

                <View style={styles.participationSection}>
                  <Text style={styles.sectionLabel}>Qui vient ?</Text>
                  <Text style={styles.participationCount}>
                    {summary.people} personne(s) confirmée(s)
                  </Text>
                  {summary.uncertain > 0 && (
                    <Text style={styles.uncertainText}>
                      {summary.uncertain} réponse(s) incertaine(s)
                    </Text>
                  )}
                  {summary.absent > 0 && (
                    <Text style={styles.absentText}>
                      {summary.absent} absent(e)(s)
                    </Text>
                  )}
                </View>

                {admin && (
                  <View style={styles.adminResponsesSection}>
                    <Text style={styles.sectionLabel}>Réponses des membres</Text>
                    {memberLoadError ? (
                      <Text style={styles.errorText}>
                        Liste des membres indisponible : {memberLoadError}
                      </Text>
                    ) : (
                      members.map(member => {
                        const memberResponse = responses[`${key}-${member.id}`];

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

                <View style={styles.menuSection}>
                  <Text style={styles.sectionLabel}>Plat prévu</Text>
                  <TextInput
                    style={[
                      styles.input,
                      !admin && styles.readOnly,
                      surveyClosed && styles.readOnly,
                    ]}
                    value={menus[key] || ''}
                    editable={admin && !surveyClosed}
                    onChangeText={value =>
                      setMenus(previous => ({ ...previous, [key]: value }))
                    }
                    onEndEditing={() =>
                      void saveMenu(dayIndex, meal.id, menus[key] || '')
                    }
                    placeholder={
                      !admin
                        ? 'Pas encore de plat prévu'
                        : 'Saisir le plat prévu…'
                    }
                  />

                  {savingKey === key && (
                    <Text style={styles.savingText}>Sauvegarde…</Text>
                  )}

                  {!admin && (
                    <Text style={styles.hint}>
                      Seul l’administrateur peut modifier le menu.
                    </Text>
                  )}
                </View>
              </View>
            </Pressable>
            );
          })}
          </View>
        );
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F8F4',
  },
  content: {
    padding: 16,
    paddingBottom: 90,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: '#526B59',
    fontSize: 15,
    fontWeight: '600',
  },
  errorTitle: {
    color: '#263D32',
    fontSize: 20,
    fontWeight: '800',
  },
  errorText: {
    color: '#B45D54',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  navButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E1E8E0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navButtonDisabled: {
    opacity: 0.4,
    borderColor: '#E8EDE7',
  },
  navButtonText: {
    fontSize: 20,
    color: '#315B45',
    fontWeight: '800',
  },
  navButtonDisabledText: {
    color: '#C9D3C9',
  },
  weekInfo: {
    flex: 1,
    alignItems: 'center',
  },
  eyebrow: {
    color: '#789078',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2,
    textAlign: 'center',
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#263D32',
    marginTop: 4,
    textAlign: 'center',
  },
  subtitle: {
    color: '#78847B',
    marginTop: 2,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  greeting: {
    fontSize: 17,
    fontWeight: '700',
    color: '#263D32',
    marginTop: 10,
    marginBottom: 10,
  },
  notice: {
    backgroundColor: '#E8F0E7',
    padding: 14,
    borderRadius: 13,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#DCE7DA',
  },
  noticeClosed: {
    backgroundColor: '#FDF3E8',
    padding: 14,
    borderRadius: 13,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#F0E0C8',
  },
  noticeText: {
    color: '#315B45',
    fontWeight: '600',
    fontSize: 13,
    lineHeight: 19,
  },
  noticeTextClosed: {
    color: '#9A6B18',
    fontWeight: '600',
    fontSize: 13,
    lineHeight: 19,
  },
  quickActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 18,
  },
  quickActionButton: {
    flex: 1,
    minWidth: IS_TABLET ? 140 : 120,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E1E8E0',
    elevation: 1,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  quickActionText: {
    color: '#315B45',
    fontWeight: '700',
    fontSize: 12,
    textAlign: 'center',
  },
  adminCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 0,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#E8EDE7',
    elevation: 2,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
  },
  adminHeader: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E8EDE7',
  },
  adminTitle: {
    color: '#263D32',
    fontSize: 17,
    fontWeight: '800',
  },
  adminResponsesSection: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E1E8E0',
  },
  memberResponse: {
    backgroundColor: '#F7F8F4',
    borderRadius: 8,
    padding: 9,
    marginTop: 6,
  },
  memberResponseText: {
    color: '#526B59',
    fontSize: 12,
    lineHeight: 18,
  },
  memberWish: {
    color: '#78847B',
    fontSize: 12,
    marginTop: 3,
  },
  weekGrid: {
    flexDirection: IS_TABLET ? 'row' : 'column',
    gap: IS_TABLET ? 16 : 14,
  },
  dayColumn: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#E8EDE7',
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
  },
  dayHeader: {
    backgroundColor: '#315B45',
    padding: 12,
    alignItems: 'center',
  },
  dayName: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 1,
  },
  dayDate: {
    color: '#CDEBD8',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  mealCard: {
    backgroundColor: '#F7F8F4',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderLeftWidth: 4,
    elevation: 1,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  mealCardHasResponses: {
    borderColor: '#315B45',
    borderWidth: 1,
  },
  mealCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  mealEmoji: {
    fontSize: 24,
  },
  mealTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#263D32',
  },
  incompleteBadge: {
    backgroundColor: '#A47A35',
    borderRadius: 12,
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  incompleteBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  mealBody: {
    gap: 10,
  },
  myResponseSection: {
    gap: 8,
  },
  sectionLabel: {
    color: '#526B59',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 6,
  },
  statusRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  statusChip: {
    flex: 1,
    minWidth: 70,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E1E8E0',
  },
  statusChipSelected: {
    backgroundColor: '#315B45',
    borderColor: '#315B45',
  },
  statusChipAbsent: {
    backgroundColor: '#B45D54',
    borderColor: '#B45D54',
  },
  statusChipUncertain: {
    backgroundColor: '#A47A35',
    borderColor: '#A47A35',
  },
  statusChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#526B59',
  },
  statusChipTextSelected: {
    color: '#FFFFFF',
  },
  guestsSection: {
    gap: 6,
  },
  mealWishSection: {
    gap: 8,
  },
  participationSection: {
    gap: 6,
  },
  menuSection: {
    gap: 8,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E1E8E0',
    borderRadius: 10,
    padding: 12,
    color: '#263D32',
    fontSize: 14,
  },
  readOnly: {
    backgroundColor: '#F0F1ED',
    color: '#78847B',
  },
  validateButton: {
    backgroundColor: '#315B45',
    borderRadius: 11,
    padding: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  validateButtonDisabled: {
    opacity: 0.55,
  },
  validateButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
  },
  participationCount: {
    color: '#315B45',
    fontWeight: '800',
    fontSize: 15,
  },
  uncertainText: {
    color: '#A47A35',
    fontSize: 12,
    fontWeight: '700',
  },
  absentText: {
    color: '#B45D54',
    fontSize: 12,
    fontWeight: '700',
  },
  deleteResponseButton: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingVertical: 4,
  },
  deleteResponseText: {
    color: '#B45D54',
    fontSize: 11,
    fontWeight: '700',
  },
  savingText: {
    color: '#789078',
    fontSize: 11,
    marginTop: 6,
  },
  hint: {
    color: '#87928A',
    fontSize: 11,
    marginTop: 5,
  },
});
