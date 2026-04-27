import Phaser from 'phaser';
import { DEPOSITS, EDGES, HATCH_TYPES, type DepositDef, type DepositPlacement, type HatchTypeId, type MachineDef, type MachineId, type SlotGrid, type TerrainDef } from '../data';
import { hexCorners, type PixelCoord } from '../hex';

export const WORLD_HEX_SIZE = 58;
export const WORLD_TILT = 0.58;

const COLORS = {
  ink: 0x2e261b,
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
  violet: 0x9d63d9,
  violetGlow: 0xd0a4ff,
  power: 0xf58b4a,
  logistics: 0xd9a85f,
};

const TIER_LEDS: Record<number, number> = {
  0: 0x7c7a72,
  1: 0x62d17c,
  2: 0x72d5eb,
  3: 0xc95be8,
  4: 0xefc75b,
  5: 0xffffff,
};

export function drawHexTile(graphics: Phaser.GameObjects.Graphics, x: number, y: number, terrain: TerrainDef, selected: boolean): void {
  const points = hexCorners(x, y, WORLD_HEX_SIZE, WORLD_TILT);
  drawPolygon(graphics, points, terrain.base, 1, terrain.edge, 1.2, 1);

  graphics.lineStyle(1, terrain.accent, 0.35);
  graphics.beginPath();
  graphics.moveTo(points[3].x, points[3].y - 1);
  graphics.lineTo(points[2].x, points[2].y - 1);
  graphics.lineTo(points[1].x, points[1].y - 1);
  graphics.lineTo(points[0].x, points[0].y - 1);
  graphics.strokePath();

  drawTerrainDetails(graphics, x, y, terrain);

  if (selected) {
    graphics.lineStyle(3, COLORS.cyan, 0.95);
    strokePolygon(graphics, hexCorners(x, y, WORLD_HEX_SIZE + 4, WORLD_TILT));
    graphics.lineStyle(8, COLORS.cyanGlow, 0.18);
    strokePolygon(graphics, hexCorners(x, y, WORLD_HEX_SIZE + 7, WORLD_TILT));
  }
}

export function drawDeposit(graphics: Phaser.GameObjects.Graphics, x: number, y: number, placement: DepositPlacement): void {
  const deposit = DEPOSITS[placement.depositId];
  graphics.fillStyle(COLORS.shadow, 0.28);
  graphics.fillEllipse(x, y + 27, 54, 12);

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
): void {
  drawMachineBase(graphics, x, y, machine, tier);
  drawMachineRig(graphics, x, y, machine.id);

  if (selected) {
    drawHatchSlots(graphics, x, y + 2, slots);
  }
}

function drawTerrainDetails(graphics: Phaser.GameObjects.Graphics, x: number, y: number, terrain: TerrainDef): void {
  graphics.lineStyle(1.2, terrain.accent, 0.52);

  if (terrain.id === 'water') {
    graphics.beginPath();
    graphics.moveTo(x - 24, y - 5);
    graphics.lineTo(x - 12, y - 10);
    graphics.lineTo(x, y - 5);
    graphics.lineTo(x + 12, y);
    graphics.lineTo(x + 24, y - 5);
    graphics.strokePath();
    graphics.beginPath();
    graphics.moveTo(x - 18, y + 10);
    graphics.lineTo(x - 6, y + 5);
    graphics.lineTo(x + 6, y + 10);
    graphics.lineTo(x + 14, y + 14);
    graphics.lineTo(x + 22, y + 10);
    graphics.strokePath();
    return;
  }

  if (terrain.id === 'grass') {
    graphics.lineStyle(1, terrain.accent, 0.68);
    [[-22, -6], [-5, 10], [18, -4], [28, 13]].forEach(([dx, dy]) => {
      graphics.lineBetween(x + dx, y + dy, x + dx + 2, y + dy - 7);
      graphics.lineBetween(x + dx + 2, y + dy, x + dx + 4, y + dy - 6);
    });
    return;
  }

  if (terrain.id === 'rock') {
    graphics.lineStyle(1, terrain.edge, 0.55);
    graphics.lineBetween(x - 30, y - 2, x - 14, y + 8);
    graphics.lineBetween(x - 14, y + 8, x - 4, y - 5);
    graphics.lineBetween(x + 8, y + 13, x + 27, y + 2);
    return;
  }

  if (terrain.id === 'sand' || terrain.id === 'dirt' || terrain.id === 'shore') {
    graphics.fillStyle(terrain.edge, 0.35);
    graphics.fillCircle(x - 22, y + 2, 1.3);
    graphics.fillCircle(x + 8, y - 12, 1.1);
    graphics.fillCircle(x + 24, y + 12, 1.1);
  }
}

function drawOreDeposit(graphics: Phaser.GameObjects.Graphics, x: number, y: number, deposit: DepositDef, richness: number): void {
  const count = richness + 1;

  for (let i = 0; i < count; i += 1) {
    const dx = (i - (count - 1) / 2) * 13;
    const dy = i % 2 === 0 ? 9 : 3;
    const radius = 12 - i * 0.8;
    graphics.fillStyle(deposit.color, 1);
    graphics.lineStyle(1, deposit.vein, 0.9);
    graphics.fillEllipse(x + dx, y + dy, radius * 1.8, radius * 1.3);
    graphics.strokeEllipse(x + dx, y + dy, radius * 1.8, radius * 1.3);
    graphics.fillStyle(deposit.spec, 0.8);
    graphics.fillEllipse(x + dx - 3, y + dy - 4, radius * 0.55, radius * 0.2);
  }
}

function drawCrystalDeposit(graphics: Phaser.GameObjects.Graphics, x: number, y: number, deposit: DepositDef, richness: number): void {
  const count = richness + 1;

  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count + 0.2;
    const cx = x + Math.cos(angle) * 13;
    const cy = y + 13 + Math.sin(angle) * 4;
    const height = 28 + i * 2;
    const width = 8 + i;
    graphics.fillStyle(deposit.color, 1);
    graphics.lineStyle(1, deposit.vein, 0.9);
    graphics.beginPath();
    graphics.moveTo(cx, cy - height);
    graphics.lineTo(cx + width, cy);
    graphics.lineTo(cx, cy + 5);
    graphics.lineTo(cx - width, cy);
    graphics.closePath();
    graphics.fillPath();
    graphics.strokePath();
    graphics.fillStyle(deposit.spec, 0.52);
    graphics.fillTriangle(cx, cy - height, cx + width, cy, cx, cy + 5);
  }
}

function drawMachineBase(graphics: Phaser.GameObjects.Graphics, x: number, y: number, machine: MachineDef, tier: number): void {
  const topY = y + 6;
  const hx = 38;
  const hy = 15;
  const depth = 24;
  const r = { x: x + hx, y: topY };
  const tr = { x: x + hx * 0.5, y: topY - hy };
  const tl = { x: x - hx * 0.5, y: topY - hy };
  const l = { x: x - hx, y: topY };
  const bl = { x: x - hx * 0.5, y: topY + hy };
  const br = { x: x + hx * 0.5, y: topY + hy };

  graphics.fillStyle(COLORS.shadow, 0.33);
  graphics.fillEllipse(x, topY + depth + 8, hx * 2.1, hy * 1.8);

  drawPolygon(graphics, [l, bl, { x: bl.x, y: bl.y + depth }, { x: l.x, y: l.y + depth }], COLORS.plinth2, 1);
  drawPolygon(graphics, [bl, br, { x: br.x, y: br.y + depth }, { x: bl.x, y: bl.y + depth }], COLORS.plinth1, 1);
  drawPolygon(graphics, [br, r, { x: r.x, y: r.y + depth }, { x: br.x, y: br.y + depth }], COLORS.plinth3, 1);

  const trim = trimColorFor(machine.family);
  graphics.lineStyle(2 + Math.min(2, tier * 0.35), trim, 0.95);
  graphics.beginPath();
  graphics.moveTo(l.x, l.y + depth * 0.3);
  graphics.lineTo(bl.x, bl.y + depth * 0.3);
  graphics.lineTo(br.x, br.y + depth * 0.3);
  graphics.lineTo(r.x, r.y + depth * 0.3);
  graphics.strokePath();

  if (tier >= 2) {
    graphics.lineStyle(7, trim, 0.16 + tier * 0.04);
    graphics.beginPath();
    graphics.moveTo(l.x, l.y + depth * 0.3);
    graphics.lineTo(bl.x, bl.y + depth * 0.3);
    graphics.lineTo(br.x, br.y + depth * 0.3);
    graphics.lineTo(r.x, r.y + depth * 0.3);
    graphics.strokePath();
  }

  const notchCount = Math.min(5, tier);
  graphics.fillStyle(TIER_LEDS[tier] ?? TIER_LEDS[0], 1);
  for (let i = 0; i < notchCount; i += 1) {
    const t = (i + 1) / (notchCount + 1);
    const nx = Phaser.Math.Linear(bl.x, br.x, t);
    const ny = Phaser.Math.Linear(bl.y, br.y, t) + depth * 0.17;
    graphics.fillRoundedRect(nx - 2, ny - 2, 4, 5, 1);
  }

  graphics.fillStyle(COLORS.panel, 1);
  graphics.lineStyle(1, COLORS.plinthEdge, 0.9);
  graphics.fillRoundedRect(x - 6, bl.y + depth * 0.5, 12, 9, 2);
  graphics.strokeRoundedRect(x - 6, bl.y + depth * 0.5, 12, 9, 2);
  graphics.fillStyle(TIER_LEDS[tier] ?? TIER_LEDS[0], 1);
  graphics.fillCircle(x - 2, bl.y + depth * 0.5 + 4, 1.4);

  drawPolygon(graphics, [r, tr, tl, l, bl, br], COLORS.plinthTop, 1, COLORS.plinthEdge, 1, 0.95);
  graphics.lineStyle(1.2, 0xffffff, 0.22);
  graphics.beginPath();
  graphics.moveTo(l.x + 2, l.y - 1);
  graphics.lineTo(tl.x, tl.y + 1);
  graphics.lineTo(tr.x, tr.y + 1);
  graphics.lineTo(r.x - 2, r.y - 1);
  graphics.strokePath();
}

function drawMachineRig(graphics: Phaser.GameObjects.Graphics, x: number, y: number, id: MachineId): void {
  const anchorY = y - 7;

  switch (id) {
    case 'smelter':
      drawPosts(graphics, x, anchorY, COLORS.slate2);
      graphics.fillStyle(COLORS.slate3, 1);
      graphics.fillEllipse(x, anchorY - 13, 46, 16);
      graphics.fillStyle(COLORS.heat, 1);
      graphics.fillEllipse(x, anchorY - 14, 32, 9);
      graphics.fillStyle(0xffd58a, 0.85);
      graphics.fillEllipse(x, anchorY - 15, 20, 5);
      graphics.lineStyle(2, COLORS.slate1, 1);
      graphics.strokeEllipse(x, anchorY - 13, 46, 16);
      break;
    case 'macerator':
      drawCog(graphics, x, anchorY - 16, 18, COLORS.slate1, COLORS.cyan);
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.fillRoundedRect(x - 32, anchorY - 34, 22, 14, 2);
      break;
    case 'assembler':
      graphics.lineStyle(4, COLORS.slate3, 1);
      graphics.lineBetween(x, anchorY - 35, x - 29, anchorY - 24);
      graphics.lineBetween(x, anchorY - 35, x + 29, anchorY - 24);
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.fillCircle(x, anchorY - 36, 7);
      graphics.fillStyle(COLORS.cyan, 1);
      graphics.fillCircle(x, anchorY - 36, 3);
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.fillCircle(x - 30, anchorY - 24, 5);
      graphics.fillCircle(x + 30, anchorY - 24, 5);
      break;
    case 'centrifuge':
      for (let i = 0; i < 5; i += 1) {
        graphics.fillStyle(i % 2 === 0 ? COLORS.slate1 : COLORS.slate2, 1);
        graphics.lineStyle(1, COLORS.slateEdge, 0.8);
        graphics.fillEllipse(x, anchorY - 13 - i * 7, 26 - i, 8);
        graphics.strokeEllipse(x, anchorY - 13 - i * 7, 26 - i, 8);
      }
      graphics.fillStyle(0xf4e5b8, 1);
      graphics.fillCircle(x, anchorY - 44, 5);
      break;
    case 'reactor':
      drawTank(graphics, x - 8, anchorY - 30, 24, 31, 0x62abc4);
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.fillRoundedRect(x + 5, anchorY - 25, 22, 6, 2);
      graphics.fillStyle(COLORS.heatDeep, 1);
      graphics.fillCircle(x + 31, anchorY - 22, 6);
      break;
    case 'bender':
      graphics.fillStyle(COLORS.slate3, 1);
      graphics.fillRoundedRect(x - 4, anchorY - 42, 8, 28, 2);
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.fillRoundedRect(x - 15, anchorY - 18, 30, 7, 2);
      graphics.fillStyle(0xd6cba5, 1);
      graphics.fillTriangle(x - 22, anchorY - 7, x + 1, anchorY - 7, x + 9, anchorY - 15);
      graphics.fillTriangle(x + 1, anchorY - 7, x + 26, anchorY - 7, x + 9, anchorY - 15);
      break;
    case 'rolling':
      drawRoller(graphics, x, anchorY - 28);
      drawRoller(graphics, x, anchorY - 13);
      graphics.fillStyle(0xd6cba5, 1);
      graphics.fillRect(x - 34, anchorY - 22, 68, 4);
      break;
    case 'orewasher':
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.lineStyle(1, COLORS.slateEdge, 1);
      graphics.fillPoints([{ x: x - 30, y: anchorY - 34 }, { x: x + 30, y: anchorY - 34 }, { x: x + 24, y: anchorY - 11 }, { x: x - 24, y: anchorY - 11 }], true);
      graphics.strokePoints([{ x: x - 30, y: anchorY - 34 }, { x: x + 30, y: anchorY - 34 }, { x: x + 24, y: anchorY - 11 }, { x: x - 24, y: anchorY - 11 }], true);
      graphics.fillStyle(0x6ec3df, 0.85);
      graphics.fillPoints([{ x: x - 25, y: anchorY - 30 }, { x: x + 25, y: anchorY - 30 }, { x: x + 20, y: anchorY - 16 }, { x: x - 20, y: anchorY - 16 }], true);
      drawCog(graphics, x - 13, anchorY - 32, 5, 0xb29972, COLORS.cyan);
      drawCog(graphics, x + 13, anchorY - 32, 5, 0xb29972, COLORS.cyan);
      break;
    case 'drill':
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.lineStyle(1, COLORS.slateEdge, 1);
      graphics.fillRoundedRect(x - 16, anchorY - 43, 32, 25, 3);
      graphics.strokeRoundedRect(x - 16, anchorY - 43, 32, 25, 3);
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.fillRect(x - 16, anchorY - 43, 32, 7);
      graphics.fillStyle(COLORS.slate3, 1);
      graphics.fillRect(x - 4, anchorY - 17, 8, 10);
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.fillTriangle(x - 7, anchorY - 7, x + 7, anchorY - 7, x, anchorY + 14);
      graphics.lineStyle(1, COLORS.slateEdge, 1);
      graphics.lineBetween(x - 6, anchorY - 2, x + 5, anchorY + 3);
      graphics.lineBetween(x - 5, anchorY + 5, x + 4, anchorY + 10);
      break;
    case 'excavator':
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.fillRoundedRect(x - 13, anchorY - 25, 26, 17, 3);
      graphics.lineStyle(5, COLORS.slate1, 1);
      graphics.lineBetween(x - 3, anchorY - 24, x - 20, anchorY - 47);
      graphics.lineBetween(x - 20, anchorY - 47, x + 10, anchorY - 40);
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.fillTriangle(x + 10, anchorY - 40, x + 26, anchorY - 29, x + 15, anchorY - 24);
      graphics.fillStyle(COLORS.cyan, 1);
      graphics.fillCircle(x - 20, anchorY - 47, 3);
      break;
    case 'pump':
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.lineStyle(1, COLORS.slateEdge, 1);
      graphics.fillEllipse(x, anchorY - 24, 36, 30);
      graphics.strokeEllipse(x, anchorY - 24, 36, 30);
      graphics.lineStyle(2, COLORS.cyan, 0.8);
      graphics.beginPath();
      graphics.moveTo(x - 16, anchorY - 24);
      graphics.lineTo(x - 8, anchorY - 30);
      graphics.lineTo(x, anchorY - 31);
      graphics.lineTo(x + 8, anchorY - 30);
      graphics.lineTo(x + 16, anchorY - 24);
      graphics.strokePath();
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.fillRoundedRect(x + 16, anchorY - 20, 24, 7, 2);
      graphics.fillStyle(0x69b9dc, 1);
      graphics.fillEllipse(x + 40, anchorY - 9, 5, 8);
      break;
    case 'controller':
      graphics.fillStyle(COLORS.slate3, 1);
      graphics.fillEllipse(x, anchorY - 8, 26, 9);
      graphics.fillStyle(COLORS.violet, 1);
      graphics.fillCircle(x, anchorY - 28, 12);
      graphics.fillStyle(COLORS.violetGlow, 0.6);
      graphics.fillCircle(x - 4, anchorY - 32, 4);
      graphics.lineStyle(1, COLORS.violetGlow, 0.5);
      graphics.strokeCircle(x, anchorY - 28, 18);
      break;
    case 'netctrl':
    case 'netcap':
      graphics.fillStyle(COLORS.slate3, 1);
      graphics.lineStyle(1, COLORS.slateEdge, 1);
      graphics.fillRoundedRect(x - 15, anchorY - 45, 30, 38, 3);
      graphics.strokeRoundedRect(x - 15, anchorY - 45, 30, 38, 3);
      for (let i = 0; i < 5; i += 1) {
        graphics.fillStyle(COLORS.slate1, 1);
        graphics.fillRoundedRect(x - 11, anchorY - 39 + i * 6, 22, 4, 1);
        graphics.fillStyle(i < 3 ? COLORS.violetGlow : 0x695278, 1);
        graphics.fillCircle(x - 8, anchorY - 37 + i * 6, 1.2);
      }
      break;
    case 'storage':
      graphics.fillStyle(0xd9d0b5, 1);
      graphics.lineStyle(1, COLORS.plinthEdge, 1);
      graphics.fillRoundedRect(x - 21, anchorY - 34, 42, 28, 4);
      graphics.strokeRoundedRect(x - 21, anchorY - 34, 42, 28, 4);
      graphics.fillStyle(COLORS.cyan, 1);
      graphics.fillRect(x - 21, anchorY - 21, 42, 4);
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.fillTriangle(x - 10, anchorY - 40, x, anchorY - 48, x + 10, anchorY - 40);
      break;
    case 'turbine':
      graphics.fillStyle(COLORS.slate2, 1);
      graphics.fillRoundedRect(x - 28, anchorY - 28, 56, 18, 4);
      graphics.fillStyle(COLORS.slate1, 1);
      graphics.lineStyle(1, COLORS.slateEdge, 1);
      graphics.fillCircle(x - 14, anchorY - 30, 9);
      graphics.strokeCircle(x - 14, anchorY - 30, 9);
      graphics.fillCircle(x + 10, anchorY - 30, 9);
      graphics.strokeCircle(x + 10, anchorY - 30, 9);
      graphics.fillStyle(COLORS.power, 1);
      graphics.fillCircle(x + 10, anchorY - 30, 4);
      graphics.fillStyle(COLORS.cyan, 1);
      graphics.fillCircle(x - 14, anchorY - 30, 4);
      break;
  }
}

function drawHatchSlots(graphics: Phaser.GameObjects.Graphics, x: number, y: number, slots: SlotGrid | undefined): void {
  if (!slots) return;

  const ring = 56;
  EDGES.forEach((edge) => {
    [-1, 0, 1].forEach((offset, slotIndex) => {
      const angle = Phaser.Math.DegToRad(edge.angle + offset * 18);
      const slotX = x + Math.sin(angle) * ring;
      const slotY = y + 11 - Math.cos(angle) * ring * WORLD_TILT;
      const typeId = slots[edge.id]?.[slotIndex] ?? 'empty';
      const hatch = HATCH_TYPES[typeId as HatchTypeId];
      const alpha = typeId === 'empty' ? 0.55 : 1;
      graphics.fillStyle(hatch.color, alpha);
      graphics.lineStyle(typeId === 'empty' ? 1 : 1.5, typeId === 'empty' ? 0xd7cab0 : 0xffffff, typeId === 'empty' ? 0.45 : 0.72);
      graphics.fillRoundedRect(slotX - 6, slotY - 6, 12, 12, 3);
      graphics.strokeRoundedRect(slotX - 6, slotY - 6, 12, 12, 3);
    });
  });
}

function trimColorFor(family: MachineDef['family']): number {
  if (family === 'network') return COLORS.violet;
  if (family === 'power') return COLORS.power;
  if (family === 'logistics') return COLORS.logistics;
  return COLORS.cyan;
}

function drawPosts(graphics: Phaser.GameObjects.Graphics, x: number, y: number, color: number): void {
  graphics.fillStyle(color, 1);
  graphics.fillRoundedRect(x - 28, y - 42, 5, 36, 1);
  graphics.fillRoundedRect(x + 23, y - 42, 5, 36, 1);
}

function drawCog(graphics: Phaser.GameObjects.Graphics, x: number, y: number, radius: number, color: number, hub: number): void {
  graphics.fillStyle(COLORS.slate3, 1);
  for (let i = 0; i < 10; i += 1) {
    const angle = (Math.PI * 2 * i) / 10;
    graphics.fillCircle(x + Math.cos(angle) * (radius + 3), y + Math.sin(angle) * (radius + 3) * 0.62, 3);
  }
  graphics.fillStyle(color, 1);
  graphics.lineStyle(1, COLORS.slateEdge, 1);
  graphics.fillEllipse(x, y, radius * 2, radius * 1.25);
  graphics.strokeEllipse(x, y, radius * 2, radius * 1.25);
  graphics.fillStyle(hub, 1);
  graphics.fillCircle(x, y, Math.max(2, radius * 0.25));
}

function drawTank(graphics: Phaser.GameObjects.Graphics, x: number, y: number, width: number, height: number, fluid: number): void {
  graphics.fillStyle(COLORS.slate1, 1);
  graphics.lineStyle(1, COLORS.slateEdge, 1);
  graphics.fillRoundedRect(x - width / 2, y - height / 2, width, height, 4);
  graphics.strokeRoundedRect(x - width / 2, y - height / 2, width, height, 4);
  graphics.fillStyle(fluid, 0.75);
  graphics.fillRoundedRect(x - width / 2 + 4, y - height / 2 + 10, width - 8, height - 14, 2);
  graphics.fillStyle(0xffffff, 0.25);
  graphics.fillRect(x - width / 2 + 5, y - height / 2 + 11, width - 10, 6);
}

function drawRoller(graphics: Phaser.GameObjects.Graphics, x: number, y: number): void {
  graphics.fillStyle(COLORS.slate1, 1);
  graphics.lineStyle(1, COLORS.slateEdge, 1);
  graphics.fillRoundedRect(x - 26, y - 5, 52, 10, 5);
  graphics.strokeRoundedRect(x - 26, y - 5, 52, 10, 5);
  graphics.fillStyle(COLORS.cyan, 1);
  graphics.fillCircle(x - 23, y, 2);
}

function drawPolygon(
  graphics: Phaser.GameObjects.Graphics,
  points: PixelCoord[],
  fill: number,
  alpha = 1,
  stroke?: number,
  strokeWidth = 1,
  strokeAlpha = 1,
): void {
  graphics.fillStyle(fill, alpha);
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

function strokePolygon(graphics: Phaser.GameObjects.Graphics, points: PixelCoord[]): void {
  graphics.beginPath();
  graphics.moveTo(points[0].x, points[0].y);
  points.slice(1).forEach((point) => graphics.lineTo(point.x, point.y));
  graphics.closePath();
  graphics.strokePath();
}
