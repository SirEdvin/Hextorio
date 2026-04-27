import { DEPOSIT_BY_KEY, DEPOSITS, EDGE_DIRECTIONS, ENERGY_TICKS_PER_SECOND, generatorBatteryCapacity, type CableGrid, type EdgeId, type HatchTypeId, type Inventory, MANUAL_RECIPES, type MachinePlacement, MACHINES, OPPOSITE_EDGE, type SlotGrid } from '../data';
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
  itemBuffer?: MachineItemBuffer;
}

export interface MachineItemBuffer {
  item: string | null;
  amount: number;
  capacity: number;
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
  energyStored: number;
  energyCapacity: number;
  workSeconds: number;
  active: boolean;
  status: string;
  itemBuffer?: MachineItemBuffer;
}

const MAX_MANUAL_GENERATOR_SECONDS = 60;
const DRILL_BUFFER_CAPACITY = 100;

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
    'LV Energy Output Hatch': 1,
    'LV Energy Input Hatch': 1,
    'LV Energy Cable': 1,
  };

  step(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>, cablesByKey: Map<string, CableGrid>): FactoryStepResult {
    this.tick += 1;
    this.syncMachineStates(placements);
    this.runningLastTick = 0;

    const events: string[] = [];
    this.machineStates.forEach((state) => {
      state.active = false;
      state.status = 'Idle';
    });

    placements.filter((placement) => placement.machineId === 'manual_generator').forEach((placement) => {
      const state = this.ensureMachineState(placement);
      if (state.workSeconds <= 0) return;

      state.workSeconds -= 1;
      const generated = Math.abs(MACHINES.manual_generator.power) * ENERGY_TICKS_PER_SECOND;
      state.energyStored = Math.min(state.energyCapacity, state.energyStored + generated);
      state.active = true;
      state.status = `Generated ${generated} EU.`;
      events.push(`Manual generator produced ${generated} EU.`);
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
    const buffer = state?.itemBuffer;
    if (!buffer || !buffer.item || buffer.amount <= 0) return 'Machine output buffer is empty.';

    const amount = buffer.amount;
    const item = buffer.item;
    this.produce({ [item]: amount });
    buffer.item = null;
    buffer.amount = 0;
    state.status = `Collected ${amount} ${item}.`;
    return `Collected ${amount} ${item}.`;
  }

  getMachineState(placement: MachinePlacement): MachineStateSnapshot {
    return this.snapshotMachineState(this.ensureMachineState(placement));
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

  getSnapshot(placements: MachinePlacement[]): FactorySnapshot {
    this.syncMachineStates(placements);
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
      machineStates: Object.fromEntries(placements.map((placement) => [hexKey(placement), this.snapshotMachineState(this.ensureMachineState(placement))])),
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
    const state = this.ensureMachineState(placement);
    const buffer = state.itemBuffer;
    if (!buffer) return null;

    if (!hasHatch(slots, 'energy_in')) {
      state.status = 'Needs an installed energy input hatch.';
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

    if (buffer.item && buffer.item !== depositDef.item) {
      state.status = `Output buffer already contains ${buffer.item}.`;
      return null;
    }

    if (buffer.amount >= buffer.capacity) {
      state.status = 'Output buffer full.';
      return null;
    }

    const powerCost = MACHINES.drill.power * ENERGY_TICKS_PER_SECOND;
    if (state.energyStored < powerCost) {
      state.status = 'Waiting for local EU.';
      return null;
    }

    state.energyStored -= powerCost;
    buffer.item = depositDef.item;
    buffer.amount = Math.min(buffer.capacity, buffer.amount + 1);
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
      const sourceState = this.ensureMachineState(placement);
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

        const targetState = this.ensureMachineState(targetPlacement);
        const transfer = Math.min(
          32 * ENERGY_TICKS_PER_SECOND,
          sourceState.energyStored,
          Math.max(0, targetState.energyCapacity - targetState.energyStored),
        );
        if (transfer <= 0) return;

        sourceState.energyStored -= transfer;
        targetState.energyStored += transfer;
        sourceState.active = true;
        targetState.status = `Received ${transfer} EU.`;
        events.push(`Transferred ${transfer} EU to ${MACHINES[targetPlacement.machineId].name}.`);
      });
    });
  }

  private syncMachineStates(placements: MachinePlacement[]): void {
    const activeKeys = new Set(placements.map((placement) => hexKey(placement)));
    [...this.machineStates.keys()].forEach((key) => {
      if (!activeKeys.has(key)) this.machineStates.delete(key);
    });
    placements.forEach((placement) => this.ensureMachineState(placement));
  }

  private ensureMachineState(placement: MachinePlacement): MachineRuntimeState {
    const key = hexKey(placement);
    const existing = this.machineStates.get(key);
    if (existing) return existing;

    const machine = MACHINES[placement.machineId];
    const state: MachineRuntimeState = {
      energyStored: 0,
      energyCapacity: machine.power < 0 ? generatorBatteryCapacity(machine.power) : Math.max(machine.power * ENERGY_TICKS_PER_SECOND, 0),
      workSeconds: 0,
      active: false,
      status: 'Idle',
      itemBuffer: placement.machineId === 'drill' ? { item: null, amount: 0, capacity: DRILL_BUFFER_CAPACITY } : undefined,
    };
    this.machineStates.set(key, state);
    return state;
  }

  private snapshotMachineState(state: MachineRuntimeState): MachineStateSnapshot {
    return {
      energyStored: state.energyStored,
      energyCapacity: state.energyCapacity,
      workSeconds: state.workSeconds,
      active: state.active,
      status: state.status,
      itemBuffer: state.itemBuffer ? { ...state.itemBuffer } : undefined,
    };
  }

  private updatePowerTotals(): void {
    let stored = 0;
    let capacity = 0;
    this.machineStates.forEach((state) => {
      stored += state.energyStored;
      capacity += state.energyCapacity;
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
