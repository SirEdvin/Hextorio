import {
  BUILDABLE_MACHINE_IDS,
  BUILD_ITEM_BY_MACHINE_ID,
  DEPOSITS,
  EDGES,
  HATCH_ITEM_BY_TYPE,
  HATCH_TYPE_BY_ITEM,
  HATCH_TYPES,
  LV_CABLE_ITEM,
  MACHINES,
  MACHINE_RECIPES,
  MANUAL_RECIPES,
  MATERIALS,
  MATERIAL_BY_NAME,
  slotsForMachine,
  type Inventory,
  type MachineId,
  type MachineRecipeDef,
  type ManualRecipeDef,
} from '../data';
import { QUESTS } from './quests';

const SPECIAL_CONTENT = new Set(['EU']);

export function validateGameData(): string[] {
  const errors: string[] = [];
  const materialNames = new Set(MATERIALS.map((material) => material.name));
  const knownContent = new Set([...materialNames, ...SPECIAL_CONTENT]);
  addDuplicates(errors, MATERIALS.map((material) => material.id), 'material id');
  addDuplicates(errors, MATERIALS.map((material) => material.name), 'material name');
  addDuplicates(errors, MANUAL_RECIPES.map((recipe) => recipe.id), 'manual recipe id');
  addDuplicates(errors, MACHINE_RECIPES.map((recipe) => recipe.id), 'machine recipe id');

  Object.values(DEPOSITS).forEach((deposit) => {
    if (!knownContent.has(deposit.item)) errors.push(`Deposit ${deposit.id} references missing item ${deposit.item}.`);
  });

  validateBuildItems(errors, materialNames);
  validateHatchItems(errors, materialNames);
  validateSlotLayouts(errors);
  MANUAL_RECIPES.forEach((recipe) => validateManualRecipe(errors, recipe, knownContent));
  MACHINE_RECIPES.forEach((recipe) => validateMachineRecipe(errors, recipe, knownContent));
  QUESTS.forEach((quest) => validateInventory(errors, quest.rewards, knownContent, `Quest ${quest.id} reward`));

  if (!MATERIAL_BY_NAME[LV_CABLE_ITEM]) errors.push(`${LV_CABLE_ITEM} is missing from materials.`);
  return errors;
}

function validateBuildItems(errors: string[], materialNames: Set<string>): void {
  BUILDABLE_MACHINE_IDS.forEach((machineId) => {
    const item = BUILD_ITEM_BY_MACHINE_ID[machineId];
    if (!item) {
      errors.push(`Buildable machine ${machineId} has no build item.`);
      return;
    }
    if (!materialNames.has(item)) errors.push(`Buildable machine ${machineId} references missing build item ${item}.`);
  });
}

function validateHatchItems(errors: string[], materialNames: Set<string>): void {
  Object.entries(HATCH_ITEM_BY_TYPE).forEach(([typeId, item]) => {
    if (!item) return;
    if (!materialNames.has(item)) errors.push(`Hatch ${typeId} references missing item ${item}.`);
    if (HATCH_TYPE_BY_ITEM[item] !== typeId) errors.push(`Hatch item reverse lookup for ${item} does not point to ${typeId}.`);
  });
}

function validateSlotLayouts(errors: string[]): void {
  (Object.keys(MACHINES) as MachineId[]).forEach((machineId) => {
    const slots = slotsForMachine(machineId);
    EDGES.forEach((edge) => {
      if (!Array.isArray(slots[edge.id])) errors.push(`${machineId} is missing ${edge.id} slot array.`);
      slots[edge.id]?.forEach((hatchType) => {
        if (!HATCH_TYPES[hatchType]) errors.push(`${machineId} ${edge.id} contains unknown hatch type ${hatchType}.`);
      });
    });
  });
}

function validateManualRecipe(errors: string[], recipe: ManualRecipeDef, knownContent: Set<string>): void {
  if (recipe.seconds <= 0) errors.push(`Manual recipe ${recipe.id} has non-positive duration.`);
  validateInventory(errors, recipe.inputs, knownContent, `Manual recipe ${recipe.id} input`);
  validateInventory(errors, recipe.outputs, knownContent, `Manual recipe ${recipe.id} output`);
}

function validateMachineRecipe(errors: string[], recipe: MachineRecipeDef, knownContent: Set<string>): void {
  const machinesForType = Object.values(MACHINES).filter((machine) => machine.recipeType === recipe.recipeType);
  if (machinesForType.length === 0) errors.push(`Machine recipe ${recipe.id} uses unused recipe type ${recipe.recipeType}.`);
  if ((recipe.seconds ?? 1) <= 0) errors.push(`Machine recipe ${recipe.id} has non-positive duration.`);
  validateInventory(errors, recipe.inputs ?? {}, knownContent, `Machine recipe ${recipe.id} input`);
  validateInventory(errors, recipe.outputs ?? {}, knownContent, `Machine recipe ${recipe.id} output`);
}

function validateInventory(errors: string[], inventory: Inventory, knownContent: Set<string>, label: string): void {
  Object.entries(inventory).forEach(([item, amount]) => {
    if (!knownContent.has(item)) errors.push(`${label} references missing content ${item}.`);
    if (!Number.isFinite(amount) || amount <= 0) errors.push(`${label} ${item} has invalid amount ${amount}.`);
  });
}

function addDuplicates(errors: string[], values: string[], label: string): void {
  const seen = new Set<string>();
  values.forEach((value) => {
    if (seen.has(value)) errors.push(`Duplicate ${label}: ${value}.`);
    seen.add(value);
  });
}
