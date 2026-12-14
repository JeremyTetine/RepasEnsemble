import {
  isValidCalendarDate,
  isValidCalendarTime,
} from './calendar';

export type CalendarEventCategory =
  | 'family'
  | 'school'
  | 'activity'
  | 'appointment'
  | 'other';

export type CalendarEventDraft = {
  title: string;
  description: string;
  date: string;
  startTime: string;
  endTime: string | null;
  location: string;
  participantMemberIds: string[];
  category: CalendarEventCategory;
  reminderMinutes: number | null;
};

export function getCalendarEventValidationError(
  draft: CalendarEventDraft,
  memberIds: string[]
) {
  if (!draft.title.trim()) {
    return 'Donne un titre à cet événement.';
  }
  if (
    !isValidCalendarDate(draft.date) ||
    !isValidCalendarTime(draft.startTime) ||
    (draft.endTime !== null && !isValidCalendarTime(draft.endTime))
  ) {
    return 'Vérifie la date et les heures de l’événement.';
  }
  if (draft.endTime && draft.endTime <= draft.startTime) {
    return 'L’heure de fin doit être après l’heure de début.';
  }
  if (!draft.participantMemberIds.length) {
    return 'Sélectionne au moins un membre de la famille.';
  }

  const availableMemberIds = new Set(memberIds);
  if (draft.participantMemberIds.some(id => !availableMemberIds.has(id))) {
    return 'La liste des membres a changé. Actualise le calendrier puis réessaie.';
  }

  return null;
}

export function buildCalendarEventPayload(draft: CalendarEventDraft) {
  return {
    title: draft.title.trim(),
    description: draft.description.trim() || null,
    event_date: draft.date,
    start_time: draft.startTime,
    end_time: draft.endTime,
    location: draft.location.trim() || null,
    participant_member_ids: Array.from(new Set(draft.participantMemberIds)),
    category: draft.category,
    reminder_minutes: draft.reminderMinutes,
  };
}
