import Phaser from 'phaser';
import './styles.css';
import { DEFAULT_WORLD_SEED, MACHINES, type MachineDef, type MachineId } from './game/data';
import { GameScene } from './game/scenes/GameScene';

const PLAYER_NAME_STORAGE_KEY = 'hextorio:player-name';
const GAME_SAVE_STORAGE_KEY = 'hextorio:save:v1';
const LAUNCH_MODE_STORAGE_KEY = 'hextorio:launch-mode';
const NEW_GAME_SETTINGS_STORAGE_KEY = 'hextorio:new-game-settings';

type MenuPanel = 'home' | 'developer';
type DeveloperStyle = 'atelier' | 'porcelain' | 'brass';

let game: Phaser.Game | null = null;

renderMainMenu('home', 'atelier');

window.addEventListener('beforeunload', () => {
  game?.destroy(true);
});

function renderMainMenu(panel: MenuPanel, style: DeveloperStyle): void {
  const menu = document.getElementById('main-menu');
  if (!menu) throw new Error('Missing #main-menu element.');

  const savedName = localStorage.getItem(PLAYER_NAME_STORAGE_KEY) ?? '';
  const hasSave = Boolean(localStorage.getItem(GAME_SAVE_STORAGE_KEY));
  const homePanel = panel === 'home' ? renderHomePanel(savedName, hasSave) : '';
  const developerPanel = panel === 'developer' ? renderDeveloperPanel(style) : '';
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
      renderMainMenu(nextPanel, style);
    });
  });
  menu.querySelectorAll<HTMLButtonElement>('[data-dev-style]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextStyle = isDeveloperStyle(button.dataset.devStyle) ? button.dataset.devStyle : style;
      renderMainMenu('developer', nextStyle);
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

function renderDeveloperPanel(style: DeveloperStyle): string {
  const styleMeta = developerStyleMeta(style);
  const styleButtons = (['atelier', 'porcelain', 'brass'] as DeveloperStyle[])
    .map((candidate) => `<button class="menu-nav-button ${candidate === style ? 'active' : ''}" data-dev-style="${candidate}" type="button">${developerStyleMeta(candidate).title}</button>`)
    .join('');
  const cards = Object.values(MACHINES)
    .map((machine, index) => `
      <article class="dev-machine-card style-${style}" style="--delay:${index * 0.07}s">
        <div class="dev-machine-stage">
          <div class="dev-machine-shadow"></div>
          ${renderDeveloperMachine(machine, style)}
        </div>
        <b>${escapeHtml(machine.name)}</b>
        <span>${escapeHtml(machine.family)}</span>
      </article>
    `)
    .join('');

  return `
    <div class="developer-menu">
      <p class="menu-kicker">Development Lab</p>
      <h1>Building Style Studies</h1>
      <p class="menu-copy">Three alternate visual languages that stay cozy, readable, and compatible with the current hex factory silhouette language.</p>
      <div class="dev-style-tabs">${styleButtons}</div>
      <section class="dev-style-summary">
        <h2>${escapeHtml(styleMeta.title)}</h2>
        <p>${escapeHtml(styleMeta.description)}</p>
      </section>
      <div class="dev-machine-grid style-${style}">${cards}</div>
    </div>
  `;
}

function renderDeveloperMachine(machine: MachineDef, style: DeveloperStyle): string {
  return `
    <div class="dev-machine-sculpture style-${style} family-${machine.family} machine-${machine.id}">
      <i class="dev-plinth"></i>
      ${machineParts(machine.id)}
    </div>
  `;
}

function machineParts(machineId: MachineId): string {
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

function isDeveloperStyle(value: string | undefined): value is DeveloperStyle {
  return value === 'atelier' || value === 'porcelain' || value === 'brass';
}

function developerStyleMeta(style: DeveloperStyle): { title: string; description: string } {
  if (style === 'porcelain') {
    return {
      title: 'Porcelain Circuitry',
      description: 'Cream ceramic bodies, blue glass conduits, and tiny glowing inlays. Machines feel hand-built, clean, and readable without becoming sterile sci-fi blocks.',
    };
  }
  if (style === 'brass') {
    return {
      title: 'Folded Brass Diorama',
      description: 'Layered brass plates, visible automata gears, and paper-theater silhouettes. This keeps the cozy tabletop feel while making motion and machinery more explicit.',
    };
  }
  return {
    title: 'Hearthstone Atelier',
    description: 'Warm stone plinths, dark iron caps, clay-painted trim, and soft puffs of activity. This is closest to the current painterly direction with stronger family accents.',
  };
}
