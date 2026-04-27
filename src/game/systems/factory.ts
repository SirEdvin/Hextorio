import { DEPOSIT_BY_KEY, DEPOSITS, EDGE_DIRECTIONS, EDGES, ENERGY_TICKS_PER_SECOND, generatorBatteryCapacity, MAP_TILE_BY_KEY, MATERIAL_BY_NAME, type CableGrid, type EdgeId, type HatchTypeId, type Inventory, MANUAL_RECIPES, type MachinePlacement, MACHINES, OPPOSITE_EDGE, type PipeGrid, type SlotGrid } from '../data';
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
  powerGrids: PowerGridSnapshot[];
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

export interface PowerGridSnapshot {
  id: string;
  label: string;
  keys: string[];
  stored: number;
  capacity: number;
  machineCount: number;
  cableSegments: number;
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
  pipeFlows: PipeFlowSnapshot[];
}

export interface PipeFlowSnapshot {
  pipeItem: string;
  medium: 'item' | 'fluid';
  content: string;
  amount: number;
  fromKey: string;
  toKey: string;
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

interface EnergyPort {
  id: string;
  key: string;
  edgeId: EdgeId;
  hatchType: HatchTypeId;
  placement: MachinePlacement;
  slots: SlotGrid | undefined;
  state: MachineRuntimeState;
  hatches: HatchRuntimeState[];
}

interface PipePort extends EnergyPort {
  pipeItem: string;
}

const MAX_MANUAL_GENERATOR_SECONDS = 60;
const LV_HATCH_ENERGY_CAPACITY = generatorBatteryCapacity(32);
const LV_HATCH_ENERGY_TRANSFER_PER_SECOND = 32 * ENERGY_TICKS_PER_SECOND;
const LV_ITEM_HATCH_CAPACITY = 100;
const LV_FLUID_HATCH_CAPACITY = 8000;
const PUMP_FLUID_PER_SECOND = 1000;
const STEAM_TURBINE_WATER_PER_SECOND = 250;
const STEAM_TURBINE_COAL_SECONDS = 4;
const STORAGE_CONTENT_TYPES = 5;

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
    'Manual Generator': 2,
    'Basic Miner': 1,
    'Basic Pump': 1,
    'Steam Turbine': 1,
    'Storage Container': 1,
    'Storage Tank': 1,
    'Battery Buffer': 1,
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

  step(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>, cablesByKey: Map<string, CableGrid>, pipesByKey: Map<string, PipeGrid>): FactoryStepResult {
    this.tick += 1;
    this.syncMachineStates(placements, slotsByKey);
    this.runningLastTick = 0;

    const events: string[] = [];
    const pipeFlows: PipeFlowSnapshot[] = [];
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

    const craftEvent = this.processManualCrafting();
    if (craftEvent) events.push(craftEvent);

    placements.filter((placement) => placement.machineId === 'drill').forEach((placement) => {
      const result = this.runDrill(placement, slotsByKey.get(hexKey(placement)));
      if (result) events.push(result);
    });

    placements.filter((placement) => placement.machineId === 'pump').forEach((placement) => {
      const result = this.runPump(placement, slotsByKey.get(hexKey(placement)));
      if (result) events.push(result);
    });

    this.routeBuiltInBuffers(placements, slotsByKey);
    this.transferPipeContents(placements, slotsByKey, pipesByKey, events, pipeFlows);

    placements.filter((placement) => placement.machineId === 'turbine').forEach((placement) => {
      const result = this.runSteamTurbine(placement, slotsByKey.get(hexKey(placement)));
      if (result) events.push(result);
    });

    this.routeBuiltInBuffers(placements, slotsByKey);
    this.transferCableEnergy(placements, slotsByKey, cablesByKey, events);

    this.updatePowerTotals();

    return { events: events.slice(0, 4), running: this.runningLastTick, pipeFlows };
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

  getSnapshot(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>, cablesByKey: Map<string, CableGrid>): FactorySnapshot {
    this.syncMachineStates(placements, slotsByKey);
    this.updatePowerTotals();
    const powerGrids = this.computePowerGrids(placements, slotsByKey, cablesByKey);
    const gridPowerStored = powerGrids.reduce((total, grid) => total + grid.stored, 0);
    const gridPowerCapacity = powerGrids.reduce((total, grid) => total + grid.capacity, 0);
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
      powerStored: gridPowerStored,
      powerCapacity: gridPowerCapacity,
      powerGrids,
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

  private runPump(placement: MachinePlacement, slots: SlotGrid | undefined): string | null {
    const key = hexKey(placement);
    const state = this.ensureMachineState(placement, slots);

    if (!hasHatch(slots, 'energy_in')) {
      state.status = 'Needs an installed energy input hatch.';
      return null;
    }

    if (!hasHatch(slots, 'fluid_out')) {
      state.status = 'Needs an installed fluid output hatch.';
      return null;
    }

    const fluid = pumpFluidForPlacement(placement);
    if (!fluid) {
      state.status = 'Pump must sit on water or an oil deposit.';
      return null;
    }

    if (this.getFillableAmount(key, slots, 'fluid_out', fluid) < PUMP_FLUID_PER_SECOND) {
      state.status = `Fluid output hatches are full or filtered away from ${fluid}.`;
      return null;
    }

    const powerCost = MACHINES.pump.power * ENERGY_TICKS_PER_SECOND;
    if (this.getStoredAmount(key, slots, 'energy_in') < powerCost) {
      state.status = 'Waiting for EU in input hatches.';
      return null;
    }

    this.drainHatches(key, slots, 'energy_in', powerCost);
    const stored = this.fillHatches(key, slots, 'fluid_out', PUMP_FLUID_PER_SECOND, fluid);
    if (stored <= 0) {
      state.status = `Fluid output hatches rejected ${fluid}.`;
      return null;
    }

    state.active = true;
    state.status = `Pumped ${stored} mB ${fluid}.`;
    this.runningLastTick += 1;
    return `Pump produced ${stored} mB ${fluid}.`;
  }

  private runSteamTurbine(placement: MachinePlacement, slots: SlotGrid | undefined): string | null {
    const key = hexKey(placement);
    const state = this.ensureMachineState(placement, slots);

    if (!hasHatch(slots, 'energy_out')) {
      state.status = 'Needs an installed energy output hatch.';
      return null;
    }

    if (!hasHatch(slots, 'fluid_in') || !hasHatch(slots, 'item_in')) {
      state.status = 'Needs fluid input and item input hatches.';
      return null;
    }

    const generated = Math.abs(MACHINES.turbine.power) * ENERGY_TICKS_PER_SECOND;
    if (this.getFillableAmount(key, slots, 'energy_out') < generated) {
      state.status = 'Energy output hatches are full.';
      return null;
    }

    if (this.getStoredAmountForContent(key, slots, 'fluid_in', 'Water') < STEAM_TURBINE_WATER_PER_SECOND) {
      state.status = 'Waiting for Water in fluid input hatches.';
      return null;
    }

    if (state.workSeconds <= 0) {
      if (this.getStoredAmountForContent(key, slots, 'item_in', 'Coal') < 1) {
        state.status = 'Waiting for Coal in item input hatches.';
        return null;
      }
      this.drainHatches(key, slots, 'item_in', 1, undefined, 'Coal');
      state.workSeconds = STEAM_TURBINE_COAL_SECONDS;
    }

    this.drainHatches(key, slots, 'fluid_in', STEAM_TURBINE_WATER_PER_SECOND, undefined, 'Water');
    const stored = this.fillHatches(key, slots, 'energy_out', generated);
    if (stored <= 0) {
      state.status = 'Energy output hatches rejected generated EU.';
      return null;
    }

    state.workSeconds = Math.max(0, state.workSeconds - 1);
    state.active = true;
    state.status = `Generated ${stored} EU from steam (${state.workSeconds}s coal burn left).`;
    this.runningLastTick += 1;
    return `Steam turbine produced ${stored} EU.`;
  }

  private routeBuiltInBuffers(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>): void {
    placements.forEach((placement) => {
      const slots = slotsByKey.get(hexKey(placement));
      if (placement.machineId === 'storage') this.routeContentBuffer(placement, slots, 'item_in', 'item_out');
      if (placement.machineId === 'storage_tank') this.routeContentBuffer(placement, slots, 'fluid_in', 'fluid_out');
      if (placement.machineId === 'battery_buffer') this.routeEnergyBuffer(placement, slots);
    });
  }

  private routeContentBuffer(placement: MachinePlacement, slots: SlotGrid | undefined, inputType: HatchTypeId, outputType: HatchTypeId): void {
    const key = hexKey(placement);
    const state = this.ensureMachineState(placement, slots);
    let moved = 0;

    for (const input of this.getHatches(key, slots, inputType)) {
      const content = input.content;
      if (!content || input.stored <= 0) continue;

      for (const output of this.getHatches(key, slots, outputType)) {
        if (input.stored <= 0) break;
        const amount = Math.min(input.stored, hatchFillableAmount(output, content));
        if (amount <= 0) continue;
        input.stored -= amount;
        output.stored += amount;
        output.content = content;
        if (input.stored <= 0) input.content = null;
        moved += amount;
      }
    }

    if (moved <= 0) return;
    state.active = true;
    state.status = `Buffered ${moved} ${inputType === 'fluid_in' ? 'mB' : 'items'} into fixed output hatches.`;
  }

  private routeEnergyBuffer(placement: MachinePlacement, slots: SlotGrid | undefined): void {
    const key = hexKey(placement);
    const state = this.ensureMachineState(placement, slots);
    const inputHatches = this.getHatches(key, slots, 'energy_in');
    const outputHatches = this.getHatches(key, slots, 'energy_out');
    const transferLimit = Math.min(inputHatches.length, outputHatches.length) * LV_HATCH_ENERGY_TRANSFER_PER_SECOND;
    const amount = Math.min(
      inputHatches.reduce((total, hatch) => total + hatch.stored, 0),
      outputHatches.reduce((total, hatch) => total + hatchFillableAmount(hatch, undefined), 0),
      transferLimit,
    );
    if (amount <= 0) return;

    const drained = this.drainHatches(key, slots, 'energy_in', amount);
    const stored = this.fillHatches(key, slots, 'energy_out', drained);
    if (stored <= 0) return;
    state.active = true;
    state.status = `Buffered ${stored} EU into fixed output hatches.`;
  }

  private canMachineAcceptHatchContent(machineKey: string, slots: SlotGrid | undefined, machineId: MachinePlacement['machineId'], hatchType: HatchTypeId, content: string): boolean {
    if (machineId === 'storage' && hatchType === 'item_in') return this.storageContentTypeAllowed(machineKey, slots, ['item_in', 'item_out'], content);
    if (machineId === 'storage_tank' && hatchType === 'fluid_in') return this.storageContentTypeAllowed(machineKey, slots, ['fluid_in', 'fluid_out'], content);
    return true;
  }

  private storageContentTypeAllowed(machineKey: string, slots: SlotGrid | undefined, hatchTypes: HatchTypeId[], content: string): boolean {
    const types = new Set<string>();
    hatchTypes.forEach((hatchType) => {
      this.getHatches(machineKey, slots, hatchType).forEach((hatch) => {
        if (hatch.content && hatch.stored > 0) types.add(hatch.content);
      });
    });
    return types.has(content) || types.size < STORAGE_CONTENT_TYPES;
  }

  private transferCableEnergy(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>, cablesByKey: Map<string, CableGrid>, events: string[]): void {
    const placementByKey = new Map(placements.map((placement) => [hexKey(placement), placement]));
    const visited = new Set<string>();

    [...cablesByKey.keys()].forEach((startKey) => {
      if (visited.has(startKey) || !hasAnyCable(cablesByKey.get(startKey))) return;
      const component = collectCableComponent(startKey, cablesByKey, visited);
      const outputs = this.collectEnergyPorts(component, placementByKey, slotsByKey, cablesByKey, 'energy_out');
      const inputs = this.collectEnergyPorts(component, placementByKey, slotsByKey, cablesByKey, 'energy_in');
      const inputRemaining = new Map(inputs.map((input) => [input.id, input.hatches.length * LV_HATCH_ENERGY_TRANSFER_PER_SECOND]));

      outputs.forEach((output) => {
        let outputRemaining = output.hatches.length * LV_HATCH_ENERGY_TRANSFER_PER_SECOND;
        inputs.forEach((input) => {
          if (outputRemaining <= 0) return;
          const remainingInput = inputRemaining.get(input.id) ?? 0;
          if (remainingInput <= 0) return;

          const transfer = Math.min(
            outputRemaining,
            remainingInput,
            this.getStoredAmount(output.key, output.slots, 'energy_out', output.edgeId),
            this.getFillableAmount(input.key, input.slots, 'energy_in', undefined, input.edgeId),
          );
          if (transfer <= 0) return;

          const drained = this.drainHatches(output.key, output.slots, 'energy_out', transfer, output.edgeId);
          const stored = this.fillHatches(input.key, input.slots, 'energy_in', drained, undefined, input.edgeId);
          if (stored <= 0) return;

          outputRemaining -= stored;
          inputRemaining.set(input.id, Math.max(0, remainingInput - stored));
          output.state.active = true;
          input.state.status = `Received ${stored} EU into input hatches.`;
          events.push(`Transferred ${stored} EU to ${MACHINES[input.placement.machineId].name}.`);
        });
      });
    });
  }

  private collectEnergyPorts(component: Set<string>, placementByKey: Map<string, MachinePlacement>, slotsByKey: Map<string, SlotGrid>, cablesByKey: Map<string, CableGrid>, hatchType: 'energy_in' | 'energy_out'): EnergyPort[] {
    const ports: EnergyPort[] = [];
    component.forEach((key) => {
      const placement = placementByKey.get(key);
      if (!placement) return;
      const slots = slotsByKey.get(key);
      const state = this.ensureMachineState(placement, slots);

      EDGES.forEach((edge) => {
        if (!hasEdgeHatch(slots, edge.id, hatchType)) return;
        if (!isCablePortConnected(cablesByKey, key, edge.id)) return;
        const hatches = this.getHatches(key, slots, hatchType, edge.id);
        if (hatches.length === 0) return;
        ports.push({ id: `${key}:${edge.id}:${hatchType}`, key, edgeId: edge.id, hatchType, placement, slots, state, hatches });
      });
    });
    return ports;
  }

  private transferPipeContents(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>, pipesByKey: Map<string, PipeGrid>, events: string[], pipeFlows: PipeFlowSnapshot[]): void {
    const placementByKey = new Map(placements.map((placement) => [hexKey(placement), placement]));
    const pipeItems = collectPipeItems(pipesByKey);

    pipeItems.forEach((pipeItem) => {
      const pipe = MATERIAL_BY_NAME[pipeItem]?.pipe;
      if (!pipe) return;
      const hatchOut: HatchTypeId = pipe.medium === 'fluid' ? 'fluid_out' : 'item_out';
      const hatchIn: HatchTypeId = pipe.medium === 'fluid' ? 'fluid_in' : 'item_in';
      const visited = new Set<string>();

      [...pipesByKey.keys()].forEach((startKey) => {
        if (visited.has(startKey) || !hasPipeOnTile(pipesByKey.get(startKey), pipeItem)) return;
        const component = collectPipeComponent(startKey, pipesByKey, pipeItem, visited);
        const outputs = this.collectPipePorts(component, placementByKey, slotsByKey, pipesByKey, pipeItem, hatchOut);
        const inputs = this.collectPipePorts(component, placementByKey, slotsByKey, pipesByKey, pipeItem, hatchIn);
        const inputRemaining = new Map(inputs.map((input) => [input.id, pipe.rate]));

        outputs.forEach((output) => {
          let outputRemaining = pipe.rate;
          output.hatches.forEach((sourceHatch) => {
            const content = sourceHatch.content;
            if (outputRemaining <= 0 || !content || sourceHatch.stored <= 0) return;

            inputs.forEach((input) => {
              if (outputRemaining <= 0) return;
              let remainingInput = inputRemaining.get(input.id) ?? 0;
              if (remainingInput <= 0) return;
              if (!this.canMachineAcceptHatchContent(input.key, input.slots, input.placement.machineId, input.hatchType, content)) {
                input.state.status = `${MACHINES[input.placement.machineId].name} can only hold ${STORAGE_CONTENT_TYPES} different ${input.placement.machineId === 'storage_tank' ? 'fluids' : 'items'}.`;
                return;
              }

              for (const targetHatch of input.hatches) {
                if (outputRemaining <= 0) break;
                const amount = Math.min(outputRemaining, remainingInput, sourceHatch.stored, hatchFillableAmount(targetHatch, content));
                if (amount <= 0) continue;

                sourceHatch.stored -= amount;
                targetHatch.stored += amount;
                targetHatch.content = content;
                if (sourceHatch.stored <= 0) sourceHatch.content = null;
                outputRemaining -= amount;
                remainingInput = Math.max(0, remainingInput - amount);
                inputRemaining.set(input.id, remainingInput);
                output.state.active = true;
                input.state.status = `Received ${amount} ${content}.`;
                pipeFlows.push({ pipeItem, medium: pipe.medium, content, amount, fromKey: output.key, toKey: input.key });
                events.push(`Moved ${amount} ${content} through ${pipeItem}.`);
              }
            });
          });
        });
      });
    });
  }

  private collectPipePorts(component: Set<string>, placementByKey: Map<string, MachinePlacement>, slotsByKey: Map<string, SlotGrid>, pipesByKey: Map<string, PipeGrid>, pipeItem: string, hatchType: HatchTypeId): PipePort[] {
    const ports: PipePort[] = [];
    component.forEach((key) => {
      const placement = placementByKey.get(key);
      if (!placement) return;
      const slots = slotsByKey.get(key);
      const state = this.ensureMachineState(placement, slots);

      EDGES.forEach((edge) => {
        if (!hasEdgeHatch(slots, edge.id, hatchType)) return;
        if (!isPipePortConnected(pipesByKey, key, edge.id, pipeItem)) return;
        const hatches = this.getHatches(key, slots, hatchType, edge.id);
        if (hatches.length === 0) return;
        ports.push({ id: `${key}:${edge.id}:${hatchType}:${pipeItem}`, key, edgeId: edge.id, hatchType, placement, slots, state, hatches, pipeItem });
      });
    });
    return ports;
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

  private getStoredAmountForContent(machineKey: string, slots: SlotGrid | undefined, hatchType: HatchTypeId, content: string): number {
    return this.getHatches(machineKey, slots, hatchType).reduce((total, hatch) => {
      if (hatch.content !== content) return total;
      return total + hatch.stored;
    }, 0);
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

  private drainHatches(machineKey: string, slots: SlotGrid | undefined, hatchType: HatchTypeId, amount: number, edgeId?: EdgeId, content?: string): number {
    let remaining = amount;
    let drained = 0;

    for (const hatch of this.getHatches(machineKey, slots, hatchType, edgeId)) {
      if (remaining <= 0) break;
      if (content && hatch.content !== content) continue;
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

  private computePowerGrids(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>, cablesByKey: Map<string, CableGrid>): PowerGridSnapshot[] {
    const placementByKey = new Map(placements.map((placement) => [hexKey(placement), placement]));
    const gridHatches = new Set<string>();
    const grids: PowerGridSnapshot[] = [];
    const visited = new Set<string>();

    [...cablesByKey.keys()].forEach((startKey) => {
      if (visited.has(startKey) || !hasAnyCable(cablesByKey.get(startKey))) return;
      const component = collectCableComponent(startKey, cablesByKey, visited);
      const machineKeys = new Set<string>();
      const cableSegments = new Set<string>();
      let stored = 0;
      let capacity = 0;

      component.forEach((key) => {
        EDGES.forEach((edge) => {
          if (!cablesByKey.get(key)?.[edge.id]) return;
          const nextKey = neighborKey(key, edge.id);
          if (nextKey) cableSegments.add(connectionSegmentKey(key, nextKey));
        });

        const placement = placementByKey.get(key);
        if (!placement) return;
        const slots = slotsByKey.get(key);
        const state = this.ensureMachineState(placement, slots);
        EDGES.forEach((edge) => {
          if (!isCablePortConnected(cablesByKey, key, edge.id)) return;
          Object.values(state.hatches).forEach((hatch) => {
            if (!isEnergyHatch(hatch.typeId) || hatch.edgeId !== edge.id) return;
            stored += hatch.stored;
            capacity += hatch.capacity;
            machineKeys.add(key);
            gridHatches.add(`${key}:${hatch.id}`);
          });
        });
      });

      if (capacity <= 0 && cableSegments.size <= 0) return;
      const index = grids.length + 1;
      grids.push({
        id: `grid:${index}`,
        label: `Grid ${index}`,
        keys: [...component].sort(),
        stored,
        capacity,
        machineCount: machineKeys.size,
        cableSegments: cableSegments.size,
      });
    });

    placements.forEach((placement) => {
      const key = hexKey(placement);
      const state = this.ensureMachineState(placement, slotsByKey.get(key));
      const localHatches = Object.values(state.hatches).filter((hatch) => isEnergyHatch(hatch.typeId) && !gridHatches.has(`${key}:${hatch.id}`));
      if (localHatches.length === 0) return;
      grids.push({
        id: `local:${key}`,
        label: `Local ${MACHINES[placement.machineId].name}`,
        keys: [key],
        stored: localHatches.reduce((total, hatch) => total + hatch.stored, 0),
        capacity: localHatches.reduce((total, hatch) => total + hatch.capacity, 0),
        machineCount: 1,
        cableSegments: 0,
      });
    });

    return grids.sort((a, b) => b.cableSegments - a.cableSegments || b.capacity - a.capacity || a.label.localeCompare(b.label));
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

function hasAnyCable(cables: CableGrid | undefined): boolean {
  return Boolean(cables && EDGES.some((edge) => cables[edge.id]));
}

function collectCableComponent(startKey: string, cablesByKey: Map<string, CableGrid>, visited: Set<string>): Set<string> {
  const component = new Set<string>();
  const queue = [startKey];
  visited.add(startKey);

  while (queue.length > 0) {
    const key = queue.shift();
    if (!key) break;
    component.add(key);

    EDGES.forEach((edge) => {
      const nextKey = neighborKey(key, edge.id);
      if (!nextKey || visited.has(nextKey)) return;
      if (!isCableEdgeConnected(cablesByKey, key, nextKey, edge.id)) return;
      visited.add(nextKey);
      queue.push(nextKey);
    });
  }

  return component;
}

function isCablePortConnected(cablesByKey: Map<string, CableGrid>, key: string, edgeId: EdgeId): boolean {
  const nextKey = neighborKey(key, edgeId);
  if (!nextKey) return Boolean(cablesByKey.get(key)?.[edgeId]);
  return isCableEdgeConnected(cablesByKey, key, nextKey, edgeId);
}

function isCableEdgeConnected(cablesByKey: Map<string, CableGrid>, sourceKey: string, targetKey: string, sourceEdge: EdgeId): boolean {
  const targetEdge = OPPOSITE_EDGE[sourceEdge];
  return Boolean(cablesByKey.get(sourceKey)?.[sourceEdge] || cablesByKey.get(targetKey)?.[targetEdge]);
}

function collectPipeItems(pipesByKey: Map<string, PipeGrid>): string[] {
  const items = new Set<string>();
  pipesByKey.forEach((pipes) => {
    EDGES.forEach((edge) => pipes[edge.id].forEach((pipeItem) => items.add(pipeItem)));
  });
  return [...items];
}

function hasPipeOnTile(pipes: PipeGrid | undefined, pipeItem: string): boolean {
  return Boolean(pipes && EDGES.some((edge) => pipes[edge.id].includes(pipeItem)));
}

function collectPipeComponent(startKey: string, pipesByKey: Map<string, PipeGrid>, pipeItem: string, visited: Set<string>): Set<string> {
  const component = new Set<string>();
  const queue = [startKey];
  visited.add(startKey);

  while (queue.length > 0) {
    const key = queue.shift();
    if (!key) break;
    component.add(key);

    EDGES.forEach((edge) => {
      const nextKey = neighborKey(key, edge.id);
      if (!nextKey || visited.has(nextKey)) return;
      if (!isPipeEdgeConnected(pipesByKey, key, nextKey, edge.id, pipeItem)) return;
      visited.add(nextKey);
      queue.push(nextKey);
    });
  }

  return component;
}

function isPipePortConnected(pipesByKey: Map<string, PipeGrid>, key: string, edgeId: EdgeId, pipeItem: string): boolean {
  const nextKey = neighborKey(key, edgeId);
  if (!nextKey) return Boolean(pipesByKey.get(key)?.[edgeId]?.includes(pipeItem));
  return isPipeEdgeConnected(pipesByKey, key, nextKey, edgeId, pipeItem);
}

function isPipeEdgeConnected(pipesByKey: Map<string, PipeGrid>, sourceKey: string, targetKey: string, sourceEdge: EdgeId, pipeItem: string): boolean {
  const targetEdge = OPPOSITE_EDGE[sourceEdge];
  return Boolean(pipesByKey.get(sourceKey)?.[sourceEdge]?.includes(pipeItem) || pipesByKey.get(targetKey)?.[targetEdge]?.includes(pipeItem));
}

function connectionSegmentKey(firstKey: string, secondKey: string): string {
  return [firstKey, secondKey].sort().join('|');
}

function neighborKey(key: string, edgeId: EdgeId): string | null {
  const coord = parseHexKey(key);
  if (!coord) return null;
  const direction = EDGE_DIRECTIONS[edgeId];
  const nextKey = `${coord.q + direction.q},${coord.r + direction.r}`;
  return MAP_TILE_BY_KEY.has(nextKey) ? nextKey : null;
}

function parseHexKey(key: string): { q: number; r: number } | null {
  const [q, r] = key.split(',').map(Number);
  if (!Number.isFinite(q) || !Number.isFinite(r)) return null;
  return { q, r };
}

function pumpFluidForPlacement(placement: MachinePlacement): string | null {
  const key = hexKey(placement);
  const deposit = DEPOSIT_BY_KEY.get(key);
  if (deposit?.depositId === 'oil') return 'Oil';
  const tile = MAP_TILE_BY_KEY.get(key);
  if (tile?.terrain === 'water') return 'Water';
  return null;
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
