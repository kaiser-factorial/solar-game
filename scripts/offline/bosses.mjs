import assert from 'node:assert/strict';
import { offlineSite, runCase } from './browser.mjs';

const phone = { width: 844, height: 390, isMobile: true, hasTouch: true };

async function tap(page, selector) {
  const element = await page.waitForSelector(selector, { visible: true });
  await element.tap();
}

async function save(page) {
  return page.evaluate(() => {
    const guest = localStorage.getItem('moon-shard:v2:active-guest');
    return JSON.parse(localStorage.getItem('moon-shard:v2:guest:' + guest)).save;
  });
}

async function fight(page, id) {
  const moon = id === 'moon';
  await tap(page, '.fb-tools button::-p-text(Worlds)');
  await tap(page, moon ? '[aria-label="Land on Moon"]' : '[aria-label="Land on Earth"]');
  await page.waitForSelector('[data-hint="Fly"]', { visible: true });
  const world = await page.evaluateHandle(() => window.__game.scene.getScene('Planet'));
  assert.equal(await world.evaluate(w => w.planetId), id);
  assert.equal(await page.$('[data-control="blast"]'), null, 'Fresh scout should have only a sword');

  // Resolve the real touch targets once. The controls hold their positions as
  // the cue changes. Use the game clock and physics steps, never wall delays.
  const keys = await page.$$eval('[data-control]', buttons => Object.fromEntries(buttons.map(el => {
    const box = el.getBoundingClientRect();
    return [el.dataset.control, [box.x + box.width / 2, box.y + box.height / 2]];
  })));
  const press = name => page.touchscreen.tap(...keys[name]);
  const snapshot = () => world.evaluate(w => ({
    phase: w.boss?.duel?.phase, open: w.boss?.duel?.open, hp: w.boss?.hp, time: w.elapsed,
    x: w.player.x, y: w.player.y, facing: w.player.facing, boss: w.boss?.x, seed: w.boss?.duel?.seed?.x,
  }));
  async function until(label, test, ...args) {
    try {
      const result = await page.waitForFunction(test, { timeout: 20000 }, world, ...args);
      const value = await result.jsonValue();
      await result.dispose();
      return value;
    } catch (cause) {
      throw new Error(id + ' ' + label + ' ' + JSON.stringify(await snapshot()), { cause });
    }
  }

  // Skip the trek, then briefly stand within sword range to test the shield.
  // Never change the boss, its clock, health, inventory or the guest save.
  async function position(where) {
    await world.evaluate((w, where) => {
      const { width, height } = w.physics.world.bounds;
      const tile = width / w.heights.length;
      const x = where === 'shield' ? w.boss.x - 75 : w.arenaX + 70;
      const floor = height - w.heights[Math.floor(x / tile)] * tile;
      w.player.body.reset(x, floor - 26);
    }, where);
    await until('grounded scout', w => w.player.body.blocked.down);
  }

  await until('boss on arena floor', w => w.boss?.body.blocked.down && !w.boss.awake);
  const health = await world.evaluate(w => w.boss.maxHp);
  await position('start');
  await until('sealed arena', w => w.boss.awake && w.arenaWall?.active);
  await until('armored boss at rest', w => w.boss.duel.phase === 'ready' && w.boss.body.velocity.x === 0);
  await position('shield');
  await Promise.all([
    until('sword actually overlaps shield', w => !w.boss.duel.open && w.slashes.getChildren().some(s => {
      const a = s.body;
      const b = w.boss.body;
      return s.active && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    })),
    press('attack'),
  ]);
  await until('end of shield strike', w => w.slashes.countActive() === 0);
  assert.equal((await snapshot()).hp, health, 'Normal sword damage leaked through the shield');
  await position('start');

  // Leave one entire attack unanswered. A timer alone must not open the boss.
  const threat = moon ? 'rush' : 'seed';
  await until('first warning', w => w.boss.duel.phase === 'warn');
  await press('pause');
  await until('pause during encounter', w => w.scene.isPaused());
  const paused = await snapshot();
  const frame = await page.evaluate(() => window.__game.loop.frame);
  await until('browser frames advancing during pause', (_, n) => window.__game.loop.frame >= n + 6, frame);
  assert.deepEqual(await snapshot(), paused, 'Encounter continued under the pause menu');
  await tap(page, 'dialog[open] button::-p-text(Resume)');
  await until('first attack', (w, phase) => w.boss.duel.phase === phase, threat);
  await until('passive attack resolved', (w, phase) => w.boss.duel.phase !== phase, threat);
  assert.equal((await snapshot()).phase, 'recover', 'Boss gave a free opening without a counter');
  assert.equal((await snapshot()).hp, health, 'Passive round damaged boss');

  async function walkTo(x, reach) {
    const start = (await snapshot()).x;
    const dir = start < x ? 1 : -1;
    const [, finger] = await Promise.all([
      until('walk into range', (w, target, dir, reach, start) =>
        w.player.facing === dir && dir * (w.player.x - start) > 0 && dir * (target - w.player.x) <= reach,
      x, dir, reach, start),
      page.touchscreen.touchStart(...keys[dir < 0 ? 'left' : 'right']),
    ]);
    await finger.end();
    // SwiftShader can deliver the release several frames late. Only after
    // actually walking past the target, stage back to a spot just crossed.
    const overshot = await world.evaluate((w, target, dir, reach, start) => {
      if (dir * (w.player.x - target) <= 14) return false;
      const back = Math.min(reach / 2, Math.abs(target - start));
      w.player.body.reset(target - dir * back, w.player.y);
      return true;
    }, x, dir, reach, start);
    if (overshot) console.log('  Restaged scout after delayed release at', id, 'x', Math.round(x));
  }

  async function counter() {
    let podX;
    if (moon) {
      await until('charged jump cue', w => w.boss.duel.phase === 'warn'
        && !!document.querySelector('[data-control="jump"][data-hint="Jump"]'));
      await Promise.all([
        until('airborne during charge', w => w.boss.duel.phase === 'rush' && !w.player.body.blocked.down),
        press('jump'),
      ]);
    } else {
      podX = await until('exposed pod cue', w => w.boss.duel.phase === 'seed' && w.boss.duel.seed?.active
        && document.querySelector('[data-control="attack"][data-hint="Sword"]') && w.boss.duel.seed.x);
      // Arm the observer before sending the input. A slow touchscreen
      // round trip can outlast the short snap-back animation.
      await Promise.all([
        until('snap back after cutting the pod', w => w.boss.duel.phase === 'return'),
        press('attack'),
      ]);
    }
    await until('vulnerable with sword cue', w => w.boss.duel.phase === 'open' && w.boss.duel.open
      && !!document.querySelector('[data-control="attack"][data-hint="Sword"]'));
    if (moon) {
      // Let the Moonster recoil from the wall before choosing where to run.
      await until('land after jumping the charge', w =>
        w.player.body.blocked.down && w.boss.body.velocity.x === 0);
      await walkTo((await snapshot()).boss, 90);
    } else {
      const { seed, boss, x } = await snapshot();
      assert.equal(seed, podX, 'Exposed flower should stay at the cut position');
      assert.ok(Math.abs(seed - x) < 90 && Math.abs(boss - x) > 110,
        'Sword should reach the flower and be out of reach of the Warden');
    }
  }

  // Swing again only after the normal attack cooldown. If the stun ends
  // before the final hit, earn another opening through the same controls.
  let remaining = health;
  for (let round = 1; remaining > 0; round++) {
    assert.ok(round <= health, 'No progress after repeated counters');
    await counter();
    const before = remaining;
    while (remaining > 0) {
      const next = await until('sword ready', w => {
        if (!w.boss?.duel.open) return 'closed';
        return w.elapsed >= w.player.nextAttackAt && w.boss.hp;
      });
      if (next === 'closed') break;
      const [hp] = await Promise.all([
        until('hit exposed target', (w, previous) => {
          if (!w.boss) return 'won';
          return w.boss.hp < previous ? w.boss.hp : !w.boss.duel.open && 'closed';
        }, next),
        press('attack'),
      ]);
      if (hp === 'closed') break;
      remaining = hp === 'won' ? 0 : hp;
      assert.equal(remaining, next - 1, 'Each sword swing deals one hit');
    }
    if (remaining === before) assert.fail('No exposed hit ' + JSON.stringify(await snapshot()));
  }

  await until('barrier drops and shard appears', w => !w.boss && !w.arenaWall?.active
    && w.children.list.some(item => item.active && item.texture?.key === 'orb'));
  const shard = await world.evaluate(w => w.children.list.find(item =>
    item.active && item.texture?.key === 'orb').x);
  await walkTo(shard, 6);
  await until('shard picked up and rocket arrives', w => w.rocketX >= w.arenaX
    && !!document.querySelector('[data-control="interact"][data-hint="Fly"]'));
  assert.equal(await world.evaluate(w => w.spawnPoint.x === w.rocketX), true,
    'A later death must return the scout to the relocated rocket');
  const progress = await save(page);
  assert.equal(progress.planets[id].bossDefeated, true);
  assert.equal(progress.orbs.filter(name => name === id).length, 1);
  await press('interact');
  await page.waitForSelector('.fb-tools', { visible: true });
  await world.dispose();
  console.log('  Defeated', id, 'boss with', health, 'HP and returned with shard');
}

const site = await offlineSite();
await runCase(site, 'touch guest, Moonster charge, Warden pod, shield, pause and both shard saves',
  phone, async page => {
    if (process.env.MOON_QA_RENDERER === 'canvas') {
      // Emulate a device without WebGL in the software-only shell. Expensive
      // shader frames can consume an entire warning between real touch events.
      // Phaser's ordinary Canvas renderer keeps the game clock and physics.
      await page.evaluateOnNewDocument(() => {
        Object.defineProperty(window, 'WebGLRenderingContext', { value: undefined });
      });
      await page.reload();
      await page.waitForSelector('#ss-guest', { visible: true });
      assert.ok(await page.evaluate(() => !!window.__game.canvas.getContext('2d')), 'Canvas fallback unavailable');
      console.log('  Canvas renderer requested for this case');
    }
    await tap(page, '#ss-guest');
    await tap(page, 'button::-p-text(BLAST OFF)');
    await fight(page, 'moon');
    await fight(page, 'earth');
    await page.reload();
    await tap(page, '#ss-continue');
    await page.waitForSelector('.fb-tools', { visible: true });
    const progress = await save(page);
    assert.deepEqual(progress.orbs, ['moon', 'earth']);
    assert.equal(progress.planets.moon.bossDefeated, true);
    assert.equal(progress.planets.earth.bossDefeated, true);
  });
