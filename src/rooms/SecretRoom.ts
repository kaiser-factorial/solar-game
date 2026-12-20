import { publishHint } from '../input/hints';
import Phaser from 'phaser';
import type { EventOrigin, PlayerContext, SecretDef, UICommand } from '../contracts/game';
import { Player } from '../entities/Player';
import { audio } from '../systems/audio';
import { BALANCE } from '../systems/balance';
import { ensurePlayerTexture } from '../systems/textures';
import { txt } from '../systems/ui';
import { paintReward, paintRoom } from './art';
import { MOON_LABELS, MOON_ROOMS, type RoomPlan } from './moon';

export interface RoomLaunch {
  secret: SecretDef;
  origin: EventOrigin;
  makePlayer: (scene: Phaser.Scene) => PlayerContext;
  completed: boolean;
  onUI?: (commands: readonly UICommand[]) => void;
  /** The parent owns reactivation, healing after death and safe placement. */
  leave: (died: boolean) => void;
}

const TILE = BALANCE.tile;

export class SecretRoomScene extends Phaser.Scene {
  private visit?: RoomLaunch;
  private scout?: PlayerContext;
  private player!: Player;
  private layout!: RoomPlan;
  private goal!: Phaser.GameObjects.Graphics;
  private hint!: Phaser.GameObjects.Text;
  private claimed = false;
  private touchingGoal = false;
  private leaving = false;
  private elapsed = 0;
  private nextBlast = 0;

  constructor() {
    super('SecretRoom');
  }

  create(visit: RoomLaunch): void {
    const { secret, origin } = visit;
    const layout = MOON_ROOMS[secret.roomId];
    if (!layout || origin.worldId !== secret.roomId) {
      this.leaving = true;
      visit.leave(false);
      return;
    }
    this.visit = visit;
    this.layout = layout;
    this.scout = visit.makePlayer(this);
    this.scout.input.reset('scene');
    const stopWalking = () => this.player.setVelocityX(0);
    this.events.on(Phaser.Scenes.Events.PAUSE, stopWalking);
    this.game.events.on('ss-eat', this.eat, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      publishHint(this, null);
      this.leaving = true;
      this.events.off(Phaser.Scenes.Events.PAUSE, stopWalking);
      this.game.events.off('ss-eat', this.eat, this);
      this.scout?.input.destroy();
      // The callback captures the parent planet. Release it across profile switches.
      this.visit = undefined;
      this.scout = undefined;
    });

    this.elapsed = this.nextBlast = 0;
    this.leaving = this.touchingGoal = false;
    this.claimed = visit.completed ||
      !!this.scout.progress.snapshot().planets.moon?.completedSecrets.includes(secret.id);

    this.physics.world.gravity.y = layout.gravity;
    this.physics.world.setBounds(0, 0, 960, BALANCE.worldHeight);
    paintRoom(this, secret.id, layout);
    const y = layout.floor * TILE;
    const texture = ensurePlayerTexture(this, this.scout.character);
    this.player = new Player(this, layout.spawn * TILE, y - 28, texture, this.scout.progress);

    // Invisible bodies line up with the painted tile tops. Pass through the
    // underside of ledges so a short jump can never trap the player below.
    this.addFloor(0, layout.floor, 30);
    for (const [col, row, width] of layout.platforms) this.addFloor(col, row, width);

    txt(this, 480, 37, MOON_LABELS[secret.id].name, 24).setFontStyle('bold')
      .setBackgroundColor('#0b1026').setPadding(10, 4);
    txt(this, layout.exit * TILE, y - 102, 'Tap Exit or press E', 16, '#adffe9')
      .setBackgroundColor('#0b1026').setPadding(6, 4);
    this.hint = txt(this, 480, 70, '', 18, '#fff4cc').setBackgroundColor('#0b1026').setPadding(8, 4);
    this.hint.setText(layout.vents.length ? 'Jump over the red spikes!' : 'Hop up the crystal steps!');
    const [col, row] = layout.reward;
    this.goal = paintReward(this, secret.id, col * TILE, row * TILE - 40);
    if (this.claimed) this.showSolved();
    else this.tweens.add({ targets: this.goal, y: this.goal.y - 6, yoyo: true, duration: 850, repeat: -1 });
  }

  private addFloor(col: number, row: number, width: number): void {
    const platform = this.physics.add.staticImage((col + width / 2) * TILE, row * TILE + 8, 'tile');
    platform.setDisplaySize(width * TILE, 16).setVisible(false).refreshBody();
    const body = platform.body as Phaser.Physics.Arcade.StaticBody;
    body.checkCollision.down = body.checkCollision.left = body.checkCollision.right = false;
    // Each step in the grotto rings once per visit. Only the cosmetic effect
    // depends on this flag. The stepping stones remain usable in both directions.
    let chime = !this.layout.vents.length && row !== this.layout.floor;
    this.physics.add.collider(this.player, platform, () => {
      if (!chime) return;
      chime = false;
      audio.sfx('pickup');
      const light = this.add.rectangle(platform.x, row * TILE + 2, width * TILE, 4, 0xd7fff7);
      this.tweens.add({ targets: light, y: light.y - 24, alpha: 0, duration: 350, onComplete: () => light.destroy() });
    });
  }

  private leave(died: boolean): void {
    if (this.leaving || !this.scout || !this.visit) return;
    this.leaving = true;
    this.scout.input.reset('scene');
    this.visit.leave(died);
  }

  private showSolved(): void {
    if (!this.visit) return;
    this.claimed = true;
    this.tweens.killTweensOf(this.goal);
    this.goal.destroy();
    const [col, row] = this.layout.reward;
    const check = this.add.graphics({ x: col * TILE, y: row * TILE - 82 });
    check.fillStyle(0x0b1026).fillCircle(0, 0, 18);
    check.lineStyle(5, 0x72ffdf).beginPath().moveTo(-10, 0).lineTo(-3, 7).lineTo(10, -8).strokePath();
    this.hint.setText(`${MOON_LABELS[this.visit.secret.id].reward} found! Tap Exit or press E`);
  }

  private collect(): void {
    if (this.claimed || !this.visit || !this.scout) return;
    const near = Math.abs(this.player.x - this.goal.x) <= 28 && Math.abs(this.player.y - this.goal.y) <= 34;
    // A failed local write can be retried by approaching again. Never
    // dispatch the same claim once per frame while standing on a prize.
    const entered = near && !this.touchingGoal;
    this.touchingGoal = near;
    if (!entered) return;
    const { secret, origin } = this.visit;
    const result = this.scout.progress.claim(origin, secret.rewardId);
    if (result === 'granted' || result === 'already-owned') {
      this.showSolved();
      if (result === 'granted') {
        audio.sfx('orb');
        this.game.events.emit('ss-signal', secret.id);
        this.game.events.emit('ss-celebrate', { variant: 'sparkles', tone: 'success' });
      }
    } else {
      this.hint.setText('Could not save. Step away and try again.');
      audio.sfx('denied');
    }
  }

  private eat(id?: string): void {
    if (this.leaving || !this.scout || !this.visit) return;
    const result = this.scout.progress.eat(id);
    if (result?.kind === 'powerup') this.player.activatePower(this.elapsed);
    audio.sfx(result ? 'eat' : 'denied');
  }

  private checkVents(): void {
    if (!this.layout.vents.length || !this.scout) return;
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    if (body.bottom < this.layout.floor * TILE - 16) return;
    const onSpike = this.layout.vents.some(c => body.right > c * TILE && body.left < (c + 1) * TILE);
    if (!onSpike) return;
    const dead = this.scout.progress.damage(0.5) === 'dead';
    audio.sfx(dead ? 'die' : 'hurt');
    if (dead) this.leave(true);
    else {
      body.reset(this.layout.spawn * TILE, this.layout.floor * TILE - 28);
      this.scout.input.reset('scene');
      this.cameras.main.flash(160, 210, 40, 80);
    }
  }

  update(_time: number, delta: number): void {
    if (this.leaving || !this.scout || !this.visit) return;
    this.elapsed += delta;
    const frame = this.scout.input.sample(this.game.loop.frame);
    if (frame.ui.length) {
      this.visit.onUI?.(frame.ui);
      if (frame.ui.some(command => command !== 'toggleSound')) return;
    }
    const { moveX, aimX, aimY, presses } = frame;
    const nearExit = Math.abs(this.player.x - this.layout.exit * TILE) < 68 &&
      this.player.y > this.layout.floor * TILE - 96;
    const canExit = nearExit || this.claimed;
    publishHint(this, canExit ? 'Exit' : null);
    if (presses.includes('interact') && canExit) {
      this.leave(false);
      return;
    }
    if (presses.includes('eat')) this.eat();
    const attack = this.player.applyIntent({
      moveX, aimX, aimY, jump: presses.includes('jump'), attack: presses.includes('attack'),
      interact: false,
    }, this.elapsed);
    if (attack) {
      const dir = this.player.facing;
      const swipe = this.add.image(this.player.x + 30 * dir, this.player.y, 'slash').setFlipX(dir < 0).setDepth(6);
      audio.sfx('attack');
      this.time.delayedCall(BALANCE.attackDurationMs, () => swipe.destroy());
    }
    if (presses.includes('blast') && this.elapsed >= this.nextBlast && this.scout.progress.hasAbility('spaceblaster')) {
      this.nextBlast = this.elapsed + BALANCE.blasterCooldownMs;
      const dir = this.player.facing;
      const bolt = this.add.image(this.player.x + 20 * dir, this.player.y, 'bolt').setFlipX(dir < 0).setDepth(6);
      audio.sfx('attack');
      this.tweens.add({
        targets: bolt, x: bolt.x + dir * BALANCE.blasterBoltSpeed, duration: 1000, alpha: 0,
        onComplete: () => bolt.destroy(),
      });
    }
    this.collect();
    this.checkVents();
  }
}
