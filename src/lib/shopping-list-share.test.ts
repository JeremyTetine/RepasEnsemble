import { describe, expect, it } from 'vitest';
import {
  buildShoppingListMessage,
  buildSmsShoppingUrl,
  buildWhatsAppShoppingUrl,
} from './shopping-list-share';

const weekLabel = 'semaine du 2025-12-15 au 2025-12-21';

describe('buildShoppingListMessage', () => {
  it('liste uniquement les articles non cochés et non retirés', () => {
    const message = buildShoppingListMessage(
      [
        { name: 'Farine', quantity: 500, unit: 'g', checked: false },
        { name: 'Œufs', quantity: 6, unit: 'unité(s)', checked: true },
        { name: 'Sucre', quantity: 1, unit: 'kg', checked: false, removed: true },
        { name: 'Lait', quantity: 1, unit: 'L', checked: false },
      ],
      weekLabel
    );

    expect(message).toContain('🛒 Courses Repas Ensemble — ' + weekLabel);
    expect(message).toContain('• 500 g Farine');
    expect(message).toContain('• 1 L Lait');
    expect(message).not.toContain('Œufs');
    expect(message).not.toContain('Sucre');
    expect(message).toContain('2 articles à prendre.');
  });

  it('indique quand tout est déjà acheté', () => {
    const message = buildShoppingListMessage(
      [{ name: 'Pain', quantity: 1, unit: 'unité(s)', checked: true }],
      weekLabel
    );
    expect(message).toContain('Tout est déjà acheté ✅');
  });

  it('gère une liste vide', () => {
    const message = buildShoppingListMessage([], weekLabel);
    expect(message).toContain('Tout est déjà acheté ✅');
  });
});

describe('buildShoppingListUrls', () => {
  it('encode le message dans les URLs WhatsApp et SMS', () => {
    const message = '🛒 Courses\n• 500 g Farine';
    expect(buildWhatsAppShoppingUrl(message)).toBe(
      `https://wa.me/?text=${encodeURIComponent(message)}`
    );
    expect(buildSmsShoppingUrl(message)).toBe(
      `sms:?&body=${encodeURIComponent(message)}`
    );
  });
});
