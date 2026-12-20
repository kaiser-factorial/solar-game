import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offlineSite, runCase } from './browser.mjs';

const fixture = readFileSync(new URL('./moon-cleared-v1.json', import.meta.url), 'utf8');
const desktop = { width: 1120, height: 630 };
const phone = { width: 844, height: 390, isMobile: true, hasTouch: true };
const nextSuit = '[aria-label="Next Suit"]';

async function until(page, message, condition, ...args) {
  try {
    const handle = await page.waitForFunction(condition, {}, ...args);
    await handle.dispose();
  } catch (cause) {
    throw new Error(message, { cause });
  }
}

async function press(page, selector) {
  const control = await page.waitForSelector(selector, { visible: true });
  if (page.viewport().hasTouch) await control.tap();
  else await control.click();
}

async function mapReady(page) {
  await until(page, 'Star map did not become playable', () => {
    const { scene } = window.__game;
    return scene.isActive('StarMap') && !!scene.getScene('StarMap').positions.moon;
  });
}

async function land(page, id) {
  if (page.viewport().hasTouch) {
    await press(page, '[data-compact-map] [data-world="' + id + '"]');
  } else {
    const [x, y] = await page.evaluate(id => {
      const map = window.__game.scene.getScene('StarMap');
      const point = map.positions[id];
      const rect = document.querySelector('canvas').getBoundingClientRect();
      return [rect.left + point.x * rect.width / map.scale.width,
        rect.top + point.y * rect.height / map.scale.height];
    }, id);
    await page.mouse.click(x, y);
  }
  await until(page, 'Could not land on ' + id, id => {
    const { scene } = window.__game;
    return scene.isActive('HUD') && scene.getScene('Planet').planetId === id;
  }, id);
}

async function creator(page) {
  await press(page, '#ss-guest');
  await page.waitForSelector(nextSuit, { visible: true });
  const texture = () => page.evaluate(() => window.__game.scene.getScene('CharacterCreator').preview.texture.key);
  const before = await texture();
  await press(page, nextSuit);
  await until(page, 'Suit preview did not change', key =>
    window.__game.scene.getScene('CharacterCreator').preview.texture.key !== key, before);
  const selected = await texture();
  await press(page, 'button::-p-text(BLAST OFF)');
  await mapReady(page);
  assert.equal(await page.$(nextSuit), null, 'Creator controls still mounted on the map');
  await page.reload();
  await press(page, '#ss-continue');
  await mapReady(page);
  await land(page, 'moon');
  const restored = await page.evaluate(() => window.__game.scene.getScene('Planet').player.texture.key);
  assert.equal(restored, selected, 'Reload did not preserve the chosen character');
}

// Use normal controls across the boundary, staging only the long walk and
// the trip back to the rocket. The live Earth fight otherwise seals the exit.
async function arena(page, live) {
  await page.evaluate(() => {
    const planet = window.__game.scene.getScene('Planet');
    const { width, height } = planet.physics.world.bounds;
    const tile = width / planet.heights.length;
    const floor = height - tile * planet.heights[Math.floor(planet.arenaX / tile)];
    planet.player.body.reset(planet.arenaX - 26, floor - 70);
  });
  await page.keyboard.down('ArrowRight');
  try {
    await until(page, 'Player did not cross the arena threshold', () => {
      const planet = window.__game.scene.getScene('Planet');
      return planet.player.x > planet.arenaX + 8;
    });
  } finally {
    await page.keyboard.up('ArrowRight');
  }
  const frame = await page.evaluate(() => window.__game.loop.frame);
  await until(page, 'Game stopped advancing after crossing the arena boundary',
    start => window.__game.loop.frame >= start + 15, frame);
  const status = await page.evaluate(() => {
    const planet = window.__game.scene.getScene('Planet');
    const hud = window.__game.scene.getScene('HUD');
    return { boss: !!planet.boss?.active, awake: !!planet.boss?.awake, wall: !!planet.arenaWall?.active,
      bar: !!hud.bossBar.visible };
  });
  assert.deepEqual(status, { boss: live, awake: live, wall: live, bar: live }, 'Unexpected arena state');
  await page.evaluate(() => {
    const planet = window.__game.scene.getScene('Planet');
    planet.player.body.reset(planet.spawnPoint.x, planet.spawnPoint.y);
  });
}

async function listeners(page, onMap, expected) {
  const counts = await page.evaluate(() => {
    const { scene, events } = window.__game;
    const planet = scene.getScene('Planet').events;
    return {
      wake: scene.getScene('StarMap').events.listenerCount('wake'),
      boss: planet.listenerCount('boss-special'),
      monster: planet.listenerCount('monster-special'),
      bar: events.listenerCount('ss-boss'),
      power: events.listenerCount('ss-activate-power'),
    };
  });
  if (onMap) {
    assert.deepEqual(counts, { wake: 1, boss: 0, monster: 0, bar: 0, power: 0 }, 'Listeners leaked to the map');
  } else {
    assert.equal(counts.wake, 0, 'Map wake handler survived shutdown');
    assert.equal(counts.boss, 1, 'Boss special handler missing or duplicated');
    assert.equal(counts.monster, 1, 'Monster special handler missing or duplicated');
    if (expected) assert.deepEqual(counts, expected, 'Changed listener counts across visits');
  }
  return counts;
}

async function revisit(page) {
  // Seed before boot in this disposable profile. Migration can keep v1 intact.
  const seed = await page.evaluateOnNewDocument(raw => {
    localStorage.clear();
    localStorage.setItem('solar-scouts-v1', raw);
  }, fixture);
  await page.reload();
  await page.removeScriptToEvaluateOnNewDocument(seed.identifier);
  await press(page, '#ss-continue');
  await mapReady(page);
  await listeners(page, true);
  let onPlanet;
  // Leave the first boss asleep, then leave the second awake and sealed.
  for (const [id, cross] of [['earth', false], ['moon', true], ['earth', true], ['moon', true]]) {
    await land(page, id);
    onPlanet = await listeners(page, false, onPlanet);
    const state = await page.evaluate(() => {
      const { scene } = window.__game;
      const planet = scene.getScene('Planet');
      return { boss: !!planet.boss, awake: !!planet.boss?.awake, wall: !!planet.arenaWall,
        bag: !!scene.getScene('HUD').panel };
    });
    assert.deepEqual(state, { boss: id === 'earth', awake: false, wall: false, bag: false },
      'Stale state on landing on ' + id);
    if (cross) await arena(page, id === 'earth');
    // The legacy HUD bag is modeless. Newer modal controls must release
    // input before E can return, so only exercise the old panel when present.
    if (await page.evaluate(() => 'panel' in window.__game.scene.getScene('HUD'))) {
      await page.keyboard.press('KeyI');
      await until(page, 'Bag did not open', () => !!window.__game.scene.getScene('HUD').panel);
    }
    await page.keyboard.down('KeyE');
    try { await mapReady(page); } finally { await page.keyboard.up('KeyE'); }
    await listeners(page, true);
    console.log('  Returned from', id, cross ? 'after arena crossing' : 'before encounter');
  }
}

const site = await offlineSite();
await runCase(site, 'desktop guest creation and reload', desktop, creator);
await runCase(site, 'phone guest creation and reload', phone, creator);
await runCase(site, 'synthetic v1 guest, live Earth and cleared Moon revisits', desktop, revisit);
