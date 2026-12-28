import { router } from 'expo-router';
import { trackActivation } from '@/lib/activation';
import { useCurrentMember } from '@/contexts/UserContext';
import {
  birthdayGuestSuggestion,
  birthdayMembersOn,
} from '@/lib/birthdays';
import { isReadOnlyMember } from '@/lib/member-access';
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
  SURVEY_CLOSE_LABEL,
} from '@/lib/week';
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { InstallPrompt } from '@/components/install-prompt';
import Animated, {
  FadeIn,
  FadeInDown,
  SlideInLeft,
  SlideInRight,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  StyleProp,
  Text,
  TextInput,
  View,
  ViewStyle,
} from 'react-native';
import {
  WEEK_TEMPLATES,
  type WeekTemplate,
} from '@/lib/week-templates';
import {
  buildWeekPrintHtml,
  type WeekPrintRow,
} from '@/lib/week-print';
import {
  buildSmsMenuUrl,
  buildWeeklyMenuMessage,
  buildWhatsAppMenuUrl,
  WeeklyMenuEntry,
} from '@/lib/weekly-menu-share';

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

type WeekEventRow = {
  event_date: string;
  title: string;
};

type DietaryAlert = {
  term: string;
  kind: 'allergie' | 'aliment évité' | 'restriction';
  member: string;
};

type AssignmentStatus = 'pending' | 'done' | 'skipped';

type AssignmentRow = {
  id: string;
  meal_date: string;
  meal_id: string;
  member_id: string;
  status: AssignmentStatus;
};

type BirthdayRow = {
  id: string;
  name: string;
  birth_date: string | null;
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

function addDaysToKey(startKey: string, dayIndex: number): string {
  const [year, month, day] = startKey.split('-').map(Number);
  if (!year || !month || !day) return startKey;
  const date = new Date(Date.UTC(year, month - 1, day + dayIndex));
  return date.toISOString().slice(0, 10);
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

// case simple repas : present, absent, invites
export default function PlanningScreen() {
  const { currentMember, authUserId } = useCurrentMember();

  const [selectedWeek, setSelectedWeek] = useState<Date>(() => new Date());
  const [now, setNow] = useState<Date>(() => new Date());
  const [reloadKey, setReloadKey] = useState(0);
  const week = getParisWeek(selectedWeek);
  const WEEK_KEY = week.startKey;
  const previousPeriodClosedToday = didSurveyCloseToday(now);
  const surveyClosed = isSurveyPeriodClosed(WEEK_KEY, now);

  const [responses, setResponses] = useState<Record<string, Response>>({});
  const [menus, setMenus] = useState<Record<string, string>>({});
  const [weekEvents, setWeekEvents] = useState<WeekEventRow[]>([]);
  const [memberBirthdays, setMemberBirthdays] = useState<BirthdayRow[]>([]);
  const [assignments, setAssignments] = useState<Record<string, AssignmentRow>>({});
  const [assignOpen, setAssignOpen] = useState(false);
  const [dietaryAlerts, setDietaryAlerts] = useState<DietaryAlert[]>([]);
  const [mealWishesAvailable, setMealWishesAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [guestsText, setGuestsText] = useState<Record<string, string>>({});
  const [weekDirection, setWeekDirection] = useState<'prev' | 'next' | null>(null);
  const [flashMealKey, setFlashMealKey] = useState<string | null>(null);
  const [recapOpen, setRecapOpen] = useState(false);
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
  const readOnly = isReadOnlyMember(currentMember);

  const previousWeek = useCallback(() => {
    setWeekDirection('prev');
    setSelectedWeek(prev => {
      const d = new Date(prev);
      d.setUTCDate(d.getUTCDate() - 7);
      return d;
    });
  }, []);

  const nextWeek = useCallback(() => {
    setWeekDirection('next');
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
      readOnly ||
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

  // Efface le flash de validation après l'animation.
  useEffect(() => {
    if (!flashMealKey) return;
    const timer = setTimeout(() => setFlashMealKey(null), 900);
    return () => clearTimeout(timer);
  }, [flashMealKey]);

  // Pré-remplit les invités suggérés par les anniversaires du jour :
  // un brouillon par repas concerné, jamais par-dessus une réponse
  // existante (brouillon ou enregistrée). Le brouillon n'est persisté
  // que si la personne enregistre ensuite sa présence.
  useEffect(() => {
    if (readOnly || !currentMember?.id || memberBirthdays.length === 0) {
      return;
    }
    const suggestions: {
      dayIndex: number;
      mealId: string;
      guests: number;
    }[] = [];
    for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
      const dayKey = addDaysToKey(WEEK_KEY, dayIndex);
      const guests = birthdayGuestSuggestion(
        memberBirthdays,
        dayKey,
        currentMember.id
      );
      if (guests <= 0) continue;
      for (const slotMeal of getSurveyMealsForDay(dayIndex)) {
        suggestions.push({ dayIndex, mealId: slotMeal.id, guests });
      }
    }
    if (suggestions.length === 0) return;
    setResponses(previous => {
      let changed = false;
      const next = { ...previous };
      for (const suggestion of suggestions) {
        const key = `${suggestion.dayIndex}-${suggestion.mealId}-${currentMember.id}`;
        if (key in next) continue;
        next[key] = {
          status: 'uncertain',
          guests: suggestion.guests,
          mealWish: '',
        };
        dirtyResponseKeys.current.add(key);
        changed = true;
      }
      return changed ? next : previous;
    });
  }, [memberBirthdays, currentMember?.id, readOnly, WEEK_KEY]);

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
        setAssignments({});
        setWeekEvents([]);
        setMemberBirthdays([]);
        setLoading(false);
        return;
      }

      if (showLoading) setLoading(true);
      setLoadError(null);

      try {
        const [responsesResult, menusResult, eventsResult, membersResult, assignmentsResult, dietaryResult] =
          await Promise.all([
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

            supabase
              .from('family_events')
              .select('event_date, title')
              .eq('family_id', currentMember.familyId)
              .gte('event_date', WEEK_KEY)
              .lte('event_date', week.endKey),

            supabase
              .from('family_members')
              .select('id, name, birth_date')
              .eq('family_id', currentMember.familyId),

            supabase
              .from('meal_assignments')
              .select('id, meal_date, meal_id, member_id, status')
              .eq('family_id', currentMember.familyId)
              .gte('meal_date', WEEK_KEY)
              .lte('meal_date', week.endKey),

            supabase
              .from('food_preferences')
              .select('member_id, allergies, dislikes, restrictions')
              .eq('family_id', currentMember.familyId),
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

        if (!eventsResult.error) {
          setWeekEvents((eventsResult.data || []) as WeekEventRow[]);
        }
        if (!membersResult.error) {
          setMemberBirthdays((membersResult.data || []) as BirthdayRow[]);
        }
        if (!assignmentsResult.error) {
          const loaded: Record<string, AssignmentRow> = {};
          for (const row of (assignmentsResult.data || []) as AssignmentRow[]) {
            const dayIndex = Math.round(
              (Date.parse(`${row.meal_date}T00:00:00Z`) -
                Date.parse(`${WEEK_KEY}T00:00:00Z`)) /
                86_400_000
            );
            if (dayIndex >= 0 && dayIndex < days.length) {
              loaded[`${dayIndex}-${row.meal_id}`] = row;
            }
          }
          setAssignments(loaded);
        }
        if (!dietaryResult.error) {
          const nameById = new Map(
            ((membersResult.data || []) as { id: string; name: string }[]).map(
              member => [member.id, member.name]
            )
          );
          const alerts: DietaryAlert[] = [];
          const seen = new Set<string>();
          const pushTerms = (
            terms: unknown,
            kind: DietaryAlert['kind'],
            memberId: string
          ) => {
            if (!Array.isArray(terms)) return;
            const member = nameById.get(memberId) || 'Un membre';
            for (const raw of terms) {
              const term = String(raw).trim().toLowerCase();
              if (!term) continue;
              const dedupe = `${kind}:${term}`;
              if (seen.has(dedupe)) continue;
              seen.add(dedupe);
              alerts.push({ term, kind, member });
            }
          };
          for (const row of dietaryResult.data || []) {
            pushTerms(row.allergies, 'allergie', row.member_id);
            pushTerms(row.dislikes, 'aliment évité', row.member_id);
            pushTerms(row.restrictions, 'restriction', row.member_id);
          }
          setDietaryAlerts(alerts);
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
  }, [WEEK_KEY, week.endKey, currentMember?.familyId, admin, reloadKey]);

  const menuShareEntries = useMemo<WeeklyMenuEntry[]>(() => {
    const entries: WeeklyMenuEntry[] = [];
    for (let dayIndex = 0; dayIndex < days.length; dayIndex += 1) {
      for (const meal of meals) {
        const dish = (menus[`${dayIndex}-${meal.id}`] || '').trim();
        if (!dish) continue;
        entries.push({
          dayLabel: days[dayIndex],
          dateLabel: formatDayDate(week.startKey, dayIndex),
          mealLabel: meal.label,
          emoji: meal.emoji,
          dish,
        });
      }
    }
    return entries;
  }, [menus, week.startKey]);

  const menuShareMessage = useMemo(
    () =>
      buildWeeklyMenuMessage(
        menuShareEntries,
        `du ${formatDateKey(week.startKey)} au ${formatDateKey(week.endKey)}`
      ),
    [menuShareEntries, week.startKey, week.endKey]
  );

  async function shareWeeklyMenu() {
    if (!menuShareMessage) return;
    try {
      if (Platform.OS === 'web') {
        const nav = navigator as Navigator & {
          share?: (data: { text: string }) => Promise<void>;
          clipboard?: { writeText?: (text: string) => Promise<void> };
        };
        if (nav.share) {
          try {
            await nav.share({ text: menuShareMessage });
            return;
          } catch (error) {
            if (error instanceof Error && error.name === 'AbortError') return;
          }
        }
        if (nav.clipboard?.writeText) {
          await nav.clipboard.writeText(menuShareMessage);
          setFeedback({
            type: 'success',
            message: 'Menu copié. Colle-le dans WhatsApp ou SMS pour l’envoyer.',
          });
          return;
        }
        setFeedback({
          type: 'info',
          message: 'Le partage n’est pas disponible ici. Utilise WhatsApp ou SMS.',
        });
        return;
      }

      await Share.share({ message: menuShareMessage });
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';
      setFeedback({
        type: 'error',
        message: detail
          ? `Partage impossible : ${detail}`
          : 'Partage impossible. Réessaie dans un instant.',
      });
    }
  }

  function openMenuChannel(channel: 'whatsapp' | 'sms') {
    if (!menuShareMessage) return;
    const target =
      channel === 'whatsapp'
        ? buildWhatsAppMenuUrl(menuShareMessage)
        : buildSmsMenuUrl(menuShareMessage);

    try {
      if (Platform.OS === 'web') {
        window.open(
          target,
          channel === 'whatsapp' ? '_blank' : '_self',
          'noopener'
        );
        return;
      }
      void Linking.openURL(target).catch(error => {
        const detail = error instanceof Error ? error.message : '';
        setFeedback({
          type: 'error',
          message: detail
            ? `Impossible d’ouvrir ${
                channel === 'whatsapp' ? 'WhatsApp' : 'Messages'
              } : ${detail}`
            : `Impossible d’ouvrir ${
                channel === 'whatsapp' ? 'WhatsApp' : 'Messages'
              }.`,
        });
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';
      setFeedback({
        type: 'error',
        message: detail
          ? `Impossible d’ouvrir le lien : ${detail}`
          : 'Impossible d’ouvrir le lien.',
      });
    }
  }

  function updateMenuDraft(dayIndex: number, mealId: string, dish: string) {
    if (!admin || isSurveyPeriodClosed(WEEK_KEY, new Date())) return;
    const key = `${dayIndex}-${mealId}`;
    dirtyMenuKeys.current.add(key);
    setMenus(previous => ({ ...previous, [key]: dish }));
  }

  async function saveMenu(
    dayIndex: number,
    mealId: string,
    dishOverride?: string
  ) {
    if (!admin || !currentMember?.familyId) return;
    if (isSurveyPeriodClosed(WEEK_KEY, new Date())) {
      setFeedback({
        type: 'info',
        message: `Menus clôturés : les plats ne sont plus modifiables depuis ${SURVEY_CLOSE_LABEL}.`,
      });
      return;
    }

    const key = `${dayIndex}-${mealId}`;
    const dish = (dishOverride ?? menus[key] ?? '').trim();
    const serverDish = (serverMenus.current[key] || '').trim();
    if (dish === serverDish) {
      dirtyMenuKeys.current.delete(key);
      return;
    }

    setSavingKey(`menu-${key}`);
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

      dirtyMenuKeys.current.delete(key);
      serverMenus.current[key] = dish;
      setMenus(previous => ({ ...previous, [key]: dish }));
      if (!dishOverride) {
        setFeedback({
          type: 'success',
          message: 'Le plat du repas a été enregistré.',
        });
      }
    } catch (error) {
      console.error('Enregistrement du menu impossible', error);
      setFeedback({
        type: 'error',
        message: 'Impossible d’enregistrer le plat. Vérifie ta connexion, puis réessaie.',
      });
    } finally {
      setSavingKey(null);
    }
  }

  async function applyWeekTemplate(template: WeekTemplate) {
    if (!admin || !currentMember?.familyId) return;
    if (isSurveyPeriodClosed(WEEK_KEY, new Date())) {
      setFeedback({
        type: 'info',
        message: `Menus clôturés : les plats ne sont plus modifiables depuis ${SURVEY_CLOSE_LABEL}.`,
      });
      return;
    }

    setSavingKey('week-template');
    setFeedback(null);

    try {
      const rows = Object.entries(template.dishes).map(([key, dish]) => {
        const [dayPart, mealPart] = key.split('-');
        return {
          family_id: currentMember.familyId,
          week_start: WEEK_KEY,
          day_index: Number(dayPart),
          meal_id: mealPart,
          dish,
        };
      });

      const { error } = await supabase
        .from('weekly_menus')
        .upsert(rows, {
          onConflict: 'family_id,week_start,day_index,meal_id',
        });

      if (error) throw error;

      dirtyMenuKeys.current.clear();
      const applied: Record<string, string> = {};
      for (const row of rows) {
        const key = `${row.day_index}-${row.meal_id}`;
        applied[key] = row.dish;
        serverMenus.current[key] = row.dish;
      }
      setMenus(previous => ({ ...previous, ...applied }));
      setFeedback({
        type: 'success',
        message: `Semaine « ${template.label} » appliquée. Tu peux modifier chaque plat.`,
      });
    } catch (error) {
      console.error('Application de la semaine type impossible', error);
      setFeedback({
        type: 'error',
        message: 'Impossible d’appliquer la semaine type. Vérifie ta connexion, puis réessaie.',
      });
    } finally {
      setSavingKey(null);
    }
  }

  const ASSIGNMENT_NEXT: Record<AssignmentStatus, AssignmentStatus> = {
    pending: 'done',
    done: 'skipped',
    skipped: 'pending',
  };

  async function saveAssignment(
    dayIndex: number,
    mealId: string,
    memberId: string,
    status: AssignmentStatus
  ) {
    // assigned_by référence auth.users : on envoie l'id du compte,
    // pas l'id du membre familial.
    if (!authUserId || !currentMember?.familyId || !currentMember.id) return;

    const slotKey = `${dayIndex}-${mealId}`;
    const existing = assignments[slotKey];
    const isMine = existing?.member_id === currentMember.id;

    // Un membre non admin ne peut que faire avancer sa propre tâche.
    if (!admin && !(existing && isMine)) return;
    // Seul l'admin (ou le membre concerné pour le statut) peut changer
    // l'attribution elle-même.
    if (!admin && existing && existing.member_id !== memberId) return;

    setSavingKey(`assign-${slotKey}`);
    setFeedback(null);

    try {
      if (existing) {
        const { error } = await supabase
          .from('meal_assignments')
          .update({
            member_id: memberId,
            status,
            assigned_by: authUserId,
          })
          .eq('id', existing.id);
        if (error) throw error;
        setAssignments(previous => ({
          ...previous,
          [slotKey]: { ...existing, member_id: memberId, status },
        }));
      } else {
        const { data, error } = await supabase
          .from('meal_assignments')
          .insert({
            family_id: currentMember.familyId,
            meal_date: addDaysToKey(WEEK_KEY, dayIndex),
            meal_id: mealId,
            member_id: memberId,
            status,
            assigned_by: authUserId,
          })
          .select('id, meal_date, meal_id, member_id, status')
          .single();
        if (error) throw error;
        if (data) {
          setAssignments(previous => ({
            ...previous,
            [slotKey]: data as AssignmentRow,
          }));
        }
      }
    } catch (error) {
      console.error('Enregistrement de la tâche impossible', error);
      setFeedback({
        type: 'error',
        message: 'Impossible d’enregistrer la répartition. Réessaie.',
      });
    } finally {
      setSavingKey(null);
    }
  }

  function handleAssignmentTap(dayIndex: number, mealId: string, memberId: string) {
    const slotKey = `${dayIndex}-${mealId}`;
    const existing = assignments[slotKey];
    if (!existing) {
      void saveAssignment(dayIndex, mealId, memberId, 'pending');
      return;
    }
    if (existing.member_id === memberId) {
      void saveAssignment(
        dayIndex,
        mealId,
        memberId,
        ASSIGNMENT_NEXT[existing.status] || 'pending'
      );
      return;
    }
    void saveAssignment(dayIndex, mealId, memberId, 'pending');
  }

  async function removeAssignment(dayIndex: number, mealId: string) {
    const slotKey = `${dayIndex}-${mealId}`;
    const existing = assignments[slotKey];
    if (!existing || !currentMember?.familyId) return;
    setSavingKey(`assign-${slotKey}`);
    try {
      const { error } = await supabase
        .from('meal_assignments')
        .delete()
        .eq('id', existing.id)
        .eq('family_id', currentMember.familyId);
      if (error) throw error;
      setAssignments(previous => {
        const next = { ...previous };
        delete next[slotKey];
        return next;
      });
    } catch {
      setFeedback({
        type: 'error',
        message: 'Impossible de retirer la tâche. Réessaie.',
      });
    } finally {
      setSavingKey(null);
    }
  }

  // Termes des préférences alimentaires de la famille présents dans
  // un nom de plat (limites de mots, insensible à la casse).
  function dishWarnings(dish: string): string[] {
    const text = dish.toLowerCase();
    const hits = new Set<string>();
    for (const alert of dietaryAlerts) {
      const escaped = alert.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern = new RegExp(
        `(^|[^a-zàâäéèêëïîôùûüç])${escaped}([^a-zàâäéèêëïîôùûüç]|$)`,
        'i'
      );
      if (pattern.test(text)) {
        hits.add(`${alert.kind} « ${alert.term} » (${alert.member})`);
      }
    }
    return [...hits];
  }

  async function saveResponse(
    dayIndex: number,
    mealId: string,
    quickStatus?: Status
  ) {
    if (
      readOnly ||
      !currentMember?.familyId ||
      !currentMember.id ||
      !isSurveySlot(dayIndex, mealId)
    ) return;
    if (isSurveyPeriodClosed(WEEK_KEY, new Date())) {
      setFeedback({
        type: 'info',
        message: `Sondage clôturé : les réponses sont fermées depuis ${SURVEY_CLOSE_LABEL}.`,
      });
      return;
    }

    const responseKey = `${dayIndex}-${mealId}-${currentMember.id}`;

    const existing = responses[responseKey] || {
      status: 'uncertain' as Status,
      guests: 0,
      mealWish: '',
    };
    const response = quickStatus
      ? { ...existing, status: quickStatus }
      : existing;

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

      trackActivation('first_response', `first_response_${currentMember.id}`);
      dirtyResponseKeys.current.delete(responseKey);
      setResponses(previous => ({
        ...previous,
        [responseKey]: {
          status: response.status,
          guests: response.guests,
          mealWish: response.mealWish,
        },
      }));
      setFlashMealKey(`${dayIndex}-${mealId}`);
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
      readOnly ||
      !currentMember?.familyId ||
      !currentMember.id ||
      !isSurveySlot(dayIndex, mealId)
    ) return;
    if (isSurveyPeriodClosed(WEEK_KEY, new Date())) {
      setFeedback({
        type: 'info',
        message: `Sondage clôturé : les réponses ne peuvent plus être supprimées après ${SURVEY_CLOSE_LABEL}.`,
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
    if (readOnly) return;
    if (!currentMember?.familyId || !currentMember.id) return;
    if (isSurveyPeriodClosed(WEEK_KEY, new Date())) {
      setFeedback({ type: 'info', message: `Sondage clôturé : les réponses sont fermées depuis ${SURVEY_CLOSE_LABEL}.` });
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

  // Tableau « À faire pour démarrer » : calculé depuis les vraies
  // données, il disparaît tout seul quand la famille est active.
  const onboardingSteps = useMemo(() => {
    if (!currentMember?.id) return [];
    const myAnswered = Object.entries(responses).some(
      ([key, value]) =>
        key.endsWith(`-${currentMember.id}`) &&
        (value.status === 'present' || value.status === 'absent')
    );
    const hasMenu = Object.values(menus).some(dish => dish.trim().length > 0);
    return [
      {
        done: myAnswered,
        label: 'Réponds au sondage de la semaine',
        hint: 'dis qui mange, quand — en 1 tap par repas',
      },
      {
        done: memberBirthdays.length > 1,
        label: 'Invite un membre de ta famille',
        hint: 'onglet Famille → Invitations, lien ou QR code',
      },
      {
        done: hasMenu,
        label: 'Choisis les menus de la semaine',
        hint: 'un plat par jour, la liste de courses suit',
      },
    ];
  }, [responses, menus, memberBirthdays.length, currentMember?.id]);
  const onboardingDoneCount = onboardingSteps.filter(s => s.done).length;
  const onboardingActive =
    !readOnly && onboardingSteps.length > 0 && onboardingDoneCount < onboardingSteps.length;

  const hasAnyMenu = Object.values(menus).some(dish => dish.trim().length > 0);

  const weekPrintRows = useMemo<WeekPrintRow[]>(() => {
    const rows: WeekPrintRow[] = [];
    for (let dayIndex = 0; dayIndex < days.length; dayIndex += 1) {
      for (const meal of meals.filter(meal =>
        getSurveyMealsForDay(dayIndex).some(slot => slot.id === meal.id)
      )) {
        const key = `${dayIndex}-${meal.id}`;
        rows.push({
          day: days[dayIndex],
          date: formatDayDate(WEEK_KEY, dayIndex),
          meal: meal.label,
          dish: (menus[key] || '').trim(),
          people: buildMealSummary(dayIndex, meal.id).people,
        });
      }
    }
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menus, responses, WEEK_KEY]);

  // « Que cuisiner ce soir ? » : idées de plats pas encore au menu
  // cette semaine, puisées dans les semaines types.
  const dinnerIdeas = useMemo(() => {
    if (todayIndex < 0 || !admin || surveyClosed) return [];
    const used = new Set(
      Object.values(menus).map(dish => dish.trim().toLowerCase())
    );
    const pool = WEEK_TEMPLATES.flatMap(template =>
      Object.entries(template.dishes)
        .filter(([key]) => key.endsWith('-dinner'))
        .map(([, dish]) => dish)
    ).filter(dish => !used.has(dish.toLowerCase()));
    if (pool.length === 0) return [];
    const start = todayIndex % pool.length;
    return Array.from({ length: Math.min(3, pool.length) }, (_, i) =>
      pool[(start + i * 5) % pool.length]
    );
  }, [menus, todayIndex, admin, surveyClosed]);

  function applyDinnerIdea(dish: string) {
    if (todayIndex < 0) return;
    updateMenuDraft(todayIndex, 'dinner', dish);
    void saveMenu(todayIndex, 'dinner', dish);
  }

  function printWeek() {
    if (Platform.OS !== 'web') return;
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(
      buildWeekPrintHtml(
        weekPrintRows,
        `du ${formatDateKey(week.startKey)} au ${formatDateKey(week.endKey)}`
      )
    );
    win.document.close();
    win.focus();
    win.print();
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#B45309" />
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

      <View style={styles.quickLinksRow}>
        <Pressable
          style={styles.quickLink}
          onPress={() => router.push('/courses' as never)}
        >
          <Text style={styles.quickLinkText}>🛒 Courses & stock</Text>
        </Pressable>
        {Platform.OS === 'web' ? (
          <Pressable style={styles.quickLink} onPress={printWeek}>
            <Text style={styles.quickLinkText}>🖨️ Imprimer / PDF</Text>
          </Pressable>
        ) : null}
      </View>

      <InstallPrompt />

      <Text style={styles.greeting}>
        Bonjour{currentMember?.name ? ` ${currentMember.name}` : ''} !
      </Text>

      {todayIndex >= 0 ? (
        <View style={styles.todayMenuCard}>
          <Text style={styles.todayMenuTitle}>🍽️ Menu du jour</Text>
          {SURVEY_MEALS.map(meal => {
            const dish = (menus[`${todayIndex}-${meal.id}`] || '').trim();
            return (
              <Text key={meal.id} style={styles.todayMenuLine}>
                {meal.label} : {dish || 'à définir'}
              </Text>
            );
          })}
        </View>
      ) : null}

      {dinnerIdeas.length > 0 ? (
        <View style={styles.ideaCard}>
          <Text style={styles.ideaTitle}>💡 Que cuisiner ce soir ?</Text>
          <Text style={styles.ideaHint}>
            Idées pas encore au menu cette semaine — touche pour remplir le dîner d’aujourd’hui.
          </Text>
          <View style={styles.ideaRow}>
            {dinnerIdeas.map(dish => (
              <Pressable
                key={dish}
                style={styles.ideaChip}
                onPress={() => applyDinnerIdea(dish)}
                accessibilityLabel={`Choisir ${dish} pour le dîner d’aujourd’hui`}
              >
                <Text style={styles.ideaChipText}>{dish}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {menuShareMessage ? (
        <View style={styles.menuShareCard}>
          <Text style={styles.menuShareTitle}>📤 Partager le menu de la semaine</Text>
          <Text style={styles.menuShareHint}>
            Le menu prévu est envoyé par message, jour par jour.
          </Text>
          <View style={styles.menuShareButtons}>
            <Pressable
              style={[styles.menuShareButton, styles.menuShareButtonPrimary]}
              onPress={() => openMenuChannel('whatsapp')}
            >
              <Text style={styles.menuShareButtonPrimaryText}>WhatsApp</Text>
            </Pressable>
            <Pressable
              style={styles.menuShareButton}
              onPress={() => openMenuChannel('sms')}
            >
              <Text style={styles.menuShareButtonText}>SMS</Text>
            </Pressable>
            <Pressable
              style={styles.menuShareButton}
              onPress={() => void shareWeeklyMenu()}
            >
              <Text style={styles.menuShareButtonText}>Partager…</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {feedback ? (
        <Animated.View
          entering={FadeInDown.duration(250)}
          style={[
            styles.feedback,
            feedback.type === 'success' && styles.feedbackSuccess,
            feedback.type === 'error' && styles.feedbackError,
            feedback.type === 'info' && styles.feedbackInfo,
          ]}
        >
          <Text style={styles.feedbackText}>{feedback.message}</Text>
          <Pressable
            onPress={() => setFeedback(null)}
            accessibilityLabel="Fermer le message"
            hitSlop={8}
          >
            <Text style={styles.feedbackClose}>✕</Text>
          </Pressable>
        </Animated.View>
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

      {readOnly ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            Consultation seule — ton accès est en lecture seule
          </Text>
        </View>
      ) : null}

      {onboardingActive ? (
        <View style={styles.onboardingCard}>
          <Text style={styles.onboardingTitle}>
            🚀 À faire pour démarrer ({onboardingDoneCount}/{onboardingSteps.length})
          </Text>
          {onboardingSteps.map(step => (
            <View key={step.label} style={styles.onboardingRow}>
              <Text style={styles.onboardingCheck}>{step.done ? '✅' : '⬜'}</Text>
              <View style={styles.onboardingText}>
                <Text style={[styles.onboardingLabel, step.done && styles.onboardingLabelDone]}>
                  {step.label}
                </Text>
                <Text style={styles.onboardingHint}>{step.hint}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {memberBirthdays.length > 0 ? (
        <View style={styles.assignCard}>
          <Pressable
            style={styles.assignHeader}
            onPress={() => setAssignOpen(previous => !previous)}
            accessibilityRole="button"
            accessibilityState={{ expanded: assignOpen }}
          >
            <Text style={styles.assignTitle}>🍳 Qui cuisine ?</Text>
            <Text style={styles.assignChevron}>{assignOpen ? '▾' : '▸'}</Text>
          </Pressable>
          {assignOpen ? (
            <>
              <Text style={styles.assignHint}>
                Touche un prénom pour attribuer le repas — l’administrateur
                peut tout changer, chacun peut cocher sa tâche faite.
              </Text>
              {days.map((day, dayIndex) =>
                meals
                  .filter(meal =>
                    getSurveyMealsForDay(dayIndex).some(
                      slot => slot.id === meal.id
                    )
                  )
                  .map(meal => {
                    const slotKey = `${dayIndex}-${meal.id}`;
                    const assignment = assignments[slotKey];
                    return (
                      <View key={slotKey} style={styles.assignRow}>
                        <Text style={styles.assignSlot}>
                          {day} · {meal.label}
                        </Text>
                        <View style={styles.assignChips}>
                          {memberBirthdays.map(member => {
                            const firstName = member.name.split(' ')[0];
                            const selected =
                              assignment?.member_id === member.id;
                            const status = selected
                              ? assignment.status
                              : null;
                            const canInteract =
                              !readOnly &&
                              savingKey !== `assign-${slotKey}` &&
                              (admin ||
                                (assignment !== undefined &&
                                  assignment.member_id ===
                                    currentMember?.id));
                            const chipStyle = selected
                              ? status === 'done'
                                ? styles.assignChipDone
                                : status === 'skipped'
                                  ? styles.assignChipSkipped
                                  : styles.assignChipPending
                              : styles.assignChip;
                            const chipTextStyle = selected
                              ? status === 'done'
                                ? styles.assignChipTextDone
                                : status === 'skipped'
                                  ? styles.assignChipTextSkipped
                                  : styles.assignChipTextPending
                              : styles.assignChipText;
                            if (!canInteract) {
                              return (
                                <Text
                                  key={member.id}
                                  style={[styles.assignChipIdle, chipStyle, chipTextStyle]}
                                >
                                  {firstName}
                                </Text>
                              );
                            }
                            return (
                              <Pressable
                                key={member.id}
                                style={[styles.assignChipIdle, chipStyle]}
                                disabled={savingKey === `assign-${slotKey}`}
                                onPress={() =>
                                  handleAssignmentTap(
                                    dayIndex,
                                    meal.id,
                                    member.id
                                  )
                                }
                                accessibilityLabel={`${firstName} pour ${day} ${meal.label}`}
                              >
                                <Text style={chipTextStyle}>{firstName}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                        {admin && assignment ? (
                          <Pressable
                            accessibilityLabel="Retirer cette attribution"
                            disabled={savingKey === `assign-${slotKey}`}
                            onPress={() =>
                              void removeAssignment(dayIndex, meal.id)
                            }
                          >
                            <Text style={styles.assignRemove}>✕</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    );
                  })
              )}
            </>
          ) : null}
        </View>
      ) : null}

      {admin && !surveyClosed && !hasAnyMenu ? (
        <View style={styles.templateCard}>
          <Text style={styles.templateTitle}>🧺 Pas encore de menus ?</Text>
          <Text style={styles.templateHint}>
            Applique une semaine type en un geste, tu pourras modifier chaque plat.
          </Text>
          {WEEK_TEMPLATES.map(template => (
            <Pressable
              key={template.id}
              style={[
                styles.templateButton,
                savingKey === 'week-template' && styles.templateButtonDisabled,
              ]}
              disabled={savingKey === 'week-template'}
              onPress={() => void applyWeekTemplate(template)}
            >
              <Text style={styles.templateButtonTitle}>{template.label}</Text>
              <Text style={styles.templateButtonDesc}>{template.description}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={styles.recapCard}>
        <Pressable
          style={styles.recapHeader}
          onPress={() => setRecapOpen(previous => !previous)}
          accessibilityRole="button"
          accessibilityState={{ expanded: recapOpen }}
        >
          <Text style={styles.recapTitle}>📋 Tes réponses de la semaine</Text>
          <Text style={styles.recapChevron}>{recapOpen ? '▾' : '▸'}</Text>
        </Pressable>
        {recapOpen ? (
        <>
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
          <Pressable style={[styles.recapButton, styles.recapButtonPresent]} disabled={readOnly || surveyClosed || savingKey === 'all-responses'} onPress={() => void setAllResponses('present')}>
            <Text style={styles.recapButtonText}>✅ Présent tout le temps</Text>
          </Pressable>
          <Pressable style={[styles.recapButton, styles.recapButtonAbsent]} disabled={readOnly || surveyClosed || savingKey === 'all-responses'} onPress={() => void setAllResponses('absent')}>
            <Text style={styles.recapButtonText}>❌ Absent tout le temps</Text>
          </Pressable>
        </View>
        <Text style={styles.recapHint}>✅ présent · ❌ absent · ❓ pas encore répondu. Réponds ou modifie en dessous, le tableau se met à jour tout seul.</Text>
        </>
        ) : null}
      </View>
      <Animated.View
        key={WEEK_KEY}
        entering={
          weekDirection === 'prev'
            ? SlideInLeft.duration(280)
            : weekDirection === 'next'
              ? SlideInRight.duration(280)
              : FadeIn.duration(300)
        }
        style={styles.weekGrid}
      >
        {days.map((day, dayIndex) => {
          const dayMeals = meals.filter(meal =>
            getSurveyMealsForDay(dayIndex).some(slotMeal => slotMeal.id === meal.id)
          );
          const dayKey = addDaysToKey(week.startKey, dayIndex);
          const birthdaysToday = birthdayMembersOn(
            memberBirthdays,
            dayKey,
            currentMember?.id
          );
          const dayLabels = [
            ...weekEvents
              .filter(event => event.event_date === dayKey)
              .map(event => event.title),
            ...memberBirthdays
              .filter(
                member =>
                  member.birth_date &&
                  member.birth_date.slice(5) === dayKey.slice(5)
              )
              .map(member => `Anniversaire de ${member.name}`),
          ];

          return (
            <Animated.View
              key={`${day}-${dayIndex}`}
              entering={FadeInDown.delay(dayIndex * 70).duration(320)}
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
                {dayLabels.length > 0 ? (
                  <Text style={styles.dayEvent} numberOfLines={2}>
                    🎉 {dayLabels.join(' · ')}
                  </Text>
                ) : null}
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
                const warnings = admin
                  ? dishWarnings(menus[key] || '')
                  : [];

                return (
                  <FlashableView
                    key={meal.id}
                    flash={flashMealKey === key}
                    style={[
                      styles.mealCard,
                      {
                        backgroundColor: meal.backgroundColor,
                        borderLeftColor: meal.accentColor,
                      },
                    ]}
                  >
                    <View style={styles.mealCardHeader}>
                      <Text style={[styles.mealEmoji, { color: meal.accentColor }]}>
                        {meal.emoji}
                      </Text>
                      <View style={styles.mealHeaderText}>
                        <Text style={[styles.mealTitle, { color: meal.accentColor }]}>
                          {meal.label}
                        </Text>
                        <Text style={styles.mealSummary}>
                          {summary.people} {summary.people > 1 ? 'personnes confirmées' : 'personne confirmée'}
                          
                          {hasSavedResponse ? '' : ' · ta réponse est attendue'}
                        </Text>
                      </View>
                    </View>

                    {!surveyClosed ? (
                      <View style={styles.quickPresenceRow}>
                        {([
                          ['present', todayIndex >= 0 && dayIndex <= todayIndex + 1 ? '✅ Je suis là' : '✅ Présent'],
                          ['absent', todayIndex >= 0 && dayIndex <= todayIndex + 1 ? '❌ Pas là' : '❌ Absent'],
                        ] as [Status, string][]).map(([status, label]) => (
                          <Pressable
                            key={status}
                            style={[
                              styles.quickChip,
                              hasSavedResponse && response.status === status &&
                                status === 'present' && styles.quickChipPresent,
                              hasSavedResponse && response.status === status &&
                                status === 'absent' && styles.quickChipAbsent,
                            ]}
                            disabled={readOnly || savingKey === responseKey}
                            onPress={() =>
                              void saveResponse(dayIndex, meal.id, status)
                            }
                          >
                            <Text
                              style={[
                                styles.quickChipText,
                                hasSavedResponse && response.status === status &&
                                  styles.quickChipTextSelected,
                              ]}
                            >
                              {label}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}

                    {admin ? (
                      <TextInput
                        style={[
                          styles.dishInput,
                          surveyClosed && styles.dishInputLocked,
                        ]}
                        value={menus[key] ?? ''}
                        onChangeText={value =>
                          updateMenuDraft(dayIndex, meal.id, value)
                        }
                        onBlur={() => void saveMenu(dayIndex, meal.id)}
                        placeholder={
                          surveyClosed ? '' : 'Quel plat ce jour-là ?'
                        }
                        placeholderTextColor="#A8A29E"
                        editable={
                          !surveyClosed && savingKey !== `menu-${key}`
                        }
                        accessibilityLabel={`Plat pour ${day} — ${meal.label}`}
                      />
                    ) : null}
                    {warnings.length > 0 ? (
                      <Text style={styles.dishWarning}>
                        ⚠️ {warnings.join(' · ')}
                      </Text>
                    ) : null}

                    <View style={styles.mealExtras}>
                      {dayLabels.length > 0 && (response.guests || 0) === 0 ? (
                        <Text style={styles.eventGuestsHint}>
                          🎉 {dayLabels.join(' · ')} : pense aux invités de l’événement.
                        </Text>
                      ) : null}
                      {birthdaysToday.length > 0 &&
                      (response.guests || 0) === 0 ? (
                        <Text style={styles.eventGuestsHint}>
                          🎂 {birthdaysToday.map(member => member.name).join(', ')} :
                          {' '}
                          {birthdaysToday.length} invité
                          {birthdaysToday.length > 1 ? 's' : ''} suggéré
                          {birthdaysToday.length > 1 ? 's' : ''}, ajuste si besoin.
                        </Text>
                      ) : null}
                      <View style={styles.mealExtrasRow}>
                        <Text style={styles.extrasLabel}>Invités</Text>
                        <TextInput
                          style={styles.extrasGuestsInput}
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
                          onEndEditing={() => void saveResponse(dayIndex, meal.id)}
                          editable={!surveyClosed && !readOnly && savingKey !== responseKey}
                          placeholder="0"
                        />
                        {hasSavedResponse && !surveyClosed && !readOnly ? (
                          confirmDeleteKey === responseKey ? (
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
                          ) : (
                            <Pressable
                              style={styles.deleteResponseButton}
                              onPress={() => setConfirmDeleteKey(responseKey)}
                            >
                              <Text style={styles.deleteResponseText}>
                                Effacer
                              </Text>
                            </Pressable>
                          )
                        ) : null}
                      </View>
                      {hasSavedResponse && !surveyClosed && !readOnly && confirmDeleteKey === responseKey ? (
                        <Text style={styles.confirmDeleteText}>
                          Supprimer ta réponse pour ce repas ?
                        </Text>
                      ) : null}
                    </View>
                  </FlashableView>
                );
              })}
            </Animated.View>
          );
        })}
      </Animated.View>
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



// Petit "pulse" de confirmation quand une réponse est enregistrée.
function FlashableView({
  flash,
  style,
  children,
}: {
  flash: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const scale = useSharedValue(1);

  useEffect(() => {
    if (!flash) return;
    scale.value = withSequence(
      withTiming(1.04, { duration: 160 }),
      withTiming(1, { duration: 320 })
    );
  }, [flash, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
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
        {visible ? (
          <Animated.Text entering={ZoomIn.duration(350)}>
            {message}
          </Animated.Text>
        ) : (
          '🤫 Un secret du dimanche… touche pour le découvrir'
        )}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  recapHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  recapChevron: { color: '#6B5B45', fontSize: 16, fontWeight: '800' },
  recapCard: { backgroundColor: '#FFFFFF', borderColor: '#F3E2C4', borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 14 },
  onboardingCard: { backgroundColor: '#FFFBEB', borderColor: '#FCD34D', borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 14, gap: 10 },
  onboardingTitle: { fontSize: 15, fontWeight: '800', color: '#78350F' },
  onboardingRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  onboardingCheck: { fontSize: 16, marginTop: 1 },
  onboardingText: { flex: 1, gap: 2 },
  onboardingLabel: { fontSize: 14, fontWeight: '700', color: '#431407' },
  onboardingLabelDone: { color: '#166534', textDecorationLine: 'line-through' },
  onboardingHint: { fontSize: 12, color: '#78716C' },
  templateCard: {
    backgroundColor: '#ECFDF5',
    borderColor: '#6EE7B7',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    gap: 10,
  },
  templateTitle: { fontSize: 15, fontWeight: '800', color: '#064E3B' },
  templateHint: { fontSize: 12, color: '#047857' },
  templateButton: {
    backgroundColor: '#FFFFFF',
    borderColor: '#A7F3D0',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 2,
  },
  templateButtonDisabled: { opacity: 0.6 },
  templateButtonTitle: { fontSize: 14, fontWeight: '700', color: '#065F46' },
  templateButtonDesc: { fontSize: 12, color: '#78716C' },
  dishInput: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E7E5E4',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: '#1C1917',
    marginBottom: 8,
  },
  dishInputLocked: { backgroundColor: '#F5F5F4' },
  dishWarning: { fontSize: 12, color: '#B45309', marginBottom: 8 },
  printButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderColor: '#E7E5E4',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginBottom: 10,
  },
  printButtonText: { fontSize: 13, fontWeight: '700', color: '#44403C' },
  quickLinksRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  quickLink: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E7E5E4',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  quickLinkText: { fontSize: 13, fontWeight: '700', color: '#44403C' },
  ideaCard: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    gap: 8,
  },
  ideaTitle: { fontSize: 15, fontWeight: '800', color: '#1E3A8A' },
  ideaHint: { fontSize: 12, color: '#1D4ED8' },
  ideaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  ideaChip: {
    backgroundColor: '#FFFFFF',
    borderColor: '#93C5FD',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  ideaChipText: { fontSize: 13, fontWeight: '600', color: '#1E40AF' },
  assignCard: {
    backgroundColor: '#F5F3FF',
    borderColor: '#DDD6FE',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    gap: 8,
  },
  assignHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  assignTitle: { fontSize: 15, fontWeight: '800', color: '#4C1D95' },
  assignChevron: { fontSize: 14, color: '#6D28D9' },
  assignHint: { fontSize: 12, color: '#5B21B6' },
  assignRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#EDE9FE',
  },
  assignSlot: {
    width: 92,
    fontSize: 12,
    fontWeight: '700',
    color: '#4C1D95',
    paddingTop: 4,
  },
  assignChips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  assignChipIdle: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  assignChip: { borderColor: '#C4B5FD', backgroundColor: '#FFFFFF' },
  assignChipPending: {
    borderColor: '#A16207',
    backgroundColor: '#FEF3C7',
  },
  assignChipDone: {
    borderColor: '#166534',
    backgroundColor: '#166534',
  },
  assignChipSkipped: {
    borderColor: '#A8A29E',
    backgroundColor: '#F5F5F4',
  },
  assignChipText: { fontSize: 12, fontWeight: '700', color: '#6D28D9' },
  assignChipTextPending: { color: '#78350F' },
  assignChipTextDone: { color: '#FFFFFF' },
  assignChipTextSkipped: { color: '#A8A29E', textDecorationLine: 'line-through' },
  assignRemove: { fontSize: 13, color: '#9B453E', fontWeight: '800', paddingTop: 4 },
  recapTitle: { color: '#B45309', fontSize: 16, fontWeight: '800', marginBottom: 8 },
  recapRow: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#EEF3EE', paddingVertical: 6 },
  recapCell: { flex: 1, color: '#24352B', fontSize: 13, lineHeight: 18, paddingRight: 6 },
  recapDay: { flex: 0.9, fontWeight: '700' },
  recapHead: { color: '#6B5B45', fontWeight: '800' },
  recapHint: { color: '#6B5B45', fontSize: 12, lineHeight: 17, marginTop: 8 },
  recapButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  recapButton: { flex: 1, minWidth: 150, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 10, alignItems: 'center' },
  recapButtonPresent: { backgroundColor: '#F3E2C4' },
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
    backgroundColor: 'transparent',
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
    color: '#6B5B45',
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
    backgroundColor: '#B45309',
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
    borderColor: '#F3E2C4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navButtonDisabled: {
    opacity: 0.4,
    borderColor: '#F0E4CE',
  },
  navButtonText: {
    fontSize: 20,
    color: '#B45309',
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
  todayMenuCard: {
    backgroundColor: '#FFF6E0',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EAD9B8',
    padding: 14,
    marginBottom: 12,
    gap: 4,
  },
  todayMenuTitle: {
    color: '#A16207',
    fontWeight: '800',
    fontSize: 15,
    marginBottom: 2,
  },
  todayMenuLine: { color: '#24352B', fontSize: 14, fontWeight: '600' },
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
    backgroundColor: '#F3E2C4',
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
    color: '#6B5B45',
    fontWeight: '800',
    fontSize: 14,
  },
  notice: {
    backgroundColor: '#F3E2C4',
    padding: 14,
    borderRadius: 13,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#F3E2C4',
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
    color: '#B45309',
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
    borderColor: '#F3E2C4',
    elevation: 1,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  quickActionText: {
    color: '#B45309',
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
    borderColor: '#F0E4CE',
    elevation: 2,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
  },
  adminHeader: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0E4CE',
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
    borderTopColor: '#F3E2C4',
  },
  memberResponse: {
    backgroundColor: '#FBF1E1',
    borderRadius: 8,
    padding: 9,
    marginTop: 6,
  },
  memberResponseText: {
    color: '#6B5B45',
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
    borderColor: '#B45309',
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
    color: '#6B5B45',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  quickPresenceRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 12,
  },
  quickChip: {
    flex: 1,
    borderRadius: 11,
    paddingVertical: 9,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F0E4CE',
  },
  quickChipPresent: {
    backgroundColor: '#DFF2E4',
    borderColor: '#B9D2B4',
  },
  quickChipAbsent: {
    backgroundColor: '#FDE3E1',
    borderColor: '#F5B8B3',
  },
  quickChipText: {
    color: '#6B5B45',
    fontWeight: '700',
    fontSize: 13,
  },
  quickChipTextSelected: {
    color: '#24352B',
  },
  chevron: {
    color: '#B45309',
    fontSize: 18,
    fontWeight: '800',
    paddingHorizontal: 6,
  },
  dayColumn: {
    
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#F0E4CE',
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
  },
  dayHeader: {
    backgroundColor: '#B45309',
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
    color: '#F7D9AE',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  dayEvent: {
    color: '#FFE9C4',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 4,
  },
  mealCard: {
    backgroundColor: '#FBF1E1',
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
  mealExtras: {
    marginTop: 10,
    gap: 6,
  },
  mealExtrasRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  extrasLabel: {
    color: '#6B5B45',
    fontSize: 12,
    fontWeight: '700',
  },
  extrasGuestsInput: {
    width: 52,
    borderWidth: 1,
    borderColor: '#D8E2D8',
    borderRadius: 9,
    paddingVertical: 6,
    paddingHorizontal: 8,
    fontSize: 14,
    color: '#24352B',
    backgroundColor: '#FFFFFF',
    textAlign: 'center',
  },
  mealBody: {
    gap: 10,
  },
  myResponseSection: {
    gap: 8,
  },
  sectionLabel: {
    color: '#6B5B45',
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
    borderColor: '#F3E2C4',
  },
  statusChipSelected: {
    backgroundColor: '#B45309',
    borderColor: '#B45309',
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
    color: '#6B5B45',
  },
  statusChipTextSelected: {
    color: '#FFFFFF',
  },
  guestsSection: {
    gap: 6,
  },
  eventGuestsHint: {
    color: '#B45309',
    fontSize: 11,
    fontWeight: '700',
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
    borderColor: '#F3E2C4',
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
    backgroundColor: '#B45309',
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
    color: '#B45309',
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
    borderColor: '#F3E2C4',
    alignItems: 'center',
  },
  confirmDeleteCancelText: {
    color: '#6B5B45',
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
  shareMessage: { textAlign: 'center', color: '#B45309', fontSize: 14, paddingBottom: 12 },
  helpLinkText: { color: '#B45309', fontWeight: '700', fontSize: 14, textDecorationLine: 'underline' },
  menuShareCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#F0E4CE',
    padding: 16,
    marginBottom: 14,
    gap: 8,
  },
  menuShareTitle: {
    color: '#B45309',
    fontSize: 16,
    fontWeight: '800',
  },
  menuShareHint: {
    color: '#6B5B45',
    fontSize: 12,
    lineHeight: 18,
  },
  menuShareButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  menuShareButton: {
    backgroundColor: '#FBF1E1',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#F0E4CE',
  },
  menuShareButtonPrimary: {
    backgroundColor: '#B45309',
    borderColor: '#B45309',
  },
  menuShareButtonText: {
    color: '#B45309',
    fontSize: 13,
    fontWeight: '800',
  },
  menuShareButtonPrimaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});
