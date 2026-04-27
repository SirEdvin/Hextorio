import { countHatches, DEPOSITS, DEPOSIT_PLACEMENTS, type MachineId, type MachinePlacement, MACHINES, resolveTier, type SlotGrid } from '../data';
import { hexKey } from '../hex';

type Inventory = Record<string, number>;

interface Recipe {
  inputs?: Inventory;
  outputs?: Inventory;
  message: string;
}

export interface FactorySnapshot {
  tick: number;
  inventory: [string, number][];
  powerStored: number;
  powerCapacity: number;
  runningLastTick: number;
  meshChannelsUsed: number;
  meshChannelsCapacity: number;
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
  private powerStored = 1400;
  private powerCapacity = 2400;
  private runningLastTick = 0;
  private readonly inventory: Inventory = {
    'Iron Ore': 8,
    'Iron Dust': 2,
    Coal: 16,
    'Iron Ingot': 6,
    Plate: 4,
    'Copper Wire': 8,
    Water: 12,
    Sulfur: 5,
    'Crude Oil': 6,
    Steam: 8,
  };

  step(placements: MachinePlacement[], slotsByKey: Map<string, SlotGrid>): FactoryStepResult {
    this.tick += 1;
    this.powerCapacity = this.computePowerCapacity(placements);
    this.powerStored = Math.min(this.powerStored, this.powerCapacity);
    this.runningLastTick = 0;

    const events: string[] = [];

    placements.filter((placement) => MACHINES[placement.machineId].power < 0).forEach((placement) => {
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

    this.addDepositTrickle();

    return { events: events.slice(0, 4), running: this.runningLastTick };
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
    };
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
    const crates = placements.filter((placement) => placement.machineId === 'storage').length;
    const expanders = placements.filter((placement) => placement.machineId === 'netcap').length;
    return 2400 + crates * 400 + expanders * 800;
  }

  private addDepositTrickle(): void {
    if (this.tick % 6 !== 0) return;

    const richestDeposit = [...DEPOSIT_PLACEMENTS].sort((a, b) => b.richness - a.richness)[0];
    if (!richestDeposit) return;

    const item = DEPOSITS[richestDeposit.depositId].item;
    this.inventory[item] = (this.inventory[item] ?? 0) + 1;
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
