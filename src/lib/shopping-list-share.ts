export type ShareableShoppingItem = {
  name: string;
  quantity: number;
  unit: string;
  checked: boolean;
  removed?: boolean;
};

function formatQuantity(quantity: number, unit: string): string {
  const formatted = quantity.toLocaleString('fr-FR', {
    maximumFractionDigits: 2,
  });
  return `${formatted} ${unit}`.trim();
}

export function buildShoppingListMessage(
  items: ShareableShoppingItem[],
  weekLabel: string
): string {
  const pending = items.filter(item => !item.checked && !item.removed);
  const lines = [
    `🛒 Courses Repas Ensemble — ${weekLabel}`,
    '',
  ];

  if (pending.length === 0) {
    lines.push('Tout est déjà acheté ✅');
  } else {
    for (const item of pending) {
      lines.push(`• ${formatQuantity(item.quantity, item.unit)} ${item.name}`);
    }
    lines.push('', `${pending.length} article${pending.length > 1 ? 's' : ''} à prendre.`);
  }

  return lines.join('\n');
}

export function buildWhatsAppShoppingUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function buildSmsShoppingUrl(message: string): string {
  return `sms:?&body=${encodeURIComponent(message)}`;
}
