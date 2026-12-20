import { useCurrentMember } from '@/contexts/UserContext';
import { SURVEY_MEALS, type MealId } from '@/lib/meals';
import { supabase } from '@/lib/supabase';
import {
  getSurveyMealsForDay,
  isSurveySlot,
  SURVEY_DAYS,
} from '@/lib/survey-slots';
import {
  didSurveyCloseToday,
  getParisWeek,
  isSurveyPeriodClosed,
} from '@/lib/week';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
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

type Feedback = {
  type: 'success' | 'error' | 'info';
  message: string;
};

const days = SURVEY_DAYS;

const mealPresentation: Record<
  MealId,
  { emoji: string; backgroundColor: string; accentColor: string }
> = {
  breakfast: {
    emoji: '🥐',
    backgroundColor: '#FFF6E0',
    accentColor: '#B5761F',
  },
  lunch: {
    emoji: '🥗',
    backgroundColor: '#EAF7EE',
    accentColor: '#2E7D5B',
  },
  dinner: {
    emoji: '🍽️',
    backgroundColor: '#DCEBFA',
    accentColor: '#3A7BD5',
  },
};

const meals = SURVEY_MEALS.map(meal => ({
  ...meal,
  ...mealPresentation[meal.id],
}));

function formatDateKey(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  if (!year || !month || !day) return dateKey;
  const date = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(date);
}

function formatDayDate(startKey: string, dayIndex: number): string {
  const [year, month, day] = startKey.split('-').map(Number);
  if (!year || !month || !day) return startKey;
  const date = new Date(Date.UTC(year, month - 1, day + dayIndex));
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

function formatThursdayDate(startKey: string): string {
  const [year, month, day] = startKey.split('-').map(Number);
  if (!year || !month || !day) return startKey;
  const date = new Date(Date.UTC(year, month - 1, day + 3));
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(date);
}

export default function PlanningScreen() {
  const { currentMember } = useCurrentMember();
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = windowWidth >= 768;

  const [selectedWeek, setSelectedWeek] = useState<Date>(() => new Date());
  const [now, setNow] = useState<Date>(() => new Date());
  const [reloadKey, setReloadKey] = useState(0);
  const week = getParisWeek(selectedWeek);
  const WEEK_KEY = week.startKey;
  const previousPeriodClosedToday = didSurveyCloseToday(now);
  const surveyClosed = isSurveyPeriodClosed(WEEK_KEY, now);

  const [responses, setResponses] = useState<Record<string, Response>>({});
  const [menus, setMenus] = useState<Record<string, string>>({});
  const [shareMessage, setShareMessage] = useState('');   async function shareMenu() {     const lines = ['Menus de la semaine du ' + formatDateKey(WEEK_KEY) + ' :', ''];     days.forEach((day, dayIndex) => {       meals.forEach(meal => {         const dish = (menus[dayIndex + '-' + meal.id] || '').trim();         if (dish) lines.push(day + ' ' + meal.label.toLowerCase() + ' : ' + dish);       });     });     if (lines.length === 2) { setShareMessage('Aucun menu rempli pour cette semaine.'); return; }     const text = lines.join('\\n');     try {       if (typeof navigator !== 'undefined' && navigator.share) { await navigator.share({ text }); }       else if (typeof navigator !== 'undefined' && navigator.clipboard) { await navigator.clipboard.writeText(text); setShareMessage('Menu copié, tu peux le coller où tu veux.'); }       else { setShareMessage('Partage non disponible sur cet appareil.'); }     } catch { setShareMessage(''); }   }
  function printWeek() {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    let rows = '';
    days.forEach((day, dayIndex) => {
      meals.forEach(meal => {
        const dish = (menus[dayIndex + 
'-'
 + meal.id] || 
''
).trim();
        const present = members.filter(m => { const r = responses[dayIndex + '-' + meal.id + '-' + m.id]; return r && r.status === 'present'; }).map(m => { const r = responses[dayIndex + '-' + meal.id + '-' + m.id]; return m.name + (r && r.guests > 0 ? ' +' + r.guests : ''); });
        rows += '<tr><td>' + day + ' ' + formatDayDate(WEEK_KEY, dayIndex) + '</td><td>' + meal.label + '</td><td>' + esc(dish || '—') + '</td><td>' + esc(present.join(', ') || '—') + '</td></tr>';
      });
    });
    const html = '<html><head><title>Menus de la semaine</title><style>body{font-family:sans-serif;padding:24px;color:#24352B}h1{color:#2E7D5B;font-size:22px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #D8E2D8;padding:8px;text-align:left;font-size:14px}th{background:#DFF2E4}</style></head><body><h1>Menus de la semaine du ' + formatDateKey(WEEK_KEY) + '</h1><table><tr><th>Jour</th><th>Repas</th><th>Menu</th><th>Présents</th></tr>' + rows + '</table></body></html>';
    const w = typeof window !== 'undefined' ? window.open('', '_blank') : null;
    if (!w) { setShareMessage('Autorise les fenêtres pop-up pour imprimer.'); return; }
    w.document.write(html); w.document.close(); w.focus(); w.print();
  }
  const [members, setMembers] = useState<FamilyMemberRow[]>([]);
  const [memberLoadError, setMemberLoadError] = useState<string | null>(null);
  const [foodPreferences, setFoodPreferences] = useState<FoodPreferenceRow[]>([]);
  const [preferencesAvailable, setPreferencesAvailable] = useState(true);
  const [preferencesError, setPreferencesError] = useState<string | null>(null);
  const [mealWishesAvailable, setMealWishesAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [guestsText, setGuestsText] = useState<Record<string, string>>({});
  const [expandedMeals, setExpandedMeals] = useState<Record<string, boolean>>({});
  // Jour courant dans la semaine affichée (0 = lundi), -1 si hors semaine.
  const todayIndex = (() => {
    const currentWeek = getParisWeek(now);
    if (currentWeek.startKey !== WEEK_KEY) return -1;
    const [year, month, day] = currentWeek.startKey.split('-').map(Number);
    const monday = Date.UTC(year, month - 1, day);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now);
    const get = (t: string) => Number(parts.find(part => part.type === t)?.value);
    const today = Date.UTC(get('year'), get('month') - 1, get('day'));
    return Math.round((today - monday) / 86_400_000);
  })();

  const dirtyResponseKeys = useRef<Set<string>>(new Set());
  const dirtyMenuKeys = useRef<Set<string>>(new Set());
  const serverMenus = useRef<Record<string, string>>({});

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

  function canGoNext() {
    return true;
  }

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
    dirtyResponseKeys.current.add(responseKey);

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

  // Rafraîchit l'heure courante sans faire dériver la semaine affichée,
  // pour que la clôture du jeudi 14 h soit prise en compte à l'écran.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    async function load(showLoading: boolean) {
      if (!currentMember?.familyId) {
        setResponses({});
        setMenus({});
        setMembers([]);
        setLoading(false);
        return;
      }

      if (showLoading) setLoading(true);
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

        // Préserve les saisies non encore validées lors d'un rechargement
        // déclenché par le temps réel.
        setResponses(previous => {
          const merged = { ...loadedResponses };
          for (const key of dirtyResponseKeys.current) {
            if (previous[key]) merged[key] = previous[key];
          }
          return merged;
        });

        const loadedMenus: Record<string, string> = {};

        for (const row of (menusResult.data || []) as WeeklyMenuRow[]) {
          loadedMenus[`${row.day_index}-${row.meal_id}`] = row.dish || '';
        }

        serverMenus.current = { ...loadedMenus };

        setMenus(previous => {
          const merged = { ...loadedMenus };
          for (const key of dirtyMenuKeys.current) {
            if (previous[key] !== undefined) merged[key] = previous[key];
          }
          return merged;
        });

        if (admin) {
          const membersResult = await supabase
            .from('family_members')
            .select('id, name')
            .eq('family_id', currentMember.familyId)
            .order('name');

          if (membersResult.error) {
            console.error('Chargement des membres impossible', membersResult.error);
            setMemberLoadError('La liste des membres est indisponible pour le moment.');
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
            console.error('Chargement des préférences impossible', preferencesResult.error);
            setPreferencesAvailable(true);
            setFoodPreferences([]);
            setPreferencesError('Les préférences sont indisponibles pour le moment.');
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
      } catch (error) {
        console.error('Chargement du planning impossible', error);
        setLoadError('Impossible de charger le planning. Vérifie ta connexion, puis réessaie.');
      } finally {
        setLoading(false);
      }
    }

    void load(true);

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
        () => void load(false)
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
        () => void load(false)
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(responseChannel);
      void supabase.removeChannel(menuChannel);
    };
  }, [WEEK_KEY, currentMember?.familyId, admin, reloadKey]);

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
      setFeedback({
        type: 'info',
        message: 'Sondage clôturé : les réponses sont fermées depuis jeudi à 14 h (heure de Paris).',
      });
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
    setFeedback(null);

    try {
      const { error } = await supabase
        .from('meal_responses')
        .upsert(responseData, {
          onConflict: 'family_id,member_id,week_start,day_index,meal_id',
        });

      if (error) throw error;

      dirtyResponseKeys.current.delete(responseKey);
      setFeedback({
        type: 'success',
        message: 'Ta réponse pour ce repas a bien été enregistrée.',
      });
    } catch (error) {
      console.error('Enregistrement de la réponse impossible', error);
      setFeedback({
        type: 'error',
        message: 'Impossible d’enregistrer ta réponse. Vérifie ta connexion, puis réessaie.',
      });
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
      setFeedback({
        type: 'info',
        message: 'Sondage clôturé : les réponses ne peuvent plus être supprimées après jeudi à 14 h (heure de Paris).',
      });
      return;
    }

    const responseKey = `${dayIndex}-${mealId}-${currentMember.id}`;
    setSavingKey(responseKey);
    setFeedback(null);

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

      dirtyResponseKeys.current.delete(responseKey);
      setConfirmDeleteKey(null);
      setResponses(previous => {
        const next = { ...previous };
        delete next[responseKey];
        return next;
      });
      setGuestsText(previous => {
        const next = { ...previous };
        delete next[responseKey];
        return next;
      });
      setFeedback({
        type: 'success',
        message: 'Ta réponse pour ce repas a été supprimée.',
      });
    } catch (error) {
      console.error('Suppression de la réponse impossible', error);
      setFeedback({
        type: 'error',
        message: 'Impossible de supprimer ta réponse. Vérifie ta connexion, puis réessaie.',
      });
    } finally {
      setSavingKey(null);
    }
  }

  async function setAllResponses(status: Status) {
    if (!currentMember?.familyId || !currentMember.id) return;
    if (isSurveyPeriodClosed(WEEK_KEY, new Date())) {
      setFeedback({ type: 'info', message: 'Sondage clôturé : les réponses sont fermées depuis jeudi à 14 h (heure de Paris).' });
      return;
    }
    const rows = days.flatMap((day, dayIndex) =>
      meals.filter(meal => meal.id === 'lunch' || meal.id === 'dinner').map(meal => {
        const existing = responses[dayIndex + '-' + meal.id + '-' + currentMember.id];
        return {
          family_id: currentMember.familyId,
          member_id: currentMember.id,
          week_start: WEEK_KEY,
          day_index: dayIndex,
          meal_id: meal.id,
          status,
          guests: existing?.guests || 0,
          ...(mealWishesAvailable ? { meal_wish: existing?.mealWish || '' } : {}),
        };
      })
    );
    setSavingKey('all-responses');
    setFeedback(null);
    try {
      const { error } = await supabase.from('meal_responses').upsert(rows, {
        onConflict: 'family_id,member_id,week_start,day_index,meal_id',
      });
      if (error) throw error;
      setResponses(previous => {
        const next = { ...previous };
        rows.forEach(row => {
          const key = row.day_index + '-' + row.meal_id + '-' + currentMember.id;
          next[key] = { status, guests: row.guests, mealWish: previous[key]?.mealWish || '' };
        });
        return next;
      });
      setFeedback({ type: 'success', message: status === 'present' ? 'Tu es présent à tous les repas de la semaine.' : 'Tu es absent à tous les repas de la semaine.' });
    } catch (error) {
      console.error('Enregistrement global impossible', error);
      setFeedback({ type: 'error', message: 'Enregistrement impossible. Vérifie ta connexion, puis réessaie.' });
    } finally {
      setSavingKey(null);
    }
  }
  async function saveMenu(dayIndex: number, mealId: string, dish: string) {
    if (
      !currentMember?.familyId ||
      currentMember.role !== 'admin' ||
      !isSurveySlot(dayIndex, mealId)
    ) return;

    const menuKey = `${dayIndex}-${mealId}`;
    if ((serverMenus.current[menuKey] || '') === dish) {
      dirtyMenuKeys.current.delete(menuKey);
      return;
    }

    if (isSurveyPeriodClosed(WEEK_KEY, new Date())) {
      setFeedback({
        type: 'info',
        message: 'Planning clôturé : les menus de cette période ne peuvent plus être modifiés après jeudi à 14 h (heure de Paris).',
      });
      setMenus(previous => ({
        ...previous,
        [menuKey]: serverMenus.current[menuKey] || '',
      }));
      dirtyMenuKeys.current.delete(menuKey);
      return;
    }

    setSavingKey(menuKey);
    setFeedback(null);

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

      serverMenus.current[menuKey] = dish;
      dirtyMenuKeys.current.delete(menuKey);
      setFeedback({
        type: 'success',
        message: 'Le plat prévu a bien été enregistré.',
      });
    } catch (error) {
      console.error('Enregistrement du plat impossible', error);
      setMenus(previous => ({
        ...previous,
        [menuKey]: serverMenus.current[menuKey] || '',
      }));
      dirtyMenuKeys.current.delete(menuKey);
      setFeedback({
        type: 'error',
        message: 'Impossible d’enregistrer le plat. Vérifie ta connexion, puis réessaie.',
      });
    } finally {
      setSavingKey(null);
    }
  }

  function buildMealSummary(dayIndex: number, mealId: string) {
    const key = `${dayIndex}-${mealId}`;
    const people = Object.entries(responses)
      .filter(([storedKey, value]) =>
        storedKey.startsWith(`${key}-`) && value.status === 'present'
      )
      .reduce(
        (total, [, value]) => total + 1 + (value.guests || 0),
        0
      );

    const uncertain = Object.entries(responses)
      .filter(([storedKey, value]) =>
        storedKey.startsWith(`${key}-`) && value.status === 'uncertain'
      ).length;

    const absent = Object.entries(responses)
      .filter(([storedKey, value]) =>
        storedKey.startsWith(`${key}-`) && value.status === 'absent'
      ).length;

    return { key, people, uncertain, absent };
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#2E7D5B" />
        <Text style={styles.loadingText}>Chargement du planning...</Text>
      </View>
    );
  }

  if (loadError) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>Planning indisponible</Text>
        <Text style={styles.errorText}>{loadError}</Text>
        <Pressable
          style={styles.retryButton}
          onPress={() => setReloadKey(previous => previous + 1)}
        >
          <Text style={styles.retryButtonText}>Réessayer</Text>
        </Pressable>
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
          onPress={previousWeek}
          accessibilityLabel="Semaine précédente"
        >
          <Text style={styles.navButtonText}>←</Text>
        </Pressable>

        <View style={styles.weekInfo}>
          <Text style={styles.eyebrow}>REPAS ENSEMBLE</Text>
          <Text style={styles.title}>Planning familial 📅</Text>
          <Text style={styles.subtitle}>
            Du {formatDateKey(week.startKey)} au {formatDateKey(week.endKey)}
          </Text>
        </View>

        <Pressable
          style={[styles.navButton, !canGoNext() && styles.navButtonDisabled]}
          disabled={!canGoNext()}
          onPress={() => canGoNext() && nextWeek()}
          accessibilityLabel="Semaine suivante"
        >
          <Text style={[styles.navButtonText, !canGoNext() && styles.navButtonDisabledText]}>
            →
          </Text>
        </Pressable>
      </View>

      <Text style={styles.greeting}>
        Bonjour{currentMember?.name ? ` ${currentMember.name}` : ''} !
      </Text>

      {feedback ? (
        <Pressable
          style={[
            styles.feedback,
            feedback.type === 'success' && styles.feedbackSuccess,
            feedback.type === 'error' && styles.feedbackError,
            feedback.type === 'info' && styles.feedbackInfo,
          ]}
          onPress={() => setFeedback(null)}
          accessibilityLabel="Fermer le message"
        >
          <Text style={styles.feedbackText}>{feedback.message}</Text>
          <Text style={styles.feedbackClose}>✕</Text>
        </Pressable>
      ) : null}

      <View style={styles.notice}>
        <Text style={styles.noticeText}>
          La semaine va du lundi au dimanche. Les réponses et les menus se clôturent le jeudi {formatThursdayDate(week.startKey)} à 14 h (heure de Paris).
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

      <View style={styles.recapCard}>
        <Text style={styles.recapTitle}>📋 Tes réponses de la semaine</Text>
        <View style={styles.recapRow}>
          <Text style={[styles.recapCell, styles.recapDay, styles.recapHead]}>Jour</Text>
          <Text style={[styles.recapCell, styles.recapHead]}>🥗 Déjeuner</Text>
          <Text style={[styles.recapCell, styles.recapHead]}>🍽️ Dîner</Text>
        </View>
        {days.map((day, dayIndex) => (
          <View key={day} style={styles.recapRow}>
            <Text style={[styles.recapCell, styles.recapDay]}>{day} {formatDayDate(WEEK_KEY, dayIndex)}</Text>
            {meals.filter(meal => meal.id === 'lunch' || meal.id === 'dinner').map(meal => {
              const r = responses[dayIndex + '-' + meal.id + '-' + currentMember?.id];
              const dish = (menus[dayIndex + '-' + meal.id] || '').trim();
              const icon = !r ? '❓' : r.status === 'present' ? '✅' : r.status === 'absent' ? '❌' : '🤔';
              return (
                <Text key={meal.id} style={styles.recapCell}>
                  {icon}{r && r.guests > 0 ? ' +' + r.guests : ''}{dish ? ' · ' + dish : ''}
                </Text>
              );
            })}
          </View>
        ))}
        <View style={styles.recapButtons}>
          <Pressable style={[styles.recapButton, styles.recapButtonPresent]} disabled={surveyClosed || savingKey === 'all-responses'} onPress={() => void setAllResponses('present')}>
            <Text style={styles.recapButtonText}>✅ Présent tout le temps</Text>
          </Pressable>
          <Pressable style={[styles.recapButton, styles.recapButtonAbsent]} disabled={surveyClosed || savingKey === 'all-responses'} onPress={() => void setAllResponses('absent')}>
            <Text style={styles.recapButtonText}>❌ Absent tout le temps</Text>
          </Pressable>
        </View>
        <Text style={styles.recapHint}>✅ présent · ❌ absent · 🤔 incertain · ❓ pas encore répondu. Réponds ou modifie en dessous, le tableau se met à jour tout seul.</Text>
      </View>
      <EquilibreSemaine familyId={currentMember?.familyId} weekStart={WEEK_KEY} />
      <View style={styles.quickActions}>
        <Pressable
          style={[styles.quickActionButton, { minWidth: isTablet ? 140 : 120 }]}
          onPress={() => router.push('/preferences')}
        >
          <Text style={styles.quickActionText}>Mes préférences alimentaires</Text>
        </Pressable>
        <Pressable
          style={[styles.quickActionButton, { minWidth: isTablet ? 140 : 120 }]}
          onPress={() => router.push('/shopping-list')}
        >
          <Text style={styles.quickActionText}>Liste de courses</Text>
        </Pressable>
        <Pressable
          style={[styles.quickActionButton, { minWidth: isTablet ? 140 : 120 }]}
          onPress={() => router.push('/recipes')}
        >
          <Text style={styles.quickActionText}>Carnet de recettes</Text>
        </Pressable>
        <Pressable
          style={[styles.quickActionButton, { minWidth: isTablet ? 140 : 120 }]}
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
            <Text style={[styles.hint, styles.adminCardHint]}>
              Bientôt disponible.
            </Text>
          ) : preferencesError ? (
            <Text style={[styles.errorText, styles.adminCardHint]}>
              {preferencesError}
            </Text>
          ) : foodPreferences.length === 0 ? (
            <Text style={[styles.hint, styles.adminCardHint]}>
              Aucun membre n’a encore enregistré de préférence.
            </Text>
          ) : (
            <View style={styles.adminCardBody}>
              {foodPreferences.map(preference => {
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
              })}
            </View>
          )}
        </View>
      )}

      {!mealWishesAvailable && (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            Les envies de repas arrivent bientôt.
          </Text>
        </View>
      )}

      <View
        style={styles.weekGrid}
      >
        {days.map((day, dayIndex) => {
          const dayMeals = meals.filter(meal =>
            getSurveyMealsForDay(dayIndex).some(slotMeal => slotMeal.id === meal.id)
          );

          return (
            <View
              key={`${day}-${dayIndex}`}
              style={[
                styles.dayColumn,
                dayIndex === todayIndex && styles.dayColumnToday,
                todayIndex >= 0 && dayIndex < todayIndex && styles.dayColumnPast,
              ]}
            >
              <View style={styles.dayHeader}>
                <Text style={styles.dayName}>
                  {day}{dayIndex === todayIndex ? ' · Aujourd’hui' : ''}
                </Text>
                <Text style={styles.dayDate}>
                  {formatDayDate(week.startKey, dayIndex)}
                </Text>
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
                const hasSavedResponse = Boolean(responses[responseKey]);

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
                    <Pressable
                      style={styles.mealCardHeader}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: Boolean(expandedMeals[key]) }}
                      accessibilityLabel={`${meal.label} du ${day}, ${expandedMeals[key] ? 'refermer' : 'déplier'}`}
                      onPress={() =>
                        setExpandedMeals(previous => ({
                          ...previous,
                          [key]: !previous[key],
                        }))
                      }
                    >
                      <Text style={[styles.mealEmoji, { color: meal.accentColor }]}>
                        {meal.emoji}
                      </Text>
                      <View style={styles.mealHeaderText}>
                        <Text style={[styles.mealTitle, { color: meal.accentColor }]}>
                          {meal.label}
                        </Text>
                        <Text style={styles.mealSummary}>
                          {summary.people} {summary.people > 1 ? 'personnes confirmées' : 'personne confirmée'}
                          {menus[key] ? ` · ${menus[key]}` : ' · plat à définir'}
                          {hasSavedResponse ? '' : ' · ta réponse est attendue'}
                        </Text>
                      </View>
                      <Text style={styles.chevron}>{expandedMeals[key] ? '▾' : '▸'}</Text>
                    </Pressable>

                    {expandedMeals[key] ? (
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
                                (hasSavedResponse || dirtyResponseKeys.current.has(responseKey)) &&
                                  response.status === status && styles.statusChipSelected,
                                (hasSavedResponse || dirtyResponseKeys.current.has(responseKey)) &&
                                  response.status === status &&
                                  status === 'absent' && styles.statusChipAbsent,
                                (hasSavedResponse || dirtyResponseKeys.current.has(responseKey)) &&
                                  response.status === status &&
                                  status === 'uncertain' && styles.statusChipUncertain,
                              ]}
                              disabled={surveyClosed || savingKey === responseKey}
                              onPress={() =>
                                updateResponseDraft(dayIndex, meal.id, { status })
                              }
                            >
                              <Text style={[styles.statusChipText, (hasSavedResponse || dirtyResponseKeys.current.has(responseKey)) && response.status === status && styles.statusChipTextSelected]}>
                                {label}
                              </Text>
                            </Pressable>
                          ))}
                        </View>

                        <View style={styles.guestsSection}>
                          <Text style={styles.sectionLabel}>Invités supplémentaires</Text>
                          <TextInput
                            style={styles.input}
                            value={guestsText[responseKey] ?? String(response.guests)}
                            keyboardType="number-pad"
                            onChangeText={value => {
                              const sanitized = value.replace(/[^0-9]/g, '');
                              setGuestsText(previous => ({
                                ...previous,
                                [responseKey]: sanitized,
                              }));
                              updateResponseDraft(dayIndex, meal.id, {
                                guests: Number(sanitized) || 0,
                              });
                            }}
                            editable={!surveyClosed && savingKey !== responseKey}
                            placeholder="0"
                          />
                        </View>

                        {hasSavedResponse && !surveyClosed && (
                          confirmDeleteKey === responseKey ? (
                            <View style={styles.confirmDeleteRow}>
                              <Text style={styles.confirmDeleteText}>
                                Supprimer ta réponse pour ce repas ?
                              </Text>
                              <View style={styles.confirmDeleteButtons}>
                                <Pressable
                                  style={styles.confirmDeleteCancel}
                                  disabled={savingKey === responseKey}
                                  onPress={() => setConfirmDeleteKey(null)}
                                >
                                  <Text style={styles.confirmDeleteCancelText}>Annuler</Text>
                                </Pressable>
                                <Pressable
                                  style={styles.confirmDeleteConfirm}
                                  disabled={savingKey === responseKey}
                                  onPress={() => void deleteResponse(dayIndex, meal.id)}
                                >
                                  <Text style={styles.confirmDeleteConfirmText}>Supprimer</Text>
                                </Pressable>
                              </View>
                            </View>
                          ) : (
                            <Pressable
                              style={styles.deleteResponseButton}
                              onPress={() => setConfirmDeleteKey(responseKey)}
                            >
                              <Text style={styles.deleteResponseText}>
                                Supprimer ma réponse
                              </Text>
                            </Pressable>
                          )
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
                              : 'Bientôt disponible'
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
                          {summary.people} {summary.people > 1 ? 'personnes confirmées' : 'personne confirmée'}
                        </Text>
                        {summary.uncertain > 0 && (
                          <Text style={styles.uncertainText}>
                            {summary.uncertain} {summary.uncertain > 1 ? 'réponses incertaines' : 'réponse incertaine'}
                          </Text>
                        )}
                        {summary.absent > 0 && (
                          <Text style={styles.absentText}>
                            {summary.absent} {summary.absent > 1 ? 'absents' : 'absent'}
                          </Text>
                        )}
                      </View>

                      {admin && (
                        <View style={styles.adminResponsesSection}>
                          <Text style={styles.sectionLabel}>Réponses des membres</Text>
                          {memberLoadError ? (
                            <Text style={styles.errorText}>
                              {memberLoadError}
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
                                      ? `${statusLabels[memberResponse.status]}${memberResponse.status === 'present' && memberResponse.guests > 0 ? ` · ${memberResponse.guests} ${memberResponse.guests > 1 ? 'invités' : 'invité'}` : ''}`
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
                          onChangeText={value => {
                            dirtyMenuKeys.current.add(key);
                            setMenus(previous => ({ ...previous, [key]: value }));
                          }}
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
                    ) : null}
                  </View>
                );
              })}
            </View>
          );
        })}
      </View>
      <Pressable style={styles.helpLink} onPress={shareMenu}>
        <Text style={styles.helpLinkText}>Partager le menu de la semaine</Text>
      </Pressable>
      <Pressable style={styles.helpLink} onPress={printWeek}>
        <Text style={styles.helpLinkText}>Imprimer la semaine (PDF)</Text>
      </Pressable>
      {shareMessage ? <Text style={styles.shareMessage}>{shareMessage}</Text> : null}
<Pressable style={styles.helpLink} onPress={() => router.push('/aide' as never)}>
        <Text style={styles.helpLinkText}>Besoin d&apos;aide ? Voir le tutoriel</Text>
      </Pressable>
      <MessageSecretDimanche />
    </ScrollView>
  );
}

const MESSAGES_SECRET = [
  '🤫 Tu as trouvé le message secret du dimanche. Bonne semaine à toute la famille !',
  '🍲 Secret du dimanche : le meilleur plat, c’est celui qu’on partage.',
  '🌙 Dimanche soir, on range les assiettes et on prépare la semaine ensemble.',
  '❤️ Merci d’avoir répondu au sondage, la famille compte sur toi.',
  '🥖 Astuce secrète : pense à répondre pour la semaine prochaine dès lundi.',
  '🎉 Semaine terminée, place aux bons repas de la semaine qui vient.',
];

type EquilibreRepas = {
  dayIndex: number;
  mealId: string;
  name: string;
  kcal: number | null;
  tags: string[];
};

const ETIQUETTES_EQUILIBRE: Record<string, string> = {
  legumes: '🥦 Légumes',
  proteine: '💪 Protéine',
  feculent: '🍞 Féculent',
  poisson: '🐟 Poisson',
  viande: '🥩 Viande',
  vegetarien: '🌱 Végétarien',
  dessert: '🍰 Dessert',
};

function EquilibreSemaine({ familyId, weekStart }: { familyId?: string; weekStart: string }) {
  const [repas, setRepas] = useState<EquilibreRepas[]>([]);
  const [dailyKcal, setDailyKcal] = useState<number | null>(null);
  const [preferredUnit, setPreferredUnit] = useState('both');

  useEffect(() => {
    if (!familyId) return;
    let annule = false;
    async function charger() {
      const [affectations, recettes, reglages] = await Promise.all([
        supabase.from('weekly_meal_recipes').select('day_index, meal_id, recipe_id').eq('family_id', familyId).eq('week_start', weekStart),
        supabase.from('family_recipes').select('id, name, kcal_per_portion, nutrition_tags').eq('family_id', familyId),
        supabase.from('user_nutrition_settings').select('daily_kcal, preferred_unit').maybeSingle(),
      ]);
      if (annule) return;
      const parId = new Map((recettes.data || []).map(recette => [recette.id, recette]));
      setRepas(
        (affectations.data || [])
          .map(affectation => {
            const recette = parId.get(affectation.recipe_id);
            return recette
              ? {
                  dayIndex: affectation.day_index,
                  mealId: affectation.meal_id,
                  name: recette.name,
                  kcal: recette.kcal_per_portion,
                  tags: recette.nutrition_tags || [],
                }
              : null;
          })
          .filter((item): item is EquilibreRepas => item !== null)
          .sort((a, b) => a.dayIndex - b.dayIndex || a.mealId.localeCompare(b.mealId))
      );
      setDailyKcal(reglages.data?.daily_kcal ?? null);
      setPreferredUnit(reglages.data?.preferred_unit || 'both');
    }
    void charger();
    return () => { annule = true; };
  }, [familyId, weekStart]);

  function energie(kcal: number) {
    const kj = Math.round((kcal * 4.184) / 10) * 10;
    if (preferredUnit === 'kcal') return kcal + ' kcal';
    if (preferredUnit === 'kj') return kj + ' kJ';
    return kcal + ' kcal · ' + kj + ' kJ';
  }

  function repere(kcal: number) {
    if (!dailyKcal) return '';
    const pourcentage = Math.round((kcal / dailyKcal) * 100);
    const mot = pourcentage < 20 ? 'repas léger' : pourcentage <= 35 ? 'repas équilibré en quantité' : pourcentage <= 45 ? 'repas copieux' : 'repas très copieux';
    return ' · ' + pourcentage + ' % de ton besoin · ' + mot;
  }

  const compteEtiquettes = repas.reduce<Record<string, number>>((compte, item) => {
    item.tags.forEach(tag => { compte[tag] = (compte[tag] || 0) + 1; });
    return compte;
  }, {});
  const conseils: string[] = [];
  if (repas.length > 0 && !compteEtiquettes.legumes) conseils.push('Aucun repas avec légumes pour le moment, pense à en ajouter un.');
  if (repas.length >= 4 && !compteEtiquettes.poisson && !compteEtiquettes.vegetarien) conseils.push('Ni poisson ni plat végétarien cette semaine, une idée pour varier ?');
  if (dailyKcal && repas.filter(item => item.kcal !== null && item.kcal / dailyKcal > 0.35).length >= 3) conseils.push('Plusieurs repas copieux pour ton besoin, un repas plus léger équilibrerait la semaine.');

  return (
    <View style={styles.balanceCard}>
      <Text style={styles.balanceTitle}>⚖️ Équilibre de la semaine</Text>
      {repas.length === 0 ? (
        <Text style={styles.balanceText}>
          Affecte des recettes aux repas dans Recettes, rubrique « Recette par repas », et renseigne leurs kcal et étiquettes pour voir l’équilibre ici.
        </Text>
      ) : (
        <>
          {repas.map(item => (
            <Text key={item.dayIndex + '-' + item.mealId} style={styles.balanceText}>
              {days[item.dayIndex]} {item.mealId === 'lunch' ? 'déjeuner' : item.mealId === 'dinner' ? 'dîner' : item.mealId} : {item.name}
              {item.kcal !== null ? ' — ' + energie(item.kcal) + ' par portion' + repere(item.kcal) : ' — kcal non renseignées, estimation incomplète'}
              {item.tags.length > 0 ? ' · ' + item.tags.map(tag => ETIQUETTES_EQUILIBRE[tag] || tag).join(' · ') : ''}
            </Text>
          ))}
          <Text style={styles.balanceText}>
            Étiquettes de la semaine : {Object.keys(ETIQUETTES_EQUILIBRE).map(tag => (ETIQUETTES_EQUILIBRE[tag] || tag) + ' × ' + (compteEtiquettes[tag] || 0)).join(' · ')}
          </Text>
          {conseils.map(conseil => (
            <Text key={conseil} style={styles.balanceAdvice}>💡 {conseil}</Text>
          ))}
          {!dailyKcal ? (
            <Text style={styles.balanceText}>Renseigne ton besoin journalier privé dans Mon compte pour voir chaque repas en pourcentage de ta journée.</Text>
          ) : null}
          <Text style={styles.balanceText}>Repères indicatifs, pas un avis médical. Le petit-déjeuner et les collations ne sont pas comptés.</Text>
        </>
      )}
    </View>
  );
}

function MessageSecretDimanche() {
  const [visible, setVisible] = useState(false);
  const maintenant = new Date();
  const dimancheSoir = maintenant.getDay() === 0 && maintenant.getHours() >= 18;
  if (!dimancheSoir) return null;
  const semaine = Math.floor(maintenant.getTime() / (7 * 24 * 60 * 60 * 1000));
  const message = MESSAGES_SECRET[semaine % MESSAGES_SECRET.length];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Message secret du dimanche"
      onPress={() => setVisible(true)}
      style={styles.secretBox}
    >
      <Text style={styles.secretText}>
        {visible ? message : '🤫 Un secret du dimanche… touche pour le découvrir'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  recapCard: { backgroundColor: '#FFFFFF', borderColor: '#DFF2E4', borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 14 },
  recapTitle: { color: '#2E7D5B', fontSize: 16, fontWeight: '800', marginBottom: 8 },
  recapRow: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#EEF3EE', paddingVertical: 6 },
  recapCell: { flex: 1, color: '#24352B', fontSize: 13, lineHeight: 18, paddingRight: 6 },
  recapDay: { flex: 0.9, fontWeight: '700' },
  recapHead: { color: '#4A6B5A', fontWeight: '800' },
  recapHint: { color: '#4A6B5A', fontSize: 12, lineHeight: 17, marginTop: 8 },
  recapButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  recapButton: { flex: 1, minWidth: 150, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 10, alignItems: 'center' },
  recapButtonPresent: { backgroundColor: '#DFF2E4' },
  recapButtonAbsent: { backgroundColor: '#FDE3E1' },
  recapButtonText: { color: '#24352B', fontWeight: '800', fontSize: 14 },
  balanceCard: { backgroundColor: '#DCEBFA', borderColor: '#3A7BD5', borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 14 },
  balanceTitle: { color: '#24507E', fontSize: 16, fontWeight: '800', marginBottom: 8 },
  balanceText: { color: '#24352B', fontSize: 13, lineHeight: 19, marginTop: 4 },
  balanceAdvice: { color: '#24507E', fontSize: 13, lineHeight: 19, marginTop: 6, fontWeight: '700' },
  secretBox: { backgroundColor: '#FDE3E1', borderColor: '#D64541', borderWidth: 1, borderStyle: 'dashed', borderRadius: 14, padding: 14, marginTop: 14, alignItems: 'center' },
  secretText: { color: '#8A2F2C', fontSize: 14, textAlign: 'center' },
  container: {
    flex: 1,
    backgroundColor: '#FFF9F2',
  },
  content: {
    padding: 16,
    paddingTop: 96,
    paddingBottom: 90,
    maxWidth: 860,
    width: '100%',
    alignSelf: 'center',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    padding: 24,
  },
  loadingText: {
    color: '#4A6B5A',
    fontSize: 15,
    fontWeight: '600',
  },
  errorTitle: {
    color: '#24352B',
    fontSize: 20,
    fontWeight: '800',
  },
  errorText: {
    color: '#D64541',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
  },
  retryButton: {
    backgroundColor: '#2E7D5B',
    borderRadius: 11,
    paddingVertical: 12,
    paddingHorizontal: 24,
    marginTop: 8,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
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
    borderColor: '#DFF2E4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navButtonDisabled: {
    opacity: 0.4,
    borderColor: '#EAF4EC',
  },
  navButtonText: {
    fontSize: 20,
    color: '#2E7D5B',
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
    color: '#24352B',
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
    color: '#24352B',
    marginTop: 10,
    marginBottom: 10,
  },
  feedback: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 14,
    borderRadius: 13,
    marginBottom: 14,
    borderWidth: 1,
  },
  feedbackSuccess: {
    backgroundColor: '#DFF2E4',
    borderColor: '#B9D2B4',
  },
  feedbackError: {
    backgroundColor: '#FDE3E1',
    borderColor: '#F5B8B3',
  },
  feedbackInfo: {
    backgroundColor: '#FFF3E4',
    borderColor: '#F7E3C8',
  },
  feedbackText: {
    flex: 1,
    color: '#24352B',
    fontWeight: '600',
    fontSize: 13,
    lineHeight: 19,
  },
  feedbackClose: {
    color: '#4A6B5A',
    fontWeight: '800',
    fontSize: 14,
  },
  notice: {
    backgroundColor: '#DFF2E4',
    padding: 14,
    borderRadius: 13,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#DFF2E4',
  },
  noticeClosed: {
    backgroundColor: '#FFF3E4',
    padding: 14,
    borderRadius: 13,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#F7E3C8',
  },
  noticeText: {
    color: '#2E7D5B',
    fontWeight: '600',
    fontSize: 13,
    lineHeight: 19,
  },
  noticeTextClosed: {
    color: '#B5761F',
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
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#DFF2E4',
    elevation: 1,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  quickActionText: {
    color: '#2E7D5B',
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
    borderColor: '#EAF4EC',
    elevation: 2,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
  },
  adminHeader: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#EAF4EC',
  },
  adminTitle: {
    color: '#24352B',
    fontSize: 17,
    fontWeight: '800',
  },
  adminCardBody: {
    padding: 16,
    paddingTop: 10,
  },
  adminCardHint: {
    padding: 16,
  },
  adminResponsesSection: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#DFF2E4',
  },
  memberResponse: {
    backgroundColor: '#FFF9F2',
    borderRadius: 8,
    padding: 9,
    marginTop: 6,
  },
  memberResponseText: {
    color: '#4A6B5A',
    fontSize: 12,
    lineHeight: 18,
  },
  memberWish: {
    color: '#78847B',
    fontSize: 12,
    marginTop: 3,
  },
  weekGrid: {
    flexDirection: 'column',
    gap: 16,
  },
  dayColumnToday: {
    borderColor: '#2E7D5B',
    borderWidth: 2,
  },
  dayColumnPast: {
    opacity: 0.65,
  },
  mealHeaderText: {
    flex: 1,
    marginLeft: 8,
  },
  mealSummary: {
    color: '#4A6B5A',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  chevron: {
    color: '#2E7D5B',
    fontSize: 18,
    fontWeight: '800',
    paddingHorizontal: 6,
  },
  dayColumn: {
    
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#EAF4EC',
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
  },
  dayHeader: {
    backgroundColor: '#2E7D5B',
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
    backgroundColor: '#FFF9F2',
    borderRadius: 14,
    padding: 14,
    margin: 12,
    marginTop: 12,
    borderLeftWidth: 4,
    elevation: 1,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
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
    flex: 1,
    fontSize: 16,
    fontWeight: '800',
    color: '#24352B',
    marginLeft: 8,
  },
  incompleteBadge: {
    backgroundColor: '#C47F2A',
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
    color: '#4A6B5A',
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
    borderColor: '#DFF2E4',
  },
  statusChipSelected: {
    backgroundColor: '#2E7D5B',
    borderColor: '#2E7D5B',
  },
  statusChipAbsent: {
    backgroundColor: '#D64541',
    borderColor: '#D64541',
  },
  statusChipUncertain: {
    backgroundColor: '#C47F2A',
    borderColor: '#C47F2A',
  },
  statusChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#4A6B5A',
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
    borderColor: '#DFF2E4',
    borderRadius: 10,
    padding: 12,
    color: '#24352B',
    fontSize: 14,
  },
  readOnly: {
    backgroundColor: '#F0F1ED',
    color: '#78847B',
  },
  validateButton: {
    backgroundColor: '#2E7D5B',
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
    color: '#2E7D5B',
    fontWeight: '800',
    fontSize: 15,
  },
  uncertainText: {
    color: '#C47F2A',
    fontSize: 12,
    fontWeight: '700',
  },
  absentText: {
    color: '#D64541',
    fontSize: 12,
    fontWeight: '700',
  },
  deleteResponseButton: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingVertical: 4,
  },
  deleteResponseText: {
    color: '#D64541',
    fontSize: 11,
    fontWeight: '700',
  },
  confirmDeleteRow: {
    marginTop: 8,
    gap: 8,
  },
  confirmDeleteText: {
    color: '#24352B',
    fontSize: 12,
    fontWeight: '700',
  },
  confirmDeleteButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  confirmDeleteCancel: {
    flex: 1,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFF2E4',
    alignItems: 'center',
  },
  confirmDeleteCancelText: {
    color: '#4A6B5A',
    fontSize: 12,
    fontWeight: '700',
  },
  confirmDeleteConfirm: {
    flex: 1,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#D64541',
    alignItems: 'center',
  },
  confirmDeleteConfirmText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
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
  helpLink: { alignItems: 'center', paddingVertical: 18 },
  shareMessage: { textAlign: 'center', color: '#2E7D5B', fontSize: 14, paddingBottom: 12 },
  helpLinkText: { color: '#2E7D5B', fontWeight: '700', fontSize: 14, textDecorationLine: 'underline' },
});
