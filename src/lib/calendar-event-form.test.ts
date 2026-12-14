import { describe, expect, it } from 'vitest';
import {
  buildCalendarEventPayload,
  getCalendarEventValidationError,
  type CalendarEventDraft,
} from './calendar-event-form';

const validDraft: CalendarEventDraft = {
  title: '  Match  ',
  description: '  Au stade  ',
  date: '2026-06-15',
  startTime: '09:00',
  endTime: '10:00',
  location: '  Stade  ',
  participantMemberIds: ['member-1', 'member-1', 'member-2'],
  category: 'activity',
  reminderMinutes: 60,
};

describe('calendar event form', () => {
  it('validates required fields and family participants', () => {
    expect(
      getCalendarEventValidationError(validDraft, ['member-1', 'member-2'])
    ).toBeNull();
    expect(
      getCalendarEventValidationError(
        { ...validDraft, participantMemberIds: [] },
        ['member-1']
      )
    ).toContain('au moins un membre');
    expect(
      getCalendarEventValidationError(validDraft, ['member-1'])
    ).toContain('liste des membres');
    expect(
      getCalendarEventValidationError(
        { ...validDraft, endTime: '08:59' },
        ['member-1', 'member-2']
      )
    ).toContain('après l’heure de début');
  });

  it('builds the exact database payload and deduplicates participants', () => {
    expect(buildCalendarEventPayload(validDraft)).toEqual({
      title: 'Match',
      description: 'Au stade',
      event_date: '2026-06-15',
      start_time: '09:00',
      end_time: '10:00',
      location: 'Stade',
      participant_member_ids: ['member-1', 'member-2'],
      category: 'activity',
      reminder_minutes: 60,
    });
  });
});
