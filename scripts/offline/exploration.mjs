import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offlineSite, runCase } from './browser.mjs';

const grotto = { id: 'moon:crack', col: 42, name: 'The Singing Grotto', prize: 'Echo Crescent',
  reward: 'moon:reward:crack' };
const vault = { id: 'moon:vault', col: 119, name: 'The Gravity Vault', prize: 'Gravity Star',
  reward: 'moon:reward:vault' };

async function until(page, label, test, ...args) {
  try {
    const handle = await page.waitForFunction(test, {}, ...args);
    await handle.dispose();
  } catch (cause) {
    throw new Error(label, { cause });
  }
}

async function press(page, selector) {
  const button = await page.waitForSelector(selector, { visible: true });
  if (page.viewport().hasTouch) await button.tap();
  else await button.click();
}

const control = name => '[data-control="' + name + '"]';
async function action(page, name, key) {
  if (page.viewport().hasTouch) await press(page, control(name));
  else await page.keyboard.press(key);
}

// Each contact must end independently, including a jump while holding Right.
async function hold(page, name, key) {
  if (!page.viewport().hasTouch) {
    await page.keyboard.down(key);
    return () => page.keyboard.up(key);
  }
  const button = await page.waitForSelector(control(name), { visible: true });
  const { x, y } = await button.clickablePoint();
  const finger = await page.touchscreen.touchStart(x, y);
  return () => finger.end();
}

async function land(page) {
  await press(page, '.fb-tools button::-p-text(Worlds)');
  await press(page, '[aria-label="Land on Moon"]');
  await until(page, 'Moon landing', () => {
    const { scene } = window.__game;
    const world = scene.getScene('Planet');
    return scene.isActive('HUD') && scene.isActive('Planet') && world.planetId === 'moon'
      && world.player.body.blocked.down;
  });
}

function save(page) {
  return page.evaluate(() => {
    const guest = localStorage.getItem('moon-shard:v2:active-guest');
    return JSON.parse(localStorage.getItem('moon-shard:v2:guest:' + guest)).save;
  });
}

function liveStones(page) {
  return page.evaluate(() => window.__game.scene.getScene('Planet').children.list
    .filter(item => item.active && item.data?.get('kind') === 'treasure')
    .map(item => ({ id: item.data.get('claimId'), x: item.x })).sort((a, b) => a.x - b.x));
}

async function firstStone(page) {
  // Placement is seeded. The leftmost stone need not have ordinal 1.
  const [stone, ...rest] = await liveStones(page);
  assert.match(stone.id, /^moon:treasure:\d{3}$/);
  for (let visit = 1; visit <= 2; visit++) {
    if (visit === 2) assert.deepEqual(await liveStones(page), rest, 'Revisit changed remaining stones');
    const stop = await hold(page, 'right', 'ArrowRight');
    await until(page, 'Walk past the first stone', x =>
      window.__game.scene.getScene('Planet').player.x > x + 32, stone.x);
    await stop();
    const { inventory, planets } = await save(page);
    assert.equal(inventory['moon-silver'], 1, 'Silver count on visit ' + visit);
    assert.deepEqual(planets.moon.collectedIds, [stone.id], 'Stone identity on visit ' + visit);
    if (visit === 1) {
      const release = await hold(page, 'left', 'ArrowLeft');
      await until(page, 'Return to rocket', () => window.__game.scene.getScene('Planet').player.x < 145);
      await release();
      await action(page, 'interact', 'KeyE');
      await land(page);
    }
  }
  return stone.id;
}

async function threeContacts(page) {
  const stop = await hold(page, 'right', 'ArrowRight');
  const jump = await hold(page, 'jump', 'Space');
  const attack = await hold(page, 'attack', 'KeyX');
  await until(page, 'Simultaneous run, jump and slash', () => {
    const world = window.__game.scene.getScene('Planet');
    const { x, y } = world.player.body.velocity;
    return x > 0 && y < 0 && world.slashes.countActive() === 1;
  });
  await attack();
  await jump();
  const start = await page.evaluate(() => window.__game.scene.getScene('Planet').player.x);
  await until(page, 'Right contact lost after releasing two other fingers', start =>
    window.__game.scene.getScene('Planet').player.x > start + 32, start);
  await stop();
  await until(page, 'Land and stop after releasing Right', () => {
    const world = window.__game.scene.getScene('Planet');
    return world.player.body.blocked.down && world.player.body.velocity.x === 0;
  });
}

// Only skip the long approach across the overworld. The gate, room,
// platform collisions, reward and exit are all exercised by normal input.
async function approach(page, gate) {
  await page.evaluate(col => {
    const world = window.__game.scene.getScene('Planet');
    const { width, height } = world.physics.world.bounds;
    const tile = width / world.heights.length;
    world.player.body.reset((col + 0.5) * tile - 44, height - tile * world.heights[col] - 29);
  }, gate.col);
  await until(page, 'Stand by ' + gate.name, id => {
    const world = window.__game.scene.getScene('Planet');
    return world.portals.near?.secret.id === id && world.player.body.blocked.down;
  }, gate.id);
  assert.ok((await save(page)).planets.moon.discoveredSecrets.includes(gate.id));
}

async function open(page, gate) {
  assert.ok(!(await save(page)).planets.moon.openedEntrances.includes(gate.id));
  await action(page, 'attack', 'KeyX');
  if (gate === vault) {
    await until(page, 'Swing sword at Vault', () => {
      const world = window.__game.scene.getScene('Planet');
      return world.player.nextAttackAt > world.elapsed;
    });
    assert.ok(!(await save(page)).planets.moon.openedEntrances.includes(gate.id), 'Sword opened the Vault');
    await action(page, 'blast', 'KeyB');
  }
  await until(page, 'Open ' + gate.name, () => window.__game.scene.getScene('Planet').portals.near?.art.open);
  assert.ok((await save(page)).planets.moon.openedEntrances.includes(gate.id));
}

async function enter(page, gate, solved) {
  await action(page, 'interact', 'KeyE');
  await until(page, 'Enter ' + gate.name, id => {
    const { scene } = window.__game;
    const room = scene.getScene('SecretRoom');
    return scene.isActive('SecretRoom') && room.visit.secret.id === id && room.player.body.blocked.down;
  }, gate.id);
  const state = await page.evaluate(() => {
    const room = window.__game.scene.getScene('SecretRoom');
    return { claimed: room.claimed, prize: room.goal.active };
  });
  assert.deepEqual(state, { claimed: solved, prize: !solved }, 'Room completion and prize visibility');
}

async function climb(page) {
  const stop = await hold(page, 'right', 'ArrowRight');
  for (let step = 1; step <= 3; step++) {
    const release = await hold(page, 'jump', 'Space');
    await until(page, 'Jump ' + step, () =>
      window.__game.scene.getScene('SecretRoom').player.body.velocity.y < 0);
    await release();
    await until(page, 'Land on ledge ' + step, () => {
      const body = window.__game.scene.getScene('SecretRoom').player.body;
      return body.blocked.down && body.velocity.y === 0;
    });
  }
  await until(page, 'Reach the prize', () => window.__game.scene.getScene('SecretRoom').claimed);
  await stop();
}

function awarded(save, gate, stone) {
  const moon = save.planets.moon;
  assert.deepEqual(moon.openedEntrances, [gate.id]);
  assert.deepEqual(moon.completedSecrets, [gate.id]);
  assert.deepEqual(moon.collectedIds.filter(id => id.startsWith('moon:reward:')), [gate.reward]);
  assert.equal(save.inventory[gate.reward], 1);
  if (stone) {
    assert.ok(moon.collectedIds.includes(stone));
    assert.equal(save.inventory['moon-silver'], 1);
  }
}

async function journal(page, gate, stone) {
  if (page.viewport().hasTouch) {
    await press(page, control('pause'));
    await press(page, 'dialog[open] [role="tab"]::-p-text(Journal)');
  } else {
    await page.keyboard.press('KeyL');
  }
  await page.waitForSelector('dialog[open] .fb-secrets', { visible: true });
  const entry = await page.$$eval('.fb-secrets section', (sections, name) =>
    sections.find(s => s.querySelector('strong').textContent === name)?.querySelector('p').textContent, gate.name);
  assert.ok(entry?.includes(gate.prize + ' found!'), 'Journal missing ' + gate.prize);
  if (stone) {
    const ordinal = Number(stone.split(':').at(-1));
    const found = await page.$$eval('.fb-gems [data-found="true"]', gems => gems.map(g => g.title));
    assert.deepEqual(found, ['Stone ' + ordinal + ' found']);
  }
  await press(page, 'dialog[open] [data-open-story]');
  await page.waitForSelector('[data-story-page="' + gate.id + '"]', { visible: true });
  await press(page, '[data-story-back]');
  await page.waitForSelector('.fb-secrets');
  await press(page, 'dialog[open] header button');
  await until(page, 'Resume from journal', () => window.__game.scene.isActive('SecretRoom'));
}

async function explore(page, gate, stone) {
  await approach(page, gate);
  await open(page, gate);
  await enter(page, gate, false);
  const clock = () => page.evaluate(() => window.__game.scene.getScene('Planet').elapsed);
  const before = await clock();
  await climb(page);
  awarded(await save(page), gate, stone);
  await journal(page, gate, stone);
  assert.equal(await clock(), before, 'Planet kept running in chamber');
  await action(page, 'interact', 'KeyE');
  await until(page, 'Return to the Moon entrance', (id, time) => {
    const { scene } = window.__game;
    const world = scene.getScene('Planet');
    return scene.isActive('Planet') && scene.isActive('HUD') && !scene.isActive('SecretRoom')
      && world.portals.near?.secret.id === id && world.elapsed > time && world.player.body.blocked.down;
  }, gate.id, before);
  await page.reload();
  await press(page, '#ss-continue');
  await land(page);
  if (stone) assert.ok(!(await liveStones(page)).some(item => item.id === stone), 'Stone respawned on reload');
  await approach(page, gate);
  await enter(page, gate, true);
  awarded(await save(page), gate, stone);
}

const site = await offlineSite();
await runCase(site, 'fresh guest, Moon stone revisit, sword, Singing Grotto, journal, exit and reload',
  { width: 1120, height: 630 }, async page => {
    await press(page, '#ss-guest');
    await press(page, 'button::-p-text(BLAST OFF)');
    await land(page);
    const stone = await firstStone(page);
    await explore(page, grotto, stone);
  });

await runCase(site, 'touch guest, three contacts, sword rejection, blaster, Gravity Vault, journal, exit and reload',
  { width: 844, height: 390, isMobile: true, hasTouch: true }, async page => {
    // Equip this synthetic guest to isolate the Vault from Jupiter progression.
    const fixture = JSON.parse(readFileSync(new URL('./moon-cleared-v1.json', import.meta.url), 'utf8'));
    fixture.save.inventory.spaceblaster = 1;
    await page.evaluate(data => localStorage.setItem('solar-scouts-v1', JSON.stringify(data)), fixture);
    await page.reload();
    await press(page, '#ss-continue');
    await land(page);
    await threeContacts(page);
    await explore(page, vault);
  });
