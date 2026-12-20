import Phaser from 'phaser';
import type { Boss } from './Boss';
import type { Player } from './Player';
import { audio } from '../systems/audio';
import { DuelArt } from './DuelArt';

type Phase = 'ready' | 'warn' | 'rush' | 'seed' | 'return' | 'open' | 'recover';
export type Encounter = 'lunar-charge' | 'vine-knot';

/** Two introductory encounters. All deadlines run on the parent planet's
 * visit clock. No wall timers, extra inputs or permanent progress flags. */
export class EarlyBossFight {
  phase: Phase = 'ready';
  seed?: Phaser.GameObjects.Image;
  private until = 0;
  private since = 0;
  private direction = -1;
  private jumped = false;
  private clipped = false;
  private art: DuelArt;
  private readonly left: number;
  private readonly right: number;

  constructor(private boss: Boss, private pattern: Encounter, min: number, max: number) {
    this.art = new DuelArt(boss);
    this.left = min + 56;
    this.right = max;
  }

  get open() { return this.phase === 'open'; }
  get hint() {
    if (this.open || this.phase === 'seed') return 'Sword';
    if (this.phase === 'rush' || (this.phase === 'warn' && this.pattern === 'lunar-charge')) return 'Jump';
    return null;
  }

  private set(phase: Phase, time: number, duration: number) {
    this.phase = phase;
    this.since = time;
    this.until = time + duration;
  }

  start(time: number) {
    this.set('ready', time, 1800);
    this.boss.setVelocityX(0);
  }

  /** Only the committed dash can hurt by contact. A collision spoils this
   * attempt even if the scout still has temporary invulnerability. */
  contact(): boolean {
    if (this.phase !== 'rush' || this.clipped) return false;
    this.clipped = true;
    return true;
  }

  /** The blade can cut a tether or hit its exposed flower. Bolts cannot
   * sever the knot. The caller still deduplicates hits against the boss. */
  slash(body: Phaser.Physics.Arcade.Body, time: number): boolean {
    if (!this.seed || Math.abs(body.center.x - this.seed.x) > body.halfWidth + 23 ||
        Math.abs(body.center.y - this.seed.y) > body.halfHeight + 23) return false;
    if (this.phase === 'seed') {
      this.set('return', time, 450);
      this.seed.setTexture('cut-stem');
      audio.sfx('stomp');
      return false;
    }
    return this.open;
  }

  private removeSeed() {
    this.seed?.destroy();
    this.seed = undefined;
  }

  private expose(time: number) {
    this.set('open', time, this.pattern === 'lunar-charge' ? 5600 : 3200);
    this.seed?.setTexture('warden-bloom');
    this.boss.scene.cameras.main.shake(150, 0.005);
    audio.sfx('stomp');
  }

  private recover(time: number) {
    this.removeSeed();
    this.set('recover', time, 780);
  }

  update(time: number, player: Player, phase: number) {
    const boss = this.boss;
    const body = boss.body as Phaser.Physics.Arcade.Body;
    const floor = body.bottom;
    const moon = this.pattern === 'lunar-charge';
    const late = phase > 1;
    const elapsed = time - this.since;
    body.setVelocityX(0);
    switch (this.phase) {
      case 'ready': {
        // Reset to the far end before each dash. Passing through the
        // recovering boss is safe, including for scouts near a wall.
        if (moon) {
          const goal = this.direction < 0 ? this.right : this.left;
          const remaining = (goal - boss.x) * -this.direction;
          if (remaining > 6) body.setVelocityX(-this.direction * 350);
          else if (goal !== boss.x) body.reset(goal, boss.y);
        }
        if (time >= this.until) {
          this.jumped = this.clipped = false;
          this.set('warn', time, moon ? (late ? 700 : 850) : 1050);
          boss.setFlipX(moon ? this.direction < 0 : player.x < boss.x);
        }
        break;
      }
      case 'warn':
        if (time >= this.until) {
          if (moon) {
            this.set('rush', time, 2600);
          } else {
            // Keep the knot within a normal side swing, on the ground
            // even when a player jumps just before it sprouts.
            const side = player.x > boss.x ? -1 : 1;
            const x = Phaser.Math.Clamp(player.x + side * 55, this.left - 22, this.right + 42);
            this.seed = boss.scene.add.image(x, floor - 32, 'warden-knot').setDepth(6);
            this.set('seed', time, late ? 3100 : 3600);
          }
        }
        break;
      case 'rush': {
        const scout = player.body as Phaser.Physics.Arcade.Body;
        if (Math.abs(player.x - boss.x) < 108 && scout.bottom <= body.top + 3) this.jumped = true;
        const wall = this.direction < 0 ? this.left : this.right;
        if ((wall - boss.x) * this.direction > 0 && time < this.until) {
          body.setVelocityX(this.direction * (late ? 470 : 380));
        } else {
          body.reset(wall, boss.y);
          if (this.jumped && !this.clipped) this.expose(time);
          else this.recover(time);
        }
        break;
      }
      case 'seed':
        if (time >= this.until && this.seed) {
          const { x, y } = this.seed;
          this.recover(time);
          this.art.burst(x, y);
          boss.scene.events.emit('boss-special', { type: 'groundPound', x, y });
        }
        break;
      case 'return':
        if (time >= this.until) this.expose(time);
        break;
      case 'open':
        // Recoil away from the touchscreen controls after hitting a wall.
        if (moon && elapsed < 320) body.setVelocityX(-this.direction * 325);
        if (time >= this.until) this.recover(time);
        break;
      case 'recover':
        if (time >= this.until) {
          this.direction = player.x < (this.left + this.right) / 2 ? -1 : 1;
          this.set('ready', time, moon ? 1550 : 800);
        }
        break;
    }
    this.art.draw(this.pattern, this.phase, this.direction, this.seed, time,
      Phaser.Math.Clamp((time - this.since) / (this.until - this.since), 0, 1));
  }

  destroy() {
    this.removeSeed();
    this.art.destroy();
  }
}
