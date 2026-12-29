import CalendarDateTimeFields from '@/components/calendar-date-time-fields';
import { showAppAlert } from '@/components/app-alert';
import { useCurrentMember } from '@/contexts/UserContext';
import { isFamilyAdmin, isReadOnlyMember } from '@/lib/member-access';
import {
    addCalendarMonths,
    formatDateKey,
    getMonthGrid,
    getParisDateKey,
    getParisTimeKey,
    getWeekDays,
    parseCalendarDateTime,
} from '@/lib/calendar';
import {
    buildCalendarEventPayload,
    getCalendarEventValidationError,
    type CalendarEventCategory,
    type CalendarEventDraft,
} from '@/lib/calendar-event-form';
import { supabase } from '@/lib/supabase';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const WEEKDAY_LABELS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

const EVENT_CATEGORIES = [
  { id: 'family', label: 'Famille', color: '#0F766E', background: '#D5EDF1' },
  { id: 'school', label: 'École', color: '#456A9A', background: '#EAF0F8' },
  { id: 'activity', label: 'Activité', color: '#C47F2A', background: '#F8F1E2' },
  { id: 'appointment', label: 'Rendez-vous', color: '#795B88', background: '#F1EBF5' },
  { id: 'other', label: 'Autre', color: '#69736D', background: '#EEF0EE' },
] as const;

type EventCategory = CalendarEventCategory;
type CalendarMode = 'month' | 'week';
type ModalMode = 'details' | 'form' | null;

type FamilyEvent = {
  id: string;
  family_id: string;
  created_by: string | null;
  title: string;
  description: string | null;
  event_date: string;
  start_time: string;
  end_time: string | null;
  location: string | null;
  participant_member_ids: string[];
  category: EventCategory;
  reminder_minutes: number | null;
};

type FamilyMemberOption = {
  id: string;
  name: string;
  role: 'admin' | 'member';
  birth_date?: string | null;
};

type EventDraft = CalendarEventDraft;

const REMINDER_OPTIONS = [
  { label: 'Aucun', value: null },
  { label: '5 min', value: 5 },
  { label: '15 min', value: 15 },
  { label: '1 h', value: 60 },
  { label: '1 jour', value: 1440 },
] as const;

function createDraft(date: string, memberId: string | null): EventDraft {
  return {
    title: '',
    description: '',
    date,
    startTime: '09:00',
    endTime: null,
    location: '',
    participantMemberIds: memberId ? [memberId] : [],
    category: 'family',
    reminderMinutes: null,
  };
}

function formatLongDate(dateKey: string) {
  return parseCalendarDateTime(dateKey).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatShortDate(dateKey: string) {
  return parseCalendarDateTime(dateKey).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
  });
}

function getCategory(category: string) {
  return (
    EVENT_CATEGORIES.find(item => item.id === category) ||
    EVENT_CATEGORIES[EVENT_CATEGORIES.length - 1]
  );
}

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }
  return 'Une erreur inattendue est survenue.';
}

export default function CalendarScreen() {
  const { currentMember, authUserId } = useCurrentMember();
  const familyId = currentMember?.familyId;
  const [now, setNow] = useState(() => new Date());
  const todayKey = getParisDateKey(now);
  const [mode, setMode] = useState<CalendarMode>('month');
  const [visibleDate, setVisibleDate] = useState(() =>
    parseCalendarDateTime(getParisDateKey(new Date()))
  );
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [events, setEvents] = useState<FamilyEvent[]>([]);
  const [upcomingCandidates, setUpcomingCandidates] = useState<FamilyEvent[]>([]);
  const [members, setMembers] = useState<FamilyMemberOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [selectedEvent, setSelectedEvent] = useState<FamilyEvent | null>(null);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EventDraft>(() =>
    createDraft(todayKey, currentMember?.id || null)
  );
  const isAdmin = isFamilyAdmin(currentMember);
  const readOnly = isReadOnlyMember(currentMember);
  const visibleDays =
    mode === 'month' ? getMonthGrid(visibleDate) : getWeekDays(parseCalendarDateTime(selectedDateKey));
  const monthLabel = visibleDate.toLocaleDateString('fr-FR', {
    month: 'long',
    year: 'numeric',
  });
  const weekDays = getWeekDays(parseCalendarDateTime(selectedDateKey));
  const weekLabel = `${formatShortDate(formatDateKey(weekDays[0]))} – ${formatShortDate(
    formatDateKey(weekDays[6])
  )}`;

  const loadCalendar = useCallback(async (dateKey?: string) => {
    if (!familyId) return;

    const calendarDate = dateKey
      ? parseCalendarDateTime(dateKey)
      : visibleDate;
    const calendarSelectedDateKey = dateKey || selectedDateKey;
    const calendarDays =
      mode === 'month'
        ? getMonthGrid(calendarDate)
        : getWeekDays(parseCalendarDateTime(calendarSelectedDateKey));
    const rangeStart = formatDateKey(calendarDays[0]);
    const rangeEnd = formatDateKey(calendarDays[calendarDays.length - 1]);

    try {
      const [rangeResult, upcomingResult, membersResult] = await Promise.all([
        supabase
          .from('family_events')
          .select('*')
          .eq('family_id', familyId)
          .gte('event_date', rangeStart)
          .lte('event_date', rangeEnd)
          .order('event_date')
          .order('start_time'),
        supabase
          .from('family_events')
          .select('*')
          .eq('family_id', familyId)
          .gte('event_date', todayKey)
          .order('event_date')
          .order('start_time')
          .limit(100),
        supabase
          .from('family_members')
          .select('id, name, role, birth_date')
          .eq('family_id', familyId)
          .order('name'),
      ]);

      const queryError =
        rangeResult.error || upcomingResult.error || membersResult.error;
      if (queryError) throw queryError;

      setLoadError(null);
      setEvents((rangeResult.data || []) as FamilyEvent[]);
      setUpcomingCandidates((upcomingResult.data || []) as FamilyEvent[]);
      setMembers((membersResult.data || []) as FamilyMemberOption[]);
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [familyId, mode, selectedDateKey, todayKey, visibleDate]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!familyId) return;
    void Promise.resolve().then(() => loadCalendar());

    const channel = supabase
      .channel(`family-calendar-${familyId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'family_events',
          filter: `family_id=eq.${familyId}`,
        },
        () => void loadCalendar()
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'family_members',
          filter: `family_id=eq.${familyId}`,
        },
        () => void loadCalendar()
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [familyId, loadCalendar]);

  const eventsByDate = useMemo(() => {
    const grouped = new Map<string, FamilyEvent[]>();
    for (const event of events) {
      const current = grouped.get(event.event_date) || [];
      current.push(event);
      grouped.set(event.event_date, current);
    }
    return grouped;
  }, [events]);

  const upcomingEvents = useMemo(() => {
    const currentTime = getParisTimeKey(now);
    return upcomingCandidates
      .filter(
        event =>
          event.event_date > todayKey ||
          (event.event_date === todayKey &&
            event.start_time.slice(0, 5) >= currentTime)
      )
      .slice(0, 5);
  }, [now, todayKey, upcomingCandidates]);

  function navigatePeriod(amount: number) {
    if (mode === 'month') {
      const next = addCalendarMonths(visibleDate, amount);
      setVisibleDate(next);
      setSelectedDateKey(formatDateKey(next));
      return;
    }

    const date = parseCalendarDateTime(selectedDateKey);
    const next = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate() + amount * 7
    );
    setSelectedDateKey(formatDateKey(next));
    setVisibleDate(next);
  }

  function showToday() {
    setVisibleDate(parseCalendarDateTime(todayKey));
    setSelectedDateKey(todayKey);
  }

  function selectDate(date: Date) {
    setSelectedDateKey(formatDateKey(date));
    setVisibleDate(date);
  }

  function openCreateEvent(date = selectedDateKey) {
    if (readOnly) return;
    setSelectedEvent(null);
    setEditingEventId(null);
    setDraft(createDraft(date, currentMember?.id || null));
    setSaveError(null);
    setSaveNotice(null);
    setModalMode('form');
  }

  function openEventDetails(event: FamilyEvent) {
    setSelectedEvent(event);
    setModalMode('details');
  }

  function openEditEvent(event: FamilyEvent) {
    if (readOnly) return;
    setSelectedEvent(event);
    setEditingEventId(event.id);
    setDraft({
      title: event.title,
      description: event.description || '',
      date: event.event_date,
      startTime: event.start_time.slice(0, 5),
      endTime: event.end_time?.slice(0, 5) || null,
      location: event.location || '',
      participantMemberIds: (event.participant_member_ids || []).filter(id =>
        members.some(member => member.id === id)
      ),
      category: event.category,
      reminderMinutes: event.reminder_minutes,
    });
    setSaveError(null);
    setSaveNotice(null);
    setModalMode('form');
  }

  async function saveEvent() {
    if (readOnly || savingRef.current) return;
    setSaveError(null);
    setSaveNotice(null);

    const validationError = getCalendarEventValidationError(
      draft,
      members.map(member => member.id)
    );
    if (validationError) {
      setSaveError(validationError);
      return;
    }

    if (
      !familyId ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(familyId)
    ) {
      setSaveError('Aucune famille valide n’est associée à cette session.');
      return;
    }
    if (!currentMember || currentMember.familyId !== familyId) {
      setSaveError('Ton appartenance à cette famille n’a pas pu être vérifiée.');
      return;
    }
    if (!authUserId) {
      setSaveError('Session utilisateur manquante. Reconnecte-toi puis réessaie.');
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();
      if (sessionError) throw sessionError;

      const sessionUserId = sessionData.session?.user.id;
      if (!sessionUserId) {
        throw new Error('Session utilisateur introuvable. Reconnecte-toi puis réessaie.');
      }
      if (sessionUserId !== authUserId) {
        throw new Error('La session a changé. Recharge la page puis réessaie.');
      }

      const eventData = buildCalendarEventPayload(draft);

      if (editingEventId) {
        const { data, error } = await supabase
          .from('family_events')
          .update(eventData)
          .eq('id', editingEventId)
          .eq('family_id', familyId)
          .select('id')
          .maybeSingle();
        if (error) throw error;
        if (!data) {
          throw new Error('Événement introuvable ou modification non autorisée.');
        }
      } else {
        const { error } = await supabase
          .from('family_events')
          .insert({
            ...eventData,
            family_id: familyId,
            created_by: sessionUserId,
          });
        if (error) throw error;
      }

      const newVisibleDate = parseCalendarDateTime(draft.date);
      setVisibleDate(newVisibleDate);
      setSelectedDateKey(draft.date);
      await loadCalendar(draft.date);
      setModalMode(null);
      setSelectedEvent(null);
      setSaveNotice(
        editingEventId ? 'Modifications enregistrées.' : 'Événement créé.'
      );
    } catch (error) {
      setSaveError(`Enregistrement impossible : ${errorMessage(error)}`);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function confirmDeleteEvent(event: FamilyEvent) {
    showAppAlert(
      'Supprimer cet événement ?',
      'Cette action est définitive pour tous les membres de la famille.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: () => void deleteEvent(event),
        },
      ]
    );
  }

  async function deleteEvent(event: FamilyEvent) {
    if (readOnly || !familyId) return;
    setSaving(true);
    try {
      const { data, error } = await supabase
        .from('family_events')
        .delete()
        .eq('id', event.id)
        .eq('family_id', familyId)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        throw new Error('Événement introuvable ou suppression non autorisée.');
      }

      setModalMode(null);
      setSelectedEvent(null);
      await loadCalendar();
    } catch (error) {
      showAppAlert('Suppression impossible', errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  function toggleParticipant(memberId: string) {
    setDraft(current => ({
      ...current,
      participantMemberIds: current.participantMemberIds.includes(memberId)
        ? current.participantMemberIds.filter(id => id !== memberId)
        : [...current.participantMemberIds, memberId],
    }));
  }

  function canManageEvent(event: FamilyEvent) {
    return !readOnly && (isAdmin || event.created_by === authUserId);
  }

  function renderEventCard(event: FamilyEvent) {
    const category = getCategory(event.category);
    const participantCount = event.participant_member_ids?.length || 0;
    return (
      <Pressable
        key={event.id}
        accessibilityRole="button"
        onPress={() => openEventDetails(event)}
        style={[
          styles.eventCard,
          { borderLeftColor: category.color },
        ]}
      >
        <View style={styles.eventHeader}>
          <Text style={styles.eventTitle}>{event.title}</Text>
          <Text
            style={[
              styles.categoryBadge,
              { color: category.color, backgroundColor: category.background },
            ]}
          >
            {category.label}
          </Text>
        </View>
        <Text style={styles.eventMeta}>
          {event.start_time.slice(0, 5)}
          {event.end_time ? ` – ${event.end_time.slice(0, 5)}` : ''}
          {event.location ? ` · ${event.location}` : ''}
        </Text>
        {event.description ? (
          <Text numberOfLines={2} style={styles.eventDescription}>
            {event.description}
          </Text>
        ) : null}
        <Text style={styles.eventParticipants}>
          {participantCount} participant{participantCount === 1 ? '' : 's'}
        </Text>
      </Pressable>
    );
  }

  function birthdaysFor(dateKey: string) {
    const [, month, day] = dateKey.split('-');
    const year = Number(dateKey.slice(0, 4));
    return members.filter(m => m.birth_date && m.birth_date.slice(5) === month + '-' + day).map(m => ({ name: m.name, age: year - Number((m.birth_date || '').slice(0, 4)) }));
  }

  function renderDayEvents(dateKey: string) {
    const dateEvents = eventsByDate.get(dateKey) || [];
    const birthdays = birthdaysFor(dateKey);
    const birthdayCards = birthdays.map(b => (
      <View key={b.name} style={[styles.eventCard, { borderLeftColor: '#C98A2B' }]}>
        <Text style={styles.eventTitle}>🎂 Anniversaire de {b.name}</Text>
        <Text style={styles.eventMeta}>{b.age} ans</Text>
      </View>
    ));
    if (!dateEvents.length && !birthdays.length) {
      return (
        <View style={styles.emptyDay}>
          <Text style={styles.emptyDayText}>Aucun événement prévu ce jour.</Text>
          {!readOnly ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => openCreateEvent(dateKey)}
              style={styles.emptyDayAction}
            >
              <Text style={styles.emptyDayActionText}>Ajouter un événement</Text>
            </Pressable>
          ) : null}
        </View>
      );
    }
    return <View>{birthdayCards}{dateEvents.map(renderEventCard)}</View>;
  }

  if (!familyId) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.loadingText}>
          Rejoins une famille pour consulter son calendrier.
        </Text>
      </SafeAreaView>
    );
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color="#0F766E" />
        <Text style={styles.loadingText}>Chargement du calendrier…</Text>
      </SafeAreaView>
    );
  }

  const selectedMemberNames = (selectedEvent?.participant_member_ids || [])
    .map(id => members.find(member => member.id === id)?.name || 'Ancien membre')
    .join(', ');
  const selectedCategory = selectedEvent
    ? getCategory(selectedEvent.category)
    : null;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.eyebrow}>REPAS ENSEMBLE</Text>
        <Text style={styles.title}>Calendrier familial</Text>
        <Text style={styles.subtitle}>
          Retrouvez les activités et rendez-vous de toute la famille.
        </Text>
        {saveNotice ? (
          <View style={styles.successCard}>
            <Text style={styles.successText}>{saveNotice}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Masquer le message de confirmation"
              onPress={() => setSaveNotice(null)}
              style={styles.dismissNoticeButton}
            >
              <Text style={styles.dismissNoticeText}>×</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.viewToggle}>
          {([
            ['month', 'Mois'],
            ['week', 'Semaine'],
          ] as [CalendarMode, string][]).map(([view, label]) => (
            <Pressable
              key={view}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === view }}
              onPress={() => setMode(view)}
              style={[styles.viewButton, mode === view && styles.viewButtonSelected]}
            >
              <Text
                style={[
                  styles.viewButtonText,
                  mode === view && styles.viewButtonTextSelected,
                ]}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.periodControls}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Période précédente"
            onPress={() => navigatePeriod(-1)}
            style={styles.arrowButton}
          >
            <Text style={styles.arrowText}>‹</Text>
          </Pressable>
          <Text style={styles.periodLabel}>
            {mode === 'month' ? monthLabel : weekLabel}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Période suivante"
            onPress={() => navigatePeriod(1)}
            style={styles.arrowButton}
          >
            <Text style={styles.arrowText}>›</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={showToday}
            style={styles.todayButton}
          >
            <Text style={styles.todayButtonText}>Aujourd’hui</Text>
          </Pressable>
        </View>

        {mode === 'month' ? (
          <View style={styles.monthCard}>
            <View style={styles.weekdayRow}>
              {WEEKDAY_LABELS.map((label, index) => (
                <Text key={`${label}-${index}`} style={styles.weekdayLabel}>
                  {label}
                </Text>
              ))}
            </View>
            {Array.from({ length: 6 }, (_, weekIndex) => (
              <View key={weekIndex} style={styles.monthWeek}>
                {visibleDays.slice(weekIndex * 7, weekIndex * 7 + 7).map(day => {
                  const key = formatDateKey(day);
                  const dayEvents = eventsByDate.get(key) || [];
                  const inMonth = day.getMonth() === visibleDate.getMonth();
                  return (
                    <Pressable
                      key={key}
                      accessibilityRole="button"
                      accessibilityLabel={`${formatLongDate(key)}, ${dayEvents.length} événement(s)`}
                      accessibilityState={{ selected: key === selectedDateKey }}
                      onPress={() => selectDate(day)}
                      style={[
                        styles.dayCell,
                        key === selectedDateKey && styles.dayCellSelected,
                        key === todayKey && styles.dayCellToday,
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayNumber,
                          !inMonth && styles.otherMonthDay,
                          key === todayKey && styles.todayNumber,
                        ]}
                      >
                        {day.getDate()}
                      </Text>
                      <View style={styles.eventDots}>
                        {dayEvents.slice(0, 3).map(event => (
                          <View
                            key={event.id}
                            style={[
                              styles.eventDot,
                              { backgroundColor: getCategory(event.category).color },
                            ]}
                          />
                        ))}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.weekList}>
            {weekDays.map(day => {
              const key = formatDateKey(day);
              const dayEvents = eventsByDate.get(key) || [];
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: key === selectedDateKey }}
                  onPress={() => selectDate(day)}
                  style={[
                    styles.weekDayRow,
                    key === selectedDateKey && styles.weekDaySelected,
                    key === todayKey && styles.weekDayToday,
                  ]}
                >
                  <View style={styles.weekDayHeading}>
                    <Text style={styles.weekDayName}>
                      {parseCalendarDateTime(key).toLocaleDateString('fr-FR', {
                        weekday: 'short',
                      })}
                    </Text>
                    <Text style={styles.weekDayDate}>
                      {formatShortDate(key)}
                    </Text>
                  </View>
                  <View style={styles.weekDayEvents}>
                    {dayEvents.length ? (
                      dayEvents.slice(0, 2).map(event => (
                        <Text key={event.id} numberOfLines={1} style={styles.weekEventName}>
                          <Text style={{ color: getCategory(event.category).color }}>● </Text>
                          {event.start_time.slice(0, 5)} · {event.title}
                        </Text>
                      ))
                    ) : (
                      <Text style={styles.weekNoEvents}>Rien de prévu</Text>
                    )}
                    {dayEvents.length > 2 ? (
                      <Text style={styles.moreEvents}>
                        +{dayEvents.length - 2} autres
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={styles.selectedDayHeading}>
          <View>
            <Text style={styles.sectionTitle}>{formatLongDate(selectedDateKey)}</Text>
            <Text style={styles.sectionSubtitle}>
              {(eventsByDate.get(selectedDateKey) || []).length} événement(s)
            </Text>
          </View>
          {!readOnly ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => openCreateEvent()}
              style={styles.addButton}
            >
              <Text style={styles.addButtonText}>+ Ajouter</Text>
            </Pressable>
          ) : null}
        </View>

        {renderDayEvents(selectedDateKey)}

        <Text style={styles.sectionTitle}>À venir</Text>
        {upcomingEvents.length ? (
          upcomingEvents.map(event => (
            <View key={`upcoming-${event.id}`}>
              <Text style={styles.upcomingDate}>{formatLongDate(event.event_date)}</Text>
              {renderEventCard(event)}
            </View>
          ))
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Aucun événement à venir</Text>
            <Text style={styles.emptyText}>
              Les prochains rendez-vous de la famille apparaîtront ici.
            </Text>
          </View>
        )}

        {loadError ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Calendrier indisponible</Text>
            <Text style={styles.errorText}>{loadError}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setLoading(true);
                void loadCalendar();
              }}
              style={styles.retryButton}
            >
              <Text style={styles.retryText}>Réessayer</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>

      <Modal
        visible={modalMode === 'details'}
        transparent
        animationType="slide"
        onRequestClose={() => setModalMode(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Détails de l’événement</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Fermer"
                onPress={() => setModalMode(null)}
                style={styles.closeButton}
              >
                <Text style={styles.closeText}>×</Text>
              </Pressable>
            </View>
            {selectedEvent && selectedCategory ? (
              <ScrollView contentContainerStyle={styles.modalContent}>
                <Text
                  style={[
                    styles.categoryBadge,
                    {
                      color: selectedCategory.color,
                      backgroundColor: selectedCategory.background,
                      alignSelf: 'flex-start',
                    },
                  ]}
                >
                  {selectedCategory.label}
                </Text>
                <Text style={styles.detailTitle}>{selectedEvent.title}</Text>
                <Text style={styles.detailMeta}>
                  {formatLongDate(selectedEvent.event_date)}
                </Text>
                <Text style={styles.detailMeta}>
                  {selectedEvent.start_time.slice(0, 5)}
                  {selectedEvent.end_time
                    ? ` – ${selectedEvent.end_time.slice(0, 5)}`
                    : ''}
                </Text>
                {selectedEvent.location ? (
                  <Text style={styles.detailMeta}>
                    Lieu : {selectedEvent.location}
                  </Text>
                ) : null}
                {selectedEvent.description ? (
                  <Text style={styles.detailDescription}>
                    {selectedEvent.description}
                  </Text>
                ) : null}
                <Text style={styles.detailSection}>Participants</Text>
                <Text style={styles.detailMeta}>
                  {selectedMemberNames || 'Aucun participant'}
                </Text>
                {selectedEvent.reminder_minutes !== null ? (
                  <Text style={styles.reminderHint}>
                    Rappel prévu : {selectedEvent.reminder_minutes} min avant
                    l’événement. Les notifications ne sont pas encore activées.
                  </Text>
                ) : null}
                {canManageEvent(selectedEvent) ? (
                  <View style={styles.detailActions}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => openEditEvent(selectedEvent)}
                      style={styles.secondaryButton}
                    >
                      <Text style={styles.secondaryButtonText}>Modifier</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => confirmDeleteEvent(selectedEvent)}
                      style={styles.deleteButton}
                    >
                      <Text style={styles.deleteButtonText}>Supprimer</Text>
                    </Pressable>
                  </View>
                ) : null}
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>

      <Modal
        visible={modalMode === 'form'}
        transparent
        animationType="slide"
        onRequestClose={() => setModalMode(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingEventId ? 'Modifier l’événement' : 'Nouvel événement'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Fermer"
                disabled={saving}
                onPress={() => setModalMode(null)}
                style={[styles.closeButton, saving && styles.disabled]}
              >
                <Text style={styles.closeText}>×</Text>
              </Pressable>
            </View>
            <ScrollView
              contentContainerStyle={styles.modalContent}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.fieldLabel}>Titre *</Text>
              <TextInput
                style={styles.input}
                value={draft.title}
                onChangeText={title =>
                  setDraft(current => ({ ...current, title }))
                }
                placeholder="Ex. Match de football"
                maxLength={120}
                autoFocus
              />

              <CalendarDateTimeFields
                date={draft.date}
                onChangeDate={date =>
                  setDraft(current => ({ ...current, date }))
                }
                startTime={draft.startTime}
                onChangeStartTime={startTime =>
                  setDraft(current => ({ ...current, startTime }))
                }
                endTime={draft.endTime}
                onChangeEndTime={endTime =>
                  setDraft(current => ({ ...current, endTime }))
                }
              />

              <Text style={styles.fieldLabel}>Lieu (facultatif)</Text>
              <TextInput
                style={styles.input}
                value={draft.location}
                onChangeText={location =>
                  setDraft(current => ({ ...current, location }))
                }
                placeholder="Adresse ou lieu"
                maxLength={160}
              />

              <Text style={styles.fieldLabel}>Description (facultative)</Text>
              <TextInput
                style={[styles.input, styles.multilineInput]}
                value={draft.description}
                onChangeText={description =>
                  setDraft(current => ({ ...current, description }))
                }
                placeholder="Quelques détails utiles..."
                multiline
                textAlignVertical="top"
                maxLength={1000}
              />

              <Text style={styles.fieldLabel}>Catégorie</Text>
              <View style={styles.choiceRow}>
                {EVENT_CATEGORIES.map(category => (
                  <Pressable
                    key={category.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: draft.category === category.id }}
                    onPress={() =>
                      setDraft(current => ({
                        ...current,
                        category: category.id,
                      }))
                    }
                    style={[
                      styles.choiceChip,
                      { backgroundColor: category.background },
                      draft.category === category.id && {
                        borderColor: category.color,
                      },
                    ]}
                  >
                    <Text style={[styles.choiceText, { color: category.color }]}>
                      {category.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Participants *</Text>
              <View style={styles.choiceRow}>
                {members.map(member => {
                  const selected =
                    draft.participantMemberIds.includes(member.id);
                  return (
                    <Pressable
                      key={member.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => toggleParticipant(member.id)}
                      style={[
                        styles.choiceChip,
                        selected && styles.participantChipSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceText,
                          selected && styles.participantTextSelected,
                        ]}
                      >
                        {member.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.fieldLabel}>Rappel (prévu pour plus tard)</Text>
              <View style={styles.choiceRow}>
                {REMINDER_OPTIONS.map(option => {
                  const selected = draft.reminderMinutes === option.value;
                  return (
                    <Pressable
                      key={option.label}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() =>
                        setDraft(current => ({
                          ...current,
                          reminderMinutes: option.value,
                        }))
                      }
                      style={[
                        styles.choiceChip,
                        selected && styles.participantChipSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceText,
                          selected && styles.participantTextSelected,
                        ]}
                      >
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.reminderHint}>
                Les rappels sont enregistrés, mais aucune notification n’est envoyée.
              </Text>
            </ScrollView>
            {saveError ? (
              <View accessibilityRole="alert" style={styles.saveErrorCard}>
                <Text style={styles.saveErrorText}>{saveError}</Text>
              </View>
            ) : null}
            <View style={styles.formActions}>
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => setModalMode(null)}
                style={[styles.cancelButton, saving && styles.disabled]}
              >
                <Text style={styles.cancelText}>Annuler</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={saveEvent}
                style={[styles.saveButton, saving && styles.disabled]}
              >
                {saving ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveButtonText}>
                    {editingEventId ? 'Enregistrer' : 'Créer l’événement'}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  content: { padding: 18, paddingBottom: 44 },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'transparent',
    gap: 10,
  },
  loadingText: { color: '#78847B' },
  eyebrow: { color: '#78847B', fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: '#24352B', fontSize: 28, fontWeight: '800', marginTop: 4 },
  subtitle: { color: '#78847B', lineHeight: 20, marginTop: 6, marginBottom: 18 },
  successCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#D5EDF1',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  successText: { color: '#0F766E', fontWeight: '700', flex: 1 },
  dismissNoticeButton: { paddingHorizontal: 8, paddingVertical: 2 },
  dismissNoticeText: { color: '#0F766E', fontSize: 22, lineHeight: 24 },
  viewToggle: {
    flexDirection: 'row',
    backgroundColor: '#E9EEE8',
    borderRadius: 13,
    padding: 4,
    marginBottom: 14,
  },
  viewButton: {
    flex: 1,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  viewButtonSelected: { backgroundColor: '#FFFFFF' },
  viewButtonText: { color: '#66736A', fontWeight: '700' },
  viewButtonTextSelected: { color: '#0F766E' },
  periodControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 4,
  },
  arrowButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: { color: '#0F766E', fontSize: 27, lineHeight: 30, fontWeight: '600' },
  periodLabel: {
    flex: 1,
    textAlign: 'center',
    textTransform: 'capitalize',
    color: '#24352B',
    fontSize: 15,
    fontWeight: '800',
  },
  todayButton: {
    minHeight: 42,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: '#D5EDF1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayButtonText: { color: '#0F766E', fontSize: 12, fontWeight: '800' },
  monthCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    padding: 8,
    borderWidth: 1,
    borderColor: '#E2F0F3',
  },
  weekdayRow: { flexDirection: 'row', marginBottom: 4 },
  weekdayLabel: {
    flex: 1,
    textAlign: 'center',
    color: '#78847B',
    fontSize: 12,
    fontWeight: '800',
    paddingVertical: 8,
  },
  monthWeek: { flexDirection: 'row' },
  dayCell: {
    flex: 1,
    minHeight: 51,
    margin: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  dayCellSelected: { backgroundColor: '#D5EDF1', borderColor: '#B8CDB8' },
  dayCellToday: { borderColor: '#0F766E' },
  dayNumber: { color: '#24352B', fontSize: 13, fontWeight: '700' },
  otherMonthDay: { color: '#B2B9B2' },
  todayNumber: { color: '#0F766E', fontWeight: '900' },
  eventDots: { flexDirection: 'row', gap: 3, marginTop: 4, minHeight: 6 },
  eventDot: { width: 5, height: 5, borderRadius: 3 },
  weekList: { gap: 8 },
  weekDayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 58,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2F0F3',
    borderRadius: 13,
  },
  weekDaySelected: { backgroundColor: '#D5EDF1', borderColor: '#B8CDB8' },
  weekDayToday: { borderColor: '#0F766E' },
  weekDayHeading: { width: 68 },
  weekDayName: { color: '#0F766E', fontWeight: '800', textTransform: 'capitalize' },
  weekDayDate: { color: '#78847B', fontSize: 12, marginTop: 2 },
  weekDayEvents: { flex: 1, gap: 3 },
  weekEventName: { color: '#4E6B70', fontSize: 12 },
  weekNoEvents: { color: '#A0AAA1', fontSize: 12 },
  moreEvents: { color: '#0F766E', fontSize: 11, fontWeight: '700' },
  selectedDayHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 22,
    marginBottom: 10,
    gap: 8,
  },
  sectionTitle: { color: '#24352B', fontSize: 18, fontWeight: '800', textTransform: 'capitalize' },
  sectionSubtitle: { color: '#78847B', fontSize: 12, marginTop: 3 },
  addButton: {
    minHeight: 42,
    backgroundColor: '#0F766E',
    paddingHorizontal: 13,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonText: { color: '#FFFFFF', fontWeight: '800' },
  emptyDay: {
    backgroundColor: '#FFFFFF',
    borderRadius: 15,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2F0F3',
    marginBottom: 20,
  },
  emptyDayText: { color: '#78847B' },
  emptyDayAction: { paddingTop: 12 },
  emptyDayActionText: { color: '#0F766E', fontWeight: '800' },
  eventCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2F0F3',
    borderLeftWidth: 4,
    padding: 13,
    marginBottom: 8,
  },
  eventHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  eventTitle: { flex: 1, color: '#24352B', fontSize: 15, fontWeight: '800' },
  categoryBadge: {
    overflow: 'hidden',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 11,
    fontWeight: '800',
  },
  eventMeta: { color: '#4E6B70', fontSize: 12, marginTop: 7 },
  eventDescription: { color: '#78847B', fontSize: 12, lineHeight: 17, marginTop: 5 },
  eventParticipants: { color: '#78847B', fontSize: 11, marginTop: 7 },
  upcomingDate: {
    color: '#78847B',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'capitalize',
    marginTop: 10,
    marginBottom: 6,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#E2F0F3',
    padding: 17,
    marginTop: 10,
  },
  emptyTitle: { color: '#24352B', fontWeight: '800' },
  emptyText: { color: '#78847B', fontSize: 13, lineHeight: 19, marginTop: 5 },
  errorCard: {
    backgroundColor: '#FFF5F3',
    borderColor: '#F0D8D4',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginTop: 16,
  },
  errorTitle: { color: '#9B453E', fontWeight: '800' },
  errorText: { color: '#7D5B57', fontSize: 12, marginTop: 4 },
  saveErrorCard: {
    backgroundColor: '#FFF5F3',
    borderColor: '#F0D8D4',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginHorizontal: 18,
    marginTop: 4,
  },
  saveErrorText: { color: '#7D5B57', fontSize: 13, lineHeight: 18 },
  retryButton: { alignSelf: 'flex-start', paddingTop: 10 },
  retryText: { color: '#9B453E', fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(24, 38, 29, 0.38)',
  },
  modalSheet: {
    maxHeight: '92%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingBottom: 22,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 10,
  },
  modalTitle: { color: '#24352B', fontSize: 18, fontWeight: '800' },
  closeButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  closeText: { color: '#78847B', fontSize: 28, lineHeight: 32 },
  modalContent: { paddingHorizontal: 18, paddingBottom: 16 },
  detailTitle: { color: '#24352B', fontSize: 23, fontWeight: '800', marginTop: 12 },
  detailMeta: { color: '#4E6B70', fontSize: 14, marginTop: 7 },
  detailDescription: { color: '#4E6B70', fontSize: 14, lineHeight: 21, marginTop: 14 },
  detailSection: { color: '#24352B', fontWeight: '800', marginTop: 18 },
  reminderHint: { color: '#78847B', fontSize: 12, lineHeight: 18, marginTop: 14 },
  detailActions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  secondaryButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: '#D5EDF1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: { color: '#0F766E', fontWeight: '800' },
  deleteButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: '#FFF0ED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteButtonText: { color: '#A44840', fontWeight: '800' },
  fieldLabel: { color: '#4E6B70', fontSize: 13, fontWeight: '700', marginTop: 14, marginBottom: 6 },
  input: {
    minHeight: 48,
    backgroundColor: '#EDF7F8',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D5EDF1',
    paddingHorizontal: 13,
    paddingVertical: 10,
    color: '#24352B',
    fontSize: 15,
  },
  multilineInput: { minHeight: 92, paddingTop: 12 },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choiceChip: {
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#D5EDF1',
    backgroundColor: '#EDF7F8',
    paddingHorizontal: 12,
  },
  choiceText: { color: '#4E6B70', fontSize: 12, fontWeight: '700' },
  participantChipSelected: { backgroundColor: '#0F766E', borderColor: '#0F766E' },
  participantTextSelected: { color: '#FFFFFF' },
  formActions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 12,
  },
  cancelButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: '#F0F2EF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { color: '#4E6B70', fontWeight: '800' },
  saveButton: {
    flex: 1.4,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonText: { color: '#FFFFFF', fontWeight: '800' },
  disabled: { opacity: 0.6 },
});
