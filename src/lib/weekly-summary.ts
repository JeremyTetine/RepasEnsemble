import { MEALS } from './meals';

export type SummaryMember = {
  id: string;
  name: string;
};

export type SummaryResponse = {
  member_id: string;
  day_index: number;
  meal_id: string;
  status: 'present' | 'absent' | 'uncertain';
  guests: number | null;
  meal_wish?: string | null;
};

export type SummaryMenu = {
  day_index: number;
  meal_id: string;
  dish: string | null;
};

export type SummaryPreference = {
  member_id: string;
  preferences: string[] | null;
  allergies: string[] | null;
  dislikes: string[] | null;
  restrictions: string[] | null;
  notes: string | null;
};

export type WeeklySummarySlot = {
  dayIndex: number;
  day: string;
  mealId: string;
  meal: string;
  plannedDish: string | null;
  suggestions: string[];
  totalPeople: number;
  responses: {
    memberId: string;
    memberName: string;
    status: SummaryResponse['status'] | 'no_response';
    guests: number;
  }[];
};

export type WeeklySummary = {
  family: string;
  weekStart: string;
  missingResponses: number;
  slots: WeeklySummarySlot[];
  preferences: {
    memberName: string;
    preferences: string[];
    allergies: string[];
    dislikes: string[];
    restrictions: string[];
    notes: string | null;
  }[];
};

const DAYS = [
  'Lundi',
  'Mardi',
  'Mercredi',
  'Jeudi',
  'Vendredi',
  'Samedi',
  'Dimanche',
];

export function buildWeeklySummary(input: {
  family: string;
  weekStart: string;
  members: SummaryMember[];
  responses: SummaryResponse[];
  menus: SummaryMenu[];
  preferences: SummaryPreference[];
}): WeeklySummary {
  const responseBySlot = new Map<string, SummaryResponse>();
  for (const response of input.responses) {
    responseBySlot.set(
      `${response.day_index}-${response.meal_id}-${response.member_id}`,
      response
    );
  }

  const menuBySlot = new Map<string, string>();
  for (const menu of input.menus) {
    menuBySlot.set(
      `${menu.day_index}-${menu.meal_id}`,
      menu.dish?.trim() || ''
    );
  }

  const slots = DAYS.flatMap((day, dayIndex) =>
    MEALS.map(({ id: mealId, label: meal }) => {
      const responses: WeeklySummarySlot['responses'] = input.members.map(member => {
        const response = responseBySlot.get(
          `${dayIndex}-${mealId}-${member.id}`
        );
        const guests =
          response?.status === 'present'
            ? Math.max(0, Math.trunc(response.guests || 0))
            : 0;

        return {
          memberId: member.id,
          memberName: member.name,
          status: response?.status || 'no_response',
          guests,
        };
      });

      const suggestions = Array.from(
        new Set(
          input.responses
            .filter(
              response =>
                response.day_index === dayIndex &&
                response.meal_id === mealId &&
                response.meal_wish?.trim()
            )
            .map(response => response.meal_wish!.trim())
        )
      );

      return {
        dayIndex,
        day,
        mealId,
        meal,
        plannedDish: menuBySlot.get(`${dayIndex}-${mealId}`) || null,
        suggestions,
        totalPeople: responses.reduce(
          (total, response) =>
            total +
            (response.status === 'present' ? 1 + response.guests : 0),
          0
        ),
        responses,
      };
    })
  );

  const missingResponses = slots.reduce(
    (total, slot) =>
      total +
      slot.responses.filter(response => response.status === 'no_response')
        .length,
    0
  );

  const memberNames = new Map(
    input.members.map(member => [member.id, member.name])
  );
  const preferences = input.preferences.map(preference => ({
    memberName: memberNames.get(preference.member_id) || 'Membre',
    preferences: preference.preferences || [],
    allergies: preference.allergies || [],
    dislikes: preference.dislikes || [],
    restrictions: preference.restrictions || [],
    notes: preference.notes,
  }));

  return {
    family: input.family,
    weekStart: input.weekStart,
    missingResponses,
    slots,
    preferences,
  };
}
