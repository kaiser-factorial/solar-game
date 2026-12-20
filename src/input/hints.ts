import type Phaser from 'phaser';

// Planet sleeps during a chamber visit. Its hint must never replace the
// chamber's exit, even if both scenes exist and one of them wakes up.
type Hint = 'Fly' | 'Jump' | 'Sword' | 'Blast' | 'Enter' | 'Exit' | null;
const hints = new WeakMap<Phaser.Scene, Hint>();

export function getHint(scene: Phaser.Scene): Hint {
  return hints.get(scene) ?? null;
}

export function publishHint(scene: Phaser.Scene, hint: Hint): void {
  if (getHint(scene) === hint) return;
  hints.set(scene, hint);
  scene.game.events.emit('ss-action-hint');
}
