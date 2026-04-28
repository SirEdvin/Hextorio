import { DEPOSIT_BY_KEY, DEPOSITS, EDGES, ENERGY_TICKS_PER_SECOND, type EnergyLink, generatorBatteryCapacity, MACHINE_RECIPES, MAP_TILE_BY_KEY, MATERIAL_BY_NAME, type DepositPlacement, type EdgeId, type HatchTypeId, type Inventory, type MapTile, MANUAL_RECIPES, type MachinePlacement, MACHINES, type MachineRecipeDef, type PipeLink, type SlotGrid } from '../data';
import { hexKey } from '../hex';
import { buildMachineRecipePools, contentMedium, selectMachineRecipe } from './recipes';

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
  storageOnline: boolean;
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
  endpoints: string[];
  stored: number;
  capacity: number;
  machineCount: number;
  endpointCount: number;
  cableSegments: number;
}

export interface MachineStateSnapshot {
  energyStored: number;
  energyCapacity: number;
  internalStored: number;
  internalCapacity: number;
  internalContents: [string, number][];
  activeRecipe: MachineRecipeSnapshot | null;
  workSeconds: number;
  active: boolean;
  status: string;
  hatches: HatchStateSnapshot[];
}

export interface MachineRecipeSnapshot {
  name: string;
  interval: string;
  inputs: [string, string][];
  outputs: [string, string][];
  note: string;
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

export interface SerializedManualCraftJob extends ManualCraftJob {
  inputs: Inventory;
  outputs: Inventory;
}

export interface SerializedMachineRuntimeState {
  machineId: MachinePlacement['machineId'];
  workSeconds: number;
  active: boolean;
  status: string;
  hatches: Record<string, HatchStateSnapshot>;
  internalBuffer: Inventory;
  internalEnergy: number;
  cachedRecipeId: string | null;
}

export interface SerializedFactorySimulation {
  version: 1;
  tick: number;
  nextCraftJobId: number;
  inventory: Inventory;
  reservedInventory: Inventory;
  manualCraftQueue: SerializedManualCraftJob[];
  machineStates: [string, SerializedMachineRuntimeState][];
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
const MACHINE_RECIPES_BY_TYPE = buildMachineRecipePools(MACHINE_RECIPES);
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
  machineId: MachinePlacement['machineId'];
  workSeconds: number;
  active: boolean;
  status: string;
  hatches: Record<string, HatchRuntimeState>;
  internalBuffer: Inventory;
  internalEnergy: number;
  cachedRecipeId: string | null;
}

interface HatchRuntimeState extends HatchStateSnapshot {
}

interface EnergyTransferCandidate {
  outputPlacement: MachinePlacement;
  inputPlacement: MachinePlacement;
  outputState: MachineRuntimeState;
  inputState: MachineRuntimeState;
  outputHatch: HatchRuntimeState;
  inputHatch: HatchRuntimeState;
  outputId: string;
  remaining: number;
}

interface EnergyTransferGroup {
  outputId: string;
  remaining: number;
  candidates: EnergyTransferCandidate[];
}

interface WorldLookup {
  tileByKey: Map<string, MapTile>;
  depositByKey: Map<string, DepositPlacement>;
}

export interface FactorySimulationOptions {
  world?: WorldLookup;
  includeTestLoadout?: boolean;
}

const MAX_MANUAL_GENERATOR_SECONDS = 60;
const LV_HATCH_ENERGY_CAPACITY = generatorBatteryCapacity(32);
const LV_HATCH_ENERGY_TRANSFER_PER_SECOND = 32 * ENERGY_TICKS_PER_SECOND;
const ENERGY_ROUND_ROBIN_CHUNK = 32;
const LV_ITEM_HATCH_CAPACITY = 100;
const LV_FLUID_HATCH_CAPACITY = 8000;
const PUMP_FLUID_PER_SECOND = 1000;
const STEAM_TURBINE_WATER_PER_SECOND = 250;
const STEAM_TURBINE_COAL_SECONDS = 4;
const STORAGE_CONTENT_TYPES = 5;
const STORAGE_ITEM_CAPACITY = STORAGE_CONTENT_TYPES * LV_ITEM_HATCH_CAPACITY;
const STORAGE_FLUID_CAPACITY = STORAGE_CONTENT_TYPES * LV_FLUID_HATCH_CAPACITY;
const BATTERY_BUFFER_CAPACITY = 6 * LV_HATCH_ENERGY_CAPACITY;
const STARTER_CONTROLLER_ITEM = 'Mesh Controller';
const MESH_CONTROLLER_STORAGE_SLOTS = 32;
const STORAGE_CONTROLLER_STORAGE_SLOTS = 64;
const CAPACITY_EXPANDER_STORAGE_SLOTS = 16;
const DEFAULT_WORLD_LOOKUP: WorldLookup = { tileByKey: MAP_TILE_BY_KEY, depositByKey: DEPOSIT_BY_KEY };
const BASE_STARTER_INVENTORY: Inventory = {
  'Mesh Controller': 1,
};
const TEST_LOADOUT_INVENTORY: Inventory = {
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

export class FactorySimulation {
  private tick = 0;
  private powerStored = 0;
  private powerCapacity = 0;
  private runningLastTick = 0;
  private nextCraftJobId = 1;
  private readonly manualCraftQueue: QueuedManualCraftJob[] = [];
  private readonly machineStates = new Map<string, MachineRuntimeState>();
  private readonly reservedInventory: Inventory = {};
  private readonly inventory: Inventory;
  private readonly world: WorldLookup;

  constructor(options: FactorySimulationOptions = {}) {
    this.world = options.world ?? DEFAULT_WORLD_LOOKUP;
    this.inventory = { ...BASE_STARTER_INVENTORY, ...(options.includeTestLoadout ?? true ? TEST_LOADOUT_INVENTORY : {}) };
  }

  step(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>, energyLinks: EnergyLink[], pipeLinks: PipeLink[]): FactoryStepResult {
    // The simulation intentionally receives every placement, independent of the camera/render window.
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

    const craftEvent = this.processManualCrafting(placements);
    if (craftEvent) events.push(craftEvent);

    placements.filter((placement) => placement.machineId === 'drill').forEach((placement) => {
      const result = this.runDrill(placement, slotsByKey.get(hexKey(placement)));
      if (result) events.push(result);
    });

    placements.filter((placement) => placement.machineId === 'pump').forEach((placement) => {
      const result = this.runPump(placement, slotsByKey.get(hexKey(placement)));
      if (result) events.push(result);
    });

    this.transferPipeContents(placements, slotsByKey, pipeLinks, events, pipeFlows);

    placements.forEach((placement) => {
      const result = this.runMachineRecipe(placement, slotsByKey.get(hexKey(placement)));
      if (result) events.push(result);
    });

    placements.filter((placement) => placement.machineId === 'turbine').forEach((placement) => {
      const result = this.runSteamTurbine(placement, slotsByKey.get(hexKey(placement)));
      if (result) events.push(result);
    });

    this.transferCableEnergy(placements, slotsByKey, energyLinks, events);

    this.updatePowerTotals();

    return { events: events.slice(0, 4), running: this.runningLastTick, pipeFlows };
  }

  serialize(): SerializedFactorySimulation {
    return {
      version: 1,
      tick: this.tick,
      nextCraftJobId: this.nextCraftJobId,
      inventory: { ...this.inventory },
      reservedInventory: { ...this.reservedInventory },
      manualCraftQueue: this.manualCraftQueue.map((job) => ({
        ...job,
        inputs: { ...job.inputs },
        outputs: { ...job.outputs },
      })),
      machineStates: [...this.machineStates.entries()].map(([key, state]) => [key, {
        machineId: state.machineId,
        workSeconds: state.workSeconds,
        active: state.active,
        status: state.status,
        hatches: Object.fromEntries(Object.entries(state.hatches).map(([id, hatch]) => [id, { ...hatch }])),
        internalBuffer: { ...state.internalBuffer },
        internalEnergy: state.internalEnergy,
        cachedRecipeId: state.cachedRecipeId,
      }]),
    };
  }

  restore(data: SerializedFactorySimulation): void {
    this.tick = Number.isFinite(data.tick) ? data.tick : 0;
    this.runningLastTick = 0;
    this.nextCraftJobId = Number.isFinite(data.nextCraftJobId) ? data.nextCraftJobId : 1;
    replaceInventory(this.inventory, data.inventory);
    replaceInventory(this.reservedInventory, data.reservedInventory);
    this.manualCraftQueue.splice(0, this.manualCraftQueue.length, ...(data.manualCraftQueue ?? []).map((job) => ({
      id: job.id,
      recipeId: job.recipeId,
      name: job.name,
      remainingSeconds: job.remainingSeconds,
      totalSeconds: job.totalSeconds,
      waiting: job.waiting,
      started: job.started,
      inputs: { ...job.inputs },
      outputs: { ...job.outputs },
    })));
    this.machineStates.clear();
    (data.machineStates ?? []).forEach(([key, state]) => {
      this.machineStates.set(key, {
        machineId: state.machineId,
        workSeconds: state.workSeconds ?? 0,
        active: false,
        status: state.status ?? 'Idle',
        hatches: Object.fromEntries(Object.entries(state.hatches ?? {}).map(([id, hatch]) => [id, { ...hatch }])),
        internalBuffer: { ...state.internalBuffer },
        internalEnergy: state.internalEnergy ?? 0,
        cachedRecipeId: state.cachedRecipeId ?? null,
      });
    });
  }

  mineItem(item: string, amount = 1): void {
    this.produce({ [item]: amount });
  }

  hasActiveStorageNetwork(placements: MachinePlacement[]): boolean {
    return hasActiveStorageController(placements);
  }

  getInventoryCount(item: string, placements: MachinePlacement[] = []): number {
    return this.availableItemCount(item, placements);
  }

  consumeInventoryItem(item: string, placements: MachinePlacement[] = [], amount = 1): boolean {
    return this.consume({ [item]: amount }, placements);
  }

  storeInventoryItem(item: string, placements: MachinePlacement[], amount = 1): boolean {
    return this.storeInventoryItems({ [item]: amount }, placements);
  }

  storeInventoryItems(items: Inventory, placements: MachinePlacement[]): boolean {
    if (!this.canStoreInventoryItems(items, placements)) return false;
    this.produce(items);
    return true;
  }

  canStoreInventoryItem(item: string, placements: MachinePlacement[], amount = 1): boolean {
    return this.canStoreInventoryItems({ [item]: amount }, placements);
  }

  canStoreInventoryItems(items: Inventory, placements: MachinePlacement[]): boolean {
    if (!this.hasActiveStorageNetwork(placements)) return false;
    return this.canFitInventory(items, placements);
  }

  startManualRecipe(recipeId: string, placements: MachinePlacement[] = []): string {
    if (!this.hasActiveStorageNetwork(placements)) return 'Place a Mesh Controller before crafting from storage.';
    const recipe = MANUAL_RECIPE_BY_ID.get(recipeId);
    if (!recipe) return 'Unknown manual recipe.';

    const plan = this.createManualCraftPlan(recipeId, placements);
    if (!plan) {
      const summary = this.describeManualCraftPlan(recipeId, placements);
      const missing = summary.missing.slice(0, 3).map(([item, amount]) => `${amount} ${item}`).join(', ');
      return missing ? `Missing raw materials for ${recipe.name}: ${missing}.` : `Missing ingredients for ${recipe.name}.`;
    }

    if (!this.canFitPlannedCraftOutputs(plan.recipes, placements)) {
      return `Controller storage needs a free slot before crafting ${recipe.name}.`;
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

  collectMachineBuffer(machineKey: string, placements: MachinePlacement[] = []): string {
    if (!this.hasActiveStorageNetwork(placements)) return 'Place a Mesh Controller before collecting machine outputs.';
    const state = this.machineStates.get(machineKey);
    if (!state) return 'Select a placed machine first.';

    const collected: Inventory = {};
    if (state.machineId === 'storage') {
      addInventory(collected, state.internalBuffer);
    }
    Object.values(state.hatches).forEach((hatch) => {
      if (hatch.typeId !== 'item_out' || !hatch.content || hatch.stored <= 0) return;
      collected[hatch.content] = (collected[hatch.content] ?? 0) + hatch.stored;
    });

    const entries = Object.entries(collected);
    if (entries.length === 0) return 'Machine output hatches are empty.';
    if (!this.canFitInventory(collected, placements)) return 'Controller storage is full. Free a storage slot before collecting outputs.';

    if (state.machineId === 'storage') state.internalBuffer = {};
    Object.values(state.hatches).forEach((hatch) => {
      if (hatch.typeId !== 'item_out' || !hatch.content || hatch.stored <= 0) return;
      hatch.content = null;
      hatch.stored = 0;
    });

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
    return this.snapshotMachineState(placement, this.ensureMachineState(placement, slots));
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

  getSnapshot(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>, energyLinks: EnergyLink[]): FactorySnapshot {
    this.syncMachineStates(placements, slotsByKey);
    this.updatePowerTotals();
    const powerGrids = this.computePowerGrids(placements, slotsByKey, energyLinks);
    const powerTotals = this.computePowerTotals(placements, slotsByKey);
    const meshChannelsCapacity = this.computeMeshChannelsCapacity(placements);
    const meshChannelsUsed = meshChannelsCapacity === 0 ? 0 : Math.min(this.computeMeshChannelsUsed(placements), meshChannelsCapacity);
    const storageOnline = this.hasActiveStorageNetwork(placements);
    const storageSlotsCapacity = this.computeStorageSlotsCapacity(placements);

    return {
      tick: this.tick,
      inventory: Object.entries(this.availableInventory(placements))
        .filter(([, value]) => value > 0)
        .sort(([a], [b]) => a.localeCompare(b)),
      reservedInventory: Object.entries(this.reservedInventory)
        .filter(([, value]) => value > 0)
        .sort(([a], [b]) => a.localeCompare(b)),
      powerStored: powerTotals.stored,
      powerCapacity: powerTotals.capacity,
      powerGrids,
      machineStates: Object.fromEntries(placements.map((placement) => [hexKey(placement), this.snapshotMachineState(placement, this.ensureMachineState(placement, slotsByKey.get(hexKey(placement))))])),
      runningLastTick: this.runningLastTick,
      meshChannelsUsed,
      meshChannelsCapacity,
      storageSlotsUsed: this.computeStorageSlotsUsed(placements),
      storageSlotsCapacity,
      storageOnline,
      manualCraftQueue: this.manualCraftQueue.map((job) => ({
        id: job.id,
        recipeId: job.recipeId,
        name: job.name,
        remainingSeconds: job.remainingSeconds,
        totalSeconds: job.totalSeconds,
        waiting: job.waiting || (!job.started && !this.hasReservedInputs(job.inputs)),
        started: job.started,
      })),
      manualCraftPlans: this.describeManualCraftPlans(placements),
      activeNetworkName: storageOnline ? 'Mesh Controller storage' : 'No active storage controller',
      manualGeneratorSeconds: 0,
      objectiveComplete: (this.inventory['Low-Level Circuit'] ?? 0) > 0,
    };
  }

  private processManualCrafting(placements: MachinePlacement[]): string | null {
    const job = this.manualCraftQueue[0];
    if (!job) return null;
    if (!this.hasActiveStorageNetwork(placements)) return `Manual crafting paused until a Mesh Controller is active.`;

    if (!job.started) {
      if (!this.consumeReserved(job.inputs)) {
        job.waiting = true;
        return `Waiting for ingredients to start ${job.name}.`;
      }
      job.started = true;
      job.waiting = false;
    }

    job.waiting = false;
    job.remainingSeconds -= 1;
    if (job.remainingSeconds > 0) return null;

    if (!this.canFitInventory(job.outputs, placements)) {
      job.remainingSeconds = 0;
      job.waiting = true;
      return `Waiting for controller storage space to finish ${job.name}.`;
    }

    this.manualCraftQueue.shift();
    this.produce(job.outputs);
    return `Completed ${job.name}.`;
  }

  private describeManualCraftPlans(placements: MachinePlacement[]): Record<string, ManualCraftPlanSummary> {
    return Object.fromEntries(MANUAL_RECIPES.map((recipe) => [recipe.id, this.describeManualCraftPlan(recipe.id, placements)]));
  }

  private describeManualCraftPlan(recipeId: string, placements: MachinePlacement[]): ManualCraftPlanSummary {
    if (!this.hasActiveStorageNetwork(placements)) return { craftable: false, direct: false, jobCount: 0, missing: [] };
    const plan = this.createManualCraftPlan(recipeId, placements);
    if (plan) {
      return { craftable: true, direct: plan.direct, jobCount: plan.recipes.length, missing: [] };
    }

    return { craftable: false, direct: false, jobCount: 0, missing: this.findMissingManualCraftInputs(recipeId, placements) };
  }

  private createManualCraftPlan(recipeId: string, placements: MachinePlacement[]): ManualCraftPlan | null {
    const recipe = MANUAL_RECIPE_BY_ID.get(recipeId);
    if (!recipe) return null;

    const available = this.availableInventory(placements);
    const recipes: (typeof MANUAL_RECIPES)[number][] = [];
    const reservations: Inventory = {};
    const stack = new Set<string>();
    const direct = this.hasAvailable(recipe.inputs, placements);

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

  private findMissingManualCraftInputs(recipeId: string, placements: MachinePlacement[]): [string, number][] {
    const recipe = MANUAL_RECIPE_BY_ID.get(recipeId);
    if (!recipe) return [];

    return Object.entries(recipe.inputs)
      .map(([item, amount]) => [item, Math.max(0, amount - this.availableItemCount(item, placements))] as [string, number])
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

    const deposit = this.world.depositByKey.get(key);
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

    const fluid = pumpFluidForPlacement(placement, this.world);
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

  private runMachineRecipe(placement: MachinePlacement, slots: SlotGrid | undefined): string | null {
    if (usesBuiltInRecipeRunner(placement.machineId)) return null;
    const recipeType = MACHINES[placement.machineId].recipeType;
    if (!recipeType) return null;
    const recipes = MACHINE_RECIPES_BY_TYPE.get(recipeType) ?? [];
    if (recipes.length === 0) return null;

    const key = hexKey(placement);
    const state = this.ensureMachineState(placement, slots);
    if (!hasHatch(slots, 'energy_in')) {
      state.status = 'Needs an installed energy input hatch.';
      return null;
    }

    const recipe = this.selectMachineRecipeForState(state, key, slots, recipes);
    if (!recipe) {
      state.status = `${MACHINES[placement.machineId].name} is waiting for recipe inputs.`;
      return null;
    }

    const outputBlocker = this.firstBlockedRecipeOutput(key, slots, recipe);
    if (outputBlocker) {
      state.status = `Output hatches are full or filtered away from ${outputBlocker}.`;
      return null;
    }

    const powerCost = Math.max(0, MACHINES[placement.machineId].power) * ENERGY_TICKS_PER_SECOND;
    if (this.getStoredAmount(key, slots, 'energy_in') < powerCost) {
      state.status = 'Waiting for EU in input hatches.';
      return null;
    }

    this.drainHatches(key, slots, 'energy_in', powerCost);
    this.drainRecipeInputs(key, slots, recipe);
    this.fillRecipeOutputs(key, slots, recipe);
    state.cachedRecipeId = recipe.id;
    state.active = true;
    state.status = `Ran ${recipe.name}.`;
    this.runningLastTick += 1;
    return recipe.message || `${MACHINES[placement.machineId].name} completed ${recipe.name}.`;
  }

  private selectMachineRecipeForState(state: MachineRuntimeState, machineKey: string, slots: SlotGrid | undefined, recipes: MachineRecipeDef[]): MachineRecipeDef | null {
    const selection = selectMachineRecipe(recipes, state.cachedRecipeId, (recipe) => this.recipeInputsAvailable(machineKey, slots, recipe));
    state.cachedRecipeId = selection.cachedRecipeId;
    return selection.recipe;
  }

  private recipeInputsAvailable(machineKey: string, slots: SlotGrid | undefined, recipe: MachineRecipeDef): boolean {
    return Object.entries(recipe.inputs ?? {}).every(([content, amount]) => {
      const hatchType = contentMedium(content) === 'fluid' ? 'fluid_in' : 'item_in';
      return this.getStoredAmountForContent(machineKey, slots, hatchType, content) >= amount;
    });
  }

  private firstBlockedRecipeOutput(machineKey: string, slots: SlotGrid | undefined, recipe: MachineRecipeDef): string | null {
    for (const [content, amount] of Object.entries(recipe.outputs ?? {})) {
      const hatchType = contentMedium(content) === 'fluid' ? 'fluid_out' : 'item_out';
      if (this.getFillableAmount(machineKey, slots, hatchType, content) < amount) return content;
    }
    return null;
  }

  private drainRecipeInputs(machineKey: string, slots: SlotGrid | undefined, recipe: MachineRecipeDef): void {
    Object.entries(recipe.inputs ?? {}).forEach(([content, amount]) => {
      const hatchType = contentMedium(content) === 'fluid' ? 'fluid_in' : 'item_in';
      this.drainHatches(machineKey, slots, hatchType, amount, undefined, content);
    });
  }

  private fillRecipeOutputs(machineKey: string, slots: SlotGrid | undefined, recipe: MachineRecipeDef): void {
    Object.entries(recipe.outputs ?? {}).forEach(([content, amount]) => {
      const hatchType = contentMedium(content) === 'fluid' ? 'fluid_out' : 'item_out';
      this.fillHatches(machineKey, slots, hatchType, amount, content);
    });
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

  private transferCableEnergy(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>, energyLinks: EnergyLink[], events: string[]): void {
    const placementByKey = new Map(placements.map((placement) => [hexKey(placement), placement]));
    const candidates = energyLinks.flatMap((link): EnergyTransferCandidate[] => {
      const outputPlacement = placementByKey.get(link.output.key);
      const inputPlacement = placementByKey.get(link.input.key);
      if (!outputPlacement || !inputPlacement) return [];
      const outputSlots = slotsByKey.get(link.output.key);
      const inputSlots = slotsByKey.get(link.input.key);
      const outputState = this.ensureMachineState(outputPlacement, outputSlots);
      const inputState = this.ensureMachineState(inputPlacement, inputSlots);
      const outputHatch = this.getHatchAt(link.output.key, outputSlots, 'energy_out', link.output.edgeId, link.output.slotIndex);
      const inputHatch = this.getHatchAt(link.input.key, inputSlots, 'energy_in', link.input.edgeId, link.input.slotIndex);
      if (!outputHatch || !inputHatch) return [];
      return [{
        outputPlacement,
        inputPlacement,
        outputState,
        inputState,
        outputHatch,
        inputHatch,
        outputId: hatchEndpointId(link.output),
        remaining: LV_HATCH_ENERGY_TRANSFER_PER_SECOND,
      }];
    });
    if (candidates.length === 0) return;

    const transfersByInput = new Map<string, { amount: number; state: MachineRuntimeState; placement: MachinePlacement }>();
    const groups = this.groupEnergyTransfersByOutput(candidates);
    if (groups.length === 0) return;
    const groupStartIndex = this.tick % groups.length;
    for (let groupOffset = 0; groupOffset < groups.length; groupOffset += 1) {
      const group = groups[(groupStartIndex + groupOffset) % groups.length];
      const startIndex = this.tick % group.candidates.length;
      let transferredInRound = true;
      while (transferredInRound && group.remaining > 0) {
        transferredInRound = false;
        for (let offset = 0; offset < group.candidates.length; offset += 1) {
          const candidate = group.candidates[(startIndex + offset) % group.candidates.length];
          if (candidate.remaining <= 0 || group.remaining <= 0) continue;

          const transfer = Math.min(
            ENERGY_ROUND_ROBIN_CHUNK,
            group.remaining,
            candidate.remaining,
            this.availableEnergyForPort(candidate.outputState, candidate.outputHatch),
            this.fillableEnergyForPort(candidate.inputState, candidate.inputHatch),
          );
          if (transfer <= 0) continue;

          const drained = this.drainEnergyPort(candidate.outputState, candidate.outputHatch, transfer);
          const stored = this.fillEnergyPort(candidate.inputState, candidate.inputHatch, drained);
          if (stored <= 0) continue;

          group.remaining -= stored;
          candidate.remaining -= stored;
          candidate.outputState.active = true;
          const inputKey = `${hexKey(candidate.inputPlacement)}:${candidate.inputHatch.id}`;
          const summary = transfersByInput.get(inputKey) ?? { amount: 0, state: candidate.inputState, placement: candidate.inputPlacement };
          summary.amount += stored;
          transfersByInput.set(inputKey, summary);
          transferredInRound = true;
        }
      }
    }

    transfersByInput.forEach((summary) => {
      summary.state.status = `Received ${summary.amount} EU.`;
      events.push(`Transferred ${summary.amount} EU to ${MACHINES[summary.placement.machineId].name}.`);
    });
  }

  private groupEnergyTransfersByOutput(candidates: EnergyTransferCandidate[]): EnergyTransferGroup[] {
    const groupsByOutput = new Map<string, EnergyTransferGroup>();
    candidates.forEach((candidate) => {
      const existing = groupsByOutput.get(candidate.outputId);
      if (existing) {
        existing.candidates.push(candidate);
        return;
      }

      groupsByOutput.set(candidate.outputId, {
        outputId: candidate.outputId,
        remaining: Math.min(LV_HATCH_ENERGY_TRANSFER_PER_SECOND, this.availableEnergyForPort(candidate.outputState, candidate.outputHatch)),
        candidates: [candidate],
      });
    });
    return [...groupsByOutput.values()].filter((group) => group.remaining > 0);
  }

  private transferPipeContents(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>, pipeLinks: PipeLink[], events: string[], pipeFlows: PipeFlowSnapshot[]): void {
    const placementByKey = new Map(placements.map((placement) => [hexKey(placement), placement]));
    pipeLinks.forEach((link) => {
      const pipe = MATERIAL_BY_NAME[link.pipeItem]?.pipe;
      const outputPlacement = placementByKey.get(link.output.key);
      const inputPlacement = placementByKey.get(link.input.key);
      if (!pipe || !outputPlacement || !inputPlacement) return;

      const outputSlots = slotsByKey.get(link.output.key);
      const inputSlots = slotsByKey.get(link.input.key);
      const outputState = this.ensureMachineState(outputPlacement, outputSlots);
      const inputState = this.ensureMachineState(inputPlacement, inputSlots);
      const hatchOut: HatchTypeId = pipe.medium === 'fluid' ? 'fluid_out' : 'item_out';
      const hatchIn: HatchTypeId = pipe.medium === 'fluid' ? 'fluid_in' : 'item_in';
      const sourceHatch = this.getHatchAt(link.output.key, outputSlots, hatchOut, link.output.edgeId, link.output.slotIndex);
      const targetHatch = this.getHatchAt(link.input.key, inputSlots, hatchIn, link.input.edgeId, link.input.slotIndex);
      if (!sourceHatch || !targetHatch) return;

      const content = this.contentForOutputPort(outputState, sourceHatch, pipe.medium, targetHatch.filter);
      if (!content) return;
      if (!this.canInternalAcceptContent(inputState, pipe.medium, content)) {
        inputState.status = `${MACHINES[inputPlacement.machineId].name} can only hold ${STORAGE_CONTENT_TYPES} different ${pipe.medium === 'fluid' ? 'fluids' : 'items'}.`;
        return;
      }

      const amount = Math.min(
        pipe.rate,
        this.availableContentForPort(outputState, sourceHatch, pipe.medium, content),
        this.fillableContentForPort(inputState, targetHatch, pipe.medium, content),
      );
      if (amount <= 0) return;

      const drained = this.drainContentPort(outputState, sourceHatch, pipe.medium, content, amount);
      const stored = this.fillContentPort(inputState, targetHatch, pipe.medium, content, drained);
      if (stored <= 0) return;
      outputState.active = true;
      inputState.status = `Received ${stored} ${content}.`;
      pipeFlows.push({ pipeItem: link.pipeItem, medium: pipe.medium, content, amount: stored, fromKey: link.output.key, toKey: link.input.key });
      events.push(`Moved ${stored} ${content} through ${link.pipeItem}.`);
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
      if (existing.machineId !== placement.machineId) existing.cachedRecipeId = null;
      existing.machineId = placement.machineId;
      this.syncHatchStates(existing, slots);
      return existing;
    }

    const state: MachineRuntimeState = {
      machineId: placement.machineId,
      workSeconds: 0,
      active: false,
      status: 'Idle',
      hatches: {},
      internalBuffer: {},
      internalEnergy: 0,
      cachedRecipeId: null,
    };
    this.syncHatchStates(state, slots);
    this.machineStates.set(key, state);
    return state;
  }

  private snapshotMachineState(placement: MachinePlacement, state: MachineRuntimeState): MachineStateSnapshot {
    const energyHatches = state.machineId === 'battery_buffer' ? [] : Object.values(state.hatches).filter((hatch) => isEnergyHatch(hatch.typeId));
    const internalContents = Object.entries(state.internalBuffer).filter(([, amount]) => amount > 0).sort(([a], [b]) => a.localeCompare(b));
    const internalStored = internalContents.reduce((total, [, amount]) => total + amount, 0) + state.internalEnergy;
    return {
      energyStored: energyHatches.reduce((total, hatch) => total + hatch.stored, 0),
      energyCapacity: energyHatches.reduce((total, hatch) => total + hatch.capacity, 0),
      internalStored,
      internalCapacity: internalCapacityForState(state),
      internalContents: state.internalEnergy > 0 ? [['EU', state.internalEnergy], ...internalContents] : internalContents,
      activeRecipe: recipeSnapshotForPlacement(placement, state, this.world),
      workSeconds: state.workSeconds,
      active: state.active,
      status: state.status,
      hatches: sortHatches(Object.values(state.hatches)).map((hatch) => portSnapshotForState(state, hatch)),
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

  private getHatchAt(machineKey: string, slots: SlotGrid | undefined, hatchType: HatchTypeId, edgeId: EdgeId, slotIndex: number): HatchRuntimeState | null {
    const state = this.machineStates.get(machineKey);
    if (!state) return null;
    if (slots) this.syncHatchStates(state, slots);
    const hatch = state.hatches[hatchId(edgeId, slotIndex)];
    return hatch?.typeId === hatchType ? hatch : null;
  }

  private contentForOutputPort(state: MachineRuntimeState, hatch: HatchRuntimeState, medium: 'item' | 'fluid', targetFilter: string): string | null {
    if (usesInternalContentBuffer(state, medium)) {
      return Object.entries(state.internalBuffer)
        .filter(([content, amount]) => amount > 0 && (!hatch.filter || hatch.filter === content) && (!targetFilter || targetFilter === content))
        .sort(([a], [b]) => a.localeCompare(b))[0]?.[0] ?? null;
    }
    if (!hatch.content || hatch.stored <= 0) return null;
    if (targetFilter && targetFilter !== hatch.content) return null;
    return hatch.content;
  }

  private availableContentForPort(state: MachineRuntimeState, hatch: HatchRuntimeState, medium: 'item' | 'fluid', content: string): number {
    if (usesInternalContentBuffer(state, medium)) return state.internalBuffer[content] ?? 0;
    return hatch.content === content ? hatch.stored : 0;
  }

  private fillableContentForPort(state: MachineRuntimeState, hatch: HatchRuntimeState, medium: 'item' | 'fluid', content: string): number {
    if (usesInternalContentBuffer(state, medium)) return internalContentFillableAmount(state, medium, content);
    return hatchFillableAmount(hatch, content);
  }

  private drainContentPort(state: MachineRuntimeState, hatch: HatchRuntimeState, medium: 'item' | 'fluid', content: string, amount: number): number {
    if (usesInternalContentBuffer(state, medium)) {
      const taken = Math.min(amount, state.internalBuffer[content] ?? 0);
      state.internalBuffer[content] = Math.max(0, (state.internalBuffer[content] ?? 0) - taken);
      if (state.internalBuffer[content] <= 0) delete state.internalBuffer[content];
      return taken;
    }
    const taken = Math.min(amount, hatch.content === content ? hatch.stored : 0);
    hatch.stored -= taken;
    if (hatch.stored <= 0) hatch.content = null;
    return taken;
  }

  private fillContentPort(state: MachineRuntimeState, hatch: HatchRuntimeState, medium: 'item' | 'fluid', content: string, amount: number): number {
    if (usesInternalContentBuffer(state, medium)) {
      const stored = Math.min(amount, internalContentFillableAmount(state, medium, content));
      if (stored <= 0) return 0;
      state.internalBuffer[content] = (state.internalBuffer[content] ?? 0) + stored;
      return stored;
    }
    const stored = Math.min(amount, hatchFillableAmount(hatch, content));
    if (stored <= 0) return 0;
    hatch.stored += stored;
    hatch.content = content;
    return stored;
  }

  private canInternalAcceptContent(state: MachineRuntimeState, medium: 'item' | 'fluid', content: string): boolean {
    if (!usesInternalContentBuffer(state, medium)) return true;
    const types = Object.entries(state.internalBuffer).filter(([, amount]) => amount > 0).map(([item]) => item);
    return types.includes(content) || types.length < STORAGE_CONTENT_TYPES;
  }

  private availableEnergyForPort(state: MachineRuntimeState, hatch: HatchRuntimeState): number {
    if (state.machineId === 'battery_buffer') return state.internalEnergy;
    return hatch.stored;
  }

  private fillableEnergyForPort(state: MachineRuntimeState, hatch: HatchRuntimeState): number {
    if (state.machineId === 'battery_buffer') return Math.max(0, BATTERY_BUFFER_CAPACITY - state.internalEnergy);
    return hatchFillableAmount(hatch, undefined);
  }

  private drainEnergyPort(state: MachineRuntimeState, hatch: HatchRuntimeState, amount: number): number {
    if (state.machineId === 'battery_buffer') {
      const drained = Math.min(amount, state.internalEnergy);
      state.internalEnergy -= drained;
      return drained;
    }
    const drained = Math.min(amount, hatch.stored);
    hatch.stored -= drained;
    return drained;
  }

  private fillEnergyPort(state: MachineRuntimeState, hatch: HatchRuntimeState, amount: number): number {
    if (state.machineId === 'battery_buffer') {
      const stored = Math.min(amount, Math.max(0, BATTERY_BUFFER_CAPACITY - state.internalEnergy));
      state.internalEnergy += stored;
      return stored;
    }
    const stored = Math.min(amount, hatchFillableAmount(hatch, undefined));
    hatch.stored += stored;
    return stored;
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

  private computePowerTotals(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>): { stored: number; capacity: number } {
    let stored = 0;
    let capacity = 0;
    placements.forEach((placement) => {
      const key = hexKey(placement);
      const state = this.ensureMachineState(placement, slotsByKey.get(key));
      if (state.machineId === 'battery_buffer') {
        stored += state.internalEnergy;
        capacity += BATTERY_BUFFER_CAPACITY;
        return;
      }

      Object.values(state.hatches).forEach((hatch) => {
        if (!isEnergyHatch(hatch.typeId)) return;
        stored += hatch.stored;
        capacity += hatch.capacity;
      });
    });
    return { stored, capacity };
  }

  private computePowerGrids(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>, energyLinks: EnergyLink[]): PowerGridSnapshot[] {
    const placementByKey = new Map(placements.map((placement) => [hexKey(placement), placement]));
    const linkedEndpoints = new Set<string>();
    const grids: PowerGridSnapshot[] = [];
    const visited = new Set<string>();

    const adjacency = new Map<string, Set<string>>();
    const endpointById = new Map<string, EnergyLink['output']>();
    const endpointTypeById = new Map<string, 'energy_in' | 'energy_out'>();
    energyLinks.forEach((link) => {
      const outputId = hatchEndpointId(link.output);
      const inputId = hatchEndpointId(link.input);
      const outputLinks = adjacency.get(outputId) ?? new Set<string>();
      const inputLinks = adjacency.get(inputId) ?? new Set<string>();
      outputLinks.add(inputId);
      inputLinks.add(outputId);
      adjacency.set(outputId, outputLinks);
      adjacency.set(inputId, inputLinks);
      endpointById.set(outputId, link.output);
      endpointById.set(inputId, link.input);
      endpointTypeById.set(outputId, 'energy_out');
      endpointTypeById.set(inputId, 'energy_in');
      linkedEndpoints.add(outputId);
      linkedEndpoints.add(inputId);
    });

    [...adjacency.keys()].sort().forEach((startEndpointId) => {
      if (visited.has(startEndpointId)) return;
      const component = collectEndpointComponent(startEndpointId, adjacency, visited);
      const machineKeys = new Set<string>();
      const endpointLabels: string[] = [];
      const countedBatteries = new Set<string>();
      let stored = 0;
      let capacity = 0;

      [...component].sort().forEach((endpointId) => {
        const endpoint = endpointById.get(endpointId);
        const hatchType = endpointTypeById.get(endpointId);
        if (!endpoint || !hatchType) return;
        const placement = placementByKey.get(endpoint.key);
        if (!placement) return;
        const slots = slotsByKey.get(endpoint.key);
        const state = this.ensureMachineState(placement, slots);
        machineKeys.add(endpoint.key);
        endpointLabels.push(describeHatchEndpoint(endpoint, placement));
        if (state.machineId === 'battery_buffer') {
          if (countedBatteries.has(endpoint.key)) return;
          stored += state.internalEnergy;
          capacity += BATTERY_BUFFER_CAPACITY;
          countedBatteries.add(endpoint.key);
          return;
        }
        const hatch = this.getHatchAt(endpoint.key, slots, hatchType, endpoint.edgeId, endpoint.slotIndex);
        if (!hatch) return;
        stored += hatch.stored;
        capacity += hatch.capacity;
      });

      const segments = energyLinks.filter((link) => component.has(hatchEndpointId(link.output)) && component.has(hatchEndpointId(link.input))).length;
      const index = grids.length + 1;
      grids.push({
        id: `grid:${index}`,
        label: `Grid ${index}`,
        keys: [...machineKeys].sort(),
        endpoints: endpointLabels,
        stored,
        capacity,
        machineCount: machineKeys.size,
        endpointCount: component.size,
        cableSegments: segments,
      });
    });

    placements.forEach((placement) => {
      const key = hexKey(placement);
      const state = this.ensureMachineState(placement, slotsByKey.get(key));
      Object.values(state.hatches).filter((hatch) => isEnergyHatch(hatch.typeId)).forEach((hatch) => {
        const endpoint = { key, edgeId: hatch.edgeId, slotIndex: hatch.slotIndex };
        const endpointId = hatchEndpointId(endpoint);
        if (linkedEndpoints.has(endpointId)) return;
        grids.push({
          id: `local:${endpointId}`,
          label: `Local ${MACHINES[placement.machineId].name}`,
          keys: [key],
          endpoints: [describeHatchEndpoint(endpoint, placement)],
          stored: state.machineId === 'battery_buffer' ? state.internalEnergy : hatch.stored,
          capacity: state.machineId === 'battery_buffer' ? BATTERY_BUFFER_CAPACITY : hatch.capacity,
          machineCount: 1,
          endpointCount: 1,
          cableSegments: 0,
        });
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

  private computeStorageSlotsUsed(placements: MachinePlacement[]): number {
    return Object.values(this.availableInventory(placements)).filter((amount) => amount > 0).length;
  }

  private computeStorageSlotsCapacity(placements: MachinePlacement[]): number {
    if (!this.hasActiveStorageNetwork(placements)) return 0;
    return placements.reduce((total, placement) => {
      if (placement.machineId === 'controller') return total + MESH_CONTROLLER_STORAGE_SLOTS;
      if (placement.machineId === 'netctrl') return total + STORAGE_CONTROLLER_STORAGE_SLOTS;
      if (placement.machineId === 'netcap') return total + CAPACITY_EXPANDER_STORAGE_SLOTS;
      return total;
    }, 0);
  }

  private canFitInventory(outputs: Inventory | undefined, placements: MachinePlacement[]): boolean {
    if (!outputs || Object.values(outputs).every((amount) => amount <= 0)) return true;

    const capacity = this.computeStorageSlotsCapacity(placements);
    if (capacity <= 0) return false;

    const occupied = new Set(
      Object.entries(this.inventory)
        .filter(([, amount]) => amount > 0)
        .map(([item]) => item),
    );
    Object.entries(outputs).forEach(([item, amount]) => {
      if (amount > 0) occupied.add(item);
    });
    return occupied.size <= capacity;
  }

  private canFitPlannedCraftOutputs(recipes: (typeof MANUAL_RECIPES)[number][], placements: MachinePlacement[]): boolean {
    const capacity = this.computeStorageSlotsCapacity(placements);
    if (capacity <= 0) return false;

    const simulated: Inventory = { ...this.inventory };
    for (const recipe of recipes) {
      Object.entries(recipe.inputs).forEach(([item, amount]) => {
        simulated[item] = Math.max(0, (simulated[item] ?? 0) - amount);
      });
      addInventory(simulated, recipe.outputs);
      if (Object.values(simulated).filter((amount) => amount > 0).length > capacity) return false;
    }
    return true;
  }

  private hasAvailable(cost: Inventory | undefined, placements: MachinePlacement[]): boolean {
    if (!cost) return true;

    return Object.entries(cost).every(([item, amount]) => this.availableItemCount(item, placements) >= amount);
  }

  private consume(cost: Inventory | undefined, placements: MachinePlacement[]): boolean {
    if (!this.hasAvailable(cost, placements)) return false;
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

  private availableInventory(placements: MachinePlacement[]): Inventory {
    return Object.fromEntries(Object.entries(this.inventory).map(([item]) => [item, this.availableItemCount(item, placements)]));
  }

  private availableItemCount(item: string, placements: MachinePlacement[]): number {
    if (!canAccessStoredItem(item, placements)) return 0;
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

function replaceInventory(target: Inventory, source: Inventory | undefined): void {
  Object.keys(target).forEach((item) => delete target[item]);
  addInventory(target, source);
}

function hasHatch(slots: SlotGrid | undefined, hatchType: HatchTypeId): boolean {
  if (!slots) return false;
  return Object.values(slots).some((edgeSlots) => edgeSlots.includes(hatchType));
}

function usesInternalContentBuffer(state: MachineRuntimeState, medium: 'item' | 'fluid'): boolean {
  return (medium === 'item' && state.machineId === 'storage') || (medium === 'fluid' && state.machineId === 'storage_tank');
}

function internalContentFillableAmount(state: MachineRuntimeState, medium: 'item' | 'fluid', content: string): number {
  if (!usesInternalContentBuffer(state, medium)) return 0;
  const entries = Object.entries(state.internalBuffer).filter(([, amount]) => amount > 0);
  if (!entries.some(([item]) => item === content) && entries.length >= STORAGE_CONTENT_TYPES) return 0;
  const capacity = medium === 'fluid' ? STORAGE_FLUID_CAPACITY : STORAGE_ITEM_CAPACITY;
  const stored = entries.reduce((total, [, amount]) => total + amount, 0);
  return Math.max(0, capacity - stored);
}

function internalCapacityForState(state: MachineRuntimeState): number {
  if (state.machineId === 'storage') return STORAGE_ITEM_CAPACITY;
  if (state.machineId === 'storage_tank') return STORAGE_FLUID_CAPACITY;
  if (state.machineId === 'battery_buffer') return BATTERY_BUFFER_CAPACITY;
  return 0;
}

function portSnapshotForState(state: MachineRuntimeState, hatch: HatchRuntimeState): HatchStateSnapshot {
  if ((state.machineId === 'storage' && (hatch.typeId === 'item_in' || hatch.typeId === 'item_out'))
    || (state.machineId === 'storage_tank' && (hatch.typeId === 'fluid_in' || hatch.typeId === 'fluid_out'))
    || (state.machineId === 'battery_buffer' && isEnergyHatch(hatch.typeId))) {
    return { ...hatch, stored: 0, capacity: 0, content: null };
  }
  return { ...hatch };
}

function recipeSnapshotForPlacement(placement: MachinePlacement, state: MachineRuntimeState, world: WorldLookup): MachineRecipeSnapshot | null {
  const euPerSecond = (machineId: MachinePlacement['machineId']) => Math.abs(MACHINES[machineId].power) * ENERGY_TICKS_PER_SECOND;
  if (placement.machineId === 'manual_generator') {
    return {
      name: 'Crank Power',
      interval: '1 second while cranked',
      inputs: [['Manual crank buffer', '1s']],
      outputs: [['EU', `${euPerSecond('manual_generator')}`]],
      note: `${state.workSeconds}s crank buffer remaining.`,
    };
  }

  if (placement.machineId === 'drill') {
    const deposit = world.depositByKey.get(hexKey(placement));
    const depositDef = deposit ? DEPOSITS[deposit.depositId] : null;
    if (!depositDef || depositDef.kind === 'fluid') return null;
    return {
      name: `Mine ${depositDef.name}`,
      interval: '1 second',
      inputs: [['EU', `${euPerSecond('drill')}`]],
      outputs: [[depositDef.item, '1']],
      note: `Uses the deposit under this machine.`
    };
  }

  if (placement.machineId === 'pump') {
    const fluid = pumpFluidForPlacement(placement, world);
    if (!fluid) return null;
    return {
      name: `Pump ${fluid}`,
      interval: '1 second',
      inputs: [['EU', `${euPerSecond('pump')}`]],
      outputs: [[fluid, `${PUMP_FLUID_PER_SECOND} mB`]],
      note: fluid === 'Oil' ? 'Requires an oil seep under the pump.' : 'Requires a water tile under the pump.',
    };
  }

  if (placement.machineId === 'turbine') {
    return {
      name: 'Steam Power',
      interval: '1 second',
      inputs: [['Water', `${STEAM_TURBINE_WATER_PER_SECOND} mB`], ['Coal', `1 per ${STEAM_TURBINE_COAL_SECONDS}s`]],
      outputs: [['EU', `${euPerSecond('turbine')}`]],
      note: `${state.workSeconds}s coal burn remaining.`,
    };
  }

  if (placement.machineId === 'storage') {
    return { name: 'Item Buffer', interval: 'continuous', inputs: [['Item pipe input', 'any accepted item']], outputs: [['Item pipe output', 'stored items']], note: `Stores up to ${STORAGE_CONTENT_TYPES} item types.` };
  }

  if (placement.machineId === 'storage_tank') {
    return { name: 'Fluid Buffer', interval: 'continuous', inputs: [['Fluid pipe input', 'any accepted fluid']], outputs: [['Fluid pipe output', 'stored fluids']], note: `Stores up to ${STORAGE_CONTENT_TYPES} fluid types.` };
  }

  if (placement.machineId === 'battery_buffer') {
    return { name: 'EU Buffer', interval: 'continuous', inputs: [['EU input', 'linked energy']], outputs: [['EU output', 'stored EU']], note: `Internal capacity ${BATTERY_BUFFER_CAPACITY} EU.` };
  }

  const recipeType = MACHINES[placement.machineId].recipeType;
  const recipes = recipeType ? MACHINE_RECIPES_BY_TYPE.get(recipeType) ?? [] : [];
  if (recipes.length > 0) {
    const recipe = (state.cachedRecipeId ? recipes.find((candidate) => candidate.id === state.cachedRecipeId) : undefined) ?? recipes[0];
    return recipeSnapshot(recipe, `${recipes.length} recipe${recipes.length === 1 ? '' : 's'} in ${recipeType} pool${state.cachedRecipeId === recipe.id ? '; cached selection' : ''}.`, euPerSecond(placement.machineId));
  }

  return null;
}

function recipeSnapshot(recipe: MachineRecipeDef, note: string, euPerSecond: number): MachineRecipeSnapshot {
  return {
    name: recipe.name,
    interval: `${recipe.seconds ?? 1} second${(recipe.seconds ?? 1) === 1 ? '' : 's'}`,
    inputs: [['EU', `${euPerSecond}`], ...recipeEntries(recipe.inputs)],
    outputs: recipeEntries(recipe.outputs),
    note,
  };
}

function recipeEntries(inventory: Inventory | undefined): [string, string][] {
  return Object.entries(inventory ?? {}).map(([content, amount]) => [content, formatRecipeAmount(content, amount)]);
}

function formatRecipeAmount(content: string, amount: number): string {
  if (content === 'EU') return `${amount}`;
  return contentMedium(content) === 'fluid' ? `${amount} mB` : `${amount}`;
}

function collectEndpointComponent(startKey: string, adjacency: Map<string, Set<string>>, visited: Set<string>): Set<string> {
  const component = new Set<string>();
  const queue = [startKey];
  visited.add(startKey);
  while (queue.length > 0) {
    const key = queue.shift();
    if (!key) break;
    component.add(key);
    adjacency.get(key)?.forEach((nextKey) => {
      if (visited.has(nextKey)) return;
      visited.add(nextKey);
      queue.push(nextKey);
    });
  }
  return component;
}

function hatchEndpointId(endpoint: EnergyLink['output']): string {
  return `${endpoint.key}:${endpoint.edgeId}:${endpoint.slotIndex}`;
}

function describeHatchEndpoint(endpoint: EnergyLink['output'], placement: MachinePlacement): string {
  return `${MACHINES[placement.machineId].name} ${endpoint.edgeId}/${endpoint.slotIndex + 1} (${endpoint.key})`;
}

function pumpFluidForPlacement(placement: MachinePlacement, world: WorldLookup): string | null {
  const key = hexKey(placement);
  const deposit = world.depositByKey.get(key);
  if (deposit?.depositId === 'oil') return 'Oil';
  const tile = world.tileByKey.get(key);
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

function usesBuiltInRecipeRunner(machineId: MachinePlacement['machineId']): boolean {
  return machineId === 'manual_generator'
    || machineId === 'drill'
    || machineId === 'pump'
    || machineId === 'turbine'
    || machineId === 'storage'
    || machineId === 'storage_tank'
    || machineId === 'battery_buffer';
}

function hasActiveStorageController(placements: MachinePlacement[]): boolean {
  return placements.some((placement) => placement.machineId === 'controller' || placement.machineId === 'netctrl');
}

function canAccessStoredItem(item: string, placements: MachinePlacement[]): boolean {
  return hasActiveStorageController(placements) || item === STARTER_CONTROLLER_ITEM;
}

function edgeOrder(edgeId: EdgeId): number {
  return EDGES.findIndex((edge) => edge.id === edgeId);
}

function sortHatches<T extends { edgeId: EdgeId; slotIndex: number }>(hatches: T[]): T[] {
  return hatches.sort((a, b) => edgeOrder(a.edgeId) - edgeOrder(b.edgeId) || a.slotIndex - b.slotIndex);
}
