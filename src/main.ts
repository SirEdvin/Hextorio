import Phaser from 'phaser';
import './styles.css';
import { DEFAULT_WORLD_SEED, MACHINES, type MachineDef, type MachineId } from './game/data';
import { GameScene } from './game/scenes/GameScene';

const PLAYER_NAME_STORAGE_KEY = 'hextorio:player-name';
const GAME_SAVE_STORAGE_KEY = 'hextorio:save:v1';
const LAUNCH_MODE_STORAGE_KEY = 'hextorio:launch-mode';
const NEW_GAME_SETTINGS_STORAGE_KEY = 'hextorio:new-game-settings';
const MACHINE_DESIGN_SELECTION_STORAGE_KEY = 'hextorio:machine-design-selection:v1';

type MenuPanel = 'home' | 'developer';
type MachineDesignApproach = 'atelier' | 'modular' | 'blueprint' | 'cutaway' | 'badge';

interface MachineDesignApproachMeta {
  id: MachineDesignApproach;
  title: string;
  short: string;
  description: string;
  tradeoff: string;
}

interface MachineDesignConcept {
  title: string;
  note: string;
  parts: string;
}

type SketchShape = 'box' | 'pill' | 'disc' | 'ring' | 'beam' | 'tri' | 'hex' | 'diamond' | 'drop' | 'spark' | 'arc' | 'window';
type SketchTone = 'body' | 'body2' | 'panel' | 'accent' | 'light' | 'glass' | 'dark' | 'water' | 'smoke';

const MACHINE_DESIGN_APPROACHES: MachineDesignApproachMeta[] = [
  {
    id: 'atelier',
    title: 'Concept A: Literal Workstation',
    short: 'Workstation',
    description: 'A direct, readable machine with its main working mechanism exposed as the silhouette.',
    tradeoff: 'Most literal',
  },
  {
    id: 'modular',
    title: 'Concept B: Alternate Industrial Mechanism',
    short: 'Alt Mechanism',
    description: 'A different real-world mechanism for the same job, not just a new housing or palette.',
    tradeoff: 'Most mechanical',
  },
  {
    id: 'blueprint',
    title: 'Concept C: Inline Process',
    short: 'Inline',
    description: 'A design built around input-to-output flow: belts, pipes, channels, tunnels, or processing paths.',
    tradeoff: 'Best flow read',
  },
  {
    id: 'cutaway',
    title: 'Concept D: Rig Or Toolhead',
    short: 'Rig',
    description: 'A design where a moving arm, head, tower, or fixture creates the identity of the machine.',
    tradeoff: 'Most animated',
  },
  {
    id: 'badge',
    title: 'Concept E: Compact Module',
    short: 'Module',
    description: 'A compact machine idea that compresses the function into a core, die, pod, capsule, or rack.',
    tradeoff: 'Most compact',
  },
];

let game: Phaser.Game | null = null;
let developerMachineSelections: Partial<Record<MachineId, number>> = loadDeveloperMachineSelections();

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
  if (panel === 'developer') bindDeveloperPanel(menu);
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
  const selectionText = developerSelectionText();
  const selectionCount = developerSelectionCount();
  const approachCards = MACHINE_DESIGN_APPROACHES
    .map((approach) => `
      <article class="dev-approach-card approach-${approach.id}">
        <b>${escapeHtml(approach.title)}</b>
        <span>${escapeHtml(approach.tradeoff)}</span>
        <p>${escapeHtml(approach.description)}</p>
      </article>
    `)
    .join('');
  const comparisonHeader = `
    <header class="dev-comparison-header" aria-hidden="true">
      <span class="dev-machine-column-heading">Machine</span>
      ${MACHINE_DESIGN_APPROACHES.map((approach) => `<span>${escapeHtml(approach.short)}</span>`).join('')}
    </header>
  `;
  const rows = Object.values(MACHINES)
    .map((machine, machineIndex) => `
      <article class="dev-comparison-row" data-dev-row="${machine.id}">
        <header class="dev-machine-identity">
          <b>${escapeHtml(machine.name)}</b>
          <span>${escapeHtml(machine.family)}</span>
          <p>${escapeHtml(machine.description)}</p>
        </header>
        ${MACHINE_DESIGN_APPROACHES.map((approach, approachIndex) => renderDeveloperMachineCard(machine, approach, machineIndex, approachIndex)).join('')}
      </article>
    `)
    .join('');

  return `
    <div class="developer-menu">
      <p class="menu-kicker">Development Lab</p>
      <h1>Machine Design Comparison</h1>
      <p class="menu-copy">Five different machine ideas applied to every machine. The columns are broad archetype slots; each card gets its own mechanism, silhouette, and concept label.</p>
      <section class="dev-approach-board" aria-label="Design approach notes">
        ${approachCards}
      </section>
      <section class="dev-selection-panel" aria-label="Selected machine designs">
        <div class="dev-selection-header">
          <div>
            <b>Selected Concepts</b>
            <span data-dev-selection-count>${selectionCount} selected</span>
          </div>
          <div class="dev-selection-actions">
            <button class="menu-button primary" data-dev-copy-selection type="button" ${selectionCount > 0 ? '' : 'disabled'}>Copy selected list</button>
            <button class="menu-button" data-dev-clear-selection type="button" ${selectionCount > 0 ? '' : 'disabled'}>Clear</button>
          </div>
        </div>
        <textarea class="dev-selection-output" data-dev-selection-output readonly rows="4" placeholder="Select machine concepts below to build a copyable list.">${escapeHtml(selectionText)}</textarea>
        <p class="dev-selection-status" data-dev-copy-status>${selectionCount > 0 ? 'Click Copy selected list to copy these names.' : 'Select one concept card per machine you care about.'}</p>
      </section>
      <section class="dev-comparison" aria-label="Machine design comparison">
        ${comparisonHeader}${rows}
      </section>
    </div>
  `;
}

function renderDeveloperMachineCard(machine: MachineDef, approach: MachineDesignApproachMeta, machineIndex: number, approachIndex: number): string {
  const delay = (machineIndex * 0.045 + approachIndex * 0.025).toFixed(2);
  const concept = machineDesignConcept(machine.id, approach.id);
  const selected = developerMachineSelections[machine.id] === approachIndex;
  return `
    <button class="dev-machine-card approach-${approach.id}${selected ? ' selected' : ''}" data-dev-machine-card data-machine-id="${machine.id}" data-concept-index="${approachIndex}" style="--delay:${delay}s" type="button" aria-pressed="${selected}">
      <div class="dev-machine-stage">
        <div class="dev-machine-shadow"></div>
        ${renderDeveloperMachine(machine, approach.id, concept)}
      </div>
      <b>${escapeHtml(concept.title)}</b>
      <span>${escapeHtml(concept.note)}</span>
    </button>
  `;
}

function renderDeveloperMachine(machine: MachineDef, approach: MachineDesignApproach, concept: MachineDesignConcept): string {
  return `
    <div class="dev-machine-sculpture sketch-machine approach-${approach} family-${machine.family} machine-${machine.id}">
      <i class="dev-plinth"></i>
      ${concept.parts}
    </div>
  `;
}

function bindDeveloperPanel(menu: HTMLElement): void {
  menu.querySelectorAll<HTMLButtonElement>('[data-dev-machine-card]').forEach((button) => {
    button.addEventListener('click', () => {
      const machineId = parseMachineId(button.dataset.machineId);
      const conceptIndex = Number(button.dataset.conceptIndex);
      if (!machineId || !Number.isInteger(conceptIndex) || conceptIndex < 0 || conceptIndex >= MACHINE_DESIGN_APPROACHES.length) return;

      developerMachineSelections[machineId] = conceptIndex;
      saveDeveloperMachineSelections();

      const row = button.closest<HTMLElement>('[data-dev-row]');
      row?.querySelectorAll<HTMLButtonElement>('[data-dev-machine-card]').forEach((candidate) => {
        const isSelected = candidate === button;
        candidate.classList.toggle('selected', isSelected);
        candidate.setAttribute('aria-pressed', String(isSelected));
      });
      updateDeveloperSelectionOutput(menu);
    });
  });

  menu.querySelector<HTMLButtonElement>('[data-dev-clear-selection]')?.addEventListener('click', () => {
    developerMachineSelections = {};
    saveDeveloperMachineSelections();
    menu.querySelectorAll<HTMLButtonElement>('[data-dev-machine-card]').forEach((button) => {
      button.classList.remove('selected');
      button.setAttribute('aria-pressed', 'false');
    });
    updateDeveloperSelectionOutput(menu, 'Selections cleared.');
  });

  menu.querySelector<HTMLButtonElement>('[data-dev-copy-selection]')?.addEventListener('click', () => {
    void copyDeveloperSelection(menu);
  });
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

type MachineDesignConceptSet = [MachineDesignConcept, MachineDesignConcept, MachineDesignConcept, MachineDesignConcept, MachineDesignConcept];

function machineDesignConcept(machineId: MachineId, approach: MachineDesignApproach): MachineDesignConcept {
  return MACHINE_DESIGN_CONCEPT_SETS[machineId][approachIndex(approach)];
}

function approachIndex(approach: MachineDesignApproach): number {
  switch (approach) {
    case 'atelier': return 0;
    case 'modular': return 1;
    case 'blueprint': return 2;
    case 'cutaway': return 3;
    case 'badge': return 4;
  }

  const exhaustive: never = approach;
  return exhaustive;
}

function c(title: string, note: string, ...parts: string[]): MachineDesignConcept {
  return { title, note, parts: parts.join('') };
}

function sp(shape: SketchShape, x: number, y: number, w: number, h: number, tone: SketchTone = 'body', className = '', extraStyle = ''): string {
  const classes = `part sketch sketch-${shape} tone-${tone}${className ? ` ${className}` : ''}`;
  return `<i class="${classes}" style="--x:${x}px;--y:${y}px;--w:${w}px;--h:${h}px;${extraStyle}"></i>`;
}

const MACHINE_DESIGN_CONCEPT_SETS: Record<MachineId, MachineDesignConceptSet> = {
  manual_generator: [
    c('Hand Crank Dynamo', 'flywheel and handle', classicMachineParts('manual_generator')),
    c('Treadle Generator', 'pedal belt drive', sp('pill', 26, 66, 64, 10, 'body2'), sp('disc', 64, 31, 28, 28, 'accent', 'spin-slow'), sp('beam', 29, 54, 48, 5, 'panel', '', '--rot:-14deg;'), sp('box', 25, 42, 18, 17, 'body')),
    c('Clockwork Weight', 'falling mass tower', sp('box', 35, 18, 34, 51, 'body'), sp('disc', 72, 38, 22, 22, 'accent', 'spin-slow'), sp('beam', 47, 10, 5, 62, 'panel'), sp('box', 39, 52, 20, 14, 'body2')),
    c('Pull-Cord Magneto', 'starter spool', sp('ring', 35, 27, 42, 42, 'accent', 'spin-slow', '--bw:5px;'), sp('beam', 71, 38, 27, 4, 'panel'), sp('disc', 95, 35, 10, 10, 'light', 'pulse'), sp('pill', 29, 67, 62, 8, 'body2')),
    c('Capstan Dynamo', 'push wheel post', sp('disc', 41, 22, 36, 36, 'body'), sp('beam', 24, 38, 70, 6, 'accent', 'spin-slow'), sp('pill', 36, 63, 44, 10, 'body2'), sp('box', 51, 18, 16, 52, 'panel')),
  ],
  smelter: [
    c('Brick Furnace', 'front firebox', classicMachineParts('smelter')),
    c('Tilting Crucible', 'pouring ladle', sp('ring', 35, 30, 42, 31, 'body', '', '--bw:7px;--rot:-12deg;'), sp('beam', 76, 45, 23, 6, 'accent', 'glow', '--rot:18deg;'), sp('pill', 25, 64, 65, 9, 'body2'), sp('tri', 50, 42, 18, 22, 'light', 'flicker')),
    c('Induction Pot', 'coil wrapped vat', sp('box', 41, 26, 34, 40, 'body'), sp('ring', 33, 21, 50, 20, 'accent', '', '--bw:4px;'), sp('ring', 33, 39, 50, 20, 'accent', '', '--bw:4px;'), sp('disc', 52, 43, 13, 13, 'light', 'pulse')),
    c('Tunnel Kiln', 'belt-fed oven', sp('box', 27, 32, 66, 31, 'body'), sp('window', 42, 39, 32, 17, 'light', 'flicker'), sp('beam', 17, 66, 82, 6, 'panel', 'feed'), sp('box', 77, 16, 12, 22, 'panel', 'smoke')),
    c('Arc Cupola', 'electric melt core', sp('hex', 35, 23, 46, 46, 'body'), sp('beam', 53, 10, 5, 31, 'light', 'zap'), sp('spark', 46, 36, 24, 24, 'accent', 'zap'), sp('pill', 31, 66, 55, 8, 'body2')),
  ],
  macerator: [
    c('Twin Gear Crusher', 'meshing teeth', classicMachineParts('macerator')),
    c('Stamp Mill', 'falling pestle', sp('box', 51, 15, 16, 43, 'panel', 'press-pulse'), sp('ring', 40, 48, 38, 19, 'body', '', '--bw:5px;'), sp('pill', 29, 66, 58, 8, 'body2'), sp('tri', 25, 19, 27, 19, 'body')),
    c('Jaw Crusher', 'angled plates', sp('beam', 35, 29, 17, 42, 'body', '', '--rot:-15deg;'), sp('beam', 65, 29, 17, 42, 'body2', '', '--rot:15deg;'), sp('tri', 45, 19, 28, 18, 'accent'), sp('pill', 31, 68, 55, 7, 'panel')),
    c('Rotary Grinder', 'spinning drum', sp('ring', 36, 26, 44, 36, 'panel', 'spin', '--bw:7px;'), sp('beam', 24, 46, 68, 7, 'accent', 'feed'), sp('tri', 21, 56, 26, 15, 'body2'), sp('pill', 35, 65, 47, 7, 'body2')),
    c('Hammer Rotor', 'impact hammers', sp('disc', 42, 28, 34, 34, 'accent', 'spin-fast'), sp('beam', 50, 12, 7, 62, 'panel', 'spin-fast'), sp('beam', 25, 43, 66, 6, 'panel', 'spin-fast'), sp('box', 31, 61, 53, 9, 'body2')),
  ],
  assembler: [
    c('Dual Robot Bench', 'two arms on table', classicMachineParts('assembler')),
    c('Indexing Carousel', 'rotary fixture', sp('disc', 38, 25, 40, 40, 'body', 'spin-slow'), sp('disc', 51, 38, 14, 14, 'accent', 'pulse'), sp('beam', 24, 50, 70, 6, 'panel'), sp('box', 28, 63, 60, 8, 'body2')),
    c('Conveyor Assembler', 'parts meet inline', sp('beam', 17, 61, 82, 8, 'panel', 'feed'), sp('box', 29, 38, 18, 18, 'body'), sp('box', 69, 38, 18, 18, 'body2'), sp('spark', 48, 35, 20, 20, 'accent', 'pulse')),
    c('Gantry Printer', 'moving build head', sp('beam', 26, 22, 64, 6, 'panel'), sp('beam', 30, 22, 6, 42, 'panel'), sp('beam', 84, 22, 6, 42, 'panel'), sp('box', 49, 31, 20, 18, 'accent', 'slide'), sp('pill', 38, 63, 43, 8, 'body2')),
    c('Magnetic Jig', 'clamp-and-snap plate', sp('hex', 36, 22, 44, 44, 'body'), sp('beam', 25, 43, 23, 7, 'accent', 'swing'), sp('beam', 68, 43, 23, 7, 'accent', 'swing-alt'), sp('disc', 52, 37, 13, 13, 'light', 'pulse')),
  ],
  centrifuge: [
    c('Vertical Spin Drum', 'upright separator', classicMachineParts('centrifuge')),
    c('Horizontal Barrel', 'sideways rotor', sp('pill', 29, 32, 58, 30, 'body'), sp('ring', 38, 35, 40, 24, 'accent', 'spin-fast', '--bw:5px;'), sp('beam', 18, 47, 82, 6, 'panel'), sp('pill', 34, 64, 48, 8, 'body2')),
    c('Swing-Bucket Rotor', 'sample cups orbit', sp('disc', 42, 25, 33, 33, 'panel', 'spin-fast'), sp('box', 26, 51, 15, 14, 'accent', 'swing'), sp('box', 76, 51, 15, 14, 'accent', 'swing-alt'), sp('pill', 32, 66, 52, 7, 'body2')),
    c('Spiral Separator', 'liquid helix bowl', sp('ring', 34, 23, 49, 49, 'body', 'spin-slow', '--bw:5px;'), sp('ring', 42, 31, 33, 33, 'water', 'spin-fast', '--bw:3px;'), sp('drop', 76, 42, 10, 15, 'accent', 'drip')),
    c('Gyro Pod', 'gimbaled core', sp('hex', 33, 21, 51, 51, 'body'), sp('ring', 38, 26, 41, 41, 'accent', 'spin-slow', '--bw:4px;'), sp('ring', 46, 34, 25, 25, 'light', 'spin-fast', '--bw:3px;')),
  ],
  distiller: [
    c('Fraction Tower', 'stacked column', classicMachineParts('distiller')),
    c('Coil Pot Still', 'kettle and condenser', sp('disc', 30, 43, 31, 25, 'body'), sp('ring', 58, 25, 33, 33, 'accent', '', '--bw:4px;'), sp('beam', 52, 37, 33, 6, 'panel'), sp('drop', 87, 51, 9, 13, 'water', 'drip')),
    c('Plate Column', 'tray stack', sp('box', 45, 12, 27, 56, 'body'), sp('beam', 38, 24, 42, 4, 'accent'), sp('beam', 38, 38, 42, 4, 'accent'), sp('beam', 38, 52, 42, 4, 'accent'), sp('pill', 31, 68, 57, 7, 'body2')),
    c('Retort Bench', 'glass bulb train', sp('disc', 29, 36, 26, 26, 'glass'), sp('disc', 64, 27, 31, 31, 'glass'), sp('beam', 50, 42, 19, 5, 'water'), sp('drop', 88, 47, 9, 14, 'accent', 'drip'), sp('pill', 26, 66, 66, 7, 'body2')),
    c('Membrane Splitter', 'thin filter gate', sp('box', 47, 19, 23, 47, 'glass'), sp('beam', 21, 36, 30, 5, 'water'), sp('beam', 68, 49, 31, 5, 'accent'), sp('beam', 57, 18, 4, 48, 'light', 'pulse')),
  ],
  solidifier: [
    c('Mold Press', 'press into tray', classicMachineParts('solidifier')),
    c('Cooling Belt', 'blocks on conveyor', sp('beam', 19, 62, 78, 8, 'panel', 'feed'), sp('box', 33, 47, 16, 12, 'accent', 'slide'), sp('box', 59, 47, 16, 12, 'accent', 'slide'), sp('beam', 51, 21, 6, 31, 'water', 'pulse')),
    c('Casting Wheel', 'rotating mold ring', sp('ring', 35, 23, 46, 46, 'body', 'spin-slow', '--bw:8px;'), sp('drop', 55, 11, 10, 16, 'accent', 'drip'), sp('box', 49, 50, 19, 12, 'light'), sp('pill', 31, 68, 55, 7, 'body2')),
    c('Ice Bath Tray', 'quenched slabs', sp('box', 26, 47, 64, 22, 'water'), sp('box', 38, 51, 13, 9, 'accent', 'slide'), sp('box', 61, 51, 13, 9, 'accent', 'slide'), sp('beam', 35, 25, 45, 5, 'panel')),
    c('Extrusion Die', 'nozzle makes bar', sp('box', 32, 29, 35, 31, 'body'), sp('hex', 62, 34, 20, 20, 'panel'), sp('beam', 77, 42, 24, 7, 'accent', 'feed'), sp('pill', 27, 63, 61, 8, 'body2')),
  ],
  reactor: [
    c('Bubble Vat', 'visible reaction tank', classicMachineParts('reactor')),
    c('Pipe Loop Reactor', 'circulating manifold', sp('ring', 30, 22, 56, 43, 'accent', 'pulse', '--bw:5px;'), sp('box', 42, 31, 31, 24, 'body'), sp('beam', 17, 42, 28, 6, 'panel'), sp('beam', 72, 42, 28, 6, 'panel')),
    c('Pressure Kettle', 'sealed vessel', sp('disc', 35, 24, 47, 43, 'body'), sp('pill', 43, 18, 31, 9, 'panel'), sp('disc', 53, 38, 11, 11, 'light', 'pulse'), sp('beam', 83, 40, 15, 6, 'accent')),
    c('Crystal Vat', 'grown reaction core', sp('box', 31, 28, 54, 37, 'glass'), sp('diamond', 50, 30, 18, 25, 'accent', 'pulse'), sp('drop', 39, 45, 8, 12, 'water', 'drip'), sp('drop', 70, 43, 8, 12, 'water', 'drip')),
    c('Catalyst Honeycomb', 'hex chamber array', sp('hex', 29, 25, 25, 25, 'body'), sp('hex', 47, 39, 25, 25, 'accent', 'pulse'), sp('hex', 65, 25, 25, 25, 'body2'), sp('pill', 31, 67, 55, 7, 'panel')),
  ],
  bender: [
    c('Hydraulic Press', 'ram and V-die', classicMachineParts('bender')),
    c('Three-Roll Bender', 'curves through rollers', sp('disc', 32, 48, 18, 18, 'panel', 'spin'), sp('disc', 66, 48, 18, 18, 'panel', 'spin-reverse'), sp('disc', 49, 28, 18, 18, 'accent', 'spin'), sp('beam', 20, 54, 76, 6, 'light', 'feed')),
    c('Conveyor Curl Former', 'sheet curls over nose', sp('beam', 19, 61, 80, 7, 'panel', 'feed'), sp('arc', 39, 30, 39, 31, 'accent', 'bend', '--bw:5px;'), sp('disc', 74, 48, 17, 17, 'body2', 'spin'), sp('beam', 29, 43, 45, 6, 'light')),
    c('Swing-Arm Brake', 'hinged bending leaf', sp('pill', 27, 62, 62, 8, 'body2'), sp('beam', 28, 45, 54, 7, 'accent', 'bend', '--rot:-18deg;--origin:left center;'), sp('box', 31, 32, 48, 13, 'panel'), sp('disc', 27, 43, 11, 11, 'body')),
    c('Hex Die Bender', 'matched die jaws', sp('hex', 31, 24, 32, 32, 'body'), sp('hex', 55, 24, 32, 32, 'body2'), sp('beam', 39, 48, 39, 6, 'accent', 'bend'), sp('pill', 32, 66, 52, 7, 'panel')),
  ],
  rolling: [
    c('Twin Roller Mill', 'two-high stand', classicMachineParts('rolling')),
    c('Four-High Stand', 'stacked pressure rolls', sp('disc', 32, 24, 18, 18, 'panel', 'spin'), sp('disc', 66, 24, 18, 18, 'panel', 'spin-reverse'), sp('disc', 32, 50, 18, 18, 'accent', 'spin'), sp('disc', 66, 50, 18, 18, 'accent', 'spin-reverse'), sp('beam', 20, 44, 76, 5, 'light', 'feed')),
    c('Mangle Crank', 'sidewheel squeeze', sp('box', 35, 30, 43, 33, 'body'), sp('ring', 76, 35, 24, 24, 'accent', 'spin-slow', '--bw:4px;'), sp('beam', 25, 43, 55, 6, 'panel'), sp('beam', 25, 53, 55, 6, 'panel')),
    c('Ring Roller', 'large bending wheel', sp('ring', 31, 19, 55, 55, 'panel', 'spin-slow', '--bw:8px;'), sp('disc', 52, 40, 14, 14, 'accent', 'spin'), sp('beam', 15, 57, 33, 5, 'light', 'feed')),
    c('Laminator Bed', 'guided sheet line', sp('beam', 17, 60, 82, 7, 'panel', 'feed'), sp('box', 30, 29, 56, 25, 'body'), sp('beam', 34, 37, 49, 5, 'accent'), sp('beam', 34, 47, 49, 5, 'accent')),
  ],
  orewasher: [
    c('Rinse Basin', 'spray over tub', classicMachineParts('orewasher')),
    c('Trommel Washer', 'rotating wet drum', sp('ring', 31, 28, 54, 31, 'body', 'spin-slow', '--bw:7px;'), sp('beam', 18, 43, 82, 6, 'water', 'feed'), sp('drop', 43, 20, 8, 13, 'water', 'drip'), sp('drop', 66, 20, 8, 13, 'water', 'drip')),
    c('Sluice Channel', 'sloped wash ramp', sp('beam', 22, 51, 74, 10, 'water', 'slosh', '--rot:-11deg;'), sp('box', 23, 35, 18, 15, 'body2'), sp('box', 72, 51, 18, 11, 'body'), sp('drop', 54, 28, 8, 13, 'water', 'drip')),
    c('Spray Arch', 'nozzle over belt', sp('beam', 20, 64, 76, 7, 'panel', 'feed'), sp('arc', 31, 22, 54, 42, 'water', '', '--bw:5px;'), sp('drop', 43, 37, 7, 12, 'water', 'drip'), sp('drop', 66, 37, 7, 12, 'water', 'drip')),
    c('Settling Cyclone', 'swirl separator', sp('tri', 42, 31, 33, 39, 'body'), sp('ring', 37, 18, 43, 26, 'water', 'spin-slow', '--bw:4px;'), sp('drop', 55, 57, 8, 13, 'accent', 'drip')),
  ],
  drill: [
    c('Derrick Drill', 'tower and bit', classicMachineParts('drill')),
    c('Low Auger Cart', 'horizontal screw', sp('pill', 27, 60, 59, 9, 'body2'), sp('beam', 31, 42, 57, 9, 'accent', 'drill-spin'), sp('tri', 82, 35, 18, 22, 'accent', 'drill-spin'), sp('box', 25, 32, 22, 21, 'body')),
    c('Hammer Drill', 'punching head', sp('beam', 53, 15, 10, 53, 'panel', 'press-pulse'), sp('box', 42, 23, 32, 18, 'body'), sp('tri', 48, 58, 20, 18, 'accent'), sp('pill', 35, 68, 46, 6, 'body2')),
    c('Core Sampler', 'cylindrical bore tube', sp('ring', 43, 18, 30, 52, 'body', 'drill-spin', '--bw:5px;'), sp('beam', 55, 13, 5, 58, 'accent'), sp('box', 34, 23, 11, 39, 'panel'), sp('box', 73, 23, 11, 39, 'panel')),
    c('Tripod Prospector', 'field drill legs', sp('beam', 32, 22, 7, 49, 'panel', '', '--rot:16deg;'), sp('beam', 77, 22, 7, 49, 'panel', '', '--rot:-16deg;'), sp('beam', 55, 19, 6, 52, 'accent', 'drill-spin'), sp('tri', 50, 58, 17, 18, 'accent')),
  ],
  excavator: [
    c('Tracked Bucket Arm', 'crawler boom', classicMachineParts('excavator')),
    c('Bucket-Wheel Miner', 'rotating wheel head', sp('pill', 22, 63, 60, 10, 'body2'), sp('ring', 63, 25, 37, 37, 'accent', 'spin-slow', '--bw:7px;'), sp('beam', 37, 46, 34, 7, 'panel', '', '--rot:-16deg;'), sp('box', 25, 39, 24, 22, 'body')),
    c('Clamshell Crane', 'grab bucket drop', sp('beam', 36, 23, 47, 7, 'panel', 'swing', '--rot:-24deg;'), sp('beam', 75, 28, 4, 31, 'panel'), sp('tri', 62, 55, 20, 18, 'body'), sp('tri', 77, 55, 20, 18, 'body2'), sp('pill', 24, 66, 51, 8, 'body2')),
    c('Surface Scraper', 'wide blade rig', sp('pill', 22, 61, 66, 10, 'body2'), sp('box', 34, 34, 28, 24, 'body'), sp('beam', 59, 43, 39, 8, 'panel', '', '--rot:13deg;'), sp('tri', 86, 48, 19, 18, 'accent')),
    c('Conveyor Digger', 'scoop feeds belt', sp('beam', 21, 55, 76, 7, 'panel', 'feed', '--rot:-12deg;'), sp('tri', 17, 54, 24, 20, 'accent'), sp('box', 31, 40, 22, 19, 'body'), sp('ring', 73, 50, 16, 16, 'body2', 'spin')),
  ],
  pump: [
    c('Pumpjack', 'walking beam well', classicMachineParts('pump')),
    c('Piston Pump', 'reciprocating cylinder', sp('box', 27, 39, 45, 20, 'body'), sp('beam', 69, 45, 28, 6, 'accent', 'slide'), sp('disc', 23, 45, 17, 17, 'panel', 'spin-slow'), sp('box', 48, 59, 16, 12, 'body2')),
    c('Screw Pump', 'auger in pipe', sp('pill', 24, 44, 69, 17, 'body'), sp('beam', 31, 50, 55, 5, 'accent', 'drill-spin'), sp('ring', 20, 42, 20, 20, 'panel', 'spin'), sp('drop', 89, 53, 9, 13, 'water', 'drip')),
    c('Submersible Head', 'sealed well cap', sp('box', 45, 24, 27, 46, 'panel'), sp('ring', 38, 19, 41, 20, 'body', '', '--bw:5px;'), sp('drop', 54, 50, 8, 13, 'water', 'drip'), sp('beam', 71, 40, 27, 6, 'water')),
    c('Valve Wheel Pump', 'handwheel manifold', sp('ring', 38, 24, 40, 40, 'accent', 'spin-slow', '--bw:5px;'), sp('beam', 21, 54, 76, 7, 'panel'), sp('box', 48, 50, 21, 19, 'body'), sp('drop', 85, 42, 8, 12, 'water', 'drip')),
  ],
  controller: [
    c('Hex Core Controller', 'central mesh core', classicMachineParts('controller')),
    c('Console Rack', 'operator terminal', sp('box', 30, 27, 56, 35, 'body'), sp('window', 40, 34, 36, 16, 'accent', 'pulse'), sp('beam', 25, 64, 66, 7, 'panel'), sp('disc', 78, 55, 8, 8, 'light', 'pulse')),
    c('Crystal Router', 'spire relay', sp('diamond', 48, 18, 21, 36, 'accent', 'pulse'), sp('beam', 57, 52, 4, 20, 'light'), sp('ring', 35, 37, 46, 25, 'body', 'spin-slow', '--bw:4px;'), sp('pill', 32, 68, 52, 7, 'panel')),
    c('Map Table Node', 'hex planning table', sp('hex', 31, 29, 54, 38, 'body'), sp('beam', 40, 45, 36, 4, 'accent', 'pulse'), sp('beam', 58, 34, 4, 24, 'accent', 'pulse'), sp('disc', 54, 42, 9, 9, 'light', 'pulse')),
    c('Central Bus Hub', 'six-way connector', sp('disc', 46, 31, 26, 26, 'accent', 'pulse'), sp('beam', 20, 43, 76, 5, 'light'), sp('beam', 56, 16, 5, 55, 'light'), sp('beam', 31, 56, 54, 5, 'light', '', '--rot:30deg;')),
  ],
  netctrl: [
    c('Orbital Signal Hub', 'rings and antenna', classicMachineParts('netctrl')),
    c('Antenna Mast Relay', 'broadcast tower', sp('beam', 56, 12, 6, 56, 'panel'), sp('beam', 37, 29, 44, 4, 'accent', 'pulse'), sp('beam', 43, 42, 31, 4, 'accent', 'pulse'), sp('disc', 52, 18, 14, 14, 'light', 'pulse')),
    c('Server Cabinet Core', 'network appliance', sp('box', 36, 20, 45, 48, 'body'), sp('beam', 43, 30, 30, 5, 'accent', 'charge'), sp('beam', 43, 43, 30, 5, 'accent', 'charge'), sp('beam', 43, 56, 30, 5, 'accent', 'charge')),
    c('Lens Beacon', 'focused uplink', sp('disc', 39, 25, 39, 39, 'glass', 'pulse'), sp('beam', 55, 8, 6, 24, 'panel'), sp('ring', 34, 20, 49, 49, 'accent', 'spin-slow', '--bw:3px;'), sp('pill', 35, 66, 46, 7, 'body2')),
    c('Ring Gate Router', 'portal-like switch', sp('ring', 29, 18, 58, 58, 'accent', 'spin-slow', '--bw:6px;'), sp('hex', 46, 35, 25, 25, 'body'), sp('beam', 18, 47, 22, 5, 'light'), sp('beam', 76, 47, 22, 5, 'light')),
  ],
  netcap: [
    c('Data Cell Rack', 'charged cache bars', classicMachineParts('netcap')),
    c('Tape Library', 'reel storage', sp('box', 30, 21, 56, 46, 'body'), sp('disc', 38, 31, 18, 18, 'accent', 'spin-slow'), sp('disc', 61, 31, 18, 18, 'accent', 'spin-reverse'), sp('beam', 40, 56, 36, 5, 'panel')),
    c('Crystal Memory', 'shard archive', sp('box', 31, 24, 54, 43, 'body'), sp('diamond', 39, 33, 12, 25, 'accent', 'pulse'), sp('diamond', 53, 27, 13, 34, 'light', 'pulse'), sp('diamond', 69, 35, 11, 22, 'accent', 'pulse')),
    c('Spool Archive', 'stacked reels', sp('ring', 33, 20, 24, 24, 'accent', 'spin-slow', '--bw:5px;'), sp('ring', 59, 20, 24, 24, 'accent', 'spin-reverse', '--bw:5px;'), sp('ring', 46, 47, 24, 24, 'accent', 'spin-slow', '--bw:5px;'), sp('pill', 31, 68, 55, 7, 'body2')),
    c('Honeycomb Cache', 'hex memory cells', sp('hex', 31, 26, 22, 22, 'body'), sp('hex', 48, 37, 22, 22, 'accent', 'charge'), sp('hex', 65, 26, 22, 22, 'body2'), sp('hex', 65, 49, 22, 22, 'accent', 'charge')),
  ],
  storage: [
    c('Crate Stack', 'loose boxes', classicMachineParts('storage')),
    c('Drawer Cabinet', 'labeled drawers', sp('box', 31, 24, 54, 45, 'body'), sp('beam', 37, 33, 42, 5, 'accent'), sp('beam', 37, 46, 42, 5, 'accent'), sp('beam', 37, 59, 42, 5, 'accent')),
    c('Conveyor Bin', 'input hopper box', sp('tri', 35, 22, 46, 28, 'body'), sp('box', 31, 48, 54, 20, 'body2'), sp('beam', 18, 66, 80, 6, 'panel', 'feed'), sp('box', 52, 52, 12, 10, 'accent')),
    c('Pallet Vault', 'banded container', sp('box', 27, 30, 63, 36, 'body'), sp('beam', 27, 42, 63, 5, 'panel'), sp('beam', 44, 30, 5, 36, 'panel'), sp('beam', 68, 30, 5, 36, 'panel')),
    c('Hex Locker Pods', 'modular lockers', sp('hex', 29, 28, 28, 28, 'body'), sp('hex', 51, 19, 28, 28, 'body2'), sp('hex', 59, 43, 28, 28, 'accent'), sp('disc', 68, 52, 7, 7, 'light')),
  ],
  storage_tank: [
    c('Round Gauge Tank', 'upright tank', classicMachineParts('storage_tank')),
    c('Silo Tower', 'tall reservoir', sp('box', 42, 13, 32, 58, 'body'), sp('ring', 43, 13, 30, 13, 'accent', '', '--bw:3px;'), sp('beam', 74, 48, 24, 6, 'water'), sp('drop', 91, 53, 8, 13, 'water', 'drip')),
    c('Horizontal Capsule', 'side tank skid', sp('pill', 24, 36, 69, 28, 'body'), sp('ring', 31, 38, 19, 24, 'accent', '', '--bw:3px;'), sp('ring', 67, 38, 19, 24, 'accent', '', '--bw:3px;'), sp('beam', 83, 49, 16, 6, 'water')),
    c('Open Gauge Vat', 'visible liquid level', sp('box', 30, 33, 56, 34, 'glass'), sp('beam', 34, 52, 48, 11, 'water', 'slosh'), sp('disc', 52, 22, 13, 13, 'accent', 'pulse'), sp('beam', 58, 28, 4, 26, 'panel')),
    c('Hex Reservoir', 'faceted tank pod', sp('hex', 32, 19, 52, 52, 'body'), sp('hex', 44, 31, 28, 28, 'water', 'pulse'), sp('beam', 76, 44, 22, 6, 'panel'), sp('drop', 91, 50, 8, 12, 'water', 'drip')),
  ],
  battery_buffer: [
    c('Twin Battery Cells', 'paired cells', classicMachineParts('battery_buffer')),
    c('Capacitor Bank', 'parallel cans', sp('box', 28, 24, 14, 43, 'body'), sp('box', 47, 24, 14, 43, 'body2'), sp('box', 66, 24, 14, 43, 'body'), sp('beam', 24, 68, 61, 6, 'panel'), sp('spark', 51, 15, 18, 18, 'accent', 'zap')),
    c('Flywheel Storage', 'kinetic buffer', sp('ring', 35, 20, 46, 46, 'accent', 'spin-fast', '--bw:8px;'), sp('disc', 51, 36, 14, 14, 'panel', 'spin-fast'), sp('beam', 23, 66, 70, 6, 'body2')),
    c('Coil Accumulator', 'wound energy core', sp('ring', 30, 27, 56, 29, 'accent', 'charge', '--bw:4px;'), sp('ring', 38, 31, 40, 21, 'accent', 'charge', '--bw:4px;'), sp('beam', 24, 62, 68, 6, 'panel'), sp('spark', 52, 16, 18, 18, 'light', 'zap')),
    c('Battery Crate', 'swappable blocks', sp('box', 29, 31, 20, 36, 'body'), sp('box', 50, 24, 20, 43, 'accent', 'charge'), sp('box', 71, 31, 20, 36, 'body2'), sp('beam', 27, 68, 66, 6, 'panel')),
  ],
  turbine: [
    c('Steam Rotor', 'front turbine wheel', classicMachineParts('turbine')),
    c('Waterwheel Turbine', 'paddle wheel', sp('ring', 31, 21, 53, 53, 'body', 'spin-slow', '--bw:6px;'), sp('beam', 56, 23, 5, 49, 'accent', 'spin-slow'), sp('beam', 33, 47, 50, 5, 'accent', 'spin-slow'), sp('beam', 82, 42, 17, 6, 'water')),
    c('Jet Nozzle Fan', 'steam jet blades', sp('disc', 42, 29, 34, 34, 'accent', 'spin-fast'), sp('tri', 21, 43, 25, 15, 'smoke'), sp('beam', 73, 42, 27, 7, 'panel'), sp('pill', 35, 65, 46, 7, 'body2')),
    c('Vertical Turbine Stack', 'upright rotor pipe', sp('box', 48, 13, 22, 56, 'body'), sp('ring', 38, 27, 42, 42, 'accent', 'spin-fast', '--bw:5px;'), sp('beam', 70, 18, 20, 6, 'smoke', 'smoke'), sp('pill', 35, 68, 47, 7, 'body2')),
    c('Generator Skid', 'twin pod turbine', sp('disc', 29, 34, 28, 28, 'accent', 'spin-fast'), sp('disc', 61, 34, 28, 28, 'accent', 'spin-reverse'), sp('beam', 18, 48, 82, 6, 'panel'), sp('box', 42, 61, 34, 9, 'body2')),
  ],
};

function loadDeveloperMachineSelections(): Partial<Record<MachineId, number>> {
  try {
    const raw = localStorage.getItem(MACHINE_DESIGN_SELECTION_STORAGE_KEY);
    if (!raw) return {};

    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const selections: Partial<Record<MachineId, number>> = {};
    Object.entries(parsed).forEach(([machineId, conceptIndex]) => {
      const parsedMachineId = parseMachineId(machineId);
      if (!parsedMachineId || typeof conceptIndex !== 'number' || !Number.isInteger(conceptIndex)) return;
      if (conceptIndex < 0 || conceptIndex >= MACHINE_DESIGN_APPROACHES.length) return;
      selections[parsedMachineId] = conceptIndex;
    });
    return selections;
  } catch {
    return {};
  }
}

function saveDeveloperMachineSelections(): void {
  localStorage.setItem(MACHINE_DESIGN_SELECTION_STORAGE_KEY, JSON.stringify(developerMachineSelections));
}

function parseMachineId(value: string | undefined): MachineId | null {
  if (!value || !Object.prototype.hasOwnProperty.call(MACHINES, value)) return null;
  return value as MachineId;
}

function developerSelectionCount(): number {
  return selectedMachineDesigns().length;
}

function developerSelectionText(): string {
  return selectedMachineDesigns()
    .map(({ machine, concept }) => `- ${machine.name}: ${concept.title}`)
    .join('\n');
}

function selectedMachineDesigns(): { machine: MachineDef; concept: MachineDesignConcept }[] {
  return Object.values(MACHINES).flatMap((machine) => {
    const conceptIndex = developerMachineSelections[machine.id];
    if (conceptIndex === undefined) return [];

    const concept = MACHINE_DESIGN_CONCEPT_SETS[machine.id][conceptIndex];
    return concept ? [{ machine, concept }] : [];
  });
}

function updateDeveloperSelectionOutput(root: HTMLElement, status?: string): void {
  const text = developerSelectionText();
  const count = developerSelectionCount();
  const output = root.querySelector<HTMLTextAreaElement>('[data-dev-selection-output]');
  const countLabel = root.querySelector<HTMLElement>('[data-dev-selection-count]');
  const copyButton = root.querySelector<HTMLButtonElement>('[data-dev-copy-selection]');
  const clearButton = root.querySelector<HTMLButtonElement>('[data-dev-clear-selection]');
  const statusLabel = root.querySelector<HTMLElement>('[data-dev-copy-status]');

  if (output) output.value = text;
  if (countLabel) countLabel.textContent = `${count} selected`;
  if (copyButton) copyButton.disabled = count === 0;
  if (clearButton) clearButton.disabled = count === 0;
  if (statusLabel) statusLabel.textContent = status ?? (count > 0 ? 'Click Copy selected list to copy these names.' : 'Select one concept card per machine you care about.');
}

async function copyDeveloperSelection(root: HTMLElement): Promise<void> {
  const text = developerSelectionText();
  if (!text) {
    updateDeveloperSelectionOutput(root, 'No concepts selected yet.');
    return;
  }

  try {
    await navigator.clipboard.writeText(text);
    updateDeveloperSelectionOutput(root, 'Copied selected concept names to clipboard.');
  } catch {
    fallbackCopyText(text);
    updateDeveloperSelectionOutput(root, 'Copied selected concept names to clipboard.');
  }
}

function fallbackCopyText(text: string): void {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  textarea.remove();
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
