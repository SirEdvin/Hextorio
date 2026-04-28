import type { AxialCoord } from './hex';
import manualRecipeData from './content/manualRecipes.json';
import machineRecipeData from './content/machineRecipes.json';
import materialData from './content/materials.json';
import { createWorld } from './worldGenerator';

export type MachineFamily = 'extraction' | 'processing' | 'fluid' | 'network' | 'logistics' | 'power';
export type TerrainId = 'grass' | 'dirt' | 'sand' | 'rock' | 'water' | 'shore' | 'baked';
export type DepositId = 'iron' | 'coal' | 'gold' | 'copper' | 'nickel' | 'tin' | 'zinc' | 'aluminum' | 'salt' | 'quartz' | 'diamond' | 'apatite' | 'oil';
export type EdgeId = 'N' | 'NE' | 'SE' | 'S' | 'SW' | 'NW';
export type HatchTypeId = 'item_in' | 'item_out' | 'fluid_in' | 'fluid_out' | 'me_link' | 'me_pattern' | 'energy_in' | 'energy_out' | 'parallel' | 'upgrade' | 'empty';
export type MachineId = 'manual_generator' | 'smelter' | 'macerator' | 'assembler' | 'centrifuge' | 'distiller' | 'solidifier' | 'reactor' | 'bender' | 'rolling' | 'orewasher' | 'drill' | 'excavator' | 'pump' | 'controller' | 'netctrl' | 'netcap' | 'storage' | 'storage_tank' | 'battery_buffer' | 'turbine';
export type MachineRecipeType = 'manual_generator' | 'steam_turbine' | 'smelter' | 'macerator' | 'assembler' | 'centrifuge' | 'distiller' | 'solidifier' | 'reactor' | 'bender' | 'rolling' | 'orewasher' | 'drill' | 'excavator' | 'pump';

export interface HatchTypeDef {
  id: HatchTypeId;
  name: string;
  short: string;
  color: number;
  direction: 'in' | 'out' | 'io' | 'mod' | '';
  group: string;
  description: string;
}

export interface HatchLibraryEntry {
  typeId: HatchTypeId;
  tier: string;
  rate: string;
}

export interface TerrainDef {
  id: TerrainId;
  name: string;
  base: number;
  edge: number;
  accent: number;
}

export interface DepositDef {
  id: DepositId;
  name: string;
  kind: 'ore' | 'crystal' | 'fluid';
  color: number;
  vein: number;
  spec: number;
  item: string;
}

export interface MapTile extends AxialCoord {
  terrain: TerrainId;
}

export interface DepositPlacement extends AxialCoord {
  depositId: DepositId;
  richness: 1 | 2 | 3;
}

export interface MachineDef {
  id: MachineId;
  name: string;
  power: number;
  family: MachineFamily;
  recipeType?: MachineRecipeType;
  description: string;
}

export interface MachinePlacement extends AxialCoord {
  machineId: MachineId;
}

export interface HatchLinkEndpoint {
  key: string;
  edgeId: EdgeId;
  slotIndex: number;
}

export interface EnergyLink {
  output: HatchLinkEndpoint;
  input: HatchLinkEndpoint;
}

export interface PipeLink extends EnergyLink {
  pipeItem: string;
}

export type SlotGrid = Record<EdgeId, HatchTypeId[]>;
export type Inventory = Record<string, number>;
export type RecipeCategory = 'Material' | 'Component' | 'Machine' | 'Logistics' | 'Objective';
export type MaterialForm = 'raw' | 'ore' | 'dust' | 'ingot' | 'plate' | 'rod' | 'screw' | 'wire' | 'pipe' | 'item_pipe' | 'fluid_pipe' | 'polished';

export interface PipeStats {
  medium: 'item' | 'fluid';
  rate: number;
  unit: string;
  networkKey: string;
}

export interface MaterialSetDef {
  kind: 'material-set';
  id: string;
  name: string;
  short: string;
  type: 'metal' | 'crystal';
  tier: number;
  forms: MaterialForm[];
  tags?: string[];
}

export interface MaterialDef {
  id: string;
  name: string;
  short: string;
  type: string;
  tier: number;
  base?: string;
  tags?: string[];
  pipe?: PipeStats;
}

export interface ManualRecipeDef {
  id: string;
  name: string;
  tier: 0;
  seconds: number;
  category: RecipeCategory;
  inputs: Inventory;
  outputs: Inventory;
}

export interface MachineRecipeDef {
  id: string;
  name: string;
  recipeType: MachineRecipeType;
  seconds?: number;
  inputs?: Inventory;
  outputs?: Inventory;
  message: string;
}

type MaterialSourceDef = MaterialDef | MaterialSetDef;

const FORM_SHORT: Record<MaterialForm, string> = {
  raw: '',
  ore: 'O',
  dust: 'D',
  ingot: 'I',
  plate: 'P',
  rod: 'R',
  screw: 'S',
  wire: 'W',
  pipe: 'PI',
  item_pipe: 'IP',
  fluid_pipe: 'FP',
  polished: 'P',
};

const PIPE_RATES: Record<string, { item: number; fluid: number }> = {
  iron: { item: 8, fluid: 120 },
  copper: { item: 16, fluid: 240 },
  tin: { item: 12, fluid: 160 },
  bronze: { item: 24, fluid: 360 },
  gold: { item: 36, fluid: 480 },
  nickel: { item: 28, fluid: 420 },
  zinc: { item: 20, fluid: 300 },
  aluminum: { item: 44, fluid: 640 },
};

export const ENERGY_TICKS_PER_SECOND = 40;
export const GENERATOR_BATTERY_SECONDS = 30;

const MATERIAL_DEFINITIONS = materialData as unknown as MaterialSourceDef[];
const MATERIAL_SETS = MATERIAL_DEFINITIONS.filter(isMaterialSet);

export const MATERIALS = expandMaterials(MATERIAL_DEFINITIONS);
export const MATERIAL_BY_NAME = Object.fromEntries(MATERIALS.map((material) => [material.name, material])) as Record<string, MaterialDef>;
export const MANUAL_RECIPES = mergeRecipes(generateManualMaterialRecipes(MATERIAL_SETS), manualRecipeData as unknown as ManualRecipeDef[]);
export const MACHINE_RECIPES = mergeRecipes(generateMachineMaterialRecipes(MATERIAL_SETS), machineRecipeData as unknown as MachineRecipeDef[]);

function isMaterialSet(definition: MaterialSourceDef): definition is MaterialSetDef {
  return (definition as MaterialSetDef).kind === 'material-set';
}

function expandMaterials(definitions: MaterialSourceDef[]): MaterialDef[] {
  return definitions.flatMap((definition) => {
    if (!isMaterialSet(definition)) return [definition];
    return definition.forms.map((form) => materialForForm(definition, form));
  });
}

function materialForForm(set: MaterialSetDef, form: MaterialForm): MaterialDef {
  return {
    id: form === 'raw' ? set.id : `${set.id}_${form}`,
    name: materialName(set, form),
    short: `${set.short}${FORM_SHORT[form]}`,
    type: form === 'raw' ? set.type : form === 'polished' ? 'component' : form,
    tier: set.tier,
    base: set.id,
    tags: set.tags,
    pipe: pipeStats(set, form),
  };
}

function materialName(set: MaterialSetDef, form: MaterialForm): string {
  if (form === 'raw') return set.name;
  if (form === 'polished') return `Polished ${set.name}`;
  if (form === 'item_pipe') return `${set.name} Item Pipe`;
  if (form === 'fluid_pipe') return `${set.name} Fluid Pipe`;
  return `${set.name} ${titleCase(form)}`;
}

function pipeStats(set: MaterialSetDef, form: MaterialForm): PipeStats | undefined {
  if (form !== 'item_pipe' && form !== 'fluid_pipe') return undefined;

  const rates = PIPE_RATES[set.id] ?? { item: 10 + set.tier * 8, fluid: 160 + set.tier * 120 };
  const medium = form === 'item_pipe' ? 'item' : 'fluid';
  return {
    medium,
    rate: rates[medium],
    unit: medium === 'item' ? 'items/s' : 'mB/s',
    networkKey: `${set.id}:${medium}`,
  };
}

function generateManualMaterialRecipes(sets: MaterialSetDef[]): ManualRecipeDef[] {
  return sets.flatMap((set) => {
    if (set.tier > 0) return [];
    if (set.type === 'metal') return generateManualMetalRecipes(set);
    return generateManualCrystalRecipes(set);
  });
}

function generateManualMetalRecipes(set: MaterialSetDef): ManualRecipeDef[] {
  const recipes: ManualRecipeDef[] = [];

  if (hasForms(set, 'ore', 'ingot')) {
    recipes.push(manualRecipe(`${set.id}_manual_smelting`, `Smelt ${set.name} Ingot`, 'Material', 4, materialName(set, 'ore'), 1, materialName(set, 'ingot'), 1));
  }

  if (hasForms(set, 'ingot', 'plate')) {
    recipes.push(manualRecipe(`${set.id}_manual_plate`, `Hammer ${set.name} Plate`, 'Material', 5, materialName(set, 'ingot'), 1, materialName(set, 'plate'), 1));
  }

  if (hasForms(set, 'ingot', 'rod')) {
    recipes.push(manualRecipe(`${set.id}_manual_rod`, `File ${set.name} Rod`, 'Component', 4, materialName(set, 'ingot'), 1, materialName(set, 'rod'), 2));
  }

  if (hasForms(set, 'rod', 'screw')) {
    recipes.push(manualRecipe(`${set.id}_manual_screw`, `Cut ${set.name} Screws`, 'Component', 3, materialName(set, 'rod'), 1, materialName(set, 'screw'), 4));
  }

  if (hasForms(set, 'plate', 'wire')) {
    recipes.push(manualRecipe(`${set.id}_manual_wire`, `Draw ${set.name} Wire`, 'Component', 5, materialName(set, 'plate'), 1, materialName(set, 'wire'), 2));
  }

  if (hasForms(set, 'plate', 'pipe')) {
    recipes.push(manualRecipe(`${set.id}_manual_pipe`, `Bend ${set.name} Pipe`, 'Component', 5, materialName(set, 'plate'), 2, materialName(set, 'pipe'), 1));
  }

  if (hasForms(set, 'plate', 'rod', 'item_pipe')) {
    recipes.push(manualRecipeMulti(`${set.id}_manual_item_pipe`, `Assemble ${set.name} Item Pipes`, 'Logistics', 5, { [materialName(set, 'plate')]: 1, [materialName(set, 'rod')]: 1 }, { [materialName(set, 'item_pipe')]: 2 }));
  }

  if (hasForms(set, 'pipe', 'plate', 'fluid_pipe')) {
    recipes.push(manualRecipeMulti(`${set.id}_manual_fluid_pipe`, `Assemble ${set.name} Fluid Pipes`, 'Logistics', 5, { [materialName(set, 'pipe')]: 1, [materialName(set, 'plate')]: 1 }, { [materialName(set, 'fluid_pipe')]: 2 }));
  }

  return recipes;
}

function generateManualCrystalRecipes(set: MaterialSetDef): ManualRecipeDef[] {
  if (!hasForms(set, 'raw', 'polished')) return [];
  return [manualRecipe(`${set.id}_manual_polished`, `Polish ${set.name}`, 'Component', 6, materialName(set, 'raw'), 1, materialName(set, 'polished'), 1)];
}

function generateMachineMaterialRecipes(sets: MaterialSetDef[]): MachineRecipeDef[] {
  return sets.flatMap((set) => {
    if (set.type === 'metal') return generateMachineMetalRecipes(set);
    return generateMachineCrystalRecipes(set);
  });
}

function generateMachineMetalRecipes(set: MaterialSetDef): MachineRecipeDef[] {
  const recipes: MachineRecipeDef[] = [];

  if (hasForms(set, 'ore', 'dust')) {
    recipes.push(machineRecipe(`${set.id}_macerate_ore`, 'macerator', materialName(set, 'ore'), 1, materialName(set, 'dust'), 2, `Macerator ground ${set.name.toLowerCase()} ore.`));
  }

  if (hasForms(set, 'dust', 'ingot')) {
    recipes.push(machineRecipe(`${set.id}_smelt_dust`, 'smelter', materialName(set, 'dust'), 1, materialName(set, 'ingot'), 1, `Smelter cast ${set.name.toLowerCase()} ingots.`));
  }

  if (hasForms(set, 'ore', 'ingot')) {
    recipes.push(machineRecipe(`${set.id}_smelt_ore`, 'smelter', materialName(set, 'ore'), 1, materialName(set, 'ingot'), 1, `Smelter reduced ${set.name.toLowerCase()} ore.`));
  }

  if (hasForms(set, 'ingot', 'plate')) {
    recipes.push(machineRecipe(`${set.id}_bend_plate`, 'bender', materialName(set, 'ingot'), 1, materialName(set, 'plate'), 1, `Bender formed ${set.name.toLowerCase()} plates.`));
    recipes.push(machineRecipe(`${set.id}_roll_plate`, 'rolling', materialName(set, 'ingot'), 1, materialName(set, 'plate'), 2, `Rolling mill pressed ${set.name.toLowerCase()} plates.`));
  }

  return recipes;
}

function generateMachineCrystalRecipes(set: MaterialSetDef): MachineRecipeDef[] {
  if (!hasForms(set, 'raw', 'dust')) return [];
  return [machineRecipe(`${set.id}_macerate_crystal`, 'macerator', materialName(set, 'raw'), 1, materialName(set, 'dust'), 1, `Macerator powdered ${set.name.toLowerCase()}.`)];
}

function manualRecipe(
  id: string,
  name: string,
  category: RecipeCategory,
  seconds: number,
  input: string,
  inputAmount: number,
  output: string,
  outputAmount: number,
): ManualRecipeDef {
  return { id, name, tier: 0, seconds, category, inputs: { [input]: inputAmount }, outputs: { [output]: outputAmount } };
}

function manualRecipeMulti(
  id: string,
  name: string,
  category: RecipeCategory,
  seconds: number,
  inputs: Inventory,
  outputs: Inventory,
): ManualRecipeDef {
  return { id, name, tier: 0, seconds, category, inputs, outputs };
}

function machineRecipe(
  id: string,
  recipeType: MachineRecipeType,
  input: string,
  inputAmount: number,
  output: string,
  outputAmount: number,
  message: string,
): MachineRecipeDef {
  return { id, name: titleCase(id.replace(/_/g, ' ')), recipeType, seconds: 1, inputs: { [input]: inputAmount }, outputs: { [output]: outputAmount }, message };
}

function hasForms(set: MaterialSetDef, ...forms: MaterialForm[]): boolean {
  return forms.every((form) => set.forms.includes(form));
}

function mergeRecipes<T extends { id: string }>(generated: T[], authored: T[]): T[] {
  return [...new Map([...generated, ...authored].map((recipe) => [recipe.id, recipe])).values()];
}

function titleCase(value: string): string {
  return value[0].toUpperCase() + value.slice(1);
}

export const EDGES: { id: EdgeId; label: string; angle: number }[] = [
  { id: 'N', label: 'North', angle: 0 },
  { id: 'NE', label: 'Northeast', angle: 60 },
  { id: 'SE', label: 'Southeast', angle: 120 },
  { id: 'S', label: 'South', angle: 180 },
  { id: 'SW', label: 'Southwest', angle: 240 },
  { id: 'NW', label: 'Northwest', angle: 300 },
];

export const HATCH_ITEM_BY_TYPE: Partial<Record<HatchTypeId, string>> = {
  item_in: 'Bronze Item Input Hatch',
  item_out: 'Bronze Item Output Hatch',
  fluid_in: 'Bronze Fluid Input Hatch',
  fluid_out: 'Bronze Fluid Output Hatch',
  energy_in: 'LV Energy Input Hatch',
  energy_out: 'LV Energy Output Hatch',
  me_link: 'Mesh Link Hatch',
  me_pattern: 'Mesh Pattern Hatch',
  parallel: 'Parallel Hatch',
  upgrade: 'Upgrade Hatch',
};

export const HATCH_TYPE_BY_ITEM = Object.fromEntries(Object.entries(HATCH_ITEM_BY_TYPE).map(([typeId, item]) => [item, typeId])) as Record<string, HatchTypeId>;
export const LV_CABLE_ITEM = 'LV Energy Cable';

export const HATCH_TYPES: Record<HatchTypeId, HatchTypeDef> = {
  item_in: { id: 'item_in', name: 'Item Input', short: 'ITM IN', color: 0xa8793f, direction: 'in', group: 'Item', description: 'Accepts items from neighboring machines.' },
  item_out: { id: 'item_out', name: 'Item Output', short: 'ITM OUT', color: 0xbf8a49, direction: 'out', group: 'Item', description: 'Pushes processed items into the next tile.' },
  fluid_in: { id: 'fluid_in', name: 'Fluid Input', short: 'FLD IN', color: 0x4a9bc2, direction: 'in', group: 'Fluid', description: 'Pulls water, lubricant, or process fluids.' },
  fluid_out: { id: 'fluid_out', name: 'Fluid Output', short: 'FLD OUT', color: 0x5cb2d2, direction: 'out', group: 'Fluid', description: 'Sends fluids out through pipes.' },
  me_link: { id: 'me_link', name: 'Q-Net Link', short: 'Q-NET', color: 0x9d63d9, direction: 'io', group: 'Network', description: 'Bonds this tile to the Hextorio Mesh.' },
  me_pattern: { id: 'me_pattern', name: 'Mesh Pattern', short: 'ME PAT', color: 0xb785ef, direction: 'in', group: 'Network', description: 'Receives autocrafting pattern requests.' },
  energy_in: { id: 'energy_in', name: 'Energy Input', short: 'EU IN', color: 0xe2c052, direction: 'in', group: 'Energy', description: 'Receives power with tiered throughput.' },
  energy_out: { id: 'energy_out', name: 'Energy Output', short: 'EU OUT', color: 0xf0a147, direction: 'out', group: 'Energy', description: 'Distributes power to adjacent machines.' },
  parallel: { id: 'parallel', name: 'Parallel Hatch', short: 'PAR', color: 0x62bd7b, direction: 'mod', group: 'Modifier', description: 'Runs one additional recipe each tick.' },
  upgrade: { id: 'upgrade', name: 'Upgrade Hatch', short: 'UPG', color: 0xd9d3c2, direction: 'mod', group: 'Modifier', description: 'Improves speed and overclock potential.' },
  empty: { id: 'empty', name: 'Empty', short: '-', color: 0x5f5b50, direction: '', group: '', description: 'Open hatch slot.' },
};

export const HATCH_LIBRARY: HatchLibraryEntry[] = [
  { typeId: 'item_in', tier: 'Bronze', rate: '100 items' },
  { typeId: 'item_out', tier: 'Bronze', rate: '100 items' },
  { typeId: 'fluid_in', tier: 'Bronze', rate: '8000 mB' },
  { typeId: 'fluid_out', tier: 'Bronze', rate: '8000 mB' },
  { typeId: 'me_link', tier: 'Mesh', rate: '8 ch' },
  { typeId: 'me_pattern', tier: 'Mesh', rate: '36 patterns' },
  { typeId: 'energy_in', tier: 'LV', rate: '32 EU/t' },
  { typeId: 'energy_out', tier: 'LV', rate: '32 EU/t' },
  { typeId: 'parallel', tier: '+1', rate: '+1 cycle/tick' },
  { typeId: 'upgrade', tier: 'OC-I', rate: 'Overclock x2' },
];

export const MACHINES: Record<MachineId, MachineDef> = {
  manual_generator: { id: 'manual_generator', name: 'Manual Generator', power: -32, family: 'power', recipeType: 'manual_generator', description: 'Click-cranked bridge generator.' },
  smelter: { id: 'smelter', name: 'Arc Smelter', power: 32, family: 'processing', recipeType: 'smelter', description: 'Reduces dusts into ingots and slag.' },
  macerator: { id: 'macerator', name: 'Macerator', power: 32, family: 'processing', recipeType: 'macerator', description: 'Grinds ore into high-yield dust.' },
  assembler: { id: 'assembler', name: 'Hex Assembler', power: 96, family: 'processing', recipeType: 'assembler', description: 'Combines parts from multiple hatches.' },
  centrifuge: { id: 'centrifuge', name: 'Centrifuge', power: 32, family: 'processing', recipeType: 'centrifuge', description: 'Separates fluids and isotope byproducts.' },
  distiller: { id: 'distiller', name: 'Basic Distiller', power: 32, family: 'fluid', recipeType: 'distiller', description: 'Distills oil into raw rubber fractions.' },
  solidifier: { id: 'solidifier', name: 'Basic Solidifier', power: 32, family: 'fluid', recipeType: 'solidifier', description: 'Casts rubber into sheets.' },
  reactor: { id: 'reactor', name: 'Chem Reactor', power: 72, family: 'processing', recipeType: 'reactor', description: 'Mixes fluids and items into compounds.' },
  bender: { id: 'bender', name: 'Hydraulic Bender', power: 32, family: 'processing', recipeType: 'bender', description: 'Bends ingots into plates.' },
  rolling: { id: 'rolling', name: 'Rolling Mill', power: 56, family: 'processing', recipeType: 'rolling', description: 'Rolls ingots into thin sheets.' },
  orewasher: { id: 'orewasher', name: 'Ore Washer', power: 24, family: 'fluid', recipeType: 'orewasher', description: 'Rinses crushed ore for cleaner yield.' },
  drill: { id: 'drill', name: 'Rotary Drill', power: 8, family: 'extraction', recipeType: 'drill', description: 'Mines ore from the tile beneath it.' },
  excavator: { id: 'excavator', name: 'Excavator', power: 96, family: 'extraction', recipeType: 'excavator', description: 'Strip-mines a broad mineral face.' },
  pump: { id: 'pump', name: 'Aquifer Pump', power: 8, family: 'fluid', recipeType: 'pump', description: 'Pulls water and oil into fluid output hatches.' },
  controller: { id: 'controller', name: 'Mesh Controller', power: 0, family: 'network', description: 'Brain of a Hextorio Mesh network.' },
  netctrl: { id: 'netctrl', name: 'Storage Controller', power: 16, family: 'network', description: 'Indexes and routes mesh storage.' },
  netcap: { id: 'netcap', name: 'Capacity Expander', power: 8, family: 'network', description: 'Adds channels and drive capacity.' },
  storage: { id: 'storage', name: 'Storage Container', power: 0, family: 'logistics', description: 'Stores up to five different item types with two fixed item inputs and two fixed item outputs.' },
  storage_tank: { id: 'storage_tank', name: 'Storage Tank', power: 0, family: 'fluid', description: 'Stores up to five different fluids with two fixed fluid inputs and two fixed fluid outputs.' },
  battery_buffer: { id: 'battery_buffer', name: 'Battery Buffer', power: 0, family: 'power', description: 'Buffers energy with two fixed energy inputs and two fixed energy outputs.' },
  turbine: { id: 'turbine', name: 'Steam Turbine', power: -32, family: 'power', recipeType: 'steam_turbine', description: 'Burns water and coal into steady steam power.' },
};

export const TERRAINS: Record<TerrainId, TerrainDef> = {
  grass: { id: 'grass', name: 'Grass', base: 0x7faf63, edge: 0x5f884e, accent: 0xa5cb78 },
  dirt: { id: 'dirt', name: 'Dirt', base: 0xaa8056, edge: 0x7c5c44, accent: 0xbe9368 },
  sand: { id: 'sand', name: 'Sand', base: 0xd6c17f, edge: 0xae995f, accent: 0xe7d6a4 },
  rock: { id: 'rock', name: 'Stone', base: 0x777a82, edge: 0x565960, accent: 0x989aa2 },
  water: { id: 'water', name: 'Water', base: 0x4c91b8, edge: 0x356783, accent: 0x91cee8 },
  shore: { id: 'shore', name: 'Shore', base: 0xcdbb86, edge: 0xa38f63, accent: 0xe2d2a2 },
  baked: { id: 'baked', name: 'Baked Clay', base: 0xbd8057, edge: 0x8b5a43, accent: 0xd19870 },
};

export const DEPOSITS: Record<DepositId, DepositDef> = {
  iron: { id: 'iron', name: 'Iron Ore', kind: 'ore', color: 0x8b7868, vein: 0x5d4b43, spec: 0xd0c4a4, item: 'Iron Ore' },
  coal: { id: 'coal', name: 'Coal Ore', kind: 'ore', color: 0x3b3530, vein: 0x1f1b18, spec: 0x8f8a7d, item: 'Coal' },
  gold: { id: 'gold', name: 'Gold Ore', kind: 'ore', color: 0x7a6a45, vein: 0x4a3828, spec: 0xf0ca4f, item: 'Gold Ore' },
  copper: { id: 'copper', name: 'Copper Ore', kind: 'ore', color: 0x8a6045, vein: 0x5c3c31, spec: 0xd27d42, item: 'Copper Ore' },
  nickel: { id: 'nickel', name: 'Nickel Ore', kind: 'ore', color: 0x889170, vein: 0x5e674e, spec: 0xc8d09c, item: 'Nickel Ore' },
  tin: { id: 'tin', name: 'Tin Ore', kind: 'ore', color: 0x9ea6ad, vein: 0x69727b, spec: 0xdbe1e6, item: 'Tin Ore' },
  zinc: { id: 'zinc', name: 'Zinc Ore', kind: 'ore', color: 0x87a5a5, vein: 0x5e7477, spec: 0xd4e5dd, item: 'Zinc Ore' },
  aluminum: { id: 'aluminum', name: 'Aluminum Ore', kind: 'ore', color: 0xaca88e, vein: 0x75705b, spec: 0xe3dfcf, item: 'Aluminum Ore' },
  salt: { id: 'salt', name: 'Rock Salt', kind: 'crystal', color: 0xf1ead8, vein: 0xbeb29b, spec: 0xffffff, item: 'Salt' },
  quartz: { id: 'quartz', name: 'Quartz', kind: 'crystal', color: 0xb9d8e8, vein: 0x78a3b9, spec: 0xf1fbff, item: 'Quartz' },
  diamond: { id: 'diamond', name: 'Diamond', kind: 'crystal', color: 0x9ce0dd, vein: 0x53a9ad, spec: 0xf4ffff, item: 'Diamond' },
  apatite: { id: 'apatite', name: 'Apatite', kind: 'crystal', color: 0x70d39a, vein: 0x39a870, spec: 0xc7f3c5, item: 'Apatite' },
  oil: { id: 'oil', name: 'Oil Seep', kind: 'fluid', color: 0x2c2119, vein: 0x17120e, spec: 0x6f5a31, item: 'Oil' },
};

export const DEFAULT_WORLD_SEED = 'hextorio-alpha';
export const WORLD_SIZE = { width: 500, height: 500 };
export const WORLD = createWorld({ ...WORLD_SIZE, seed: DEFAULT_WORLD_SEED });
export const MAP_TILES = WORLD.tiles;
export const MAP_TILE_BY_KEY = WORLD.tileByKey;
export const DEPOSIT_PLACEMENTS = WORLD.deposits;
export const DEPOSIT_BY_KEY = WORLD.depositByKey;

export const INITIAL_PLACEMENTS: MachinePlacement[] = [];

export const BUILDABLE_MACHINE_IDS: MachineId[] = [
  'controller',
  'manual_generator',
  'drill',
  'pump',
  'turbine',
  'battery_buffer',
  'storage',
  'storage_tank',
  'smelter',
  'bender',
  'distiller',
  'centrifuge',
  'solidifier',
];

export const BUILD_ITEM_BY_MACHINE_ID: Partial<Record<MachineId, string>> = {
  controller: 'Mesh Controller',
  manual_generator: 'Manual Generator',
  drill: 'Basic Miner',
  pump: 'Basic Pump',
  smelter: 'Basic Smelter',
  bender: 'Bending Machine',
  turbine: 'Steam Turbine',
  storage: 'Storage Container',
  storage_tank: 'Storage Tank',
  battery_buffer: 'Battery Buffer',
  distiller: 'Basic Distiller',
  centrifuge: 'Basic Centrifuge',
  solidifier: 'Basic Solidifier',
};

const MESH_CONTROLLER_SLOTS: SlotGrid = {
  N: ['me_link'],
  NE: ['me_link'],
  SE: ['me_link'],
  S: ['me_link'],
  SW: ['me_link'],
  NW: ['me_link'],
};

const ITEM_STORAGE_SLOTS: SlotGrid = fixedFourPortSlots('item_in', 'item_out');
const FLUID_STORAGE_SLOTS: SlotGrid = fixedFourPortSlots('fluid_in', 'fluid_out');
const BATTERY_BUFFER_SLOTS: SlotGrid = fixedFourPortSlots('energy_in', 'energy_out');

export const DEFAULT_SLOTS: Partial<Record<MachineId, SlotGrid>> = {
  controller: MESH_CONTROLLER_SLOTS,
  storage: ITEM_STORAGE_SLOTS,
  storage_tank: FLUID_STORAGE_SLOTS,
  battery_buffer: BATTERY_BUFFER_SLOTS,
};

export function cloneSlots(slots: SlotGrid): SlotGrid {
  return {
    N: [...slots.N],
    NE: [...slots.NE],
    SE: [...slots.SE],
    S: [...slots.S],
    SW: [...slots.SW],
    NW: [...slots.NW],
  };
}

export function createEmptySlots(): SlotGrid {
  return {
    N: ['empty', 'empty', 'empty'],
    NE: ['empty', 'empty', 'empty'],
    SE: ['empty', 'empty', 'empty'],
    S: ['empty', 'empty', 'empty'],
    SW: ['empty', 'empty', 'empty'],
    NW: ['empty', 'empty', 'empty'],
  };
}

function fixedFourPortSlots(input: HatchTypeId, output: HatchTypeId): SlotGrid {
  return {
    N: [input],
    NE: [input],
    SE: [],
    S: [output],
    SW: [output],
    NW: [],
  };
}

export function slotsForMachine(machineId: MachineId): SlotGrid {
  return cloneSlots(DEFAULT_SLOTS[machineId] ?? createEmptySlots());
}

export function compatibleHatchesForMachine(machineId: MachineId): HatchTypeId[] {
  if (hasFixedHatches(machineId)) return [];
  if (machineId === 'manual_generator') return ['energy_out'];
  if (machineId === 'turbine') return ['item_in', 'fluid_in', 'energy_out'];
  if (machineId === 'drill') return ['energy_in', 'item_out'];
  if (machineId === 'pump') return ['energy_in', 'fluid_out'];
  if (MACHINES[machineId].family === 'fluid') return ['fluid_in', 'fluid_out', 'energy_in', 'item_in', 'item_out'];
  if (machineId === 'centrifuge') return ['energy_in', 'item_in', 'item_out', 'fluid_in', 'fluid_out'];
  if (MACHINES[machineId].family === 'network') return ['me_link', 'me_pattern', 'energy_in'];
  return ['item_in', 'item_out', 'energy_in', 'parallel', 'upgrade'];
}

export function hasFixedHatches(machineId: MachineId): boolean {
  return machineId === 'controller' || machineId === 'storage' || machineId === 'storage_tank' || machineId === 'battery_buffer';
}

export function countHatches(slots: SlotGrid | undefined, hatchType: HatchTypeId): number {
  if (!slots) return 0;

  return EDGES.reduce((total, edge) => {
    return total + (slots[edge.id] ?? []).filter((typeId) => typeId === hatchType).length;
  }, 0);
}

const ENERGY_TIER_MAP: Record<string, number> = { LV: 1, MV: 2, HV: 3, EV: 4, IV: 5 };
const ENERGY_TIER_RATES: Record<string, number> = { LV: 32, MV: 128, HV: 512, EV: 2048, IV: 8192 };

export function resolveTier(slots: SlotGrid | undefined): number {
  if (!slots) return 0;

  let maxTier = 0;

  for (const edge of EDGES) {
    for (const typeId of slots[edge.id] ?? []) {
      if (typeId !== 'energy_in') continue;
      const libraryEntry = HATCH_LIBRARY.find((entry) => entry.typeId === 'energy_in');
      const tier = ENERGY_TIER_MAP[libraryEntry?.tier ?? 'LV'] ?? 1;
      maxTier = Math.max(maxTier, tier);
    }
  }

  return maxTier;
}

export function resolveEnergyRate(slots: SlotGrid | undefined, hatchType: 'energy_in' | 'energy_out'): number {
  if (!slots) return 0;

  const libraryEntry = HATCH_LIBRARY.find((entry) => entry.typeId === hatchType);
  const tierRate = ENERGY_TIER_RATES[libraryEntry?.tier ?? 'LV'] ?? ENERGY_TIER_RATES.LV;

  return EDGES.reduce((total, edge) => {
    return total + (slots[edge.id] ?? []).filter((typeId) => typeId === hatchType).length * tierRate;
  }, 0);
}

export function generatorBatteryCapacity(powerPerTick: number): number {
  return Math.abs(powerPerTick) * ENERGY_TICKS_PER_SECOND * GENERATOR_BATTERY_SECONDS;
}
