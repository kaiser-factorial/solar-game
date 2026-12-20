import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { offlineSite, runCase } from './browser.mjs';

const site = await offlineSite();
const phone = { width: 844, height: 390, hasTouch: true, isMobile: true, isLandscape: true };
const guest = JSON.parse(readFileSync(new URL('./moon-cleared-v1.json', import.meta.url)));
for (const id of ['earth', 'mars', 'jupiter', 'saturn', 'uranus']) {
  guest.save.orbs.push(id);
  guest.save.planets[id] = { bossDefeated: true, treasureFound: 2 };
}
guest.save.hearts = { current: 9, max: 9 };
guest.save.inventory.spaceblaster = 1;

const saved = page => page.evaluate(() => {
  const profile = localStorage.getItem('moon-shard:v2:active-guest');
  const { owner, save } = JSON.parse(localStorage.getItem('moon-shard:v2:guest:' + profile));
  return { owner, save };
});

for (const name of ['Mars', 'Jupiter', 'Uranus']) {
  const label = name + ' cleared arena lets the scout fly home with progress intact';
  test(label, () => runCase(site, label, phone, async page => {
    const tap = async selector => (await page.waitForSelector(selector, { visible: true })).tap();
    if (process.env.MOON_QA_RENDERER === 'canvas') {
      await page.evaluateOnNewDocument(() => {
        Object.defineProperty(window, 'WebGLRenderingContext', { value: undefined });
      });
    }
    await page.evaluate(data => localStorage.setItem('solar-scouts-v1', JSON.stringify(data)), guest);
    await page.reload();
    await tap('#ss-continue');
    await tap('.fb-tools button::-p-text(Worlds)');
    const before = await saved(page);
    const id = name.toLowerCase();
    assert.ok(before.save.orbs.includes(id) && before.save.planets[id].bossDefeated);
    await tap('[aria-label="Land on ' + name + '"]');
    const fly = '[data-control="interact"][data-hint="Fly"]';
    await page.waitForSelector(fly, { visible: true });
    const world = await page.evaluateHandle(() => window.__game.scene.getScene('Planet'));
    const until = (predicate, ...args) => page.waitForFunction(predicate, { timeout: 20000 }, world, ...args);
    await until((w, id) => w.planetId === id && w.player.body.blocked.down, id);
    assert.equal(await world.evaluate(w => !!w.boss), false, 'Boss returned on landing');

    // Skip the trek, starting on the last high tile before the drop. Isolate
    // the walk from random debris. Death would teleport us back to the rocket.
    const launch = await world.evaluate(w => {
      const { width, height } = w.physics.world.bounds;
      const tile = width / w.heights.length;
      const x = w.arenaX - 2.5 * tile;
      const top = height - tile * w.heights[Math.floor(x / tile)];
      w.player.protectUntil(w.elapsed + 12000);
      w.player.body.reset(x, top - 26);
      return { top, rocket: w.rocketX };
    });
    await until((w, selector) => w.player.body.blocked.down && !document.querySelector(selector), fly);
    const right = await page.waitForSelector('[data-control="right"]', { visible: true });
    const { x, y } = await right.clickablePoint();
    const finger = await page.touchscreen.touchStart(x, y);
    try {
      await until(w => w.player.x >= w.arenaX + 72);
    } finally {
      await finger.end();
    }
    await until(w => w.player.body.blocked.down && !w.player.body.velocity.x);
    const stopped = await world.evaluate(w => w.elapsed);
    await until((w, t) => w.elapsed > t + 600, stopped);
    const arrival = await world.evaluate((w, selector) => ({
      x: w.player.x, arena: w.arenaX, feet: w.player.body.bottom, rocket: w.rocketX,
      hull: w.rocketSprite.visible && w.rocketSprite.alpha > 0 && w.rocketSprite.x === w.rocketX &&
        w.cameras.main.worldView.contains(w.rocketSprite.x, w.rocketSprite.y),
      hint: !!document.querySelector(selector),
      boss: !!(w.boss || w.pendingShard || w.arenaWall || w.farWall ||
        w.game.scene.getScene('HUD').bossBar.visible),
    }), fly);
    assert.ok(arrival.x > arrival.arena && arrival.feet > launch.top, 'Scout did not descend into arena');
    assert.equal(arrival.boss, false, 'Encounter restarted inside cleared arena');
    assert.ok(arrival.rocket !== launch.rocket && arrival.hull && arrival.hint,
      'Missing return flight ' + JSON.stringify(arrival));
    await tap(fly);
    await page.waitForSelector('.fb-tools', { visible: true });
    await page.waitForFunction(() => window.__game.scene.isActive('StarMap') &&
      !window.__game.scene.isActive('Planet'));
    assert.deepEqual(await saved(page), before, 'Return flight changed the guest or progress');
  }));
}
