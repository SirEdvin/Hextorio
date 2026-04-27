import { MATERIAL_BY_NAME, type MachineRecipeDef, type MachineRecipeType } from '../data';

export interface MachineRecipeSelection {
  recipe: MachineRecipeDef | null;
  cachedRecipeId: string | null;
  fromCache: boolean;
}

export function buildMachineRecipePools(recipes: MachineRecipeDef[]): Map<MachineRecipeType, MachineRecipeDef[]> {
  const pools = new Map<MachineRecipeType, MachineRecipeDef[]>();
  recipes.forEach((recipe) => {
    const pool = pools.get(recipe.recipeType) ?? [];
    pool.push(recipe);
    pools.set(recipe.recipeType, pool);
  });
  return pools;
}

export function selectMachineRecipe(
  recipes: MachineRecipeDef[],
  cachedRecipeId: string | null,
  canRunRecipe: (recipe: MachineRecipeDef) => boolean,
): MachineRecipeSelection {
  const cached = cachedRecipeId ? recipes.find((recipe) => recipe.id === cachedRecipeId) : undefined;
  if (cached && canRunRecipe(cached)) return { recipe: cached, cachedRecipeId: cached.id, fromCache: true };

  const selected = recipes.find((recipe) => canRunRecipe(recipe)) ?? null;
  return { recipe: selected, cachedRecipeId: selected?.id ?? null, fromCache: false };
}

export function contentMedium(content: string): 'item' | 'fluid' {
  return MATERIAL_BY_NAME[content]?.type === 'fluid' ? 'fluid' : 'item';
}
