import type Phaser from 'phaser';
import type { SecretDef } from '../contracts/game';
import { txt } from '../systems/ui';

const SILVER = 0xb2c5dc;
const DARK = 0x11162e;
const LIGHT = 0xfff4c0;
const MINT = 0x72ffdf;
const GOLD = 0xffbf61;

/** A floor-anchored 64 × 96 foreground seal. Collision belongs to Planet. */
export class MoonGate {
  private readonly face: Phaser.GameObjects.Graphics;
  private readonly glint: Phaser.GameObjects.Star;
  private readonly message: Phaser.GameObjects.Text;
  private lastRebuff = -Infinity;
  private open = false;
  private completed = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly secret: SecretDef,
    x: number,
    floorY: number,
    open: boolean,
    completed: boolean
  ) {
    this.face = scene.add.graphics({ x, y: floorY }).setDepth(2);
    this.glint = scene.add.star(x, floorY - 83, 4, 3, 10, LIGHT).setDepth(3);
    scene.tweens.add({ targets: this.glint, alpha: 0.35, scale: 0.58, duration: 800, yoyo: true, repeat: -1 });
    this.message = txt(scene, x, floorY - 119, '', 18, '#fff4c0')
      .setBackgroundColor('#0a1025').setPadding(10, 6).setDepth(12).setVisible(false);
    this.setOpen(open, completed);
  }

  setOpen(open: boolean, completed: boolean): void {
    this.open = open;
    this.completed = completed;
    const vault = this.secret.requires?.ability === 'spaceblaster';
    const tint = open ? MINT : vault ? GOLD : SILVER;
    const g = this.face.clear();
    const box = (c: number, x: number, y: number, w: number, h: number) => g.fillStyle(c).fillRect(x, y, w, h);
    // A stepped lintel frames a scout-sized gap. Both sides stay visible
    // even when the player's sprite covers the lock.
    box(DARK, -32, -74, 64, 74);
    box(DARK, -24, -84, 48, 12);
    box(DARK, -16, -94, 32, 10);
    box(tint, -28, -74, 56, 6);
    box(tint, -20, -82, 40, 8);
    for (const edge of [-29, 21]) {
      box(0x56627f, edge, -68, 8, 68);
      for (const y of [-68, -40, -12]) box(tint, edge, y, 8, 9);
    }
    if (open) {
      box(0x05091c, -21, -68, 42, 68);
      for (let i = 0; i < 3; i++) box(i === 2 ? MINT : 0x448484, -12 - 5 * i, -18 + 7 * i, 24 + 10 * i, 4);
      if (completed) {
        // A persistent tick marks a collected reward independently of color.
        g.lineStyle(5, MINT).beginPath().moveTo(-10, -87).lineTo(-3, -80).lineTo(11, -94).strokePath();
      }
    } else if (vault) {
      box(0x4f4260, -20, -68, 40, 68);
      for (const y of [-60, -18]) {
        box(DARK, -32, y, 64, 14);
        box(GOLD, -32, y, 64, 8);
        for (const x of [-26, 22]) box(DARK, x, y + 2, 4, 4);
      }
      // Recessed receiver matches a horizontal bolt at the scout's waist.
      box(DARK, -20, -43, 40, 22);
      box(LIGHT, -13, -38, 19, 9);
      box(LIGHT, -10, -29, 6, 6);
      box(GOLD, 6, -36, 9, 5);
    } else {
      box(0x596789, -20, -68, 40, 68);
      g.lineStyle(6, DARK).beginPath().moveTo(8, -68).lineTo(-2, -50)
        .lineTo(10, -41).lineTo(-13, -16).lineTo(-7, 0).strokePath();
      // Angled sword and impact rays read even with the glint at minimum.
      g.lineStyle(6, LIGHT).beginPath().moveTo(-12, -21).lineTo(11, -48).strokePath();
      g.lineStyle(4, GOLD).beginPath().moveTo(-15, -34).lineTo(-1, -22).strokePath();
      box(LIGHT, 9, -61, 4, 8);
      box(LIGHT, -4, -54, 8, 4);
    }
    this.glint.setVisible(!completed);
  }

  hint(near: boolean, hasAbility: boolean, advice = ''): void {
    this.message.setVisible(near);
    if (!near) return;
    const text = advice || (this.open
      ? this.completed ? 'Cleared! Tap Enter or press E' : 'Tap Enter or press E'
      : hasAbility && this.secret.requires?.ability === 'spaceblaster'
        ? 'Blast the lock from the side!' : this.secret.clue);
    if (this.message.text !== text) this.message.setText(text);
  }

  flash(accepted: boolean): void {
    // A single sword swing can overlap the receiver for several physics ticks.
    if (!accepted) {
      if (this.scene.time.now - this.lastRebuff < 180) return;
      this.lastRebuff = this.scene.time.now;
    }
    const pulse = this.scene.add.graphics({ x: this.face.x, y: this.face.y - 36 }).setDepth(6);
    pulse.lineStyle(4, accepted ? MINT : GOLD);
    if (accepted) {
      pulse.strokeRect(-23, -35, 46, 71);
    } else {
      for (let i = 0; i < 8; i++) {
        const dx = Math.sin(i * Math.PI / 4);
        const dy = Math.cos(i * Math.PI / 4);
        pulse.lineBetween(dx * 20, dy * 20, dx * 32, dy * 32);
      }
    }
    this.scene.tweens.add({
      targets: pulse, alpha: 0, scale: 1.5, duration: 320,
      onComplete: () => pulse.destroy(),
    });
  }
}
