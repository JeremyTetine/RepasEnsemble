import { describe, expect, it } from 'vitest';
import { parseOptionalMinutes, parseRecipeIngredients } from './recipe-input';

describe('recipe input parsing', () => {
  it('parses ingredient rows and decimal commas', () => {
    expect(
      parseRecipeIngredients('Farine | 400 | g\nHuile | 0,5 | l')
    ).toEqual([
      { name: 'Farine', quantity: 400, unit: 'g' },
      { name: 'Huile', quantity: 0.5, unit: 'l' },
    ]);
  });

  it('rejects malformed or non-positive ingredients', () => {
    expect(() => parseRecipeIngredients('Farine | 0 | g')).toThrow(
      'Ligne 1 invalide'
    );
    expect(() => parseRecipeIngredients('Farine | 2 | g | extra')).toThrow(
      'Ligne 1 invalide'
    );
  });

  it('accepts empty optional times and validates entered minutes', () => {
    expect(parseOptionalMinutes('', 'Temps')).toBeNull();
    expect(parseOptionalMinutes('25', 'Temps')).toBe(25);
    expect(() => parseOptionalMinutes('1.5', 'Temps')).toThrow();
    expect(() => parseOptionalMinutes('-1', 'Temps')).toThrow();
  });
});
