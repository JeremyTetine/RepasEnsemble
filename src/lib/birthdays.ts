export type BirthdayMember = {
  id?: string | null;
  name: string;
  birth_date: string | null;
};

/**
 * Membres dont l'anniversaire tombe le `dayKey` donné (mois-jour,
 * année ignorée). `currentMemberId` permet d'exclure la personne
 * qui remplit le sondage : on n'invite pas quelqu'un pour son propre
 * anniversaire.
 */
export function birthdayMembersOn(
  members: BirthdayMember[],
  dayKey: string,
  currentMemberId?: string | null
): BirthdayMember[] {
  const monthDay = dayKey.slice(5);
  return members.filter(
    member =>
      member.birth_date &&
      member.birth_date.slice(5) === monthDay &&
      (!currentMemberId || member.id !== currentMemberId)
  );
}

/**
 * Nombre d'invités suggérés pour un repas : un par anniversaire
 * familial ce jour-là (hors soi-même).
 */
export function birthdayGuestSuggestion(
  members: BirthdayMember[],
  dayKey: string,
  currentMemberId?: string | null
): number {
  return birthdayMembersOn(members, dayKey, currentMemberId).length;
}
