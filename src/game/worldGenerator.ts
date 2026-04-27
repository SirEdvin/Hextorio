import type { DepositId, DepositPlacement, MapTile, TerrainId } from './data';
import { hexKey } from './hex';

export interface GeneratedWorld {
  seed: string;
  width: number;
  height: number;
  minQ: number;
  maxQ: number;
  minR: number;
  maxR: number;
  tiles: MapTile[];
  tileByKey: Map<string, MapTile>;
  deposits: DepositPlacement[];
  depositByKey: Map<string, DepositPlacement>;
}

interface WorldOptions {
  width: number;
  height: number;
  seed: string;
}

const STARTER_TERRAIN: Record<string, TerrainId> = {
  '3,-2': 'water',
  '3,-3': 'water',
  '2,-3': 'water',
  '3,-1': 'water',
  '4,-3': 'water',
  '4,-2': 'water',
  '2,-2': 'shore',
  '2,-1': 'shore',
  '1,-2': 'shore',
  '3,0': 'shore',
  '4,-1': 'shore',
  '1,2': 'sand',
  '2,1': 'sand',
  '3,1': 'sand',
  '2,2': 'sand',
  '1,3': 'sand',
  '-1,3': 'sand',
  '0,3': 'sand',
  '-1,0': 'grass',
  '-2,0': 'grass',
  '-2,1': 'grass',
  '-1,1': 'grass',
  '-3,1': 'grass',
  '-3,2': 'grass',
  '-1,-1': 'grass',
  '0,-1': 'grass',
  '-2,-1': 'grass',
  '0,0': 'grass',
  '1,-1': 'grass',
  '-1,2': 'grass',
  '-2,2': 'grass',
  '0,1': 'grass',
  '-4,2': 'rock',
  '-3,3': 'rock',
  '-4,3': 'rock',
  '-4,4': 'rock',
  '-3,4': 'rock',
};

const STARTER_DEPOSITS: DepositPlacement[] = [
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

export function createWorld({ width, height, seed }: WorldOptions): GeneratedWorld {
  const seedNumber = seedToNumber(seed);
  const minQ = -Math.floor(width / 2);
  const minR = -Math.floor(height / 2);
  const maxQ = minQ + width - 1;
  const maxR = minR + height - 1;
  const tiles: MapTile[] = [];
  const tileByKey = new Map<string, MapTile>();
  const depositByKey = new Map<string, DepositPlacement>();

  for (let q = minQ; q <= maxQ; q += 1) {
    for (let r = minR; r <= maxR; r += 1) {
      const key = `${q},${r}`;
      const terrain = STARTER_TERRAIN[key] ?? terrainFor(q, r, seedNumber);
      const tile: MapTile = { q, r, terrain };
      tiles.push(tile);
      tileByKey.set(key, tile);

      const deposit = randomDeposit(q, r, terrain, seedNumber);
      if (deposit) depositByKey.set(hexKey(deposit), deposit);
    }
  }

  STARTER_DEPOSITS.forEach((deposit) => {
    if (tileByKey.has(hexKey(deposit))) depositByKey.set(hexKey(deposit), deposit);
  });

  return {
    seed,
    width,
    height,
    minQ,
    maxQ,
    minR,
    maxR,
    tiles,
    tileByKey,
    deposits: [...depositByKey.values()],
    depositByKey,
  };
}

function terrainFor(q: number, r: number, seed: number): TerrainId {
  const elevation = layeredNoise(q, r, seed + 11);
  const moisture = layeredNoise(q, r, seed + 23);
  const heat = layeredNoise(q, r, seed + 37);

  if (elevation < 0.24) return 'water';
  if (elevation < 0.31) return 'shore';
  if (elevation > 0.78) return 'rock';
  if (heat > 0.63 && moisture < 0.52) return 'sand';
  if (moisture > 0.58) return 'grass';
  if (elevation > 0.52) return 'dirt';
  return 'baked';
}

function randomDeposit(q: number, r: number, terrain: TerrainId, seed: number): DepositPlacement | null {
  if (terrain === 'water') return null;

  const chance = random2(q, r, seed + 101);
  const threshold = terrain === 'rock' ? 0.012 : terrain === 'sand' ? 0.006 : 0.004;
  if (chance > threshold) return null;

  const roll = random2(q, r, seed + 211);
  let depositId: DepositId;

  if (terrain === 'shore' && roll < 0.28) depositId = 'oil';
  else if (terrain === 'sand' && roll < 0.35) depositId = 'quartz';
  else if (terrain === 'sand' && roll < 0.58) depositId = 'salt';
  else if (terrain === 'rock' && roll < 0.12) depositId = 'diamond';
  else if (terrain === 'rock' && roll < 0.28) depositId = 'apatite';
  else depositId = pickOre(roll);

  const richness = (Math.floor(random2(q, r, seed + 307) * 3) + 1) as 1 | 2 | 3;
  return { q, r, depositId, richness };
}

function pickOre(roll: number): DepositId {
  if (roll < 0.28) return 'iron';
  if (roll < 0.46) return 'copper';
  if (roll < 0.6) return 'tin';
  if (roll < 0.72) return 'zinc';
  if (roll < 0.84) return 'nickel';
  if (roll < 0.94) return 'aluminum';
  return 'gold';
}

function layeredNoise(q: number, r: number, seed: number): number {
  return valueNoise(q, r, 0.025, seed) * 0.58 + valueNoise(q, r, 0.07, seed + 1) * 0.28 + valueNoise(q, r, 0.16, seed + 2) * 0.14;
}

function valueNoise(q: number, r: number, scale: number, seed: number): number {
  const x = q * scale;
  const y = r * scale;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = smooth(x - x0);
  const ty = smooth(y - y0);
  const a = random2(x0, y0, seed);
  const b = random2(x0 + 1, y0, seed);
  const c = random2(x0, y0 + 1, seed);
  const d = random2(x0 + 1, y0 + 1, seed);
  return lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
}

function smooth(value: number): number {
  return value * value * (3 - 2 * value);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function random2(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function seedToNumber(seed: string): number {
  let value = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    value ^= seed.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}
