export type RecipeIngredient = {
  name: string;
  quantity: number;
  unit: string;
};

export type ShoppingRecipe = {
  id: string;
  name: string;
  baseServings: number;
  verified: boolean;
  ingredients: RecipeIngredient[];
};

export type ShoppingMeal = {
  day: string;
  meal: string;
  people: number;
  dish: string;
  recipe: ShoppingRecipe | null;
};

export type ShoppingListItem = {
  name: string;
  quantity: number;
  unit: string;
};

export type SavedShoppingItem = ShoppingListItem & {
  sourceKey: string;
  checked: boolean;
  manual: boolean;
  removed: boolean;
};

export type EditableShoppingItem = SavedShoppingItem;

export type ShoppingListReview = {
  day: string;
  meal: string;
  dish: string;
  reason: 'missing_recipe' | 'unverified_recipe';
};

function normalizeText(value: string) {
  return value
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr-FR');
}

function normalizeUnit(unit: string) {
  const normalized = normalizeText(unit).replace(/\s+/g, '');

  if (['kg', 'kilogramme', 'kilogrammes'].includes(normalized)) {
    return { unit: 'g', factor: 1000 };
  }
  if (['g', 'gr', 'gramme', 'grammes'].includes(normalized)) {
    return { unit: 'g', factor: 1 };
  }
  if (
    ['mg', 'milligramme', 'milligrammes'].includes(normalized)
  ) {
    return { unit: 'g', factor: 0.001 };
  }
  if (['l', 'litre', 'litres'].includes(normalized)) {
    return { unit: 'ml', factor: 1000 };
  }
  if (
    ['cl', 'centilitre', 'centilitres'].includes(normalized)
  ) {
    return { unit: 'ml', factor: 10 };
  }
  if (['ml', 'millilitre', 'millilitres'].includes(normalized)) {
    return { unit: 'ml', factor: 1 };
  }
  if (
    [
      'unite',
      'unites',
      'unite(s)',
      'piece',
      'pieces',
      'pc',
      'pcs',
    ].includes(normalized)
  ) {
    return { unit: 'unité(s)', factor: 1 };
  }

  return { unit: normalized, factor: 1 };
}

export function getShoppingItemSourceKey(name: string, unit: string) {
  return `ingredient:${normalizeText(name)}|${normalizeUnit(unit).unit}`;
}

export function mergeShoppingListState(
  generatedItems: ShoppingListItem[],
  savedItems: SavedShoppingItem[]
): EditableShoppingItem[] {
  const savedByKey = new Map(
    savedItems.map(item => [item.sourceKey, item])
  );
  const generatedKeys = new Set<string>();

  const merged = generatedItems.map(item => {
    const sourceKey = getShoppingItemSourceKey(item.name, item.unit);
    generatedKeys.add(sourceKey);
    const saved = savedByKey.get(sourceKey);

    return {
      sourceKey,
      name: saved?.manual ? saved.name : item.name,
      quantity: saved?.manual ? saved.quantity : item.quantity,
      unit: saved?.manual ? saved.unit : item.unit,
      checked: saved?.checked ?? false,
      manual: saved?.manual ?? false,
      removed: saved?.removed ?? false,
    };
  });

  for (const item of savedItems) {
    if (item.manual && !generatedKeys.has(item.sourceKey)) {
      merged.push(item);
    }
  }

  return merged.filter(item => !item.removed);
}

export function buildShoppingList(meals: ShoppingMeal[]): {
  items: ShoppingListItem[];
  review: ShoppingListReview[];
} {
  const totals = new Map<
    string,
    { name: string; quantity: number; unit: string }
  >();
  const review: ShoppingListReview[] = [];

  for (const meal of meals) {
    if (meal.people <= 0) continue;

    if (!meal.recipe) {
      review.push({
        day: meal.day,
        meal: meal.meal,
        dish: meal.dish,
        reason: 'missing_recipe',
      });
      continue;
    }

    if (!meal.recipe.verified) {
      review.push({
        day: meal.day,
        meal: meal.meal,
        dish: meal.dish,
        reason: 'unverified_recipe',
      });
      continue;
    }

    if (meal.recipe.baseServings <= 0) {
      review.push({
        day: meal.day,
        meal: meal.meal,
        dish: meal.dish,
        reason: 'unverified_recipe',
      });
      continue;
    }

    const scale = meal.people / meal.recipe.baseServings;
    for (const ingredient of meal.recipe.ingredients) {
      const name = ingredient.name.trim();
      const unit = normalizeUnit(ingredient.unit);
      if (
        !name ||
        !unit.unit ||
        !Number.isFinite(ingredient.quantity) ||
        ingredient.quantity <= 0
      ) {
        continue;
      }

      const key = `${normalizeText(name)}|${unit.unit}`;
      const current = totals.get(key);
      const scaledQuantity =
        ingredient.quantity * scale * unit.factor;

      if (current) {
        current.quantity += scaledQuantity;
      } else {
        totals.set(key, {
          name,
          quantity: scaledQuantity,
          unit: unit.unit,
        });
      }
    }
  }

  const items = Array.from(totals.values())
    .map(item => ({
      ...item,
      quantity: Math.round(item.quantity * 100) / 100,
    }))
    .sort((left, right) =>
      left.name.localeCompare(right.name, 'fr-FR')
    );

  return { items, review };
}
