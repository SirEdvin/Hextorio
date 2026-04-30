import Phaser from 'phaser';
import {
  BUILD_ITEM_BY_MACHINE_ID,
  compatibleHatchesForMachine,
  DEFAULT_WORLD_SEED,
  DEPOSITS,
  EDGES,
  INITIAL_PLACEMENTS,
  HATCH_ITEM_BY_TYPE,
  HATCH_TYPES,
  hasFixedHatches,
  LV_CABLE_ITEM,
  MANUAL_RECIPES,
  MACHINES,
  MATERIAL_BY_NAME,
  WORLD_SIZE,
  cloneSlots,
  resolveTier,
  slotsForMachine,
  TERRAINS,
  type EdgeId,
  type EnergyLink,
  type HatchTypeId,
  type Inventory,
  type MachineId,
  type MachinePlacement,
  type MapTile,
  type PipeLink,
  type SlotGrid,
} from '../data';
import { FactorySimulation, type PipeFlowSnapshot, type SerializedFactorySimulation } from '../systems/factory';
import { DEFAULT_QUEST_STATS, firstCompletableQuest, getQuestViews, type QuestStats } from '../systems/quests';
import { createWorld } from '../worldGenerator';
import { hexCorners, hexKey, hexToPixel, isoProject } from '../hex';
import { drawDeposit, drawHexSelection, drawHexTile, drawMachineHatches, WORLD_HEX_SIZE, WORLD_TILT } from '../rendering/worldRenderer';
import { MACHINE_ART_HEIGHT, MACHINE_ART_IDS, MACHINE_ART_WIDTH, machineStateFromActive, machineSvgDataUri, machineTextureKey, type MachineRenderState } from '../rendering/machineArt';
import { HudController, type ConnectionMode, type HudPage, type LogisticsSummary, type QolSettings } from '../../ui/hud';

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

interface LinkPoint {
  x: number;
  y: number;
}

interface LinkAnchor extends LinkPoint {
  outX: number;
  outY: number;
}

interface RecentPipeFlow extends PipeFlowSnapshot {
  id: number;
  startedAt: number;
  expiresAt: number;
}

const TERRAIN_CHUNK_SIZE = 12;
const MAX_TERRAIN_CHUNK_TEXTURES = 160;
const GAME_SAVE_STORAGE_KEY = 'hextorio:save:v1';
const GAME_SAVE_VERSION = 1;
const PLAYER_NAME_STORAGE_KEY = 'hextorio:player-name';
const LAUNCH_MODE_STORAGE_KEY = 'hextorio:launch-mode';
const NEW_GAME_SETTINGS_STORAGE_KEY = 'hextorio:new-game-settings';
const QOL_SETTINGS_STORAGE_KEY = 'hextorio:qol-settings';
const DEFAULT_QOL_SETTINGS: QolSettings = {
  autoInstallHatches: true,
};

interface NewGameSettings {
  seed: string;
  includeTestLoadout: boolean;
}

interface GameSaveData {
  version: typeof GAME_SAVE_VERSION;
  savedAt: string;
  placements: MachinePlacement[];
  slotsByKey: [string, SlotGrid][];
  energyLinks: EnergyLink[];
  pipeLinks: PipeLink[];
  selectedKey: string | null;
  camera: { scrollX: number; scrollY: number; zoom: number };
  worldSeed: string;
  includeTestLoadout: boolean;
  playerName: string;
  qolSettings: QolSettings;
  completedQuestIds: string[];
  questStats: QuestStats;
  simulation: SerializedFactorySimulation;
}

const AUTO_HATCH_EDGE_PREFERENCES: Partial<Record<HatchTypeId, EdgeId[]>> = {
  energy_in: ['N', 'NW', 'NE', 'SE', 'SW', 'S'],
  energy_out: ['S', 'SE', 'SW', 'NE', 'NW', 'N'],
  item_in: ['NW', 'N', 'NE', 'SW', 'SE', 'S'],
  item_out: ['S', 'SE', 'SW', 'NE', 'NW', 'N'],
  fluid_in: ['NE', 'N', 'NW', 'SE', 'SW', 'S'],
  fluid_out: ['SE', 'S', 'SW', 'NE', 'N', 'NW'],
  me_link: ['N', 'NE', 'NW', 'SE', 'SW', 'S'],
  me_pattern: ['NE', 'N', 'NW', 'SE', 'SW', 'S'],
};

export class GameScene extends Phaser.Scene {
  private worldLayer?: Phaser.GameObjects.Container;
  private hud?: HudController;
  private world = createWorld({ ...WORLD_SIZE, seed: DEFAULT_WORLD_SEED });
  private includeTestLoadout = true;
  private simulation = new FactorySimulation({ world: this.world, includeTestLoadout: this.includeTestLoadout });
  private placements: MachinePlacement[] = [];
  private slotsByKey = new Map<string, SlotGrid>();
  private energyLinks: EnergyLink[] = [];
  private pipeLinks: PipeLink[] = [];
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
  private playerName = readPlayerName();
  private qolSettings: QolSettings = loadQolSettings();
  private completedQuestIds = new Set<string>();
  private questStats: QuestStats = { ...DEFAULT_QUEST_STATS };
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

  preload(): void {
    MACHINE_ART_IDS.forEach((machineId) => {
      (['idle', 'working', 'paused'] as const).forEach((state) => {
        this.load.svg(machineTextureKey(machineId, state), machineSvgDataUri(machineId, state), {
          width: MACHINE_ART_WIDTH,
          height: MACHINE_ART_HEIGHT,
        });
      });
    });
  }

  create(): void {
    this.startNewGameState();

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
      setQolSetting: (setting, enabled) => this.setQolSetting(setting, enabled),
      saveGame: () => this.saveGame(),
      loadGame: () => this.loadGame(),
    });

    this.input.mouse?.disableContextMenu();
    this.setupCameraControls();
    this.setCameraBounds();
    const loadedSave = readGameSave();
    const launchMode = readLaunchMode();
    if (launchMode !== 'new' && loadedSave) {
      this.applySaveData(loadedSave);
      this.lastMessage = `Loaded autosave from ${formatSavedAt(loadedSave.savedAt)}.`;
      this.renderWorld();
    } else {
      this.lastMessage = `Welcome, ${this.playerName}. Place your Mesh Controller to start.`;
      this.centerCamera(false);
    }
    clearLaunchMode();
    this.publishHudState();

    this.time.addEvent({
      delay: 1000,
      loop: true,
      callback: () => {
        const result = this.simulation.step(this.placements, this.slotsByKey, this.energyLinks, this.pipeLinks);
        this.recordPipeFlows(result.pipeFlows);
        if (result.events.length > 0) this.lastMessage = result.events[0];
        this.renderWorld();
        this.publishHudState();
        this.writeGameSave(false);
      },
    });
  }

  update(time: number): void {
    if (time < this.nextPipeAnimationRender || (!this.hasPlacedPipes() && this.recentPipeFlows.length === 0 && !this.hasActiveTurbine())) return;
    this.nextPipeAnimationRender = time + 120;
    this.renderWorld();
  }

  private startNewGameState(): void {
    const settings = readNewGameSettings();
    this.world = createWorld({ ...WORLD_SIZE, seed: settings.seed });
    this.includeTestLoadout = settings.includeTestLoadout;
    this.simulation = new FactorySimulation({ world: this.world, includeTestLoadout: this.includeTestLoadout });
    this.placements = INITIAL_PLACEMENTS.map((placement) => ({ ...placement }));
    this.slotsByKey = new Map();
    this.energyLinks = [];
    this.pipeLinks = [];
    this.selectedKey = '0,0';
    this.buildMachineId = null;
    this.buildPreviewKey = null;
    this.draggingBuild = false;
    this.connectionMode = 'none';
    this.selectedConnectorItem = null;
    this.connectionSourceKey = null;
    this.hatchPreview = null;
    this.hatchDragType = null;
    this.connectionDragSource = null;
    this.connectionDragPoint = null;
    this.recentPipeFlows = [];
    this.nextPipeFlowId = 1;
    this.playerName = readPlayerName();
    this.completedQuestIds = new Set();
    this.questStats = { ...DEFAULT_QUEST_STATS };
    this.placements.forEach((placement) => this.slotsByKey.set(hexKey(placement), slotsForMachine(placement.machineId)));
  }

  private saveGame(): void {
    const saved = this.writeGameSave(true);
    this.lastMessage = saved ? 'Game saved.' : 'Save failed. Browser storage may be unavailable.';
    this.publishHudState();
  }

  private loadGame(): void {
    const save = readGameSave();
    if (!save) {
      this.lastMessage = 'No saved game found.';
      this.publishHudState();
      return;
    }

    this.applySaveData(save);
    this.lastMessage = `Loaded saved game from ${formatSavedAt(save.savedAt)}.`;
    this.renderWorld();
    this.publishHudState();
  }

  private writeGameSave(manual: boolean): boolean {
    try {
      if (!globalThis.localStorage) return !manual;
      globalThis.localStorage.setItem(GAME_SAVE_STORAGE_KEY, JSON.stringify(this.createSaveData()));
      return true;
    } catch {
      return !manual;
    }
  }

  private createSaveData(): GameSaveData {
    const camera = this.cameras.main;
    return {
      version: GAME_SAVE_VERSION,
      savedAt: new Date().toISOString(),
      placements: this.placements.map((placement) => ({ ...placement })),
      slotsByKey: [...this.slotsByKey.entries()].map(([key, slots]) => [key, cloneSlots(slots)]),
      energyLinks: this.energyLinks.map(cloneEnergyLink),
      pipeLinks: this.pipeLinks.map((link) => ({ ...cloneEnergyLink(link), pipeItem: link.pipeItem })),
      selectedKey: this.selectedKey,
      camera: { scrollX: camera.scrollX, scrollY: camera.scrollY, zoom: camera.zoom },
      worldSeed: this.world.seed,
      includeTestLoadout: this.includeTestLoadout,
      playerName: this.playerName,
      qolSettings: { ...this.qolSettings },
      completedQuestIds: [...this.completedQuestIds],
      questStats: { ...this.questStats },
      simulation: this.simulation.serialize(),
    };
  }

  private applySaveData(save: GameSaveData): void {
    this.world = createWorld({ ...WORLD_SIZE, seed: save.worldSeed ?? DEFAULT_WORLD_SEED });
    this.includeTestLoadout = save.includeTestLoadout ?? true;
    this.simulation = new FactorySimulation({ world: this.world, includeTestLoadout: this.includeTestLoadout });
    this.simulation.restore(save.simulation);
    this.placements = save.placements.map((placement) => ({ ...placement }));
    this.slotsByKey = new Map(save.slotsByKey.map(([key, slots]) => [key, cloneSlots(slots)]));
    this.placements.forEach((placement) => {
      const key = hexKey(placement);
      if (!this.slotsByKey.has(key)) this.slotsByKey.set(key, slotsForMachine(placement.machineId));
    });
    this.energyLinks = save.energyLinks.map(cloneEnergyLink);
    this.pipeLinks = save.pipeLinks.map((link) => ({ ...cloneEnergyLink(link), pipeItem: link.pipeItem }));
    this.selectedKey = save.selectedKey;
    this.playerName = readPlayerName();
    this.buildMachineId = null;
    this.buildPreviewKey = null;
    this.draggingBuild = false;
    this.connectionMode = 'none';
    this.selectedConnectorItem = null;
    this.connectionSourceKey = null;
    this.hatchPreview = null;
    this.hatchDragType = null;
    this.connectionDragSource = null;
    this.connectionDragPoint = null;
    this.recentPipeFlows = [];
    this.qolSettings = { autoInstallHatches: save.qolSettings?.autoInstallHatches ?? DEFAULT_QOL_SETTINGS.autoInstallHatches };
    this.completedQuestIds = new Set(save.completedQuestIds ?? []);
    this.questStats = { ...DEFAULT_QUEST_STATS, ...(save.questStats ?? {}) };
    savePlayerName(this.playerName);
    saveQolSettings(this.qolSettings);

    const camera = this.cameras.main;
    camera.setZoom(save.camera.zoom);
    camera.setScroll(save.camera.scrollX, save.camera.scrollY);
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
      const deposit = this.world.depositByKey.get(key);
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

    const machines = this.add.container(0, 0);
    const machineHatches = this.add.graphics();
    sortedTiles.forEach((tile) => {
      const key = hexKey(tile);
      const placement = placementByKey.get(key);
      if (!placement) return;

      const slots = this.slotsByKey.get(key);
      const renderSlots = this.previewSlots(key, slots);
      const state = this.simulation.getMachineState(placement, slots);
      machines.add(this.createMachineSprite(tile.x, tile.y, placement.machineId, machineStateFromActive(state.active)));
      drawMachineHatches(machineHatches, tile.x, tile.y + 4, renderSlots, this.shouldShowHatchWheel(key, placement));
    });
    this.worldLayer.add(machines);
    this.worldLayer.add(machineHatches);

    const overlay = this.add.graphics();
    this.drawConnectionOverlay(overlay, sortedTiles, placementByKey);
    this.worldLayer.add(overlay);

    if (this.buildMachineId && this.buildPreviewKey) {
      const previewTile = this.world.tileByKey.get(this.buildPreviewKey);
      const blocked = previewTile ? !this.canPlaceMachineOnTile(this.buildMachineId, this.buildPreviewKey, placementByKey) : true;
      if (previewTile) {
        const positioned = this.positionTile(previewTile);
        const preview = this.createMachineSprite(positioned.x, positioned.y, this.buildMachineId, 'paused').setAlpha(blocked ? 0.24 : 0.52);
        this.worldLayer.add(preview);
      }
    }

  }

  private createMachineSprite(x: number, y: number, machineId: MachineId, state: MachineRenderState): Phaser.GameObjects.Image {
    return this.add.image(x, y, machineTextureKey(machineId, state)).setOrigin(0.5, 0.64).setScale(0.76);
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
    this.energyLinks.forEach((link) => {
      const from = this.linkEndpointPosition(link.output);
      const to = this.linkEndpointPosition(link.input);
      if (!from || !to) return;
      const route = this.connectorRoute(from, to, 0, 'energy');
      graphics.lineStyle(7, 0x4a3426, 0.5);
      this.strokeLinkRoute(graphics, route);
      graphics.lineStyle(3, 0xf0a147, 0.9);
      this.strokeLinkRoute(graphics, route.map((point) => ({ x: point.x, y: point.y - 2 })));
    });
  }

  private drawLogisticsPipes(graphics: Phaser.GameObjects.Graphics, _placementByKey: Map<string, MachinePlacement>): void {
    this.pipeLinks.forEach((link, index) => {
      const from = this.linkEndpointPosition(link.output);
      const to = this.linkEndpointPosition(link.input);
      const pipe = MATERIAL_BY_NAME[link.pipeItem]?.pipe;
      if (!from || !to || !pipe) return;
      const color = pipe.medium === 'fluid' ? 0x4a9bc2 : 0x72c97a;
      const route = this.connectorRoute(from, to, index, pipe.medium);
      graphics.lineStyle(6, 0x30271e, 0.42);
      this.strokeLinkRoute(graphics, route);
      graphics.lineStyle(2, color, 0.9);
      this.strokeLinkRoute(graphics, route);
    });

    this.drawActivePipeFlowPulses(graphics);
  }

  private recordPipeFlows(flows: PipeFlowSnapshot[]): void {
    const now = this.time.now;
    this.recentPipeFlows = this.recentPipeFlows.filter((flow) => flow.expiresAt > now);

    flows.forEach((flow) => {
      this.recentPipeFlows.push({
        ...flow,
        id: this.nextPipeFlowId,
        startedAt: now,
        expiresAt: now + 900,
      });
      this.nextPipeFlowId += 1;
    });

    if (this.recentPipeFlows.length > 60) this.recentPipeFlows = this.recentPipeFlows.slice(-60);
  }

  private drawActivePipeFlowPulses(graphics: Phaser.GameObjects.Graphics): void {
    const now = this.time.now;
    this.recentPipeFlows = this.recentPipeFlows.filter((flow) => flow.expiresAt > now);

    this.recentPipeFlows.forEach((flow) => {
      const age = Math.max(0, now - flow.startedAt);
      const duration = Math.max(1, flow.expiresAt - flow.startedAt);
      const progress = Phaser.Math.Clamp(age / duration, 0, 1);
      this.drawPipeFlowPulseOnLink(graphics, flow, progress);
    });
  }

  private drawPipeFlowPulseOnLink(graphics: Phaser.GameObjects.Graphics, flow: RecentPipeFlow, progress: number): void {
    const link = this.pipeLinks.find((candidate) => candidate.pipeItem === flow.pipeItem && candidate.output.key === flow.fromKey && candidate.input.key === flow.toKey);
    if (!link) return;
    const from = this.linkEndpointPosition(link.output);
    const to = this.linkEndpointPosition(link.input);
    if (!from || !to) return;
    const pipe = MATERIAL_BY_NAME[flow.pipeItem]?.pipe;
    const pipeIndex = Math.max(0, this.pipeLinks.indexOf(link));
    const color = flow.medium === 'fluid' ? 0x4a9bc2 : 0x72c97a;
    const route = this.connectorRoute(from, to, pipeIndex, pipe?.medium ?? flow.medium);
    const { x, y } = pointOnLinkRoute(route, progress);

    graphics.fillStyle(color, 0.95);
    if (flow.medium === 'fluid') {
      graphics.fillCircle(x, y, 3.2);
      graphics.fillStyle(0xcff4ff, 0.72);
      graphics.fillCircle(x - 1, y - 1, 1.2);
      return;
    }

    graphics.fillRoundedRect(x - 3, y - 3, 6, 6, 1.5);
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

  private linkEndpointPosition(endpoint: EnergyLink['output']): LinkAnchor | null {
    const tile = this.world.tileByKey.get(endpoint.key);
    const slots = this.slotsByKey.get(endpoint.key);
    if (!tile) return null;
    const positioned = this.positionTile(tile);
    return this.machineEdgeLinkPosition(positioned, endpoint.edgeId, endpoint.slotIndex, slots?.[endpoint.edgeId]?.length ?? 1);
  }

  private machineEdgeLinkPosition(tile: PositionedTile, edgeId: EdgeId, slotIndex: number, slotCount: number): LinkAnchor {
    const edge = EDGES.find((candidate) => candidate.id === edgeId) ?? EDGES[0];
    const machineY = tile.y - 33;
    const topY = machineY + 21;
    const halfWidth = 34;
    const halfHeight = 13;
    const frontFaceDrop = 18 * 0.35;
    const edgeCenters: Record<EdgeId, LinkPoint> = {
      N: { x: tile.x, y: topY - halfHeight },
      NE: { x: tile.x + halfWidth * 0.75, y: topY - halfHeight * 0.5 },
      SE: { x: tile.x + halfWidth * 0.75, y: topY + halfHeight * 0.5 + frontFaceDrop },
      S: { x: tile.x, y: topY + halfHeight + frontFaceDrop },
      SW: { x: tile.x - halfWidth * 0.75, y: topY + halfHeight * 0.5 + frontFaceDrop },
      NW: { x: tile.x - halfWidth * 0.75, y: topY - halfHeight * 0.5 },
    };
    const angle = (Math.PI / 180) * edge.angle;
    const normal = normalizePoint({ x: Math.sin(angle), y: -Math.cos(angle) * WORLD_TILT });
    const tangent = normalizePoint({ x: normal.y, y: -normal.x });
    const slotOffset = (slotOffsets(slotCount)[slotIndex] ?? 0) * 9;
    const center = edgeCenters[edgeId];
    return {
      x: center.x + tangent.x * slotOffset,
      y: center.y + tangent.y * slotOffset,
      outX: normal.x,
      outY: normal.y,
    };
  }

  private connectorRoute(from: LinkAnchor, to: LinkAnchor, index: number, medium: 'energy' | 'item' | 'fluid'): LinkPoint[] {
    const stubLength = medium === 'energy' ? 18 : 15;
    const fromStub = { x: from.x + from.outX * stubLength, y: from.y + from.outY * stubLength };
    const toStub = { x: to.x + to.outX * stubLength, y: to.y + to.outY * stubLength };
    if (medium === 'energy') return [from, fromStub, toStub, to];

    const dx = toStub.x - fromStub.x;
    const dy = toStub.y - fromStub.y;
    const length = Math.hypot(dx, dy);
    if (length < 1) return [from, fromStub, toStub, to];

    const direction = medium === 'fluid' ? -1 : 1;
    const offset = direction * (6 + (index % 3) * 3);
    const control = {
      x: (fromStub.x + toStub.x) / 2 + (-dy / length) * offset,
      y: (fromStub.y + toStub.y) / 2 + (dx / length) * offset,
    };
    return [from, fromStub, control, toStub, to];
  }

  private strokeLinkRoute(graphics: Phaser.GameObjects.Graphics, route: LinkPoint[]): void {
    if (route.length < 2) return;
    graphics.beginPath();
    graphics.moveTo(route[0].x, route[0].y);
    route.slice(1).forEach((point) => graphics.lineTo(point.x, point.y));
    graphics.strokePath();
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

    const tile = this.world.tileByKey.get(key);
    if (!tile) return;

    const existingPlacement = this.placements.find((placement) => hexKey(placement) === key);
    const deposit = this.world.depositByKey.get(key);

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
    if (buildItem && this.simulation.getInventoryCount(buildItem, this.placements) <= 0) {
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

    const tile = this.world.tileByKey.get(key);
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
    const deposit = this.world.depositByKey.get(key);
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
    if (buildItem && !this.simulation.consumeInventoryItem(buildItem, this.placements)) {
      this.lastMessage = `Craft ${buildItem} before placing it.`;
      this.buildMachineId = null;
      this.publishHudState();
      return;
    }

    const slots = slotsForMachine(machineId);
    const autoHatches = this.autoInstallDefaultHatches(machineId, slots);
    this.placements.push({ q: tile.q, r: tile.r, machineId });
    this.slotsByKey.set(key, slots);
    this.selectedKey = key;
    this.lastMessage = `Placed ${MACHINES[machineId].name}.${autoHatches}`;
    this.buildMachineId = null;
    this.renderWorld();
    this.publishHudState();
  }

  private autoInstallDefaultHatches(machineId: MachineId, slots: SlotGrid): string {
    if (!this.qolSettings.autoInstallHatches || hasFixedHatches(machineId)) return '';

    const plan = defaultHatchPlanForMachine(machineId).filter((hatchType) => compatibleHatchesForMachine(machineId).includes(hatchType));
    if (plan.length === 0) return '';

    const installed: HatchTypeId[] = [];
    const missing = new Set<string>();
    plan.forEach((hatchType) => {
      const target = firstEmptySlotForHatch(slots, hatchType);
      if (!target) return;
      const hatchItem = HATCH_ITEM_BY_TYPE[hatchType];
      if (!hatchItem || !this.simulation.consumeInventoryItem(hatchItem, this.placements)) {
        missing.add(hatchItem ?? HATCH_TYPES[hatchType].name);
        return;
      }
      slots[target.edgeId][target.slotIndex] = hatchType;
      installed.push(hatchType);
    });

    const installedText = installed.length > 0
      ? ` Auto-installed ${installed.length} hatch${installed.length === 1 ? '' : 'es'}.`
      : '';
    const missingText = missing.size > 0
      ? ` Missing ${[...missing].slice(0, 3).join(', ')} for auto-hatches.`
      : '';
    return installedText || missingText ? `${installedText}${missingText}` : '';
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
    this.lastMessage = this.simulation.startManualRecipe(recipeId, this.placements);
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
    this.installHatchOnMachine(this.selectedKey, edgeId, slotIndex, hatchType, true);
  }

  private installHatchOnMachine(machineKey: string, edgeId: EdgeId, slotIndex: number, hatchType: HatchTypeId, selectMachine: boolean): void {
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
    if (!hatchItem || !this.simulation.consumeInventoryItem(hatchItem, this.placements)) {
      this.lastMessage = `Craft ${hatchItem ?? HATCH_TYPES[hatchType].name} first.`;
      this.publishHudState();
      return;
    }

    slots[edgeId][slotIndex] = hatchType;
    if (selectMachine) this.selectedKey = machineKey;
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
      this.installHatchOnMachine(target.key, target.edgeId, target.slotIndex, hatchType, Boolean(this.selectedPlacement()));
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
    if (hatchItem && !this.simulation.storeInventoryItem(hatchItem, this.placements)) {
      this.lastMessage = this.simulation.hasActiveStorageNetwork(this.placements)
        ? `Controller storage needs a free slot before removing ${HATCH_TYPES[hatchType].name}.`
        : `Place a Mesh Controller before removing ${HATCH_TYPES[hatchType].name}.`;
      this.publishHudState();
      return;
    }
    slots[edgeId][slotIndex] = 'empty';
    this.lastMessage = `Removed ${HATCH_TYPES[hatchType].name} from ${edgeId}${slotIndex + 1}.`;
    this.renderWorld();
    this.publishHudState();
  }

  private collectMachineBuffer(): void {
    if (!this.selectedKey) return;
    this.lastMessage = this.simulation.collectMachineBuffer(this.selectedKey, this.placements);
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
    const deposit = this.world.depositByKey.get(this.selectedKey);
    if (!deposit || selectedPlacement) {
      this.lastMessage = 'Select a visible deposit first.';
      this.publishHudState();
      return;
    }

    const depositDef = DEPOSITS[deposit.depositId];
    if (depositDef.kind === 'fluid') {
      this.lastMessage = `${depositDef.name} requires a pump.`;
    } else {
      if (this.simulation.storeInventoryItem(depositDef.item, this.placements, 1)) {
        this.questStats.manualMined += 1;
        this.lastMessage = `Mined 1 ${depositDef.item} into controller storage.`;
      } else {
        this.lastMessage = this.simulation.hasActiveStorageNetwork(this.placements) ? 'Controller storage is full.' : 'Place a Mesh Controller before mining into storage.';
      }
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
    if (state.internalStored > 0) {
      this.lastMessage = `Empty internal buffer before returning ${MACHINES[placement.machineId].name}.`;
      this.publishHudState();
      return;
    }
    const occupiedHatch = state.hatches.find((hatch) => hatch.stored > 0);
    if (occupiedHatch) {
      this.lastMessage = `Empty ${occupiedHatch.edgeId}${occupiedHatch.slotIndex + 1} before returning ${MACHINES[placement.machineId].name}.`;
      this.publishHudState();
      return;
    }

    const refundItems: Inventory = { [buildItem]: 1 };
    let refundedHatches = 0;
    if (slots && !hasFixedHatches(placement.machineId)) {
      EDGES.forEach((edge) => {
        slots[edge.id].forEach((hatchType) => {
          if (hatchType === 'empty') return;
          const hatchItem = HATCH_ITEM_BY_TYPE[hatchType];
          if (!hatchItem) return;
          refundItems[hatchItem] = (refundItems[hatchItem] ?? 0) + 1;
          refundedHatches += 1;
        });
      });
    }
    const linkRefunds = this.linkRefundsForMachine(this.selectedKey);
    Object.entries(linkRefunds).forEach(([item, amount]) => {
      refundItems[item] = (refundItems[item] ?? 0) + amount;
    });

    if (!this.simulation.storeInventoryItems(refundItems, this.placements)) {
      this.lastMessage = this.simulation.hasActiveStorageNetwork(this.placements)
        ? `Controller storage needs a free slot before returning ${buildItem}.`
        : `No active controller storage for ${buildItem}.`;
      this.publishHudState();
      return;
    }

    const removedConnections = this.removeLinksForMachine(this.selectedKey);

    this.placements.splice(placementIndex, 1);
    this.slotsByKey.delete(this.selectedKey);
    if (this.connectionSourceKey === this.selectedKey) this.connectionSourceKey = null;
    this.lastMessage = `Returned ${buildItem}${refundedHatches > 0 ? ` and ${refundedHatches} hatches` : ''}${removedConnections > 0 ? `; removed ${removedConnections} connection${removedConnections === 1 ? '' : 's'}` : ''} to controller storage.`;
    this.renderWorld();
    this.publishHudState();
  }

  private removeLinksForMachine(machineKey: string): number {
    const removedEnergy = this.energyLinks.filter((link) => linkTouchesMachine(link, machineKey));
    const removedPipes = this.pipeLinks.filter((link) => linkTouchesMachine(link, machineKey));

    this.energyLinks = this.energyLinks.filter((link) => !linkTouchesMachine(link, machineKey));
    this.pipeLinks = this.pipeLinks.filter((link) => !linkTouchesMachine(link, machineKey));
    this.recentPipeFlows = this.recentPipeFlows.filter((flow) => flow.fromKey !== machineKey && flow.toKey !== machineKey);
    return removedEnergy.length + removedPipes.length;
  }

  private linkRefundsForMachine(machineKey: string): Inventory {
    const refunds: Inventory = {};
    const removedEnergy = this.energyLinks.filter((link) => linkTouchesMachine(link, machineKey));
    const removedPipes = this.pipeLinks.filter((link) => linkTouchesMachine(link, machineKey));

    if (removedEnergy.length > 0) refunds[LV_CABLE_ITEM] = removedEnergy.length;
    removedPipes.forEach((link) => {
      refunds[link.pipeItem] = (refunds[link.pipeItem] ?? 0) + 1;
    });
    return refunds;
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
    const tile = this.world.tileByKey.get(key);
    if (!tile) return false;
    if (placementByKey.has(key)) return false;

    const deposit = this.world.depositByKey.get(key);
    if (machineId === 'drill') return Boolean(deposit && DEPOSITS[deposit.depositId].kind !== 'fluid');
    if (machineId === 'pump') return tile.terrain === 'water' || deposit?.depositId === 'oil';
    return true;
  }

  private hasPlacedPipes(): boolean {
    return this.pipeLinks.length > 0;
  }

  private hasActiveTurbine(): boolean {
    return this.placements.some((placement) => {
      if (placement.machineId !== 'turbine') return false;
      return this.simulation.getMachineState(placement, this.slotsByKey.get(hexKey(placement))).active;
    });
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
    let best: HatchWheelTarget | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;

    const selectedPlacement = this.selectedPlacement();
    const candidates = selectedPlacement
      ? [selectedPlacement]
      : hatchType ? this.placements.filter((placement) => this.machineCanAcceptDraggedHatch(placement, hatchType)) : [];

    candidates.forEach((placement) => {
      const key = hexKey(placement);
      const tile = this.world.tileByKey.get(key);
      const slots = this.slotsByKey.get(key);
      if (!tile || !slots || hasFixedHatches(placement.machineId)) return;
      if (hatchType && !this.machineCanAcceptDraggedHatch(placement, hatchType)) return;
      const positioned = this.positionTile(tile);
      const centerY = positioned.y - 32;
      const wheel = hatchWheelMetrics(slots);
      const maxDistance = (wheel.socketSize + 6) / Math.max(0.65, this.cameras.main.zoom);

      EDGES.forEach((edge) => {
        const edgeSlots = slots[edge.id] ?? [];
        slotOffsets(edgeSlots.length).forEach((offset, slotIndex) => {
          const angle = (Math.PI / 180) * (edge.angle + offset * 18);
          const x = positioned.x + Math.sin(angle) * wheel.ring;
          const y = centerY - 18 - Math.cos(angle) * wheel.ring * WORLD_TILT;
          const distance = Math.hypot(x - worldPoint.x, y - worldPoint.y);
          if (distance > maxDistance || distance >= bestDistance) return;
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

  private setQolSetting(setting: keyof QolSettings, enabled: boolean): void {
    this.qolSettings = { ...this.qolSettings, [setting]: enabled };
    saveQolSettings(this.qolSettings);
    this.lastMessage = enabled ? 'QoL helper enabled.' : 'QoL helper disabled.';
    this.publishHudState();
  }

  private setConnectionMode(mode: ConnectionMode): void {
    this.connectionMode = mode;
    this.connectionSourceKey = null;
    if (mode === 'none') this.selectedConnectorItem = null;
    if (mode === 'energy' && this.selectedConnectorItem !== LV_CABLE_ITEM) {
      this.selectedConnectorItem = this.simulation.getInventoryCount(LV_CABLE_ITEM, this.placements) > 0 ? LV_CABLE_ITEM : null;
    }
    const logisticsMedium = this.logisticsMediumForMode(mode);
    if (logisticsMedium && MATERIAL_BY_NAME[this.selectedConnectorItem ?? '']?.pipe?.medium !== logisticsMedium) {
      this.selectedConnectorItem = this.firstPipeItemForMedium(logisticsMedium);
    }
    if (mode === 'none') {
      this.lastMessage = 'Connection overlay closed.';
    } else {
      this.lastMessage = `${this.connectionModeLabel(mode)} overlay active. Select a connector, then drag directly between hatch endpoints.`;
    }
    this.renderWorld();
    this.publishHudState();
  }

  private selectConnector(item: string, mode: ConnectionMode): void {
    if (mode === 'none') return;
    if (this.simulation.getInventoryCount(item, this.placements) <= 0) {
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
    this.lastMessage = `${this.connectionModeLabel(mode)} overlay: selected ${item}. Drag directly between matching hatches.`;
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
      .filter((item) => this.simulation.getInventoryCount(item, this.placements) > 0 && MATERIAL_BY_NAME[item]?.pipe?.medium === medium)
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
    const tile = this.world.tileByKey.get(key);
    const placement = this.placements.find((candidate) => hexKey(candidate) === key);
    if (!tile) {
      this.selectedKey = null;
      this.connectionSourceKey = null;
      this.lastMessage = 'Selection cleared.';
      this.renderWorld();
      this.publishHudState();
      return;
    }

    this.selectedKey = placement ? key : null;
    this.connectionSourceKey = null;
    this.lastMessage = placement
      ? `Selected ${MACHINES[placement.machineId].name}. Drag directly between hatch endpoints to connect.`
      : 'Direct connections use hatch endpoints. Drag from one visible hatch to another.';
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
    if (connected) this.connectionSourceKey = target.key;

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
      .map((placement) => this.world.tileByKey.get(hexKey(placement)))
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

    return this.addConnectorLink(source, target, LV_CABLE_ITEM, 'energy');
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

    return this.addConnectorLink(source, target, pipeItem, 'logistics');
  }

  private addConnectorLink(source: HatchEndpoint, target: HatchEndpoint, connectorItem: string, mode: 'energy' | 'logistics'): boolean {
    if (source.key === target.key) {
      this.lastMessage = 'Connect hatches on different machines.';
      return false;
    }
    const outputEndpoint = HATCH_TYPES[source.hatchType].direction === 'out' ? source : target;
    const inputEndpoint = outputEndpoint === source ? target : source;
    const link = {
      output: hatchLinkEndpoint(outputEndpoint),
      input: hatchLinkEndpoint(inputEndpoint),
    };
    const existingIndex = mode === 'energy'
      ? this.energyLinks.findIndex((candidate) => sameHatchLink(candidate, link))
      : this.pipeLinks.findIndex((candidate) => candidate.pipeItem === connectorItem && sameHatchLink(candidate, link));

    if (existingIndex >= 0) {
      if (!this.simulation.storeInventoryItem(connectorItem, this.placements, 1)) {
        this.lastMessage = this.simulation.hasActiveStorageNetwork(this.placements)
          ? `Controller storage needs a free slot before removing ${connectorItem} links.`
          : `Place a Mesh Controller before removing ${connectorItem} links.`;
        return false;
      }
      if (mode === 'energy') this.energyLinks.splice(existingIndex, 1);
      else this.pipeLinks.splice(existingIndex, 1);
      this.lastMessage = `Removed direct ${connectorItem} link.`;
      return true;
    }

    if (this.simulation.getInventoryCount(connectorItem, this.placements) < 1) {
      this.lastMessage = `Need 1 ${connectorItem} for that direct link.`;
      return false;
    }

    this.simulation.consumeInventoryItem(connectorItem, this.placements);
    if (mode === 'energy') this.energyLinks.push(link);
    else this.pipeLinks.push({ ...link, pipeItem: connectorItem });
    this.lastMessage = `Placed direct ${connectorItem} link.`;
    return true;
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
    const selectedTile = this.selectedKey ? this.world.tileByKey.get(this.selectedKey) : undefined;
    const selectedDeposit = this.selectedKey ? this.world.depositByKey.get(this.selectedKey) : undefined;
    let snapshot = this.simulation.getSnapshot(this.placements, this.slotsByKey, this.energyLinks);
    const questMessage = this.updateQuestProgress(snapshot);
    if (questMessage) {
      this.lastMessage = questMessage;
      snapshot = this.simulation.getSnapshot(this.placements, this.slotsByKey, this.energyLinks);
    }
    const selectedPowerGridId = this.selectedKey
      ? snapshot.powerGrids
        .filter((grid) => grid.keys.includes(this.selectedKey ?? ''))
        .sort((a, b) => b.cableSegments - a.cableSegments || b.capacity - a.capacity)[0]?.id ?? null
      : null;

    this.hud.update({
      selectedKey: this.selectedKey,
      playerName: this.playerName,
      selectedTile,
      selectedPlacement,
      selectedMachine: selectedPlacement ? MACHINES[selectedPlacement.machineId] : undefined,
      selectedDeposit: selectedPlacement ? undefined : selectedDeposit,
      slots: selectedPlacement ? this.slotsByKey.get(hexKey(selectedPlacement)) : undefined,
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
      qolSettings: this.qolSettings,
      quests: this.getQuestViews(snapshot),
      ...snapshot,
    });
  }

  private updateQuestProgress(snapshot: ReturnType<FactorySimulation['getSnapshot']>): string | null {
    const quest = firstCompletableQuest(this.completedQuestIds, this.questContext(snapshot));
    if (!quest) return null;

    if (!this.simulation.storeInventoryItems(quest.rewards, this.placements)) {
      return `Quest ready: ${quest.title}. Free controller storage space to receive the reward.`;
    }

    this.completedQuestIds.add(quest.id);
    return `Quest complete: ${quest.title}. Reward: ${formatReward(quest.rewards)}.`;
  }

  private getQuestViews(snapshot: ReturnType<FactorySimulation['getSnapshot']>) {
    return getQuestViews(this.completedQuestIds, this.questContext(snapshot));
  }

  private questContext(snapshot: ReturnType<FactorySimulation['getSnapshot']>) {
    return {
      playerName: this.playerName,
      storageOnline: snapshot.storageOnline,
      placements: this.placements,
      inventoryCount: (item: string) => this.simulation.getInventoryCount(item, this.placements),
      machineStates: snapshot.machineStates,
      pipeLinks: this.pipeLinks,
      objectiveComplete: snapshot.objectiveComplete,
      stats: this.questStats,
    };
  }

  private getLogisticsSummary(): LogisticsSummary {
    const machineKeys = new Set(this.placements.map((placement) => hexKey(placement)));
    const connectorKeys = new Set<string>();
    const connectorEndpoints = new Set<string>();
    const pipeSegmentsByItem = new Map<string, number>();

    this.energyLinks.forEach((link) => {
      connectorKeys.add(link.output.key);
      connectorKeys.add(link.input.key);
      connectorEndpoints.add(hatchEndpointId(link.output));
      connectorEndpoints.add(hatchEndpointId(link.input));
    });

    this.pipeLinks.forEach((link) => {
      connectorKeys.add(link.output.key);
      connectorKeys.add(link.input.key);
      connectorEndpoints.add(hatchEndpointId(link.output));
      connectorEndpoints.add(hatchEndpointId(link.input));
      pipeSegmentsByItem.set(link.pipeItem, (pipeSegmentsByItem.get(link.pipeItem) ?? 0) + 1);
    });

    const pipeNetworks = [...pipeSegmentsByItem.entries()]
      .map(([item, segments]) => {
        const pipe = MATERIAL_BY_NAME[item]?.pipe;
        return {
          item,
          medium: pipe?.medium ?? 'item',
          rate: pipe?.rate ?? 0,
          unit: pipe?.unit ?? 'items/s',
          segments,
          networks: this.countPipeNetworks(item),
        };
      })
      .sort((a, b) => a.medium.localeCompare(b.medium) || a.item.localeCompare(b.item));

    return {
      connectorTiles: 0,
      machineConnectorTiles: [...connectorKeys].filter((key) => machineKeys.has(key)).length,
      linkedEndpoints: connectorEndpoints.size,
      energySegments: this.energyLinks.length,
      energyNetworks: this.countEnergyNetworks(),
      pipeSegments: pipeNetworks.reduce((total, pipe) => total + pipe.segments, 0),
      itemPipeSegments: pipeNetworks.filter((pipe) => pipe.medium === 'item').reduce((total, pipe) => total + pipe.segments, 0),
      fluidPipeSegments: pipeNetworks.filter((pipe) => pipe.medium === 'fluid').reduce((total, pipe) => total + pipe.segments, 0),
      pipeNetworks,
      pipeNetworkDetails: this.getPipeNetworkDetails(),
    };
  }

  private getPipeNetworkDetails(): LogisticsSummary['pipeNetworkDetails'] {
    const placementByKey = new Map(this.placements.map((placement) => [hexKey(placement), placement]));
    const linksByItem = new Map<string, PipeLink[]>();
    this.pipeLinks.forEach((link) => {
      const links = linksByItem.get(link.pipeItem) ?? [];
      links.push(link);
      linksByItem.set(link.pipeItem, links);
    });

    return [...linksByItem.entries()].flatMap(([item, links]) => {
      const adjacency = new Map<string, Set<string>>();
      const endpointById = new Map<string, EnergyLink['output']>();
      links.forEach((link) => {
        const outputId = hatchEndpointId(link.output);
        const inputId = hatchEndpointId(link.input);
        const outputLinks = adjacency.get(outputId) ?? new Set<string>();
        const inputLinks = adjacency.get(inputId) ?? new Set<string>();
        outputLinks.add(inputId);
        inputLinks.add(outputId);
        adjacency.set(outputId, outputLinks);
        adjacency.set(inputId, inputLinks);
        endpointById.set(outputId, link.output);
        endpointById.set(inputId, link.input);
      });

      const pipe = MATERIAL_BY_NAME[item]?.pipe;
      const details: LogisticsSummary['pipeNetworkDetails'] = [];
      const visited = new Set<string>();
      [...adjacency.keys()].sort().forEach((startEndpointId) => {
        if (visited.has(startEndpointId)) return;
        const component = collectLinkedEndpointComponent(startEndpointId, adjacency, visited);
        const segments = links.filter((link) => component.has(hatchEndpointId(link.output)) && component.has(hatchEndpointId(link.input))).length;
        const machineKeys = new Set<string>();
        const endpoints = [...component]
          .sort()
          .map((endpointId) => {
            const endpoint = endpointById.get(endpointId);
            if (!endpoint) return endpointId;
            const placement = placementByKey.get(endpoint.key);
            if (placement) machineKeys.add(endpoint.key);
            return placement ? describeHatchEndpoint(endpoint, placement) : endpointId;
          });
        details.push({
          id: `${item}:${details.length + 1}`,
          item,
          medium: pipe?.medium ?? 'item',
          rate: pipe?.rate ?? 0,
          unit: pipe?.unit ?? 'items/s',
          segments,
          endpoints,
          machineCount: machineKeys.size,
          endpointCount: component.size,
        });
      });
      return details;
    }).sort((a, b) => a.medium.localeCompare(b.medium) || a.item.localeCompare(b.item) || a.id.localeCompare(b.id));
  }

  private countEnergyNetworks(): number {
    return countEndpointLinkNetworks(this.energyLinks);
  }

  private countPipeNetworks(pipeItem: string): number {
    return countEndpointLinkNetworks(this.pipeLinks.filter((link) => link.pipeItem === pipeItem));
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
      minQ: Math.max(this.world.minQ, Math.floor(Math.min(...corners.map((point) => point.q))) - 4),
      maxQ: Math.min(this.world.maxQ, Math.ceil(Math.max(...corners.map((point) => point.q))) + 4),
      minR: Math.max(this.world.minR, Math.floor(Math.min(...corners.map((point) => point.r))) - 4),
      maxR: Math.min(this.world.maxR, Math.ceil(Math.max(...corners.map((point) => point.r))) + 4),
    };
  }

  private getPositionedTiles(viewWindow: ViewWindow): PositionedTile[] {
    const tiles: PositionedTile[] = [];

    for (let q = viewWindow.minQ; q <= viewWindow.maxQ; q += 1) {
      for (let r = viewWindow.minR; r <= viewWindow.maxR; r += 1) {
        const tile = this.world.tileByKey.get(`${q},${r}`);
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
    const cacheKey = `terrain-chunk-${this.world.seed}-${chunkQ},${chunkR}`;
    const cached = this.terrainChunkTextures.get(cacheKey);
    if (cached) return cached;

    const rawMinQ = chunkQ * TERRAIN_CHUNK_SIZE;
    const rawMinR = chunkR * TERRAIN_CHUNK_SIZE;
    const minQ = Math.max(this.world.minQ, rawMinQ);
    const maxQ = Math.min(this.world.maxQ, rawMinQ + TERRAIN_CHUNK_SIZE - 1);
    const minR = Math.max(this.world.minR, rawMinR);
    const maxR = Math.min(this.world.maxR, rawMinR + TERRAIN_CHUNK_SIZE - 1);
    const tiles: PositionedTile[] = [];

    for (let q = minQ; q <= maxQ; q += 1) {
      for (let r = minR; r <= maxR; r += 1) {
        const tile = this.world.tileByKey.get(`${q},${r}`);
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
      this.positionTile({ q: this.world.minQ, r: this.world.minR, terrain: 'baked' }),
      this.positionTile({ q: this.world.minQ, r: this.world.maxR, terrain: 'baked' }),
      this.positionTile({ q: this.world.maxQ, r: this.world.minR, terrain: 'baked' }),
      this.positionTile({ q: this.world.maxQ, r: this.world.maxR, terrain: 'baked' }),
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

function defaultHatchPlanForMachine(machineId: MachineId): HatchTypeId[] {
  if (hasFixedHatches(machineId)) return [];
  if (machineId === 'manual_generator') return ['energy_out'];
  if (machineId === 'drill' || machineId === 'excavator') return ['energy_in', 'item_out'];
  if (machineId === 'pump') return ['energy_in', 'fluid_out'];
  if (machineId === 'turbine') return ['item_in', 'fluid_in', 'energy_out'];
  if (machineId === 'netctrl' || machineId === 'netcap') return ['energy_in', 'me_link'];
  if (machineId === 'distiller') return ['energy_in', 'fluid_in', 'fluid_out'];
  if (machineId === 'solidifier') return ['energy_in', 'item_in', 'item_out'];
  if (machineId === 'orewasher') return ['energy_in', 'fluid_in', 'item_in', 'item_out'];
  if (machineId === 'centrifuge') return ['energy_in', 'item_in', 'item_out', 'fluid_in', 'fluid_out'];
  if (machineId === 'reactor') return ['energy_in', 'item_in', 'fluid_in', 'item_out', 'fluid_out'];
  if (MACHINES[machineId].family === 'fluid') return ['energy_in', 'fluid_in', 'fluid_out', 'item_out'];
  if (MACHINES[machineId].family === 'processing') return ['energy_in', 'item_in', 'item_out'];
  return [];
}

function firstEmptySlotForHatch(slots: SlotGrid, hatchType: HatchTypeId): { edgeId: EdgeId; slotIndex: number } | null {
  const allEdges = EDGES.map((edge) => edge.id);
  const preferredEdges = AUTO_HATCH_EDGE_PREFERENCES[hatchType] ?? allEdges;
  const orderedEdges = [...preferredEdges, ...allEdges.filter((edgeId) => !preferredEdges.includes(edgeId))];
  for (const edgeId of orderedEdges) {
    const slotIndex = slots[edgeId].findIndex((slot) => slot === 'empty');
    if (slotIndex >= 0) return { edgeId, slotIndex };
  }
  return null;
}

function readGameSave(): GameSaveData | null {
  try {
    const raw = globalThis.localStorage?.getItem(GAME_SAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameSaveData;
    if (parsed.version !== GAME_SAVE_VERSION || !parsed.simulation) return null;
    return parsed;
  } catch {
    return null;
  }
}

function readPlayerName(): string {
  try {
    return globalThis.localStorage?.getItem(PLAYER_NAME_STORAGE_KEY)?.trim() || 'Engineer';
  } catch {
    return 'Engineer';
  }
}

function savePlayerName(playerName: string): void {
  try {
    globalThis.localStorage?.setItem(PLAYER_NAME_STORAGE_KEY, playerName.trim() || 'Engineer');
  } catch {
    // Player name is cosmetic; ignore storage failures.
  }
}

function readLaunchMode(): 'new' | 'load' | null {
  try {
    const mode = globalThis.sessionStorage?.getItem(LAUNCH_MODE_STORAGE_KEY);
    return mode === 'new' || mode === 'load' ? mode : null;
  } catch {
    return null;
  }
}

function readNewGameSettings(): NewGameSettings {
  try {
    const raw = globalThis.sessionStorage?.getItem(NEW_GAME_SETTINGS_STORAGE_KEY);
    if (!raw) return { seed: DEFAULT_WORLD_SEED, includeTestLoadout: false };
    const parsed = JSON.parse(raw) as Partial<NewGameSettings>;
    const seed = parsed.seed?.trim() || DEFAULT_WORLD_SEED;
    return { seed, includeTestLoadout: Boolean(parsed.includeTestLoadout) };
  } catch {
    return { seed: DEFAULT_WORLD_SEED, includeTestLoadout: false };
  }
}

function clearLaunchMode(): void {
  try {
    globalThis.sessionStorage?.removeItem(LAUNCH_MODE_STORAGE_KEY);
    globalThis.sessionStorage?.removeItem(NEW_GAME_SETTINGS_STORAGE_KEY);
  } catch {
    // Launch mode is session-only; ignore storage failures.
  }
}

function cloneEnergyLink<T extends EnergyLink>(link: T): T {
  return {
    ...link,
    output: { ...link.output },
    input: { ...link.input },
  };
}

function formatSavedAt(savedAt: string): string {
  const date = new Date(savedAt);
  if (Number.isNaN(date.getTime())) return 'unknown time';
  return date.toLocaleString();
}

function formatReward(rewards: Inventory): string {
  return Object.entries(rewards).map(([item, amount]) => `${amount} ${item}`).join(', ');
}

function loadQolSettings(): QolSettings {
  try {
    const raw = globalThis.localStorage?.getItem(QOL_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_QOL_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<QolSettings>;
    return { autoInstallHatches: parsed.autoInstallHatches ?? DEFAULT_QOL_SETTINGS.autoInstallHatches };
  } catch {
    return { ...DEFAULT_QOL_SETTINGS };
  }
}

function saveQolSettings(settings: QolSettings): void {
  try {
    globalThis.localStorage?.setItem(QOL_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Settings are QoL-only; ignore storage failures.
  }
}

function slotOffsets(count: number): number[] {
  if (count <= 0) return [];
  if (count <= 1) return [0];
  if (count === 2) return [-0.55, 0.55];
  return [-1, 0, 1];
}

function hatchWheelMetrics(slots: SlotGrid): { ring: number; socketSize: number } {
  const slotCount = Object.values(slots).reduce((total, edgeSlots) => total + edgeSlots.length, 0);
  if (slotCount <= 4) return { ring: 32, socketSize: 10 };
  if (slotCount <= 6) return { ring: 37, socketSize: 10 };
  if (slotCount <= 12) return { ring: 44, socketSize: 11 };
  return { ring: 51, socketSize: 12 };
}

function isEnergyHatch(hatchType: HatchTypeId): boolean {
  return hatchType === 'energy_in' || hatchType === 'energy_out';
}

function isOpposingHatchPair(first: HatchTypeId, second: HatchTypeId): boolean {
  return HATCH_TYPES[first].direction !== HATCH_TYPES[second].direction
    && (HATCH_TYPES[first].direction === 'in' || HATCH_TYPES[first].direction === 'out')
    && (HATCH_TYPES[second].direction === 'in' || HATCH_TYPES[second].direction === 'out');
}

function hatchLinkEndpoint(endpoint: HatchEndpoint): EnergyLink['output'] {
  return { key: endpoint.key, edgeId: endpoint.edgeId, slotIndex: endpoint.slotIndex };
}

function sameHatchLink(first: EnergyLink, second: EnergyLink): boolean {
  return sameHatchEndpoint(first.output, second.output) && sameHatchEndpoint(first.input, second.input);
}

function sameHatchEndpoint(first: EnergyLink['output'], second: EnergyLink['output']): boolean {
  return first.key === second.key && first.edgeId === second.edgeId && first.slotIndex === second.slotIndex;
}

function hatchEndpointId(endpoint: EnergyLink['output']): string {
  return `${endpoint.key}:${endpoint.edgeId}:${endpoint.slotIndex}`;
}

function describeHatchEndpoint(endpoint: EnergyLink['output'], placement: MachinePlacement): string {
  return `${MACHINES[placement.machineId].name} ${endpoint.edgeId}/${endpoint.slotIndex + 1} (${endpoint.key})`;
}

function linkTouchesMachine(link: EnergyLink, machineKey: string): boolean {
  return link.output.key === machineKey || link.input.key === machineKey;
}

function countEndpointLinkNetworks(links: EnergyLink[]): number {
  const adjacency = new Map<string, Set<string>>();
  links.forEach((link) => {
    const outputId = hatchEndpointId(link.output);
    const inputId = hatchEndpointId(link.input);
    const outputLinks = adjacency.get(outputId) ?? new Set<string>();
    const inputLinks = adjacency.get(inputId) ?? new Set<string>();
    outputLinks.add(inputId);
    inputLinks.add(outputId);
    adjacency.set(outputId, outputLinks);
    adjacency.set(inputId, inputLinks);
  });

  const visited = new Set<string>();
  let networks = 0;
  adjacency.forEach((_neighbors, startKey) => {
    if (visited.has(startKey)) return;
    networks += 1;
    const queue = [startKey];
    visited.add(startKey);
    while (queue.length > 0) {
      const key = queue.shift();
      if (!key) break;
      adjacency.get(key)?.forEach((nextKey) => {
        if (visited.has(nextKey)) return;
        visited.add(nextKey);
        queue.push(nextKey);
      });
    }
  });
  return networks;
}

function collectLinkedEndpointComponent(startKey: string, adjacency: Map<string, Set<string>>, visited: Set<string>): Set<string> {
  const component = new Set<string>();
  const queue = [startKey];
  visited.add(startKey);
  while (queue.length > 0) {
    const key = queue.shift();
    if (!key) break;
    component.add(key);
    adjacency.get(key)?.forEach((nextKey) => {
      if (visited.has(nextKey)) return;
      visited.add(nextKey);
      queue.push(nextKey);
    });
  }
  return component;
}

function pointOnLinkRoute(route: LinkPoint[], progress: number): LinkPoint {
  if (route.length === 0) return { x: 0, y: 0 };
  if (route.length === 1) return route[0];
  const segmentLengths = route.slice(0, -1).map((point, index) => Math.hypot(route[index + 1].x - point.x, route[index + 1].y - point.y));
  const totalLength = segmentLengths.reduce((total, length) => total + length, 0);
  if (totalLength <= 0) return route[0];

  let distance = Phaser.Math.Clamp(progress, 0, 1) * totalLength;
  for (let index = 0; index < segmentLengths.length; index += 1) {
    const length = segmentLengths[index];
    if (distance > length) {
      distance -= length;
      continue;
    }
    const start = route[index];
    const end = route[index + 1];
    const localProgress = length <= 0 ? 0 : distance / length;
    return {
      x: Phaser.Math.Linear(start.x, end.x, localProgress),
      y: Phaser.Math.Linear(start.y, end.y, localProgress),
    };
  }

  return route[route.length - 1];
}

function normalizePoint(point: LinkPoint): LinkPoint {
  const length = Math.hypot(point.x, point.y);
  if (length <= 0) return { x: 0, y: 0 };
  return { x: point.x / length, y: point.y / length };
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
