import Phaser from 'phaser';
import {
  BUILD_ITEM_BY_MACHINE_ID,
  DEPOSIT_PLACEMENTS,
  DEPOSITS,
  INITIAL_PLACEMENTS,
  MANUAL_RECIPES,
  MACHINES,
  MAP_TILES,
  resolveTier,
  slotsForMachine,
  TERRAINS,
  type MachineId,
  type MachinePlacement,
  type MapTile,
  type SlotGrid,
} from '../data';
import { FactorySimulation } from '../systems/factory';
import { hexKey, hexToPixel, isoProject } from '../hex';
import { drawDeposit, drawHexSelection, drawHexTile, drawMachine, WORLD_HEX_SIZE, WORLD_TILT } from '../rendering/worldRenderer';
import { HudController } from '../../ui/hud';

interface PositionedTile extends MapTile {
  x: number;
  y: number;
}

export class GameScene extends Phaser.Scene {
  private worldLayer?: Phaser.GameObjects.Container;
  private hud?: HudController;
  private simulation = new FactorySimulation();
  private placements: MachinePlacement[] = [];
  private slotsByKey = new Map<string, SlotGrid>();
  private selectedKey: string | null = '0,0';
  private buildMachineId: MachineId | null = null;
  private lastMessage = 'Click a machine or choose one from Build.';
  private pointerDownAt: Phaser.Math.Vector2 | null = null;
  private cameraScrollAt: Phaser.Math.Vector2 | null = null;

  constructor() {
    super('GameScene');
  }

  create(): void {
    this.placements = INITIAL_PLACEMENTS.map((placement) => ({ ...placement }));
    this.slotsByKey.clear();
    this.placements.forEach((placement) => this.slotsByKey.set(hexKey(placement), slotsForMachine(placement.machineId)));

    const hudRoot = document.getElementById('hud');
    if (!hudRoot) throw new Error('Missing #hud element.');

    this.hud = new HudController(hudRoot, {
      pickMachine: (machineId) => this.startBuild(machineId),
      cancelBuild: () => this.cancelBuild(),
      centerCamera: () => this.centerCamera(),
      startCraft: (recipeId) => this.startManualCraft(recipeId),
      crankManualGenerator: () => this.crankManualGenerator(),
    });

    this.input.mouse?.disableContextMenu();
    this.setupCameraControls();
    this.renderWorld();
    this.centerCamera(false);
    this.publishHudState();

    this.time.addEvent({
      delay: 1000,
      loop: true,
      callback: () => {
        const result = this.simulation.step(this.placements, this.slotsByKey);
        if (result.events.length > 0) this.lastMessage = result.events[0];
        this.publishHudState();
      },
    });
  }

  private renderWorld(): void {
    this.worldLayer?.destroy(true);
    this.worldLayer = this.add.container(0, 0);

    const positionedTiles = this.getPositionedTiles();
    const placementByKey = new Map(this.placements.map((placement) => [hexKey(placement), placement]));
    const depositByKey = new Map(DEPOSIT_PLACEMENTS.map((deposit) => [hexKey(deposit), deposit]));
    const sortedTiles = [...positionedTiles].sort((a, b) => a.y - b.y || a.r - b.r);

    const ground = this.add.graphics();
    sortedTiles.forEach((tile) => {
      drawHexTile(ground, tile.x, tile.y, TERRAINS[tile.terrain]);
    });
    const selectedTile = sortedTiles.find((tile) => hexKey(tile) === this.selectedKey);
    if (selectedTile) drawHexSelection(ground, selectedTile.x, selectedTile.y);
    this.worldLayer.add(ground);

    sortedTiles.forEach((tile) => {
      const key = hexKey(tile);
      const zone = this.add.zone(tile.x, tile.y, WORLD_HEX_SIZE * 2, WORLD_HEX_SIZE * 2 * WORLD_TILT).setInteractive({ cursor: 'pointer' });
      zone.on('pointerup', (pointer: Phaser.Input.Pointer) => this.handleTilePointerUp(key, pointer));
      this.worldLayer?.add(zone);
    });

    const deposits = this.add.graphics();
    sortedTiles.forEach((tile) => {
      const key = hexKey(tile);
      const deposit = depositByKey.get(key);
      if (!deposit || placementByKey.has(key)) return;
      drawDeposit(deposits, tile.x, tile.y, deposit);
    });
    this.worldLayer.add(deposits);

    const machines = this.add.graphics();
    sortedTiles.forEach((tile) => {
      const key = hexKey(tile);
      const placement = placementByKey.get(key);
      if (!placement) return;

      const slots = this.slotsByKey.get(key);
      drawMachine(machines, tile.x, tile.y - 33, MACHINES[placement.machineId], resolveTier(slots), slots, key === this.selectedKey);
    });
    this.worldLayer.add(machines);

    sortedTiles.forEach((tile) => {
      const key = hexKey(tile);
      if (!placementByKey.has(key)) return;
      const zone = this.add.zone(tile.x, tile.y - 26, 104, 112).setInteractive({ cursor: 'pointer' });
      zone.on('pointerup', (pointer: Phaser.Input.Pointer) => this.handleTilePointerUp(key, pointer));
      this.worldLayer?.add(zone);
    });

    this.setCameraBounds(positionedTiles);
  }

  private handleTilePointerUp(key: string, pointer: Phaser.Input.Pointer): void {
    if (this.wasDragged(pointer)) return;

    const existingPlacement = this.placements.find((placement) => hexKey(placement) === key);
    const deposit = DEPOSIT_PLACEMENTS.find((candidate) => hexKey(candidate) === key);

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

      const buildItem = BUILD_ITEM_BY_MACHINE_ID[this.buildMachineId];
      if (buildItem && !this.simulation.consumeInventoryItem(buildItem)) {
        this.lastMessage = `Craft ${buildItem} before placing it.`;
        this.publishHudState();
        return;
      }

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
    if (!existingPlacement && deposit) {
      const depositDef = DEPOSITS[deposit.depositId];
      if (depositDef.kind === 'fluid') {
        this.lastMessage = `${depositDef.name} requires a pump.`;
      } else if (!this.hasStorageController()) {
        this.lastMessage = 'Place your Mesh Controller before manual mining.';
      } else {
        this.simulation.mineItem(depositDef.item, 1);
        this.lastMessage = `Mined 1 ${depositDef.item} into Network 1.`;
      }
      this.renderWorld();
      this.publishHudState();
      return;
    }

    this.lastMessage = existingPlacement ? `Selected ${MACHINES[existingPlacement.machineId].name}.` : `Selected tile ${key}.`;
    this.renderWorld();
    this.publishHudState();
  }

  private startBuild(machineId: MachineId): void {
    const buildItem = BUILD_ITEM_BY_MACHINE_ID[machineId];
    if (buildItem && this.simulation.getInventoryCount(buildItem) <= 0) {
      this.lastMessage = `Craft ${buildItem} before placing it.`;
      this.publishHudState();
      return;
    }

    this.buildMachineId = machineId;
    this.lastMessage = `Build mode: click an empty tile to place ${MACHINES[machineId].name}.`;
    this.publishHudState();
  }

  private cancelBuild(): void {
    this.buildMachineId = null;
    this.lastMessage = 'Build mode cancelled.';
    this.publishHudState();
  }

  private startManualCraft(recipeId: string): void {
    this.lastMessage = this.simulation.startManualRecipe(recipeId);
    this.publishHudState();
  }

  private crankManualGenerator(): void {
    const selectedPlacement = this.selectedKey ? this.placements.find((placement) => hexKey(placement) === this.selectedKey) : undefined;
    if (selectedPlacement?.machineId !== 'manual_generator') {
      this.lastMessage = 'Select a manual generator first.';
      this.publishHudState();
      return;
    }

    this.lastMessage = this.simulation.crankManualGenerator();
    this.publishHudState();
  }

  private setupCameraControls(): void {
    const camera = this.cameras.main;

    this.input.on('wheel', (_pointer: Phaser.Input.Pointer, _objects: Phaser.GameObjects.GameObject[], _dx: number, dy: number) => {
      camera.setZoom(Phaser.Math.Clamp(camera.zoom - dy * 0.001, 0.65, 1.65));
    });

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.pointerDownAt = new Phaser.Math.Vector2(pointer.x, pointer.y);
      this.cameraScrollAt = new Phaser.Math.Vector2(camera.scrollX, camera.scrollY);
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.isDown || !this.pointerDownAt || !this.cameraScrollAt) return;
      const dx = pointer.x - this.pointerDownAt.x;
      const dy = pointer.y - this.pointerDownAt.y;
      if (Math.abs(dx) + Math.abs(dy) < 5) return;
      camera.scrollX = this.cameraScrollAt.x - dx / camera.zoom;
      camera.scrollY = this.cameraScrollAt.y - dy / camera.zoom;
    });

    this.input.on('pointerup', () => {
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

  private centerCamera(animated = true): void {
    const camera = this.cameras.main;

    if (!animated) {
      camera.centerOn(0, 0);
      camera.setZoom(1);
      return;
    }

    camera.pan(0, 0, 250, 'Sine.easeInOut');
    camera.zoomTo(1, 250, 'Sine.easeInOut');
    this.lastMessage = 'Camera centered.';
    this.publishHudState();
  }

  private publishHudState(): void {
    if (!this.hud) return;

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
      manualRecipes: MANUAL_RECIPES,
      ...snapshot,
    });
  }

  private hasStorageController(): boolean {
    return this.placements.some((placement) => placement.machineId === 'controller' || placement.machineId === 'netctrl');
  }

  private getPositionedTiles(): PositionedTile[] {
    return MAP_TILES.map((tile) => {
      const pixel = hexToPixel(tile.q, tile.r, WORLD_HEX_SIZE);
      const projected = isoProject(pixel.x, pixel.y, WORLD_TILT);
      return { ...tile, x: projected.x, y: projected.y };
    });
  }

  private setCameraBounds(tiles: PositionedTile[]): void {
    const xs = tiles.map((tile) => tile.x);
    const ys = tiles.map((tile) => tile.y);
    const minX = Math.min(...xs) - 420;
    const maxX = Math.max(...xs) + 420;
    const minY = Math.min(...ys) - 320;
    const maxY = Math.max(...ys) + 360;

    this.cameras.main.setBounds(minX, minY, maxX - minX, maxY - minY);
  }
}
