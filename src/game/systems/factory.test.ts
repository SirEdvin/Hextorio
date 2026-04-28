import { describe, expect, it } from 'vitest';
import { ENERGY_TICKS_PER_SECOND, MACHINE_RECIPES, slotsForMachine, type EdgeId, type HatchTypeId, type Inventory, type MachineId, type MachinePlacement, type MachineRecipeDef, type SlotGrid } from '../data';
import { hexKey } from '../hex';
import { FactorySimulation } from './factory';
import { buildMachineRecipePools, selectMachineRecipe } from './recipes';

type MutableHatch = {
  typeId: HatchTypeId;
  stored: number;
  content: string | null;
  filter: string;
};

type MutableMachineState = {
  hatches: Record<string, MutableHatch>;
  cachedRecipeId: string | null;
  status: string;
};

function createMachine(machineId: MachineId, hatches: [EdgeId, number, HatchTypeId][]) {
  const simulation = new FactorySimulation();
  const placement: MachinePlacement = { q: 0, r: 0, machineId };
  const slots = slotsForMachine(machineId);
  hatches.forEach(([edgeId, slotIndex, hatchType]) => {
    slots[edgeId][slotIndex] = hatchType;
  });
  const slotsByKey = new Map<string, SlotGrid>([[hexKey(placement), slots]]);
  const state = mutableState(simulation, placement, slots);
  return { simulation, placement, slots, slotsByKey, state };
}

function mutableState(simulation: FactorySimulation, placement: MachinePlacement, slots: SlotGrid): MutableMachineState {
  simulation.getMachineState(placement, slots);
  const states = (simulation as unknown as { machineStates: Map<string, MutableMachineState> }).machineStates;
  const state = states.get(hexKey(placement));
  if (!state) throw new Error('Machine state was not created.');
  return state;
}

function hatch(state: MutableMachineState, edgeId: EdgeId, slotIndex = 0): MutableHatch {
  return state.hatches[`${edgeId}:${slotIndex}`];
}

function store(hatchState: MutableHatch, content: string, amount: number): void {
  hatchState.content = content;
  hatchState.stored = amount;
}

function storedByContent(state: MutableMachineState, hatchType: HatchTypeId): Record<string, number> {
  const totals: Record<string, number> = {};
  Object.values(state.hatches).forEach((hatchState) => {
    if (hatchState.typeId !== hatchType || !hatchState.content || hatchState.stored <= 0) return;
    totals[hatchState.content] = (totals[hatchState.content] ?? 0) + hatchState.stored;
  });
  return totals;
}

function runTicks(simulation: FactorySimulation, placement: MachinePlacement, slotsByKey: Map<string, SlotGrid>, ticks: number): void {
  for (let tick = 0; tick < ticks; tick += 1) {
    simulation.step([placement], slotsByKey, [], []);
  }
}

function fillStorageSlots(simulation: FactorySimulation, placements: MachinePlacement[], slotsByKey = new Map<string, SlotGrid>()): void {
  let index = 0;
  while (simulation.getSnapshot(placements, slotsByKey, []).storageSlotsUsed < simulation.getSnapshot(placements, slotsByKey, []).storageSlotsCapacity) {
    const stored = simulation.storeInventoryItem(`Storage Filler ${index}`, placements, 1);
    expect(stored).toBe(true);
    index += 1;
  }
}

function canRunFromInventory(inventory: Inventory, recipe: MachineRecipeDef): boolean {
  return Object.entries(recipe.inputs ?? {}).every(([content, amount]) => (inventory[content] ?? 0) >= amount);
}

function consumeRecipeInputs(inventory: Inventory, recipe: MachineRecipeDef): void {
  Object.entries(recipe.inputs ?? {}).forEach(([content, amount]) => {
    inventory[content] = Math.max(0, (inventory[content] ?? 0) - amount);
  });
}

describe('machine recipe selector', () => {
  it('keeps selecting cached copper recipes before switching to tin when copper input runs out', () => {
    const recipes = buildMachineRecipePools(MACHINE_RECIPES).get('bender') ?? [];
    const inventory: Inventory = { 'Copper Ingot': 3, 'Tin Ingot': 2 };
    const selectedRecipeIds: string[] = [];
    let cachedRecipeId: string | null = null;

    for (let cycle = 0; cycle < 5; cycle += 1) {
      const selection = selectMachineRecipe(recipes, cachedRecipeId, (recipe) => canRunFromInventory(inventory, recipe));
      expect(selection.recipe).not.toBeNull();
      selectedRecipeIds.push(selection.recipe?.id ?? 'none');
      cachedRecipeId = selection.cachedRecipeId;
      consumeRecipeInputs(inventory, selection.recipe as MachineRecipeDef);
    }

    expect(selectedRecipeIds).toEqual([
      'copper_bend_plate',
      'copper_bend_plate',
      'copper_bend_plate',
      'tin_bend_plate',
      'tin_bend_plate',
    ]);
  });

  it('reports when a selection came from cache', () => {
    const recipes = buildMachineRecipePools(MACHINE_RECIPES).get('bender') ?? [];
    const inventory: Inventory = { 'Tin Ingot': 2, 'Copper Ingot': 1 };

    const first = selectMachineRecipe(recipes, 'tin_bend_plate', (recipe) => canRunFromInventory(inventory, recipe));
    expect(first.recipe?.id).toBe('tin_bend_plate');
    expect(first.fromCache).toBe(true);

    consumeRecipeInputs(inventory, first.recipe as MachineRecipeDef);
    const second = selectMachineRecipe(recipes, first.cachedRecipeId, (recipe) => canRunFromInventory(inventory, recipe));
    expect(second.recipe?.id).toBe('tin_bend_plate');
    expect(second.fromCache).toBe(true);

    consumeRecipeInputs(inventory, second.recipe as MachineRecipeDef);
    const third = selectMachineRecipe(recipes, second.cachedRecipeId, (recipe) => canRunFromInventory(inventory, recipe));
    expect(third.recipe?.id).toBe('copper_bend_plate');
    expect(third.fromCache).toBe(false);
  });

  it('clears the cached recipe when no recipe can run', () => {
    const recipes = buildMachineRecipePools(MACHINE_RECIPES).get('bender') ?? [];
    const selection = selectMachineRecipe(recipes, 'copper_bend_plate', () => false);

    expect(selection.recipe).toBeNull();
    expect(selection.cachedRecipeId).toBeNull();
    expect(selection.fromCache).toBe(false);
  });
});

describe('FactorySimulation recipe selection', () => {
  it('runs three cached copper bender recipes, then switches to tin when copper inputs run out', () => {
    const { simulation, placement, slotsByKey, state } = createMachine('bender', [
      ['N', 0, 'energy_in'],
      ['NE', 0, 'item_in'],
      ['SE', 0, 'item_in'],
      ['S', 0, 'item_out'],
      ['SW', 0, 'item_out'],
    ]);
    hatch(state, 'N').stored = 10 * 32 * ENERGY_TICKS_PER_SECOND;
    store(hatch(state, 'NE'), 'Copper Ingot', 3);
    store(hatch(state, 'SE'), 'Tin Ingot', 2);

    runTicks(simulation, placement, slotsByKey, 5);

    expect(storedByContent(state, 'item_out')).toEqual({
      'Copper Plate': 3,
      'Tin Plate': 2,
    });
    expect(storedByContent(state, 'item_in')).toEqual({});
    expect(state.cachedRecipeId).toBe('tin_bend_plate');
  });

  it('tries the cached recipe before earlier matching recipes in the same pool', () => {
    const { simulation, placement, slotsByKey, state } = createMachine('bender', [
      ['N', 0, 'energy_in'],
      ['NE', 0, 'item_in'],
      ['SE', 0, 'item_in'],
      ['S', 0, 'item_out'],
      ['SW', 0, 'item_out'],
    ]);
    hatch(state, 'N').stored = 10 * 32 * ENERGY_TICKS_PER_SECOND;
    store(hatch(state, 'NE'), 'Tin Ingot', 2);

    runTicks(simulation, placement, slotsByKey, 1);
    store(hatch(state, 'SE'), 'Copper Ingot', 1);
    runTicks(simulation, placement, slotsByKey, 1);

    expect(storedByContent(state, 'item_out')).toEqual({ 'Tin Plate': 2 });
    expect(storedByContent(state, 'item_in')).toEqual({ 'Copper Ingot': 1 });
    expect(state.cachedRecipeId).toBe('tin_bend_plate');

    runTicks(simulation, placement, slotsByKey, 1);

    expect(storedByContent(state, 'item_out')).toEqual({
      'Tin Plate': 2,
      'Copper Plate': 1,
    });
    expect(state.cachedRecipeId).toBe('copper_bend_plate');
  });

  it('does not consume inputs or EU when the matching recipe output is blocked by hatch filter', () => {
    const { simulation, placement, slotsByKey, state } = createMachine('bender', [
      ['N', 0, 'energy_in'],
      ['NE', 0, 'item_in'],
      ['S', 0, 'item_out'],
    ]);
    const startingEnergy = 2 * 32 * ENERGY_TICKS_PER_SECOND;
    hatch(state, 'N').stored = startingEnergy;
    store(hatch(state, 'NE'), 'Copper Ingot', 1);
    hatch(state, 'S').filter = 'Tin Plate';

    runTicks(simulation, placement, slotsByKey, 1);

    expect(hatch(state, 'N').stored).toBe(startingEnergy);
    expect(storedByContent(state, 'item_in')).toEqual({ 'Copper Ingot': 1 });
    expect(storedByContent(state, 'item_out')).toEqual({});
    expect(state.status).toContain('filtered away from Copper Plate');
  });

  it('does not run or cache a recipe when ingredients are missing', () => {
    const { simulation, placement, slotsByKey, state } = createMachine('bender', [
      ['N', 0, 'energy_in'],
      ['NE', 0, 'item_in'],
      ['S', 0, 'item_out'],
    ]);
    hatch(state, 'N').stored = 2 * 32 * ENERGY_TICKS_PER_SECOND;

    runTicks(simulation, placement, slotsByKey, 1);

    expect(state.cachedRecipeId).toBeNull();
    expect(state.status).toContain('waiting for recipe inputs');
  });
});

describe('FactorySimulation controller-backed storage', () => {
  it('only exposes the starter Mesh Controller before a controller is placed', () => {
    const simulation = new FactorySimulation();
    const snapshot = simulation.getSnapshot([], new Map(), []);

    expect(snapshot.storageOnline).toBe(false);
    expect(snapshot.activeNetworkName).toBe('No active storage controller');
    expect(snapshot.inventory).toEqual([['Mesh Controller', 1]]);
    expect(simulation.getInventoryCount('Basic Miner', [])).toBe(0);
    expect(simulation.getInventoryCount('Mesh Controller', [])).toBe(1);
  });

  it('can start without the development test loadout', () => {
    const simulation = new FactorySimulation({ includeTestLoadout: false });
    const placements: MachinePlacement[] = [{ q: 0, r: 0, machineId: 'controller' }];

    expect(simulation.getInventoryCount('Mesh Controller', [])).toBe(1);
    expect(simulation.getInventoryCount('Basic Miner', placements)).toBe(0);
  });

  it('blocks crafting and storage writes while controller storage is offline', () => {
    const simulation = new FactorySimulation();

    expect(simulation.startManualRecipe('basic_miner', [])).toContain('Place a Mesh Controller');
    expect(simulation.storeInventoryItem('Iron Ore', [], 1)).toBe(false);
    expect(simulation.storeInventoryItem('Mesh Controller', [], 1)).toBe(false);
  });

  it('unlocks stored items and storage writes once a controller is placed', () => {
    const simulation = new FactorySimulation();
    const placements: MachinePlacement[] = [{ q: 0, r: 0, machineId: 'controller' }];

    expect(simulation.getSnapshot(placements, new Map(), []).storageOnline).toBe(true);
    expect(simulation.getSnapshot(placements, new Map(), []).storageSlotsCapacity).toBe(32);
    expect(simulation.getInventoryCount('Basic Miner', placements)).toBe(1);
    expect(simulation.storeInventoryItem('Iron Ore', placements, 1)).toBe(true);
    expect(simulation.getInventoryCount('Iron Ore', placements)).toBe(1);
  });

  it('rejects new storage stacks when controller storage slots are full', () => {
    const simulation = new FactorySimulation();
    const placements: MachinePlacement[] = [{ q: 0, r: 0, machineId: 'controller' }];
    fillStorageSlots(simulation, placements);

    expect(simulation.storeInventoryItem('Overflow Item', placements, 1)).toBe(false);
    expect(simulation.storeInventoryItem('Basic Miner', placements, 1)).toBe(true);
  });

  it('does not drain machine output hatches when collection would overflow controller storage', () => {
    const { simulation, placement, slotsByKey, state } = createMachine('bender', [
      ['S', 0, 'item_out'],
    ]);
    const controller: MachinePlacement = { q: 1, r: 0, machineId: 'controller' };
    const placements = [controller, placement];
    fillStorageSlots(simulation, placements, slotsByKey);
    store(hatch(state, 'S'), 'Overflow Plate', 1);

    const message = simulation.collectMachineBuffer(hexKey(placement), placements);

    expect(message).toContain('Controller storage is full');
    expect(hatch(state, 'S').content).toBe('Overflow Plate');
    expect(hatch(state, 'S').stored).toBe(1);
  });

  it('keeps completed manual craft jobs queued when output storage is full', () => {
    const simulation = new FactorySimulation();
    const placements: MachinePlacement[] = [{ q: 0, r: 0, machineId: 'controller' }];
    expect(simulation.storeInventoryItem('Copper Ingot', placements, 4)).toBe(true);
    expect(simulation.storeInventoryItem('Tin Ingot', placements, 2)).toBe(true);
    expect(simulation.startManualRecipe('bronze_ingot', placements)).toContain('Queued');

    simulation.step(placements, new Map(), [], []);
    fillStorageSlots(simulation, placements);
    for (let tick = 0; tick < 7; tick += 1) simulation.step(placements, new Map(), [], []);

    const snapshot = simulation.getSnapshot(placements, new Map(), []);
    expect(snapshot.manualCraftQueue).toHaveLength(1);
    expect(snapshot.manualCraftQueue[0].waiting).toBe(true);
    expect(snapshot.manualCraftQueue[0].remainingSeconds).toBe(0);
    expect(simulation.getInventoryCount('Bronze Ingot', placements)).toBe(0);
  });

  it('allows deploying the starter Mesh Controller while storage is offline', () => {
    const simulation = new FactorySimulation();

    expect(simulation.consumeInventoryItem('Mesh Controller', [])).toBe(true);
    expect(simulation.getInventoryCount('Mesh Controller', [])).toBe(0);
  });
});

describe('FactorySimulation serialization', () => {
  it('restores inventory, craft queue, and machine hatch buffers', () => {
    const { simulation, placement, slots, slotsByKey, state } = createMachine('bender', [
      ['S', 0, 'item_out'],
    ]);
    const controller: MachinePlacement = { q: 1, r: 0, machineId: 'controller' };
    const allSlotsByKey = new Map(slotsByKey);
    allSlotsByKey.set(hexKey(controller), slotsForMachine('controller'));
    store(hatch(state, 'S'), 'Copper Plate', 2);
    expect(simulation.storeInventoryItem('Iron Ore', [controller], 3)).toBe(true);
    expect(simulation.storeInventoryItem('Copper Ingot', [controller], 4)).toBe(true);
    expect(simulation.storeInventoryItem('Tin Ingot', [controller], 2)).toBe(true);
    expect(simulation.startManualRecipe('bronze_ingot', [controller])).toContain('Queued');

    const restored = new FactorySimulation();
    restored.restore(simulation.serialize());
    const restoredState = restored.getMachineState(placement, slots);
    const restoredOutput = restoredState.hatches.find((candidate) => candidate.edgeId === 'S' && candidate.slotIndex === 0);
    const snapshot = restored.getSnapshot([controller, placement], allSlotsByKey, []);

    expect(restored.getInventoryCount('Iron Ore', [controller])).toBe(3);
    expect(restoredOutput?.content).toBe('Copper Plate');
    expect(restoredOutput?.stored).toBe(2);
    expect(snapshot.manualCraftQueue[0].recipeId).toBe('bronze_ingot');
    expect(new Map(snapshot.reservedInventory).get('Copper Ingot')).toBe(3);
  });
});
