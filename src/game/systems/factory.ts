import { countHatches, type Inventory, MANUAL_RECIPES, type MachineId, type MachinePlacement, MACHINES, resolveTier, type SlotGrid } from '../data';
import { hexKey } from '../hex';

interface Recipe {
  inputs?: Inventory;
  outputs?: Inventory;
  message: string;
}

export interface ManualCraftJob {
  id: number;
  recipeId: string;
  name: string;
  remainingSeconds: number;
  totalSeconds: number;
}

export interface FactorySnapshot {
  tick: number;
  inventory: [string, number][];
  powerStored: number;
  powerCapacity: number;
  runningLastTick: number;
  meshChannelsUsed: number;
  meshChannelsCapacity: number;
  manualCraftQueue: ManualCraftJob[];
  activeNetworkName: string;
  manualGeneratorSeconds: number;
  objectiveComplete: boolean;
}

export interface FactoryStepResult {
  events: string[];
  running: number;
}

const RECIPES: Partial<Record<MachineId, Recipe>> = {
  drill: { outputs: { 'Iron Ore': 2 }, message: 'Drill mined iron ore.' },
  excavator: { outputs: { 'Mixed Ore': 3 }, message: 'Excavator stripped mixed ore.' },
  pump: { outputs: { Water: 2 }, message: 'Pump filled water buffers.' },
  macerator: { inputs: { 'Iron Ore': 1 }, outputs: { 'Iron Dust': 2 }, message: 'Macerator doubled ore yield.' },
  orewasher: { inputs: { 'Mixed Ore': 1, Water: 1 }, outputs: { 'Clean Ore': 2 }, message: 'Ore washer cleaned mixed ore.' },
  smelter: { inputs: { 'Iron Dust': 1, Coal: 1 }, outputs: { 'Iron Ingot': 1, Slag: 1 }, message: 'Arc smelter produced ingots.' },
  rolling: { inputs: { 'Iron Ingot': 1 }, outputs: { Plate: 2 }, message: 'Rolling mill pressed plates.' },
  bender: { inputs: { 'Iron Ingot': 1 }, outputs: { Plate: 1 }, message: 'Bender formed a plate.' },
  assembler: { inputs: { Plate: 2, 'Copper Wire': 1 }, outputs: { Circuit: 1 }, message: 'Assembler completed a circuit.' },
  centrifuge: { inputs: { 'Crude Oil': 1 }, outputs: { Diesel: 1, Tar: 1 }, message: 'Centrifuge split crude oil.' },
  reactor: { inputs: { Water: 1, Sulfur: 1 }, outputs: { Acid: 1 }, message: 'Chem reactor mixed acid.' },
  storage: { outputs: {}, message: 'Storage indexed inventory.' },
  controller: { outputs: {}, message: 'Mesh controller routed channels.' },
  netctrl: { outputs: {}, message: 'Storage controller rebuilt indexes.' },
  netcap: { outputs: {}, message: 'Capacity expander added channels.' },
};

export class FactorySimulation {
  private tick = 0;
  private powerStored = 0;
  private powerCapacity = 0;
  private runningLastTick = 0;
  private manualGeneratorSeconds = 0;
  private nextCraftJobId = 1;
  private readonly manualCraftQueue: ManualCraftJob[] = [];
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

  startManualRecipe(recipeId: string): string {
    const recipe = MANUAL_RECIPES.find((entry) => entry.id === recipeId);
    if (!recipe) return 'Unknown manual recipe.';
    if (!this.consume(recipe.inputs)) return `Missing ingredients for ${recipe.name}.`;

    this.manualCraftQueue.push({
      id: this.nextCraftJobId,
      recipeId: recipe.id,
      name: recipe.name,
      remainingSeconds: recipe.seconds,
      totalSeconds: recipe.seconds,
    });
    this.nextCraftJobId += 1;
    return `Queued ${recipe.name}.`;
  }

  crankManualGenerator(): string {
    this.manualGeneratorSeconds += 10;
    return 'Manual generator cranked: 32 EU/t for 10 seconds.';
  }

  getSnapshot(placements: MachinePlacement[]): FactorySnapshot {
    const networkNodes = placements.filter((placement) => MACHINES[placement.machineId].family === 'network').length;

    return {
      tick: this.tick,
      inventory: Object.entries(this.inventory)
        .filter(([, value]) => value > 0)
        .sort(([a], [b]) => a.localeCompare(b)),
      powerStored: this.powerStored,
      powerCapacity: this.powerCapacity,
      runningLastTick: this.runningLastTick,
      meshChannelsUsed: Math.min(networkNodes * 5 + 7, networkNodes * 8 + 8),
      meshChannelsCapacity: networkNodes * 8 + 8,
      manualCraftQueue: this.manualCraftQueue.map((job) => ({ ...job })),
      activeNetworkName: networkNodes > 0 ? 'Network 1' : 'Controller not placed',
      manualGeneratorSeconds: this.manualGeneratorSeconds,
      objectiveComplete: (this.inventory['Low-Level Circuit'] ?? 0) > 0,
    };
  }

  private processManualCrafting(): string | null {
    const job = this.manualCraftQueue[0];
    if (!job) return null;

    job.remainingSeconds -= 1;
    if (job.remainingSeconds > 0) return null;

    const recipe = MANUAL_RECIPES.find((entry) => entry.id === job.recipeId);
    this.manualCraftQueue.shift();
    if (!recipe) return null;

    this.produce(recipe.outputs);
    return `Completed ${recipe.name}.`;
  }

  private runMachine(placement: MachinePlacement, slots: SlotGrid | undefined): string | null {
    const machine = MACHINES[placement.machineId];
    const recipe = RECIPES[placement.machineId];
    if (!recipe) return null;

    const tier = resolveTier(slots);
    if (machine.power > 0 && tier === 0) return null;

    const parallel = Math.min(3, countHatches(slots, 'parallel'));
    const cycles = 1 + parallel;
    let ranCycles = 0;

    for (let cycle = 0; cycle < cycles; cycle += 1) {
      const powerCost = Math.max(0, machine.power);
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
