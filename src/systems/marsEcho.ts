import Phaser from 'phaser';
import type { Player } from '../entities/Player';
import { audio, marsBeatMs } from './audio';

type Pad = { x: number; y: number; width: number };

function pulse(scene: Phaser.Scene, x: number, y: number, width: number, color: number): void {
  const g = scene.add.graphics({ x, y }).setDepth(3);
  // A struck rim and a pair of four-point sparks, behind the scout.
  if (width) {
    g.fillStyle(color, 0.5).fillRect(-width / 2, 0, width, 12);
    g.fillStyle(0xfff9dc).fillRect(-width / 2, 0, width, 4);
  }
  for (const side of [-1, 1]) {
    const cx = side * (width ? width / 2 - 12 : 14);
    const cy = side === 1 ? -24 : -16;
    g.fillStyle(0x231535).fillRect(cx - 5, cy - 13, 10, 26).fillRect(cx - 11, cy - 5, 22, 10);
    g.fillStyle(color).fillRect(cx - 3, cy - 11, 6, 22).fillRect(cx - 9, cy - 3, 18, 6);
    g.fillStyle(0xfff9dc).fillRect(cx - 3, cy - 3, 6, 6);
  }
  scene.tweens.add({
    targets: g, alpha: 0, y: y - 12, duration: marsBeatMs, ease: 'Quad.in',
    onComplete: () => g.destroy(),
  });
}

/** Pad coordinates are the left edge and walkable top, in world pixels.
 * Listen after physics has settled. Only the existing terrain can support the scout. */
export function marsEcho(scene: Phaser.Scene, player: Player, pads: Pad[]): void {
  if (!pads.length) return;
  const ordered = [...pads].sort((a, b) => a.x - b.x);
  const played = new Set<Pad>();
  const waiting = new Set<Pad>();
  const camera = scene.cameras.main;
  const center = (pad: Pad) => pad.x + pad.width / 2;
  const visible = (pad: Pad) => camera.worldView.contains(center(pad), pad.y);
  const answer = (pad: Pad) => pulse(scene, center(pad), pad.y, pad.width, 0x77faff);

  function update() {
    for (const pad of waiting) {
      if (!visible(pad)) continue;
      waiting.delete(pad);
      answer(pad);
    }
    const body = player.body as Phaser.Physics.Arcade.Body;
    if (!body.blocked.down) return;
    const index = ordered.findIndex(p => !played.has(p) && Math.abs(body.bottom - p.y) < 2 &&
      body.right > p.x && body.left < p.x + p.width);
    if (index < 0) return;
    const pad = ordered[index];
    played.add(pad);
    waiting.delete(pad);
    audio.sfx('ting');
    pulse(scene, center(pad), pad.y, pad.width, 0xffc454);

    const next = ordered[index + 1] ?? ordered[index - 1];
    if (!next) return;
    scene.time.delayedCall(marsBeatMs, () => {
      if (visible(next)) return answer(next);
      // Most ledges are more than half a screen apart. Show the reply now
      // and let the receiving pad light up as it scrolls into view.
      const direction = Math.sign(next.x - pad.x);
      pulse(scene, player.x + direction * 108, Math.max(78, player.y - 54), 0, 0x77faff);
      waiting.add(next);
    });
  }

  // Phaser owns the scene clock, tweens and artwork. Reloading Mars gives
  // this visit a fresh set of landing notes without writing to the save.
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, update);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, update);
  });
}
