import Phaser from 'phaser';
import './styles.css';
import { DEFAULT_WORLD_SEED } from './game/data';
import { GameScene } from './game/scenes/GameScene';

const PLAYER_NAME_STORAGE_KEY = 'hextorio:player-name';
const GAME_SAVE_STORAGE_KEY = 'hextorio:save:v1';
const LAUNCH_MODE_STORAGE_KEY = 'hextorio:launch-mode';
const NEW_GAME_SETTINGS_STORAGE_KEY = 'hextorio:new-game-settings';

let game: Phaser.Game | null = null;

renderMainMenu();

window.addEventListener('beforeunload', () => {
  game?.destroy(true);
});

function renderMainMenu(): void {
  const menu = document.getElementById('main-menu');
  if (!menu) throw new Error('Missing #main-menu element.');

  const savedName = localStorage.getItem(PLAYER_NAME_STORAGE_KEY) ?? '';
  const hasSave = Boolean(localStorage.getItem(GAME_SAVE_STORAGE_KEY));
  menu.innerHTML = `
    <section class="main-menu-card">
      ${renderHomePanel(savedName, hasSave)}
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
