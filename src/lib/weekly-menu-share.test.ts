import { describe, expect, it } from 'vitest';
import {
  buildSmsMenuUrl,
  buildWeeklyMenuMessage,
  buildWhatsAppMenuUrl,
} from './weekly-menu-share';

const weekLabel = 'du 15 décembre au 21 décembre';

describe('buildWeeklyMenuMessage', () => {
  it('regroupe les plats par jour', () => {
    const message = buildWeeklyMenuMessage(
      [
        {
          dayLabel: 'Lundi',
          dateLabel: '15 déc.',
          mealLabel: 'Déjeuner',
          emoji: '🥗',
          dish: 'Salade César',
        },
        {
          dayLabel: 'Lundi',
          dateLabel: '15 déc.',
          mealLabel: 'Dîner',
          emoji: '🍽️',
          dish: 'Riz cantonais',
        },
        {
          dayLabel: 'Mardi',
          dateLabel: '16 déc.',
          mealLabel: 'Déjeuner',
          emoji: '🥗',
          dish: 'Quiche lorraine',
        },
      ],
      weekLabel
    );

    expect(message).toContain('🍽️ Menu de la semaine');
    expect(message).toContain(weekLabel);
    expect(message).toContain('Lundi 15 déc.');
    expect(message).toContain('• 🥗 Déjeuner : Salade César');
    expect(message).toContain('• 🍽️ Dîner : Riz cantonais');
    expect(message).toContain('Mardi 16 déc.');
    expect(message).toContain('Bon appétit !');
  });

  it('ignore les entrées sans plat et retourne vide si rien n’est planifié', () => {
    expect(
      buildWeeklyMenuMessage(
        [
          {
            dayLabel: 'Lundi',
            dateLabel: '15 déc.',
            mealLabel: 'Déjeuner',
            emoji: '🥗',
            dish: '   ',
          },
        ],
        weekLabel
      )
    ).toBe('');
    expect(buildWeeklyMenuMessage([], weekLabel)).toBe('');
  });
});

describe('buildMenuUrls', () => {
  it('encode le message dans les URLs WhatsApp et SMS', () => {
    const message = '🍽️ Menu\n• Déjeuner : Quiche';
    expect(buildWhatsAppMenuUrl(message)).toBe(
      `https://wa.me/?text=${encodeURIComponent(message)}`
    );
    expect(buildSmsMenuUrl(message)).toBe(
      `sms:?&body=${encodeURIComponent(message)}`
    );
  });
});
