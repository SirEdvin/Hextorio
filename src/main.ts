import Phaser from 'phaser';
import './styles.css';
import { GameScene } from './game/scenes/GameScene';

const PLAYER_NAME_STORAGE_KEY = 'hextorio:player-name';
const GAME_SAVE_STORAGE_KEY = 'hextorio:save:v1';
const LAUNCH_MODE_STORAGE_KEY = 'hextorio:launch-mode';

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
      <div class="menu-brand-mark" aria-hidden="true"></div>
      <p class="menu-kicker">Hextorio 0.1.0</p>
      <h1>Build The First Mesh</h1>
      <p class="menu-copy">Mine deposits, wake your controller storage, and bootstrap a small factory on the hex frontier.</p>
      <label class="menu-name-field">
        <span>Engineer name</span>
        <input data-player-name type="text" maxlength="28" value="${escapeHtml(savedName)}" placeholder="Enter your name" autocomplete="nickname" />
      </label>
      <div class="menu-actions">
        <button class="menu-button primary" data-start-game type="button">Start Game</button>
        <button class="menu-button" data-load-game type="button" ${hasSave ? '' : 'disabled'}>Load Game</button>
      </div>
      <p class="menu-save-note">${hasSave ? 'Saved game found on this browser.' : 'No saved game found yet.'}</p>
    </section>
  `;

  const nameInput = menu.querySelector<HTMLInputElement>('[data-player-name]');
  nameInput?.addEventListener('input', () => savePlayerName(nameInput.value));
  menu.querySelector<HTMLButtonElement>('[data-start-game]')?.addEventListener('click', () => launchGame('new', nameInput?.value ?? ''));
  menu.querySelector<HTMLButtonElement>('[data-load-game]')?.addEventListener('click', () => launchGame('load', nameInput?.value ?? ''));
}

function launchGame(mode: 'new' | 'load', rawName: string): void {
  savePlayerName(rawName);
  sessionStorage.setItem(LAUNCH_MODE_STORAGE_KEY, mode);
  if (mode === 'new') localStorage.removeItem(GAME_SAVE_STORAGE_KEY);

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
