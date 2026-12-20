import type Phaser from 'phaser';
import type { Player } from '../entities/Player';
import { BALANCE } from '../systems/balance';

// Test the same three 46px sword hitboxes as Planet.createSlash. A forward
// target always wins. An assisted swing never gains reach or an extra hit.
export function assistedSwordAim(player: Player, enemies: Phaser.Physics.Arcade.Group): -1 | 0 | 1 {
  const body = player.body as Phaser.Physics.Arcade.Body;
  const reach = BALANCE.attackReach;
  const canHit = (x: number, y: number) => enemies.getChildren().some(enemy => {
    const b = enemy.body as Phaser.Physics.Arcade.Body | null;
    return enemy.active && b?.enable &&
      x - 23 < b.right && x + 23 > b.left && y - 23 < b.bottom && y + 23 > b.top;
  });
  if (canHit(body.center.x + player.facing * reach, body.center.y)) return 0;
  if (canHit(body.center.x, body.top - reach / 2)) return -1;
  if (canHit(body.center.x, body.bottom + reach / 2)) return 1;
  return 0;
}
