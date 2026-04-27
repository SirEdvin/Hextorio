import './styles.css';
import { ThreeGame } from './game/three/ThreeGame';

const gameRoot = document.getElementById('game');
const hudRoot = document.getElementById('hud');

if (!gameRoot || !hudRoot) {
  throw new Error('Missing #game or #hud root element.');
}

const game = new ThreeGame(gameRoot, hudRoot);
game.start();

window.addEventListener('beforeunload', () => {
  game.destroy();
});
