export type StatsResponse = {
  member_id: string;
  week_start: string;
  day_index: number;
  meal_id: string;
  status: string;
  guests: number | null;
};

export type StatsMenu = {
  week_start: string;
  day_index: number;
  meal_id: string;
  dish: string | null;
};

export type StatsMember = {
  id: string;
  name: string;
};

export type DishStat = {
  dish: string;
  timesServed: number;
  totalPeople: number;
  averagePeople: number;
};

export type MemberStat = {
  memberId: string;
  name: string;
  present: number;
  absent: number;
  uncertain: number;
  guestsTotal: number;
  answeredSlots: number;
  responseRate: number;
};

const SLOTS_PER_WEEK = 14; // 7 jours × déjeuner + dîner

function slotKey(weekStart: string, dayIndex: number, mealId: string) {
  return `${weekStart}|${dayIndex}|${mealId}`;
}

/** Repas les plus servis : comptés depuis les menus de la semaine. */
export function buildDishStats(
  menus: StatsMenu[],
  responses: StatsResponse[]
): DishStat[] {
  const peopleBySlot = new Map<string, number>();
  for (const response of responses) {
    if (response.status !== 'present') continue;
    const key = slotKey(
      response.week_start,
      response.day_index,
      response.meal_id
    );
    peopleBySlot.set(
      key,
      (peopleBySlot.get(key) || 0) + 1 + Math.max(0, response.guests || 0)
    );
  }

  const byDish = new Map<string, DishStat>();
  for (const menu of menus) {
    const dish = menu.dish?.trim();
    if (!dish) continue;
    const key = slotKey(menu.week_start, menu.day_index, menu.meal_id);
    const people = peopleBySlot.get(key) || 0;
    const current = byDish.get(dish) || {
      dish,
      timesServed: 0,
      totalPeople: 0,
      averagePeople: 0,
    };
    current.timesServed += 1;
    current.totalPeople += people;
    byDish.set(dish, current);
  }

  return [...byDish.values()]
    .map(stat => ({
      ...stat,
      averagePeople:
        stat.timesServed > 0
          ? Math.round((stat.totalPeople / stat.timesServed) * 10) / 10
          : 0,
    }))
    .sort(
      (left, right) =>
        right.timesServed - left.timesServed ||
        right.totalPeople - left.totalPeople ||
        left.dish.localeCompare(right.dish, 'fr-FR')
    );
}

/** Participation de chaque membre sur la période observée. */
export function buildMemberStats(
  members: StatsMember[],
  responses: StatsResponse[]
): MemberStat[] {
  const weeks = new Set(responses.map(response => response.week_start));
  const totalSlots = Math.max(weeks.size, 1) * SLOTS_PER_WEEK;

  const byMember = new Map<string, MemberStat>();
  for (const member of members) {
    byMember.set(member.id, {
      memberId: member.id,
      name: member.name,
      present: 0,
      absent: 0,
      uncertain: 0,
      guestsTotal: 0,
      answeredSlots: 0,
      responseRate: 0,
    });
  }

  for (const response of responses) {
    const stat = byMember.get(response.member_id);
    if (!stat) continue;
    stat.answeredSlots += 1;
    if (response.status === 'present') {
      stat.present += 1;
      stat.guestsTotal += Math.max(0, response.guests || 0);
    } else if (response.status === 'absent') {
      stat.absent += 1;
    } else {
      stat.uncertain += 1;
    }
  }

  return [...byMember.values()]
    .map(stat => ({
      ...stat,
      responseRate:
        totalSlots > 0
          ? Math.round((stat.answeredSlots / totalSlots) * 100)
          : 0,
    }))
    .sort(
      (left, right) =>
        right.responseRate - left.responseRate ||
        right.present - left.present ||
        left.name.localeCompare(right.name, 'fr-FR')
    );
}
