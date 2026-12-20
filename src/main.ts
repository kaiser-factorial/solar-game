import Phaser from 'phaser';
import { BootScene } from './scenes/Boot';
import { SignInScene } from './scenes/SignIn';
import { CharacterCreatorScene } from './scenes/CharacterCreator';
import { StarMapScene } from './scenes/StarMap';
import { PlanetScene } from './scenes/Planet';
import { SecretRoomScene } from './rooms/SecretRoom';
import { HUDScene } from './scenes/HUD';
import { mountReactOverlay } from './react/mount';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 960,
  height: 540,
  backgroundColor: '#05060f',
  pixelArt: true,
  dom: { createContainer: true },
  physics: { default: 'arcade', arcade: { gravity: { x: 0, y: 0 }, debug: false } },
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [
    BootScene,
    SignInScene,
    CharacterCreatorScene,
    StarMapScene,
    PlanetScene,
    HUDScene,
    SecretRoomScene,
  ],
});

// Debug/test handle (also handy for tuning with the nephews from the console).
(window as unknown as { __game: Phaser.Game }).__game = game;

// Phaser's orientation handler can fit the canvas to the old parent size
// and then record the new size as already measured. Refresh from the actual
// layout, including browser chrome and fullscreen changes, without polling.
game.events.once(Phaser.Core.Events.READY, () => {
  const parent = game.canvas.parentElement;
  if (!parent || typeof ResizeObserver === 'undefined') return;
  const fit = new ResizeObserver(() => {
    if (!parent.clientWidth || !parent.clientHeight) return;
    game.scale.getParentBounds();
    game.scale.refresh();
  });
  fit.observe(parent);
  game.events.once(Phaser.Core.Events.DESTROY, () => fit.disconnect());
});

mountReactOverlay(game);
