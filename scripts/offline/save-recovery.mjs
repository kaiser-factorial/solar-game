// Simulate a full guest store during a real pickup. Only a disposable,
// guarded browser may run these checks. Staging skips the long approach.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offlineSite, runCase } from './browser.mjs';

const site = await offlineSite();
const phone = { width: 667, height: 375, isMobile: true, hasTouch: true };
const legacy = JSON.parse(readFileSync(new URL('./moon-cleared-v1.json', import.meta.url)));
legacy.save.orbs.push('earth', 'mars');
legacy.save.planets.earth = legacy.save.planets.mars = { bossDefeated: true };
legacy.save.hearts = { current: 6, max: 6 };

const press = async (p, selector) => (await p.waitForSelector(selector, {visible: true})).tap();
async function recover(p, planet, item, kind) {
  await p.evaluate(data => localStorage.setItem('solar-scouts-v1', JSON.stringify(data)), legacy);
  await p.reload();
  await press(p, '#ss-continue');
  await press(p, 'button::-p-text(Worlds)');
  await press(p, '[aria-label="Land on ' + planet + '"]');
  await p.waitForFunction(() => window.__game.scene.isActive('HUD'));
  const original = await p.evaluate(kind => {
    const m = window.__game.scene.getScene('Planet');
    const target = m.children.list.find(c => c.data?.get('kind') === kind);
    const key = 'moon-shard:v2:guest:' + localStorage.getItem('moon-shard:v2:active-guest');
    const set = Storage.prototype.setItem;
    const recover = window.recover = {
      target, key, writes: 0, deny: true,
      collect: () => m.player.body.reset(target.body.center.x, target.body.center.y),
    };
    Storage.prototype.setItem = function(k, v) {
      if (k === key && recover.deny) {
        recover.writes++;
        throw new DOMException('Simulated quota', 'QuotaExceededError');
      }
      return set.call(this, k, v);
    };
    window.before = localStorage.getItem(key);
    recover.collect();
    return window.before;
  }, kind);
  await p.waitForFunction(() => window.recover.writes > 0);
  const first = await p.evaluate(() => window.__game.loop.frame);
  await p.waitForFunction(frame => window.__game.loop.frame >= frame + 8, {}, first);
  const locked = await p.evaluate(item => {
    const { key, writes, target } = window.recover;
    const m = window.__game.scene.getScene('Planet');
    return {
      writes, available: !!(target.active && target.visible && target.body?.enable),
      ability: m.scout.progress.hasAbility('spaceblaster'),
      count: m.scout.progress.snapshot().inventory[item] ?? 0,
      blast: !!document.querySelector('[data-control="blast"]'),
      warning: !!document.querySelector('[data-save-warning]'),
      unchanged: localStorage.getItem(key) === window.before,
    };
  }, item);
  const count = JSON.parse(original).save.inventory[item] ?? 0;
  assert.deepEqual(locked, {
    writes: 1, available: true, ability: false, count,
    blast: false, warning: true, unchanged: true,
  });
  // Restore storage, leave the pickup and come back without changing scenes.
  await p.evaluate(() => {
    const m = window.__game.scene.getScene('Planet');
    window.recover.deny = false;
    m.player.body.reset(m.spawnPoint.x, m.spawnPoint.y);
  });
  await p.waitForFunction(() => window.__game.scene.getScene('Planet').player.body.blocked.down);
  await p.evaluate(() => window.recover.collect());
  await p.waitForFunction(() => !window.recover.target.active && !document.querySelector('[data-save-warning]'));
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem(window.recover.key)).save);
  assert.equal(saved.inventory[item], count + 1);
  if (kind === 'weapon') await p.waitForSelector('[data-control="blast"]');
  else assert.ok(saved.planets.moon.collectedIds.includes('moon:treasure:001'));
  await p.reload();
  await p.waitForSelector('#ss-continue');
  const after = await p.evaluate(() => JSON.parse(localStorage.getItem(
    'moon-shard:v2:guest:' + localStorage.getItem('moon-shard:v2:active-guest'))).save);
  assert.deepEqual(after, saved);
}

await runCase(site, 'failed weapon pickup survives and retries once', phone,
  page => recover(page, 'Jupiter', 'spaceblaster', 'weapon'));
await runCase(site, 'failed Moon Silver survives and retries once', phone,
  page => recover(page, 'Moon', 'moon-silver', 'treasure'));
