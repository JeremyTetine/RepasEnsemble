export type RecipeIngredientInput = {
  name: string;
  quantity: number;
  unit: string;
};

export function parseRecipeIngredients(value: string): RecipeIngredientInput[] {
  const lines = value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const ingredients: RecipeIngredientInput[] = [];

  for (const [index, line] of lines.entries()) {
    const [name, rawQuantity, unit, ...extra] = line
      .split('|')
      .map(part => part.trim());
    const quantity = Number(rawQuantity?.replace(',', '.'));
    if (
      !name ||
      !rawQuantity ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      !unit ||
      extra.length > 0
    ) {
      throw new Error(
        `Ligne ${index + 1} invalide. Format attendu : ingrédient | quantité | unité.`
      );
    }
    ingredients.push({ name, quantity, unit });
  }

  return ingredients;
}

export function parseOptionalMinutes(value: string, label: string) {
  if (!value.trim()) return null;
  const minutes = Number(value);
  if (!Number.isInteger(minutes) || minutes < 0) {
    throw new Error(`${label} doit être un nombre entier positif ou nul.`);
  }
  return minutes;
}
