import * as THREE from 'three';
import {
  DEPOSIT_PLACEMENTS,
  DEPOSITS,
  EDGES,
  HATCH_TYPES,
  INITIAL_PLACEMENTS,
  MACHINES,
  MAP_TILES,
  resolveTier,
  slotsForMachine,
  TERRAINS,
  type DepositPlacement,
  type DepositDef,
  type MachineDef,
  type MachineFamily,
  type MachineId,
  type MachinePlacement,
  type MapTile,
  type SlotGrid,
  type TerrainDef,
} from '../data';
import { hexKey, hexToPixel, isoProject } from '../hex';
import { FactorySimulation } from '../systems/factory';
import { HudController } from '../../ui/hud';

interface PositionedTile extends MapTile {
  x: number;
  y: number;
  screenY: number;
}

const HEX_SIZE = 55;
const ISO_TILT = 0.6;
const MACHINE_WIDTH = 104;
const MACHINE_HEIGHT = 88;
const MACHINE_TEXTURE_WIDTH = 130;
const MACHINE_TEXTURE_HEIGHT = 110;

const COLORS = {
  shadow: 0x2d2016,
  ink: 0x2c251d,
  slate1: 0x667080,
  slate2: 0x48515e,
  slate3: 0x303741,
  slateEdge: 0x202631,
  plinthTop: 0xc99b62,
  plinth1: 0xb68052,
  plinth2: 0x8f684a,
  plinth3: 0x70523e,
  cyan: 0x75d8ea,
  cyanGlow: 0xb8f4ff,
  heat: 0xf28c45,
  heatDeep: 0xbd4f2d,
  heatLight: 0xffd58a,
  violet: 0x9d63d9,
  violetGlow: 0xd0a4ff,
  power: 0xf58b4a,
  logistics: 0xd9a85f,
  panel: 0x3d342d,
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

const machineTextureCache = new Map<string, THREE.CanvasTexture>();
const depositTextureCache = new Map<string, THREE.CanvasTexture>();

export class ThreeGame {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 2000);
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly cameraTarget = new THREE.Vector2(0, 8);
  private readonly simulation = new FactorySimulation();
  private readonly hud: HudController;
  private readonly raycastTargets: THREE.Object3D[] = [];

  private worldGroup = new THREE.Group();
  private frameId = 0;
  private simulationId = 0;
  private placements: MachinePlacement[] = [];
  private slotsByKey = new Map<string, SlotGrid>();
  private selectedKey: string | null = '0,0';
  private buildMachineId: MachineId | null = null;
  private lastMessage = 'Click a machine or choose one from Build.';
  private dragStart: { x: number; y: number; target: THREE.Vector2 } | null = null;
  private didDrag = false;
  private zoom = 1;

  constructor(
    private readonly gameRoot: HTMLElement,
    hudRoot: HTMLElement,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.gameRoot.replaceChildren(this.renderer.domElement);

    this.hud = new HudController(hudRoot, {
      pickMachine: (machineId) => this.startBuild(machineId),
      cancelBuild: () => this.cancelBuild(),
      centerCamera: () => this.centerCamera(),
    });
  }

  start(): void {
    this.placements = INITIAL_PLACEMENTS.map((placement) => ({ ...placement }));
    this.slotsByKey.clear();
    this.placements.forEach((placement) => this.slotsByKey.set(hexKey(placement), slotsForMachine(placement.machineId)));

    this.bindEvents();
    this.resize();
    this.centerCamera(false);
    this.renderWorld();
    this.publishHudState();

    this.simulationId = window.setInterval(() => {
      const result = this.simulation.step(this.placements, this.slotsByKey);
      if (result.events.length > 0) this.lastMessage = result.events[0];
      this.publishHudState();
    }, 1000);

    this.renderLoop();
  }

  destroy(): void {
    const canvas = this.renderer.domElement;
    window.clearInterval(this.simulationId);
    window.cancelAnimationFrame(this.frameId);
    window.removeEventListener('resize', this.resize);
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointerleave', this.onPointerLeave);
    canvas.removeEventListener('wheel', this.onWheel);
    this.disposeObject(this.worldGroup);
    this.renderer.dispose();
    this.gameRoot.replaceChildren();
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.resize);
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  private readonly resize = (): void => {
    const width = Math.max(1, this.gameRoot.clientWidth);
    const height = Math.max(1, this.gameRoot.clientHeight);

    this.camera.left = -width / 2;
    this.camera.right = width / 2;
    this.camera.top = height / 2;
    this.camera.bottom = -height / 2;
    this.camera.zoom = this.zoom;
    this.camera.position.set(this.cameraTarget.x, this.cameraTarget.y, 1000);
    this.camera.lookAt(this.cameraTarget.x, this.cameraTarget.y, 0);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  private renderLoop = (): void => {
    this.frameId = window.requestAnimationFrame(this.renderLoop);
    this.renderer.render(this.scene, this.camera);
  };

  private renderWorld(): void {
    this.scene.remove(this.worldGroup);
    this.disposeObject(this.worldGroup);
    this.worldGroup = new THREE.Group();
    this.raycastTargets.length = 0;

    const positionedTiles = this.getPositionedTiles();
    const sortedTiles = [...positionedTiles].sort((a, b) => a.screenY - b.screenY || a.r - b.r);
    const placementByKey = new Map(this.placements.map((placement) => [hexKey(placement), placement]));
    const depositByKey = new Map(DEPOSIT_PLACEMENTS.map((deposit) => [hexKey(deposit), deposit]));

    sortedTiles.forEach((tile, index) => {
      const key = hexKey(tile);
      const terrain = TERRAINS[tile.terrain];
      const tileMesh = createHexTileMesh(terrain, key === this.selectedKey);
      tileMesh.position.set(tile.x, tile.y, 0);
      tileMesh.renderOrder = index * 10;
      markInteractive(tileMesh, key);
      this.worldGroup.add(tileMesh);
      this.raycastTargets.push(tileMesh);

      const details = createTerrainDetails(terrain, key);
      details.position.set(tile.x, tile.y, 1);
      details.renderOrder = index * 10 + 1;
      this.worldGroup.add(details);

      if (key === this.selectedKey) {
        const ring = createHexLine(HEX_SIZE + 4, COLORS.cyan, 0.96, 2);
        ring.position.set(tile.x, tile.y, 4);
        ring.renderOrder = index * 10 + 8;
        this.worldGroup.add(ring);
      }
    });

    sortedTiles.forEach((tile, index) => {
      const key = hexKey(tile);
      const deposit = depositByKey.get(key);
      if (!deposit || placementByKey.has(key)) return;
      const depositMesh = createDepositMesh(deposit, key);
      depositMesh.position.set(tile.x, tile.y + 4, 8);
      depositMesh.renderOrder = index * 10 + 4;
      this.worldGroup.add(depositMesh);
      this.raycastTargets.push(depositMesh);
    });

    sortedTiles.forEach((tile, index) => {
      const key = hexKey(tile);
      const placement = placementByKey.get(key);
      if (!placement) return;

      const slots = this.slotsByKey.get(key);
      const machine = MACHINES[placement.machineId];
      const group = createMachineGroup(machine, resolveTier(slots), slots, key === this.selectedKey, key);
      group.position.set(tile.x, tile.y + 22, 12);
      group.renderOrder = index * 10 + 6;
      this.worldGroup.add(group);
      this.raycastTargets.push(group);
    });

    this.scene.add(this.worldGroup);
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.didDrag = false;
    this.dragStart = {
      x: event.clientX,
      y: event.clientY,
      target: this.cameraTarget.clone(),
    };
    this.renderer.domElement.setPointerCapture(event.pointerId);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.dragStart) return;

    const dx = event.clientX - this.dragStart.x;
    const dy = event.clientY - this.dragStart.y;
    if (Math.abs(dx) + Math.abs(dy) < 5) return;

    this.didDrag = true;
    this.cameraTarget.x = this.dragStart.target.x - dx / this.zoom;
    this.cameraTarget.y = this.dragStart.target.y + dy / this.zoom;
    this.updateCameraPosition();
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    this.renderer.domElement.releasePointerCapture(event.pointerId);
    const wasDragged = this.didDrag;
    this.dragStart = null;
    this.didDrag = false;
    if (wasDragged) return;

    const key = this.pickKey(event);
    if (key) this.handleTileClick(key);
  };

  private readonly onPointerLeave = (): void => {
    this.dragStart = null;
    this.didDrag = false;
  };

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.zoom = THREE.MathUtils.clamp(this.zoom - event.deltaY * 0.001, 0.65, 1.65);
    this.camera.zoom = this.zoom;
    this.camera.updateProjectionMatrix();
  };

  private pickKey(event: PointerEvent): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const intersections = this.raycaster.intersectObjects(this.raycastTargets, true);
    for (const intersection of intersections) {
      const key = findKey(intersection.object);
      if (key) return key;
    }

    return null;
  }

  private handleTileClick(key: string): void {
    const existingPlacement = this.placements.find((placement) => hexKey(placement) === key);

    if (this.buildMachineId) {
      if (existingPlacement) {
        this.selectedKey = key;
        this.lastMessage = 'Tile is occupied. Pick an empty hex to place.';
        this.renderWorld();
        this.publishHudState();
        return;
      }

      const tile = MAP_TILES.find((candidate) => hexKey(candidate) === key);
      if (!tile) return;

      this.placements.push({ q: tile.q, r: tile.r, machineId: this.buildMachineId });
      this.slotsByKey.set(key, slotsForMachine(this.buildMachineId));
      this.selectedKey = key;
      this.lastMessage = `Placed ${MACHINES[this.buildMachineId].name}.`;
      this.buildMachineId = null;
      this.renderWorld();
      this.publishHudState();
      return;
    }

    this.selectedKey = key;
    this.lastMessage = existingPlacement ? `Selected ${MACHINES[existingPlacement.machineId].name}.` : `Selected tile ${key}.`;
    this.renderWorld();
    this.publishHudState();
  }

  private startBuild(machineId: MachineId): void {
    this.buildMachineId = machineId;
    this.lastMessage = `Build mode: click an empty tile to place ${MACHINES[machineId].name}.`;
    this.publishHudState();
  }

  private cancelBuild(): void {
    this.buildMachineId = null;
    this.lastMessage = 'Build mode cancelled.';
    this.publishHudState();
  }

  private centerCamera(animated = true): void {
    this.cameraTarget.set(0, 8);
    this.zoom = 1;
    this.camera.zoom = this.zoom;
    this.camera.updateProjectionMatrix();
    this.updateCameraPosition();

    if (animated) this.lastMessage = 'Camera centered.';
    this.publishHudState();
  }

  private updateCameraPosition(): void {
    this.camera.position.set(this.cameraTarget.x, this.cameraTarget.y, 1000);
    this.camera.lookAt(this.cameraTarget.x, this.cameraTarget.y, 0);
  }

  private publishHudState(): void {
    const selectedPlacement = this.selectedKey ? this.placements.find((placement) => hexKey(placement) === this.selectedKey) : undefined;
    const selectedTile = this.selectedKey ? MAP_TILES.find((tile) => hexKey(tile) === this.selectedKey) : undefined;
    const selectedDeposit = this.selectedKey ? DEPOSIT_PLACEMENTS.find((deposit) => hexKey(deposit) === this.selectedKey) : undefined;
    const snapshot = this.simulation.getSnapshot(this.placements);

    this.hud.update({
      selectedKey: this.selectedKey,
      selectedTile,
      selectedPlacement,
      selectedMachine: selectedPlacement ? MACHINES[selectedPlacement.machineId] : undefined,
      selectedDeposit: selectedPlacement ? undefined : selectedDeposit,
      slots: selectedPlacement ? this.slotsByKey.get(hexKey(selectedPlacement)) : undefined,
      buildMachineId: this.buildMachineId,
      placementsCount: this.placements.length,
      message: this.lastMessage,
      ...snapshot,
    });
  }

  private getPositionedTiles(): PositionedTile[] {
    return MAP_TILES.map((tile) => {
      const pixel = hexToPixel(tile.q, tile.r, HEX_SIZE);
      const projected = isoProject(pixel.x, pixel.y, ISO_TILT);
      return { ...tile, x: projected.x, y: -projected.y, screenY: projected.y };
    });
  }

  private disposeObject(object: THREE.Object3D): void {
    object.traverse((child) => {
      const mesh = child as THREE.Mesh;
      mesh.geometry?.dispose();
      const materialValue = mesh.material;
      if (Array.isArray(materialValue)) materialValue.forEach((entry) => entry.dispose());
      else materialValue?.dispose();
    });
  }
}

function createHexTileMesh(terrain: TerrainDef, selected: boolean): THREE.Group {
  const group = new THREE.Group();
  const points = flatHexPoints(HEX_SIZE, ISO_TILT);
  const shape = new THREE.Shape(points.map((point) => new THREE.Vector2(point.x, point.y)));
  const fill = new THREE.Mesh(shapeGeometry(shape), basicMaterial(terrain.base));
  fill.userData.isTile = true;
  group.add(fill);

  const outline = createLineLoop(points, terrain.edge, 0.78);
  outline.position.z = 0.2;
  group.add(outline);

  const highlight = createLine([
    points[3],
    points[2],
    points[1],
    points[0],
  ], terrain.accent, 0.28);
  highlight.position.z = 0.3;
  group.add(highlight);

  if (selected) {
    const glow = createLineLoop(flatHexPoints(HEX_SIZE + 8, ISO_TILT), COLORS.cyanGlow, 0.34);
    glow.position.z = 0.5;
    group.add(glow);
  }

  return group;
}

function createTerrainDetails(terrain: TerrainDef, key: string): THREE.Group {
  const group = new THREE.Group();
  group.userData.key = key;

  if (terrain.id === 'water') {
    group.add(createLine([{ x: -24, y: 5 }, { x: -10, y: 9 }, { x: 4, y: 5 }, { x: 20, y: 8 }], terrain.accent, 0.55));
    group.add(createLine([{ x: -18, y: -11 }, { x: -4, y: -7 }, { x: 10, y: -11 }, { x: 24, y: -8 }], terrain.accent, 0.45));
  } else if (terrain.id === 'grass') {
    [[-24, 3], [-7, -10], [18, 4], [28, -14], [6, 16]].forEach(([x, y]) => {
      group.add(createLine([{ x, y }, { x: x + 2, y: y + 7 }], terrain.accent, 0.55));
      group.add(createLine([{ x: x + 3, y }, { x: x + 5, y: y + 6 }], terrain.accent, 0.45));
    });
  } else if (terrain.id === 'rock') {
    group.add(createLine([{ x: -30, y: 2 }, { x: -14, y: -8 }, { x: -4, y: 5 }], terrain.edge, 0.48));
    group.add(createLine([{ x: 8, y: -13 }, { x: 27, y: -2 }], terrain.edge, 0.42));
  } else if (terrain.id === 'sand' || terrain.id === 'dirt' || terrain.id === 'shore') {
    [[-22, -2], [8, 12], [24, -12], [-2, -18]].forEach(([x, y]) => {
      const dot = new THREE.Mesh(new THREE.CircleGeometry(1.25, 8), basicMaterial(terrain.edge, 0.34));
      dot.position.set(x, y, 0.2);
      group.add(dot);
    });
  }

  return group;
}

function createDepositMesh(placement: DepositPlacement, key: string): THREE.Mesh {
  const deposit = DEPOSITS[placement.depositId];
  const texture = getDepositTexture(deposit, placement.richness);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(68, 62),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }),
  );
  markInteractive(mesh, key);
  return mesh;
}

function createMachineGroup(machine: MachineDef, tier: number, slots: SlotGrid | undefined, selected: boolean, key: string): THREE.Group {
  const group = new THREE.Group();
  const texture = getMachineTexture(machine.id, machine.family, tier);
  const sprite = new THREE.Mesh(
    new THREE.PlaneGeometry(MACHINE_WIDTH, MACHINE_HEIGHT),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }),
  );
  sprite.position.y = 2;
  markInteractive(sprite, key);
  group.add(sprite);

  if (selected && slots) {
    const hatchGroup = createHatchRing(slots);
    hatchGroup.position.y = -18;
    hatchGroup.position.z = 1;
    group.add(hatchGroup);
  }

  markInteractive(group, key);
  return group;
}

function createHatchRing(slots: SlotGrid): THREE.Group {
  const group = new THREE.Group();
  const ring = 51;

  EDGES.forEach((edge) => {
    [-1, 0, 1].forEach((offset, slotIndex) => {
      const angle = (Math.PI / 180) * (edge.angle + offset * 18);
      const typeId = slots[edge.id]?.[slotIndex] ?? 'empty';
      const hatch = HATCH_TYPES[typeId];
      const chip = roundedRectMesh(9, 9, 2, hatch.color, typeId === 'empty' ? 0.55 : 0.95);
      chip.position.set(Math.sin(angle) * ring, Math.cos(angle) * ring * ISO_TILT, 0.4);
      group.add(chip);
    });
  });

  return group;
}

function getMachineTexture(machineId: MachineId, family: MachineFamily, tier: number): THREE.CanvasTexture {
  const key = `${machineId}:${family}:${tier}`;
  const cached = machineTextureCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = MACHINE_TEXTURE_WIDTH * 2;
  canvas.height = MACHINE_TEXTURE_HEIGHT * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create machine texture context.');
  ctx.scale(2, 2);
  ctx.clearRect(0, 0, MACHINE_TEXTURE_WIDTH, MACHINE_TEXTURE_HEIGHT);
  drawMachineBase(ctx, family, tier);
  drawMachineRig(ctx, machineId);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  machineTextureCache.set(key, texture);
  return texture;
}

function getDepositTexture(deposit: DepositDef, richness: number): THREE.CanvasTexture {
  const key = `${deposit.id}:${richness}`;
  const cached = depositTextureCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 140;
  canvas.height = 130;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create deposit texture context.');
  ctx.scale(2, 2);
  ctx.clearRect(0, 0, 70, 65);
  ctx.fillStyle = 'rgba(45,32,22,.24)';
  ctx.beginPath();
  ctx.ellipse(35, 56, 23, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  if (deposit.kind === 'crystal') {
    for (let i = 0; i < richness + 1; i += 1) {
      const angle = (Math.PI * 2 * i) / (richness + 1) + 0.2;
      const x = 35 + Math.cos(angle) * 10;
      const y = 46 + Math.sin(angle) * 4;
      const h = 28 + i * 2;
      const w = 6 + i;
      polygon(ctx, [[x, y - h], [x + w, y], [x, y + 4], [x - w, y]], color(deposit.color), color(deposit.vein), 1);
      polygon(ctx, [[x, y - h], [x + w, y], [x, y + 4]], color(deposit.spec, 0.5));
    }
  } else {
    for (let i = 0; i < richness + 1; i += 1) {
      const x = 35 + (i - richness / 2) * 11;
      const y = 46 + (i % 2 ? -3 : 2);
      ellipse(ctx, x, y, 10 - i * 0.3, 7, color(deposit.color), color(deposit.vein), 1);
      ellipse(ctx, x - 3, y - 3, 4, 1.6, color(deposit.spec, 0.72));
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  depositTextureCache.set(key, texture);
  return texture;
}

function drawMachineBase(ctx: CanvasRenderingContext2D, family: MachineFamily, tier: number): void {
  const led = TIER_LEDS[tier] ?? TIER_LEDS[0];
  const trim = trimColorFor(family);
  const top = [[103, 57], [84, 43], [46, 43], [27, 57], [46, 71], [84, 71]];
  const depth = 18;

  ctx.fillStyle = 'rgba(45,32,22,.26)';
  ctx.beginPath();
  ctx.ellipse(65, 88, 43, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  polygon(ctx, [[27, 57], [46, 71], [46, 89], [27, 75]], color(COLORS.plinth2));
  polygon(ctx, [[46, 71], [84, 71], [84, 89], [46, 89]], color(COLORS.plinth1));
  polygon(ctx, [[84, 71], [103, 57], [103, 75], [84, 89]], color(COLORS.plinth3));

  ctx.strokeStyle = color(trim);
  ctx.lineWidth = 1.2 + Math.min(2, tier * 0.35);
  ctx.beginPath();
  ctx.moveTo(27, 57 + depth * 0.35);
  ctx.lineTo(46, 71 + depth * 0.35);
  ctx.lineTo(84, 71 + depth * 0.35);
  ctx.lineTo(103, 57 + depth * 0.35);
  ctx.stroke();

  polygon(ctx, top, color(COLORS.plinthTop), color(0x6d4d38), 1);

  ctx.fillStyle = color(COLORS.panel);
  roundedRect(ctx, 59, 79, 12, 8, 2);
  ctx.fill();
  ctx.fillStyle = color(led);
  ctx.beginPath();
  ctx.arc(63, 83, 1.5, 0, Math.PI * 2);
  ctx.fill();

  const notchCount = Math.min(5, tier);
  for (let i = 0; i < notchCount; i += 1) {
    const x = 65 - (notchCount - 1) * 3 + i * 6;
    ctx.fillStyle = color(led);
    roundedRect(ctx, x - 2, 73, 4, 5, 1);
    ctx.fill();
  }
}

function drawMachineRig(ctx: CanvasRenderingContext2D, id: MachineId): void {
  ctx.save();
  ctx.translate(65, 36);

  switch (id) {
    case 'smelter':
      rect(ctx, -25, -17, 5, 33, color(COLORS.slate2));
      rect(ctx, 20, -17, 5, 33, color(COLORS.slate3));
      ellipse(ctx, 0, 17, 23, 8, color(COLORS.slate3));
      ellipse(ctx, 0, 16, 18, 5, color(COLORS.heat));
      ellipse(ctx, 0, 15, 12, 3, color(COLORS.heatLight, 0.85));
      ellipse(ctx, 0, 17, 23, 8, 'transparent', color(COLORS.slate1), 2);
      break;
    case 'macerator':
      gear(ctx, 0, 13, 18, color(COLORS.slate1), color(COLORS.cyan));
      polygon(ctx, [[-31, -11], [-14, -11], [-9, 1], [-31, 1]], color(COLORS.slate2), color(COLORS.slateEdge), 1);
      break;
    case 'assembler':
      line2d(ctx, 0, -9, -27, 5, color(COLORS.slate3), 4);
      line2d(ctx, 0, -9, 27, 5, color(COLORS.slate3), 4);
      ellipse(ctx, 0, -12, 7, 7, color(COLORS.slate1), color(COLORS.slateEdge), 1);
      ellipse(ctx, 0, -12, 3, 3, color(COLORS.cyan));
      ellipse(ctx, -28, 6, 4, 4, color(COLORS.slate2), color(COLORS.slateEdge), 1);
      ellipse(ctx, 28, 6, 4, 4, color(COLORS.slate2), color(COLORS.slateEdge), 1);
      break;
    case 'centrifuge':
      for (let i = 0; i < 5; i += 1) ellipse(ctx, 0, 18 - i * 6, 12 - i * 0.7, 3, color(i % 2 ? COLORS.slate2 : COLORS.slate1), color(COLORS.slateEdge), 0.8);
      ellipse(ctx, 0, -14, 5, 5, color(0xf4e5b8));
      break;
    case 'reactor':
      rect(ctx, -20, -8, 24, 30, color(COLORS.slate1), color(COLORS.slateEdge));
      rect(ctx, -16, 0, 16, 15, color(COLORS.water, 0.8));
      rect(ctx, 4, 2, 23, 5, color(COLORS.slate2));
      ellipse(ctx, 30, 4, 6, 6, color(COLORS.heatDeep));
      break;
    case 'bender':
      rect(ctx, -4, -14, 8, 30, color(COLORS.slate3));
      rect(ctx, -16, 14, 32, 7, color(COLORS.slate1), color(COLORS.slateEdge));
      polygon(ctx, [[-24, 22], [0, 22], [8, 14], [26, 14], [26, 17], [10, 17], [2, 25], [-24, 25]], color(COLORS.plate), color(0x8f7752), 1);
      break;
    case 'rolling':
      rect(ctx, -27, 2, 54, 8, color(COLORS.slate1), color(COLORS.slateEdge));
      rect(ctx, -27, 16, 54, 8, color(COLORS.slate1), color(COLORS.slateEdge));
      rect(ctx, -34, 12, 68, 4, color(COLORS.plate));
      ellipse(ctx, -23, 6, 2, 2, color(COLORS.cyan));
      break;
    case 'orewasher':
      polygon(ctx, [[-29, -5], [29, -5], [23, 20], [-23, 20]], color(COLORS.slate2), color(COLORS.slateEdge), 1);
      polygon(ctx, [[-24, -1], [24, -1], [20, 14], [-20, 14]], color(COLORS.water, 0.84));
      gear(ctx, -13, -4, 5, color(0xb29972), color(COLORS.cyan));
      gear(ctx, 13, -4, 5, color(0xb29972), color(COLORS.cyan));
      break;
    case 'drill':
      rect(ctx, -15, -10, 30, 24, color(COLORS.slate2), color(COLORS.slateEdge));
      rect(ctx, -15, -10, 30, 6, color(COLORS.slate1));
      rect(ctx, -4, 14, 8, 9, color(COLORS.slate3));
      polygon(ctx, [[-6, 23], [6, 23], [0, 43]], color(COLORS.slate1), color(COLORS.slateEdge), 1);
      break;
    case 'excavator':
      rect(ctx, -12, 10, 24, 16, color(COLORS.slate2), color(COLORS.slateEdge));
      line2d(ctx, -3, 10, -19, -13, color(COLORS.slate1), 6);
      line2d(ctx, -19, -13, 12, -6, color(COLORS.slate2), 6);
      polygon(ctx, [[12, -6], [28, 5], [18, 12]], color(COLORS.slate1), color(COLORS.slateEdge), 1);
      ellipse(ctx, -19, -13, 3, 3, color(COLORS.cyan));
      break;
    case 'pump':
      ellipse(ctx, 0, 8, 18, 17, color(COLORS.slate1), color(COLORS.slateEdge), 1);
      line2d(ctx, -16, 8, 16, 8, color(COLORS.cyan), 2);
      rect(ctx, 15, 14, 27, 6, color(COLORS.slate2), color(COLORS.slateEdge));
      ellipse(ctx, 42, 22, 3, 5, color(COLORS.water));
      break;
    case 'controller':
      ellipse(ctx, 0, 25, 13, 4, color(COLORS.slate3));
      ellipse(ctx, 0, 9, 12, 12, color(COLORS.violet), color(0x5b2d82), 1);
      ellipse(ctx, -4, 5, 4, 4, color(COLORS.violetGlow, 0.62));
      break;
    case 'netctrl':
    case 'netcap':
      rect(ctx, -15, -12, 30, 37, color(COLORS.slate3), color(COLORS.slateEdge));
      for (let i = 0; i < 5; i += 1) {
        rect(ctx, -11, -6 + i * 6, 22, 4, color(COLORS.slate1));
        ellipse(ctx, -8, -4 + i * 6, 1.2, 1.2, color(i < 3 ? COLORS.violetGlow : 0x695278));
      }
      break;
    case 'storage':
      rect(ctx, -21, -4, 42, 29, color(0xd9d0b5), color(0x8f7752));
      rect(ctx, -21, 9, 42, 4, color(COLORS.cyan));
      polygon(ctx, [[-10, -11], [0, -20], [10, -11], [0, -3]], color(COLORS.slate1));
      break;
    case 'turbine':
      rect(ctx, -28, 6, 56, 18, color(COLORS.slate2));
      ellipse(ctx, -14, 5, 9, 9, color(COLORS.slate1), color(COLORS.slateEdge), 1);
      ellipse(ctx, 12, 5, 9, 9, color(COLORS.slate1), color(COLORS.slateEdge), 1);
      ellipse(ctx, -14, 5, 4, 4, color(COLORS.cyan));
      ellipse(ctx, 12, 5, 4, 4, color(COLORS.power));
      break;
  }

  ctx.restore();
}

function flatHexPoints(size: number, tilt: number): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 180) * 60 * i;
    points.push({ x: Math.cos(angle) * size, y: -Math.sin(angle) * size * tilt });
  }
  return points;
}

function shapeGeometry(shape: THREE.Shape): THREE.ShapeGeometry {
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.computeBoundingSphere();
  return geometry;
}

function basicMaterial(colorValue: number, opacity = 1): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: colorValue,
    transparent: opacity < 1,
    opacity,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function createLine(points: { x: number; y: number }[], colorValue: number, opacity = 1): THREE.Line {
  return new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points.map((point) => new THREE.Vector3(point.x, point.y, 0))),
    new THREE.LineBasicMaterial({ color: colorValue, transparent: opacity < 1, opacity, depthTest: false, depthWrite: false }),
  );
}

function createLineLoop(points: { x: number; y: number }[], colorValue: number, opacity = 1): THREE.LineLoop {
  return new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(points.map((point) => new THREE.Vector3(point.x, point.y, 0))),
    new THREE.LineBasicMaterial({ color: colorValue, transparent: opacity < 1, opacity, depthTest: false, depthWrite: false }),
  );
}

function createHexLine(radius: number, colorValue: number, opacity = 1, _width = 1): THREE.LineLoop {
  return createLineLoop(flatHexPoints(radius, ISO_TILT), colorValue, opacity);
}

function roundedRectMesh(width: number, height: number, radius: number, fill: number, opacity = 1): THREE.Mesh {
  const x = -width / 2;
  const y = -height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return new THREE.Mesh(shapeGeometry(shape), basicMaterial(fill, opacity));
}

function markInteractive(object: THREE.Object3D, key: string): void {
  object.traverse((child) => {
    child.userData.key = key;
  });
}

function findKey(object: THREE.Object3D | null): string | null {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (typeof current.userData.key === 'string') return current.userData.key;
    current = current.parent;
  }
  return null;
}

function trimColorFor(family: MachineFamily): number {
  if (family === 'network') return COLORS.violet;
  if (family === 'power') return COLORS.power;
  if (family === 'logistics') return COLORS.logistics;
  return COLORS.cyan;
}

function color(value: number, alpha?: number): string {
  const hex = `#${value.toString(16).padStart(6, '0')}`;
  if (alpha === undefined) return hex;
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function polygon(ctx: CanvasRenderingContext2D, points: number[][], fill: string, stroke?: string, width = 1): void {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  points.slice(1).forEach(([x, y]) => ctx.lineTo(x, y));
  ctx.closePath();
  if (fill !== 'transparent') {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, stroke?: string): void {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
  }
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string, stroke?: string, width = 1): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  if (fill !== 'transparent') {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function line2d(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, stroke: string, width: number): void {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function gear(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, fill: string, hub: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color(COLORS.slate3);
  for (let i = 0; i < 10; i += 1) {
    const angle = (Math.PI * 2 * i) / 10;
    ctx.save();
    ctx.translate(Math.cos(angle) * (radius + 3), Math.sin(angle) * (radius * 0.58 + 3));
    ctx.rotate(angle);
    roundedRect(ctx, -2, -2, 4, 4, 1);
    ctx.fill();
    ctx.restore();
  }
  ellipse(ctx, 0, 0, radius, radius * 0.58, fill, color(COLORS.slateEdge), 1);
  ellipse(ctx, 0, 0, Math.max(2, radius * 0.22), Math.max(2, radius * 0.22), hub);
  ctx.restore();
}
