import Phaser from 'phaser';
import { addHostileTrail } from './HostileShot';

/** Which way a debris chunk travels — see DebrisDef.direction. */
export type DebrisDirection = 'fall' | 'horizontal';

/**
 * Hazard chunk — no gravity (predictable travel speed). 'fall' rains straight
 * down with a little sideways wobble; 'horizontal' flies flat across the
 * screen from the edge it spawned at. Both the spiked hazard and the dropper's
 * flame keep their own colors on every planet.
 *
 * Adding a body to an Arcade physics group resets its velocity/gravity to the
 * group defaults, so the caller must add() the debris to its group FIRST and
 * then call launch() to set the motion — see PlanetScene's debris spawns.
 */
export class Debris extends Phaser.Physics.Arcade.Sprite {
  damage: number;
  direction: DebrisDirection;
  private speed: number;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    speed: number,
    damage: number,
    _tint: number | null, // Kept for existing planet spawners.
    texture = 'debris',
    direction: DebrisDirection = 'fall'
  ) {
    super(scene, x, y, texture);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.damage = damage;
    this.direction = direction;
    this.speed = speed;
    if (texture === 'debris') addHostileTrail(this);
    this.setDepth(6);
  }

  /** Apply gravity and velocity. Call AFTER adding to a physics group. */
  launch(): this {
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    if (this.direction === 'horizontal') {
      // Fly flat across the screen; the sign of `speed` picks the direction.
      body.setVelocity(this.speed, 0);
      // Face the way it's travelling so an oriented sprite (e.g. a flame) looks right.
      this.setFlipX(this.speed < 0);
    } else {
      body.setVelocity((Math.random() - 0.5) * 40, this.speed);
    }
    return this;
  }
}
