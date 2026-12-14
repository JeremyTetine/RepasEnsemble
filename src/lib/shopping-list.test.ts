import { describe, expect, it } from 'vitest';
import {
    buildShoppingList,
    getShoppingItemSourceKey,
    mergeShoppingListState,
} from './shopping-list';

describe('buildShoppingList', () => {
  it('scales ingredients by attendance including guests and merges compatible units', () => {
    const result = buildShoppingList([
      {
        day: 'Lundi',
        meal: 'Dîner',
        dish: 'Lasagnes',
        people: 6,
        recipe: {
          id: 'r1',
          name: 'Lasagnes',
          baseServings: 4,
          verified: true,
          ingredients: [
            { name: 'Farine', quantity: 400, unit: 'g' },
            { name: 'Oeufs', quantity: 2, unit: 'pièces' },
            { name: 'Lait', quantity: 1, unit: 'l' },
          ],
        },
      },
      {
        day: 'Mardi',
        meal: 'Déjeuner',
        dish: 'Pâte',
        people: 2,
        recipe: {
          id: 'r2',
          name: 'Pâte',
          baseServings: 2,
          verified: true,
          ingredients: [
            { name: 'fariné', quantity: 0.5, unit: 'kg' },
            { name: 'Oeufs', quantity: 1, unit: 'unité' },
            { name: 'lait', quantity: 50, unit: 'cl' },
          ],
        },
      },
    ]);

    expect(result.items).toContainEqual({
      name: 'Farine',
      quantity: 1100,
      unit: 'g',
    });
    expect(result.items).toContainEqual({
      name: 'Oeufs',
      quantity: 4,
      unit: 'unité(s)',
    });
    expect(result.items).toContainEqual({
      name: 'Lait',
      quantity: 2000,
      unit: 'ml',
    });
  });

  it('excludes unverified recipes and reports meals that need review', () => {
    const result = buildShoppingList([
      {
        day: 'Mercredi',
        meal: 'Dîner',
        dish: 'Recette proposée',
        people: 3,
        recipe: {
          id: 'r1',
          name: 'Recette proposée',
          baseServings: 2,
          verified: false,
          ingredients: [{ name: 'Tomates', quantity: 2, unit: 'pièces' }],
        },
      },
      {
        day: 'Jeudi',
        meal: 'Déjeuner',
        dish: 'Plat sans recette',
        people: 2,
        recipe: null,
      },
    ]);

    expect(result.items).toEqual([]);
    expect(result.review.map(item => item.reason)).toEqual([
      'unverified_recipe',
      'missing_recipe',
    ]);
  });

  it('does not require a recipe for a meal with no confirmed attendance', () => {
    const result = buildShoppingList([
      {
        day: 'Dimanche',
        meal: 'Dîner',
        dish: 'Aucun présent',
        people: 0,
        recipe: null,
      },
    ]);

    expect(result.review).toEqual([]);
  });
});

describe('mergeShoppingListState', () => {
  it('keeps checked state while using recalculated quantities', () => {
    const saved = [{
      sourceKey: getShoppingItemSourceKey('Farine', 'g'),
      name: 'Farine',
      quantity: 400,
      unit: 'g',
      checked: true,
      manual: false,
      removed: false,
    }];

    expect(
      mergeShoppingListState(
        [{ name: 'fariné', quantity: 750, unit: 'g' }],
        saved
      )
    ).toEqual([{
      ...saved[0],
      name: 'fariné',
      quantity: 750,
    }]);
  });

  it('preserves manual edits and additional items across recalculation', () => {
    const generatedKey = getShoppingItemSourceKey('Tomates', 'pièces');
    const extraKey = getShoppingItemSourceKey('Café', 'g');

    expect(
      mergeShoppingListState(
        [{ name: 'Tomates', quantity: 6, unit: 'unité(s)' }],
        [
          {
            sourceKey: generatedKey,
            name: 'Tomates bio',
            quantity: 4,
            unit: 'unité(s)',
            checked: false,
            manual: true,
            removed: false,
          },
          {
            sourceKey: extraKey,
            name: 'Café',
            quantity: 250,
            unit: 'g',
            checked: false,
            manual: true,
            removed: false,
          },
        ]
      )
    ).toEqual([
      {
        sourceKey: generatedKey,
        name: 'Tomates bio',
        quantity: 4,
        unit: 'unité(s)',
        checked: false,
        manual: true,
        removed: false,
      },
      {
        sourceKey: extraKey,
        name: 'Café',
        quantity: 250,
        unit: 'g',
        checked: false,
        manual: true,
        removed: false,
      },
    ]);
  });

  it('does not display removed items or stale generated items', () => {
    const key = getShoppingItemSourceKey('Lait', 'ml');
    expect(
      mergeShoppingListState(
        [],
        [{
          sourceKey: key,
          name: 'Lait',
          quantity: 500,
          unit: 'ml',
          checked: false,
          manual: false,
          removed: true,
        }]
      )
    ).toEqual([]);
  });
});
