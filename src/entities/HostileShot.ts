import Phaser from 'phaser';
import { BALANCE } from '../systems/balance';

/** Keep the eyes upright. A broken streak behind the body signals its direction,
 * even as gravity bends a shot back down. The streak has no physics body. */
export function addHostileTrail(shot: Phaser.Physics.Arcade.Image | Phaser.Physics.Arcade.Sprite): void {
  const scene = shot.scene;
  const trail = scene.add.image(shot.x, shot.y, 'debris-trail').setOrigin(1, 0.5).setDepth(5).setVisible(false);
  const follow = (time: number) => {
    // An earlier listener can clear the group during this same event dispatch.
    if (!shot.body || !trail.scene) return;
    const { x, y } = shot.body.velocity;
    const speed = Math.hypot(x, y);
    trail.setVisible(shot.active && shot.visible && shot.body.enable && speed > 30);
    if (!trail.visible) return;
    trail.setPosition(shot.x - 8 * x / speed, shot.y - 8 * y / speed);
    trail.setRotation(Math.atan2(y, x));
    trail.scaleX = Math.min(1, speed / 140) * (0.9 + 0.1 * Math.sin(time / 42));
  };

  // Arcade has copied the body's new position back to the sprite by POST_UPDATE.
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, follow);
  shot.once(Phaser.GameObjects.Events.DESTROY, () => {
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, follow);
    trail.destroy();
  });
}

/** One arcing shot for a monster, a boss throw, or one ray of a spread. */
export function launchHostileShot(
  scene: Phaser.Scene,
  group: Phaser.Physics.Arcade.Group,
  x: number,
  y: number,
  targetX: number,
  targetY: number
): Phaser.Physics.Arcade.Image {
  const dx = targetX - x;
  const dy = targetY - y;
  const shot = scene.physics.add.image(x, y, 'debris').setDepth(6);
  group.add(shot); // Arcade groups reset velocity and gravity when adding a body.
  const body = shot.body as Phaser.Physics.Arcade.Body;

  // Give nearby scouts time to dodge. Beyond 1.5 s of travel (330 px), arc
  // toward a point on the same ray so a distant target cannot force a huge lob.
  const travel = Math.max(0.8, Math.hypot(dx, dy) / BALANCE.bossRockSpeed);
  const flight = Math.min(1.5, travel);
  const world = scene.physics.world;
  const gravity = 380; // px/s² for the projectile alone, including on Jupiter.
  body.setAllowGravity(true);
  body.setGravityY(gravity - world.gravity.y);

  // Solve for the launch velocity once. Arcade applies gravity before moving
  // on each fixed step, so the mean added velocity includes half a step.
  const lift = 0.5 * gravity * (flight + 1 / world.fps);
  body.setVelocity(dx / travel, dy / travel - lift);
  addHostileTrail(shot);
  return shot;
}
