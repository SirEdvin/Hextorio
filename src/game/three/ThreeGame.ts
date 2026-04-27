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
  type MachineDef,
  type MachineFamily,
  type MachineId,
  type MachinePlacement,
  type MapTile,
  type SlotGrid,
} from '../data';
import { hexKey, hexToPixel } from '../hex';
import { FactorySimulation } from '../systems/factory';
import { HudController } from '../../ui/hud';

interface PositionedTile extends MapTile {
  x: number;
  z: number;
}

const HEX_RADIUS = 56;
const DEPTH_SCALE = 0.86;
const TILE_HEIGHT = 8;
const CAMERA_OFFSET = new THREE.Vector3(0, 620, 680);

const COLORS = {
  shadow: 0x2d2016,
  slate1: 0x667080,
  slate2: 0x48515e,
  slate3: 0x303741,
  slateEdge: 0x202631,
  plinthTop: 0xc99b62,
  plinthSide: 0x916746,
  plinthDark: 0x664b38,
  cyan: 0x75d8ea,
  cyanGlow: 0xb8f4ff,
  heat: 0xf28c45,
  heatDeep: 0xbd4f2d,
  heatLight: 0xffd58a,
  violet: 0x9d63d9,
  violetGlow: 0xd0a4ff,
  power: 0xf58b4a,
  logistics: 0xd9a85f,
  glass: 0x76c2dc,
  plate: 0xd6cba5,
};

const TIER_LEDS: Record<number, number> = {
  0: 0x7c7a72,
  1: 0x62d17c,
  2: 0x72d5eb,
  3: 0xc95be8,
  4: 0xefc75b,
  5: 0xffffff,
};

export class ThreeGame {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 3000);
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly cameraTarget = new THREE.Vector3(0, 0, 35);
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
  private dragStart: { x: number; y: number; target: THREE.Vector3 } | null = null;
  private didDrag = false;
  private zoom = 1;

  constructor(
    private readonly gameRoot: HTMLElement,
    hudRoot: HTMLElement,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x7f9f5e, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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

    this.setupScene();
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
    window.clearInterval(this.simulationId);
    window.cancelAnimationFrame(this.frameId);
    window.removeEventListener('resize', this.resize);
    this.disposeObject(this.worldGroup);
    this.renderer.dispose();
    this.gameRoot.replaceChildren();
  }

  private setupScene(): void {
    this.scene.background = new THREE.Color(0x7f9f5e);
    this.scene.fog = new THREE.Fog(0x7f9f5e, 900, 1800);

    const hemisphere = new THREE.HemisphereLight(0xfff1d2, 0x314455, 1.45);
    this.scene.add(hemisphere);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.9);
    keyLight.position.set(-260, 560, 340);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -700;
    keyLight.shadow.camera.right = 700;
    keyLight.shadow.camera.top = 700;
    keyLight.shadow.camera.bottom = -700;
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x85d8ff, 0.45);
    fillLight.position.set(420, 260, -300);
    this.scene.add(fillLight);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1800, 1500),
      new THREE.MeshStandardMaterial({ color: 0x7f9f5e, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -TILE_HEIGHT - 0.5;
    ground.receiveShadow = true;
    this.scene.add(ground);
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
    const aspect = width / height;
    const viewHeight = 560;

    this.camera.left = -viewHeight * aspect;
    this.camera.right = viewHeight * aspect;
    this.camera.top = viewHeight;
    this.camera.bottom = -viewHeight;
    this.camera.zoom = this.zoom;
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
    const sortedTiles = [...positionedTiles].sort((a, b) => a.z - b.z || a.r - b.r);
    const placementByKey = new Map(this.placements.map((placement) => [hexKey(placement), placement]));
    const depositByKey = new Map(DEPOSIT_PLACEMENTS.map((deposit) => [hexKey(deposit), deposit]));

    sortedTiles.forEach((tile) => {
      const key = hexKey(tile);
      const terrain = TERRAINS[tile.terrain];
      const tileMesh = createHexPrism(HEX_RADIUS, TILE_HEIGHT, terrain.base, terrain.edge);
      tileMesh.position.set(tile.x, -TILE_HEIGHT / 2, tile.z);
      tileMesh.receiveShadow = true;
      tileMesh.userData.key = key;
      this.worldGroup.add(tileMesh);
      this.raycastTargets.push(tileMesh);

      this.addTerrainMarks(tile, terrain.accent, terrain.edge);

      if (key === this.selectedKey) {
        const ring = createHexLine(HEX_RADIUS + 4, COLORS.cyan, 3);
        ring.position.set(tile.x, 2, tile.z);
        this.worldGroup.add(ring);
      }
    });

    sortedTiles.forEach((tile) => {
      const key = hexKey(tile);
      const deposit = depositByKey.get(key);
      if (!deposit || placementByKey.has(key)) return;
      this.worldGroup.add(this.createDeposit(tile, deposit));
    });

    sortedTiles.forEach((tile) => {
      const key = hexKey(tile);
      const placement = placementByKey.get(key);
      if (!placement) return;

      const slots = this.slotsByKey.get(key);
      const group = this.createMachine(tile, MACHINES[placement.machineId], resolveTier(slots), slots, key === this.selectedKey);
      markInteractive(group, key);
      this.raycastTargets.push(group);
      this.worldGroup.add(group);
    });

    this.scene.add(this.worldGroup);
  }

  private createDeposit(tile: PositionedTile, placement: DepositPlacement): THREE.Group {
    const deposit = DEPOSITS[placement.depositId];
    const group = new THREE.Group();
    group.position.set(tile.x, 1, tile.z);
    markInteractive(group, hexKey(tile));
    this.raycastTargets.push(group);

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(24, 24),
      new THREE.MeshBasicMaterial({ color: COLORS.shadow, transparent: true, opacity: 0.22, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.z = 0.42;
    shadow.position.y = 0.2;
    group.add(shadow);

    if (deposit.kind === 'crystal') {
      for (let i = 0; i < placement.richness + 1; i += 1) {
        const angle = (Math.PI * 2 * i) / (placement.richness + 1) + 0.25;
        const crystal = new THREE.Mesh(
          new THREE.ConeGeometry(5 + i, 30 + i * 3, 4),
          material(deposit.color, 0.5),
        );
        crystal.position.set(Math.cos(angle) * 12, 15, Math.sin(angle) * 8);
        crystal.rotation.y = angle;
        crystal.castShadow = true;
        group.add(crystal);
      }
      return group;
    }

    for (let i = 0; i < placement.richness + 1; i += 1) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(8 + i, 0), material(deposit.color, 0.9));
      rock.position.set((i - placement.richness / 2) * 12, 7 + i, i % 2 === 0 ? 5 : -3);
      rock.scale.set(1.25, 0.75, 1);
      rock.rotation.set(i * 0.4, i * 0.8, i * 0.2);
      rock.castShadow = true;
      group.add(rock);

      const vein = new THREE.Mesh(new THREE.BoxGeometry(9, 1.2, 2), material(deposit.spec, 0.25));
      vein.position.copy(rock.position).add(new THREE.Vector3(-1, 5, 0));
      vein.rotation.set(0.2, i * 0.7, 0.45);
      group.add(vein);
    }

    return group;
  }

  private createMachine(
    tile: PositionedTile,
    machine: MachineDef,
    tier: number,
    slots: SlotGrid | undefined,
    selected: boolean,
  ): THREE.Group {
    const group = new THREE.Group();
    group.position.set(tile.x, 1, tile.z);

    const base = createHexPrism(35, 18, COLORS.plinthTop, COLORS.plinthSide);
    base.position.y = 10;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const trim = createHexLine(36.5, trimColorFor(machine.family), 2.4 + Math.min(2, tier * 0.3));
    trim.position.y = 15.5;
    group.add(trim);

    const ledColor = TIER_LEDS[tier] ?? TIER_LEDS[0];
    for (let i = 0; i < Math.min(5, tier); i += 1) {
      const notch = box(4, 3, 5, ledColor);
      const x = -12 + i * 6;
      notch.position.set(x, 20.5, 29);
      group.add(notch);
    }

    const panel = box(11, 7, 2, COLORS.slateEdge);
    panel.position.set(0, 10.5, 36);
    group.add(panel);
    const led = sphere(1.8, ledColor);
    led.position.set(-2.5, 11.2, 37.5);
    group.add(led);

    this.addRig(group, machine.id);

    if (selected && slots) this.addHatchRing(group, slots);
    return group;
  }

  private addRig(group: THREE.Group, id: MachineId): void {
    switch (id) {
      case 'smelter': {
        addPosts(group, 32);
        const bowl = cylinder(22, 18, 10, 32, COLORS.slate3);
        bowl.position.y = 35;
        bowl.scale.z = 0.62;
        group.add(bowl);
        const heat = cylinder(16, 16, 1.2, 32, COLORS.heat);
        heat.position.y = 41;
        heat.scale.z = 0.62;
        group.add(heat);
        const glow = sphere(5, COLORS.heatLight);
        glow.position.set(0, 44, 0);
        group.add(glow);
        break;
      }
      case 'macerator': {
        addGear(group, 0, 38, 0, 17, COLORS.slate1, COLORS.cyan);
        const hopper = box(22, 18, 20, COLORS.slate2);
        hopper.position.set(-30, 35, 0);
        hopper.rotation.z = -0.18;
        group.add(hopper);
        break;
      }
      case 'assembler': {
        const mast = box(6, 42, 6, COLORS.slate2);
        mast.position.y = 41;
        group.add(mast);
        addArm(group, -24, 50, -8, -0.42);
        addArm(group, 24, 50, -8, 0.42);
        const node = sphere(7, COLORS.slate1);
        node.position.y = 64;
        group.add(node);
        const core = sphere(3, COLORS.cyan);
        core.position.y = 64;
        group.add(core);
        break;
      }
      case 'centrifuge': {
        for (let i = 0; i < 5; i += 1) {
          const ring = cylinder(14 - i * 0.7, 14 - i * 0.7, 5, 32, i % 2 ? COLORS.slate2 : COLORS.slate1);
          ring.position.y = 27 + i * 6;
          ring.scale.z = 0.72;
          group.add(ring);
        }
        const cap = sphere(5, 0xf4e5b8);
        cap.position.y = 59;
        group.add(cap);
        break;
      }
      case 'reactor': {
        addTank(group, -9, 42, 0, COLORS.glass);
        const pipe = cylinder(3, 3, 24, 12, COLORS.slate2);
        pipe.rotation.z = Math.PI / 2;
        pipe.position.set(17, 44, 0);
        group.add(pipe);
        const valve = sphere(6, COLORS.heatDeep);
        valve.position.set(31, 44, 0);
        group.add(valve);
        break;
      }
      case 'bender': {
        const press = box(8, 36, 10, COLORS.slate3);
        press.position.y = 49;
        group.add(press);
        const hammer = box(34, 8, 18, COLORS.slate1);
        hammer.position.y = 31;
        group.add(hammer);
        const sheet = box(38, 3, 18, COLORS.plate);
        sheet.position.set(0, 24, 0);
        sheet.rotation.z = -0.18;
        group.add(sheet);
        break;
      }
      case 'rolling': {
        addRoller(group, 35);
        addRoller(group, 24);
        const sheet = box(62, 3, 20, COLORS.plate);
        sheet.position.y = 29;
        group.add(sheet);
        break;
      }
      case 'orewasher': {
        const trough = box(54, 18, 30, COLORS.slate2);
        trough.position.y = 31;
        trough.scale.set(1, 0.8, 1);
        group.add(trough);
        const water = box(46, 2, 22, 0x6ec3df);
        water.position.y = 41;
        group.add(water);
        addGear(group, -13, 48, 0, 6, 0xb29972, COLORS.cyan);
        addGear(group, 13, 48, 0, 6, 0xb29972, COLORS.cyan);
        break;
      }
      case 'drill': {
        const motor = box(30, 26, 25, COLORS.slate2);
        motor.position.y = 45;
        group.add(motor);
        const top = box(31, 6, 26, COLORS.slate1);
        top.position.y = 58;
        group.add(top);
        const shaft = cylinder(3, 3, 14, 12, COLORS.slate3);
        shaft.position.y = 25;
        group.add(shaft);
        const bit = cylinder(5, 1, 25, 6, COLORS.slate1);
        bit.position.y = 11;
        group.add(bit);
        break;
      }
      case 'excavator': {
        const cab = box(26, 18, 24, COLORS.slate2);
        cab.position.y = 33;
        group.add(cab);
        addBoom(group);
        break;
      }
      case 'pump': {
        const dome = sphere(18, COLORS.slate1);
        dome.scale.y = 0.8;
        dome.position.y = 38;
        group.add(dome);
        const band = createHexLine(18, COLORS.cyan, 2);
        band.position.y = 40;
        group.add(band);
        const pipe = cylinder(3.5, 3.5, 28, 12, COLORS.slate2);
        pipe.rotation.z = Math.PI / 2;
        pipe.position.set(28, 31, 3);
        group.add(pipe);
        break;
      }
      case 'controller': {
        const cup = cylinder(13, 10, 8, 24, COLORS.slate3);
        cup.position.y = 27;
        group.add(cup);
        const orb = sphere(13, COLORS.violet);
        orb.position.y = 49;
        group.add(orb);
        const glint = sphere(4, COLORS.violetGlow);
        glint.position.set(-4, 54, 6);
        group.add(glint);
        break;
      }
      case 'netctrl':
      case 'netcap': {
        const rack = box(30, 42, 24, COLORS.slate3);
        rack.position.y = 45;
        group.add(rack);
        for (let i = 0; i < 5; i += 1) {
          const bay = box(22, 3, 2, COLORS.slate1);
          bay.position.set(0, 29 + i * 7, 13);
          group.add(bay);
          const status = sphere(1.4, i < 3 ? COLORS.violetGlow : 0x695278);
          status.position.set(-9, 29 + i * 7, 15);
          group.add(status);
        }
        break;
      }
      case 'storage': {
        const crate = box(42, 32, 32, 0xd9d0b5);
        crate.position.y = 38;
        group.add(crate);
        const band = box(43, 5, 34, COLORS.cyan);
        band.position.y = 38;
        group.add(band);
        const cube = box(15, 15, 15, COLORS.slate1);
        cube.position.y = 62;
        cube.rotation.y = Math.PI / 4;
        group.add(cube);
        break;
      }
      case 'turbine': {
        const body = box(58, 18, 26, COLORS.slate2);
        body.position.y = 33;
        group.add(body);
        addHorizontalCylinder(group, -14, 43, 0, 9, 18, COLORS.slate1, COLORS.cyan);
        addHorizontalCylinder(group, 12, 43, 0, 9, 18, COLORS.slate1, COLORS.power);
        break;
      }
    }
  }

  private addHatchRing(group: THREE.Group, slots: SlotGrid): void {
    const ring = 56;
    EDGES.forEach((edge) => {
      [-1, 0, 1].forEach((offset, slotIndex) => {
        const angle = (Math.PI / 180) * (edge.angle + offset * 18);
        const typeId = slots[edge.id]?.[slotIndex] ?? 'empty';
        const hatch = HATCH_TYPES[typeId];
        const chip = box(7, 5, 7, hatch.color);
        chip.position.set(Math.sin(angle) * ring, 20, -Math.cos(angle) * ring);
        chip.castShadow = true;
        group.add(chip);
      });
    });
  }

  private addTerrainMarks(tile: PositionedTile, accent: number, edge: number): void {
    const key = hexKey(tile);
    const terrain = TERRAINS[tile.terrain];
    const markGroup = new THREE.Group();
    markGroup.position.set(tile.x, 1.1, tile.z);
    markGroup.userData.key = key;

    if (terrain.id === 'water') {
      markGroup.add(line([[-24, 0, -6], [-8, 0, -10], [8, 0, -5], [24, 0, -8]], accent));
      markGroup.add(line([[-18, 0, 12], [-5, 0, 7], [7, 0, 12], [22, 0, 9]], accent));
    } else if (terrain.id === 'grass') {
      [[-24, -5], [-7, 10], [18, -5], [26, 12]].forEach(([x, z]) => {
        markGroup.add(line([[x, 0, z], [x + 2, 0, z - 7]], accent));
      });
    } else if (terrain.id === 'rock') {
      markGroup.add(line([[-30, 0, -2], [-14, 0, 8], [-4, 0, -5]], edge));
      markGroup.add(line([[8, 0, 13], [27, 0, 2]], edge));
    }

    this.worldGroup.add(markGroup);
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
    const dz = event.clientY - this.dragStart.y;
    if (Math.abs(dx) + Math.abs(dz) < 5) return;

    this.didDrag = true;
    const visibleWidth = (this.camera.right - this.camera.left) / this.camera.zoom;
    const visibleHeight = (this.camera.top - this.camera.bottom) / this.camera.zoom;
    this.cameraTarget.x = this.dragStart.target.x - (dx / this.gameRoot.clientWidth) * visibleWidth;
    this.cameraTarget.z = this.dragStart.target.z - (dz / this.gameRoot.clientHeight) * visibleHeight * 1.35;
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
    this.zoom = THREE.MathUtils.clamp(this.zoom - event.deltaY * 0.001, 0.55, 1.8);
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
    this.cameraTarget.set(0, 0, 35);
    this.zoom = 1;
    this.camera.zoom = this.zoom;
    this.camera.updateProjectionMatrix();
    this.updateCameraPosition();

    if (animated) this.lastMessage = 'Camera centered.';
    this.publishHudState();
  }

  private updateCameraPosition(): void {
    this.camera.position.copy(this.cameraTarget).add(CAMERA_OFFSET);
    this.camera.lookAt(this.cameraTarget);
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
      const pixel = hexToPixel(tile.q, tile.r, HEX_RADIUS);
      return { ...tile, x: pixel.x, z: pixel.y * DEPTH_SCALE };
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

function createHexPrism(radius: number, height: number, topColor: number, sideColor: number): THREE.Mesh {
  const geometry = new THREE.CylinderGeometry(radius, radius, height, 6, 1, false, 0);
  const mesh = new THREE.Mesh(geometry, [material(sideColor, 1), material(topColor, 0.95), material(sideColor, 1)]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createHexLine(radius: number, color: number, width: number): THREE.LineLoop {
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 180) * 60 * i;
    points.push(new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius));
  }

  return new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color, linewidth: width }),
  );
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

function material(color: number, roughness = 0.82): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.08, flatShading: true });
}

function box(width: number, height: number, depth: number, color: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material(color));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function sphere(radius: number, color: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 12), material(color, 0.45));
  mesh.castShadow = true;
  return mesh;
}

function cylinder(top: number, bottom: number, height: number, segments: number, color: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, segments), material(color));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function line(points: [number, number, number][], color: number): THREE.Line {
  return new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points.map(([x, y, z]) => new THREE.Vector3(x, y, z))),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.72 }),
  );
}

function trimColorFor(family: MachineFamily): number {
  if (family === 'network') return COLORS.violet;
  if (family === 'power') return COLORS.power;
  if (family === 'logistics') return COLORS.logistics;
  return COLORS.cyan;
}

function addPosts(group: THREE.Group, height: number): void {
  [-25, 25].forEach((x) => {
    const post = box(5, height, 5, COLORS.slate2);
    post.position.set(x, 34, -12);
    group.add(post);
  });
}

function addGear(group: THREE.Group, x: number, y: number, z: number, radius: number, color: number, hubColor: number): void {
  for (let i = 0; i < 10; i += 1) {
    const angle = (Math.PI * 2 * i) / 10;
    const tooth = box(5, 5, 5, COLORS.slate3);
    tooth.position.set(x + Math.cos(angle) * (radius + 5), y, z + Math.sin(angle) * (radius + 5) * 0.7);
    tooth.rotation.y = angle;
    group.add(tooth);
  }

  const wheel = cylinder(radius, radius, 8, 24, color);
  wheel.rotation.x = Math.PI / 2;
  wheel.position.set(x, y, z);
  group.add(wheel);

  const hub = sphere(Math.max(2, radius * 0.22), hubColor);
  hub.position.set(x, y, z + 5);
  group.add(hub);
}

function addArm(group: THREE.Group, x: number, y: number, z: number, rotation: number): void {
  const arm = box(34, 4, 5, COLORS.slate3);
  arm.position.set(x / 2, y, z);
  arm.rotation.z = rotation;
  group.add(arm);

  const end = sphere(4, COLORS.slate2);
  end.position.set(x, y - 6, z);
  group.add(end);
}

function addTank(group: THREE.Group, x: number, y: number, z: number, fluidColor: number): void {
  const tank = box(24, 34, 24, COLORS.slate1);
  tank.position.set(x, y, z);
  group.add(tank);

  const fluid = box(17, 18, 26, fluidColor);
  fluid.position.set(x, y - 2, z + 1);
  group.add(fluid);
}

function addRoller(group: THREE.Group, y: number): void {
  const roller = cylinder(5, 5, 52, 24, COLORS.slate1);
  roller.rotation.z = Math.PI / 2;
  roller.position.y = y;
  group.add(roller);
}

function addBoom(group: THREE.Group): void {
  const boomA = box(7, 42, 6, COLORS.slate1);
  boomA.position.set(-12, 52, 0);
  boomA.rotation.z = -0.58;
  group.add(boomA);

  const boomB = box(36, 6, 6, COLORS.slate2);
  boomB.position.set(8, 68, 0);
  boomB.rotation.z = 0.22;
  group.add(boomB);

  const bucket = box(18, 12, 18, COLORS.slate1);
  bucket.position.set(30, 62, 0);
  bucket.rotation.z = -0.3;
  group.add(bucket);

  const joint = sphere(3.5, COLORS.cyan);
  joint.position.set(-22, 67, 0);
  group.add(joint);
}

function addHorizontalCylinder(
  group: THREE.Group,
  x: number,
  y: number,
  z: number,
  radius: number,
  length: number,
  color: number,
  hub: number,
): void {
  const body = cylinder(radius, radius, length, 24, color);
  body.rotation.z = Math.PI / 2;
  body.position.set(x, y, z);
  group.add(body);

  const cap = sphere(radius * 0.42, hub);
  cap.position.set(x + length * 0.5, y, z);
  group.add(cap);
}
