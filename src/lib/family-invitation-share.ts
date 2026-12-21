import { getFamilyInvitationUrl } from './family-invitation-link';

export function buildFamilyInvitationMessage(invitationUrl: string): string {
  return [
    'Rejoins RepasEnsemble pour organiser les repas de la famille ensemble 🍽️',
    'Chacun dit quand il est là, on choisit les menus ensemble et la liste de courses se prépare toute seule.',
    `Crée ton compte avec l’adresse e-mail qui a reçu cette invitation : ${invitationUrl}`,
  ].join('\n');
}

export function buildFamilyInvitationShareText(token: string): string {
  return buildFamilyInvitationMessage(getFamilyInvitationUrl(token));
}

export function buildWhatsAppInvitationUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function buildSmsInvitationUrl(message: string): string {
  return `sms:?&body=${encodeURIComponent(message)}`;
}
