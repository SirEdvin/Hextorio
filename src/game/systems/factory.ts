import { DEPOSIT_BY_KEY, DEPOSITS, EDGE_DIRECTIONS, EDGES, ENERGY_TICKS_PER_SECOND, generatorBatteryCapacity, type CableGrid, type EdgeId, type HatchTypeId, type Inventory, MANUAL_RECIPES, type MachinePlacement, MACHINES, OPPOSITE_EDGE, type SlotGrid } from '../data';
import { hexKey } from '../hex';

export interface ManualCraftJob {
  id: number;
  recipeId: string;
  name: string;
  remainingSeconds: number;
  totalSeconds: number;
  waiting: boolean;
  started: boolean;
}

export interface ManualCraftPlanSummary {
  craftable: boolean;
  direct: boolean;
  jobCount: number;
  missing: [string, number][];
}

export interface FactorySnapshot {
  tick: number;
  inventory: [string, number][];
  reservedInventory: [string, number][];
  powerStored: number;
  powerCapacity: number;
  machineStates: Record<string, MachineStateSnapshot>;
  runningLastTick: number;
  meshChannelsUsed: number;
  meshChannelsCapacity: number;
  storageSlotsUsed: number;
  storageSlotsCapacity: number;
  manualCraftQueue: ManualCraftJob[];
  manualCraftPlans: Record<string, ManualCraftPlanSummary>;
  activeNetworkName: string;
  manualGeneratorSeconds: number;
  objectiveComplete: boolean;
}

export interface MachineStateSnapshot {
  energyStored: number;
  energyCapacity: number;
  workSeconds: number;
  active: boolean;
  status: string;
  hatches: HatchStateSnapshot[];
}

export interface HatchStateSnapshot {
  id: string;
  edgeId: EdgeId;
  slotIndex: number;
  typeId: HatchTypeId;
  stored: number;
  capacity: number;
  content: string | null;
  filter: string;
}

export interface FactoryStepResult {
  events: string[];
  running: number;
}

const MANUAL_RECIPE_BY_ID = new Map(MANUAL_RECIPES.map((recipe) => [recipe.id, recipe]));
const MANUAL_RECIPE_BY_OUTPUT = new Map<string, (typeof MANUAL_RECIPES)[number]>();
MANUAL_RECIPES.forEach((recipe) => {
  Object.keys(recipe.outputs).forEach((item) => {
    if (!MANUAL_RECIPE_BY_OUTPUT.has(item)) MANUAL_RECIPE_BY_OUTPUT.set(item, recipe);
  });
});

interface QueuedManualCraftJob extends ManualCraftJob {
  inputs: Inventory;
  outputs: Inventory;
  started: boolean;
}

interface ManualCraftPlan {
  recipes: (typeof MANUAL_RECIPES)[number][];
  reservations: Inventory;
  direct: boolean;
}

interface MachineRuntimeState {
  workSeconds: number;
  active: boolean;
  status: string;
  hatches: Record<string, HatchRuntimeState>;
}

interface HatchRuntimeState extends HatchStateSnapshot {
}

const MAX_MANUAL_GENERATOR_SECONDS = 60;
const LV_HATCH_ENERGY_CAPACITY = generatorBatteryCapacity(32);
const LV_HATCH_ENERGY_TRANSFER_PER_SECOND = 32 * ENERGY_TICKS_PER_SECOND;
const LV_ITEM_HATCH_CAPACITY = 100;
const LV_FLUID_HATCH_CAPACITY = 8000;

export class FactorySimulation {
  private tick = 0;
  private powerStored = 0;
  private powerCapacity = 0;
  private runningLastTick = 0;
  private nextCraftJobId = 1;
  private readonly manualCraftQueue: QueuedManualCraftJob[] = [];
  private readonly machineStates = new Map<string, MachineRuntimeState>();
  private readonly reservedInventory: Inventory = {};
  private readonly inventory: Inventory = {
    'Mesh Controller': 1,
    'Manual Generator': 1,
    'Basic Miner': 1,
    'Basic Pump': 1,
    'Steam Turbine': 1,
    'Basic Smelter': 1,
    'Bending Machine': 1,
    'Bronze Item Input Hatch': 8,
    'Bronze Item Output Hatch': 8,
    'Bronze Fluid Input Hatch': 8,
    'Bronze Fluid Output Hatch': 8,
    'LV Energy Output Hatch': 8,
    'LV Energy Input Hatch': 8,
    'LV Energy Cable': 64,
    'Tin Item Pipe': 64,
    'Copper Fluid Pipe': 64,
  };

  step(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>, cablesByKey: Map<string, CableGrid>): FactoryStepResult {
    this.tick += 1;
    this.syncMachineStates(placements, slotsByKey);
    this.runningLastTick = 0;

    const events: string[] = [];
    this.machineStates.forEach((state) => {
      state.active = false;
      state.status = 'Idle';
    });

    placements.filter((placement) => placement.machineId === 'manual_generator').forEach((placement) => {
      const key = hexKey(placement);
      const slots = slotsByKey.get(key);
      const state = this.ensureMachineState(placement, slots);
      if (state.workSeconds <= 0) return;

      if (!hasHatch(slots, 'energy_out')) {
        state.status = 'Needs an installed energy output hatch.';
        return;
      }

      const generated = Math.abs(MACHINES.manual_generator.power) * ENERGY_TICKS_PER_SECOND;
      const stored = this.fillHatches(key, slots, 'energy_out', generated);
      if (stored <= 0) {
        state.status = 'Energy output hatches are full.';
        return;
      }

      state.workSeconds -= 1;
      state.active = true;
      state.status = `Generated ${stored} EU into output hatches.`;
      events.push(`Manual generator produced ${stored} EU.`);
    });

    this.transferCableEnergy(placements, slotsByKey, cablesByKey, events);

    const craftEvent = this.processManualCrafting();
    if (craftEvent) events.push(craftEvent);

    placements.filter((placement) => placement.machineId === 'drill').forEach((placement) => {
      const result = this.runDrill(placement, slotsByKey.get(hexKey(placement)));
      if (result) events.push(result);
    });

    this.updatePowerTotals();

    return { events: events.slice(0, 4), running: this.runningLastTick };
  }

  mineItem(item: string, amount = 1): void {
    this.produce({ [item]: amount });
  }

  getInventoryCount(item: string): number {
    return this.availableItemCount(item);
  }

  consumeInventoryItem(item: string, amount = 1): boolean {
    return this.consume({ [item]: amount });
  }

  storeInventoryItem(item: string, placements: MachinePlacement[], amount = 1): boolean {
    if (!this.canStoreInventoryItem(item, placements)) return false;
    this.produce({ [item]: amount });
    return true;
  }

  canStoreInventoryItem(item: string, placements: MachinePlacement[]): boolean {
    void item;
    void placements;
    return true;
  }

  startManualRecipe(recipeId: string): string {
    const recipe = MANUAL_RECIPE_BY_ID.get(recipeId);
    if (!recipe) return 'Unknown manual recipe.';

    const plan = this.createManualCraftPlan(recipeId);
    if (!plan) {
      const summary = this.describeManualCraftPlan(recipeId);
      const missing = summary.missing.slice(0, 3).map(([item, amount]) => `${amount} ${item}`).join(', ');
      return missing ? `Missing raw materials for ${recipe.name}: ${missing}.` : `Missing ingredients for ${recipe.name}.`;
    }

    this.reserve(plan.reservations);

    plan.recipes.forEach((plannedRecipe) => {
      this.manualCraftQueue.push({
        id: this.nextCraftJobId,
        recipeId: plannedRecipe.id,
        name: plannedRecipe.name,
        remainingSeconds: plannedRecipe.seconds,
        totalSeconds: plannedRecipe.seconds,
        waiting: false,
        started: false,
        inputs: plannedRecipe.inputs,
        outputs: plannedRecipe.outputs,
      });
      this.nextCraftJobId += 1;
    });

    if (plan.recipes.length === 1) return `Queued ${recipe.name}.`;
    return `Queued ${recipe.name} with ${plan.recipes.length - 1} prerequisite crafts.`;
  }

  crankManualGenerator(machineKey: string): string {
    const state = this.machineStates.get(machineKey);
    if (!state) return 'Select a placed manual generator first.';
    if (state.workSeconds >= MAX_MANUAL_GENERATOR_SECONDS) return 'Manual generator work buffer is full at 60 seconds.';

    state.workSeconds = Math.min(MAX_MANUAL_GENERATOR_SECONDS, state.workSeconds + 10);
    return `Manual generator cranked: 32 EU/t for 10 seconds (${state.workSeconds}s buffered).`;
  }

  collectMachineBuffer(machineKey: string): string {
    const state = this.machineStates.get(machineKey);
    if (!state) return 'Select a placed machine first.';

    const collected: Inventory = {};
    Object.values(state.hatches).forEach((hatch) => {
      if (hatch.typeId !== 'item_out' || !hatch.content || hatch.stored <= 0) return;
      collected[hatch.content] = (collected[hatch.content] ?? 0) + hatch.stored;
      hatch.content = null;
      hatch.stored = 0;
    });

    const entries = Object.entries(collected);
    if (entries.length === 0) return 'Machine output hatches are empty.';

    this.produce(collected);
    const summary = entries.map(([item, amount]) => `${amount} ${item}`).join(', ');
    state.status = `Collected ${summary}.`;
    return `Collected ${summary}.`;
  }

  setHatchFilter(machineKey: string, hatchId: string, filter: string): string {
    const state = this.machineStates.get(machineKey);
    const hatch = state?.hatches[hatchId];
    if (!hatch) return 'Select an installed hatch first.';
    if (!isFilterableHatch(hatch.typeId)) return 'Only item and fluid hatches can be filtered.';

    hatch.filter = filter.trim();
    return hatch.filter ? `Set ${hatch.id} filter to ${hatch.filter}.` : `Cleared ${hatch.id} filter.`;
  }

  moveHatchState(machineKey: string, fromEdgeId: EdgeId, fromSlotIndex: number, toEdgeId: EdgeId, toSlotIndex: number): void {
    const state = this.machineStates.get(machineKey);
    if (!state) return;

    const fromId = hatchId(fromEdgeId, fromSlotIndex);
    const toId = hatchId(toEdgeId, toSlotIndex);
    const from = state.hatches[fromId];
    const to = state.hatches[toId];

    if (from) state.hatches[toId] = { ...from, id: toId, edgeId: toEdgeId, slotIndex: toSlotIndex };
    else delete state.hatches[toId];

    if (to) state.hatches[fromId] = { ...to, id: fromId, edgeId: fromEdgeId, slotIndex: fromSlotIndex };
    else delete state.hatches[fromId];
  }

  getMachineState(placement: MachinePlacement, slots: SlotGrid | undefined): MachineStateSnapshot {
    return this.snapshotMachineState(this.ensureMachineState(placement, slots));
  }

  cancelManualCraftJob(jobId: number): string {
    const index = this.manualCraftQueue.findIndex((job) => job.id === jobId);
    if (index < 0) return 'Crafting job was already completed or cancelled.';

    const cancelled = this.manualCraftQueue.splice(index);
    cancelled.forEach((job) => {
      if (job.started) this.produce(job.inputs);
      else this.releaseReservation(job.inputs);
    });

    const job = cancelled[0];
    return cancelled.length === 1 ? `Cancelled ${job.name}.` : `Cancelled ${job.name} and ${cancelled.length - 1} dependent jobs.`;
  }

  getSnapshot(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>): FactorySnapshot {
    this.syncMachineStates(placements, slotsByKey);
    this.updatePowerTotals();
    const meshChannelsCapacity = this.computeMeshChannelsCapacity(placements);
    const meshChannelsUsed = meshChannelsCapacity === 0 ? 0 : Math.min(this.computeMeshChannelsUsed(placements), meshChannelsCapacity);
    const storageSlotsCapacity = this.computeStorageSlotsCapacity(placements);

    return {
      tick: this.tick,
      inventory: Object.entries(this.availableInventory())
        .filter(([, value]) => value > 0)
        .sort(([a], [b]) => a.localeCompare(b)),
      reservedInventory: Object.entries(this.reservedInventory)
        .filter(([, value]) => value > 0)
        .sort(([a], [b]) => a.localeCompare(b)),
      powerStored: this.powerStored,
      powerCapacity: this.powerCapacity,
      machineStates: Object.fromEntries(placements.map((placement) => [hexKey(placement), this.snapshotMachineState(this.ensureMachineState(placement, slotsByKey.get(hexKey(placement))))])),
      runningLastTick: this.runningLastTick,
      meshChannelsUsed,
      meshChannelsCapacity,
      storageSlotsUsed: this.computeStorageSlotsUsed(),
      storageSlotsCapacity,
      manualCraftQueue: this.manualCraftQueue.map((job) => ({
        id: job.id,
        recipeId: job.recipeId,
        name: job.name,
        remainingSeconds: job.remainingSeconds,
        totalSeconds: job.totalSeconds,
        waiting: !job.started && !this.hasReservedInputs(job.inputs),
        started: job.started,
      })),
      manualCraftPlans: this.describeManualCraftPlans(),
      activeNetworkName: storageSlotsCapacity > 0 ? 'Workshop cache' : 'No global storage',
      manualGeneratorSeconds: 0,
      objectiveComplete: (this.inventory['Low-Level Circuit'] ?? 0) > 0,
    };
  }

  private processManualCrafting(): string | null {
    const job = this.manualCraftQueue[0];
    if (!job) return null;

    if (!job.started) {
      if (!this.consumeReserved(job.inputs)) {
        job.waiting = true;
        return `Waiting for ingredients to start ${job.name}.`;
      }
      job.started = true;
      job.waiting = false;
    }

    job.remainingSeconds -= 1;
    if (job.remainingSeconds > 0) return null;

    this.manualCraftQueue.shift();
    this.produce(job.outputs);
    return `Completed ${job.name}.`;
  }

  private describeManualCraftPlans(): Record<string, ManualCraftPlanSummary> {
    return Object.fromEntries(MANUAL_RECIPES.map((recipe) => [recipe.id, this.describeManualCraftPlan(recipe.id)]));
  }

  private describeManualCraftPlan(recipeId: string): ManualCraftPlanSummary {
    const plan = this.createManualCraftPlan(recipeId);
    if (plan) {
      return { craftable: true, direct: plan.direct, jobCount: plan.recipes.length, missing: [] };
    }

    return { craftable: false, direct: false, jobCount: 0, missing: this.findMissingManualCraftInputs(recipeId) };
  }

  private createManualCraftPlan(recipeId: string): ManualCraftPlan | null {
    const recipe = MANUAL_RECIPE_BY_ID.get(recipeId);
    if (!recipe) return null;

    const available = this.availableInventory();
    const recipes: (typeof MANUAL_RECIPES)[number][] = [];
    const reservations: Inventory = {};
    const stack = new Set<string>();
    const direct = this.hasAvailable(recipe.inputs);

    if (!this.planManualRecipe(recipe, available, recipes, reservations, stack)) return null;
    return { recipes, reservations, direct };
  }

  private planManualRecipe(
    recipe: (typeof MANUAL_RECIPES)[number],
    available: Inventory,
    recipes: (typeof MANUAL_RECIPES)[number][],
    reservations: Inventory,
    stack: Set<string>,
  ): boolean {
    if (stack.has(recipe.id)) return false;
    stack.add(recipe.id);

    for (const [item, amount] of Object.entries(recipe.inputs)) {
      if (!this.planManualItem(item, amount, available, recipes, reservations, stack)) {
        stack.delete(recipe.id);
        return false;
      }
    }

    recipes.push(recipe);
    addInventory(reservations, recipe.inputs);
    Object.entries(recipe.outputs).forEach(([item, amount]) => {
      available[item] = (available[item] ?? 0) + amount;
    });
    stack.delete(recipe.id);
    return true;
  }

  private planManualItem(
    item: string,
    amount: number,
    available: Inventory,
    recipes: (typeof MANUAL_RECIPES)[number][],
    reservations: Inventory,
    stack: Set<string>,
  ): boolean {
    const current = available[item] ?? 0;
    if (current >= amount) {
      available[item] = current - amount;
      return true;
    }

    available[item] = 0;
    const remaining = amount - current;
    const producer = MANUAL_RECIPE_BY_OUTPUT.get(item);
    const outputAmount = producer?.outputs[item] ?? 0;
    if (!producer || outputAmount <= 0) return false;

    const craftCount = Math.ceil(remaining / outputAmount);
    for (let craft = 0; craft < craftCount; craft += 1) {
      if (!this.planManualRecipe(producer, available, recipes, reservations, stack)) return false;
    }

    const produced = available[item] ?? 0;
    if (produced < remaining) return false;
    available[item] = produced - remaining;
    return true;
  }

  private findMissingManualCraftInputs(recipeId: string): [string, number][] {
    const recipe = MANUAL_RECIPE_BY_ID.get(recipeId);
    if (!recipe) return [];

    return Object.entries(recipe.inputs)
      .map(([item, amount]) => [item, Math.max(0, amount - this.availableItemCount(item))] as [string, number])
      .filter(([, amount]) => amount > 0);
  }

  private runDrill(placement: MachinePlacement, slots: SlotGrid | undefined): string | null {
    const key = hexKey(placement);
    const state = this.ensureMachineState(placement, slots);

    if (!hasHatch(slots, 'energy_in')) {
      state.status = 'Needs an installed energy input hatch.';
      return null;
    }

    if (!hasHatch(slots, 'item_out')) {
      state.status = 'Needs an installed item output hatch.';
      return null;
    }

    const deposit = DEPOSIT_BY_KEY.get(key);
    if (!deposit) {
      state.status = 'No deposit under drill.';
      return null;
    }

    const depositDef = DEPOSITS[deposit.depositId];
    if (depositDef.kind === 'fluid') {
      state.status = 'Fluid deposits require a pump.';
      return null;
    }

    if (this.getFillableAmount(key, slots, 'item_out', depositDef.item) < 1) {
      state.status = `Item output hatches are full or filtered away from ${depositDef.item}.`;
      return null;
    }

    const powerCost = MACHINES.drill.power * ENERGY_TICKS_PER_SECOND;
    if (this.getStoredAmount(key, slots, 'energy_in') < powerCost) {
      state.status = 'Waiting for EU in input hatches.';
      return null;
    }

    this.drainHatches(key, slots, 'energy_in', powerCost);
    const stored = this.fillHatches(key, slots, 'item_out', 1, depositDef.item);
    if (stored <= 0) {
      state.status = `Item output hatches rejected ${depositDef.item}.`;
      return null;
    }

    state.active = true;
    state.status = `Mined 1 ${depositDef.item}.`;
    this.runningLastTick += 1;
    return `Rotary drill mined 1 ${depositDef.item}.`;
  }

  private transferCableEnergy(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>, cablesByKey: Map<string, CableGrid>, events: string[]): void {
    const placementByKey = new Map(placements.map((placement) => [hexKey(placement), placement]));

    placements.forEach((placement) => {
      const machine = MACHINES[placement.machineId];
      if (machine.power >= 0) return;

      const sourceKey = hexKey(placement);
      const sourceState = this.ensureMachineState(placement, slotsByKey.get(sourceKey));
      const sourceSlots = slotsByKey.get(sourceKey);

      (Object.keys(EDGE_DIRECTIONS) as EdgeId[]).forEach((edgeId) => {
        if (!hasEdgeHatch(sourceSlots, edgeId, 'energy_out')) return;

        const direction = EDGE_DIRECTIONS[edgeId];
        const targetKey = `${placement.q + direction.q},${placement.r + direction.r}`;
        const targetPlacement = placementByKey.get(targetKey);
        if (!targetPlacement) return;
        if (!isCableConnected(cablesByKey, sourceKey, targetKey, edgeId)) return;

        const targetSlots = slotsByKey.get(targetKey);
        if (!hasEdgeHatch(targetSlots, OPPOSITE_EDGE[edgeId], 'energy_in')) return;

        const targetState = this.ensureMachineState(targetPlacement, targetSlots);
        const transferLimit = Math.min(
          this.getHatches(sourceKey, sourceSlots, 'energy_out', edgeId).length,
          this.getHatches(targetKey, targetSlots, 'energy_in', OPPOSITE_EDGE[edgeId]).length,
        ) * LV_HATCH_ENERGY_TRANSFER_PER_SECOND;
        const transfer = Math.min(
          transferLimit,
          this.getStoredAmount(sourceKey, sourceSlots, 'energy_out', edgeId),
          this.getFillableAmount(targetKey, targetSlots, 'energy_in', undefined, OPPOSITE_EDGE[edgeId]),
        );
        if (transfer <= 0) return;

        const drained = this.drainHatches(sourceKey, sourceSlots, 'energy_out', transfer, edgeId);
        const stored = this.fillHatches(targetKey, targetSlots, 'energy_in', drained, undefined, OPPOSITE_EDGE[edgeId]);
        if (stored <= 0) return;

        sourceState.active = true;
        targetState.status = `Received ${stored} EU into input hatches.`;
        events.push(`Transferred ${stored} EU to ${MACHINES[targetPlacement.machineId].name}.`);
      });
    });
  }

  private syncMachineStates(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>): void {
    const activeKeys = new Set(placements.map((placement) => hexKey(placement)));
    [...this.machineStates.keys()].forEach((key) => {
      if (!activeKeys.has(key)) this.machineStates.delete(key);
    });
    placements.forEach((placement) => this.ensureMachineState(placement, slotsByKey.get(hexKey(placement))));
  }

  private ensureMachineState(placement: MachinePlacement, slots: SlotGrid | undefined): MachineRuntimeState {
    const key = hexKey(placement);
    const existing = this.machineStates.get(key);
    if (existing) {
      this.syncHatchStates(existing, slots);
      return existing;
    }

    const state: MachineRuntimeState = {
      workSeconds: 0,
      active: false,
      status: 'Idle',
      hatches: {},
    };
    this.syncHatchStates(state, slots);
    this.machineStates.set(key, state);
    return state;
  }

  private snapshotMachineState(state: MachineRuntimeState): MachineStateSnapshot {
    const energyHatches = Object.values(state.hatches).filter((hatch) => isEnergyHatch(hatch.typeId));
    return {
      energyStored: energyHatches.reduce((total, hatch) => total + hatch.stored, 0),
      energyCapacity: energyHatches.reduce((total, hatch) => total + hatch.capacity, 0),
      workSeconds: state.workSeconds,
      active: state.active,
      status: state.status,
      hatches: sortHatches(Object.values(state.hatches)).map((hatch) => ({ ...hatch })),
    };
  }

  private syncHatchStates(state: MachineRuntimeState, slots: SlotGrid | undefined): void {
    const installed = new Set<string>();
    if (slots) {
      EDGES.forEach((edge) => {
        slots[edge.id].forEach((typeId, slotIndex) => {
          if (typeId === 'empty') return;
          const id = hatchId(edge.id, slotIndex);
          installed.add(id);
          const existing = state.hatches[id];
          if (existing?.typeId === typeId) return;
          state.hatches[id] = createHatchState(edge.id, slotIndex, typeId);
        });
      });
    }

    Object.keys(state.hatches).forEach((id) => {
      if (!installed.has(id)) delete state.hatches[id];
    });
  }

  private getHatches(machineKey: string, slots: SlotGrid | undefined, hatchType: HatchTypeId, edgeId?: EdgeId): HatchRuntimeState[] {
    const state = this.machineStates.get(machineKey);
    if (!state) return [];
    if (slots) this.syncHatchStates(state, slots);

    return sortHatches(Object.values(state.hatches).filter((hatch) => hatch.typeId === hatchType && (!edgeId || hatch.edgeId === edgeId)));
  }

  private getStoredAmount(machineKey: string, slots: SlotGrid | undefined, hatchType: HatchTypeId, edgeId?: EdgeId): number {
    return this.getHatches(machineKey, slots, hatchType, edgeId).reduce((total, hatch) => total + hatch.stored, 0);
  }

  private getFillableAmount(machineKey: string, slots: SlotGrid | undefined, hatchType: HatchTypeId, content?: string, edgeId?: EdgeId): number {
    return this.getHatches(machineKey, slots, hatchType, edgeId).reduce((total, hatch) => total + hatchFillableAmount(hatch, content), 0);
  }

  private fillHatches(machineKey: string, slots: SlotGrid | undefined, hatchType: HatchTypeId, amount: number, content?: string, edgeId?: EdgeId): number {
    let remaining = amount;
    let filled = 0;

    for (const hatch of this.getHatches(machineKey, slots, hatchType, edgeId)) {
      if (remaining <= 0) break;
      const accepted = Math.min(remaining, hatchFillableAmount(hatch, content));
      if (accepted <= 0) continue;

      hatch.stored += accepted;
      if (content) hatch.content = content;
      remaining -= accepted;
      filled += accepted;
    }

    return filled;
  }

  private drainHatches(machineKey: string, slots: SlotGrid | undefined, hatchType: HatchTypeId, amount: number, edgeId?: EdgeId): number {
    let remaining = amount;
    let drained = 0;

    for (const hatch of this.getHatches(machineKey, slots, hatchType, edgeId)) {
      if (remaining <= 0) break;
      const taken = Math.min(remaining, hatch.stored);
      if (taken <= 0) continue;

      hatch.stored -= taken;
      if (hatch.stored <= 0) hatch.content = null;
      remaining -= taken;
      drained += taken;
    }

    return drained;
  }

  private updatePowerTotals(): void {
    let stored = 0;
    let capacity = 0;
    this.machineStates.forEach((state) => {
      Object.values(state.hatches).forEach((hatch) => {
        if (!isEnergyHatch(hatch.typeId)) return;
        stored += hatch.stored;
        capacity += hatch.capacity;
      });
    });
    this.powerStored = stored;
    this.powerCapacity = capacity;
  }

  private computeMeshChannelsUsed(placements: MachinePlacement[]): number {
    return placements.filter((placement) => MACHINES[placement.machineId].family !== 'network').length;
  }

  private computeMeshChannelsCapacity(placements: MachinePlacement[]): number {
    const controllers = placements.filter((placement) => placement.machineId === 'controller' || placement.machineId === 'netctrl').length;
    if (controllers === 0) return 0;

    const expanders = placements.filter((placement) => placement.machineId === 'netcap').length;
    return controllers * 32 + expanders * 16;
  }

  private computeStorageSlotsUsed(): number {
    return Object.values(this.inventory).filter((amount) => amount > 0).length;
  }

  private computeStorageSlotsCapacity(placements: MachinePlacement[]): number {
    void placements;
    return Math.max(32, this.computeStorageSlotsUsed());
  }

  private hasAvailable(cost: Inventory | undefined): boolean {
    if (!cost) return true;

    return Object.entries(cost).every(([item, amount]) => this.availableItemCount(item) >= amount);
  }

  private consume(cost: Inventory | undefined): boolean {
    if (!this.hasAvailable(cost)) return false;
    if (!cost) return true;

    Object.entries(cost).forEach(([item, amount]) => {
      this.inventory[item] = Math.max(0, (this.inventory[item] ?? 0) - amount);
    });

    return true;
  }

  private hasReservedInputs(cost: Inventory | undefined): boolean {
    if (!cost) return true;

    return Object.entries(cost).every(([item, amount]) => (this.inventory[item] ?? 0) >= amount && (this.reservedInventory[item] ?? 0) >= amount);
  }

  private consumeReserved(cost: Inventory | undefined): boolean {
    if (!this.hasReservedInputs(cost)) return false;
    if (!cost) return true;

    Object.entries(cost).forEach(([item, amount]) => {
      this.inventory[item] = Math.max(0, (this.inventory[item] ?? 0) - amount);
      this.reservedInventory[item] = Math.max(0, (this.reservedInventory[item] ?? 0) - amount);
    });

    return true;
  }

  private reserve(cost: Inventory | undefined): void {
    addInventory(this.reservedInventory, cost);
  }

  private releaseReservation(cost: Inventory | undefined): void {
    if (!cost) return;

    Object.entries(cost).forEach(([item, amount]) => {
      this.reservedInventory[item] = Math.max(0, (this.reservedInventory[item] ?? 0) - amount);
    });
  }

  private availableInventory(): Inventory {
    return Object.fromEntries(Object.entries(this.inventory).map(([item, amount]) => [item, this.availableItemCount(item)]));
  }

  private availableItemCount(item: string): number {
    return Math.max(0, (this.inventory[item] ?? 0) - (this.reservedInventory[item] ?? 0));
  }

  private produce(outputs: Inventory | undefined): void {
    if (!outputs) return;

    Object.entries(outputs).forEach(([item, amount]) => {
      this.inventory[item] = (this.inventory[item] ?? 0) + amount;
    });
  }
}

function addInventory(target: Inventory, source: Inventory | undefined): void {
  if (!source) return;

  Object.entries(source).forEach(([item, amount]) => {
    target[item] = (target[item] ?? 0) + amount;
  });
}

function hasHatch(slots: SlotGrid | undefined, hatchType: HatchTypeId): boolean {
  if (!slots) return false;
  return Object.values(slots).some((edgeSlots) => edgeSlots.includes(hatchType));
}

function hasEdgeHatch(slots: SlotGrid | undefined, edgeId: EdgeId, hatchType: HatchTypeId): boolean {
  return slots?.[edgeId]?.includes(hatchType) ?? false;
}

function isCableConnected(cablesByKey: Map<string, CableGrid>, sourceKey: string, targetKey: string, sourceEdge: EdgeId): boolean {
  const targetEdge = OPPOSITE_EDGE[sourceEdge];
  return Boolean(cablesByKey.get(sourceKey)?.[sourceEdge] || cablesByKey.get(targetKey)?.[targetEdge]);
}

function hatchId(edgeId: EdgeId, slotIndex: number): string {
  return `${edgeId}:${slotIndex}`;
}

function createHatchState(edgeId: EdgeId, slotIndex: number, typeId: HatchTypeId): HatchRuntimeState {
  return {
    id: hatchId(edgeId, slotIndex),
    edgeId,
    slotIndex,
    typeId,
    stored: 0,
    capacity: hatchCapacity(typeId),
    content: null,
    filter: '',
  };
}

function hatchCapacity(typeId: HatchTypeId): number {
  if (isEnergyHatch(typeId)) return LV_HATCH_ENERGY_CAPACITY;
  if (typeId === 'item_in' || typeId === 'item_out') return LV_ITEM_HATCH_CAPACITY;
  if (typeId === 'fluid_in' || typeId === 'fluid_out') return LV_FLUID_HATCH_CAPACITY;
  return 0;
}

function hatchFillableAmount(hatch: HatchRuntimeState, content: string | undefined): number {
  if (hatch.capacity <= 0) return 0;
  if (isFilterableHatch(hatch.typeId)) {
    if (!content) return 0;
    if (hatch.filter && hatch.filter !== content) return 0;
    if (hatch.content && hatch.content !== content) return 0;
  }

  return Math.max(0, hatch.capacity - hatch.stored);
}

function isEnergyHatch(typeId: HatchTypeId): boolean {
  return typeId === 'energy_in' || typeId === 'energy_out';
}

function isFilterableHatch(typeId: HatchTypeId): boolean {
  return typeId === 'item_in' || typeId === 'item_out' || typeId === 'fluid_in' || typeId === 'fluid_out';
}

function edgeOrder(edgeId: EdgeId): number {
  return EDGES.findIndex((edge) => edge.id === edgeId);
}

function sortHatches<T extends { edgeId: EdgeId; slotIndex: number }>(hatches: T[]): T[] {
  return hatches.sort((a, b) => edgeOrder(a.edgeId) - edgeOrder(b.edgeId) || a.slotIndex - b.slotIndex);
}
