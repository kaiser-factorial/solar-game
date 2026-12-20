import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offlineSite, runCase } from './browser.mjs';

const worlds = { moon: [442, 1], mars: [988, 1], jupiter: [2470, 3], pluto: [494, 2] };
const route = ['moon', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];
const profiles = page => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)
  .filter(([key]) => key.startsWith('moon-shard:') || key === 'solar-scouts-v1')));
const progress = page => page.evaluate(() => window.__game.scene.getScene('Planet').scout.progress.snapshot());

// A separate disposable guest for each first visit. Seed only the necessary
// wins, without a Spaceblaster, snacks or the target world's shard.
async function land(page, id) {
  const guest = JSON.parse(readFileSync(new URL('./moon-cleared-v1.json', import.meta.url)));
  const earned = route.slice(0, route.indexOf(id));
  const hearts = 3 + earned.length;
  guest.save.orbs = earned;
  guest.save.planets = Object.fromEntries(earned.map(world => [world, { bossDefeated: true }]));
  guest.save.inventory = {};
  guest.save.hearts = { current: hearts, max: hearts };
  await page.evaluate(data => localStorage.setItem('solar-scouts-v1', JSON.stringify(data)), guest);
  await page.reload();
  const tap = async selector => (await page.waitForSelector(selector, { visible: true })).tap();
  await tap('#ss-continue');
  await tap('.fb-tools button::-p-text(Worlds)');
  await tap('[aria-label="Land on ' + id[0].toUpperCase() + id.slice(1) + '"]');
  await page.waitForFunction(id => {
    const w = window.__game.scene.getScene('Planet');
    return w.scene.isActive() && w.planetId === id && w.player?.body.blocked.down;
  }, {}, id);
  const save = await progress(page);
  assert.equal(save.currentPlanet, id);
  assert.deepEqual(save.orbs, earned);
  assert.deepEqual(save.inventory, {});
  return save;
}

// Execute in the browser so a slow automation round trip cannot extend a
// held direction past the end of a short pad. Use the normal keyboard
// adapter and running Arcade world. Only stage the initial trek to the bank.
async function traverse() {
  const w = window.__game.scene.getScene('Planet');
  if (!w.crossing) throw new Error(w.planetId + ' has no guest crossing');
  const { left, right, bankY, pads } = w.crossing;
  const body = w.player.body;
  const route = [{ x: left - 96, y: bankY, width: 96 }, ...pads,
    { x: right, y: bankY, width: 96 }];
  const jumps = [];
  const returns = [];
  const frame = () => new Promise(resolve => w.game.events.once('poststep', resolve));
  const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup',
    { code, cancelable: true, bubbles: true }));
  const arrow = dir => dir > 0 ? 'ArrowRight' : 'ArrowLeft';
  const x = () => body.center.x;
  const feet = () => body.bottom;
  const grounded = () => body.blocked.down && body.velocity.y === 0;
  const check = (ok, label) => {
    if (!ok) throw new Error(w.planetId + ' ' + label + ' ' + JSON.stringify({
      x: x(), feet: feet(), vx: body.velocity.x, vy: body.velocity.y, jumps, returns,
    }));
  };
  async function wait(test, label) {
    const deadline = w.elapsed + 4800;
    for (let i = 0; i < 600; i++) {
      await frame();
      if (test()) return;
      if (w.elapsed > deadline) break;
    }
    check(false, label);
  }
  // Observe the physics ticks before the next input sample. Waiting
  // for a rendered frame to release an arrow adds a full frame of travel.
  const physics = w.physics.world;
  function steer(dir, target) {
    const release = () => {
      if (dir * (target - x()) > 0) return;
      key(arrow(dir), false);
      physics.off('worldstep', release);
    };
    key(arrow(dir), true);
    physics.on('worldstep', release);
    return () => {
      key(arrow(dir), false);
      physics.off('worldstep', release);
    };
  }

  async function walkTo(target) {
    if (Math.abs(target - x()) < 12) return;
    const dir = Math.sign(target - x());
    const release = steer(dir, target - dir * 10);
    await wait(() => dir * (target - x()) <= 10 && grounded() && body.velocity.x === 0, 'walk to ' + target);
    release();
    check(Math.abs(x() - target) <= 26, 'overshot takeoff at ' + target);
  }

  async function jump(from, to, dir) {
    const edge = dir > 0 ? from.x + from.width : from.x;
    await walkTo(edge - dir * 28);
    check(grounded() && Math.abs(feet() - from.y) < 2, 'wrong starting surface');
    const target = dir > 0 ? to.x + 26 : to.x + to.width - 26;
    const start = x();
    let rise = 0;
    const track = () => { rise = Math.max(rise, from.y - feet()); };
    physics.on('worldstep', track);
    const release = steer(dir, target);
    key('Space', true);
    key('Space', false);
    await wait(() => rise > 16 && grounded(), 'jump from ' + edge + ' toward ' + target);
    release();
    physics.off('worldstep', track);
    await frame();
    jumps.push({ dir, start, end: x(), takeoff: from.y, rise });
    check(Math.abs(feet() - to.y) < 2 && body.left >= to.x && body.right <= to.x + to.width,
      'missed landing ' + JSON.stringify(to));
  }

  async function miss(bank, dir) {
    const health = w.scout.progress.snapshot().hearts.current;
    await walkTo(bank - dir * 28);
    let fall = 0;
    const track = () => { fall = Math.max(fall, feet() - bankY); };
    physics.on('worldstep', track);
    key(arrow(dir), true);
    await wait(() => fall > 8 && grounded() && dir * (bank - x()) >= body.halfWidth,
      'miss did not return to the approach bank ' + bank);
    physics.off('worldstep', track);
    // Keep holding the same direction through recovery. A timed input
    // lock would send the scout straight back into the gap on expiry.
    const safe = x();
    const recovered = w.elapsed;
    await wait(() => {
      check(grounded() && Math.abs(x() - safe) < 1 && Math.abs(feet() - bankY) < 2,
        'held direction caused a second fall');
      return w.elapsed >= recovered + 1200;
    }, 'held recovery');
    key(arrow(dir), false);
    await frame();
    check(w.scout.progress.snapshot().hearts.current === health, 'miss cost health');
    returns.push({ bank, safe, fall });
  }

  check(w.boss?.active && !w.boss.awake && Math.abs(x() - w.rocketX) < 60, 'not a normal rocket landing');
  check(!w.scout.progress.hasAbility('spaceblaster') && !w.player.isPowered(w.elapsed), 'power-up active');
  check(pads.length > 0 && left < right, 'missing channel');
  check(!w.children.list.some(c => c.data?.get('kind') && c.x > left && c.x < right), 'pickup over gap');
  w.player.body.reset(left - 28, bankY - 26);
  await wait(grounded, 'initial bank');
  try {
    for (let i = 1; i < route.length; i++) await jump(route[i - 1], route[i], 1);
    await miss(right, -1);
    for (let i = route.length - 1; i > 0; i--) await jump(route[i], route[i - 1], -1);
    await miss(left, 1);
  } finally {
    key('ArrowRight', false);
    key('ArrowLeft', false);
  }
  return { jumps, returns, gravity: w.physics.world.gravity.y };
}

const site = await offlineSite();
for (const [id, [gravity, count]] of Object.entries(worlds)) {
  await runCase(site, id + ' guest crossing, every pad both ways and safe misses from each bank',
    { width: 844, height: 390, hasTouch: true, isMobile: true, isLandscape: true }, async page => {
      if (process.env.MOON_QA_RENDERER === 'canvas') {
        await page.evaluateOnNewDocument(() => {
          Object.defineProperty(window, 'WebGLRenderingContext', { value: undefined });
        });
      }
      const before = await land(page, id);
      const stored = await profiles(page);
      const result = await page.evaluate(traverse);
      assert.ok(Math.abs(result.gravity - gravity) < .001, id + ' gravity');
      assert.equal(result.jumps.length, 2 * (count + 1), id);
      assert.equal(result.returns.length, 2, id);
      // Arcade applies gravity before each 1/60 s displacement. World
      // bounds stop the 42 px scout early on low-gravity jumps.
      const n = Math.floor(630 * 60 / gravity);
      const freeRise = 630 * n / 60 - gravity * n * (n + 1) / 7200;
      for (const { takeoff, rise } of result.jumps) {
        const expected = Math.min(freeRise, takeoff - 42);
        assert.ok(Math.abs(rise - expected) < 5, id + ' measured rise ' + rise + ', expected ' + expected);
      }
      assert.deepEqual(await progress(page), before, id + ' crossing changed progress');
      assert.deepEqual(await profiles(page), stored, id + ' crossing rewrote a profile');
      const peak = Math.max(...result.jumps.map(j => j.rise));
      console.log(' ', id, result.jumps.length, 'jumps, two safe returns, peak rise', Math.round(peak), 'px');
    });
}
