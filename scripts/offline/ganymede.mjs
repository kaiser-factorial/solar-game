// A sprite-vs-group callback once destroyed Ganymede instead of the bolt.
// The HP bar and barrier stayed up. Check the actual boss on both sides of
// the arena entrance, using real touch shots on a disposable offline guest.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offlineSite, runCase } from './browser.mjs';

const site = await offlineSite();
const guest = JSON.parse(readFileSync(new URL('./moon-cleared-v1.json', import.meta.url)));
for (const id of ['earth', 'mars']) {
  guest.save.orbs.push(id);
  guest.save.planets[id] = { bossDefeated: true };
}
guest.save.hearts = { current: 6, max: 6 };
guest.save.inventory.spaceblaster = 1;

await runCase(site, 'Jupiter bolts keep the boss alive until the last hit',
  { width: 667, height: 375, isMobile: true, isLandscape: true, hasTouch: true }, async page => {
    const tap = async selector => (await page.waitForSelector(selector, { visible: true })).tap();
    await page.evaluate(data => localStorage.setItem('solar-scouts-v1', JSON.stringify(data)), guest);
    await page.reload();
    await tap('#ss-continue');
    await tap('.fb-tools button::-p-text(Worlds)');
    await tap('[aria-label="Land on Jupiter"]');
    const blast = await page.waitForSelector('[data-control="blast"]', { visible: true });
    const point = await blast.clickablePoint();
    const world = await page.evaluateHandle(() => window.__game.scene.getScene('Planet'));
    const boss = await world.evaluateHandle(w => w.boss);
    const until = async (condition, ...args) => {
      const result = await page.waitForFunction(condition, { timeout: 20000 }, world, boss, ...args);
      await result.dispose();
    };
    await until((w, b) => w.planetId === 'jupiter' && b?.body?.blocked.down);
    const full = await boss.evaluate(b => b.maxHp);

    async function checkBoss(awake, hp) {
      const state = await world.evaluate((w, b) => ({
        same: w.boss === b, active: b.active, physics: !!b.body?.enable,
        visible: b.visible && b.alpha > 0 && b.scene === w,
        inFrame: !b.awake || w.cameras.main.worldView.contains(b.x, b.y),
        awake: b.awake, hp: b.hp, wall: !!w.arenaWall?.active,
        bar: window.__game.scene.getScene('HUD').bossBar.visible,
        bolts: w.bolts.countActive(),
      }), boss);
      assert.deepEqual(state, {
        same: true, active: true, physics: true, visible: true, inFrame: true,
        awake, hp, wall: awake, bar: awake, bolts: 0,
      }, 'Unexpected Jupiter encounter state ' + JSON.stringify(state));
    }

    // Skip the trek and isolate the shots from random debris knockback.
    async function place(offset) {
      await world.evaluate((w, offset) => {
        w.player.body.reset(w.arenaX + offset, w.boss.body.bottom - 26);
        w.player.facing = 1;
        w.player.protectUntil(w.elapsed + 12000);
      }, offset);
      await until((w, b, inside) => w.player.body.blocked.down && b.awake === inside, offset > 0);
    }

    async function fire() {
      await until(w => w.elapsed >= w.nextBlasterAt);
      const previous = await world.evaluate(w => {
        // For repeat shots, face the moving boss even on slow devices where
        // its charge can cross the scout between two browser commands.
        if (w.boss.hp < w.boss.maxHp) {
          const facing = w.boss.x > w.arenaX + 200 ? 1 : -1;
          w.player.body.reset(w.boss.x - facing * 160, w.boss.body.bottom - 26);
          w.player.facing = facing;
        }
        return w.nextBlasterAt;
      });
      await page.touchscreen.tap(point.x, point.y);
      await until((w, b, previous) => w.nextBlasterAt > previous &&
        (!b.active || w.bolts.countActive() === 0), previous);
    }

    await place(-16);
    await fire();
    await checkBoss(false, full);
    await place(70);
    await checkBoss(true, full);
    await fire();
    await checkBoss(true, full - 1);
    await fire();
    await checkBoss(true, full - 2);

    // Shorten the fight to one HP. The finishing bolt must release
    // the camera barriers and remove the health bar via normal defeat.
    await boss.evaluate(b => { b.hp = 1; });
    await fire();
    await until((w, b) => !b.active && !w.boss);
    assert.deepEqual(await world.evaluate(w => ({
      left: !!w.arenaWall?.active, right: !!w.farWall?.active,
      bar: window.__game.scene.getScene('HUD').bossBar.visible,
    })), { left: false, right: false, bar: false });
  });
