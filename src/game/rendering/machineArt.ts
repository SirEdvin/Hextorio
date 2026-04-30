import { MACHINES, type MachineId } from '../data';

export type MachineRenderState = 'idle' | 'working' | 'paused';
export type MachineArtStyleId = typeof MACHINE_ART_STYLES[number]['id'];

export interface MachineRenderOptions {
  state?: MachineRenderState;
  style?: MachineArtStyleId;
  title?: string;
  embedCss?: boolean;
}

export const MACHINE_ART_WIDTH = 128;
export const MACHINE_ART_HEIGHT = 104;

type ShapeId = 'crank' | 'furnace' | 'crusher' | 'gantry' | 'spin_drum' | 'column' | 'mold_press' | 'vat' | 'bender' | 'rollers' | 'washer' | 'drill' | 'excavator' | 'pumpjack' | 'hex_core' | 'router' | 'cell_rack' | 'drawers' | 'tank' | 'batteries' | 'turbine';

interface MachineArtStyle {
  id: string;
  name: string;
  summary: string;
  base: 'cozy' | 'open-frame' | 'foundry' | 'wood' | 'glass' | 'stone' | 'rail' | 'circuit' | 'clay' | 'monolith';
  hatch: 'socket' | 'plug' | 'diamond' | 'tab' | 'bolt' | 'clamp' | 'capsule' | 'recessed' | 'flag' | 'cable';
  machineTop: number;
  machineScale: number;
  hatchRing: number;
  hatchY: number;
  tile: { fill: string; edge: string; accent: string; pausedFill: string; workingFill: string };
}

export const MACHINE_ART_STYLES = [
  { id: 'cozy_plinth', name: 'Cozy Plinth', summary: 'Dark shared hex base with cyan trim and chunky cream rigs.', base: 'cozy', hatch: 'socket', machineTop: 17, machineScale: 0.82, hatchRing: 35, hatchY: 62, tile: { fill: '#7faf63', edge: '#5f884e', accent: '#a5cb78', pausedFill: '#cdbb86', workingFill: '#cfe0b5' } },
  { id: 'open_frame', name: 'Open Frame', summary: 'Machines sit in a light metal cradle with visible bolt hatches.', base: 'open-frame', hatch: 'plug', machineTop: 18, machineScale: 0.83, hatchRing: 39, hatchY: 61, tile: { fill: '#85b86c', edge: '#557d48', accent: '#b9d98f', pausedFill: '#ceb985', workingFill: '#d4edbe' } },
  { id: 'foundry_pod', name: 'Foundry Pod', summary: 'Low iron pods, heat seams, and recessed service ports.', base: 'foundry', hatch: 'recessed', machineTop: 17, machineScale: 0.82, hatchRing: 34, hatchY: 63, tile: { fill: '#9aa66d', edge: '#6f764d', accent: '#e2b56a', pausedFill: '#c7ac77', workingFill: '#e5d3a8' } },
  { id: 'timber_shop', name: 'Timber Shop', summary: 'Warm wooden skids and brass hatch tabs for a craftier factory.', base: 'wood', hatch: 'tab', machineTop: 17, machineScale: 0.82, hatchRing: 36, hatchY: 63, tile: { fill: '#8ab16b', edge: '#617947', accent: '#d4bd7a', pausedFill: '#c7ad78', workingFill: '#d8e7b5' } },
  { id: 'glass_lab', name: 'Glass Lab', summary: 'Transparent lab pads, soft cyan highlights, and capsule ports.', base: 'glass', hatch: 'capsule', machineTop: 16, machineScale: 0.82, hatchRing: 36, hatchY: 61, tile: { fill: '#7cb5a3', edge: '#4e7b74', accent: '#b8f4ff', pausedFill: '#b8bd9c', workingFill: '#d5f3ea' } },
  { id: 'stoneware', name: 'Stoneware', summary: 'Hand-cut stone slabs with inset gems and earthy silhouettes.', base: 'stone', hatch: 'diamond', machineTop: 17, machineScale: 0.81, hatchRing: 35, hatchY: 63, tile: { fill: '#90aa74', edge: '#66794f', accent: '#ddd19e', pausedFill: '#bca980', workingFill: '#d8ddb6' } },
  { id: 'rail_yard', name: 'Rail Yard', summary: 'Machines clamp onto rails with industrial side sockets.', base: 'rail', hatch: 'clamp', machineTop: 18, machineScale: 0.82, hatchRing: 38, hatchY: 62, tile: { fill: '#82a56e', edge: '#5b7350', accent: '#c0c9a4', pausedFill: '#b8a77d', workingFill: '#cde3be' } },
  { id: 'circuit_garden', name: 'Circuit Garden', summary: 'Circuit-board pads, bright node hatches, and playful low-poly rigs.', base: 'circuit', hatch: 'bolt', machineTop: 17, machineScale: 0.8, hatchRing: 36, hatchY: 61, tile: { fill: '#78aa6e', edge: '#487b50', accent: '#76ead7', pausedFill: '#b8b77b', workingFill: '#c5efcb' } },
  { id: 'soft_clay', name: 'Soft Clay', summary: 'No hard base: rounded clay pads blend machines into the hex tile.', base: 'clay', hatch: 'flag', machineTop: 18, machineScale: 0.84, hatchRing: 39, hatchY: 64, tile: { fill: '#91b970', edge: '#63844c', accent: '#e7c087', pausedFill: '#c9b080', workingFill: '#d6e9b7' } },
  { id: 'monolith', name: 'Monolith', summary: 'Tall black utility cores with cable hatches mounted like ports.', base: 'monolith', hatch: 'cable', machineTop: 15, machineScale: 0.8, hatchRing: 33, hatchY: 61, tile: { fill: '#6f9f70', edge: '#486c4b', accent: '#b785ef', pausedFill: '#afa47c', workingFill: '#c2dfbd' } },
] as const satisfies readonly MachineArtStyle[];

const DEFAULT_MACHINE_ART_STYLE: MachineArtStyleId = 'cozy_plinth';

export abstract class MachineArt {
  constructor(
    readonly machineId: MachineId,
    readonly concept: string,
    readonly shape: ShapeId,
    readonly notes: string,
  ) {}

  render(options: MachineRenderOptions = {}): string {
    const machine = MACHINES[this.machineId];
    const state = options.state ?? 'idle';
    const style = machineArtStyle(options.style);
    const embeddedCss = options.embedCss ?? true;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg class="dev-machine-svg family-${machine.family} machine-${machine.id} state-${state} style-${style.id}" xmlns="http://www.w3.org/2000/svg" width="${MACHINE_ART_WIDTH}" height="${MACHINE_ART_HEIGHT}" viewBox="0 0 ${MACHINE_ART_WIDTH} ${MACHINE_ART_HEIGHT}" role="img" aria-labelledby="title desc">
  <title id="title">${escapeXml(options.title ?? `${machine.name} - ${this.concept}`)}</title>
  <desc id="desc">${escapeXml(this.notes)}</desc>
  <defs><filter id="softShadow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2" /></filter></defs>
  ${embeddedCss ? `<style><![CDATA[
${indent(MACHINE_ART_CSS, 4)}
  ]]></style>` : ''}
  ${renderBase(style)}
  <g class="machine-rig" stroke-linecap="round" stroke-linejoin="round">
${indent(renderRig(this.shape), 4)}
  </g>
  ${renderStateIndicator(state)}
</svg>`;
  }
}

function machineArtStyle(styleId: MachineArtStyleId = DEFAULT_MACHINE_ART_STYLE): MachineArtStyle {
  return MACHINE_ART_STYLES.find((style) => style.id === styleId) ?? MACHINE_ART_STYLES[0];
}

class ManualGeneratorArt extends MachineArt { constructor() { super('manual_generator', 'Hand Crank Dynamo', 'crank', 'Upright coil and crank wheel make starter power readable.'); } }
class SmelterArt extends MachineArt { constructor() { super('smelter', 'Brick Furnace', 'furnace', 'Squat firebox, chimney, and hot pour line.'); } }
class MaceratorArt extends MachineArt { constructor() { super('macerator', 'Twin Gear Crusher', 'crusher', 'Hopper, paired gears, and output chute.'); } }
class AssemblerArt extends MachineArt { constructor() { super('assembler', 'Gantry Printer', 'gantry', 'Two-post gantry with a moving tool head.'); } }
class CentrifugeArt extends MachineArt { constructor() { super('centrifuge', 'Vertical Spin Drum', 'spin_drum', 'Stacked drum bands and glowing cap.'); } }
class DistillerArt extends MachineArt { constructor() { super('distiller', 'Plate Column', 'column', 'Tall tray column with a side condenser outlet.'); } }
class SolidifierArt extends MachineArt { constructor() { super('solidifier', 'Mold Press', 'mold_press', 'Press head over a cooling mold tray.'); } }
class ReactorArt extends MachineArt { constructor() { super('reactor', 'Bubble Vat', 'vat', 'Sealed glass chamber with bubbles and side piping.'); } }
class BenderArt extends MachineArt { constructor() { super('bender', 'Hydraulic Press', 'bender', 'Vertical ram bends a sheet over an anvil.'); } }
class RollingArt extends MachineArt { constructor() { super('rolling', 'Four-High Stand', 'rollers', 'Four rollers compress a bright feed sheet.'); } }
class OreWasherArt extends MachineArt { constructor() { super('orewasher', 'Rinse Basin', 'washer', 'Open basin, water, spray, and ore chunks.'); } }
class DrillArt extends MachineArt { constructor() { super('drill', 'Derrick Drill', 'drill', 'Mast, rotary wheel, bit, and ore chips.'); } }
class ExcavatorArt extends MachineArt { constructor() { super('excavator', 'Tracked Bucket Arm', 'excavator', 'Crawler base, cab, boom, and bucket silhouette.'); } }
class PumpArt extends MachineArt { constructor() { super('pump', 'Pumpjack', 'pumpjack', 'Rocking beam over a wellhead and outlet pipe.'); } }
class ControllerArt extends MachineArt { constructor() { super('controller', 'Hex Core Controller', 'hex_core', 'Central hex core with three network links.'); } }
class NetCtrlArt extends MachineArt { constructor() { super('netctrl', 'Signal Router', 'router', 'Screen tower with antenna and orbiting nodes.'); } }
class NetCapArt extends MachineArt { constructor() { super('netcap', 'Data Cell Rack', 'cell_rack', 'Rack of charged storage cells.'); } }
class StorageArt extends MachineArt { constructor() { super('storage', 'Drawer Cabinet', 'drawers', 'Stacked drawers and side crate detail.'); } }
class StorageTankArt extends MachineArt { constructor() { super('storage_tank', 'Round Gauge Tank', 'tank', 'Rounded tank with gauge, valve, and pipe.'); } }
class BatteryBufferArt extends MachineArt { constructor() { super('battery_buffer', 'Twin Battery Cells', 'batteries', 'Paired charged cells and electrical spark.'); } }
class TurbineArt extends MachineArt { constructor() { super('turbine', 'Steam Rotor', 'turbine', 'Rotor body, steam pipe, and smoke puffs.'); } }

export const MACHINE_ARTS: Record<MachineId, MachineArt> = {
  manual_generator: new ManualGeneratorArt(),
  smelter: new SmelterArt(),
  macerator: new MaceratorArt(),
  assembler: new AssemblerArt(),
  centrifuge: new CentrifugeArt(),
  distiller: new DistillerArt(),
  solidifier: new SolidifierArt(),
  reactor: new ReactorArt(),
  bender: new BenderArt(),
  rolling: new RollingArt(),
  orewasher: new OreWasherArt(),
  drill: new DrillArt(),
  excavator: new ExcavatorArt(),
  pump: new PumpArt(),
  controller: new ControllerArt(),
  netctrl: new NetCtrlArt(),
  netcap: new NetCapArt(),
  storage: new StorageArt(),
  storage_tank: new StorageTankArt(),
  battery_buffer: new BatteryBufferArt(),
  turbine: new TurbineArt(),
};

export const MACHINE_ART_IDS = Object.keys(MACHINE_ARTS) as MachineId[];

export function renderMachineSvg(machineId: MachineId, options: MachineRenderOptions = {}): string {
  return MACHINE_ARTS[machineId].render(options);
}

export function machineTextureKey(machineId: MachineId, state: MachineRenderState): string {
  return `machine-art:${machineId}:${state}`;
}

export function machineSvgDataUri(machineId: MachineId, state: MachineRenderState): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderMachineSvg(machineId, { state }))}`;
}

export function machineStateFromActive(active: boolean, paused = false): MachineRenderState {
  if (paused) return 'paused';
  return active ? 'working' : 'idle';
}

function renderBase(style: MachineArtStyle): string {
  const shadow = '<ellipse class="machine-shadow" cx="64" cy="94" rx="45" ry="8" filter="url(#softShadow)" />';
  switch (style.base) {
    case 'open-frame':
      return `${shadow}<g class="machine-plinth base-open-frame" aria-hidden="true"><path class="base-rail" d="M28 72 L64 58 L100 72 L64 86Z" /><path class="base-rail base-rail-front" d="M31 76 L64 89 L97 76" /><circle class="base-bolt" cx="39" cy="72" r="3" /><circle class="base-bolt" cx="89" cy="72" r="3" /></g>`;
    case 'foundry':
      return `${shadow}<g class="machine-plinth base-foundry" aria-hidden="true"><path class="base-slab" d="M26 64 L43 52 L85 52 L103 64 L96 82 L64 94 L32 82Z" /><path class="base-seam" d="M37 74 H91" /><path class="base-seam hot" d="M48 82 H80" /></g>`;
    case 'wood':
      return `${shadow}<g class="machine-plinth base-wood" aria-hidden="true"><path class="base-slab" d="M24 68 L64 54 L104 68 L94 86 L64 96 L34 86Z" /><path class="wood-line" d="M39 67 L78 84 M52 61 L92 76 M28 72 L65 90" /></g>`;
    case 'glass':
      return `${shadow}<g class="machine-plinth base-glass" aria-hidden="true"><path class="base-slab" d="M24 68 L64 52 L104 68 L64 92Z" /><path class="base-seam" d="M42 68 H86 M64 55 V88" /></g>`;
    case 'stone':
      return `${shadow}<g class="machine-plinth base-stone" aria-hidden="true"><path class="base-slab" d="M21 69 L61 53 L107 65 L99 84 L64 98 L28 84Z" /><path class="stone-crack" d="M47 65 L59 72 L55 83 M78 60 L72 71 L84 78" /></g>`;
    case 'rail':
      return `${shadow}<g class="machine-plinth base-rail-yard" aria-hidden="true"><path class="rail-sleeper" d="M30 73 L98 73" /><path class="rail-sleeper" d="M36 86 L92 86" /><path class="rail" d="M36 66 L68 58 L98 66 M31 80 L64 92 L97 80" /></g>`;
    case 'circuit':
      return `${shadow}<g class="machine-plinth base-circuit" aria-hidden="true"><path class="base-slab" d="M64 51 L105 66 L93 88 L64 99 L35 88 L23 66Z" /><path class="circuit-line" d="M43 73 H59 L65 66 H84 M64 84 H78 L86 76" /><circle class="circuit-node" cx="43" cy="73" r="3" /><circle class="circuit-node" cx="86" cy="76" r="3" /></g>`;
    case 'clay':
      return `${shadow}<g class="machine-plinth base-clay" aria-hidden="true"><path class="base-slab" d="M24 70 C36 54 54 50 69 55 C85 51 101 60 105 74 C95 91 75 96 58 92 C42 96 27 87 24 70Z" /><path class="clay-highlight" d="M40 66 C54 60 74 61 91 70" /></g>`;
    case 'monolith':
      return `${shadow}<g class="machine-plinth base-monolith" aria-hidden="true"><path class="base-slab" d="M33 63 L64 49 L95 63 L95 83 L64 98 L33 83Z" /><path class="monolith-face" d="M33 63 L64 77 L64 98 L33 83Z" /><path class="monolith-face right" d="M64 77 L95 63 L95 83 L64 98Z" /></g>`;
    default:
      return `${shadow}<g class="machine-plinth base-cozy" aria-hidden="true"><polygon class="plinth-left" points="22 67 64 81 64 98 22 84" /><polygon class="plinth-right" points="64 81 106 67 106 84 64 98" /><polygon class="plinth-top" points="22 67 64 53 106 67 64 81" /><path class="plinth-trim" d="M36 76 L64 86 L92 76" /><rect class="plinth-port" x="58" y="82" width="12" height="6" rx="2" /></g>`;
  }
}

function renderStateIndicator(state: MachineRenderState): string {
  if (state !== 'paused') return '';
  return `<g class="state-indicator" aria-hidden="true">
    <circle cx="104" cy="19" r="9"></circle>
    <rect x="100" y="14" width="3" height="10" rx="1"></rect>
    <rect x="105" y="14" width="3" height="10" rx="1"></rect>
  </g>`;
}

function renderRig(shape: ShapeId): string {
  switch (shape) {
    case 'crank': return join(line(36, 31, 36, 67, 'strut'), line(77, 32, 77, 67, 'strut'), rect(40, 39, 36, 26, 'white', 7), circle(52, 52, 7, 'light pulse'), pathLine('M44 61 C52 66 64 66 73 61', 'accent-line'), rect(36, 64, 57, 7, 'body-dark', 4), circle(85, 51, 17, 'wheel spin-slow'), circle(85, 51, 6, 'panel'), line(85, 51, 103, 44, 'crank spin-slow'), circle(104, 44, 4, 'accent pulse'));
    case 'furnace': return join(rect(35, 24, 9, 38, 'pipe-line smoke', 3), rect(85, 19, 10, 43, 'pipe-line smoke', 3), rect(41, 38, 47, 30, 'body', 7), rect(47, 43, 35, 17, 'heat-window flicker', 5), ellipse(64, 37, 36, 10, 'white'), ellipse(64, 36, 24, 6, 'heat flicker'), pathFill('M56 58 C58 50 62 48 64 41 C67 48 72 51 72 58 C72 64 56 64 56 58Z', 'flame flicker'), rect(49, 68, 31, 7, 'body-dark', 4), pathLine('M50 70 C58 74 70 74 78 70', 'pour glow'));
    case 'crusher': return join(polygon('31 23 62 23 56 42 37 42', 'body'), rect(32, 52, 30, 13, 'body-dark', 4), circle(61, 51, 16, 'gear spin-slow'), circle(82, 46, 13, 'gear spin-reverse'), circle(61, 51, 4, 'panel'), circle(82, 46, 3, 'panel'), pathFill('M24 58 L46 58 L39 67 L19 67Z', 'chute'), polygon('91 58 100 61 94 67 85 64', 'ore'));
    case 'gantry': return join(line(34, 25, 34, 68, 'strut'), line(94, 25, 94, 68, 'strut'), rect(31, 22, 66, 8, 'panel', 3), rect(52, 34, 24, 18, 'accent slide', 5), line(64, 52, 64, 61, 'accent-line'), rect(39, 62, 50, 8, 'body-dark', 4), polygon('51 54 63 49 76 54 64 60', 'white pulse'));
    case 'spin_drum': return join(ellipse(64, 29, 31, 10, 'white'), rect(36, 29, 56, 36, 'body', 12), ellipse(64, 65, 48, 10, 'body-dark'), ellipse(64, 42, 40, 7, 'glass pulse'), ellipse(64, 55, 38, 6, 'accent pulse'), circle(64, 20, 6, 'light pulse'));
    case 'column': return join(rect(51, 18, 26, 52, 'body', 8), ellipse(64, 18, 24, 7, 'white'), ellipse(64, 70, 24, 7, 'body-dark'), rect(49, 29, 30, 4, 'accent', 2), rect(49, 42, 30, 4, 'accent', 2), rect(49, 55, 30, 4, 'accent', 2), pathLine('M77 36 C89 36 94 40 94 48 L94 53', 'pipe-line'), ellipse(96, 57, 5, 8, 'fluid drip'), rect(40, 68, 48, 6, 'body-dark', 4));
    case 'mold_press': return join(line(41, 25, 41, 69, 'strut'), line(87, 25, 87, 69, 'strut'), rect(36, 22, 56, 8, 'panel', 3), rect(50, 31, 28, 18, 'panel press-pulse', 5), rect(33, 56, 62, 16, 'body', 6), rect(43, 60, 42, 7, 'accent slide', 4), pathLine('M80 39 C91 39 96 43 96 50', 'fluid-line'), circle(96, 51, 5, 'fluid'));
    case 'vat': return join(rect(40, 24, 42, 43, 'body', 12), rect(46, 34, 30, 24, 'glass'), circle(55, 49, 4, 'fluid bubble-a'), circle(68, 42, 3, 'fluid bubble-b'), pathLine('M82 39 L101 39 C105 39 105 47 101 47 L82 47', 'pipe-line'), circle(102, 43, 7, 'heat pulse'), rect(34, 65, 58, 7, 'body-dark', 4));
    case 'bender': return join(line(40, 25, 40, 70, 'strut'), line(88, 25, 88, 70, 'strut'), rect(36, 22, 56, 8, 'panel', 3), rect(55, 30, 18, 30, 'panel press-pulse', 4), rect(45, 57, 38, 7, 'white', 3), pathFill('M36 61 L53 61 L62 53 L72 61 L91 61 L91 67 L74 67 L63 59 L55 67 L36 67Z', 'accent bend'), rect(33, 69, 62, 8, 'body-dark', 4), circle(34, 38, 5, 'fluid pulse'), circle(94, 38, 5, 'fluid pulse'));
    case 'rollers': return join(rect(33, 23, 62, 7, 'panel', 3), circle(47, 40, 10, 'roller spin'), circle(81, 40, 10, 'roller spin-reverse'), rect(29, 49, 70, 6, 'light feed', 3), circle(47, 64, 10, 'roller spin-reverse'), circle(81, 64, 10, 'roller spin'), rect(33, 72, 62, 7, 'panel', 3));
    case 'washer': return join(rect(30, 50, 68, 21, 'body', 7), ellipse(64, 49, 44, 9, 'fluid slosh'), pathLine('M48 44 C44 36 47 30 53 25', 'spray spray-a'), pathLine('M69 44 C66 34 70 27 78 22', 'spray spray-b'), circle(51, 25, 2, 'fluid spray-a'), circle(78, 22, 2, 'fluid spray-b'), polygon('84 54 96 58 88 64 78 61', 'ore'), circle(40, 57, 5, 'gear spin-slow'));
    case 'drill': return join(line(43, 25, 43, 67, 'strut'), line(85, 25, 85, 67, 'strut'), rect(53, 20, 22, 14, 'white', 5), circle(64, 38, 12, 'wheel spin-slow'), polygon('54 47 74 47 66 73 62 73', 'body'), line(58, 55, 70, 55, 'accent-line'), line(56, 63, 67, 63, 'accent-line'), polygon('34 68 45 65 50 72 39 76', 'ore chip-a'), polygon('79 69 92 65 98 72 86 77', 'ore chip-b'), rect(35, 64, 58, 7, 'body-dark', 4));
    case 'excavator': return join(rect(27, 62, 64, 14, 'track', 7), circle(43, 69, 3, 'panel'), circle(59, 69, 3, 'panel'), circle(75, 69, 3, 'panel'), rect(34, 41, 31, 24, 'body', 7), rect(41, 48, 12, 8, 'glass', 2), circle(63, 48, 4, 'panel'), line(62, 47, 90, 33, 'boom dig'), line(90, 33, 106, 49, 'boom dig'), pathFill('M98 48 L116 53 L109 68 L91 61 L96 55Z', 'bucket'), polygon('88 70 99 66 108 72 94 78', 'ore'), polygon('102 66 114 62 119 69 106 74', 'ore'));
    case 'pumpjack': return join(rect(51, 50, 18, 22, 'body', 5), line(43, 68, 58, 37, 'strut'), line(77, 68, 62, 37, 'strut'), circle(60, 36, 6, 'accent'), pathLine('M28 32 L86 29 L98 36', 'pump-beam nod'), circle(30, 32, 9, 'body-dark'), pathFill('M88 30 L103 38 L88 45Z', 'panel nod'), line(92, 42, 92, 68, 'pipe-line'), pathLine('M69 62 C80 61 87 64 92 70', 'fluid-line'), ellipse(97, 67, 7, 10, 'fluid drip'));
    case 'hex_core': return join(pathFill('M64 21 L91 36 L91 62 L64 77 L37 62 L37 36Z', 'network-shell'), polygon('64 30 80 39 80 57 64 66 48 57 48 39', 'core pulse'), line(48, 39, 29, 31, 'accent-link pulse'), line(80, 39, 99, 31, 'accent-link pulse'), line(64, 66, 64, 83, 'accent-link pulse'), circle(29, 31, 4, 'accent'), circle(99, 31, 4, 'accent'), circle(64, 83, 4, 'accent'));
    case 'router': return join(rect(42, 28, 44, 39, 'body', 9), rect(49, 36, 30, 15, 'glass pulse', 4), line(64, 28, 64, 15, 'antenna'), circle(64, 14, 4, 'accent pulse'), pathLine('M43 45 C26 37 26 60 43 53', 'accent-link pulse'), pathLine('M85 45 C102 37 102 60 85 53', 'accent-link pulse'), circle(32, 49, 4, 'accent'), circle(96, 49, 4, 'accent'), rect(37, 66, 54, 8, 'body-dark', 4));
    case 'cell_rack': return join(rect(35, 23, 58, 47, 'body', 9), rect(43, 32, 42, 7, 'accent charge', 3), rect(43, 44, 42, 7, 'accent charge delay-a', 3), rect(43, 56, 42, 7, 'accent charge delay-b', 3), line(35, 29, 27, 22, 'accent-link pulse'), line(93, 29, 101, 22, 'accent-link pulse'), circle(27, 22, 3, 'accent'), circle(101, 22, 3, 'accent'));
    case 'drawers': return join(rect(36, 28, 56, 42, 'body', 7), rect(43, 35, 42, 8, 'drawer', 3), rect(43, 47, 42, 8, 'drawer', 3), rect(43, 59, 42, 8, 'drawer', 3), rect(59, 38, 10, 2, 'panel', 1), rect(59, 50, 10, 2, 'panel', 1), rect(59, 62, 10, 2, 'panel', 1), rect(28, 55, 16, 13, 'body-dark', 3));
    case 'tank': return join(ellipse(64, 27, 27, 12, 'white'), rect(37, 27, 54, 41, 'body', 12), ellipse(64, 68, 48, 9, 'body'), rect(46, 65, 36, 6, 'body-dark', 3), circle(64, 43, 11, 'gauge pulse'), pathLine('M61 43 L68 39', 'needle'), circle(93, 54, 8, 'valve spin-slow'), pathLine('M91 54 L105 54', 'pipe-line'), ellipse(105, 60, 6, 9, 'fluid drip'));
    case 'batteries': return join(rect(40, 29, 20, 40, 'body charge', 5), rect(68, 29, 20, 40, 'body charge delay-a', 5), rect(45, 24, 10, 6, 'terminal', 2), rect(73, 24, 10, 6, 'terminal', 2), rect(44, 39, 12, 18, 'accent charge', 3), rect(72, 39, 12, 18, 'accent charge delay-b', 3), polygon('64 15 72 32 66 32 72 48 55 27 62 28', 'spark zap'), rect(34, 69, 60, 7, 'panel', 3));
    case 'turbine': return join(rect(35, 37, 45, 31, 'body', 9), circle(57, 52, 17, 'wheel spin-fast'), pathFill('M57 35 L63 52 L57 69 L51 52Z', 'fan spin-fast'), pathFill('M40 52 L57 46 L74 52 L57 58Z', 'fan spin-fast'), rect(82, 20, 12, 42, 'pipe-line smoke', 4), circle(88, 12, 6, 'smoke-puff puff-a'), circle(94, 4, 8, 'smoke-puff puff-b'), rect(31, 66, 61, 8, 'body-dark', 4));
  }
}

function rect(x: number, y: number, width: number, height: number, className: string, radius = 0): string { return `<rect class="${className}" x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}"></rect>`; }
function circle(cx: number, cy: number, radius: number, className: string): string { return `<circle class="${className}" cx="${cx}" cy="${cy}" r="${radius}"></circle>`; }
function ellipse(cx: number, cy: number, rx: number, ry: number, className: string): string { return `<ellipse class="${className}" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"></ellipse>`; }
function line(x1: number, y1: number, x2: number, y2: number, className: string): string { return `<line class="${className}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"></line>`; }
function pathLine(d: string, className: string): string { return `<path class="${className}" d="${d}"></path>`; }
function pathFill(d: string, className: string): string { return `<path class="${className}" d="${d}"></path>`; }
function polygon(points: string, className: string): string { return `<polygon class="${className}" points="${points}"></polygon>`; }
function join(...parts: string[]): string { return parts.join('\n'); }
function indent(value: string, spaces: number): string { const prefix = ' '.repeat(spaces); return value.split('\n').map((line) => `${prefix}${line}`).join('\n'); }
function escapeXml(value: string): string { return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }

export const MACHINE_ART_CSS = `.dev-machine-svg { --accent: #25c7dc; --accent-deep: #087b8b; --body: #ded2bf; --body-2: #9d9080; --edge: #292622; --panel: #232629; --glass: #a7edf5; --light: #fff1bf; overflow: visible; filter: drop-shadow(0 9px 8px rgba(45, 32, 22, 0.18)); }
.family-processing, .family-extraction, .family-fluid, .family-logistics { --accent: #25c7dc; --accent-deep: #087b8b; --glass: #a7edf5; }
.family-network { --accent: #a768ff; --accent-deep: #56308f; --glass: #d4b8ff; }
.family-power { --accent: #ff9c32; --accent-deep: #9e531f; --glass: #ffd68f; }
.style-open_frame { --body: #d8ddd0; --body-2: #899580; --edge: #384139; --panel: #56615b; }
.style-foundry_pod { --body: #cfc3ac; --body-2: #8b7562; --edge: #3c302b; --panel: #2a2726; --accent: #ef8a3a; --accent-deep: #884221; }
.style-timber_shop { --body: #e2c99a; --body-2: #a87848; --edge: #5f3f27; --panel: #493629; --accent: #4fc7d7; --accent-deep: #247985; }
.style-glass_lab { --body: #dce9e5; --body-2: #8fb8b7; --edge: #476a70; --panel: #285060; --glass: #c8fbff; }
.style-stoneware { --body: #cbc5ae; --body-2: #817b69; --edge: #4d473c; --panel: #3f3b33; --accent: #74c9b1; --accent-deep: #3b7d70; }
.style-rail_yard { --body: #d7d1bd; --body-2: #8c928a; --edge: #30353a; --panel: #22282e; --accent: #e3a85a; --accent-deep: #91592b; }
.style-circuit_garden { --body: #d9eed4; --body-2: #78a982; --edge: #245441; --panel: #173b35; --accent: #76ead7; --accent-deep: #218b80; }
.style-soft_clay { --body: #e4c18f; --body-2: #b37d54; --edge: #6c4933; --panel: #4d3b31; --accent: #5dcbd8; --accent-deep: #2b7782; }
.style-monolith { --body: #343840; --body-2: #1b2028; --edge: #0d1117; --panel: #10141a; --accent: #b785ef; --accent-deep: #5b348f; --glass: #d4b8ff; }
.dev-machine-svg * { vector-effect: non-scaling-stroke; }
.machine-shadow { fill: #05070a; opacity: 0.24; transform-box: fill-box; transform-origin: center; }
.dev-machine-svg.state-paused .machine-rig { transform: translateY(1px); }
.state-indicator circle { fill: #2f3845; stroke: #fffaf2; stroke-width: 2; }
.state-indicator rect { fill: #fffaf2; stroke: none; }
.plinth-left { fill: #17191b; stroke: #0e1011; stroke-width: 2; }
.plinth-right { fill: #0f1112; stroke: #0e1011; stroke-width: 2; }
.plinth-top { fill: #2d3033; stroke: #101214; stroke-width: 2; }
.plinth-trim { fill: none; stroke: var(--accent); stroke-linecap: round; stroke-linejoin: round; stroke-width: 4.5; filter: drop-shadow(0 0 4px color-mix(in srgb, var(--accent), transparent 38%)); }
.plinth-port { fill: #0e1011; stroke: rgba(255, 255, 255, 0.18); stroke-width: 1; }
.base-slab { fill: var(--body-2); stroke: var(--edge); stroke-width: 2.2; stroke-linejoin: round; }
.base-rail, .rail { fill: none; stroke: var(--panel); stroke-width: 5; stroke-linecap: round; stroke-linejoin: round; }
.base-rail-front, .base-seam, .wood-line, .stone-crack, .circuit-line, .clay-highlight { fill: none; stroke: var(--accent); stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; opacity: .82; }
.base-bolt, .circuit-node { fill: var(--accent); stroke: var(--accent-deep); stroke-width: 1.5; }
.hot { stroke: #ff9c32; filter: drop-shadow(0 0 6px rgba(255, 136, 45, .6)); }
.base-glass .base-slab { fill: rgba(184, 244, 255, .25); stroke: #7ad9e8; }
.base-glass .base-seam { stroke: #b8f4ff; }
.base-stone .base-slab { fill: #8d8775; }
.base-clay .base-slab { fill: #b8875f; stroke: #6c4933; }
.base-monolith .base-slab { fill: #2b3038; stroke: #0d1117; }
.monolith-face { fill: #171c23; stroke: #0d1117; stroke-width: 1.6; }
.monolith-face.right { fill: #10151c; }
.rail-sleeper { fill: none; stroke: #5f4b3a; stroke-width: 7; stroke-linecap: round; }
.body { fill: var(--body); stroke: var(--edge); stroke-width: 2; }
.white { fill: #f2eadf; stroke: var(--edge); stroke-width: 2; }
.body-dark { fill: #393633; stroke: #151719; stroke-width: 2; }
.panel, .terminal { fill: var(--panel); stroke: #111315; stroke-width: 2; }
.drawer { fill: #c9b9a4; stroke: var(--edge); stroke-width: 1.8; }
.track { fill: #2b2d2f; stroke: #111315; stroke-width: 2; }
.bucket { fill: var(--body-2); stroke: var(--edge); stroke-width: 2; }
.network-shell { fill: rgba(45, 48, 51, 0.86); stroke: var(--accent-deep); stroke-width: 2; }
.ore { fill: #4a4039; stroke: #201b17; stroke-width: 1.8; }
.chute { fill: #3a3d40; stroke: #151719; stroke-width: 1.8; }
.glass { fill: var(--glass); stroke: var(--accent-deep); stroke-width: 1.8; opacity: 0.82; }
.accent, .core, .gauge { fill: var(--accent); stroke: var(--accent-deep); stroke-width: 1.7; filter: drop-shadow(0 0 5px color-mix(in srgb, var(--accent), transparent 36%)); }
.light { fill: var(--light); stroke: #c98824; stroke-width: 1.5; }
.heat, .flame, .heat-window { fill: #ff9c32; stroke: #9e531f; stroke-width: 1.5; filter: drop-shadow(0 0 7px rgba(255, 136, 45, 0.58)); }
.fluid { fill: #62d5e8; stroke: #229eb4; stroke-width: 1.5; filter: drop-shadow(0 0 5px rgba(98, 213, 232, 0.34)); }
.wheel, .gear, .roller, .valve { fill: #d9cbb6; stroke: var(--panel); stroke-width: 4; }
.gear { stroke-dasharray: 5 3; }
.fan, .drill-bit, .spark { fill: var(--accent); stroke: var(--accent-deep); stroke-width: 1.8; }
.smoke-puff { fill: rgba(214, 224, 229, 0.72); stroke: rgba(116, 128, 134, 0.54); stroke-width: 1; }
.strut, .pipe-line, .fluid-line, .accent-line, .accent-link, .antenna, .boom, .pump-beam, .crank, .needle, .spray, .pour { fill: none; stroke-linecap: round; stroke-linejoin: round; }
.strut, .pipe-line, .antenna, .boom, .pump-beam, .crank { stroke: var(--panel); stroke-width: 5; }
.fluid-line, .accent-line, .accent-link { stroke: var(--accent); stroke-width: 4; filter: drop-shadow(0 0 4px color-mix(in srgb, var(--accent), transparent 34%)); }
.spray { stroke: #b8f4ff; stroke-width: 3; opacity: 0.78; }
.pour { stroke: #ff9c32; stroke-width: 5; filter: drop-shadow(0 0 6px rgba(255, 136, 45, 0.56)); }
.needle { stroke: #151719; stroke-width: 2; }
.spin, .spin-slow, .spin-fast, .spin-reverse, .drill-spin, .pulse, .flicker, .glow, .press-pulse, .slide, .bend, .feed, .slosh, .dig, .nod, .drip, .charge, .zap, .puff-a, .puff-b, .bubble-a, .bubble-b, .spray-a, .spray-b, .chip-a, .chip-b, .orbit-a, .orbit-b { transform-box: fill-box; transform-origin: center; }
.dev-machine-svg.state-working .spin { animation: dev-rotor-spin 1.2s linear infinite; }
.dev-machine-svg.state-working .spin-slow { animation: dev-rotor-spin 2s linear infinite; }
.dev-machine-svg.state-working .spin-fast { animation: dev-rotor-spin 0.7s linear infinite; }
.dev-machine-svg.state-working .spin-reverse { animation: dev-rotor-spin 1.1s linear infinite reverse; }
.dev-machine-svg.state-working .crank.spin-slow { transform-box: view-box; transform-origin: 85px 51px; }
.dev-machine-svg.state-working .fan.spin-fast { transform-box: view-box; transform-origin: 57px 52px; }
.dev-machine-svg.state-working .pulse { animation: dev-light-pulse 1.2s ease-in-out infinite; }
.dev-machine-svg.state-working .flicker { animation: dev-flicker 0.45s ease-in-out infinite; }
.dev-machine-svg.state-working .glow { animation: dev-glow 1s ease-in-out infinite; }
.dev-machine-svg.state-working .press-pulse { animation: dev-press 1.35s ease-in-out infinite; }
.dev-machine-svg.state-working .slide { animation: dev-slide 1.8s ease-in-out infinite; }
.dev-machine-svg.state-working .bend { animation: dev-bend 1.4s ease-in-out infinite; }
.dev-machine-svg.state-working .feed { animation: dev-feed 1.2s linear infinite; }
.dev-machine-svg.state-working .slosh { animation: dev-slosh 1.4s ease-in-out infinite; }
.dev-machine-svg.state-working .dig { animation: dev-dig 1.7s ease-in-out infinite; }
.dev-machine-svg.state-working .nod { animation: dev-nod 1.4s ease-in-out infinite; }
.dev-machine-svg.state-working .drip { animation: dev-drip 1.3s ease-in infinite; }
.dev-machine-svg.state-working .charge { animation: dev-charge 1.5s ease-in-out infinite; }
.dev-machine-svg.state-working .zap { animation: dev-zap 0.9s ease-in-out infinite; }
.dev-machine-svg.state-working .puff-a { animation: dev-smoke 1.55s ease-out infinite; }
.dev-machine-svg.state-working .puff-b { animation: dev-smoke 1.55s ease-out infinite 0.55s; }
.dev-machine-svg.state-working .bubble-a { animation: dev-bubble 1.6s ease-in-out infinite; }
.dev-machine-svg.state-working .bubble-b { animation: dev-bubble 1.9s ease-in-out infinite 0.35s; }
.dev-machine-svg.state-working .spray-a { animation: dev-spray 1.2s ease-out infinite; }
.dev-machine-svg.state-working .spray-b { animation: dev-spray 1.45s ease-out infinite 0.22s; }
.dev-machine-svg.state-working .chip-a { animation: dev-chip 1.1s ease-out infinite; }
.dev-machine-svg.state-working .chip-b { animation: dev-chip 1.25s ease-out infinite 0.24s; }
@keyframes dev-rotor-spin { to { transform: rotate(360deg); } }
@keyframes dev-light-pulse { 0%, 100% { opacity: 0.55; transform: scale(0.9); } 50% { opacity: 1; transform: scale(1.08); } }
@keyframes dev-flicker { 0%, 100% { transform: scaleY(0.86); } 50% { transform: scaleY(1.12); } }
@keyframes dev-glow { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
@keyframes dev-press { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(9px); } }
@keyframes dev-slide { 0%, 100% { transform: translateX(-8px); } 50% { transform: translateX(8px); } }
@keyframes dev-bend { 0%, 100% { transform: skewX(-14deg); } 50% { transform: skewX(14deg); } }
@keyframes dev-feed { from { transform: translateX(-12px); } to { transform: translateX(12px); } }
@keyframes dev-slosh { 0%, 100% { transform: rotate(-3deg); } 50% { transform: rotate(3deg); } }
@keyframes dev-chip { 0% { transform: translateY(0); opacity: 0; } 40% { opacity: 1; } 100% { transform: translateY(-18px); opacity: 0; } }
@keyframes dev-dig { 0%, 100% { transform: rotate(-17deg); } 50% { transform: rotate(18deg); } }
@keyframes dev-nod { 0%, 100% { transform: rotate(-9deg); } 50% { transform: rotate(11deg); } }
@keyframes dev-drip { 0% { transform: translateY(-4px); opacity: 0; } 35% { opacity: 1; } 100% { transform: translateY(18px); opacity: 0; } }
@keyframes dev-charge { 0%, 100% { opacity: 0.38; } 50% { opacity: 1; } }
@keyframes dev-zap { 0%, 100% { opacity: 0.28; transform: scale(0.86); } 50% { opacity: 1; transform: scale(1.1); } }
@keyframes dev-smoke { 0% { transform: translateY(7px) scale(0.55); opacity: 0; } 30% { opacity: 0.58; } 100% { transform: translateY(-18px) scale(1.3); opacity: 0; } }
@keyframes dev-bubble { 0%, 100% { transform: translateY(7px) scale(0.72); opacity: 0.35; } 50% { transform: translateY(-8px) scale(1); opacity: 0.9; } }
@keyframes dev-spray { 0% { transform: translateY(12px) scaleY(0.45); opacity: 0; } 40% { opacity: 0.8; } 100% { transform: translateY(-12px) scaleY(1); opacity: 0; } }`;
