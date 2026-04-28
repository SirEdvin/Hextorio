import { describe, expect, it } from 'vitest';
import { validateGameData } from './dataValidation';

describe('game data validation', () => {
  it('has internally consistent material, recipe, machine, and hatch data', () => {
    expect(validateGameData()).toEqual([]);
  });
});
