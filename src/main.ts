import Phaser from 'phaser';
import './styles.css';
import { GameScene } from './game/scenes/GameScene';

const game = new Phaser.Game({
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

window.addEventListener('beforeunload', () => {
  game.destroy(true);
});
