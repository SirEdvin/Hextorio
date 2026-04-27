import type { AxialCoord } from './hex';

export type MachineFamily = 'extraction' | 'processing' | 'fluid' | 'network' | 'logistics' | 'power';
export type TerrainId = 'grass' | 'dirt' | 'sand' | 'rock' | 'water' | 'shore' | 'baked';
export type DepositId = 'iron' | 'gold' | 'copper' | 'nickel' | 'tin' | 'zinc' | 'aluminum' | 'salt' | 'quartz' | 'diamond' | 'apatite' | 'oil';
export type EdgeId = 'N' | 'NE' | 'SE' | 'S' | 'SW' | 'NW';
export type HatchTypeId = 'item_in' | 'item_out' | 'fluid_in' | 'fluid_out' | 'me_link' | 'me_pattern' | 'energy_in' | 'energy_out' | 'parallel' | 'upgrade' | 'empty';
export type MachineId = 'manual_generator' | 'smelter' | 'macerator' | 'assembler' | 'centrifuge' | 'distiller' | 'solidifier' | 'reactor' | 'bender' | 'rolling' | 'orewasher' | 'drill' | 'excavator' | 'pump' | 'controller' | 'netctrl' | 'netcap' | 'storage' | 'turbine';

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
  tierLabel: string;
  power: number;
  family: MachineFamily;
  description: string;
}

export interface MachinePlacement extends AxialCoord {
  machineId: MachineId;
}

export type SlotGrid = Record<EdgeId, HatchTypeId[]>;
export type Inventory = Record<string, number>;

export interface ManualRecipeDef {
  id: string;
  name: string;
  tier: 0;
  seconds: number;
  category: 'Material' | 'Component' | 'Machine' | 'Logistics' | 'Objective';
  inputs: Inventory;
  outputs: Inventory;
}

export const EDGES: { id: EdgeId; label: string; angle: number }[] = [
  { id: 'N', label: 'North', angle: 0 },
  { id: 'NE', label: 'Northeast', angle: 60 },
  { id: 'SE', label: 'Southeast', angle: 120 },
  { id: 'S', label: 'South', angle: 180 },
  { id: 'SW', label: 'Southwest', angle: 240 },
  { id: 'NW', label: 'Northwest', angle: 300 },
];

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
  { typeId: 'item_in', tier: 'Mk II', rate: '32/s' },
  { typeId: 'item_out', tier: 'Mk II', rate: '32/s' },
  { typeId: 'fluid_in', tier: 'Mk I', rate: '500 mB/t' },
  { typeId: 'fluid_out', tier: 'Mk I', rate: '500 mB/t' },
  { typeId: 'me_link', tier: 'Mesh', rate: '8 ch' },
  { typeId: 'me_pattern', tier: 'Mesh', rate: '36 patterns' },
  { typeId: 'energy_in', tier: 'LV', rate: '32 EU/t' },
  { typeId: 'energy_out', tier: 'MV', rate: '128 EU/t' },
  { typeId: 'parallel', tier: '+1', rate: '+1 cycle/tick' },
  { typeId: 'upgrade', tier: 'OC-I', rate: 'Overclock x2' },
];

export const MACHINES: Record<MachineId, MachineDef> = {
  manual_generator: { id: 'manual_generator', name: 'Manual Generator', tierLabel: 'LV', power: -32, family: 'power', description: 'Click-cranked LV bridge generator.' },
  smelter: { id: 'smelter', name: 'Arc Smelter', tierLabel: 'Mk II', power: 64, family: 'processing', description: 'Reduces dusts into ingots and slag.' },
  macerator: { id: 'macerator', name: 'Macerator', tierLabel: 'Mk I', power: 32, family: 'processing', description: 'Grinds ore into high-yield dust.' },
  assembler: { id: 'assembler', name: 'Hex Assembler', tierLabel: 'Mk III', power: 96, family: 'processing', description: 'Combines parts from multiple hatches.' },
  centrifuge: { id: 'centrifuge', name: 'Centrifuge', tierLabel: 'Mk II', power: 80, family: 'processing', description: 'Separates fluids and isotope byproducts.' },
  distiller: { id: 'distiller', name: 'Basic Distiller', tierLabel: 'Mk I', power: 48, family: 'fluid', description: 'Distills oil into raw rubber fractions.' },
  solidifier: { id: 'solidifier', name: 'Basic Solidifier', tierLabel: 'Mk I', power: 48, family: 'fluid', description: 'Casts rubber into sheets.' },
  reactor: { id: 'reactor', name: 'Chem Reactor', tierLabel: 'Mk II', power: 72, family: 'processing', description: 'Mixes fluids and items into compounds.' },
  bender: { id: 'bender', name: 'Hydraulic Bender', tierLabel: 'Mk I', power: 48, family: 'processing', description: 'Bends ingots into plates.' },
  rolling: { id: 'rolling', name: 'Rolling Mill', tierLabel: 'Mk II', power: 56, family: 'processing', description: 'Rolls ingots into thin sheets.' },
  orewasher: { id: 'orewasher', name: 'Ore Washer', tierLabel: 'Mk I', power: 24, family: 'fluid', description: 'Rinses crushed ore for cleaner yield.' },
  drill: { id: 'drill', name: 'Rotary Drill', tierLabel: 'Mk I', power: 48, family: 'extraction', description: 'Mines ore from the tile beneath it.' },
  excavator: { id: 'excavator', name: 'Excavator', tierLabel: 'Mk II', power: 96, family: 'extraction', description: 'Strip-mines a broad mineral face.' },
  pump: { id: 'pump', name: 'Aquifer Pump', tierLabel: 'Mk I', power: 32, family: 'fluid', description: 'Pulls water and process fluids.' },
  controller: { id: 'controller', name: 'Mesh Controller', tierLabel: 'Q-Net', power: 0, family: 'network', description: 'Brain of a Hextorio Mesh network.' },
  netctrl: { id: 'netctrl', name: 'Storage Controller', tierLabel: 'Q-Net', power: 16, family: 'network', description: 'Indexes and routes mesh storage.' },
  netcap: { id: 'netcap', name: 'Capacity Expander', tierLabel: 'Q-256', power: 8, family: 'network', description: 'Adds channels and drive capacity.' },
  storage: { id: 'storage', name: 'Quantum Crate', tierLabel: 'Q-256', power: 4, family: 'logistics', description: 'Stores bulk items in a compact cell.' },
  turbine: { id: 'turbine', name: 'Steam Turbine', tierLabel: 'Mk II', power: -240, family: 'power', description: 'Generates EU from pressurized steam.' },
};

export const TERRAINS: Record<TerrainId, TerrainDef> = {
  grass: { id: 'grass', name: 'Grass', base: 0x7faf63, edge: 0x5f884e, accent: 0xa5cb78 },
  dirt: { id: 'dirt', name: 'Dirt', base: 0xaa8056, edge: 0x7c5c44, accent: 0xbe9368 },
  sand: { id: 'sand', name: 'Sand', base: 0xd6c17f, edge: 0xae995f, accent: 0xe7d6a4 },
  rock: { id: 'rock', name: 'Rock', base: 0x777a82, edge: 0x565960, accent: 0x989aa2 },
  water: { id: 'water', name: 'Water', base: 0x4c91b8, edge: 0x356783, accent: 0x91cee8 },
  shore: { id: 'shore', name: 'Shore', base: 0xcdbb86, edge: 0xa38f63, accent: 0xe2d2a2 },
  baked: { id: 'baked', name: 'Baked Clay', base: 0xbd8057, edge: 0x8b5a43, accent: 0xd19870 },
};

export const DEPOSITS: Record<DepositId, DepositDef> = {
  iron: { id: 'iron', name: 'Iron Ore', kind: 'ore', color: 0x8b7868, vein: 0x5d4b43, spec: 0xd0c4a4, item: 'Iron Ore' },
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

export const DEPOSIT_PLACEMENTS: DepositPlacement[] = [
  { q: -2, r: 2, depositId: 'iron', richness: 3 },
  { q: -3, r: 2, depositId: 'copper', richness: 2 },
  { q: -4, r: 3, depositId: 'gold', richness: 1 },
  { q: -3, r: 3, depositId: 'nickel', richness: 2 },
  { q: -1, r: 2, depositId: 'tin', richness: 2 },
  { q: -4, r: 4, depositId: 'zinc', richness: 1 },
  { q: -2, r: -1, depositId: 'aluminum', richness: 2 },
  { q: 1, r: 2, depositId: 'salt', richness: 3 },
  { q: 2, r: 1, depositId: 'quartz', richness: 2 },
  { q: -4, r: 2, depositId: 'diamond', richness: 1 },
  { q: 0, r: 3, depositId: 'apatite', richness: 2 },
  { q: 2, r: -1, depositId: 'oil', richness: 2 },
];

export const INITIAL_PLACEMENTS: MachinePlacement[] = [];

export const BUILDABLE_MACHINE_IDS: MachineId[] = [
  'controller',
  'manual_generator',
  'drill',
  'pump',
  'smelter',
  'bender',
  'turbine',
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
  distiller: 'Basic Distiller',
  centrifuge: 'Basic Centrifuge',
  solidifier: 'Basic Solidifier',
};

export const MANUAL_RECIPES: ManualRecipeDef[] = [
  { id: 'iron_ingot', name: 'Smelt Iron Ingot', tier: 0, seconds: 4, category: 'Material', inputs: { 'Iron Ore': 1 }, outputs: { 'Iron Ingot': 1 } },
  { id: 'copper_ingot', name: 'Smelt Copper Ingot', tier: 0, seconds: 4, category: 'Material', inputs: { 'Copper Ore': 1 }, outputs: { 'Copper Ingot': 1 } },
  { id: 'tin_ingot', name: 'Smelt Tin Ingot', tier: 0, seconds: 4, category: 'Material', inputs: { 'Tin Ore': 1 }, outputs: { 'Tin Ingot': 1 } },
  { id: 'bronze_ingot', name: 'Alloy Bronze Ingots', tier: 0, seconds: 8, category: 'Material', inputs: { 'Copper Ingot': 3, 'Tin Ingot': 1 }, outputs: { 'Bronze Ingot': 4 } },
  { id: 'iron_plate', name: 'Hammer Iron Plate', tier: 0, seconds: 5, category: 'Material', inputs: { 'Iron Ingot': 1 }, outputs: { 'Iron Plate': 1 } },
  { id: 'copper_plate', name: 'Hammer Copper Plate', tier: 0, seconds: 5, category: 'Material', inputs: { 'Copper Ingot': 1 }, outputs: { 'Copper Plate': 1 } },
  { id: 'tin_plate', name: 'Hammer Tin Plate', tier: 0, seconds: 5, category: 'Material', inputs: { 'Tin Ingot': 1 }, outputs: { 'Tin Plate': 1 } },
  { id: 'bronze_plate', name: 'Hammer Bronze Plate', tier: 0, seconds: 5, category: 'Material', inputs: { 'Bronze Ingot': 1 }, outputs: { 'Bronze Plate': 1 } },
  { id: 'iron_rod', name: 'File Iron Rod', tier: 0, seconds: 4, category: 'Component', inputs: { 'Iron Ingot': 1 }, outputs: { 'Iron Rod': 2 } },
  { id: 'copper_rod', name: 'File Copper Rod', tier: 0, seconds: 4, category: 'Component', inputs: { 'Copper Ingot': 1 }, outputs: { 'Copper Rod': 2 } },
  { id: 'tin_rod', name: 'File Tin Rod', tier: 0, seconds: 4, category: 'Component', inputs: { 'Tin Ingot': 1 }, outputs: { 'Tin Rod': 2 } },
  { id: 'iron_screw', name: 'Cut Iron Screws', tier: 0, seconds: 3, category: 'Component', inputs: { 'Iron Rod': 1 }, outputs: { 'Iron Screw': 4 } },
  { id: 'tin_screw', name: 'Cut Tin Screws', tier: 0, seconds: 3, category: 'Component', inputs: { 'Tin Rod': 1 }, outputs: { 'Tin Screw': 4 } },
  { id: 'copper_wire', name: 'Draw Copper Wire', tier: 0, seconds: 5, category: 'Component', inputs: { 'Copper Plate': 1 }, outputs: { 'Copper Wire': 2 } },
  { id: 'copper_pipe', name: 'Bend Copper Pipe', tier: 0, seconds: 5, category: 'Component', inputs: { 'Copper Plate': 2 }, outputs: { 'Copper Pipe': 1 } },
  { id: 'tin_rotor', name: 'Assemble Tin Rotor', tier: 0, seconds: 8, category: 'Component', inputs: { 'Tin Plate': 2, 'Tin Rod': 1, 'Tin Screw': 1 }, outputs: { 'Tin Rotor': 1 } },
  { id: 'polished_quartz', name: 'Polish Quartz', tier: 0, seconds: 6, category: 'Component', inputs: { Quartz: 1 }, outputs: { 'Polished Quartz': 1 } },
  { id: 'manual_generator', name: 'Craft Manual Generator', tier: 0, seconds: 10, category: 'Machine', inputs: { 'Iron Plate': 4, 'Copper Rod': 2, 'Copper Wire': 1, 'Polished Quartz': 1 }, outputs: { 'Manual Generator': 1 } },
  { id: 'basic_miner', name: 'Craft Basic Miner', tier: 0, seconds: 12, category: 'Machine', inputs: { 'Iron Plate': 5, 'Copper Rod': 3, Quartz: 1 }, outputs: { 'Basic Miner': 1 } },
  { id: 'basic_pump', name: 'Craft Basic Pump', tier: 0, seconds: 12, category: 'Machine', inputs: { 'Iron Plate': 4, 'Copper Rod': 2, 'Tin Rotor': 1, 'Copper Pipe': 1 }, outputs: { 'Basic Pump': 1 } },
  { id: 'steam_turbine', name: 'Craft Steam Turbine', tier: 0, seconds: 12, category: 'Machine', inputs: { 'Iron Plate': 6, 'Copper Rod': 2, 'Tin Rotor': 1, 'Copper Wire': 2 }, outputs: { 'Steam Turbine': 1 } },
  { id: 'basic_smelter', name: 'Craft Basic Smelter', tier: 0, seconds: 12, category: 'Machine', inputs: { 'Iron Plate': 8, 'Copper Wire': 1, 'Polished Quartz': 1 }, outputs: { 'Basic Smelter': 1 } },
  { id: 'bending_machine', name: 'Craft Bending Machine', tier: 0, seconds: 12, category: 'Machine', inputs: { 'Iron Plate': 6, 'Copper Rod': 2, 'Iron Screw': 2, 'Polished Quartz': 1 }, outputs: { 'Bending Machine': 1 } },
  { id: 'basic_distiller', name: 'Craft Basic Distiller', tier: 0, seconds: 12, category: 'Machine', inputs: { 'Iron Plate': 6, 'Copper Pipe': 2, 'Polished Quartz': 1 }, outputs: { 'Basic Distiller': 1 } },
  { id: 'basic_centrifuge', name: 'Craft Basic Centrifuge', tier: 0, seconds: 12, category: 'Machine', inputs: { 'Iron Plate': 6, 'Copper Rod': 2, 'Tin Rotor': 1, 'Polished Quartz': 1 }, outputs: { 'Basic Centrifuge': 1 } },
  { id: 'basic_solidifier', name: 'Craft Basic Solidifier', tier: 0, seconds: 12, category: 'Machine', inputs: { 'Iron Plate': 5, 'Tin Plate': 2, 'Copper Pipe': 1, 'Polished Quartz': 1 }, outputs: { 'Basic Solidifier': 1 } },
  { id: 'item_pipe_kit', name: 'Craft Item Pipe Kit', tier: 0, seconds: 6, category: 'Logistics', inputs: { 'Tin Plate': 2, 'Tin Rod': 1 }, outputs: { 'Item Pipe Kit': 1 } },
  { id: 'fluid_pipe_kit', name: 'Craft Fluid Pipe Kit', tier: 0, seconds: 6, category: 'Logistics', inputs: { 'Copper Plate': 2, 'Copper Pipe': 1 }, outputs: { 'Fluid Pipe Kit': 1 } },
  { id: 'low_circuit', name: 'Assemble Low-Level Circuit', tier: 0, seconds: 15, category: 'Objective', inputs: { 'Bronze Plate': 3, 'Polished Quartz': 1, 'Rubber Sheet': 1 }, outputs: { 'Low-Level Circuit': 1 } },
];

const GENERIC_POWERED_SLOTS: SlotGrid = {
  N: ['item_in', 'empty', 'energy_in'],
  NE: ['empty', 'empty', 'empty'],
  SE: ['empty', 'empty', 'me_link'],
  S: ['item_out', 'empty', 'empty'],
  SW: ['empty', 'upgrade', 'empty'],
  NW: ['empty', 'empty', 'empty'],
};

const GENERIC_FLUID_SLOTS: SlotGrid = {
  N: ['fluid_in', 'empty', 'energy_in'],
  NE: ['empty', 'empty', 'empty'],
  SE: ['empty', 'empty', 'me_link'],
  S: ['fluid_out', 'item_out', 'empty'],
  SW: ['empty', 'upgrade', 'empty'],
  NW: ['empty', 'empty', 'empty'],
};

const NETWORK_SLOTS: SlotGrid = {
  N: ['me_link', 'me_pattern', 'energy_in'],
  NE: ['me_link', 'empty', 'empty'],
  SE: ['empty', 'empty', 'empty'],
  S: ['me_link', 'empty', 'empty'],
  SW: ['empty', 'empty', 'empty'],
  NW: ['me_link', 'empty', 'empty'],
};

const MESH_CONTROLLER_SLOTS: SlotGrid = {
  N: ['me_link', 'empty', 'empty'],
  NE: ['me_link', 'empty', 'empty'],
  SE: ['me_link', 'empty', 'empty'],
  S: ['me_link', 'empty', 'empty'],
  SW: ['me_link', 'empty', 'empty'],
  NW: ['me_link', 'empty', 'empty'],
};

export const DEFAULT_SLOTS: Partial<Record<MachineId, SlotGrid>> = {
  manual_generator: {
    N: ['empty', 'empty', 'empty'],
    NE: ['energy_out', 'empty', 'empty'],
    SE: ['empty', 'empty', 'empty'],
    S: ['energy_out', 'empty', 'empty'],
    SW: ['empty', 'empty', 'empty'],
    NW: ['energy_out', 'empty', 'empty'],
  },
  smelter: {
    N: ['item_in', 'item_in', 'energy_in'],
    NE: ['item_in', 'empty', 'empty'],
    SE: ['fluid_in', 'empty', 'me_link'],
    S: ['item_out', 'item_out', 'parallel'],
    SW: ['item_out', 'upgrade', 'upgrade'],
    NW: ['fluid_out', 'empty', 'me_pattern'],
  },
  macerator: {
    N: ['item_in', 'empty', 'empty'],
    NE: ['empty', 'empty', 'empty'],
    SE: ['empty', 'empty', 'empty'],
    S: ['item_out', 'empty', 'empty'],
    SW: ['empty', 'empty', 'empty'],
    NW: ['energy_in', 'empty', 'empty'],
  },
  assembler: {
    N: ['item_in', 'item_in', 'item_in'],
    NE: ['item_in', 'empty', 'empty'],
    SE: ['item_in', 'empty', 'me_pattern'],
    S: ['item_out', 'parallel', 'parallel'],
    SW: ['empty', 'upgrade', 'upgrade'],
    NW: ['energy_in', 'me_link', 'empty'],
  },
  pump: GENERIC_FLUID_SLOTS,
  orewasher: GENERIC_FLUID_SLOTS,
  centrifuge: GENERIC_FLUID_SLOTS,
  distiller: GENERIC_FLUID_SLOTS,
  solidifier: GENERIC_FLUID_SLOTS,
  reactor: GENERIC_FLUID_SLOTS,
  controller: MESH_CONTROLLER_SLOTS,
  netctrl: NETWORK_SLOTS,
  netcap: NETWORK_SLOTS,
  turbine: {
    N: ['fluid_in', 'empty', 'empty'],
    NE: ['energy_out', 'empty', 'empty'],
    SE: ['empty', 'empty', 'empty'],
    S: ['fluid_out', 'energy_out', 'empty'],
    SW: ['empty', 'empty', 'empty'],
    NW: ['energy_out', 'empty', 'empty'],
  },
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

export function slotsForMachine(machineId: MachineId): SlotGrid {
  return cloneSlots(DEFAULT_SLOTS[machineId] ?? GENERIC_POWERED_SLOTS);
}

export function countHatches(slots: SlotGrid | undefined, hatchType: HatchTypeId): number {
  if (!slots) return 0;

  return EDGES.reduce((total, edge) => {
    return total + (slots[edge.id] ?? []).filter((typeId) => typeId === hatchType).length;
  }, 0);
}

const ENERGY_TIER_MAP: Record<string, number> = { LV: 1, MV: 2, HV: 3, EV: 4, IV: 5 };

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

function buildMap(): MapTile[] {
  const tiles: AxialCoord[] = [];

  for (let q = -4; q <= 4; q += 1) {
    for (let r = -4; r <= 4; r += 1) {
      if (Math.abs(q + r) <= 4) tiles.push({ q, r });
    }
  }

  const terrainByKey = new Map<string, TerrainId>();
  tiles.forEach((tile) => terrainByKey.set(`${tile.q},${tile.r}`, 'baked'));

  setTerrain(terrainByKey, ['3,-2', '3,-3', '2,-3', '3,-1', '4,-3', '4,-2'], 'water');
  setTerrain(terrainByKey, ['2,-2', '2,-1', '1,-2', '3,0', '4,-1'], 'shore');
  setTerrain(terrainByKey, ['1,2', '2,1', '3,0', '3,1', '2,2', '1,3', '-1,3', '0,3'], 'sand', 'baked');
  setTerrain(terrainByKey, ['-1,0', '-2,0', '-2,1', '-1,1', '-3,1', '-3,2', '-1,-1', '0,-1', '-2,-1'], 'grass');
  setTerrain(terrainByKey, ['0,0', '1,-1', '-1,2', '-2,2', '0,1'], 'dirt');
  setTerrain(terrainByKey, ['-4,2', '-3,3', '-4,3', '-4,4', '-3,4'], 'rock');

  return tiles.map((tile) => ({ ...tile, terrain: terrainByKey.get(`${tile.q},${tile.r}`) ?? 'baked' }));
}

function setTerrain(map: Map<string, TerrainId>, keys: string[], terrain: TerrainId, onlyIf?: TerrainId): void {
  keys.forEach((key) => {
    if (!map.has(key)) return;
    if (onlyIf && map.get(key) !== onlyIf) return;
    map.set(key, terrain);
  });
}

export const MAP_TILES: MapTile[] = buildMap();
