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
  hasFixedHatches,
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
import { FactorySimulation, type PipeFlowSnapshot } from '../systems/factory';
import { hexCorners, hexKey, hexToPixel, isoProject } from '../hex';
import { drawDeposit, drawHexSelection, drawHexTile, drawMachine, WORLD_HEX_SIZE, WORLD_TILT } from '../rendering/worldRenderer';
import { HudController, type ConnectionMode, type HudPage, type LogisticsSummary } from '../../ui/hud';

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
  key: string;
  edgeId: EdgeId;
  slotIndex: number;
  hatchType: HatchTypeId;
}

interface HatchWheelTarget {
  key: string;
  edgeId: EdgeId;
  slotIndex: number;
}

interface HatchEndpoint {
  key: string;
  edgeId: EdgeId;
  slotIndex: number;
  hatchType: HatchTypeId;
  x: number;
  y: number;
}

interface RecentPipeFlow extends PipeFlowSnapshot {
  id: number;
  path: string[];
  startedAt: number;
  expiresAt: number;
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
  private hatchDragType: HatchTypeId | null = null;
  private connectionDragSource: HatchEndpoint | null = null;
  private connectionDragPoint: { x: number; y: number } | null = null;
  private hudPage: HudPage = 'world';
  private lastMessage = 'Select a tile, mine deposits from the inspector, or drag a building from Build.';
  private pointerDownAt: Phaser.Math.Vector2 | null = null;
  private cameraScrollAt: Phaser.Math.Vector2 | null = null;
  private renderQueued = false;
  private renderSerial = 0;
  private nextPipeAnimationRender = 0;
  private nextPipeFlowId = 1;
  private recentPipeFlows: RecentPipeFlow[] = [];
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
      previewHatchAt: (clientX, clientY, hatchType) => this.previewHatchAt(clientX, clientY, hatchType),
      dropHatchAt: (clientX, clientY, hatchType, fromEdgeId, fromSlotIndex) => this.dropHatchAt(clientX, clientY, hatchType, fromEdgeId, fromSlotIndex),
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
        const result = this.simulation.step(this.placements, this.slotsByKey, this.cablesByKey, this.pipesByKey);
        this.recordPipeFlows(result.pipeFlows);
        if (result.events.length > 0) this.lastMessage = result.events[0];
        this.renderWorld();
        this.publishHudState();
      },
    });
  }

  update(time: number): void {
    if (time < this.nextPipeAnimationRender || (!this.hasPlacedPipes() && this.recentPipeFlows.length === 0)) return;
    this.nextPipeAnimationRender = time + 120;
    this.renderWorld();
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
      const renderSlots = this.previewSlots(key, slots);
      const state = this.simulation.getMachineState(placement, slots);
      drawMachine(machines, tile.x, tile.y - 33, MACHINES[placement.machineId], resolveTier(slots), renderSlots, this.shouldShowHatchWheel(key, placement), state, this.tickPhase());
    });
    this.worldLayer.add(machines);

    const overlay = this.add.graphics();
    this.drawConnectionOverlay(overlay, sortedTiles, placementByKey);
    this.worldLayer.add(overlay);

    if (this.buildMachineId && this.buildPreviewKey) {
      const previewTile = MAP_TILE_BY_KEY.get(this.buildPreviewKey);
      const blocked = previewTile ? !this.canPlaceMachineOnTile(this.buildMachineId, this.buildPreviewKey, placementByKey) : true;
      if (previewTile) {
        const positioned = this.positionTile(previewTile);
        const preview = this.add.graphics().setAlpha(blocked ? 0.24 : 0.52);
        drawMachine(preview, positioned.x, positioned.y - 33, MACHINES[this.buildMachineId], 0, undefined, false, undefined, this.tickPhase());
        this.worldLayer.add(preview);
      }
    }

  }

  private previewSlots(key: string, slots: SlotGrid | undefined): SlotGrid | undefined {
    if (!slots || !this.hatchPreview || this.hatchPreview.key !== key) return slots;
    const preview = cloneSlots(slots);
    preview[this.hatchPreview.edgeId][this.hatchPreview.slotIndex] = this.hatchPreview.hatchType;
    return preview;
  }

  private shouldShowHatchWheel(key: string, placement: MachinePlacement): boolean {
    if (key === this.selectedKey) return true;
    if (!this.hatchDragType || this.selectedPlacement()) return false;
    return this.machineCanAcceptDraggedHatch(placement, this.hatchDragType);
  }

  private drawEnergyCables(graphics: Phaser.GameObjects.Graphics, _placementByKey: Map<string, MachinePlacement>): void {
    const drawn = new Set<string>();

    this.cablesByKey.forEach((cables, key) => {
      const fromTile = MAP_TILE_BY_KEY.get(key);
      if (!fromTile) return;
      const from = this.positionTile(fromTile);

      (Object.keys(cables) as EdgeId[]).forEach((edgeId) => {
        if (!cables[edgeId]) return;
        const direction = EDGE_DIRECTIONS[edgeId];
        const toKey = `${fromTile.q + direction.q},${fromTile.r + direction.r}`;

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

  private drawLogisticsPipes(graphics: Phaser.GameObjects.Graphics, _placementByKey: Map<string, MachinePlacement>): void {
    const drawn = new Set<string>();

    this.pipesByKey.forEach((pipes, key) => {
      const fromTile = MAP_TILE_BY_KEY.get(key);
      if (!fromTile) return;
      const from = this.positionTile(fromTile);

      (Object.keys(pipes) as EdgeId[]).forEach((edgeId) => {
        const pipeItems = pipes[edgeId];
        if (pipeItems.length === 0) return;
        const direction = EDGE_DIRECTIONS[edgeId];
        const toKey = `${fromTile.q + direction.q},${fromTile.r + direction.r}`;

        pipeItems.forEach((pipeItem, pipeIndex) => {
          const drawKey = [...[key, toKey].sort(), pipeItem].join('|');
          if (drawn.has(drawKey)) return;
          drawn.add(drawKey);

          const toTile = MAP_TILE_BY_KEY.get(toKey);
          if (!toTile) return;
          const to = this.positionTile(toTile);
          const pipe = MATERIAL_BY_NAME[pipeItem]?.pipe;
          const color = pipe?.medium === 'fluid' ? 0x4a9bc2 : 0x72c97a;
          const offset = pipe?.medium === 'fluid' ? -7 - pipeIndex * 2 : -1 + pipeIndex * 2;
          graphics.lineStyle(6, 0x30271e, 0.42);
          graphics.lineBetween(from.x, from.y + offset + 3, to.x, to.y + offset + 3);
          graphics.lineStyle(2, color, 0.9);
          graphics.lineBetween(from.x, from.y + offset, to.x, to.y + offset);
        });
      });
    });

    this.drawActivePipeFlowPulses(graphics);
  }

  private recordPipeFlows(flows: PipeFlowSnapshot[]): void {
    const now = this.time.now;
    this.recentPipeFlows = this.recentPipeFlows.filter((flow) => flow.expiresAt > now);

    flows.forEach((flow) => {
      const path = this.findExistingPipePath(flow.fromKey, flow.toKey, flow.pipeItem);
      if (!path || path.length < 2) return;
      this.recentPipeFlows.push({
        ...flow,
        id: this.nextPipeFlowId,
        path,
        startedAt: now,
        expiresAt: now + Math.max(900, path.length * 180),
      });
      this.nextPipeFlowId += 1;
    });

    if (this.recentPipeFlows.length > 60) this.recentPipeFlows = this.recentPipeFlows.slice(-60);
  }

  private drawActivePipeFlowPulses(graphics: Phaser.GameObjects.Graphics): void {
    const now = this.time.now;
    this.recentPipeFlows = this.recentPipeFlows.filter((flow) => flow.expiresAt > now);

    this.recentPipeFlows.forEach((flow) => {
      const segmentCount = flow.path.length - 1;
      const age = Math.max(0, now - flow.startedAt);
      const duration = Math.max(1, flow.expiresAt - flow.startedAt);
      const position = Math.min(segmentCount - 0.001, (age / duration) * (segmentCount + 0.65));
      const segmentIndex = Math.max(0, Math.min(segmentCount - 1, Math.floor(position)));
      const progress = Phaser.Math.Clamp(position - segmentIndex, 0, 1);
      this.drawPipeFlowPulseOnSegment(graphics, flow, segmentIndex, progress);
    });
  }

  private drawPipeFlowPulseOnSegment(graphics: Phaser.GameObjects.Graphics, flow: RecentPipeFlow, segmentIndex: number, progress: number): void {
    const fromKey = flow.path[segmentIndex];
    const toKey = flow.path[segmentIndex + 1];
    const fromTile = MAP_TILE_BY_KEY.get(fromKey);
    const toTile = MAP_TILE_BY_KEY.get(toKey);
    const edgeId = this.edgeBetween(fromKey, toKey);
    if (!fromTile || !toTile || !edgeId) return;

    const from = this.positionTile(fromTile);
    const to = this.positionTile(toTile);
    const pipe = MATERIAL_BY_NAME[flow.pipeItem]?.pipe;
    const pipeIndex = this.pipesByKey.get(fromKey)?.[edgeId].indexOf(flow.pipeItem) ?? 0;
    const color = flow.medium === 'fluid' ? 0x4a9bc2 : 0x72c97a;
    const offset = pipe?.medium === 'fluid' ? -7 - Math.max(0, pipeIndex) * 2 : -1 + Math.max(0, pipeIndex) * 2;
    const x = Phaser.Math.Linear(from.x, to.x, progress);
    const y = Phaser.Math.Linear(from.y + offset, to.y + offset, progress);

    graphics.fillStyle(color, 0.95);
    if (flow.medium === 'fluid') {
      graphics.fillCircle(x, y, 3.2);
      graphics.fillStyle(0xcff4ff, 0.72);
      graphics.fillCircle(x - 1, y - 1, 1.2);
      return;
    }

    graphics.fillRoundedRect(x - 3, y - 3, 6, 6, 1.5);
  }

  private findExistingPipePath(sourceKey: string, targetKey: string, pipeItem: string): string[] | null {
    if (sourceKey === targetKey) return [sourceKey];

    const open = [sourceKey];
    const cameFrom = new Map<string, string | null>([[sourceKey, null]]);

    while (open.length > 0) {
      const current = open.shift();
      if (!current) break;
      if (current === targetKey) return reconstructPath(cameFrom, current);

      EDGES.forEach((edge) => {
        const next = this.neighborKey(current, edge.id);
        if (!next || cameFrom.has(next)) return;
        if (!this.isPipeEdgeConnected(current, next, edge.id, pipeItem)) return;
        cameFrom.set(next, current);
        open.push(next);
      });
    }

    return null;
  }

  private drawConnectionOverlay(graphics: Phaser.GameObjects.Graphics, sortedTiles: PositionedTile[], placementByKey: Map<string, MachinePlacement>): void {
    if (this.connectionMode === 'none') return;

    const color = this.connectionMode === 'energy' ? 0xf0a147 : this.connectionMode === 'fluid_logistics' ? 0x4a9bc2 : 0x72c97a;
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
        const edgeSlots = slots[edge.id];
        edgeSlots.forEach((hatchType, slotIndex) => {
          if (!this.isHatchVisibleInOverlay(hatchType)) return;
          const position = this.hatchEndpointPosition(tile, edge.id, slotIndex, edgeSlots.length);
          endpoints.push({ key, edgeId: edge.id, slotIndex, hatchType, x: position.x, y: position.y });
        });
      });
    });

    return endpoints;
  }

  private hatchEndpointPosition(tile: PositionedTile, edgeId: EdgeId, slotIndex: number, slotCount = 3): { x: number; y: number } {
    const edge = EDGES.find((candidate) => candidate.id === edgeId) ?? EDGES[0];
    const offset = slotOffsets(slotCount)[slotIndex] ?? 0;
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
    if (this.tileHasConnectors(key)) {
      this.selectedKey = key;
      this.lastMessage = 'That hex already contains cable or pipe infrastructure. Connector tiles cannot host machines.';
      this.buildMachineId = null;
      this.renderWorld();
      this.publishHudState();
      return;
    }

    const deposit = DEPOSIT_BY_KEY.get(key);
    if (machineId === 'drill' && (!deposit || DEPOSITS[deposit.depositId].kind === 'fluid')) {
      this.selectedKey = key;
      this.lastMessage = deposit ? 'Basic miners need ore or crystal deposits. Use a pump for fluid deposits.' : 'Basic miners can only be placed on ore or crystal deposits.';
      this.buildMachineId = null;
      this.renderWorld();
      this.publishHudState();
      return;
    }

    const canPumpWater = tile.terrain === 'water';
    const canPumpOil = deposit?.depositId === 'oil';
    if (machineId === 'pump' && !canPumpWater && !canPumpOil) {
      this.selectedKey = key;
      this.lastMessage = 'Basic pumps can only be placed on water tiles or oil deposits.';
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
    this.installHatchOnMachine(this.selectedKey, edgeId, slotIndex, hatchType);
  }

  private installHatchOnMachine(machineKey: string, edgeId: EdgeId, slotIndex: number, hatchType: HatchTypeId): void {
    this.hatchPreview = null;
    this.hatchDragType = null;

    const placement = this.placements.find((candidate) => hexKey(candidate) === machineKey);
    const slots = this.slotsByKey.get(machineKey);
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
    this.selectedKey = machineKey;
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

    if (hasFixedHatches(placement.machineId)) {
      this.lastMessage = `${MACHINES[placement.machineId].name} hatches are built in and cannot be rearranged.`;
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
    const selectedPlacement = this.selectedPlacement();
    const nextPreview = edgeId && slotIndex !== null && hatchType && selectedPlacement ? { key: hexKey(selectedPlacement), edgeId, slotIndex, hatchType } : null;
    this.hatchDragType = hatchType;
    if (!nextPreview) this.hatchDragType = null;
    if (this.hatchPreview?.key === nextPreview?.key && this.hatchPreview?.edgeId === nextPreview?.edgeId && this.hatchPreview?.slotIndex === nextPreview?.slotIndex && this.hatchPreview?.hatchType === nextPreview?.hatchType) return;
    this.hatchPreview = nextPreview;
    this.renderWorld();
  }

  private previewHatchAt(clientX: number, clientY: number, hatchType: HatchTypeId): boolean {
    this.hatchDragType = hatchType;
    const target = this.hatchWheelSlotAtClientPoint(clientX, clientY, hatchType);
    if (!target) {
      this.hatchPreview = null;
      this.renderWorld();
      return this.selectedPlacement() ? false : this.hasCompatibleHatchDragTarget(hatchType);
    }

    const nextPreview = { key: target.key, edgeId: target.edgeId, slotIndex: target.slotIndex, hatchType };
    if (this.hatchPreview?.key !== nextPreview.key || this.hatchPreview.edgeId !== nextPreview.edgeId || this.hatchPreview.slotIndex !== nextPreview.slotIndex || this.hatchPreview.hatchType !== nextPreview.hatchType) {
      this.hatchPreview = nextPreview;
      this.renderWorld();
    }
    return true;
  }

  private dropHatchAt(clientX: number, clientY: number, hatchType: HatchTypeId, fromEdgeId?: EdgeId, fromSlotIndex?: number): boolean {
    const target = this.hatchWheelSlotAtClientPoint(clientX, clientY, hatchType);
    if (!target) return false;

    if (fromEdgeId && Number.isInteger(fromSlotIndex)) {
      if (target.key !== this.selectedKey) {
        this.lastMessage = 'Installed hatches can only be rearranged on their selected machine.';
        this.publishHudState();
        return false;
      }
      this.moveHatch(fromEdgeId, fromSlotIndex ?? -1, target.edgeId, target.slotIndex);
    } else {
      this.installHatchOnMachine(target.key, target.edgeId, target.slotIndex, hatchType);
    }
    return true;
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

    if (hasFixedHatches(placement.machineId)) {
      this.lastMessage = `${MACHINES[placement.machineId].name} hatches are built in and cannot be removed.`;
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
    const slots = this.slotsByKey.get(this.selectedKey);
    if (!buildItem) {
      this.lastMessage = `${MACHINES[placement.machineId].name} cannot be returned to storage yet.`;
      this.publishHudState();
      return;
    }

    const state = this.simulation.getMachineState(placement, slots);
    const occupiedHatch = state.hatches.find((hatch) => hatch.stored > 0);
    if (occupiedHatch) {
      this.lastMessage = `Empty ${occupiedHatch.edgeId}${occupiedHatch.slotIndex + 1} before returning ${MACHINES[placement.machineId].name}.`;
      this.publishHudState();
      return;
    }

    if (!this.simulation.storeInventoryItem(buildItem, this.placements)) {
      this.lastMessage = `Not enough workshop cache space for ${buildItem}.`;
      this.publishHudState();
      return;
    }

    let refundedHatches = 0;
    if (slots && !hasFixedHatches(placement.machineId)) {
      EDGES.forEach((edge) => {
        slots[edge.id].forEach((hatchType) => {
          if (hatchType === 'empty') return;
          const hatchItem = HATCH_ITEM_BY_TYPE[hatchType];
          if (!hatchItem) return;
          this.simulation.storeInventoryItem(hatchItem, this.placements);
          refundedHatches += 1;
        });
      });
    }

    this.placements.splice(placementIndex, 1);
    this.slotsByKey.delete(this.selectedKey);
    if (this.connectionSourceKey === this.selectedKey) this.connectionSourceKey = null;
    this.lastMessage = `Returned ${buildItem}${refundedHatches > 0 ? ` and ${refundedHatches} hatches` : ''} to the workshop cache.`;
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
          this.lastMessage = `Drag from ${HATCH_TYPES[endpoint.hatchType].name} to a compatible hatch.`;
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

    this.input.keyboard?.on('keydown', (event: KeyboardEvent) => {
      const activeElement = document.activeElement;
      if (activeElement instanceof HTMLInputElement || activeElement instanceof HTMLTextAreaElement) return;
      if (event.key === '1') this.setConnectionMode('none');
      if (event.key === '2') this.setConnectionMode('energy');
      if (event.key === '3') this.setConnectionMode('item_logistics');
      if (event.key === '4') this.setConnectionMode('fluid_logistics');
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

  private canPlaceMachineOnTile(machineId: MachineId, key: string, placementByKey = new Map(this.placements.map((placement) => [hexKey(placement), placement]))): boolean {
    const tile = MAP_TILE_BY_KEY.get(key);
    if (!tile) return false;
    if (placementByKey.has(key)) return false;
    if (this.tileHasConnectors(key)) return false;

    const deposit = DEPOSIT_BY_KEY.get(key);
    if (machineId === 'drill') return Boolean(deposit && DEPOSITS[deposit.depositId].kind !== 'fluid');
    if (machineId === 'pump') return tile.terrain === 'water' || deposit?.depositId === 'oil';
    return true;
  }

  private tileHasConnectors(key: string): boolean {
    const cables = this.cablesByKey.get(key);
    if (cables && (Object.keys(cables) as EdgeId[]).some((edgeId) => cables[edgeId])) return true;

    const pipes = this.pipesByKey.get(key);
    return Boolean(pipes && (Object.keys(pipes) as EdgeId[]).some((edgeId) => pipes[edgeId].length > 0));
  }

  private hasPlacedPipes(): boolean {
    for (const pipes of this.pipesByKey.values()) {
      if (EDGES.some((edge) => pipes[edge.id].length > 0)) return true;
    }
    return false;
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

  private hatchWheelSlotAtClientPoint(clientX: number, clientY: number, hatchType?: HatchTypeId): HatchWheelTarget | null {
    const canvasPoint = this.canvasPointFromClient(clientX, clientY);
    if (!canvasPoint) return null;

    const worldPoint = this.cameras.main.getWorldPoint(canvasPoint.x, canvasPoint.y);
    const ring = 51;
    const maxDistance = 18 / Math.max(0.65, this.cameras.main.zoom);
    let best: HatchWheelTarget | null = null;
    let bestDistance = maxDistance;

    const selectedPlacement = this.selectedPlacement();
    const candidates = selectedPlacement
      ? [selectedPlacement]
      : hatchType ? this.placements.filter((placement) => this.machineCanAcceptDraggedHatch(placement, hatchType)) : [];

    candidates.forEach((placement) => {
      const key = hexKey(placement);
      const tile = MAP_TILE_BY_KEY.get(key);
      const slots = this.slotsByKey.get(key);
      if (!tile || !slots || hasFixedHatches(placement.machineId)) return;
      if (hatchType && !this.machineCanAcceptDraggedHatch(placement, hatchType)) return;
      const positioned = this.positionTile(tile);
      const centerY = positioned.y - 32;

      EDGES.forEach((edge) => {
        const edgeSlots = slots[edge.id] ?? [];
        slotOffsets(edgeSlots.length).forEach((offset, slotIndex) => {
          const angle = (Math.PI / 180) * (edge.angle + offset * 18);
          const x = positioned.x + Math.sin(angle) * ring;
          const y = centerY - 18 - Math.cos(angle) * ring * WORLD_TILT;
          const distance = Math.hypot(x - worldPoint.x, y - worldPoint.y);
          if (distance >= bestDistance) return;
          best = { key, edgeId: edge.id, slotIndex };
          bestDistance = distance;
        });
      });
    });

    return best;
  }

  private selectedPlacement(): MachinePlacement | undefined {
    return this.selectedKey ? this.placements.find((placement) => hexKey(placement) === this.selectedKey) : undefined;
  }

  private machineCanAcceptDraggedHatch(placement: MachinePlacement, hatchType: HatchTypeId): boolean {
    if (hasFixedHatches(placement.machineId)) return false;
    if (!compatibleHatchesForMachine(placement.machineId).includes(hatchType)) return false;
    const slots = this.slotsByKey.get(hexKey(placement));
    return Boolean(slots && EDGES.some((edge) => slots[edge.id].includes('empty')));
  }

  private hasCompatibleHatchDragTarget(hatchType: HatchTypeId): boolean {
    return this.placements.some((placement) => this.machineCanAcceptDraggedHatch(placement, hatchType));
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
    const logisticsMedium = this.logisticsMediumForMode(mode);
    if (logisticsMedium && MATERIAL_BY_NAME[this.selectedConnectorItem ?? '']?.pipe?.medium !== logisticsMedium) {
      this.selectedConnectorItem = this.firstPipeItemForMedium(logisticsMedium);
    }
    if (mode === 'none') {
      this.lastMessage = 'Connection overlay closed.';
    } else {
      this.lastMessage = `${this.connectionModeLabel(mode)} overlay active. Select a connector, then drag hatch endpoints or click tiles to run paths.`;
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

    const pipe = MATERIAL_BY_NAME[item]?.pipe;
    const logisticsMedium = this.logisticsMediumForMode(mode);
    if (mode === 'energy' && item !== LV_CABLE_ITEM) {
      this.lastMessage = 'Select LV Energy Cable for the energy overlay.';
      this.publishHudState();
      return;
    }
    if (logisticsMedium && pipe?.medium !== logisticsMedium) {
      this.lastMessage = `${this.connectionModeLabel(mode)} only accepts ${logisticsMedium} pipes.`;
      this.publishHudState();
      return;
    }

    this.connectionMode = mode;
    this.selectedConnectorItem = item;
    this.connectionSourceKey = null;
    this.lastMessage = `${this.connectionModeLabel(mode)} overlay: selected ${item}. Drag between hatches or click tiles to run paths.`;
    this.renderWorld();
    this.publishHudState();
  }

  private logisticsMediumForMode(mode: ConnectionMode = this.connectionMode): 'item' | 'fluid' | null {
    if (mode === 'item_logistics') return 'item';
    if (mode === 'fluid_logistics') return 'fluid';
    return null;
  }

  private firstPipeItemForMedium(medium: 'item' | 'fluid'): string | null {
    const entry = Object.keys(MATERIAL_BY_NAME)
      .filter((item) => this.simulation.getInventoryCount(item) > 0 && MATERIAL_BY_NAME[item]?.pipe?.medium === medium)
      .sort((a, b) => a.localeCompare(b))[0];
    return entry ?? null;
  }

  private connectionModeLabel(mode: ConnectionMode = this.connectionMode): string {
    if (mode === 'energy') return 'Energy';
    if (mode === 'item_logistics') return 'Item logistics';
    if (mode === 'fluid_logistics') return 'Fluid logistics';
    return 'Build';
  }

  private handleConnectionPointerUp(key: string): void {
    const tile = MAP_TILE_BY_KEY.get(key);
    const placement = this.placements.find((candidate) => hexKey(candidate) === key);
    if (!tile) {
      this.selectedKey = null;
      this.connectionSourceKey = null;
      this.lastMessage = 'Selection cleared.';
      this.renderWorld();
      this.publishHudState();
      return;
    }

    if (!this.selectedConnectorItem) {
      this.selectedKey = placement ? key : null;
      this.lastMessage = 'Select a cable or pipe from the left panel first.';
      this.renderWorld();
      this.publishHudState();
      return;
    }

    this.selectedKey = placement ? key : null;
    if (!this.connectionSourceKey) {
      this.connectionSourceKey = key;
      this.lastMessage = `Connection source set to ${placement ? MACHINES[placement.machineId].name : key}. Click another tile to run ${this.selectedConnectorItem}.`;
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
      this.lastMessage = `Select a ${this.logisticsMediumForMode() ?? 'matching'} pipe for the ${this.connectionModeLabel()} overlay.`;
      return false;
    }

    const logisticsMedium = this.logisticsMediumForMode();
    if (logisticsMedium && pipe.medium !== logisticsMedium) {
      this.lastMessage = `${this.connectionModeLabel()} only links ${logisticsMedium} hatches.`;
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
    const path = this.connectorPathBetweenEndpoints(source, target, mode);
    if (!path) return false;
    return this.addConnectorPath(path, connectorItem, mode);
  }

  private connectEnergy(sourceKey: string, targetKey: string): boolean {
    if (this.selectedConnectorItem !== LV_CABLE_ITEM) {
      this.lastMessage = 'Select an LV energy cable for the energy overlay.';
      return false;
    }

    const path = this.findTileConnectorPath(sourceKey, targetKey);
    if (!path) return false;
    return this.addConnectorPath(path, LV_CABLE_ITEM, 'energy');
  }

  private connectLogistics(sourceKey: string, targetKey: string): boolean {
    const pipeItem = this.selectedConnectorItem;
    const pipe = pipeItem ? MATERIAL_BY_NAME[pipeItem]?.pipe : undefined;
    if (!pipeItem || !pipe) {
      this.lastMessage = `Select a ${this.logisticsMediumForMode() ?? 'matching'} pipe for the ${this.connectionModeLabel()} overlay.`;
      return false;
    }

    const logisticsMedium = this.logisticsMediumForMode();
    if (logisticsMedium && pipe.medium !== logisticsMedium) {
      this.lastMessage = `${this.connectionModeLabel()} only routes ${logisticsMedium} pipes.`;
      return false;
    }

    const path = this.findTileConnectorPath(sourceKey, targetKey);
    if (!path) return false;
    return this.addConnectorPath(path, pipeItem, 'logistics');
  }

  private edgeBetween(sourceKey: string, targetKey: string): EdgeId | null {
    const source = parseHexKey(sourceKey);
    const target = parseHexKey(targetKey);
    if (!source || !target) return null;

    const deltaQ = target.q - source.q;
    const deltaR = target.r - source.r;
    return EDGES.find((edge) => EDGE_DIRECTIONS[edge.id].q === deltaQ && EDGE_DIRECTIONS[edge.id].r === deltaR)?.id ?? null;
  }

  private connectorPathBetweenEndpoints(source: HatchEndpoint, target: HatchEndpoint, mode: 'energy' | 'logistics'): string[] | null {
    if (source.key === target.key) {
      this.lastMessage = 'Connect hatches on different machines.';
      return null;
    }

    const directEdge = this.edgeBetween(source.key, target.key);
    if (directEdge && source.edgeId === directEdge && target.edgeId === OPPOSITE_EDGE[directEdge]) return [source.key, target.key];

    const sourceExit = this.neighborKey(source.key, source.edgeId);
    const targetExit = this.neighborKey(target.key, target.edgeId);
    if (!sourceExit || !targetExit) {
      this.lastMessage = `${mode === 'energy' ? 'Energy cables' : 'Pipes'} need valid world tiles outside both selected hatches.`;
      return null;
    }

    if (sourceExit === target.key || targetExit === source.key) {
      this.lastMessage = 'For adjacent machines, drop onto hatches that face each other across the shared edge.';
      return null;
    }

    if (this.machineAtKey(sourceExit) || this.machineAtKey(targetExit)) {
      this.lastMessage = `${mode === 'energy' ? 'Energy cables' : 'Pipes'} cannot route through another machine tile.`;
      return null;
    }

    const blocked = new Set(this.placements.map((placement) => hexKey(placement)));
    const middle = this.findConnectorPath(sourceExit, targetExit, blocked);
    if (!middle) {
      this.lastMessage = `No clear route for ${mode === 'energy' ? 'energy cable' : 'pipe'} path.`;
      return null;
    }

    return [source.key, ...middle, target.key];
  }

  private findTileConnectorPath(sourceKey: string, targetKey: string): string[] | null {
    if (!MAP_TILE_BY_KEY.has(sourceKey) || !MAP_TILE_BY_KEY.has(targetKey)) {
      this.lastMessage = 'Connection path must stay inside the generated world.';
      return null;
    }

    const blocked = new Set(this.placements.map((placement) => hexKey(placement)));
    blocked.delete(sourceKey);
    blocked.delete(targetKey);
    const path = this.findConnectorPath(sourceKey, targetKey, blocked);
    if (!path) this.lastMessage = 'No clear route for that connection path.';
    return path;
  }

  private findConnectorPath(sourceKey: string, targetKey: string, blocked: Set<string>): string[] | null {
    if (sourceKey === targetKey) return [sourceKey];
    if (!MAP_TILE_BY_KEY.has(sourceKey) || !MAP_TILE_BY_KEY.has(targetKey)) return null;

    const open = [sourceKey];
    const cameFrom = new Map<string, string | null>([[sourceKey, null]]);
    const cost = new Map<string, number>([[sourceKey, 0]]);
    const closed = new Set<string>();
    let iterations = 0;

    while (open.length > 0 && iterations < 20000) {
      iterations += 1;
      let bestIndex = 0;
      let bestScore = Number.POSITIVE_INFINITY;
      for (let index = 0; index < open.length; index += 1) {
        const candidate = open[index];
        const score = (cost.get(candidate) ?? 0) + hexDistance(candidate, targetKey);
        if (score >= bestScore) continue;
        bestScore = score;
        bestIndex = index;
      }

      const current = open.splice(bestIndex, 1)[0];
      if (current === targetKey) return reconstructPath(cameFrom, current);
      closed.add(current);

      EDGES.forEach((edge) => {
        const next = this.neighborKey(current, edge.id);
        if (!next || closed.has(next)) return;
        if (blocked.has(next) && next !== targetKey) return;
        const nextCost = (cost.get(current) ?? 0) + 1;
        if (cost.has(next) && nextCost >= (cost.get(next) ?? 0)) return;
        cameFrom.set(next, current);
        cost.set(next, nextCost);
        if (!open.includes(next)) open.push(next);
      });
    }

    return null;
  }

  private addConnectorPath(path: string[], connectorItem: string, mode: 'energy' | 'logistics'): boolean {
    if (path.length < 2) {
      this.lastMessage = 'Connection path needs at least two tiles.';
      return false;
    }

    const segments = path.slice(0, -1).map((sourceKey, index) => {
      const targetKey = path[index + 1];
      const edgeId = this.edgeBetween(sourceKey, targetKey);
      return edgeId ? { sourceKey, targetKey, edgeId, targetEdgeId: OPPOSITE_EDGE[edgeId] } : null;
    });
    if (segments.some((segment) => !segment)) {
      this.lastMessage = 'Connection paths can only use adjacent hexes.';
      return false;
    }

    const missingSegments = segments.filter((segment): segment is NonNullable<typeof segment> => {
      if (!segment) return false;
      return mode === 'energy'
        ? !this.hasEnergySegment(segment.sourceKey, segment.targetKey, segment.edgeId)
        : !this.hasPipeSegment(segment.sourceKey, segment.targetKey, segment.edgeId, connectorItem);
    });

    if (missingSegments.length === 0) {
      this.removeConnectorSegments(segments.filter((segment): segment is NonNullable<typeof segment> => Boolean(segment)), connectorItem, mode);
      return true;
    }

    if (this.simulation.getInventoryCount(connectorItem) < missingSegments.length) {
      this.lastMessage = `Need ${missingSegments.length} ${connectorItem} for that path.`;
      return false;
    }

    for (let index = 0; index < missingSegments.length; index += 1) this.simulation.consumeInventoryItem(connectorItem);
    missingSegments.forEach((segment) => {
      if (mode === 'energy') this.setEnergySegment(segment.sourceKey, segment.targetKey, segment.edgeId);
      else this.setPipeSegment(segment.sourceKey, segment.targetKey, segment.edgeId, connectorItem);
    });

    this.lastMessage = `Placed ${missingSegments.length} ${connectorItem} segment${missingSegments.length === 1 ? '' : 's'}.`;
    return true;
  }

  private removeConnectorSegments(segments: { sourceKey: string; targetKey: string; edgeId: EdgeId }[], connectorItem: string, mode: 'energy' | 'logistics'): void {
    segments.forEach((segment) => {
      if (mode === 'energy') this.removeEnergySegment(segment.sourceKey, segment.targetKey, segment.edgeId);
      else this.removePipeSegment(segment.sourceKey, segment.targetKey, segment.edgeId, connectorItem);
    });
    this.simulation.storeInventoryItem(connectorItem, this.placements, segments.length);
    this.lastMessage = `Removed ${segments.length} ${connectorItem} segment${segments.length === 1 ? '' : 's'} and returned them to storage.`;
  }

  private hasEnergySegment(sourceKey: string, targetKey: string, edgeId: EdgeId): boolean {
    const targetEdgeId = OPPOSITE_EDGE[edgeId];
    return Boolean(this.cablesByKey.get(sourceKey)?.[edgeId] || this.cablesByKey.get(targetKey)?.[targetEdgeId]);
  }

  private setEnergySegment(sourceKey: string, targetKey: string, edgeId: EdgeId): void {
    const targetEdgeId = OPPOSITE_EDGE[edgeId];
    const sourceCables = this.cablesByKey.get(sourceKey) ?? createEmptyCables();
    const targetCables = this.cablesByKey.get(targetKey) ?? createEmptyCables();
    sourceCables[edgeId] = true;
    targetCables[targetEdgeId] = true;
    this.cablesByKey.set(sourceKey, sourceCables);
    this.cablesByKey.set(targetKey, targetCables);
  }

  private removeEnergySegment(sourceKey: string, targetKey: string, edgeId: EdgeId): void {
    const targetEdgeId = OPPOSITE_EDGE[edgeId];
    const sourceCables = this.cablesByKey.get(sourceKey);
    const targetCables = this.cablesByKey.get(targetKey);
    if (sourceCables) sourceCables[edgeId] = false;
    if (targetCables) targetCables[targetEdgeId] = false;
  }

  private hasPipeSegment(sourceKey: string, targetKey: string, edgeId: EdgeId, pipeItem: string): boolean {
    const targetEdgeId = OPPOSITE_EDGE[edgeId];
    return Boolean(this.pipesByKey.get(sourceKey)?.[edgeId]?.includes(pipeItem) || this.pipesByKey.get(targetKey)?.[targetEdgeId]?.includes(pipeItem));
  }

  private setPipeSegment(sourceKey: string, targetKey: string, edgeId: EdgeId, pipeItem: string): void {
    const targetEdgeId = OPPOSITE_EDGE[edgeId];
    const sourcePipes = this.pipesByKey.get(sourceKey) ?? createEmptyPipes();
    const targetPipes = this.pipesByKey.get(targetKey) ?? createEmptyPipes();
    if (!sourcePipes[edgeId].includes(pipeItem)) sourcePipes[edgeId].push(pipeItem);
    if (!targetPipes[targetEdgeId].includes(pipeItem)) targetPipes[targetEdgeId].push(pipeItem);
    this.pipesByKey.set(sourceKey, sourcePipes);
    this.pipesByKey.set(targetKey, targetPipes);
  }

  private removePipeSegment(sourceKey: string, targetKey: string, edgeId: EdgeId, pipeItem: string): void {
    const targetEdgeId = OPPOSITE_EDGE[edgeId];
    const sourcePipes = this.pipesByKey.get(sourceKey);
    const targetPipes = this.pipesByKey.get(targetKey);
    if (sourcePipes) sourcePipes[edgeId] = sourcePipes[edgeId].filter((item) => item !== pipeItem);
    if (targetPipes) targetPipes[targetEdgeId] = targetPipes[targetEdgeId].filter((item) => item !== pipeItem);
  }

  private neighborKey(key: string, edgeId: EdgeId): string | null {
    const coord = parseHexKey(key);
    if (!coord) return null;
    const direction = EDGE_DIRECTIONS[edgeId];
    const nextKey = `${coord.q + direction.q},${coord.r + direction.r}`;
    return MAP_TILE_BY_KEY.has(nextKey) ? nextKey : null;
  }

  private machineAtKey(key: string): boolean {
    return this.placements.some((placement) => hexKey(placement) === key);
  }

  private machineSupportsCurrentConnector(key: string): boolean {
    const slots = this.slotsByKey.get(key);
    if (!slots) return false;

    if (this.connectionMode === 'energy') {
      return hasHatch(slots, 'energy_in') || hasHatch(slots, 'energy_out');
    }

    const logisticsMedium = this.logisticsMediumForMode();
    if (logisticsMedium === 'fluid') return hasHatch(slots, 'fluid_in') || hasHatch(slots, 'fluid_out');
    if (logisticsMedium === 'item') return hasHatch(slots, 'item_in') || hasHatch(slots, 'item_out');
    return false;
  }

  private isHatchVisibleInOverlay(hatchType: HatchTypeId): boolean {
    if (hatchType === 'empty') return false;
    if (this.connectionMode === 'energy') return isEnergyHatch(hatchType);
    const logisticsMedium = this.logisticsMediumForMode();
    if (logisticsMedium === 'fluid') return hatchType === 'fluid_in' || hatchType === 'fluid_out';
    if (logisticsMedium === 'item') return hatchType === 'item_in' || hatchType === 'item_out';
    return false;
  }

  private publishHudState(): void {
    if (!this.hud) return;

    const selectedPlacement = this.selectedKey ? this.placements.find((placement) => hexKey(placement) === this.selectedKey) : undefined;
    const selectedTile = this.selectedKey ? MAP_TILE_BY_KEY.get(this.selectedKey) : undefined;
    const selectedDeposit = this.selectedKey ? DEPOSIT_BY_KEY.get(this.selectedKey) : undefined;
    const snapshot = this.simulation.getSnapshot(this.placements, this.slotsByKey, this.cablesByKey);
    const selectedPowerGridId = this.selectedKey
      ? snapshot.powerGrids
        .filter((grid) => grid.keys.includes(this.selectedKey ?? ''))
        .sort((a, b) => b.cableSegments - a.cableSegments || b.capacity - a.capacity)[0]?.id ?? null
      : null;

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
      selectedPowerGridId,
      logisticsSummary: this.getLogisticsSummary(),
      ...snapshot,
    });
  }

  private getLogisticsSummary(): LogisticsSummary {
    const machineKeys = new Set(this.placements.map((placement) => hexKey(placement)));
    const connectorKeys = new Set<string>();
    const energySegments = new Set<string>();
    const pipeSegmentsByItem = new Map<string, Set<string>>();

    this.cablesByKey.forEach((cables, key) => {
      EDGES.forEach((edge) => {
        if (!cables[edge.id]) return;
        const nextKey = this.neighborKey(key, edge.id);
        if (!nextKey) return;
        connectorKeys.add(key);
        connectorKeys.add(nextKey);
        energySegments.add(connectionSegmentKey(key, nextKey));
      });
    });

    this.pipesByKey.forEach((pipes, key) => {
      EDGES.forEach((edge) => {
        const nextKey = this.neighborKey(key, edge.id);
        if (!nextKey) return;
        pipes[edge.id].forEach((pipeItem) => {
          connectorKeys.add(key);
          connectorKeys.add(nextKey);
          const segments = pipeSegmentsByItem.get(pipeItem) ?? new Set<string>();
          segments.add(connectionSegmentKey(key, nextKey));
          pipeSegmentsByItem.set(pipeItem, segments);
        });
      });
    });

    const pipeNetworks = [...pipeSegmentsByItem.entries()]
      .map(([item, segments]) => {
        const pipe = MATERIAL_BY_NAME[item]?.pipe;
        return {
          item,
          medium: pipe?.medium ?? 'item',
          rate: pipe?.rate ?? 0,
          unit: pipe?.unit ?? 'items/s',
          segments: segments.size,
          networks: this.countPipeNetworks(item),
        };
      })
      .sort((a, b) => a.medium.localeCompare(b.medium) || a.item.localeCompare(b.item));

    return {
      connectorTiles: [...connectorKeys].filter((key) => !machineKeys.has(key)).length,
      machineConnectorTiles: [...connectorKeys].filter((key) => machineKeys.has(key)).length,
      energySegments: energySegments.size,
      energyNetworks: this.countEnergyNetworks(),
      pipeSegments: pipeNetworks.reduce((total, pipe) => total + pipe.segments, 0),
      itemPipeSegments: pipeNetworks.filter((pipe) => pipe.medium === 'item').reduce((total, pipe) => total + pipe.segments, 0),
      fluidPipeSegments: pipeNetworks.filter((pipe) => pipe.medium === 'fluid').reduce((total, pipe) => total + pipe.segments, 0),
      pipeNetworks,
    };
  }

  private countEnergyNetworks(): number {
    const visited = new Set<string>();
    let networks = 0;

    [...this.cablesByKey.keys()].forEach((startKey) => {
      if (visited.has(startKey) || !this.hasEnergyOnTile(startKey)) return;
      networks += 1;
      const queue = [startKey];
      visited.add(startKey);

      while (queue.length > 0) {
        const key = queue.shift();
        if (!key) break;
        EDGES.forEach((edge) => {
          const nextKey = this.neighborKey(key, edge.id);
          if (!nextKey || visited.has(nextKey) || !this.isEnergyEdgeConnected(key, nextKey, edge.id)) return;
          visited.add(nextKey);
          queue.push(nextKey);
        });
      }
    });

    return networks;
  }

  private countPipeNetworks(pipeItem: string): number {
    const visited = new Set<string>();
    let networks = 0;

    [...this.pipesByKey.keys()].forEach((startKey) => {
      if (visited.has(startKey) || !this.hasPipeOnTile(startKey, pipeItem)) return;
      networks += 1;
      const queue = [startKey];
      visited.add(startKey);

      while (queue.length > 0) {
        const key = queue.shift();
        if (!key) break;
        EDGES.forEach((edge) => {
          const nextKey = this.neighborKey(key, edge.id);
          if (!nextKey || visited.has(nextKey) || !this.isPipeEdgeConnected(key, nextKey, edge.id, pipeItem)) return;
          visited.add(nextKey);
          queue.push(nextKey);
        });
      }
    });

    return networks;
  }

  private hasEnergyOnTile(key: string): boolean {
    const cables = this.cablesByKey.get(key);
    return Boolean(cables && EDGES.some((edge) => cables[edge.id]));
  }

  private hasPipeOnTile(key: string, pipeItem: string): boolean {
    const pipes = this.pipesByKey.get(key);
    return Boolean(pipes && EDGES.some((edge) => pipes[edge.id].includes(pipeItem)));
  }

  private isEnergyEdgeConnected(sourceKey: string, targetKey: string, edgeId: EdgeId): boolean {
    const targetEdgeId = OPPOSITE_EDGE[edgeId];
    return Boolean(this.cablesByKey.get(sourceKey)?.[edgeId] || this.cablesByKey.get(targetKey)?.[targetEdgeId]);
  }

  private isPipeEdgeConnected(sourceKey: string, targetKey: string, edgeId: EdgeId, pipeItem: string): boolean {
    const targetEdgeId = OPPOSITE_EDGE[edgeId];
    return Boolean(this.pipesByKey.get(sourceKey)?.[edgeId]?.includes(pipeItem) || this.pipesByKey.get(targetKey)?.[targetEdgeId]?.includes(pipeItem));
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

function parseHexKey(key: string): { q: number; r: number } | null {
  const [q, r] = key.split(',').map(Number);
  if (!Number.isFinite(q) || !Number.isFinite(r)) return null;
  return { q, r };
}

function hexDistance(sourceKey: string, targetKey: string): number {
  const source = parseHexKey(sourceKey);
  const target = parseHexKey(targetKey);
  if (!source || !target) return Number.POSITIVE_INFINITY;
  const dq = source.q - target.q;
  const dr = source.r - target.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

function reconstructPath(cameFrom: Map<string, string | null>, targetKey: string): string[] {
  const path = [targetKey];
  let current = cameFrom.get(targetKey) ?? null;
  while (current) {
    path.push(current);
    current = cameFrom.get(current) ?? null;
  }
  return path.reverse();
}

function connectionSegmentKey(firstKey: string, secondKey: string): string {
  return [firstKey, secondKey].sort().join('|');
}

function slotOffsets(count: number): number[] {
  if (count <= 1) return [0];
  if (count === 2) return [-0.55, 0.55];
  return [-1, 0, 1];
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
