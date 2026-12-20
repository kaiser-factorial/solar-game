import Phaser from 'phaser';
import { BALANCE } from './balance';
import type { Player } from '../entities/Player';

const { tile, worldHeight } = BALANCE;
type Span = { start: number; end: number; color: number; pads: [number, number, number][] };
// Columns are half-open. Each pad is [start column, width in tiles, rise in pixels].
// These stretches avoid both Moon doors and every seeded pickup. The approach
// and exit must each work as a takeoff, even before the scout has a power-up.
const spans: Record<string, Span> = {
  moon:    { start: 84, end: 94, color: 0x83e7ff, pads: [[87, 4, 32]] },
  mars:    { start: 67, end: 78, color: 0xffc15a, pads: [[71, 3, 32]] },
  jupiter: { start: 52, end: 65, color: 0x78f9d6, pads: [[53, 3, 16], [57, 3, 32], [61, 3, 16]] },
  pluto:   { start: 51, end: 69, color: 0xedadff, pads: [[55, 4, 8], [61, 4, 16]] },
};

export function crossingFor(id: string, heights: number[]) {
  const span = spans[id];
  if (!span) return;
  if (id === 'jupiter') {
    // Lift the banks out of the bottom HUD and grade both approaches.
    heights[49] = heights[67] = 3;
    heights.fill(4, 50, 67);
  }
  return new Crossing(span, worldHeight - heights[span.start - 1] * tile);
}

export class Crossing {
  readonly left: number;
  readonly right: number;
  readonly pads: {x: number; y: number; width: number}[];
  private fromLeft = true;
  private heldAtFall = 0;

  constructor(private span: Span, readonly bankY: number) {
    this.left = span.start * tile;
    this.right = span.end * tile;
    this.pads = span.pads.map(([column, width, rise]) =>
      ({ x: column * tile, width: width * tile, y: bankY - rise }));
  }

  gap(column: number) {
    return column >= this.span.start && column < this.span.end;
  }

  overlapsApproach(start: number, width: number) {
    return start + width > this.span.start - 3 && start < this.span.end + 3;
  }

  // Reserve the original spawns first. Moving a Mars enemy off the bank
  // used to put it directly on top of the next one in the sequence.
  clearApproaches(spawns: { col: number }[]) {
    const { start, end } = this.span;
    const occupied = new Set(spawns.map(s => s.col));
    for (const spawn of spawns) {
      if (!this.overlapsApproach(spawn.col, 1)) continue;
      const side = spawn.col < (start + end) / 2 ? -1 : 1;
      let col = side < 0 ? start - 5 : end + 4;
      while (occupied.has(col)) col += side;
      spawn.col = col;
      occupied.add(col);
    }
  }

  nearby(x: number) {
    return x > this.left - 94 && x < this.right + 94;
  }

  mount(scene: Phaser.Scene, player: Player, monsters: Phaser.Physics.Arcade.Group) {
    const { left, right, bankY: rim, pads } = this;
    const accent = this.span.color;
    const ink = 0x100f29;
    const art = scene.add.graphics().setDepth(1);
    // A shaft with receding rock faces, lit seams and crystals below the path.
    const deep = worldHeight - rim;
    art.fillStyle(ink).fillRect(left, rim, right - left, deep);
    for (let step = 0; step < 7; step++) {
      const y = rim + step * deep / 7;
      art.fillStyle(accent, 0.16 - step * 0.021).fillRect(left, y, right - left, Math.ceil(deep / 7));
    }
    for (const direction of [1, -1]) {
      const x = direction === 1 ? left : right;
      for (let i = 0; i * 29 < deep; i++) {
        const y = rim + 29 * i;
        const w = direction * (9 + (i * 13 % 31));
        art.fillStyle(ink).fillTriangle(x, y, x + w, y + 10, x, y + 46);
        art.fillStyle(accent, 0.35).fillTriangle(x, y, x + w, y + 10, x, y + 6);
      }
      // Ground monsters turn before the lip. This barrier only collides
      // with the monster group, never the scout, shots or rewards.
      const rail = scene.add.zone(x - direction * 88, worldHeight / 2, 8, worldHeight);
      scene.physics.add.existing(rail, true);
      scene.physics.add.collider(monsters, rail);
      art.fillStyle(ink).fillRect(x - (direction === 1 ? 36 : 0), rim, 36, 12);
      for (let i = 0; i < 3; i++) {
        art.fillStyle(accent).fillRect(x - direction * (6 + i * 12) - 4, rim, 8, 6);
      }
    }
    for (let i = 0; i < 12; i++) {
      const x = left + (right - left) * (i + 0.5) / 12;
      const h = 16 + i * 37 % Math.floor(deep * 0.45);
      const y = worldHeight - h;
      art.fillStyle(accent, 0.28).fillTriangle(x - 16, worldHeight, x + 4, y, x, worldHeight);
      art.fillStyle(accent, 0.10).fillTriangle(x, worldHeight, x + 4, y, x + 18, worldHeight);
      const mote = scene.add.rectangle(x, y, 4, 4, accent, 0.8).setDepth(2);
      scene.tweens.add({ targets: mote, y: y - 40, alpha: 0, duration: 1200 + i * 98, repeat: -1, delay: i * 137 });
    }
    for (const {x, y, width} of pads) {
      const pad = scene.add.zone(x + width / 2, y + 7, width, 14);
      scene.physics.add.existing(pad, true);
      const body = pad.body as Phaser.Physics.Arcade.StaticBody;
      body.checkCollision.down = body.checkCollision.left = body.checkCollision.right = false;
      scene.physics.add.collider(player, pad);
      // The landing strip never moves. The exhaust pulses below it.
      art.fillStyle(ink).fillRoundedRect(x - 2, y - 2, width + 4, 22, 5);
      art.fillStyle(accent).fillRect(x, y, width, 6);
      art.fillStyle(0xffffff).fillRect(x + 4, y, width - 8, 2);
      for (let k = 4; k < width - 4; k += 16) {
        art.fillStyle(0x65689a).fillRect(x + k, y + 9, 10, 6);
      }
      for (const px of [x + 18, x + width - 18]) {
        art.fillStyle(ink).fillRect(px - 10, y + 17, 20, 8);
        const jet = scene.add.rectangle(px, y + 24, 12, 12, accent, 0.85).setOrigin(0.5, 0).setDepth(2);
        scene.tweens.add({ targets: jet, scaleY: 0.35, alpha: 0.48, duration: 290, yoyo: true, repeat: -1 });
      }
    }
  }

  // A missed jump costs a retry at the last bank, never a heart or treasure.
  // Remember the approach until the player has actually landed on the far side.
  update(player: Player, time: number, moveX: number): boolean {
    const b = player.body as Phaser.Physics.Arcade.Body;
    // A thumb still on the arrow must not run the scout straight off again.
    // Release, turn around or jump to resume without a timed input lock.
    if (moveX !== this.heldAtFall || b.velocity.y < 0) this.heldAtFall = 0;
    if (this.heldAtFall) b.setVelocityX(0);
    if (b.blocked.down) {
      if (b.center.x < this.left) this.fromLeft = true;
      if (b.center.x > this.right) this.fromLeft = false;
    }
    if (b.center.x <= this.left || b.center.x >= this.right || b.bottom < this.bankY + 56) return false;
    const x = this.fromLeft ? this.left - 52 : this.right + 52;
    b.reset(x, this.bankY - 26);
    player.protectUntil(time + 1500);
    this.heldAtFall = moveX;
    return true;
  }
}
