import assert from 'node:assert/strict';
import { offlineSite, runCase } from './browser.mjs';

const site = await offlineSite();
await runCase(site, 'level codes are optional, temporary and isolated from the saved scout',
  { width: 800, height: 360, isMobile: true, isLandscape: true, hasTouch: true }, async page => {
    const tap = async selector => (await page.waitForSelector(selector, { visible: true })).tap();
    const saves = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)
      .filter(([key]) => key.startsWith('moon-shard:'))));
    const openHash = async hash => {
      await page.evaluate(hash => { location.hash = hash; }, hash);
      await page.reload();
    };
    const land = id => page.waitForFunction(id => {
      const world = window.__game.scene.getScene('Planet');
      return world.scene.isActive() && world.planetId === id && world.boss?.active;
    }, {}, id);
    await tap('#ss-guest');
    await tap('button::-p-text(BLAST OFF)');
    await page.waitForSelector('.fb-tools');
    const before = await saves();
    await openHash('#level=earth&extra=moon');
    await page.waitForSelector('#ss-continue');
    assert.equal(await page.$('#ss-practice'), null);
    await openHash('#level=earth');
    if (process.env.MOON_PLAYTEST !== '1') {
      await page.waitForSelector('#ss-continue');
      assert.equal(await page.$('#ss-practice,#ss-code'), null);
      assert.deepEqual(await saves(), before);
      return;
    }
    await page.waitForSelector('#ss-practice');
    assert.equal(await page.$eval('#ss-level', el => el.value), 'EARTH');
    await tap('#ss-back');
    await tap('#ss-code');
    await page.type('#ss-level', 'UNKNOWN');
    await tap('#ss-practice');
    assert.ok(await page.$('#ss-level'));
    await page.click('#ss-level', { clickCount: 3 });
    await page.keyboard.press('Backspace');
    await page.type('#ss-level', 'eArTh');
    await tap('#ss-practice');
    await land('earth');
    const snapshot = () => page.evaluate(() => window.__game.scene.getScene('Planet').scout.progress.snapshot());
    const earth = await snapshot();
    assert.deepEqual(earth.orbs, ['moon']);
    assert.equal(earth.hearts.max, 4);
    assert.equal(earth.inventory.spaceblaster, undefined);
    await tap('[data-control="pause"]');
    await tap('dialog button::-p-text(End practice)');
    await page.waitForSelector('#ss-continue');
    assert.deepEqual(await saves(), before);
    await openHash('#level=saturn');
    await tap('#ss-practice');
    await land('saturn');
    const saturn = await snapshot();
    assert.deepEqual(saturn.orbs, ['moon', 'earth', 'mars', 'jupiter']);
    assert.equal(saturn.inventory.spaceblaster, 1);
    assert.deepEqual(await saves(), before);
    for (const [id, path] of [
      ['moon', []],
      ['venus', ['moon', 'earth']],
      ['mercury', ['moon', 'earth', 'venus']],
      ['mars', ['moon', 'earth']],
      ['jupiter', ['moon', 'earth', 'mars']],
      ['uranus', ['moon', 'earth', 'mars', 'jupiter', 'saturn']],
      ['neptune', ['moon', 'earth', 'mars', 'jupiter', 'saturn', 'uranus']],
      ['pluto', ['moon', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']],
    ]) {
      await openHash('#level=' + id);
      await tap('#ss-practice');
      await land(id);
      const save = await snapshot();
      assert.deepEqual(save.orbs, path, id);
      assert.equal(save.inventory.spaceblaster === 1, path.includes('jupiter'), id);
      assert.deepEqual(await saves(), before, id);
      console.log('  Verified ' + id);
    }
    await page.reload();
    await tap('#ss-continue');
    await page.waitForSelector('.fb-tools');
    assert.deepEqual(await saves(), before);
  });
