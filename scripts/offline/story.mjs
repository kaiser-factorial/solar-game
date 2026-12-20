import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offlineSite, runCase } from './browser.mjs';

const site = await offlineSite();
const phone = { width: 667, height: 375, isMobile: true, isLandscape: true, hasTouch: true };
const find = (page, selector) => page.waitForSelector(selector, { visible: true });
const tap = async (page, selector) => (await find(page, selector)).tap();
const chapter = (page, id) => find(page, '[data-story-page="' + id + '"]');

// Count even idempotent writes, and simulate quota only on this guest.
const storage = page => page.evaluate(() => {
  if (!window.storyStore) {
    const key = 'moon-shard:v2:guest:' + localStorage.getItem('moon-shard:v2:active-guest');
    const store = window.storyStore = { key, writes: 0, full: false };
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, value) {
      if (this === localStorage) {
        store.writes++;
        if (store.full && k === key) throw new DOMException('Full', 'QuotaExceededError');
      }
      return set.call(this, k, value);
    };
  }
  return { writes: window.storyStore.writes, data: { ...localStorage } };
});

async function land(page, name) {
  await tap(page, '.fb-tools button::-p-text(Worlds)');
  await tap(page, '[aria-label="Land on ' + name + '"]');
  await find(page, '[data-control="pause"]');
}

async function openBook(page, latest) {
  await find(page, '.fb-gems');
  const before = await storage(page);
  await tap(page, '[data-open-story]');
  const entry = await chapter(page, latest);
  assert.ok(await entry.evaluate(el => el.innerText.trim().length > 0), 'Blank chapter ' + latest);
  assert.equal(await page.$('[data-story-next]:enabled'), null, 'Unplayed chapter available');
  return before;
}

async function backToJournal(page, before) {
  await tap(page, '[data-story-back]');
  await find(page, '.fb-gems');
  assert.deepEqual(await storage(page), before, 'Reading the story changed stored progress');
}

await runCase(site, 'Moon opening allows movement and freezes with Pause', phone, async page => {
  await tap(page, '#ss-guest');
  await tap(page, 'button::-p-text(BLAST OFF)');
  await land(page, 'Moon');
  const opening = '[data-signal="opening"]';
  await find(page, opening);
  const right = await find(page, '[data-control="right"]');
  const { x, y } = await right.clickablePoint();
  const finger = await page.touchscreen.touchStart(x, y);
  await page.waitForFunction(() => window.__game.scene.getScene('Planet').player.body.velocity.x > 0);
  await find(page, opening);
  await finger.end();

  await tap(page, '[data-control="pause"]');
  await page.waitForFunction(() => window.__game.scene.isPaused('Planet'));
  const clock = () => page.evaluate(() => window.__game.scene.getScene('Planet').elapsed);
  const paused = await clock();
  const signal = await page.$eval(opening, el => el.innerHTML);
  await tap(page, 'dialog[open] [role="tab"]::-p-text(Journal)');
  const before = await openBook(page, 'opening');
  assert.equal(await page.$('[data-story-prev]:enabled'), null);
  await backToJournal(page, before);
  assert.equal(await clock(), paused, 'Moon clock advanced under the Journal');
  assert.equal(await page.$eval(opening, el => el.innerHTML), signal, 'Radio advanced during Pause');
  await tap(page, 'dialog[open] header button::-p-text(Resume)');
  await page.waitForFunction(t => window.__game.scene.getScene('Planet').elapsed > t, {}, paused);
  await page.waitForFunction((selector, old) => {
    const radio = document.querySelector(selector);
    return radio && radio.innerHTML !== old;
  }, {}, opening, signal);
});

// Land on the first floating pad. Its sprite center is half a tile below
// the actual surface. The second graphic should answer one beat later.
async function checkMars(page) {
  await land(page, 'Mars');
  const world = await page.evaluateHandle(() => window.__game.scene.getScene('Planet'));
  const flashes = await world.evaluateHandle(w => {
    const pad = w.ground.getChildren().find(tile => tile.body.bottom < w.physics.world.bounds.bottom);
    const marks = [];
    w.events.on('addedtoscene', function record(art) {
      if (art.type !== 'Graphics') return;
      marks.push({ time: w.elapsed, x: art.x, y: art.y });
      if (marks.length === 2) w.events.off('addedtoscene', record);
    });
    w.player.protectUntil(w.elapsed + 5000);
    w.player.body.reset(pad.x, pad.body.top - 50);
    return marks;
  });
  await page.waitForFunction(marks => marks.length >= 2, { timeout: 20000 }, flashes);
  const [strike, echo] = await flashes.jsonValue();
  assert.equal(strike.y, await world.evaluate(w => w.player.body.bottom));
  assert.ok(echo.time > strike.time && echo.x > strike.x, 'Missing timed answer ahead of the first pad');
  await world.evaluate(w => { w.player.body.reset(w.spawnPoint.x, w.spawnPoint.y); });
  // At this size Fly sits over unlocked Uranus on the next screen. Keep
  // the finger down across several ticks to catch accidental second trips.
  const fly = await find(page, '[data-control="interact"][data-hint="Fly"]');
  const { x, y } = await fly.clickablePoint();
  const finger = await page.touchscreen.touchStart(x, y);
  try {
    const start = await world.evaluate(w => w.elapsed);
    await page.waitForFunction((w, t) => !w.scene.isActive() || w.elapsed > t + 100, {}, world, start);
    assert.ok(await world.evaluate(w => w.scene.isActive() && w.planetId === 'mars'), 'Flew before lift');
  } finally {
    await finger.end();
  }
  await find(page, '.fb-tools');
  assert.ok(await page.evaluate(() => window.__game.scene.isActive('StarMap')), 'Fly opened a second world');
}

// Skip the trek, but fire the finishing shot and use real physics overlaps.
// Defeating the Warden and a failed save must both leave the last page locked.
async function winPluto(page) {
  const world = await page.evaluateHandle(() => window.__game.scene.getScene('Planet'));
  await page.waitForFunction(w => w.planetId === 'pluto' && w.boss?.body?.blocked.down, {}, world);
  await world.evaluate(w => {
    w.player.body.reset(w.arenaX + 65, w.boss.body.bottom - 26);
    w.player.protectUntil(w.elapsed + 12000);
    w.player.facing = 1;
    w.boss.hp = 1;
  });
  await page.waitForFunction(w => w.boss.awake && w.player.body.blocked.down, {}, world);
  await tap(page, '[data-control="blast"]');
  await page.waitForFunction(w => !w.boss && w.pendingShard, {}, world);
  assert.equal(await page.$('[data-story-page]'), null, 'Ending before collecting the shard');

  // The last orb is the shard. A temporary power-up may still be on the ground.
  const shard = await world.evaluateHandle(w => w.children.list.findLast(c => c.active && c.texture?.key === 'orb'));
  const overlap = () => page.evaluate((w, s) => { w.player.body.reset(s.x, s.y); }, world, shard);
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem(window.storyStore.key)).save);
  await page.evaluate(() => { window.storyStore.full = true; });
  await overlap();
  await page.waitForFunction((w, s) => !s.active && w.pendingShard, {}, world, shard);
  await find(page, '[data-save-warning]');
  assert.equal(await page.$('[data-story-page]'), null, 'Ending after rejected shard save');
  assert.ok(!(await saved()).orbs.includes('pluto'));
  await world.evaluate(w => {
    w.player.body.reset(w.arenaX + 30, 410);
    window.storyStore.full = false;
  });
  await page.waitForFunction(s => s.active, { timeout: 20000 }, shard);
  await overlap();
  await chapter(page, 'pluto');
  assert.ok(await page.evaluate(() => window.__game.scene.isPaused('Planet')));
  const save = await saved();
  assert.ok(save.orbs.includes('pluto') && save.planets.pluto.bossDefeated);
}

await runCase(site, 'outer route, Mars echo, Pluto save retry and replay after reload', phone, async page => {
  const guest = JSON.parse(readFileSync(new URL('./moon-cleared-v1.json', import.meta.url)));
  const route = ['earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
  for (const id of route) {
    // Historical saves can contain only a shard or only the win flag.
    if (id !== 'saturn') guest.save.orbs.push(id);
    if (id !== 'jupiter') guest.save.planets[id] = { bossDefeated: true };
  }
  guest.save.hearts = { current: 10, max: 10 };
  guest.save.inventory.spaceblaster = 1;
  await page.evaluate(data => localStorage.setItem('solar-scouts-v1', JSON.stringify(data)), guest);
  await page.reload();
  await tap(page, '#ss-continue');
  await tap(page, '.fb-tools button::-p-text(Journal)');
  const before = await openBook(page, 'neptune');
  // No inner planets or secret rooms were completed.
  for (const id of ['opening', 'moon', ...route.slice(0, -1)].reverse()) {
    await tap(page, '[data-story-prev]');
    await chapter(page, id);
  }
  assert.equal(await page.$('[data-story-prev]:enabled'), null);
  await tap(page, '[data-story-next]');
  await chapter(page, 'moon');
  await backToJournal(page, before);
  await tap(page, 'dialog[open] header button::-p-text(Close)');

  await checkMars(page);
  await land(page, 'Pluto');
  await winPluto(page);
  assert.equal(await page.$('[data-story-ending]'), null);
  assert.ok(await page.$('[data-knock-back]:focus'), 'Space should answer the initial prompt');
  const earned = await storage(page);
  await tap(page, '[data-knock-back]');
  await find(page, '[data-story-ending]');
  assert.deepEqual(await storage(page), earned, 'Answering wrote another save');

  await page.reload();
  await tap(page, '#ss-continue');
  await find(page, '.fb-tools');
  assert.equal(await page.$('[data-story-page]'), null, 'Replayed ending automatically');
  await tap(page, '.fb-tools button::-p-text(Journal)');
  const replay = await openBook(page, 'pluto');
  await find(page, '[data-knock-back]');
  await page.keyboard.press('KeyX');
  await find(page, '[data-story-ending]');
  await backToJournal(page, replay);
});
