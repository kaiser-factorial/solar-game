import { strict as assert } from 'node:assert';
import { offlineSite, runCase } from './browser.mjs';

const site = await offlineSite();
await runCase(site, 'app switch, held touch, reach, facing, chamber hints and return',
  { width: 568, height: 320, isMobile: true, hasTouch: true }, async page => {
    async function tap(selector) {
      await (await page.waitForSelector(selector, { visible: true })).tap();
    }
    async function hint(name) {
      await page.waitForSelector('[data-hint="' + name + '"]', { visible: true });
      assert.equal(await page.$$eval('[data-hint]', elements => elements.length), 1);
    }
    async function switchApps() {
      // Simulate the visibility signal deterministically. Device sleep,
      // browser suspension and BFCache restoration still need real devices.
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      });
    }
    async function stage(offset, facing) {
      await page.evaluate((offset, facing) => {
        const world = window.__game.scene.getScene('Planet');
        const tile = world.physics.world.bounds.width / world.heights.length;
        const floor = world.physics.world.bounds.height - tile * world.heights[42];
        world.player.body.reset(42.5 * tile + offset, floor - 29);
        world.player.facing = facing;
        world.player.setFlipX(facing < 0);
      }, offset, facing);
    }

    await tap('#ss-guest');
    await tap('button::-p-text(BLAST OFF)');
    await tap('.fb-tools button::-p-text(Worlds)');
    // The bank shortcut must not move a real guest, even in a playtest build.
    await page.evaluate(() => history.replaceState(null, '', '?crossing=1'));
    await tap('[aria-label="Land on Moon"]');
    await hint('Fly');
    const launch = await page.$eval('[data-hint="Fly"]', button => {
      const world = window.__game.scene.getScene('Planet');
      const box = button.getBoundingClientRect();
      return {
        caption: parseFloat(getComputedStyle(button.querySelector('span')).fontSize),
        size: Math.min(box.width, box.height),
        keyboardHint: world.rocketHint.visible,
        atRocket: Math.abs(world.rocketX - world.player.x) < 60,
      };
    });
    assert.ok(launch.atRocket && !launch.keyboardHint);
    assert.ok(launch.caption >= 16 && launch.size >= 48, 'Small touch flight cue');
    assert.deepEqual(await page.$$eval('.ss-pad button', list => list.map(el => el.dataset.control)),
      ['left', 'right']);
    assert.ok(await page.$('[data-control="jump"]'));
    const right = await page.$('[data-control="right"]');
    const { x, y } = await right.clickablePoint();
    const finger = await page.touchscreen.touchStart(x, y);
    await page.waitForFunction(() => window.__game.scene.getScene('Planet').player.body.velocity.x > 0);
    await switchApps();
    await page.waitForFunction(() => window.__game.scene.isPaused('Planet'));
    await finger.end();
    await tap('dialog[open] button::-p-text(Resume)');
    await page.waitForFunction(() => window.__game.scene.isActive('Planet')
      && window.__game.scene.getScene('Planet').player.body.velocity.x === 0);
    assert.equal(await page.$('[data-pressed]'), null);

    await stage(-44, -1);
    await page.waitForFunction(() => window.__game.scene.getScene('Planet')
      .portals.near?.art.message.text === 'Face the door!');
    assert.equal(await page.$('[data-hint]'), null);
    await stage(-44, 1);
    await hint('Sword');
    await tap('[data-control="attack"]');
    await hint('Enter');
    await stage(-80, 1);
    await page.waitForFunction(() => window.__game.scene.getScene('Planet')
      .portals.near?.art.message.text === 'Move closer!');
    assert.equal(await page.$('[data-hint]'), null);
    await stage(-44, 1);
    await hint('Enter');
    await tap('[data-control="interact"]');
    await hint('Exit');
    assert.deepEqual(await page.$$eval('.ss-tools button', buttons => buttons.map(b => b.dataset.control)), ['pause']);
    await tap('[data-control="pause"]');
    await tap('dialog[open] [role="tab"]::-p-text(Journal)');
    await page.waitForSelector('.fb-secrets');
    await switchApps();
    assert.ok(await page.$('dialog[open] .fb-secrets'), 'Switching apps replaced the journal');
    await tap('dialog[open] header button');
    await hint('Exit');
    await tap('[data-control="interact"]');
    await hint('Enter');
    assert.equal(await page.evaluate(() => window.__game.scene.isActive('Planet')), true);
  });
