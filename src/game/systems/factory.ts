import { countHatches, type Inventory, MACHINE_RECIPES, MANUAL_RECIPES, type MachineId, type MachinePlacement, MACHINES, resolveTier, type SlotGrid } from '../data';
import { hexKey } from '../hex';

export interface ManualCraftJob {
  id: number;
  recipeId: string;
  name: string;
  remainingSeconds: number;
  totalSeconds: number;
  waiting: boolean;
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
  powerStored: number;
  powerCapacity: number;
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

export interface FactoryStepResult {
  events: string[];
  running: number;
}

const RECIPES_BY_MACHINE = new Map<MachineId, (typeof MACHINE_RECIPES)[number][]>();
MACHINE_RECIPES.forEach((recipe) => {
  const recipes = RECIPES_BY_MACHINE.get(recipe.machineId) ?? [];
  recipes.push(recipe);
  RECIPES_BY_MACHINE.set(recipe.machineId, recipes);
});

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
  direct: boolean;
}

export class FactorySimulation {
  private tick = 0;
  private powerStored = 0;
  private powerCapacity = 0;
  private runningLastTick = 0;
  private manualGeneratorSeconds = 0;
  private nextCraftJobId = 1;
  private readonly manualCraftQueue: QueuedManualCraftJob[] = [];
  private readonly inventory: Inventory = {
    'Mesh Controller': 1,
  };

  step(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>): FactoryStepResult {
    this.tick += 1;
    this.powerCapacity = this.computePowerCapacity(placements);
    this.powerStored = Math.min(this.powerStored, this.powerCapacity);
    this.runningLastTick = 0;

    const events: string[] = [];

    if (this.manualGeneratorSeconds > 0) {
      this.manualGeneratorSeconds -= 1;
      this.powerStored = Math.min(this.powerCapacity, this.powerStored + 32);
      events.push('Manual generator produced 32 EU/t.');
    }

    const craftEvent = this.processManualCrafting();
    if (craftEvent) events.push(craftEvent);

    placements.filter((placement) => placement.machineId === 'turbine').forEach((placement) => {
      if (this.consume({ Steam: 1 }) || this.consume({ Water: 1 })) {
        const generated = Math.abs(MACHINES[placement.machineId].power);
        this.powerStored = Math.min(this.powerCapacity, this.powerStored + generated);
        this.runningLastTick += 1;
        events.push(`Turbine generated ${generated} EU.`);
      }
    });

    placements.filter((placement) => MACHINES[placement.machineId].power >= 0).forEach((placement) => {
      const result = this.runMachine(placement, slotsByKey.get(hexKey(placement)));
      if (result) events.push(result);
    });

    return { events: events.slice(0, 4), running: this.runningLastTick };
  }

  mineItem(item: string, amount = 1): void {
    this.produce({ [item]: amount });
  }

  getInventoryCount(item: string): number {
    return this.inventory[item] ?? 0;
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
    if ((this.inventory[item] ?? 0) > 0) return true;
    return this.computeStorageSlotsUsed() < this.computeStorageSlotsCapacity(placements);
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

    plan.recipes.forEach((plannedRecipe) => {
      this.manualCraftQueue.push({
        id: this.nextCraftJobId,
        recipeId: plannedRecipe.id,
        name: plannedRecipe.name,
        remainingSeconds: plannedRecipe.seconds,
        totalSeconds: plannedRecipe.seconds,
        waiting: false,
        inputs: plannedRecipe.inputs,
        outputs: plannedRecipe.outputs,
        started: false,
      });
      this.nextCraftJobId += 1;
    });

    if (plan.recipes.length === 1) return `Queued ${recipe.name}.`;
    return `Queued ${recipe.name} with ${plan.recipes.length - 1} prerequisite crafts.`;
  }

  crankManualGenerator(): string {
    this.manualGeneratorSeconds += 10;
    return 'Manual generator cranked: 32 EU/t for 10 seconds.';
  }

  getSnapshot(placements: MachinePlacement[]): FactorySnapshot {
    const meshChannelsCapacity = this.computeMeshChannelsCapacity(placements);
    const meshChannelsUsed = meshChannelsCapacity === 0 ? 0 : Math.min(this.computeMeshChannelsUsed(placements), meshChannelsCapacity);
    const storageSlotsCapacity = this.computeStorageSlotsCapacity(placements);

    return {
      tick: this.tick,
      inventory: Object.entries(this.inventory)
        .filter(([, value]) => value > 0)
        .sort(([a], [b]) => a.localeCompare(b)),
      powerStored: this.powerStored,
      powerCapacity: this.powerCapacity,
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
        waiting: !job.started && !this.has(job.inputs),
      })),
      manualCraftPlans: this.describeManualCraftPlans(),
      activeNetworkName: storageSlotsCapacity > 0 ? 'Network 1' : 'No storage network',
      manualGeneratorSeconds: this.manualGeneratorSeconds,
      objectiveComplete: (this.inventory['Low-Level Circuit'] ?? 0) > 0,
    };
  }

  private processManualCrafting(): string | null {
    const job = this.manualCraftQueue[0];
    if (!job) return null;

    if (!job.started) {
      if (!this.consume(job.inputs)) {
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

    const available = { ...this.inventory };
    const recipes: (typeof MANUAL_RECIPES)[number][] = [];
    const stack = new Set<string>();
    const direct = this.has(recipe.inputs);

    if (!this.planManualRecipe(recipe, available, recipes, stack)) return null;
    return { recipes, direct };
  }

  private planManualRecipe(
    recipe: (typeof MANUAL_RECIPES)[number],
    available: Inventory,
    recipes: (typeof MANUAL_RECIPES)[number][],
    stack: Set<string>,
  ): boolean {
    if (stack.has(recipe.id)) return false;
    stack.add(recipe.id);

    for (const [item, amount] of Object.entries(recipe.inputs)) {
      if (!this.planManualItem(item, amount, available, recipes, stack)) {
        stack.delete(recipe.id);
        return false;
      }
    }

    recipes.push(recipe);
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
      if (!this.planManualRecipe(producer, available, recipes, stack)) return false;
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
      .map(([item, amount]) => [item, Math.max(0, amount - (this.inventory[item] ?? 0))] as [string, number])
      .filter(([, amount]) => amount > 0);
  }

  private runMachine(placement: MachinePlacement, slots: SlotGrid | undefined): string | null {
    const machine = MACHINES[placement.machineId];
    const recipes = RECIPES_BY_MACHINE.get(placement.machineId);
    if (!recipes || recipes.length === 0) return null;

    const tier = resolveTier(slots);
    if (machine.power > 0 && tier === 0) return null;

    for (const recipe of recipes) {
      const result = this.runMachineRecipe(machine.power, recipe, slots);
      if (result) return result;
    }

    return null;
  }

  private runMachineRecipe(power: number, recipe: (typeof MACHINE_RECIPES)[number], slots: SlotGrid | undefined): string | null {
    const parallel = Math.min(3, countHatches(slots, 'parallel'));
    const cycles = 1 + parallel;
    let ranCycles = 0;

    for (let cycle = 0; cycle < cycles; cycle += 1) {
      const powerCost = Math.max(0, power);
      if (powerCost > this.powerStored) break;
      if (!this.has(recipe.inputs)) break;

      this.powerStored -= powerCost;
      this.consume(recipe.inputs);
      this.produce(recipe.outputs);
      ranCycles += 1;
    }

    if (ranCycles === 0) return null;

    this.runningLastTick += 1;
    return ranCycles > 1 ? `${recipe.message} x${ranCycles}` : recipe.message;
  }

  private computePowerCapacity(placements: MachinePlacement[]): number {
    const controllers = placements.filter((placement) => placement.machineId === 'controller' || placement.machineId === 'netctrl').length;
    if (controllers === 0) return 0;

    const crates = placements.filter((placement) => placement.machineId === 'storage').length;
    const expanders = placements.filter((placement) => placement.machineId === 'netcap').length;
    return 2400 + crates * 400 + expanders * 800;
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
    const controllers = placements.filter((placement) => placement.machineId === 'controller' || placement.machineId === 'netctrl').length;
    if (controllers === 0) return 0;

    const crates = placements.filter((placement) => placement.machineId === 'storage').length;
    const expanders = placements.filter((placement) => placement.machineId === 'netcap').length;
    return 32 + crates * 24 + expanders * 16;
  }

  private has(cost: Inventory | undefined): boolean {
    if (!cost) return true;

    return Object.entries(cost).every(([item, amount]) => (this.inventory[item] ?? 0) >= amount);
  }

  private consume(cost: Inventory | undefined): boolean {
    if (!this.has(cost)) return false;
    if (!cost) return true;

    Object.entries(cost).forEach(([item, amount]) => {
      this.inventory[item] = Math.max(0, (this.inventory[item] ?? 0) - amount);
    });

    return true;
  }

  private produce(outputs: Inventory | undefined): void {
    if (!outputs) return;

    Object.entries(outputs).forEach(([item, amount]) => {
      this.inventory[item] = (this.inventory[item] ?? 0) + amount;
    });
  }
}
