import { describe, expect, it } from 'vitest';
import { ENERGY_TICKS_PER_SECOND, slotsForMachine, type EdgeId, type HatchTypeId, type MachineId, type MachinePlacement, type SlotGrid } from '../data';
import { hexKey } from '../hex';
import { FactorySimulation } from './factory';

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
