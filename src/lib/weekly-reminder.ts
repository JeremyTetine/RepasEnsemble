import { getSurveySlots, isSurveySlot } from './survey-slots';

export type ReminderMember = {
  id: string;
};

export type ReminderResponse = {
  member_id: string;
  day_index: number;
  meal_id: string;
};

export function getIncompleteReminderMemberIds(
  members: ReminderMember[],
  responses: ReminderResponse[]
) {
  const memberIds = new Set(members.map(member => member.id));
  const answeredSlots = new Map<string, Set<string>>();

  for (const response of responses) {
    if (
      !memberIds.has(response.member_id) ||
      !isSurveySlot(response.day_index, response.meal_id)
    ) {
      continue;
    }

    const memberSlots =
      answeredSlots.get(response.member_id) || new Set<string>();
    memberSlots.add(`${response.day_index}-${response.meal_id}`);
    answeredSlots.set(response.member_id, memberSlots);
  }

  const requiredSlots = getSurveySlots().length;
  const seenMembers = new Set<string>();
  return members
    .map(member => member.id)
    .filter(memberId => {
      if (seenMembers.has(memberId)) return false;
      seenMembers.add(memberId);
      return (answeredSlots.get(memberId)?.size || 0) < requiredSlots;
    });
}

export function getWeeklyReminderIdempotencyKey(
  familyId: string,
  weekStart: string,
  memberId: string
) {
  return `weekly-reminder/${familyId}/${weekStart}/${memberId}`;
}
