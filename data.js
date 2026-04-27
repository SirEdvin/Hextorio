/* global React */
// Hextorio — data: hatch types, machines, recipes, hex grid layout.

const HATCH_TYPES = {
  item_in:    { id: 'item_in',    name: 'Item Input',     short: 'ITM·IN',  color: 'var(--t-item)',     dir: 'in',  group: 'Item',     desc: 'Accept items from neighboring machines or pipes.' },
  item_out:   { id: 'item_out',   name: 'Item Output',    short: 'ITM·OUT', color: 'var(--t-item)',     dir: 'out', group: 'Item',     desc: 'Push processed items into the next tile.' },
  fluid_in:   { id: 'fluid_in',   name: 'Fluid Input',    short: 'FLD·IN',  color: 'var(--t-fluid)',    dir: 'in',  group: 'Fluid',    desc: 'Pull fluids in (water, lubricant, lava).' },
  fluid_out:  { id: 'fluid_out',  name: 'Fluid Output',   short: 'FLD·OUT', color: 'var(--t-fluid)',    dir: 'out', group: 'Fluid',    desc: 'Send fluids out via pipes.' },
  me_link:    { id: 'me_link',    name: 'ME Link',        short: 'ME·LNK',  color: 'var(--t-me)',       dir: 'io',  group: 'Network',  desc: 'Bond this tile to a Hextorio Mesh network.' },
  me_pattern: { id: 'me_pattern', name: 'ME Pattern',     short: 'ME·PAT',  color: 'var(--t-me)',       dir: 'in',  group: 'Network',  desc: 'Auto-craft pushes from the network.' },
  energy_in:  { id: 'energy_in',  name: 'Energy Input',   short: 'EU·IN',   color: 'var(--t-energy)',   dir: 'in',  group: 'Energy',   desc: 'Receive power. Tier limits throughput.' },
  energy_out: { id: 'energy_out', name: 'Energy Output',  short: 'EU·OUT',  color: 'var(--t-energy)',   dir: 'out', group: 'Energy',   desc: 'Distribute power to neighbors.' },
  parallel:   { id: 'parallel',   name: 'Parallel',       short: '∥·PAR',   color: 'var(--t-parallel)', dir: 'mod', group: 'Modifier', desc: 'Run +N recipes in parallel per tick.' },
  upgrade:    { id: 'upgrade',    name: 'Upgrade',        short: 'UPG',     color: 'var(--t-upgrade)',  dir: 'mod', group: 'Modifier', desc: 'Speed, efficiency, overclock or quality.' },
  empty:      { id: 'empty',      name: '— empty —',      short: '—',       color: 'var(--t-empty)',    dir: '',    group: '',         desc: 'Open hatch slot.' },
};

const HATCH_LIB = [
  { typeId: 'item_in',    tier: 'Mk II',  rate: '32/s' },
  { typeId: 'item_out',   tier: 'Mk II',  rate: '32/s' },
  { typeId: 'fluid_in',   tier: 'Mk I',   rate: '500 mB/t' },
  { typeId: 'fluid_out',  tier: 'Mk I',   rate: '500 mB/t' },
  { typeId: 'me_link',    tier: 'Mesh',   rate: '8 ch' },
  { typeId: 'me_pattern', tier: 'Mesh',   rate: '36 patterns' },
  { typeId: 'energy_in',  tier: 'HV',     rate: '512 EU/t' },
  { typeId: 'energy_out', tier: 'MV',     rate: '128 EU/t' },
  { typeId: 'parallel',   tier: '+4',     rate: '4× per tick' },
  { typeId: 'upgrade',    tier: 'OC-II',  rate: 'Overclock ×2' },
];

// Edge labels — N, NE, SE, S, SW, NW (clockwise from top)
const EDGES = [
  { id: 'N',  label: 'North',     angle: 0 },
  { id: 'NE', label: 'Northeast', angle: 60 },
  { id: 'SE', label: 'Southeast', angle: 120 },
  { id: 'S',  label: 'South',     angle: 180 },
  { id: 'SW', label: 'Southwest', angle: 240 },
  { id: 'NW', label: 'Northwest', angle: 300 },
];

// Pre-built machines for the demo
const MACHINES = {
  // Processing
  smelter:    { id: 'smelter',    name: 'Arc Smelter',         tier: 'Mk II', power: 64, family: 'processing', desc: 'Reduces ores at high heat into ingots and slag.' },
  macerator:  { id: 'macerator',  name: 'Macerator',           tier: 'Mk I',  power: 32, family: 'processing', desc: 'Grinds ore into dust at 2× yield.' },
  assembler:  { id: 'assembler',  name: 'Hex Assembler',       tier: 'Mk III',power: 96, family: 'processing', desc: 'Combines components from up to 6 inputs.' },
  centrifuge: { id: 'centrifuge', name: 'Centrifuge',          tier: 'Mk II', power: 80, family: 'processing', desc: 'Separates fluids and isotopes.' },
  reactor:    { id: 'reactor',    name: 'Chem Reactor',        tier: 'Mk II', power: 72, family: 'processing', desc: 'Mixes fluids and items into compounds.' },
  bender:     { id: 'bender',     name: 'Hydraulic Bender',    tier: 'Mk I',  power: 48, family: 'processing', desc: 'Bends plates into profiles and casings.' },
  rolling:    { id: 'rolling',    name: 'Rolling Mill',        tier: 'Mk II', power: 56, family: 'processing', desc: 'Rolls ingots into plates and sheets.' },
  orewasher:  { id: 'orewasher',  name: 'Ore Washer',          tier: 'Mk I',  power: 24, family: 'fluid',      desc: 'Rinses crushed ore for cleaner yield.' },
  // Extraction
  drill:      { id: 'drill',      name: 'Rotary Drill',        tier: 'Mk I',  power: 48, family: 'extraction', desc: 'Mines ore from the tile beneath it.' },
  excavator:  { id: 'excavator',  name: 'Excavator',           tier: 'Mk II', power: 96, family: 'extraction', desc: 'Strip-mines a 3-tile area at high speed.' },
  pump:       { id: 'pump',       name: 'Aquifer Pump',        tier: 'Mk I',  power: 32, family: 'fluid',      desc: 'Pulls fluid from water or oil tiles.' },
  // Network
  controller: { id: 'controller', name: 'Mesh Controller',     tier: 'Q-Net', power: 24, family: 'network',    desc: 'Brain of a Hextorio Mesh network.' },
  netctrl:    { id: 'netctrl',    name: 'Storage Controller',  tier: 'Q-Net', power: 16, family: 'network',    desc: 'Indexes and routes mesh storage requests.' },
  netcap:     { id: 'netcap',     name: 'Capacity Expander',   tier: 'Q-256', power: 8,  family: 'network',    desc: 'Adds 8 drive bays to the mesh network.' },
  // Logistics + Power
  storage:    { id: 'storage',    name: 'Quantum Crate',       tier: 'Q-256', power: 4,  family: 'logistics',  desc: 'Compressed bulk storage cell.' },
  turbine:    { id: 'turbine',    name: 'Steam Turbine',       tier: 'Mk II', power: -240,family: 'power',     desc: 'Generates power from pressurized steam.' },
};

// ───────────── Terrain ─────────────
const TERRAINS = {
  grass: { id: 'grass', name: 'Grass',     base: 'oklch(0.66 0.10 130)', edge: 'oklch(0.50 0.10 135)', accent: 'oklch(0.74 0.10 130)' },
  dirt:  { id: 'dirt',  name: 'Dirt',      base: 'oklch(0.62 0.06 60)',  edge: 'oklch(0.46 0.07 50)',  accent: 'oklch(0.68 0.07 55)'  },
  sand:  { id: 'sand',  name: 'Sand',      base: 'oklch(0.84 0.07 80)',  edge: 'oklch(0.70 0.08 75)',  accent: 'oklch(0.90 0.06 82)'  },
  rock:  { id: 'rock',  name: 'Rock',      base: 'oklch(0.55 0.02 250)', edge: 'oklch(0.40 0.02 250)', accent: 'oklch(0.65 0.02 250)' },
  water: { id: 'water', name: 'Water',     base: 'oklch(0.62 0.10 220)', edge: 'oklch(0.46 0.11 225)', accent: 'oklch(0.78 0.09 215)' },
  shore: { id: 'shore', name: 'Shore',     base: 'oklch(0.78 0.06 75)',  edge: 'oklch(0.62 0.08 70)',  accent: 'oklch(0.86 0.05 80)'  },
  baked: { id: 'baked', name: 'Baked clay',base: 'oklch(0.72 0.09 50)',  edge: 'oklch(0.55 0.10 45)',  accent: 'oklch(0.78 0.09 52)'  },
};

// ───────────── Deposits (ore + crystal) ─────────────
const DEPOSITS = {
  // ores — chunky rocks with metallic veins
  iron:     { id: 'iron',     name: 'Iron Ore',     kind: 'ore',     color: 'oklch(0.62 0.04 30)',  vein: 'oklch(0.42 0.06 30)',  spec: 'oklch(0.82 0.02 60)' },
  gold:     { id: 'gold',     name: 'Gold Ore',     kind: 'ore',     color: 'oklch(0.50 0.04 60)',  vein: 'oklch(0.30 0.04 50)',  spec: 'oklch(0.86 0.14 85)' },
  copper:   { id: 'copper',   name: 'Copper Ore',   kind: 'ore',     color: 'oklch(0.55 0.04 40)',  vein: 'oklch(0.38 0.04 35)',  spec: 'oklch(0.66 0.13 45)' },
  nickel:   { id: 'nickel',   name: 'Nickel Ore',   kind: 'ore',     color: 'oklch(0.62 0.03 130)', vein: 'oklch(0.42 0.04 135)', spec: 'oklch(0.82 0.06 130)' },
  tin:      { id: 'tin',      name: 'Tin Ore',      kind: 'ore',     color: 'oklch(0.66 0.02 240)', vein: 'oklch(0.46 0.02 240)', spec: 'oklch(0.88 0.02 240)' },
  zinc:     { id: 'zinc',     name: 'Zinc Ore',     kind: 'ore',     color: 'oklch(0.62 0.02 200)', vein: 'oklch(0.42 0.03 205)', spec: 'oklch(0.84 0.04 195)' },
  aluminum: { id: 'aluminum', name: 'Aluminum Ore', kind: 'ore',     color: 'oklch(0.70 0.02 80)',  vein: 'oklch(0.48 0.03 75)',  spec: 'oklch(0.92 0.02 80)' },
  // crystals — faceted prisms
  salt:     { id: 'salt',     name: 'Rock Salt',    kind: 'crystal', color: 'oklch(0.94 0.01 80)',  vein: 'oklch(0.78 0.02 70)',  spec: 'oklch(0.99 0.01 80)' },
  quartz:   { id: 'quartz',   name: 'Quartz',       kind: 'crystal', color: 'oklch(0.86 0.04 220)', vein: 'oklch(0.62 0.06 215)', spec: 'oklch(0.96 0.03 215)' },
  diamond:  { id: 'diamond',  name: 'Diamond',      kind: 'crystal', color: 'oklch(0.84 0.06 195)', vein: 'oklch(0.58 0.10 200)', spec: 'oklch(0.98 0.04 195)' },
  apatite:  { id: 'apatite',  name: 'Apatite',      kind: 'crystal', color: 'oklch(0.72 0.12 160)', vein: 'oklch(0.50 0.14 165)', spec: 'oklch(0.90 0.10 160)' },
};

// Hex map — terrain per tile. Hand-painted little world: water in upper-right,
// shore around it, sandy bottom, grass+dirt midlands, rocky outcrop SW.
function _buildMap() {
  const tiles = [];
  for (let q = -4; q <= 4; q++) {
    for (let r = -4; r <= 4; r++) {
      if (Math.abs(q + r) > 4) continue;
      tiles.push({ q, r });
    }
  }
  // Default: baked clay
  const T = {};
  tiles.forEach(t => { T[`${t.q},${t.r}`] = 'baked'; });
  // Water lake (upper-right cluster)
  ['3,-2','3,-3','2,-3','3,-1','4,-3','4,-2'].forEach(k => { if (T[k]) T[k] = 'water'; });
  // Shore around water
  ['2,-2','2,-1','1,-2','3,0','4,-1'].forEach(k => { if (T[k]) T[k] = 'shore'; });
  // Sandy strip (bottom-right)
  ['1,2','2,1','3,0','3,1','2,2','1,3','-1,3','0,3'].forEach(k => { if (T[k] && T[k]==='baked') T[k] = 'sand'; });
  // Grass band (left/middle)
  ['-1,0','-2,0','-2,1','-1,1','-3,1','-3,2','-1,-1','0,-1','-2,-1'].forEach(k => { if (T[k]) T[k] = 'grass'; });
  // Dirt patches
  ['0,0','1,-1','-1,2','-2,2','0,1'].forEach(k => { if (T[k]) T[k] = 'dirt'; });
  // Rocky outcrop SW
  ['-4,2','-3,3','-4,3','-4,4','-3,4'].forEach(k => { if (T[k]) T[k] = 'rock'; });
  // assemble
  return tiles.map(t => ({ ...t, terrain: T[`${t.q},${t.r}`] || 'baked' }));
}
const MAP_TILES = _buildMap();

// Deposits placed on specific tiles (id → richness 1..3)
const DEPOSIT_PLACEMENTS = [
  { q: -2, r:  2, depositId: 'iron',     richness: 3 },
  { q: -3, r:  2, depositId: 'copper',   richness: 2 },
  { q: -4, r:  3, depositId: 'gold',     richness: 1 },
  { q: -3, r:  3, depositId: 'nickel',   richness: 2 },
  { q: -1, r:  2, depositId: 'tin',      richness: 2 },
  { q: -4, r:  4, depositId: 'zinc',     richness: 1 },
  { q: -2, r: -1, depositId: 'aluminum', richness: 2 },
  { q:  1,  r: 2, depositId: 'salt',     richness: 3 },
  { q:  2,  r: 1, depositId: 'quartz',   richness: 2 },
  { q: -4, r:  2, depositId: 'diamond',  richness: 1 },
  { q:  0,  r: 3, depositId: 'apatite',  richness: 2 },
];

const PLACEMENTS = [
  { q:  0, r:  0, machineId: 'smelter',    selected: true },
  { q:  1, r: -1, machineId: 'macerator' },
  { q: -1, r:  0, machineId: 'centrifuge' },
  { q:  0, r:  1, machineId: 'assembler' },
  { q:  2, r: -2, machineId: 'turbine' },
  { q: -1, r:  2, machineId: 'storage' },
  { q: -2, r:  1, machineId: 'controller' },
  { q:  2, r:  0, machineId: 'reactor' },
  { q:  1, r:  0, machineId: 'rolling' },
  { q: -1, r:  1, machineId: 'bender' },
  { q:  0, r: -1, machineId: 'orewasher' },
  { q: -3, r:  0, machineId: 'pump' },
  { q: -2, r:  3, machineId: 'drill' },
  { q: -3, r:  4, machineId: 'excavator' },
  { q: -2, r:  0, machineId: 'netctrl' },
  { q: -3, r:  1, machineId: 'netcap' },
];

// Initial slot configuration for the selected smelter (6 edges × 3 slots)
// Format: { [edgeId]: [slot0, slot1, slot2] } — each slot is a hatchTypeId
const DEFAULT_SLOTS = {
  smelter: {
    N:  ['item_in',   'item_in',  'energy_in'],
    NE: ['item_in',   'empty',    'empty'],
    SE: ['fluid_in',  'empty',    'me_link'],
    S:  ['item_out',  'item_out', 'parallel'],
    SW: ['item_out',  'upgrade',  'upgrade'],
    NW: ['fluid_out', 'empty',    'me_pattern'],
  },
  macerator: {
    N:  ['item_in',   'empty',    'empty'],
    NE: ['empty',     'empty',    'empty'],
    SE: ['empty',     'empty',    'empty'],
    S:  ['item_out',  'empty',    'empty'],
    SW: ['empty',     'empty',    'empty'],
    NW: ['energy_in', 'empty',    'empty'],
  },
  assembler: {
    N:  ['item_in', 'item_in', 'item_in'],
    NE: ['item_in', 'empty',   'empty'],
    SE: ['item_in', 'empty',   'me_pattern'],
    S:  ['item_out','parallel','parallel'],
    SW: ['empty',   'upgrade', 'upgrade'],
    NW: ['energy_in','me_link','empty'],
  },
};

// Hex math — flat-top axial → pixel
function hexToPixel(q, r, size) {
  const x = size * (3/2) * q;
  const y = size * (Math.sqrt(3) * (r + q/2));
  return { x, y };
}

// Apply isometric tilt: scale Y down to flatten the hex grid
function isoProject(x, y, tilt = 0.55) {
  return { x, y: y * tilt };
}

// Resolve a machine's effective tier from its installed energy_in hatches.
// Map hatch tier label → numeric tier 1..5. Default 1 (LV) when an energy hatch is present
// without a recognized label, 0 when none.
const ENERGY_TIER_MAP = { 'LV': 1, 'MV': 2, 'HV': 3, 'EV': 4, 'IV': 5 };
function resolveTier(machineSlots) {
  if (!machineSlots) return 1; // assume LV by default for showcase
  let max = 0;
  for (const edgeId of Object.keys(machineSlots)) {
    const arr = machineSlots[edgeId] || [];
    arr.forEach(typeId => {
      if (typeId === 'energy_in') {
        // find HATCH_LIB entry to read tier label
        const lib = (HATCH_LIB || []).find(h => h.typeId === 'energy_in');
        const label = lib && lib.tier;
        const t = (label && ENERGY_TIER_MAP[label]) || 1;
        if (t > max) max = t;
      }
    });
  }
  return max;
}

window.HEX = {
  HATCH_TYPES, HATCH_LIB, EDGES, MACHINES,
  MAP_TILES, PLACEMENTS, DEFAULT_SLOTS,
  TERRAINS, DEPOSITS, DEPOSIT_PLACEMENTS,
  hexToPixel, isoProject, resolveTier,
};
