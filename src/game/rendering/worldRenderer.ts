import Phaser from 'phaser';
import {
  DEPOSITS,
  EDGES,
  HATCH_TYPES,
  type DepositDef,
  type DepositPlacement,
  type MachineDef,
  type MachineFamily,
  type MachineId,
  type SlotGrid,
  type TerrainDef,
} from '../data';
import { hexCorners } from '../hex';

interface MachineVisualState {
  active: boolean;
  energyStored: number;
  energyCapacity: number;
}

export const WORLD_HEX_SIZE = 55;
export const WORLD_TILT = 0.6;

const COLORS = {
  shadow: 0x2d2016,
  slate1: 0x667080,
  slate2: 0x48515e,
  slate3: 0x303741,
  slateEdge: 0x202631,
  plinthTop: 0xc99b62,
  plinth1: 0xb68052,
  plinth2: 0x8f684a,
  plinth3: 0x70523e,
  plinthEdge: 0x4d3528,
  panel: 0x3d342d,
  cyan: 0x75d8ea,
  cyanGlow: 0xb8f4ff,
  heat: 0xf28c45,
  heatDeep: 0xbd4f2d,
  heatLight: 0xffd58a,
  violet: 0x9d63d9,
  violetGlow: 0xd0a4ff,
  power: 0xf58b4a,
  logistics: 0xd9a85f,
  plate: 0xd6cba5,
  water: 0x6ec3df,
};

const TIER_LEDS: Record<number, number> = {
  0: 0x7c7a72,
  1: 0x62d17c,
  2: 0x72d5eb,
  3: 0xc95be8,
  4: 0xefc75b,
  5: 0xffffff,
};

type Point = { x: number; y: number };

export function drawHexTile(graphics: Phaser.GameObjects.Graphics, x: number, y: number, terrain: TerrainDef): void {
  const points = hexCorners(x, y, WORLD_HEX_SIZE, WORLD_TILT);
  fillPolygon(graphics, points, terrain.base, 1, terrain.edge, 1.15, 0.92);

  graphics.lineStyle(1, terrain.accent, 0.32);
  graphics.beginPath();
  graphics.moveTo(points[3].x, points[3].y - 1);
  graphics.lineTo(points[2].x, points[2].y - 1);
  graphics.lineTo(points[1].x, points[1].y - 1);
  graphics.lineTo(points[0].x, points[0].y - 1);
  graphics.strokePath();

  drawTerrainDetails(graphics, x, y, terrain);
}

export function drawHexSelection(graphics: Phaser.GameObjects.Graphics, x: number, y: number): void {
  strokeHex(graphics, x, y, WORLD_HEX_SIZE - 4, COLORS.cyanGlow, 5, 0.2);
  strokeHex(graphics, x, y, WORLD_HEX_SIZE - 2, COLORS.cyan, 2.2, 0.95);
}

export function drawDeposit(graphics: Phaser.GameObjects.Graphics, x: number, y: number, placement: DepositPlacement): void {
  const deposit = DEPOSITS[placement.depositId];

  if (deposit.kind === 'fluid') {
    drawFluidDeposit(graphics, x, y, deposit, placement.richness);
    return;
  }

  graphics.fillStyle(COLORS.shadow, 0.22);
  graphics.fillEllipse(x, y + 18, 46, 9);

  if (deposit.kind === 'crystal') {
    drawCrystalDeposit(graphics, x, y, deposit, placement.richness);
    return;
  }

  drawOreDeposit(graphics, x, y, deposit, placement.richness);
}

export function drawMachine(
  graphics: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  machine: MachineDef,
  tier: number,
  slots: SlotGrid | undefined,
  selected: boolean,
  state?: MachineVisualState,
  phase = 0,
): void {
  drawMachineBase(graphics, x, y, machine.family, tier);
  drawMachineRig(graphics, x, y, machine.id, state, phase);

  if (selected && slots) drawHatchRing(graphics, x, y + 1, slots);
}

export function drawMachineHatches(graphics: Phaser.GameObjects.Graphics, x: number, y: number, slots: SlotGrid | undefined, showEmpty = false): void {
  if (slots) drawHatchRing(graphics, x, y + 1, slots, showEmpty);
}

function drawTerrainDetails(graphics: Phaser.GameObjects.Graphics, x: number, y: number, terrain: TerrainDef): void {
  if (terrain.id === 'water') {
    graphics.lineStyle(1.2, terrain.accent, 0.55);
    polyline(graphics, [{ x: x - 24, y: y - 5 }, { x: x - 9, y: y - 9 }, { x: x + 5, y: y - 5 }, { x: x + 24, y: y - 8 }]);
    polyline(graphics, [{ x: x - 18, y: y + 11 }, { x: x - 4, y: y + 7 }, { x: x + 10, y: y + 11 }, { x: x + 23, y: y + 8 }]);
    return;
  }

  if (terrain.id === 'grass') {
    graphics.lineStyle(1, terrain.accent, 0.62);
    [[-24, 3], [-7, -10], [18, 4], [28, -14], [6, 16]].forEach(([dx, dy]) => {
      graphics.lineBetween(x + dx, y + dy, x + dx + 2, y + dy + 7);
      graphics.lineBetween(x + dx + 3, y + dy, x + dx + 5, y + dy + 6);
    });
    return;
  }

  if (terrain.id === 'rock') {
    graphics.lineStyle(1, terrain.edge, 0.48);
    polyline(graphics, [{ x: x - 30, y: y + 2 }, { x: x - 14, y: y - 8 }, { x: x - 4, y: y + 5 }]);
    graphics.lineBetween(x + 8, y - 13, x + 27, y - 2);
    return;
  }

  if (terrain.id === 'sand' || terrain.id === 'dirt' || terrain.id === 'shore') {
    graphics.fillStyle(terrain.edge, 0.32);
    graphics.fillCircle(x - 22, y - 2, 1.2);
    graphics.fillCircle(x + 8, y + 12, 1);
    graphics.fillCircle(x + 24, y - 12, 1);
    graphics.fillCircle(x - 2, y - 18, 0.9);
  }
}

function drawOreDeposit(graphics: Phaser.GameObjects.Graphics, x: number, y: number, deposit: DepositDef, richness: number): void {
  for (let i = 0; i < richness + 1; i += 1) {
    const dx = (i - richness / 2) * 11;
    const dy = i % 2 ? -2 : 3;
    const radius = 10 - i * 0.25;
    graphics.fillStyle(deposit.color, 1);
    graphics.lineStyle(1, deposit.vein, 0.9);
    graphics.fillEllipse(x + dx, y + dy + 10, radius * 1.8, radius * 1.2);
    graphics.strokeEllipse(x + dx, y + dy + 10, radius * 1.8, radius * 1.2);
    graphics.fillStyle(deposit.spec, 0.72);
    graphics.fillEllipse(x + dx - 3, y + dy + 6, radius * 0.55, radius * 0.18);
  }
}

function drawCrystalDeposit(graphics: Phaser.GameObjects.Graphics, x: number, y: number, deposit: DepositDef, richness: number): void {
  for (let i = 0; i < richness + 1; i += 1) {
    const angle = (Math.PI * 2 * i) / (richness + 1) + 0.2;
    const cx = x + Math.cos(angle) * 10;
    const cy = y + 18 + Math.sin(angle) * 4;
    const h = 28 + i * 2;
    const w = 6 + i;
    fillPolygon(graphics, [{ x: cx, y: cy - h }, { x: cx + w, y: cy }, { x: cx, y: cy + 4 }, { x: cx - w, y: cy }], deposit.color, 1, deposit.vein, 1, 0.9);
    fillPolygon(graphics, [{ x: cx, y: cy - h }, { x: cx + w, y: cy }, { x: cx, y: cy + 4 }], deposit.spec, 0.5);
  }
}

function drawFluidDeposit(graphics: Phaser.GameObjects.Graphics, x: number, y: number, deposit: DepositDef, richness: number): void {
  graphics.fillStyle(deposit.color, 0.88);
  graphics.lineStyle(1, deposit.vein, 0.95);
  graphics.fillEllipse(x, y + 16, 42 + richness * 5, 18 + richness * 2);
  graphics.strokeEllipse(x, y + 16, 42 + richness * 5, 18 + richness * 2);
  graphics.fillStyle(deposit.spec, 0.35);
  graphics.fillEllipse(x - 8, y + 12, 14, 4);
  graphics.fillEllipse(x + 12, y + 18, 10, 3);
}

function drawMachineBase(graphics: Phaser.GameObjects.Graphics, x: number, y: number, family: MachineFamily, tier: number): void {
  const topY = y + 21;
  const hx = 34;
  const hy = 13;
  const depth = 18;
  const right = { x: x + hx, y: topY };
  const topRight = { x: x + hx * 0.5, y: topY - hy };
  const topLeft = { x: x - hx * 0.5, y: topY - hy };
  const left = { x: x - hx, y: topY };
  const bottomLeft = { x: x - hx * 0.5, y: topY + hy };
  const bottomRight = { x: x + hx * 0.5, y: topY + hy };

  graphics.fillStyle(COLORS.shadow, 0.24);
  graphics.fillEllipse(x, topY + depth + 10, hx * 2.1, 13);

  fillPolygon(graphics, [left, bottomLeft, { x: bottomLeft.x, y: bottomLeft.y + depth }, { x: left.x, y: left.y + depth }], COLORS.plinth2);
  fillPolygon(graphics, [bottomLeft, bottomRight, { x: bottomRight.x, y: bottomRight.y + depth }, { x: bottomLeft.x, y: bottomLeft.y + depth }], COLORS.plinth1);
  fillPolygon(graphics, [bottomRight, right, { x: right.x, y: right.y + depth }, { x: bottomRight.x, y: bottomRight.y + depth }], COLORS.plinth3);

  const trim = trimColorFor(family);
  graphics.lineStyle(1.4 + Math.min(2, tier * 0.35), trim, 0.95);
  polyline(graphics, [
    { x: left.x, y: left.y + depth * 0.35 },
    { x: bottomLeft.x, y: bottomLeft.y + depth * 0.35 },
    { x: bottomRight.x, y: bottomRight.y + depth * 0.35 },
    { x: right.x, y: right.y + depth * 0.35 },
  ]);

  if (tier >= 2) {
    graphics.lineStyle(6, trim, 0.16 + tier * 0.04);
    polyline(graphics, [
      { x: left.x, y: left.y + depth * 0.35 },
      { x: bottomLeft.x, y: bottomLeft.y + depth * 0.35 },
      { x: bottomRight.x, y: bottomRight.y + depth * 0.35 },
      { x: right.x, y: right.y + depth * 0.35 },
    ]);
  }

  fillPolygon(graphics, [right, topRight, topLeft, left, bottomLeft, bottomRight], COLORS.plinthTop, 1, COLORS.plinthEdge, 1, 0.82);
  graphics.lineStyle(1.1, 0xffffff, 0.22);
  polyline(graphics, [left, topLeft, topRight, right]);

  const led = TIER_LEDS[tier] ?? TIER_LEDS[0];
  for (let i = 0; i < Math.min(5, tier); i += 1) {
    const notchCount = Math.min(5, tier);
    const nx = x - (notchCount - 1) * 3 + i * 6;
    graphics.fillStyle(led, 1);
    graphics.fillRoundedRect(nx - 2, topY + hy + 2, 4, 5, 1);
  }

  graphics.fillStyle(COLORS.panel, 1);
  graphics.fillRoundedRect(x - 6, topY + hy + 9, 12, 8, 2);
  graphics.fillStyle(led, 1);
  graphics.fillCircle(x - 2, topY + hy + 13, 1.4);
}

function drawMachineRig(graphics: Phaser.GameObjects.Graphics, x: number, y: number, id: MachineId, state: MachineVisualState | undefined, phase: number): void {
  const base = y + 8;
  const active = state?.active ?? false;
  const pulse = active ? (Math.sin(phase * Math.PI * 2) + 1) / 2 : 0;

  switch (id) {
    case 'manual_generator':
      if (active) {
        graphics.fillStyle(COLORS.power, 0.18 + pulse * 0.16);
        graphics.fillCircle(x, base + 12, 28 + pulse * 5);
      }
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.fillRoundedRect(x - 18, base + 1, 36, 22, 3);
      graphics.fillStyle(active ? COLORS.heatLight : COLORS.power, 1);
      graphics.fillCircle(x - 8, base + 10, 5);
      graphics.lineStyle(3, COLORS.slate1, 1);
      graphics.strokeCircle(x + 12, base + 8, 9);
      graphics.lineStyle(2, COLORS.slate3, 1);
      {
        const handleAngle = active ? phase * Math.PI * 2 : -0.8;
        const handleX = x + 12 + Math.cos(handleAngle) * 14;
        const handleY = base + 8 + Math.sin(handleAngle) * 9;
        graphics.lineBetween(x + 12, base + 8, handleX, handleY);
        graphics.fillStyle(COLORS.slate1, 1);
        graphics.fillCircle(handleX, handleY, 3);
      }
      break;
    case 'smelter':
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.fillRoundedRect(x - 25, base - 17, 5, 33, 1);
      graphics.fillRoundedRect(x + 20, base - 17, 5, 33, 1);
      graphics.fillStyle(COLORS.slate3, 1);
      graphics.fillEllipse(x, base + 17, 46, 16);
      graphics.fillStyle(COLORS.heat, 1);
      graphics.fillEllipse(x, base + 16, 36, 10);
      graphics.fillStyle(COLORS.heatLight, 0.85);
      graphics.fillEllipse(x, base + 15, 24, 6);
      graphics.lineStyle(2, COLORS.slate1, 1);
      graphics.strokeEllipse(x, base + 17, 46, 16);
      break;
    case 'macerator':
      drawGear(graphics, x, base + 13, 18, COLORS.slate1, COLORS.cyan);
      fillPolygon(graphics, [{ x: x - 31, y: base - 11 }, { x: x - 14, y: base - 11 }, { x: x - 9, y: base + 1 }, { x: x - 31, y: base + 1 }], COLORS.slate2, 1, COLORS.slateEdge);
      break;
    case 'assembler':
      graphics.lineStyle(4, COLORS.slate3, 1);
      graphics.lineBetween(x, base - 9, x - 27, base + 5);
      graphics.lineBetween(x, base - 9, x + 27, base + 5);
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.fillCircle(x, base - 12, 7);
      graphics.fillStyle(COLORS.cyan, 1);
      graphics.fillCircle(x, base - 12, 3);
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.fillCircle(x - 28, base + 6, 4);
      graphics.fillCircle(x + 28, base + 6, 4);
      break;
    case 'centrifuge':
      for (let i = 0; i < 5; i += 1) {
        graphics.fillStyle(i % 2 ? COLORS.slate2 : COLORS.slate1, 1);
        graphics.lineStyle(1, COLORS.slateEdge, 0.8);
        graphics.fillEllipse(x, base + 18 - i * 6, 24 - i * 1.4, 6);
        graphics.strokeEllipse(x, base + 18 - i * 6, 24 - i * 1.4, 6);
      }
      graphics.fillStyle(0xf4e5b8, 1);
      graphics.fillCircle(x, base - 14, 5);
      break;
    case 'distiller':
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.fillRoundedRect(x - 7, base - 14, 14, 38, 3);
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.fillEllipse(x, base - 14, 18, 6);
      graphics.fillEllipse(x, base + 24, 18, 6);
      graphics.fillStyle(COLORS.heat, 0.8);
      graphics.fillRect(x - 5, base + 11, 10, 5);
      graphics.fillStyle(COLORS.slate3, 1);
      graphics.fillRoundedRect(x + 7, base - 4, 22, 5, 2);
      graphics.fillStyle(0x6f5a31, 1);
      graphics.fillEllipse(x + 31, base + 4, 4, 6);
      break;
    case 'solidifier':
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.fillRoundedRect(x - 28, base + 6, 56, 17, 3);
      graphics.fillStyle(0x2c2119, 0.9);
      graphics.fillRoundedRect(x - 18, base + 1, 36, 7, 2);
      graphics.fillStyle(0x303741, 1);
      graphics.fillRoundedRect(x - 11, base - 10, 22, 10, 2);
      graphics.fillStyle(0x232322, 0.9);
      graphics.fillRect(x - 15, base + 13, 30, 4);
      break;
    case 'reactor':
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.fillRoundedRect(x - 20, base - 8, 24, 30, 3);
      graphics.fillStyle(COLORS.water, 0.82);
      graphics.fillRoundedRect(x - 16, base, 16, 15, 2);
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.fillRoundedRect(x + 4, base + 2, 23, 5, 2);
      graphics.fillStyle(COLORS.heatDeep, 1);
      graphics.fillCircle(x + 30, base + 4, 6);
      break;
    case 'bender':
      graphics.fillStyle(COLORS.slate3, 1);
      graphics.fillRoundedRect(x - 4, base - 14, 8, 30, 2);
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.fillRoundedRect(x - 16, base + 14, 32, 7, 2);
      fillPolygon(graphics, [{ x: x - 24, y: base + 22 }, { x, y: base + 22 }, { x: x + 8, y: base + 14 }, { x: x + 26, y: base + 14 }, { x: x + 26, y: base + 17 }, { x: x + 10, y: base + 17 }, { x: x + 2, y: base + 25 }, { x: x - 24, y: base + 25 }], COLORS.plate, 1, 0x8f7752);
      break;
    case 'rolling':
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.lineStyle(1, COLORS.slateEdge, 1);
      graphics.fillRoundedRect(x - 27, base + 2, 54, 8, 4);
      graphics.strokeRoundedRect(x - 27, base + 2, 54, 8, 4);
      graphics.fillRoundedRect(x - 27, base + 16, 54, 8, 4);
      graphics.strokeRoundedRect(x - 27, base + 16, 54, 8, 4);
      graphics.fillStyle(COLORS.plate, 1);
      graphics.fillRect(x - 34, base + 12, 68, 4);
      graphics.fillStyle(COLORS.cyan, 1);
      graphics.fillCircle(x - 23, base + 6, 2);
      break;
    case 'orewasher':
      fillPolygon(graphics, [{ x: x - 29, y: base - 5 }, { x: x + 29, y: base - 5 }, { x: x + 23, y: base + 20 }, { x: x - 23, y: base + 20 }], COLORS.slate2, 1, COLORS.slateEdge);
      fillPolygon(graphics, [{ x: x - 24, y: base - 1 }, { x: x + 24, y: base - 1 }, { x: x + 20, y: base + 14 }, { x: x - 20, y: base + 14 }], COLORS.water, 0.84);
      drawGear(graphics, x - 13, base - 4, 5, 0xb29972, COLORS.cyan);
      drawGear(graphics, x + 13, base - 4, 5, 0xb29972, COLORS.cyan);
      break;
    case 'drill':
      if (active) {
        graphics.fillStyle(COLORS.cyanGlow, 0.14 + pulse * 0.16);
        graphics.fillEllipse(x, base + 29, 30 + pulse * 5, 14 + pulse * 3);
      }
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.lineStyle(1, COLORS.slateEdge, 1);
      graphics.fillRoundedRect(x - 15, base - 10, 30, 24, 3);
      graphics.strokeRoundedRect(x - 15, base - 10, 30, 24, 3);
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.fillRect(x - 15, base - 10, 30, 6);
      graphics.fillStyle(COLORS.slate3, 1);
      graphics.fillRect(x - 4, base + 14, 8, 9);
      {
        const bitOffset = active ? Math.sin(phase * Math.PI * 6) * 2 : 0;
        fillPolygon(graphics, [{ x: x - 6, y: base + 23 + bitOffset }, { x: x + 6, y: base + 23 + bitOffset }, { x, y: base + 43 + bitOffset }], active ? COLORS.cyan : COLORS.slate1, 1, COLORS.slateEdge);
        if (active) {
          graphics.lineStyle(2, COLORS.slateEdge, 0.8);
          graphics.lineBetween(x - 4, base + 28 + bitOffset, x + 4, base + 33 + bitOffset);
          graphics.lineBetween(x + 4, base + 31 + bitOffset, x - 4, base + 36 + bitOffset);
        }
      }
      break;
    case 'excavator':
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.fillRoundedRect(x - 12, base + 10, 24, 16, 3);
      graphics.lineStyle(6, COLORS.slate1, 1);
      graphics.lineBetween(x - 3, base + 10, x - 19, base - 13);
      graphics.lineStyle(6, COLORS.slate2, 1);
      graphics.lineBetween(x - 19, base - 13, x + 12, base - 6);
      fillPolygon(graphics, [{ x: x + 12, y: base - 6 }, { x: x + 28, y: base + 5 }, { x: x + 18, y: base + 12 }], COLORS.slate1, 1, COLORS.slateEdge);
      graphics.fillStyle(COLORS.cyan, 1);
      graphics.fillCircle(x - 19, base - 13, 3);
      break;
    case 'pump':
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.lineStyle(1, COLORS.slateEdge, 1);
      graphics.fillEllipse(x, base + 8, 36, 34);
      graphics.strokeEllipse(x, base + 8, 36, 34);
      graphics.lineStyle(2, COLORS.cyan, 0.8);
      graphics.lineBetween(x - 16, base + 8, x + 16, base + 8);
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.fillRoundedRect(x + 15, base + 14, 27, 6, 2);
      graphics.fillStyle(COLORS.water, 1);
      graphics.fillEllipse(x + 42, base + 22, 6, 10);
      break;
    case 'controller':
      graphics.fillStyle(COLORS.slate3, 1);
      graphics.fillEllipse(x, base + 25, 26, 8);
      graphics.fillStyle(COLORS.violet, 1);
      graphics.fillCircle(x, base + 9, 12);
      graphics.fillStyle(COLORS.violetGlow, 0.62);
      graphics.fillCircle(x - 4, base + 5, 4);
      break;
    case 'netctrl':
    case 'netcap':
      graphics.fillStyle(COLORS.slate3, 1);
      graphics.fillRoundedRect(x - 15, base - 12, 30, 37, 2);
      for (let i = 0; i < 5; i += 1) {
        graphics.fillStyle(COLORS.slate1, 1);
        graphics.fillRoundedRect(x - 11, base - 6 + i * 6, 22, 4, 1);
        graphics.fillStyle(i < 3 ? COLORS.violetGlow : 0x695278, 1);
        graphics.fillCircle(x - 8, base - 4 + i * 6, 1.2);
      }
      break;
    case 'storage':
      graphics.fillStyle(0xd9d0b5, 1);
      graphics.fillRoundedRect(x - 21, base - 4, 42, 29, 4);
      graphics.fillStyle(COLORS.cyan, 1);
      graphics.fillRect(x - 21, base + 9, 42, 4);
      fillPolygon(graphics, [{ x: x - 10, y: base - 11 }, { x, y: base - 20 }, { x: x + 10, y: base - 11 }, { x, y: base - 3 }], COLORS.slate1);
      break;
    case 'storage_tank':
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.lineStyle(1, COLORS.slateEdge, 1);
      graphics.fillRoundedRect(x - 18, base - 12, 36, 38, 7);
      graphics.strokeRoundedRect(x - 18, base - 12, 36, 38, 7);
      graphics.fillStyle(COLORS.water, 0.86);
      graphics.fillRoundedRect(x - 14, base + 4, 28, 17, 4);
      graphics.fillStyle(0xcff4ff, 0.72);
      graphics.fillEllipse(x - 5, base + 9, 14, 4);
      graphics.lineStyle(3, COLORS.slate1, 1);
      graphics.lineBetween(x - 25, base + 7, x - 18, base + 7);
      graphics.lineBetween(x + 18, base + 14, x + 25, base + 14);
      break;
    case 'battery_buffer':
      if (active) {
        graphics.fillStyle(COLORS.power, 0.13 + pulse * 0.18);
        graphics.fillCircle(x, base + 8, 26 + pulse * 5);
      }
      graphics.fillStyle(COLORS.slate3, 1);
      graphics.fillRoundedRect(x - 22, base - 7, 44, 31, 4);
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.fillRoundedRect(x - 17, base - 2, 34, 21, 3);
      graphics.fillStyle(active ? COLORS.heatLight : COLORS.power, 1);
      graphics.fillRect(x - 10, base + 4, 6, 10);
      graphics.fillRect(x - 1, base + 4, 6, 10);
      graphics.fillRect(x + 8, base + 4, 6, 10);
      graphics.lineStyle(2, COLORS.slate3, 1);
      graphics.lineBetween(x + 20, base + 3, x + 28, base + 3);
      graphics.lineBetween(x - 28, base + 14, x - 20, base + 14);
      break;
    case 'turbine':
      if (active) {
        graphics.fillStyle(COLORS.power, 0.12 + pulse * 0.12);
        graphics.fillEllipse(x, base + 8, 62 + pulse * 6, 24 + pulse * 4);
      }
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.fillRoundedRect(x - 28, base + 6, 56, 18, 4);
      graphics.fillStyle(COLORS.slate3, 1);
      graphics.fillRoundedRect(x - 26, base - 6, 9, 16, 2);
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.fillRoundedRect(x - 23, base - 24, 7, 22, 2);
      graphics.fillStyle(COLORS.slate3, 1);
      graphics.fillEllipse(x - 19.5, base - 24, 13, 5);
      if (active) {
        for (let i = 0; i < 4; i += 1) {
          const drift = (phase * 28 + i * 9) % 28;
          const smokeX = x - 20 + Math.sin(phase * Math.PI * 2 + i) * 4 + i * 1.5;
          const smokeY = base - 29 - drift;
          const smokeAlpha = Math.max(0, 0.36 - drift / 84);
          graphics.fillStyle(0xd7d3c8, smokeAlpha);
          graphics.fillEllipse(smokeX, smokeY, 10 + i * 1.4 + drift * 0.18, 5 + i * 0.6 + drift * 0.1);
        }
      }
      graphics.lineStyle(2, active ? COLORS.heatLight : COLORS.slate1, active ? 0.9 : 0.7);
      graphics.lineBetween(x - 18, base + 10, x + 18, base + 10);
      graphics.lineBetween(x - 12, base + 15, x + 24, base + 15);
      break;
  }
}

function drawHatchRing(graphics: Phaser.GameObjects.Graphics, x: number, y: number, slots: SlotGrid, showEmpty = true): void {
  const wheel = showEmpty ? hatchWheelMetrics(slots) : { ring: 32, socketSize: 10 };
  EDGES.forEach((edge) => {
    const edgeSlots = slots[edge.id] ?? [];
    slotOffsets(edgeSlots.length).forEach((offset, slotIndex) => {
      const angle = (Math.PI / 180) * (edge.angle + offset * 18);
      const typeId = edgeSlots[slotIndex] ?? 'empty';
      if (!showEmpty && typeId === 'empty') return;
      const chipX = x + Math.sin(angle) * wheel.ring;
      const chipY = y - 18 - Math.cos(angle) * wheel.ring * WORLD_TILT;
      drawHatchSocket(graphics, chipX, chipY, typeId, wheel.socketSize, typeId === 'empty' ? 0.5 : 0.95);
    });
  });
}

function hatchWheelMetrics(slots: SlotGrid): { ring: number; socketSize: number } {
  const slotCount = Object.values(slots).reduce((total, edgeSlots) => total + edgeSlots.length, 0);
  if (slotCount <= 4) return { ring: 32, socketSize: 10 };
  if (slotCount <= 6) return { ring: 37, socketSize: 10 };
  if (slotCount <= 12) return { ring: 44, socketSize: 11 };
  return { ring: 51, socketSize: 12 };
}

function slotOffsets(count: number): number[] {
  if (count <= 0) return [];
  if (count <= 1) return [0];
  if (count === 2) return [-0.55, 0.55];
  return [-1, 0, 1];
}

function drawHatchSocket(graphics: Phaser.GameObjects.Graphics, x: number, y: number, typeId: keyof typeof HATCH_TYPES, size: number, alpha: number): void {
  const hatch = HATCH_TYPES[typeId];
  if (typeId === 'empty') {
    graphics.fillStyle(hatch.color, alpha);
    graphics.lineStyle(1, 0xd7cab0, 0.45);
    graphics.fillRoundedRect(x - size / 2, y - size / 2, size, size, 3);
    graphics.strokeRoundedRect(x - size / 2, y - size / 2, size, size, 3);
    return;
  }

  const accent = hatchDirectionColor(typeId);
  graphics.fillStyle(0x6d7483, alpha);
  graphics.fillRoundedRect(x - size / 2, y - size / 2, size, size, 2);
  graphics.fillStyle(0xb8bfcc, alpha);
  graphics.fillRoundedRect(x - size * 0.36, y - size * 0.36, size * 0.72, size * 0.72, 1.5);
  graphics.fillStyle(0x2d3032, 0.95);
  graphics.fillRoundedRect(x - size * 0.2, y - size * 0.2, size * 0.4, size * 0.4, 1);
  graphics.fillStyle(accent, alpha);

  if (hatch.direction === 'in') {
    fillPolygon(graphics, [{ x, y: y - size * 0.26 }, { x: x - 2, y: y - size * 0.44 }, { x: x + 2, y: y - size * 0.44 }], accent, alpha);
    fillPolygon(graphics, [{ x, y: y + size * 0.26 }, { x: x - 2, y: y + size * 0.44 }, { x: x + 2, y: y + size * 0.44 }], accent, alpha);
    fillPolygon(graphics, [{ x: x - size * 0.26, y }, { x: x - size * 0.44, y: y - 2 }, { x: x - size * 0.44, y: y + 2 }], accent, alpha);
    fillPolygon(graphics, [{ x: x + size * 0.26, y }, { x: x + size * 0.44, y: y - 2 }, { x: x + size * 0.44, y: y + 2 }], accent, alpha);
    return;
  }

  if (hatch.direction === 'out') {
    fillPolygon(graphics, [{ x, y: y - size * 0.48 }, { x: x - 2, y: y - size * 0.3 }, { x: x + 2, y: y - size * 0.3 }], accent, alpha);
    fillPolygon(graphics, [{ x, y: y + size * 0.48 }, { x: x - 2, y: y + size * 0.3 }, { x: x + 2, y: y + size * 0.3 }], accent, alpha);
    fillPolygon(graphics, [{ x: x - size * 0.48, y }, { x: x - size * 0.3, y: y - 2 }, { x: x - size * 0.3, y: y + 2 }], accent, alpha);
    fillPolygon(graphics, [{ x: x + size * 0.48, y }, { x: x + size * 0.3, y: y - 2 }, { x: x + size * 0.3, y: y + 2 }], accent, alpha);
  }
}

function hatchDirectionColor(typeId: keyof typeof HATCH_TYPES): number {
  const direction = HATCH_TYPES[typeId].direction;
  if (direction === 'in') return 0x2468b8;
  if (direction === 'out') return 0xf28c28;
  return HATCH_TYPES[typeId].color;
}

function drawGear(graphics: Phaser.GameObjects.Graphics, x: number, y: number, radius: number, fill: number, hub: number): void {
  graphics.fillStyle(COLORS.slate3, 1);
  for (let i = 0; i < 10; i += 1) {
    const angle = (Math.PI * 2 * i) / 10;
    graphics.fillRoundedRect(x + Math.cos(angle) * (radius + 3) - 2, y + Math.sin(angle) * (radius * 0.58 + 3) - 2, 4, 4, 1);
  }

  graphics.fillStyle(fill, 1);
  graphics.lineStyle(1, COLORS.slateEdge, 1);
  graphics.fillEllipse(x, y, radius * 2, radius * 1.16);
  graphics.strokeEllipse(x, y, radius * 2, radius * 1.16);
  graphics.fillStyle(hub, 1);
  graphics.fillCircle(x, y, Math.max(2, radius * 0.22));
}

function trimColorFor(family: MachineFamily): number {
  if (family === 'network') return COLORS.violet;
  if (family === 'power') return COLORS.power;
  if (family === 'logistics') return COLORS.logistics;
  return COLORS.cyan;
}

function strokeHex(graphics: Phaser.GameObjects.Graphics, x: number, y: number, size: number, color: number, width: number, alpha: number): void {
  graphics.lineStyle(width, color, alpha);
  const points = hexCorners(x, y, size, WORLD_TILT);
  graphics.beginPath();
  graphics.moveTo(points[0].x, points[0].y);
  points.slice(1).forEach((point) => graphics.lineTo(point.x, point.y));
  graphics.closePath();
  graphics.strokePath();
}

function polyline(graphics: Phaser.GameObjects.Graphics, points: Point[]): void {
  graphics.beginPath();
  graphics.moveTo(points[0].x, points[0].y);
  points.slice(1).forEach((point) => graphics.lineTo(point.x, point.y));
  graphics.strokePath();
}

function fillPolygon(
  graphics: Phaser.GameObjects.Graphics,
  points: Point[],
  color: number,
  alpha = 1,
  stroke?: number,
  strokeWidth = 1,
  strokeAlpha = 1,
): void {
  graphics.fillStyle(color, alpha);
  graphics.beginPath();
  graphics.moveTo(points[0].x, points[0].y);
  points.slice(1).forEach((point) => graphics.lineTo(point.x, point.y));
  graphics.closePath();
  graphics.fillPath();

  if (stroke !== undefined) {
    graphics.lineStyle(strokeWidth, stroke, strokeAlpha);
    graphics.strokePath();
  }
}
