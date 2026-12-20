import assert from 'node:assert/strict';
import { offlineSite, runCase } from './browser.mjs';

const site = await offlineSite();
await runCase(site, 'fullscreen, map controls, settings, rotation, pause and denied requests',
  { width: 320, height: 568, isMobile: true, hasTouch: true }, async page => {
    async function tap(selector) {
      const button = await page.waitForSelector(selector, { visible: true });
      await button.tap();
    }

    async function checkFull(active) {
      await page.waitForFunction(active =>
        document.fullscreenElement === (active ? document.documentElement : null)
        && document.querySelector('.ss-fullscreen')?.getAttribute('aria-label') ===
          (active ? 'Exit fullscreen' : 'Fullscreen'), {}, active);
    }

    async function checkFit() {
      await page.waitForFunction(() => {
        const canvas = document.querySelector('canvas').getBoundingClientRect();
        const expected = Math.min(innerWidth, innerHeight * 16 / 9);
        return Math.abs(canvas.width - expected) < 1 && Math.abs(canvas.height - expected * 9 / 16) < 1;
      });
    }

    // The fullscreen element must contain both Phaser and the React portals.
    await tap('#ss-display .ss-fullscreen');
    await checkFull(true);
    await page.type('#ss-name', 'GrandpaJames');
    await tap('#ss-guest');
    await page.waitForSelector('.ss-creator-display .ss-fullscreen');
    await checkFull(true);
    // A visible browser toolbar can leave only 255 CSS pixels of height.
    // Checking only button centers missed a 21px overlap on this screen.
    for (const [width, height] of [[568, 255], [640, 360]]) {
      await page.setViewport({ width, height, hasTouch: true, isMobile: true, isLandscape: true });
      await checkFit();
      await page.waitForFunction(([width, height]) => {
        const targets = [...document.querySelectorAll('.ss-creator button,.ss-creator-display button')];
        const rects = targets.map(button => button.getBoundingClientRect());
        const canvas = document.querySelector('canvas').getBoundingClientRect();
        const m = window.__game.scene.getScene('CharacterCreator');
        const name = m.children.list.find(item => item.text?.includes('GrandpaJames'));
        if (!name) return false;
        const b = name.getBounds();
        const k = canvas.width / 960;
        const label = new DOMRect(canvas.left + b.x * k, canvas.top + b.y * k, b.width * k, b.height * k);
        return innerWidth === width && innerHeight === height && rects.length === 16 && rects.every((r, index) =>
          r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
          && r.width >= 48 && r.height >= 48
          && [...rects.slice(index + 1), label].every(other => other.left >= r.right || other.right <= r.left
            || other.top >= r.bottom || other.bottom <= r.top));
      }, {}, [width, height]);
    }
    await page.setViewport({ width: 320, height: 568, hasTouch: true, isMobile: true });
    await checkFull(true);
    await checkFit();
    await tap('button::-p-text(BLAST OFF)');
    await page.waitForSelector('.fb-tools');
    await checkFull(true);
    await tap('.fb-tools .ss-fullscreen');
    await checkFull(false);

    const targetsFit = selector => page.$$eval(selector, list => list.length > 0 && list.every(button => {
      const r = button.getBoundingClientRect();
      return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
        && r.width >= 48 && r.height >= 48
        && button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }));
    assert.ok(await targetsFit('.fb-tools button'), 'Star map touch targets');
    await tap('.fb-tools button::-p-text(Settings)');
    await page.waitForSelector('.scout-settings[open]');
    assert.ok(await targetsFit('.scout-settings button'), 'Settings touch targets');
    const sound = () => page.$eval('.scout-sound', button => button.getAttribute('aria-checked'));
    const initial = await sound();
    await page.keyboard.press('KeyM');
    assert.equal(await sound(), initial);
    await tap('.scout-sound');
    await page.waitForFunction(before =>
      document.querySelector('.scout-sound').getAttribute('aria-checked') !== before, {}, initial);
    await tap('.scout-settings header button');
    await tap('.fb-tools button::-p-text(Worlds)');
    await tap('[aria-label="Land on Moon"]');
    await tap('dialog[open] .ss-fullscreen');
    await checkFull(true);
    assert.ok(await page.evaluate(() => window.__game.scene.isPaused('Planet')));

    await page.setViewport({ width: 667, height: 375, hasTouch: true, isMobile: true, isLandscape: true });
    await checkFit();
    await tap('[data-control="pause"]');
    await page.waitForSelector('dialog[open] .fb-options');
    await checkFull(true);
    const clock = () => page.evaluate(() => window.__game.scene.getScene('Planet').elapsed);
    const before = await clock();
    await page.evaluate(() => document.exitFullscreen());
    await checkFull(false);
    await page.evaluate(() => {
      document.documentElement.requestFullscreen = () => Promise.reject(new Error('Simulated denial'));
    });
    await tap('.fb-options .ss-fullscreen');
    await page.waitForSelector('.ss-fullscreen-error');
    assert.equal(await clock(), before, 'Toggling fullscreen resumed gameplay');
    await tap('dialog[open] button::-p-text(Resume)');
    await page.waitForFunction(before => window.__game.scene.getScene('Planet').elapsed > before, {}, before);

    // A device without this API must still have usable menus.
    await page.evaluate(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false }));
    await tap('[data-control="pause"]');
    await page.waitForSelector('dialog[open] .fb-options');
    assert.equal(await page.$('.ss-fullscreen'), null);
    await tap('dialog[open] button::-p-text(Resume)');
    await page.waitForSelector('[data-control="jump"]');
  });

await runCase(site, 'Back cancels drafts, Continue resumes a real scout, backups live under Save files',
  { width: 800, height: 360, isMobile: true, isLandscape: true, hasTouch: true }, async page => {
    const tap = async selector => (await page.waitForSelector(selector, { visible: true })).tap();
    const saves = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)
      .filter(([key]) => key.startsWith('moon-shard:'))));
    const initial = await saves();
    assert.equal(await page.$('#ss-import,#ss-continue'), null);
    await tap('#ss-guest');
    const back = await page.waitForSelector('.ss-creator-back', { visible: true });
    await back.evaluate(button => {
      button.click();
      document.querySelector('.ss-launch button:last-child').click();
    });
    await page.waitForSelector('#ss-guest');
    assert.equal(await page.evaluate(() => window.__game.scene.isActive('StarMap')), false);
    assert.deepEqual(await saves(), initial);
    await page.type('#ss-name', 'Rye');
    await tap('#ss-guest');
    // Both taps can land before Phaser processes its scene-change queue.
    const launch = await page.waitForSelector('button::-p-text(BLAST OFF)', { visible: true });
    await launch.evaluate(button => { button.click(); button.click(); });
    await page.waitForSelector('.fb-tools');
    await page.reload();
    await page.waitForSelector('#ss-continue');
    const before = await saves();
    assert.equal(Object.keys(before).filter(k => k.startsWith('moon-shard:v2:guest:')).length, 1);
    await tap('#ss-files');
    assert.ok(await page.$('#ss-import') && await page.$('#ss-export'));
    await tap('#ss-back');
    await tap('#ss-new');
    await tap('#ss-new-yes');
    await tap('#ss-guest');
    await tap('.ss-creator-back');
    await page.waitForSelector('#ss-continue');
    assert.equal(await page.$eval('.ss-welcome-name', el => el.textContent), 'Rye');
    assert.deepEqual(await saves(), before);
    await tap('#ss-continue');
    await page.waitForSelector('.fb-tools');
  });

await runCase(site, 'retry selecting an already saved scout and recover an unsaved draft',
  { width: 740, height: 360, isMobile: true, isLandscape: true, hasTouch: true }, async page => {
    const tap = async selector => (await page.waitForSelector(selector, { visible: true })).tap();
    const slots = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)
      .filter(([key]) => key.startsWith('moon-shard:v2:guest:'))));
    await page.type('#ss-name', 'Rye');
    await tap('#ss-guest');
    await page.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'moon-shard:v2:active-guest') {
          Storage.prototype.setItem = setItem;
          throw new DOMException('Test', 'QuotaExceededError');
        }
        setItem.call(this, key, value);
      };
    });
    await tap('button::-p-text(BLAST OFF)');
    await page.waitForSelector('#ss-retry-switch');
    assert.equal(await page.$('#ss-temporary'), null);
    const before = await slots();
    assert.equal(Object.keys(before).length, 1);
    await tap('#ss-retry-switch');
    await page.waitForSelector('#ss-continue');
    assert.equal(await page.$eval('.ss-welcome-name', el => el.textContent), 'Rye');
    assert.deepEqual(await slots(), before);

    await tap('#ss-new');
    await tap('#ss-new-yes');
    await tap('#ss-guest');
    await page.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith('moon-shard:v2:guest:')) throw new DOMException('Test', 'QuotaExceededError');
        setItem.call(this, key, value);
      };
    });
    await tap('button::-p-text(BLAST OFF)');
    await tap('#ss-temporary');
    await page.waitForSelector('.fb-tools');
    assert.deepEqual(await slots(), before);
    await page.reload();
    await page.waitForSelector('#ss-continue');
    assert.equal(await page.$eval('.ss-welcome-name', el => el.textContent), 'Rye');
    assert.deepEqual(await slots(), before);
  });
