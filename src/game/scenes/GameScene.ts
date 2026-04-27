import Phaser from 'phaser';
import {
  BUILD_ITEM_BY_MACHINE_ID,
  compatibleHatchesForMachine,
  createEmptyCables,
  createEmptyPipes,
  DEPOSIT_BY_KEY,
  DEPOSITS,
  EDGE_DIRECTIONS,
  EDGES,
  INITIAL_PLACEMENTS,
  HATCH_ITEM_BY_TYPE,
  HATCH_TYPES,
  LV_CABLE_ITEM,
  MANUAL_RECIPES,
  MACHINES,
  MATERIAL_BY_NAME,
  MAP_TILE_BY_KEY,
  OPPOSITE_EDGE,
  cloneSlots,
  resolveTier,
  slotsForMachine,
  TERRAINS,
  WORLD,
  type CableGrid,
  type EdgeId,
  type HatchTypeId,
  type MachineId,
  type MachinePlacement,
  type MapTile,
  type PipeGrid,
  type SlotGrid,
} from '../data';
import { FactorySimulation } from '../systems/factory';
import { hexCorners, hexKey, hexToPixel, isoProject } from '../hex';
import { drawDeposit, drawHexSelection, drawHexTile, drawMachine, WORLD_HEX_SIZE, WORLD_TILT } from '../rendering/worldRenderer';
import { HudController, type ConnectionMode, type HudPage } from '../../ui/hud';

interface PositionedTile extends MapTile {
  x: number;
  y: number;
}

interface ViewWindow {
  left: number;
  right: number;
  top: number;
  bottom: number;
  minQ: number;
  maxQ: number;
  minR: number;
  maxR: number;
}

interface TerrainChunkTexture {
  key: string;
  x: number;
  y: number;
  lastUsed: number;
}

interface HatchPreview {
  edgeId: EdgeId;
  slotIndex: number;
  hatchType: HatchTypeId;
}

interface HatchEndpoint {
  key: string;
  edgeId: EdgeId;
  slotIndex: number;
  hatchType: HatchTypeId;
  x: number;
  y: number;
}

const TERRAIN_CHUNK_SIZE = 12;
const MAX_TERRAIN_CHUNK_TEXTURES = 160;

export class GameScene extends Phaser.Scene {
  private worldLayer?: Phaser.GameObjects.Container;
  private hud?: HudController;
  private simulation = new FactorySimulation();
  private placements: MachinePlacement[] = [];
  private slotsByKey = new Map<string, SlotGrid>();
  private cablesByKey = new Map<string, CableGrid>();
  private pipesByKey = new Map<string, PipeGrid>();
  private selectedKey: string | null = '0,0';
  private buildMachineId: MachineId | null = null;
  private buildPreviewKey: string | null = null;
  private draggingBuild = false;
  private connectionMode: ConnectionMode = 'none';
  private selectedConnectorItem: string | null = null;
  private connectionSourceKey: string | null = null;
  private hatchPreview: HatchPreview | null = null;
  private connectionDragSource: HatchEndpoint | null = null;
  private connectionDragPoint: { x: number; y: number } | null = null;
  private hudPage: HudPage = 'world';
  private lastMessage = 'Select a tile, mine deposits from the inspector, or drag a building from Build.';
  private pointerDownAt: Phaser.Math.Vector2 | null = null;
  private cameraScrollAt: Phaser.Math.Vector2 | null = null;
  private renderQueued = false;
  private renderSerial = 0;
  private renderedWindow?: ViewWindow;
  private readonly terrainChunkTextures = new Map<string, TerrainChunkTexture>();

  constructor() {
    super('GameScene');
  }

  create(): void {
    this.placements = INITIAL_PLACEMENTS.map((placement) => ({ ...placement }));
    this.slotsByKey.clear();
    this.cablesByKey.clear();
    this.pipesByKey.clear();
    this.placements.forEach((placement) => this.slotsByKey.set(hexKey(placement), slotsForMachine(placement.machineId)));
    this.placements.forEach((placement) => this.cablesByKey.set(hexKey(placement), createEmptyCables()));
    this.placements.forEach((placement) => this.pipesByKey.set(hexKey(placement), createEmptyPipes()));

    const hudRoot = document.getElementById('hud');
    if (!hudRoot) throw new Error('Missing #hud element.');

    this.hud = new HudController(hudRoot, {
      startBuildDrag: (machineId, clientX, clientY) => this.startBuildDrag(machineId, clientX, clientY),
      moveBuildDrag: (clientX, clientY) => this.moveBuildDrag(clientX, clientY),
      finishBuildDrag: (clientX, clientY) => this.finishBuildDrag(clientX, clientY),
      cancelBuild: () => this.cancelBuild(),
      centerCamera: () => this.centerCamera(),
      startCraft: (recipeId) => this.startManualCraft(recipeId),
      cancelCraft: (jobId) => this.cancelManualCraft(jobId),
      installHatch: (edgeId, slotIndex, hatchType) => this.installHatch(edgeId, slotIndex, hatchType),
      moveHatch: (fromEdgeId, fromSlotIndex, toEdgeId, toSlotIndex) => this.moveHatch(fromEdgeId, fromSlotIndex, toEdgeId, toSlotIndex),
      removeHatch: (edgeId, slotIndex) => this.removeHatch(edgeId, slotIndex),
      previewHatch: (edgeId, slotIndex, hatchType) => this.previewHatch(edgeId, slotIndex, hatchType),
      collectMachineBuffer: () => this.collectMachineBuffer(),
      setHatchFilter: (hatchId, filter) => this.setHatchFilter(hatchId, filter),
      setConnectionMode: (mode) => this.setConnectionMode(mode),
      selectConnector: (item, mode) => this.selectConnector(item, mode),
      mineSelectedDeposit: () => this.mineSelectedDeposit(),
      returnSelectedBuilding: () => this.returnSelectedBuilding(),
      crankManualGenerator: () => this.crankManualGenerator(),
      pageChanged: (page) => this.setHudPage(page),
    });

    this.input.mouse?.disableContextMenu();
    this.setupCameraControls();
    this.setCameraBounds();
    this.centerCamera(false);
    this.publishHudState();

    this.time.addEvent({
      delay: 1000,
      loop: true,
      callback: () => {
        const result = this.simulation.step(this.placements, this.slotsByKey, this.cablesByKey);
        if (result.events.length > 0) this.lastMessage = result.events[0];
        this.renderWorld();
        this.publishHudState();
      },
    });
  }

  private renderWorld(): void {
    this.worldLayer?.destroy(true);
    this.worldLayer = this.add.container(0, 0);

    const viewWindow = this.getViewWindow();
    this.renderedWindow = viewWindow;
    this.renderSerial += 1;
    const positionedTiles = this.getPositionedTiles(viewWindow);
    const placementByKey = new Map(this.placements.map((placement) => [hexKey(placement), placement]));
    const sortedTiles = [...positionedTiles].sort((a, b) => a.y - b.y || a.r - b.r);

    const ground = this.add.container(0, 0);
    const visibleChunkKeys = new Set<string>();
    this.getVisibleTerrainChunks(viewWindow).forEach(({ chunkQ, chunkR }) => {
      const chunk = this.getTerrainChunkTexture(chunkQ, chunkR);
      if (!chunk) return;
      chunk.lastUsed = this.renderSerial;
      visibleChunkKeys.add(chunk.key);
      ground.add(this.add.image(chunk.x, chunk.y, chunk.key).setOrigin(0, 0));
    });
    this.worldLayer.add(ground);
    this.evictTerrainChunkTextures(visibleChunkKeys);

    const selection = this.add.graphics();
    const selectedTile = sortedTiles.find((tile) => hexKey(tile) === this.selectedKey);
    if (selectedTile) drawHexSelection(selection, selectedTile.x, selectedTile.y);
    this.worldLayer.add(selection);

    const deposits = this.add.graphics();
    sortedTiles.forEach((tile) => {
      const key = hexKey(tile);
      const deposit = DEPOSIT_BY_KEY.get(key);
      if (!deposit || placementByKey.has(key)) return;
      drawDeposit(deposits, tile.x, tile.y, deposit);
    });
    this.worldLayer.add(deposits);

    const cables = this.add.graphics();
    this.drawEnergyCables(cables, placementByKey);
    this.worldLayer.add(cables);

    const pipes = this.add.graphics();
    this.drawLogisticsPipes(pipes, placementByKey);
    this.worldLayer.add(pipes);

    const machines = this.add.graphics();
    sortedTiles.forEach((tile) => {
      const key = hexKey(tile);
      const placement = placementByKey.get(key);
      if (!placement) return;

      const slots = this.slotsByKey.get(key);
      const renderSlots = key === this.selectedKey ? this.previewSlots(slots) : slots;
      const state = this.simulation.getMachineState(placement, slots);
      drawMachine(machines, tile.x, tile.y - 33, MACHINES[placement.machineId], resolveTier(slots), renderSlots, key === this.selectedKey, state, this.tickPhase());
    });
    this.worldLayer.add(machines);

    const overlay = this.add.graphics();
    this.drawConnectionOverlay(overlay, sortedTiles, placementByKey);
    this.worldLayer.add(overlay);

    if (this.buildMachineId && this.buildPreviewKey) {
      const previewTile = MAP_TILE_BY_KEY.get(this.buildPreviewKey);
      const occupied = previewTile ? placementByKey.has(this.buildPreviewKey) : false;
      if (previewTile) {
        const positioned = this.positionTile(previewTile);
        const preview = this.add.graphics().setAlpha(occupied ? 0.24 : 0.52);
        drawMachine(preview, positioned.x, positioned.y - 33, MACHINES[this.buildMachineId], 0, undefined, false, undefined, this.tickPhase());
        this.worldLayer.add(preview);
      }
    }

  }

  private previewSlots(slots: SlotGrid | undefined): SlotGrid | undefined {
    if (!slots || !this.hatchPreview) return slots;
    const preview = cloneSlots(slots);
    preview[this.hatchPreview.edgeId][this.hatchPreview.slotIndex] = this.hatchPreview.hatchType;
    return preview;
  }

  private drawEnergyCables(graphics: Phaser.GameObjects.Graphics, placementByKey: Map<string, MachinePlacement>): void {
    const drawn = new Set<string>();

    this.cablesByKey.forEach((cables, key) => {
      const placement = placementByKey.get(key);
      if (!placement) return;
      const fromTile = MAP_TILE_BY_KEY.get(key);
      if (!fromTile) return;
      const from = this.positionTile(fromTile);

      (Object.keys(cables) as EdgeId[]).forEach((edgeId) => {
        if (!cables[edgeId]) return;
        const direction = EDGE_DIRECTIONS[edgeId];
        const toKey = `${placement.q + direction.q},${placement.r + direction.r}`;
        const toPlacement = placementByKey.get(toKey);
        if (!toPlacement) return;

        const drawKey = [key, toKey].sort().join('|');
        if (drawn.has(drawKey)) return;
        drawn.add(drawKey);

        const toTile = MAP_TILE_BY_KEY.get(toKey);
        if (!toTile) return;
        const to = this.positionTile(toTile);
        graphics.lineStyle(7, 0x4a3426, 0.58);
        graphics.lineBetween(from.x, from.y - 12, to.x, to.y - 12);
        graphics.lineStyle(3, 0xf0a147, 0.92);
        graphics.lineBetween(from.x, from.y - 15, to.x, to.y - 15);
      });
    });
  }

  private drawLogisticsPipes(graphics: Phaser.GameObjects.Graphics, placementByKey: Map<string, MachinePlacement>): void {
    const drawn = new Set<string>();

    this.pipesByKey.forEach((pipes, key) => {
      const placement = placementByKey.get(key);
      if (!placement) return;
      const fromTile = MAP_TILE_BY_KEY.get(key);
      if (!fromTile) return;
      const from = this.positionTile(fromTile);

      (Object.keys(pipes) as EdgeId[]).forEach((edgeId) => {
        const pipeItem = pipes[edgeId];
        if (!pipeItem) return;
        const direction = EDGE_DIRECTIONS[edgeId];
        const toKey = `${placement.q + direction.q},${placement.r + direction.r}`;
        const toPlacement = placementByKey.get(toKey);
        if (!toPlacement) return;

        const drawKey = [key, toKey, pipeItem].sort().join('|');
        if (drawn.has(drawKey)) return;
        drawn.add(drawKey);

        const toTile = MAP_TILE_BY_KEY.get(toKey);
        if (!toTile) return;
        const to = this.positionTile(toTile);
        const pipe = MATERIAL_BY_NAME[pipeItem]?.pipe;
        const color = pipe?.medium === 'fluid' ? 0x4a9bc2 : 0x72c97a;
        graphics.lineStyle(6, 0x30271e, 0.42);
        graphics.lineBetween(from.x, from.y - 4, to.x, to.y - 4);
        graphics.lineStyle(2, color, 0.9);
        graphics.lineBetween(from.x, from.y - 7, to.x, to.y - 7);
      });
    });
  }

  private drawConnectionOverlay(graphics: Phaser.GameObjects.Graphics, sortedTiles: PositionedTile[], placementByKey: Map<string, MachinePlacement>): void {
    if (this.connectionMode === 'none') return;

    const color = this.connectionMode === 'energy' ? 0xf0a147 : 0x72c97a;
    const endpoints = this.getConnectionEndpoints(sortedTiles, placementByKey);

    sortedTiles.forEach((tile) => {
      const key = hexKey(tile);
      if (!placementByKey.has(key)) return;
      if (!this.machineSupportsCurrentConnector(key)) return;

      const isSource = key === this.connectionSourceKey;
      this.strokeOverlayHex(graphics, tile.x, tile.y, color, isSource ? 0.48 : 0.18, isSource ? 3 : 1.4);
    });

    if (this.connectionDragSource && this.connectionDragPoint) {
      graphics.lineStyle(5, 0x2f2419, 0.34);
      graphics.lineBetween(this.connectionDragSource.x, this.connectionDragSource.y, this.connectionDragPoint.x, this.connectionDragPoint.y);
      graphics.lineStyle(2.4, color, 0.92);
      graphics.lineBetween(this.connectionDragSource.x, this.connectionDragSource.y, this.connectionDragPoint.x, this.connectionDragPoint.y);
    }

    endpoints.forEach((endpoint) => {
      const isSource = endpoint.key === this.connectionSourceKey
        || (this.connectionDragSource?.key === endpoint.key && this.connectionDragSource.edgeId === endpoint.edgeId && this.connectionDragSource.slotIndex === endpoint.slotIndex);
      this.drawOverlayHatchEndpoint(graphics, endpoint, isSource);
    });
  }

  private getConnectionEndpoints(sortedTiles: PositionedTile[], placementByKey: Map<string, MachinePlacement>): HatchEndpoint[] {
    const endpoints: HatchEndpoint[] = [];

    sortedTiles.forEach((tile) => {
      const key = hexKey(tile);
      if (!placementByKey.has(key)) return;
      const slots = this.slotsByKey.get(key);
      if (!slots) return;

      EDGES.forEach((edge) => {
        slots[edge.id].forEach((hatchType, slotIndex) => {
          if (!this.isHatchVisibleInOverlay(hatchType)) return;
          const position = this.hatchEndpointPosition(tile, edge.id, slotIndex);
          endpoints.push({ key, edgeId: edge.id, slotIndex, hatchType, x: position.x, y: position.y });
        });
      });
    });

    return endpoints;
  }

  private hatchEndpointPosition(tile: PositionedTile, edgeId: EdgeId, slotIndex: number): { x: number; y: number } {
    const edge = EDGES.find((candidate) => candidate.id === edgeId) ?? EDGES[0];
    const offset = [-1, 0, 1][slotIndex] ?? 0;
    const ring = 24;
    const angle = (Math.PI / 180) * (edge.angle + offset * 18);
    const centerY = tile.y - 32;
    return {
      x: tile.x + Math.sin(angle) * ring,
      y: centerY - 18 - Math.cos(angle) * ring * WORLD_TILT,
    };
  }

  private drawOverlayHatchEndpoint(graphics: Phaser.GameObjects.Graphics, endpoint: HatchEndpoint, active: boolean): void {
    const color = hatchDirectionColor(endpoint.hatchType);
    const size = active ? 16 : 13;
    const x = endpoint.x;
    const y = endpoint.y;

    graphics.fillStyle(0x353943, 0.52);
    graphics.fillRoundedRect(x - size / 2 - 2, y - size / 2 - 2, size + 4, size + 4, 3);
    graphics.fillStyle(0xb8bfcc, active ? 0.96 : 0.78);
    graphics.fillRoundedRect(x - size / 2, y - size / 2, size, size, 2);
    graphics.fillStyle(0x2b2d2f, 1);
    graphics.fillRoundedRect(x - size * 0.28, y - size * 0.28, size * 0.56, size * 0.56, 1.5);
    graphics.fillStyle(color, active ? 1 : 0.9);

    const direction = HATCH_TYPES[endpoint.hatchType].direction;
    if (direction === 'in') {
      fillTriangle(graphics, x, y - size * 0.46, x - 3, y - size * 0.64, x + 3, y - size * 0.64);
      fillTriangle(graphics, x, y + size * 0.46, x - 3, y + size * 0.64, x + 3, y + size * 0.64);
      fillTriangle(graphics, x - size * 0.46, y, x - size * 0.64, y - 3, x - size * 0.64, y + 3);
      fillTriangle(graphics, x + size * 0.46, y, x + size * 0.64, y - 3, x + size * 0.64, y + 3);
      return;
    }

    if (direction === 'out') {
      fillTriangle(graphics, x, y - size * 0.68, x - 3, y - size * 0.5, x + 3, y - size * 0.5);
      fillTriangle(graphics, x, y + size * 0.68, x - 3, y + size * 0.5, x + 3, y + size * 0.5);
      fillTriangle(graphics, x - size * 0.68, y, x - size * 0.5, y - 3, x - size * 0.5, y + 3);
      fillTriangle(graphics, x + size * 0.68, y, x + size * 0.5, y - 3, x + size * 0.5, y + 3);
    }
  }

  private strokeOverlayHex(graphics: Phaser.GameObjects.Graphics, x: number, y: number, color: number, alpha: number, width: number): void {
    const points = hexCorners(x, y, WORLD_HEX_SIZE - 8, WORLD_TILT);
    graphics.lineStyle(width, color, alpha);
    graphics.beginPath();
    graphics.moveTo(points[0].x, points[0].y);
    points.slice(1).forEach((point) => graphics.lineTo(point.x, point.y));
    graphics.closePath();
    graphics.strokePath();
  }

  private tickPhase(): number {
    return this.time.now / 1000;
  }

  private handleTilePointerUp(key: string, pointer: Phaser.Input.Pointer): void {
    if (this.hudPage !== 'world') return;
    if (this.wasDragged(pointer)) return;

    const tile = MAP_TILE_BY_KEY.get(key);
    if (!tile) return;

    const existingPlacement = this.placements.find((placement) => hexKey(placement) === key);
    const deposit = DEPOSIT_BY_KEY.get(key);

    this.selectedKey = key;
    if (!existingPlacement && deposit) {
      const depositDef = DEPOSITS[deposit.depositId];
      this.lastMessage = depositDef.kind === 'fluid'
        ? `Selected ${depositDef.name}. Build a pump to extract it.`
        : `Selected ${depositDef.name}. Use the inspector Mine button to gather it.`;
      this.renderWorld();
      this.publishHudState();
      return;
    }

    this.lastMessage = existingPlacement ? `Selected ${MACHINES[existingPlacement.machineId].name}.` : `Selected tile ${key}.`;
    this.renderWorld();
    this.publishHudState();
  }

  private startBuildDrag(machineId: MachineId, clientX: number, clientY: number): void {
    const buildItem = BUILD_ITEM_BY_MACHINE_ID[machineId];
    if (buildItem && this.simulation.getInventoryCount(buildItem) <= 0) {
      this.lastMessage = `Craft ${buildItem} before placing it.`;
      this.publishHudState();
      return;
    }

    this.buildMachineId = machineId;
    this.draggingBuild = true;
    this.connectionMode = 'none';
    this.connectionSourceKey = null;
    this.lastMessage = `Dragging ${MACHINES[machineId].name}. Drop it on an empty hex.`;
    this.updateBuildPreview(clientX, clientY);
    this.publishHudState();
  }

  private moveBuildDrag(clientX: number, clientY: number): void {
    if (!this.draggingBuild) return;
    this.updateBuildPreview(clientX, clientY);
  }

  private finishBuildDrag(clientX: number, clientY: number): void {
    if (!this.draggingBuild || !this.buildMachineId) return;

    const key = this.tileKeyFromClientPoint(clientX, clientY);
    this.draggingBuild = false;
    this.buildPreviewKey = null;

    if (!key) {
      this.lastMessage = 'Build cancelled. Drop buildings on the world area.';
      this.buildMachineId = null;
      this.renderWorld();
      this.publishHudState();
      return;
    }

    this.placeBuildMachineAt(key);
  }

  private placeBuildMachineAt(key: string): void {
    if (!this.buildMachineId) return;

    const tile = MAP_TILE_BY_KEY.get(key);
    if (!tile) {
      this.lastMessage = 'Build cancelled. That tile is outside the generated world.';
      this.buildMachineId = null;
      this.renderWorld();
      this.publishHudState();
      return;
    }

    const existingPlacement = this.placements.find((placement) => hexKey(placement) === key);
    if (existingPlacement) {
      this.selectedKey = key;
      this.lastMessage = 'Tile is occupied. Drop the building on an empty hex.';
      this.buildMachineId = null;
      this.renderWorld();
      this.publishHudState();
      return;
    }

    const machineId = this.buildMachineId;
    const deposit = DEPOSIT_BY_KEY.get(key);
    if (machineId === 'drill' && (!deposit || DEPOSITS[deposit.depositId].kind === 'fluid')) {
      this.selectedKey = key;
      this.lastMessage = deposit ? 'Basic miners need ore or crystal deposits. Use a pump for fluid deposits.' : 'Basic miners can only be placed on ore or crystal deposits.';
      this.buildMachineId = null;
      this.renderWorld();
      this.publishHudState();
      return;
    }

    const buildItem = BUILD_ITEM_BY_MACHINE_ID[machineId];
    if (buildItem && !this.simulation.consumeInventoryItem(buildItem)) {
      this.lastMessage = `Craft ${buildItem} before placing it.`;
      this.buildMachineId = null;
      this.publishHudState();
      return;
    }

    this.placements.push({ q: tile.q, r: tile.r, machineId });
    this.slotsByKey.set(key, slotsForMachine(machineId));
    this.cablesByKey.set(key, createEmptyCables());
    this.pipesByKey.set(key, createEmptyPipes());
    this.selectedKey = key;
    this.lastMessage = `Placed ${MACHINES[machineId].name}.`;
    this.buildMachineId = null;
    this.renderWorld();
    this.publishHudState();
  }

  private cancelBuild(): void {
    this.buildMachineId = null;
    this.buildPreviewKey = null;
    this.draggingBuild = false;
    this.lastMessage = 'Build mode cancelled.';
    this.renderWorld();
    this.publishHudState();
  }

  private startManualCraft(recipeId: string): void {
    this.lastMessage = this.simulation.startManualRecipe(recipeId);
    this.publishHudState();
  }

  private cancelManualCraft(jobId: number): void {
    this.lastMessage = this.simulation.cancelManualCraftJob(jobId);
    this.publishHudState();
  }

  private crankManualGenerator(): void {
    const selectedPlacement = this.selectedKey ? this.placements.find((placement) => hexKey(placement) === this.selectedKey) : undefined;
    if (selectedPlacement?.machineId !== 'manual_generator') {
      this.lastMessage = 'Select a manual generator first.';
      this.publishHudState();
      return;
    }

    this.lastMessage = this.simulation.crankManualGenerator(this.selectedKey ?? '');
    this.publishHudState();
  }

  private installHatch(edgeId: EdgeId, slotIndex: number, hatchType: HatchTypeId): void {
    if (!this.selectedKey) return;
    this.hatchPreview = null;

    const placement = this.placements.find((candidate) => hexKey(candidate) === this.selectedKey);
    const slots = this.slotsByKey.get(this.selectedKey);
    if (!placement || !slots) {
      this.lastMessage = 'Select a placed machine first.';
      this.publishHudState();
      return;
    }

    if (!compatibleHatchesForMachine(placement.machineId).includes(hatchType)) {
      this.lastMessage = `${HATCH_TYPES[hatchType].name} is not compatible with ${MACHINES[placement.machineId].name}.`;
      this.publishHudState();
      return;
    }

    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= slots[edgeId].length) {
      this.lastMessage = `${edgeId} has no hatch slot ${slotIndex + 1}.`;
      this.publishHudState();
      return;
    }

    if (slots[edgeId][slotIndex] !== 'empty') {
      this.lastMessage = `${edgeId}${slotIndex + 1} already has ${HATCH_TYPES[slots[edgeId][slotIndex]].name}.`;
      this.publishHudState();
      return;
    }

    const hatchItem = HATCH_ITEM_BY_TYPE[hatchType];
    if (!hatchItem || !this.simulation.consumeInventoryItem(hatchItem)) {
      this.lastMessage = `Craft ${hatchItem ?? HATCH_TYPES[hatchType].name} first.`;
      this.publishHudState();
      return;
    }

    slots[edgeId][slotIndex] = hatchType;
    this.lastMessage = `Installed ${HATCH_TYPES[hatchType].name} on ${edgeId}${slotIndex + 1}.`;
    this.renderWorld();
    this.publishHudState();
  }

  private moveHatch(fromEdgeId: EdgeId, fromSlotIndex: number, toEdgeId: EdgeId, toSlotIndex: number): void {
    if (!this.selectedKey) return;
    this.hatchPreview = null;

    const placement = this.placements.find((candidate) => hexKey(candidate) === this.selectedKey);
    const slots = this.slotsByKey.get(this.selectedKey);
    if (!placement || !slots) {
      this.lastMessage = 'Select a placed machine first.';
      this.publishHudState();
      return;
    }

    if (placement.machineId === 'controller') {
      this.lastMessage = 'Mesh controller hatches are built in and cannot be rearranged.';
      this.publishHudState();
      return;
    }

    if (!Number.isInteger(fromSlotIndex) || !Number.isInteger(toSlotIndex) || fromSlotIndex < 0 || toSlotIndex < 0 || fromSlotIndex >= slots[fromEdgeId].length || toSlotIndex >= slots[toEdgeId].length) {
      this.lastMessage = 'Invalid hatch move target.';
      this.publishHudState();
      return;
    }

    if (fromEdgeId === toEdgeId && fromSlotIndex === toSlotIndex) {
      this.lastMessage = 'Hatch stayed in place.';
      this.publishHudState();
      return;
    }

    const hatchType = slots[fromEdgeId][fromSlotIndex];
    if (hatchType === 'empty') {
      this.lastMessage = 'Drag an installed hatch first.';
      this.publishHudState();
      return;
    }

    const targetType = slots[toEdgeId][toSlotIndex];
    slots[toEdgeId][toSlotIndex] = hatchType;
    slots[fromEdgeId][fromSlotIndex] = targetType;
    this.simulation.moveHatchState(this.selectedKey, fromEdgeId, fromSlotIndex, toEdgeId, toSlotIndex);
    this.lastMessage = targetType === 'empty'
      ? `Moved ${HATCH_TYPES[hatchType].name} to ${toEdgeId}${toSlotIndex + 1}.`
      : `Swapped ${HATCH_TYPES[hatchType].name} with ${HATCH_TYPES[targetType].name}.`;
    this.renderWorld();
    this.publishHudState();
  }

  private previewHatch(edgeId: EdgeId | null, slotIndex: number | null, hatchType: HatchTypeId | null): void {
    const nextPreview = edgeId && slotIndex !== null && hatchType ? { edgeId, slotIndex, hatchType } : null;
    if (this.hatchPreview?.edgeId === nextPreview?.edgeId && this.hatchPreview?.slotIndex === nextPreview?.slotIndex && this.hatchPreview?.hatchType === nextPreview?.hatchType) return;
    this.hatchPreview = nextPreview;
    this.renderWorld();
  }

  private removeHatch(edgeId: EdgeId, slotIndex: number): void {
    if (!this.selectedKey) return;

    const placement = this.placements.find((candidate) => hexKey(candidate) === this.selectedKey);
    const slots = this.slotsByKey.get(this.selectedKey);
    if (!placement || !slots) {
      this.lastMessage = 'Select a placed machine first.';
      this.publishHudState();
      return;
    }

    if (placement.machineId === 'controller') {
      this.lastMessage = 'Mesh controller hatches are built in and cannot be removed.';
      this.publishHudState();
      return;
    }

    const hatchType = slots[edgeId]?.[slotIndex];
    if (!hatchType || hatchType === 'empty') {
      this.lastMessage = `${edgeId}${slotIndex + 1} is already empty.`;
      this.publishHudState();
      return;
    }

    const hatchState = this.simulation.getMachineState(placement, slots).hatches.find((hatch) => hatch.edgeId === edgeId && hatch.slotIndex === slotIndex);
    if (hatchState && hatchState.stored > 0) {
      this.lastMessage = `Empty ${edgeId}${slotIndex + 1} before removing it.`;
      this.publishHudState();
      return;
    }

    const hatchItem = HATCH_ITEM_BY_TYPE[hatchType];
    if (hatchItem) this.simulation.storeInventoryItem(hatchItem, this.placements);
    slots[edgeId][slotIndex] = 'empty';
    this.lastMessage = `Removed ${HATCH_TYPES[hatchType].name} from ${edgeId}${slotIndex + 1}.`;
    this.renderWorld();
    this.publishHudState();
  }

  private collectMachineBuffer(): void {
    if (!this.selectedKey) return;
    this.lastMessage = this.simulation.collectMachineBuffer(this.selectedKey);
    this.publishHudState();
  }

  private setHatchFilter(hatchId: string, filter: string): void {
    if (!this.selectedKey) return;
    this.lastMessage = this.simulation.setHatchFilter(this.selectedKey, hatchId, filter);
    this.publishHudState();
  }

  private mineSelectedDeposit(): void {
    if (!this.selectedKey) return;

    const selectedPlacement = this.placements.find((placement) => hexKey(placement) === this.selectedKey);
    const deposit = DEPOSIT_BY_KEY.get(this.selectedKey);
    if (!deposit || selectedPlacement) {
      this.lastMessage = 'Select a visible deposit first.';
      this.publishHudState();
      return;
    }

    const depositDef = DEPOSITS[deposit.depositId];
    if (depositDef.kind === 'fluid') {
      this.lastMessage = `${depositDef.name} requires a pump.`;
    } else {
      this.simulation.mineItem(depositDef.item, 1);
      this.lastMessage = `Mined 1 ${depositDef.item} into the workshop cache.`;
    }

    this.publishHudState();
  }

  private returnSelectedBuilding(): void {
    if (!this.selectedKey) return;

    const placementIndex = this.placements.findIndex((placement) => hexKey(placement) === this.selectedKey);
    if (placementIndex < 0) {
      this.lastMessage = 'Select a placed building first.';
      this.publishHudState();
      return;
    }

    const placement = this.placements[placementIndex];
    const buildItem = BUILD_ITEM_BY_MACHINE_ID[placement.machineId];
    if (!buildItem) {
      this.lastMessage = `${MACHINES[placement.machineId].name} cannot be returned to storage yet.`;
      this.publishHudState();
      return;
    }

    if (!this.simulation.storeInventoryItem(buildItem, this.placements)) {
      this.lastMessage = `Not enough workshop cache space for ${buildItem}.`;
      this.publishHudState();
      return;
    }

    this.placements.splice(placementIndex, 1);
    this.slotsByKey.delete(this.selectedKey);
    this.cablesByKey.delete(this.selectedKey);
    this.pipesByKey.delete(this.selectedKey);
    if (this.connectionSourceKey === this.selectedKey) this.connectionSourceKey = null;
    this.lastMessage = `Returned ${buildItem} to the workshop cache.`;
    this.renderWorld();
    this.publishHudState();
  }

  private setupCameraControls(): void {
    const camera = this.cameras.main;

    this.input.on('wheel', (_pointer: Phaser.Input.Pointer, _objects: Phaser.GameObjects.GameObject[], _dx: number, dy: number) => {
      camera.setZoom(Phaser.Math.Clamp(camera.zoom - dy * 0.001, 0.65, 1.65));
      this.queueWorldRender();
    });

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.connectionMode !== 'none') {
        const endpoint = this.connectionEndpointAtPointer(pointer);
        if (endpoint) {
          this.connectionDragSource = endpoint;
          this.connectionDragPoint = { x: endpoint.x, y: endpoint.y };
          this.connectionSourceKey = endpoint.key;
          this.selectedKey = endpoint.key;
          this.lastMessage = `Drag from ${HATCH_TYPES[endpoint.hatchType].name} to an opposing adjacent hatch.`;
          this.renderWorld();
          this.publishHudState();
          return;
        }
      }

      this.pointerDownAt = new Phaser.Math.Vector2(pointer.x, pointer.y);
      this.cameraScrollAt = new Phaser.Math.Vector2(camera.scrollX, camera.scrollY);
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.connectionDragSource) {
        const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
        this.connectionDragPoint = { x: worldPoint.x, y: worldPoint.y };
        this.renderWorld();
        return;
      }

      if (!pointer.isDown || !this.pointerDownAt || !this.cameraScrollAt) return;
      const dx = pointer.x - this.pointerDownAt.x;
      const dy = pointer.y - this.pointerDownAt.y;
      if (Math.abs(dx) + Math.abs(dy) < 5) return;
      camera.scrollX = this.cameraScrollAt.x - dx / camera.zoom;
      camera.scrollY = this.cameraScrollAt.y - dy / camera.zoom;
      if (this.needsViewportRefresh()) this.queueWorldRender();
    });

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (this.connectionDragSource) {
        this.finishConnectionDrag(pointer);
        this.time.delayedCall(0, () => {
          this.pointerDownAt = null;
          this.cameraScrollAt = null;
        });
        return;
      }

      const dragged = this.wasDragged(pointer);
      if (!dragged) this.handleWorldPointerUp(pointer);
      if (dragged) this.queueWorldRender();
      this.time.delayedCall(0, () => {
        this.pointerDownAt = null;
        this.cameraScrollAt = null;
      });
    });
  }

  private wasDragged(pointer: Phaser.Input.Pointer): boolean {
    if (!this.pointerDownAt) return false;
    return Math.abs(pointer.x - this.pointerDownAt.x) + Math.abs(pointer.y - this.pointerDownAt.y) > 8;
  }

  private handleWorldPointerUp(pointer: Phaser.Input.Pointer): void {
    if (this.hudPage !== 'world') return;
    if (this.draggingBuild) return;

    const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const axial = this.roundAxial(this.worldToAxial(worldPoint.x, worldPoint.y));
    if (this.connectionMode !== 'none') {
      this.handleConnectionPointerUp(`${axial.q},${axial.r}`);
      return;
    }

    this.handleTilePointerUp(`${axial.q},${axial.r}`, pointer);
  }

  private updateBuildPreview(clientX: number, clientY: number): void {
    const key = this.tileKeyFromClientPoint(clientX, clientY);
    if (key === this.buildPreviewKey) return;

    this.buildPreviewKey = key;
    this.renderWorld();
  }

  private tileKeyFromClientPoint(clientX: number, clientY: number): string | null {
    const canvasPoint = this.canvasPointFromClient(clientX, clientY);
    if (!canvasPoint) return null;

    const worldPoint = this.cameras.main.getWorldPoint(canvasPoint.x, canvasPoint.y);
    const axial = this.roundAxial(this.worldToAxial(worldPoint.x, worldPoint.y));
    return `${axial.q},${axial.r}`;
  }

  private canvasPointFromClient(clientX: number, clientY: number): { x: number; y: number } | null {
    const canvas = this.game.canvas;
    const rect = canvas.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;

    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  private queueWorldRender(): void {
    if (this.renderQueued) return;
    this.renderQueued = true;
    this.time.delayedCall(0, () => {
      this.renderQueued = false;
      this.renderWorld();
    });
  }

  private centerCamera(animated = true): void {
    const camera = this.cameras.main;

    if (!animated) {
      camera.centerOn(0, 0);
      camera.setZoom(1);
      this.renderWorld();
      return;
    }

    camera.pan(0, 0, 250, 'Sine.easeInOut');
    camera.zoomTo(1, 250, 'Sine.easeInOut');
    this.time.delayedCall(260, () => this.renderWorld());
    this.lastMessage = 'Camera centered.';
    this.publishHudState();
  }

  private setHudPage(page: HudPage): void {
    this.hudPage = page;
    this.input.enabled = page === 'world';
  }

  private setConnectionMode(mode: ConnectionMode): void {
    this.connectionMode = mode;
    this.connectionSourceKey = null;
    if (mode === 'none') this.selectedConnectorItem = null;
    if (mode === 'energy' && this.selectedConnectorItem !== LV_CABLE_ITEM) {
      this.selectedConnectorItem = this.simulation.getInventoryCount(LV_CABLE_ITEM) > 0 ? LV_CABLE_ITEM : null;
    }
    if (mode === 'logistics' && !MATERIAL_BY_NAME[this.selectedConnectorItem ?? '']?.pipe) this.selectedConnectorItem = null;
    if (mode === 'none') {
      this.lastMessage = 'Connection overlay closed.';
    } else {
      this.lastMessage = `${mode === 'energy' ? 'Energy' : 'Logistics'} overlay active. Select a connector, then click two adjacent machines.`;
    }
    this.renderWorld();
    this.publishHudState();
  }

  private selectConnector(item: string, mode: ConnectionMode): void {
    if (mode === 'none') return;
    if (this.simulation.getInventoryCount(item) <= 0) {
      this.lastMessage = `Craft ${item} first.`;
      this.publishHudState();
      return;
    }

    this.connectionMode = mode;
    this.selectedConnectorItem = item;
    this.connectionSourceKey = null;
    this.lastMessage = `${mode === 'energy' ? 'Energy' : 'Logistics'} overlay: selected ${item}. Drag between adjacent opposing hatches.`;
    this.renderWorld();
    this.publishHudState();
  }

  private handleConnectionPointerUp(key: string): void {
    const placement = this.placements.find((candidate) => hexKey(candidate) === key);
    if (!placement) {
      this.selectedKey = null;
      this.connectionSourceKey = null;
      this.lastMessage = 'Selection cleared.';
      this.renderWorld();
      this.publishHudState();
      return;
    }

    if (!this.selectedConnectorItem) {
      this.selectedKey = key;
      this.lastMessage = 'Select a cable or pipe from the left panel first.';
      this.renderWorld();
      this.publishHudState();
      return;
    }

    this.selectedKey = key;
    if (!this.connectionSourceKey) {
      this.connectionSourceKey = key;
      this.lastMessage = `Connection source set to ${MACHINES[placement.machineId].name}. Click an adjacent machine to connect.`;
      this.renderWorld();
      this.publishHudState();
      return;
    }

    if (this.connectionSourceKey === key) {
      this.connectionSourceKey = null;
      this.lastMessage = 'Connection source cleared.';
      this.renderWorld();
      this.publishHudState();
      return;
    }

    const sourceKey = this.connectionSourceKey;
    const connected = this.connectionMode === 'energy'
      ? this.connectEnergy(sourceKey, key)
      : this.connectLogistics(sourceKey, key);
    if (connected) this.connectionSourceKey = key;

    this.renderWorld();
    this.publishHudState();
  }

  private finishConnectionDrag(pointer: Phaser.Input.Pointer): void {
    const source = this.connectionDragSource;
    this.connectionDragSource = null;
    this.connectionDragPoint = null;
    if (!source) return;

    const target = this.connectionEndpointAtPointer(pointer);
    if (!target) {
      this.lastMessage = 'Drop on a visible compatible hatch to connect.';
      this.renderWorld();
      this.publishHudState();
      return;
    }

    if (source.key === target.key && source.edgeId === target.edgeId && source.slotIndex === target.slotIndex) {
      this.lastMessage = 'Connection cancelled.';
      this.renderWorld();
      this.publishHudState();
      return;
    }

    const connected = this.connectionMode === 'energy'
      ? this.connectEnergyEndpoints(source, target)
      : this.connectLogisticsEndpoints(source, target);
    if (connected) {
      this.connectionSourceKey = target.key;
      this.selectedKey = target.key;
    }

    this.renderWorld();
    this.publishHudState();
  }

  private connectionEndpointAtPointer(pointer: Phaser.Input.Pointer): HatchEndpoint | null {
    const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const endpoints = this.getConnectionEndpointsForAllPlacements();
    const maxDistance = 18 / Math.max(0.65, this.cameras.main.zoom);
    let best: HatchEndpoint | null = null;
    let bestDistance = maxDistance;

    endpoints.forEach((endpoint) => {
      const distance = Math.hypot(endpoint.x - worldPoint.x, endpoint.y - worldPoint.y);
      if (distance >= bestDistance) return;
      best = endpoint;
      bestDistance = distance;
    });

    return best;
  }

  private getConnectionEndpointsForAllPlacements(): HatchEndpoint[] {
    const placementByKey = new Map(this.placements.map((placement) => [hexKey(placement), placement]));
    const tiles = this.placements
      .map((placement) => MAP_TILE_BY_KEY.get(hexKey(placement)))
      .filter((tile): tile is MapTile => Boolean(tile))
      .map((tile) => this.positionTile(tile));
    return this.getConnectionEndpoints(tiles, placementByKey);
  }

  private connectEnergyEndpoints(source: HatchEndpoint, target: HatchEndpoint): boolean {
    if (this.selectedConnectorItem !== LV_CABLE_ITEM) {
      this.lastMessage = 'Select an LV energy cable for the energy overlay.';
      return false;
    }

    if (!isEnergyHatch(source.hatchType) || !isEnergyHatch(target.hatchType)) {
      this.lastMessage = 'Energy cables can only link energy hatches.';
      return false;
    }

    if (!isOpposingHatchPair(source.hatchType, target.hatchType)) {
      this.lastMessage = 'Energy cables need one output hatch and one input hatch.';
      return false;
    }

    return this.connectEndpointPair(source, target, LV_CABLE_ITEM, 'energy');
  }

  private connectLogisticsEndpoints(source: HatchEndpoint, target: HatchEndpoint): boolean {
    const pipeItem = this.selectedConnectorItem;
    const pipe = pipeItem ? MATERIAL_BY_NAME[pipeItem]?.pipe : undefined;
    if (!pipeItem || !pipe) {
      this.lastMessage = 'Select an item or fluid pipe for the logistics overlay.';
      return false;
    }

    const expectedIn: HatchTypeId = pipe.medium === 'fluid' ? 'fluid_in' : 'item_in';
    const expectedOut: HatchTypeId = pipe.medium === 'fluid' ? 'fluid_out' : 'item_out';
    const hatchesMatchMedium = (source.hatchType === expectedIn || source.hatchType === expectedOut) && (target.hatchType === expectedIn || target.hatchType === expectedOut);
    if (!hatchesMatchMedium) {
      this.lastMessage = `${pipe.medium === 'fluid' ? 'Fluid' : 'Item'} pipes can only link matching ${pipe.medium} hatches.`;
      return false;
    }

    if (!isOpposingHatchPair(source.hatchType, target.hatchType)) {
      this.lastMessage = 'Pipes need one output hatch and one input hatch.';
      return false;
    }

    return this.connectEndpointPair(source, target, pipeItem, 'logistics');
  }

  private connectEndpointPair(source: HatchEndpoint, target: HatchEndpoint, connectorItem: string, mode: 'energy' | 'logistics'): boolean {
    const edgeId = this.edgeBetween(source.key, target.key);
    if (!edgeId) {
      this.lastMessage = `${mode === 'energy' ? 'Energy cables' : 'Pipes'} can only connect adjacent machines.`;
      return false;
    }

    const opposite = OPPOSITE_EDGE[edgeId];
    if (source.edgeId !== edgeId || target.edgeId !== opposite) {
      this.lastMessage = 'Drop onto hatches that face each other across the shared edge.';
      return false;
    }

    if (mode === 'energy') {
      const sourceCables = this.cablesByKey.get(source.key) ?? createEmptyCables();
      const targetCables = this.cablesByKey.get(target.key) ?? createEmptyCables();
      if (sourceCables[source.edgeId] || targetCables[target.edgeId]) {
        this.lastMessage = 'That edge already has an LV energy cable.';
        return false;
      }
      if (!this.simulation.consumeInventoryItem(connectorItem)) {
        this.lastMessage = `Craft ${connectorItem} first.`;
        return false;
      }
      sourceCables[source.edgeId] = true;
      targetCables[target.edgeId] = true;
      this.cablesByKey.set(source.key, sourceCables);
      this.cablesByKey.set(target.key, targetCables);
    } else {
      const sourcePipes = this.pipesByKey.get(source.key) ?? createEmptyPipes();
      const targetPipes = this.pipesByKey.get(target.key) ?? createEmptyPipes();
      if (sourcePipes[source.edgeId] || targetPipes[target.edgeId]) {
        this.lastMessage = 'That edge already has a logistics pipe.';
        return false;
      }
      if (!this.simulation.consumeInventoryItem(connectorItem)) {
        this.lastMessage = `Craft ${connectorItem} first.`;
        return false;
      }
      sourcePipes[source.edgeId] = connectorItem;
      targetPipes[target.edgeId] = connectorItem;
      this.pipesByKey.set(source.key, sourcePipes);
      this.pipesByKey.set(target.key, targetPipes);
    }

    this.lastMessage = `Connected ${source.key} to ${target.key} with ${connectorItem}.`;
    return true;
  }

  private connectEnergy(sourceKey: string, targetKey: string): boolean {
    if (this.selectedConnectorItem !== LV_CABLE_ITEM) {
      this.lastMessage = 'Select an LV energy cable for the energy overlay.';
      return false;
    }

    const edgeId = this.edgeBetween(sourceKey, targetKey);
    if (!edgeId) {
      this.lastMessage = 'Energy cables can only connect adjacent machines.';
      return false;
    }

    const sourceSlots = this.slotsByKey.get(sourceKey);
    const targetSlots = this.slotsByKey.get(targetKey);
    const opposite = OPPOSITE_EDGE[edgeId];
    const matchingHatches = (hasEdgeHatch(sourceSlots, edgeId, 'energy_out') && hasEdgeHatch(targetSlots, opposite, 'energy_in'))
      || (hasEdgeHatch(sourceSlots, edgeId, 'energy_in') && hasEdgeHatch(targetSlots, opposite, 'energy_out'));
    if (!matchingHatches) {
      this.lastMessage = 'Energy overlay needs opposing energy input/output hatches on the connecting edge.';
      return false;
    }

    const sourceCables = this.cablesByKey.get(sourceKey) ?? createEmptyCables();
    const targetCables = this.cablesByKey.get(targetKey) ?? createEmptyCables();
    if (sourceCables[edgeId] || targetCables[opposite]) {
      this.lastMessage = 'That edge already has an LV energy cable.';
      return false;
    }

    if (!this.simulation.consumeInventoryItem(LV_CABLE_ITEM)) {
      this.lastMessage = `Craft ${LV_CABLE_ITEM} first.`;
      return false;
    }

    sourceCables[edgeId] = true;
    targetCables[opposite] = true;
    this.cablesByKey.set(sourceKey, sourceCables);
    this.cablesByKey.set(targetKey, targetCables);
    this.lastMessage = `Connected ${sourceKey} to ${targetKey} with ${LV_CABLE_ITEM}.`;
    return true;
  }

  private connectLogistics(sourceKey: string, targetKey: string): boolean {
    const pipeItem = this.selectedConnectorItem;
    const pipe = pipeItem ? MATERIAL_BY_NAME[pipeItem]?.pipe : undefined;
    if (!pipeItem || !pipe) {
      this.lastMessage = 'Select an item or fluid pipe for the logistics overlay.';
      return false;
    }

    const edgeId = this.edgeBetween(sourceKey, targetKey);
    if (!edgeId) {
      this.lastMessage = 'Pipes can only connect adjacent machines.';
      return false;
    }

    const sourceSlots = this.slotsByKey.get(sourceKey);
    const targetSlots = this.slotsByKey.get(targetKey);
    const opposite = OPPOSITE_EDGE[edgeId];
    const outType: HatchTypeId = pipe.medium === 'fluid' ? 'fluid_out' : 'item_out';
    const inType: HatchTypeId = pipe.medium === 'fluid' ? 'fluid_in' : 'item_in';
    const matchingHatches = (hasEdgeHatch(sourceSlots, edgeId, outType) && hasEdgeHatch(targetSlots, opposite, inType))
      || (hasEdgeHatch(sourceSlots, edgeId, inType) && hasEdgeHatch(targetSlots, opposite, outType));
    if (!matchingHatches) {
      this.lastMessage = `Logistics overlay needs opposing ${pipe.medium} input/output hatches on the connecting edge.`;
      return false;
    }

    const sourcePipes = this.pipesByKey.get(sourceKey) ?? createEmptyPipes();
    const targetPipes = this.pipesByKey.get(targetKey) ?? createEmptyPipes();
    if (sourcePipes[edgeId] || targetPipes[opposite]) {
      this.lastMessage = 'That edge already has a logistics pipe.';
      return false;
    }

    if (!this.simulation.consumeInventoryItem(pipeItem)) {
      this.lastMessage = `Craft ${pipeItem} first.`;
      return false;
    }

    sourcePipes[edgeId] = pipeItem;
    targetPipes[opposite] = pipeItem;
    this.pipesByKey.set(sourceKey, sourcePipes);
    this.pipesByKey.set(targetKey, targetPipes);
    this.lastMessage = `Connected ${sourceKey} to ${targetKey} with ${pipeItem}.`;
    return true;
  }

  private edgeBetween(sourceKey: string, targetKey: string): EdgeId | null {
    const source = this.placements.find((placement) => hexKey(placement) === sourceKey);
    const target = this.placements.find((placement) => hexKey(placement) === targetKey);
    if (!source || !target) return null;

    const deltaQ = target.q - source.q;
    const deltaR = target.r - source.r;
    return EDGES.find((edge) => EDGE_DIRECTIONS[edge.id].q === deltaQ && EDGE_DIRECTIONS[edge.id].r === deltaR)?.id ?? null;
  }

  private machineSupportsCurrentConnector(key: string): boolean {
    const slots = this.slotsByKey.get(key);
    if (!slots) return false;

    if (this.connectionMode === 'energy') {
      return hasHatch(slots, 'energy_in') || hasHatch(slots, 'energy_out');
    }

    const pipe = this.selectedConnectorItem ? MATERIAL_BY_NAME[this.selectedConnectorItem]?.pipe : undefined;
    if (pipe?.medium === 'fluid') return hasHatch(slots, 'fluid_in') || hasHatch(slots, 'fluid_out');
    if (pipe?.medium === 'item') return hasHatch(slots, 'item_in') || hasHatch(slots, 'item_out');
    return hasHatch(slots, 'item_in') || hasHatch(slots, 'item_out') || hasHatch(slots, 'fluid_in') || hasHatch(slots, 'fluid_out');
  }

  private isHatchVisibleInOverlay(hatchType: HatchTypeId): boolean {
    if (hatchType === 'empty') return false;
    if (this.connectionMode === 'energy') return isEnergyHatch(hatchType);
    if (this.connectionMode !== 'logistics') return false;

    const pipe = this.selectedConnectorItem ? MATERIAL_BY_NAME[this.selectedConnectorItem]?.pipe : undefined;
    if (pipe?.medium === 'fluid') return hatchType === 'fluid_in' || hatchType === 'fluid_out';
    if (pipe?.medium === 'item') return hatchType === 'item_in' || hatchType === 'item_out';
    return hatchType === 'item_in' || hatchType === 'item_out' || hatchType === 'fluid_in' || hatchType === 'fluid_out';
  }

  private publishHudState(): void {
    if (!this.hud) return;

    const selectedPlacement = this.selectedKey ? this.placements.find((placement) => hexKey(placement) === this.selectedKey) : undefined;
    const selectedTile = this.selectedKey ? MAP_TILE_BY_KEY.get(this.selectedKey) : undefined;
    const selectedDeposit = this.selectedKey ? DEPOSIT_BY_KEY.get(this.selectedKey) : undefined;
    const snapshot = this.simulation.getSnapshot(this.placements, this.slotsByKey);

    this.hud.update({
      selectedKey: this.selectedKey,
      selectedTile,
      selectedPlacement,
      selectedMachine: selectedPlacement ? MACHINES[selectedPlacement.machineId] : undefined,
      selectedDeposit: selectedPlacement ? undefined : selectedDeposit,
      slots: selectedPlacement ? this.slotsByKey.get(hexKey(selectedPlacement)) : undefined,
      cables: selectedPlacement ? this.cablesByKey.get(hexKey(selectedPlacement)) : undefined,
      selectedMachineState: selectedPlacement ? snapshot.machineStates[hexKey(selectedPlacement)] : undefined,
      connectionMode: this.connectionMode,
      selectedConnectorItem: this.selectedConnectorItem,
      connectionSourceKey: this.connectionSourceKey,
      buildMachineId: this.buildMachineId,
      placementsCount: this.placements.length,
      message: this.lastMessage,
      manualRecipes: MANUAL_RECIPES,
      ...snapshot,
    });
  }

  private hasStorageController(): boolean {
    return this.placements.some((placement) => placement.machineId === 'controller' || placement.machineId === 'netctrl');
  }

  private getViewWindow(): ViewWindow {
    const camera = this.cameras.main;
    const view = camera.worldView;
    const pad = 420 / Math.max(0.65, camera.zoom);
    const left = view.left - pad;
    const right = view.right + pad;
    const top = view.top - pad;
    const bottom = view.bottom + pad;
    const corners = [
      { x: left, y: top },
      { x: right, y: top },
      { x: left, y: bottom },
      { x: right, y: bottom },
    ].map((point) => this.worldToAxial(point.x, point.y));
    return {
      left,
      right,
      top,
      bottom,
      minQ: Math.max(WORLD.minQ, Math.floor(Math.min(...corners.map((point) => point.q))) - 4),
      maxQ: Math.min(WORLD.maxQ, Math.ceil(Math.max(...corners.map((point) => point.q))) + 4),
      minR: Math.max(WORLD.minR, Math.floor(Math.min(...corners.map((point) => point.r))) - 4),
      maxR: Math.min(WORLD.maxR, Math.ceil(Math.max(...corners.map((point) => point.r))) + 4),
    };
  }

  private getPositionedTiles(viewWindow: ViewWindow): PositionedTile[] {
    const tiles: PositionedTile[] = [];

    for (let q = viewWindow.minQ; q <= viewWindow.maxQ; q += 1) {
      for (let r = viewWindow.minR; r <= viewWindow.maxR; r += 1) {
        const tile = MAP_TILE_BY_KEY.get(`${q},${r}`);
        if (!tile) continue;
        const positioned = this.positionTile(tile);
        if (positioned.x < viewWindow.left - WORLD_HEX_SIZE || positioned.x > viewWindow.right + WORLD_HEX_SIZE) continue;
        if (positioned.y < viewWindow.top - WORLD_HEX_SIZE || positioned.y > viewWindow.bottom + WORLD_HEX_SIZE) continue;
        tiles.push(positioned);
      }
    }

    return tiles;
  }

  private getVisibleTerrainChunks(viewWindow: ViewWindow): { chunkQ: number; chunkR: number }[] {
    const chunks: { chunkQ: number; chunkR: number }[] = [];
    const minChunkQ = Math.floor(viewWindow.minQ / TERRAIN_CHUNK_SIZE);
    const maxChunkQ = Math.floor(viewWindow.maxQ / TERRAIN_CHUNK_SIZE);
    const minChunkR = Math.floor(viewWindow.minR / TERRAIN_CHUNK_SIZE);
    const maxChunkR = Math.floor(viewWindow.maxR / TERRAIN_CHUNK_SIZE);

    for (let chunkQ = minChunkQ; chunkQ <= maxChunkQ; chunkQ += 1) {
      for (let chunkR = minChunkR; chunkR <= maxChunkR; chunkR += 1) {
        chunks.push({ chunkQ, chunkR });
      }
    }

    return chunks;
  }

  private getTerrainChunkTexture(chunkQ: number, chunkR: number): TerrainChunkTexture | undefined {
    const cacheKey = `terrain-chunk-${chunkQ},${chunkR}`;
    const cached = this.terrainChunkTextures.get(cacheKey);
    if (cached) return cached;

    const rawMinQ = chunkQ * TERRAIN_CHUNK_SIZE;
    const rawMinR = chunkR * TERRAIN_CHUNK_SIZE;
    const minQ = Math.max(WORLD.minQ, rawMinQ);
    const maxQ = Math.min(WORLD.maxQ, rawMinQ + TERRAIN_CHUNK_SIZE - 1);
    const minR = Math.max(WORLD.minR, rawMinR);
    const maxR = Math.min(WORLD.maxR, rawMinR + TERRAIN_CHUNK_SIZE - 1);
    const tiles: PositionedTile[] = [];

    for (let q = minQ; q <= maxQ; q += 1) {
      for (let r = minR; r <= maxR; r += 1) {
        const tile = MAP_TILE_BY_KEY.get(`${q},${r}`);
        if (tile) tiles.push(this.positionTile(tile));
      }
    }

    if (tiles.length === 0) return undefined;

    tiles.sort((a, b) => a.y - b.y || a.r - b.r);
    const margin = 18;
    const textureLeft = Math.floor(Math.min(...tiles.map((tile) => tile.x)) - WORLD_HEX_SIZE - margin);
    const textureRight = Math.ceil(Math.max(...tiles.map((tile) => tile.x)) + WORLD_HEX_SIZE + margin);
    const textureTop = Math.floor(Math.min(...tiles.map((tile) => tile.y)) - WORLD_HEX_SIZE * WORLD_TILT - margin);
    const textureBottom = Math.ceil(Math.max(...tiles.map((tile) => tile.y)) + WORLD_HEX_SIZE * WORLD_TILT + margin);
    const width = textureRight - textureLeft;
    const height = textureBottom - textureTop;
    const graphics = this.add.graphics();

    tiles.forEach((tile) => {
      drawHexTile(graphics, tile.x - textureLeft, tile.y - textureTop, TERRAINS[tile.terrain]);
    });
    graphics.generateTexture(cacheKey, width, height);
    graphics.destroy();

    const chunk = { key: cacheKey, x: textureLeft, y: textureTop, lastUsed: this.renderSerial };
    this.terrainChunkTextures.set(cacheKey, chunk);
    return chunk;
  }

  private evictTerrainChunkTextures(visibleKeys: Set<string>): void {
    if (this.terrainChunkTextures.size <= MAX_TERRAIN_CHUNK_TEXTURES) return;

    const staleChunks = [...this.terrainChunkTextures.values()]
      .filter((chunk) => !visibleKeys.has(chunk.key))
      .sort((a, b) => a.lastUsed - b.lastUsed);

    while (this.terrainChunkTextures.size > MAX_TERRAIN_CHUNK_TEXTURES && staleChunks.length > 0) {
      const chunk = staleChunks.shift();
      if (!chunk) break;
      this.terrainChunkTextures.delete(chunk.key);
      this.textures.remove(chunk.key);
    }
  }

  private needsViewportRefresh(): boolean {
    if (!this.renderedWindow) return true;
    const view = this.cameras.main.worldView;
    const margin = 180 / Math.max(0.65, this.cameras.main.zoom);
    return view.left < this.renderedWindow.left + margin
      || view.right > this.renderedWindow.right - margin
      || view.top < this.renderedWindow.top + margin
      || view.bottom > this.renderedWindow.bottom - margin;
  }

  private positionTile(tile: MapTile): PositionedTile {
    const pixel = hexToPixel(tile.q, tile.r, WORLD_HEX_SIZE);
    const projected = isoProject(pixel.x, pixel.y, WORLD_TILT);
    return { ...tile, x: projected.x, y: projected.y };
  }

  private worldToAxial(x: number, y: number): { q: number; r: number } {
    const q = x / (WORLD_HEX_SIZE * 1.5);
    const r = y / (WORLD_HEX_SIZE * Math.sqrt(3) * WORLD_TILT) - q / 2;
    return { q, r };
  }

  private roundAxial(coord: { q: number; r: number }): { q: number; r: number } {
    const x = coord.q;
    const z = coord.r;
    const y = -x - z;
    let rx = Math.round(x);
    let ry = Math.round(y);
    let rz = Math.round(z);
    const xDiff = Math.abs(rx - x);
    const yDiff = Math.abs(ry - y);
    const zDiff = Math.abs(rz - z);

    if (xDiff > yDiff && xDiff > zDiff) rx = -ry - rz;
    else if (yDiff > zDiff) ry = -rx - rz;
    else rz = -rx - ry;

    return { q: rx, r: rz };
  }

  private setCameraBounds(): void {
    const corners = [
      this.positionTile({ q: WORLD.minQ, r: WORLD.minR, terrain: 'baked' }),
      this.positionTile({ q: WORLD.minQ, r: WORLD.maxR, terrain: 'baked' }),
      this.positionTile({ q: WORLD.maxQ, r: WORLD.minR, terrain: 'baked' }),
      this.positionTile({ q: WORLD.maxQ, r: WORLD.maxR, terrain: 'baked' }),
    ];
    const xs = corners.map((tile) => tile.x);
    const ys = corners.map((tile) => tile.y);
    const minX = Math.min(...xs) - 420;
    const maxX = Math.max(...xs) + 420;
    const minY = Math.min(...ys) - 320;
    const maxY = Math.max(...ys) + 360;

    this.cameras.main.setBounds(minX, minY, maxX - minX, maxY - minY);
  }
}

function hasHatch(slots: SlotGrid | undefined, hatchType: HatchTypeId): boolean {
  if (!slots) return false;
  return Object.values(slots).some((edgeSlots) => edgeSlots.includes(hatchType));
}

function hasEdgeHatch(slots: SlotGrid | undefined, edgeId: EdgeId, hatchType: HatchTypeId): boolean {
  return slots?.[edgeId]?.includes(hatchType) ?? false;
}

function isEnergyHatch(hatchType: HatchTypeId): boolean {
  return hatchType === 'energy_in' || hatchType === 'energy_out';
}

function isOpposingHatchPair(first: HatchTypeId, second: HatchTypeId): boolean {
  return HATCH_TYPES[first].direction !== HATCH_TYPES[second].direction
    && (HATCH_TYPES[first].direction === 'in' || HATCH_TYPES[first].direction === 'out')
    && (HATCH_TYPES[second].direction === 'in' || HATCH_TYPES[second].direction === 'out');
}

function hatchDirectionColor(hatchType: HatchTypeId): number {
  const direction = HATCH_TYPES[hatchType].direction;
  if (direction === 'in') return 0x2468b8;
  if (direction === 'out') return 0xf28c28;
  return HATCH_TYPES[hatchType].color;
}

function fillTriangle(graphics: Phaser.GameObjects.Graphics, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number): void {
  graphics.beginPath();
  graphics.moveTo(x1, y1);
  graphics.lineTo(x2, y2);
  graphics.lineTo(x3, y3);
  graphics.closePath();
  graphics.fillPath();
}
