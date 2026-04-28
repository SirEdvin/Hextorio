import Phaser from 'phaser';
import './styles.css';
import { DEFAULT_WORLD_SEED, MACHINES, type MachineDef, type MachineId } from './game/data';
import { GameScene } from './game/scenes/GameScene';

const PLAYER_NAME_STORAGE_KEY = 'hextorio:player-name';
const GAME_SAVE_STORAGE_KEY = 'hextorio:save:v1';
const LAUNCH_MODE_STORAGE_KEY = 'hextorio:launch-mode';
const NEW_GAME_SETTINGS_STORAGE_KEY = 'hextorio:new-game-settings';

type MenuPanel = 'home' | 'developer';

interface MachineDesignStudy {
  machineId: MachineId;
  concept: string;
  summary: string;
  parts: string;
}

type SketchShape = 'box' | 'pill' | 'disc' | 'ring' | 'beam' | 'tri' | 'hex' | 'diamond' | 'drop' | 'spark' | 'arc' | 'window';
type SketchTone = 'body' | 'body2' | 'panel' | 'accent' | 'light' | 'glass' | 'dark' | 'water' | 'smoke';

let game: Phaser.Game | null = null;

renderMainMenu('home');

window.addEventListener('beforeunload', () => {
  game?.destroy(true);
});

function renderMainMenu(panel: MenuPanel): void {
  const menu = document.getElementById('main-menu');
  if (!menu) throw new Error('Missing #main-menu element.');

  const savedName = localStorage.getItem(PLAYER_NAME_STORAGE_KEY) ?? '';
  const hasSave = Boolean(localStorage.getItem(GAME_SAVE_STORAGE_KEY));
  const homePanel = panel === 'home' ? renderHomePanel(savedName, hasSave) : '';
  const developerPanel = panel === 'developer' ? renderDeveloperPanel() : '';
  menu.innerHTML = `
    <section class="main-menu-card">
      <nav class="menu-nav" aria-label="Menu sections">
        <button class="menu-nav-button ${panel === 'home' ? 'active' : ''}" data-menu-panel="home" type="button">Play</button>
        <button class="menu-nav-button ${panel === 'developer' ? 'active' : ''}" data-menu-panel="developer" type="button">Development</button>
      </nav>
      ${homePanel}${developerPanel}
    </section>
  `;

  const nameInput = menu.querySelector<HTMLInputElement>('[data-player-name]');
  nameInput?.addEventListener('input', () => savePlayerName(nameInput.value));
  menu.querySelector<HTMLButtonElement>('[data-start-game]')?.addEventListener('click', () => {
    const seedInput = menu.querySelector<HTMLInputElement>('[data-world-seed]');
    const includeTestLoadout = menu.querySelector<HTMLInputElement>('[data-test-loadout]')?.checked ?? false;
    launchGame('new', nameInput?.value ?? '', { seed: seedInput?.value ?? DEFAULT_WORLD_SEED, includeTestLoadout });
  });
  menu.querySelector<HTMLButtonElement>('[data-load-game]')?.addEventListener('click', () => launchGame('load', nameInput?.value ?? ''));
  menu.querySelectorAll<HTMLButtonElement>('[data-menu-panel]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextPanel = button.dataset.menuPanel === 'developer' ? 'developer' : 'home';
      renderMainMenu(nextPanel);
    });
  });
}

function renderHomePanel(savedName: string, hasSave: boolean): string {
  return `
    <div class="menu-brand-mark" aria-hidden="true"></div>
    <p class="menu-kicker">Hextorio 0.1.0</p>
    <h1>Build The First Mesh</h1>
    <p class="menu-copy">Mine deposits, wake your controller storage, and bootstrap a small factory on the hex frontier.</p>
    <label class="menu-name-field">
      <span>Engineer name</span>
      <input data-player-name type="text" maxlength="28" value="${escapeHtml(savedName)}" placeholder="Enter your name" autocomplete="nickname" />
    </label>
    <section class="new-game-options" aria-label="New game settings">
      <div class="menu-section-title"><span>New Game Settings</span><em>used by Start Game</em></div>
      <label class="menu-name-field compact">
        <span>World seed</span>
        <input data-world-seed type="text" maxlength="48" value="${escapeHtml(DEFAULT_WORLD_SEED)}" placeholder="World seed" />
      </label>
      <label class="menu-check-field">
        <input data-test-loadout type="checkbox" />
        <span><b>Include test loadout</b><em>Starts with prototype machines, hatches, cables, and pipes for fast sandbox testing.</em></span>
      </label>
    </section>
    <div class="menu-actions">
      <button class="menu-button primary" data-start-game type="button">Start Game</button>
      <button class="menu-button" data-load-game type="button" ${hasSave ? '' : 'disabled'}>Load Game</button>
    </div>
    <p class="menu-save-note">${hasSave ? 'Saved game found on this browser.' : 'No saved game found yet.'}</p>
  `;
}

function renderDeveloperPanel(): string {
  const cards = SELECTED_MACHINE_DESIGNS
    .map((study, index) => renderSelectedMachineDesign(study, index))
    .join('');

  return `
    <div class="developer-menu">
      <p class="menu-kicker">Development Lab</p>
      <h1>Selected Machine Design Direction</h1>
      <p class="menu-copy">A cleaned-up catalog of the chosen machine concepts. Each design keeps a shared warm plinth, one family-colored accent, and a clear functional silhouette that can translate into 128x128 Phaser sprites.</p>
      <section class="dev-design-principles" aria-label="Machine design principles">
        <article><b>Functional first</b><span>Every icon shows the part that explains what the machine does.</span></article>
        <article><b>Shared footprint</b><span>All machines sit on the same compact base so they read consistently on hex tiles.</span></article>
        <article><b>Readable accents</b><span>Motion, heat, fluid, storage, and network cues use small bright details instead of full palette swaps.</span></article>
      </section>
      <section class="dev-selected-machine-grid" aria-label="Selected machine designs">
        ${cards}
      </section>
    </div>
  `;
}

function renderSelectedMachineDesign(study: MachineDesignStudy, index: number): string {
  const machine = MACHINES[study.machineId];
  const delay = (index * 0.04).toFixed(2);
  return `
    <article class="dev-selected-machine-card family-${machine.family}" style="--delay:${delay}s">
      <div class="dev-machine-stage">
        <div class="dev-machine-shadow"></div>
        ${renderDeveloperMachine(machine, study)}
      </div>
      <div class="dev-selected-machine-copy">
        <span>${escapeHtml(machine.family)}</span>
        <h2>${escapeHtml(machine.name)}</h2>
        <b>${escapeHtml(study.concept)}</b>
        <p>${escapeHtml(study.summary)}</p>
      </div>
    </article>
  `;
}

function renderDeveloperMachine(machine: MachineDef, study: MachineDesignStudy): string {
  return `
    <div class="dev-machine-sculpture sketch-machine family-${machine.family} machine-${machine.id}">
      <i class="dev-plinth"></i>
      ${study.parts}
    </div>
  `;
}

const SELECTED_MACHINE_DESIGNS: MachineDesignStudy[] = [
  d('manual_generator', 'Hand Crank Dynamo', 'A starter generator with an attached crank, flywheel, and output bulb, so manual power reads instantly.', handCrankDynamoParts()),
  d('smelter', 'Brick Furnace', 'A squat refractory furnace with chimney, firebox, and molten pour line to clearly signal heat processing.', classicMachineParts('smelter')),
  d('macerator', 'Twin Gear Crusher', 'A hopper-fed crusher where paired gears and an output chute make ore grinding explicit.', classicMachineParts('macerator')),
  d('assembler', 'Gantry Printer', 'A two-post gantry with a sliding head over a work plate, representing precise automated assembly.', gantryPrinterParts()),
  d('centrifuge', 'Vertical Spin Drum', 'A central rotor with horizontal bands and a glowing cap, communicating high-speed separation.', classicMachineParts('centrifuge')),
  d('distiller', 'Plate Column', 'A tall tray column with repeated internal plates and a side outlet, matching distillation as staged separation.', plateColumnParts()),
  d('solidifier', 'Mold Press', 'A press head over a mold tray with a cooling accent, showing liquid material being cast into sheets.', classicMachineParts('solidifier')),
  d('reactor', 'Bubble Vat', 'A sealed tank with bubbles and side piping, making chemical mixing and reaction activity legible.', classicMachineParts('reactor')),
  d('bender', 'Hydraulic Press', 'A vertical ram pushing into an anvil with a bent sheet, the most direct read for plate bending.', classicMachineParts('bender')),
  d('rolling', 'Four-High Stand', 'Four stacked rollers around a passing sheet, making pressure rolling more distinct than the bender.', fourHighStandParts()),
  d('orewasher', 'Rinse Basin', 'An open basin with water, spray, and small gears, clearly presenting ore cleaning with fluid input.', classicMachineParts('orewasher')),
  d('drill', 'Derrick Drill', 'A mast and pointed bit over ore chips, keeping extraction readable even at small sprite sizes.', classicMachineParts('drill')),
  d('excavator', 'Tracked Bucket Arm', 'A crawler base, boom, cab, and bucket provide a strong large-scale digging silhouette.', classicMachineParts('excavator')),
  d('pump', 'Pumpjack', 'A grounded A-frame, rocking beam, wellhead, and connected outlet make fluid extraction visually unambiguous.', pumpjackParts()),
  d('controller', 'Hex Core Controller', 'A glowing central hex core with network links, establishing it as the brain of the mesh.', classicMachineParts('controller')),
  d('netcap', 'Data Cell Rack', 'A vertical rack of charged bars reads as added network capacity and stored channel infrastructure.', classicMachineParts('netcap')),
  d('storage', 'Drawer Cabinet', 'A labeled drawer cabinet communicates organized item storage better than a loose crate pile.', drawerCabinetParts()),
  d('storage_tank', 'Round Gauge Tank', 'A rounded tank with gauge, valve, and pipe details communicates fluid storage at a glance.', classicMachineParts('storage_tank')),
  d('battery_buffer', 'Twin Battery Cells', 'Paired charge cells, terminals, and a spark make buffered electrical energy explicit.', classicMachineParts('battery_buffer')),
  d('turbine', 'Steam Rotor', 'A rotor body, steam pipe, and smoke puffs make steam-to-power conversion readable.', classicMachineParts('turbine')),
];

function d(machineId: MachineId, concept: string, summary: string, parts: string): MachineDesignStudy {
  return { machineId, concept, summary, parts };
}

function handCrankDynamoParts(): string {
  return [
    sp('box', 28, 32, 44, 31, 'body'),
    sp('disc', 38, 42, 10, 10, 'light', 'pulse'),
    sp('ring', 59, 31, 31, 31, 'panel', 'spin-slow', '--bw:7px;'),
    sp('disc', 69, 41, 13, 13, 'body2'),
    sp('beam', 72, 39, 24, 5, 'panel', '', '--rot:-8deg;--origin:left center;'),
    sp('disc', 94, 33, 8, 8, 'accent'),
    sp('pill', 27, 63, 62, 9, 'body2'),
  ].join('');
}

function gantryPrinterParts(): string {
  return [
    sp('beam', 26, 22, 64, 6, 'panel'),
    sp('beam', 30, 22, 6, 42, 'panel'),
    sp('beam', 84, 22, 6, 42, 'panel'),
    sp('box', 49, 31, 20, 18, 'accent', 'slide'),
    sp('beam', 42, 53, 34, 5, 'light', 'pulse'),
    sp('pill', 34, 62, 50, 8, 'body2'),
  ].join('');
}

function pumpjackParts(): string {
  return [
    sp('pill', 26, 66, 65, 8, 'body2'),
    sp('box', 51, 46, 15, 23, 'body'),
    sp('beam', 39, 40, 5, 30, 'panel', '', '--rot:20deg;--origin:bottom center;'),
    sp('beam', 68, 40, 5, 30, 'panel', '', '--rot:-20deg;--origin:bottom center;'),
    sp('disc', 53, 36, 11, 11, 'accent'),
    sp('beam', 24, 27, 62, 7, 'panel', 'nod', '--origin:31px center;'),
    sp('disc', 28, 25, 12, 12, 'body2'),
    sp('tri', 76, 22, 18, 18, 'panel', '', '--rot:90deg;'),
    sp('beam', 72, 35, 4, 31, 'panel'),
    sp('beam', 64, 56, 27, 6, 'water'),
    sp('drop', 88, 59, 8, 12, 'water', 'drip'),
  ].join('');
}

function plateColumnParts(): string {
  return [
    sp('box', 45, 12, 27, 56, 'body'),
    sp('beam', 38, 24, 42, 4, 'accent'),
    sp('beam', 38, 38, 42, 4, 'accent'),
    sp('beam', 38, 52, 42, 4, 'accent'),
    sp('beam', 72, 36, 24, 6, 'panel'),
    sp('drop', 94, 42, 8, 12, 'water', 'drip'),
    sp('pill', 31, 68, 57, 7, 'body2'),
  ].join('');
}

function fourHighStandParts(): string {
  return [
    sp('pill', 28, 18, 60, 10, 'panel'),
    sp('pill', 30, 32, 56, 9, 'accent'),
    sp('beam', 18, 43, 82, 5, 'light', 'feed'),
    sp('pill', 30, 49, 56, 9, 'accent'),
    sp('pill', 28, 63, 60, 10, 'panel'),
  ].join('');
}

function drawerCabinetParts(): string {
  return [
    sp('box', 31, 24, 54, 45, 'body'),
    sp('beam', 37, 33, 42, 5, 'accent'),
    sp('pill', 51, 36, 14, 3, 'panel'),
    sp('beam', 37, 46, 42, 5, 'accent'),
    sp('pill', 51, 49, 14, 3, 'panel'),
    sp('beam', 37, 59, 42, 5, 'accent'),
    sp('pill', 51, 62, 14, 3, 'panel'),
  ].join('');
}

function sp(shape: SketchShape, x: number, y: number, w: number, h: number, tone: SketchTone = 'body', className = '', extraStyle = ''): string {
  const classes = `part sketch sketch-${shape} tone-${tone}${className ? ` ${className}` : ''}`;
  return `<i class="${classes}" style="--x:${x}px;--y:${y}px;--w:${w}px;--h:${h}px;${extraStyle}"></i>`;
}

function classicMachineParts(machineId: MachineId): string {
  switch (machineId) {
    case 'manual_generator':
      return '<i class="part cabin"></i><i class="part flywheel spin-slow"></i><i class="part crank spin-slow"></i><i class="part bulb pulse"></i>';
    case 'smelter':
      return '<i class="part furnace"></i><i class="part chimney smoke"></i><i class="part flame flicker"></i><i class="part pour glow"></i>';
    case 'macerator':
      return '<i class="part hopper"></i><i class="part gear gear-a spin"></i><i class="part gear gear-b spin-reverse"></i><i class="part chute"></i>';
    case 'assembler':
      return '<i class="part core pulse"></i><i class="part arm arm-left swing"></i><i class="part arm arm-right swing-alt"></i><i class="part table"></i>';
    case 'centrifuge':
      return '<i class="part drum spin-fast"></i><i class="part ring ring-a"></i><i class="part ring ring-b"></i><i class="part cap pulse"></i>';
    case 'distiller':
      return '<i class="part tower"></i><i class="part coil"></i><i class="part pipe"></i><i class="part droplet drip"></i>';
    case 'solidifier':
      return '<i class="part press press-pulse"></i><i class="part mold"></i><i class="part slab slide"></i><i class="part coolant pulse"></i>';
    case 'reactor':
      return '<i class="part tank"></i><i class="part bubble bubble-a"></i><i class="part bubble bubble-b"></i><i class="part side-pipe"></i>';
    case 'bender':
      return '<i class="part press-head press-pulse"></i><i class="part anvil"></i><i class="part bent-sheet bend"></i>';
    case 'rolling':
      return '<i class="part roller roller-top spin"></i><i class="part roller roller-bottom spin-reverse"></i><i class="part sheet feed"></i>';
    case 'orewasher':
      return '<i class="part basin"></i><i class="part water slosh"></i><i class="part spray spray-a"></i><i class="part spray spray-b"></i>';
    case 'drill':
      return '<i class="part mast"></i><i class="part drill-bit drill-spin"></i><i class="part ore-chip chip-a"></i><i class="part ore-chip chip-b"></i>';
    case 'excavator':
      return '<i class="part track"></i><i class="part boom dig"></i><i class="part bucket"></i><i class="part cab"></i>';
    case 'pump':
      return '<i class="part pumpjack nod"></i><i class="part well"></i><i class="part fluid-drop drip"></i><i class="part pipe"></i>';
    case 'controller':
      return '<i class="part hex-core pulse"></i><i class="part link link-a"></i><i class="part link link-b"></i><i class="part link link-c"></i>';
    case 'netctrl':
      return '<i class="part hub pulse"></i><i class="part orbit orbit-a"></i><i class="part orbit orbit-b"></i><i class="part antenna"></i>';
    case 'netcap':
      return '<i class="part rack"></i><i class="part bar bar-a charge"></i><i class="part bar bar-b charge"></i><i class="part bar bar-c charge"></i>';
    case 'storage':
      return '<i class="part crate crate-a"></i><i class="part crate crate-b"></i><i class="part label"></i>';
    case 'storage_tank':
      return '<i class="part tank-round"></i><i class="part gauge pulse"></i><i class="part valve"></i><i class="part pipe"></i>';
    case 'battery_buffer':
      return '<i class="part cell cell-a charge"></i><i class="part cell cell-b charge"></i><i class="part spark zap"></i><i class="part terminal"></i>';
    case 'turbine':
      return '<i class="part turbine spin-fast"></i><i class="part steam-pipe smoke"></i><i class="part smoke-puff puff-a"></i><i class="part smoke-puff puff-b"></i>';
  }

  const exhaustive: never = machineId;
  return exhaustive;
}

function launchGame(mode: 'new' | 'load', rawName: string, settings = { seed: DEFAULT_WORLD_SEED, includeTestLoadout: false }): void {
  savePlayerName(rawName);
  sessionStorage.setItem(LAUNCH_MODE_STORAGE_KEY, mode);
  if (mode === 'new') {
    localStorage.removeItem(GAME_SAVE_STORAGE_KEY);
    sessionStorage.setItem(NEW_GAME_SETTINGS_STORAGE_KEY, JSON.stringify({
      seed: settings.seed.trim() || DEFAULT_WORLD_SEED,
      includeTestLoadout: settings.includeTestLoadout,
    }));
  }

  document.getElementById('main-menu')?.classList.add('hidden');
  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#df9d74',
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: window.innerWidth,
      height: window.innerHeight,
    },
    render: {
      antialias: true,
      pixelArt: false,
    },
    input: {
      activePointers: 3,
    },
    scene: [GameScene],
  });
}

function savePlayerName(rawName: string): void {
  const name = rawName.trim() || 'Engineer';
  localStorage.setItem(PLAYER_NAME_STORAGE_KEY, name);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
