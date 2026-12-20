import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { offlineSite, runCase } from './browser.mjs';

const site = await offlineSite();
const json = url => JSON.parse(readFileSync(url, 'utf8'));
const planets = new URL('../../content/planets/', import.meta.url);
const food = readdirSync(planets).filter(file => file.endsWith('.json'))
  .map(file => json(new URL(file, planets)).collectibles.food);
const guest = json(new URL('./moon-cleared-v1.json', import.meta.url));
for (const { id } of food) guest.save.inventory[id] = 2;
guest.save.hearts.current = 3;

await runCase(site, 'compact pause tabs, held movement, ten snacks and keyboard shortcuts',
  { width: 568, height: 255, isMobile: true, isLandscape: true, hasTouch: true }, async page => {
    const find = selector => page.waitForSelector(selector, { visible: true });
    const tap = async selector => (await find(selector)).tap();
    const down = async selector => {
      const button = await find(selector);
      const { x, y } = await button.clickablePoint();
      return page.touchscreen.touchStart(x, y);
    };
    const secondTap = async selector => {
      const contact = await down(selector);
      await contact.end();
    };
    const tab = 'dialog[open] [role="tab"]';
    const panels = { Bag: '.fb-bag', Journal: '.fb-secrets', Menu: '.fb-options' };
    const clock = () => page.evaluate(() => window.__game.scene.getScene('Planet').elapsed);
    const inventory = () => page.evaluate(() => {
      const id = localStorage.getItem('moon-shard:v2:active-guest');
      return JSON.parse(localStorage.getItem('moon-shard:v2:guest:' + id)).save.inventory;
    });

    async function selected(name) {
      await find('dialog[open] ' + panels[name]);
      assert.ok(await page.evaluate(() => window.__game.scene.isPaused('Planet')), name + ' resumed the game');
      const states = await page.$$eval(tab, tabs => tabs.map(t => {
        const box = t.getBoundingClientRect();
        const fits = box.width >= 48 && box.height >= 48 && box.left >= 0 && box.right <= innerWidth
          && box.top >= 0 && box.bottom <= innerHeight
          && t.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        return [t.textContent.trim(), t.getAttribute('aria-selected'), t.tabIndex, fits];
      }));
      assert.deepEqual(states, Object.keys(panels).map(label =>
        [label, String(label === name), label === name ? 0 : -1, true]), name + ' tab state or hit area');
    }

    await page.evaluate(data => localStorage.setItem('solar-scouts-v1', JSON.stringify(data)), guest);
    await page.reload();
    await tap('#ss-continue');
    await tap('.fb-tools button::-p-text(Worlds)');
    await tap('[aria-label="Land on Moon"]');
    await find('[data-control="pause"]');
    const tools = '[data-control="pause"],[data-control="journal"],[data-control="inventory"],[data-control="toggleSound"]';
    assert.deepEqual(await page.$$eval(tools, list => list.map(b => b.dataset.control)), ['pause']);

    // Keep the movement finger down. A fresh secondary tap must work even
    // when mobile browsers omit a compatibility click for that pointer.
    const right = await down('[data-control="right"]');
    await page.waitForFunction(() => window.__game.scene.getScene('Planet').player.body.velocity.x > 0);
    await secondTap('[data-control="pause"]');
    await selected('Menu');
    const paused = await clock();
    await find('.fb-options .ss-fullscreen');
    await find('.fb-options button::-p-text(Sound)');
    await secondTap(tab + '::-p-text(Bag)');
    await selected('Bag');
    await right.end();

    const icons = await page.$$eval('.fb-bag svg[data-food-icon]', list =>
      list.map(svg => [svg.dataset.foodIcon, svg.innerHTML, svg.getBoundingClientRect().width]));
    assert.equal(icons.length, 10);
    assert.deepEqual(icons.map(([id]) => id).sort(), food.map(item => item.id).sort());
    assert.equal(new Set(icons.map(([, art]) => art)).size, 10, 'Repeated snack artwork');
    assert.ok(icons.every(([, art, width]) => art && width > 0));
    const actions = await page.$$eval('.fb-bag button', list => list.map(b => b.getAttribute('aria-label')));
    assert.deepEqual(actions.sort(), food.map(item => 'Eat ' + item.name).sort());
    const expected = await inventory();
    expected['cloud-fruit']--;
    await tap('button[aria-label="Eat Cloud Fruit"]');
    await selected('Bag');
    assert.deepEqual(await inventory(), expected, 'Eating changed the wrong inventory entries');
    await tap(tab + '::-p-text(Journal)');
    await selected('Journal');
    assert.equal(await clock(), paused, 'Combat advanced while switching tabs');
    await tap('dialog[open] header button::-p-text(Resume)');
    await page.waitForFunction(time => {
      const scene = window.__game.scene;
      const planet = scene.getScene('Planet');
      return scene.isActive('Planet') && planet.elapsed > time && planet.player.body.velocity.x === 0;
    }, {}, paused);

    await page.keyboard.press('KeyI');
    await selected('Bag');
    await page.focus(tab + '[aria-selected="true"]');
    await page.keyboard.press('KeyL');
    await selected('Journal');
    assert.equal(await page.$eval(tab + ':focus', el => el.textContent.trim()), 'Journal');
    await page.keyboard.press('ArrowRight');
    await selected('Menu');
    assert.equal(await page.$eval(tab + ':focus', el => el.textContent.trim()), 'Menu');
    await page.keyboard.press('Escape');
    await find('[data-control="pause"]');
    await page.keyboard.press('KeyL');
    await selected('Journal');
    await page.keyboard.press('Escape');
    await find('[data-control="pause"]');
    await page.keyboard.press('Escape');
    await selected('Menu');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__game.scene.isActive('Planet') && !document.querySelector('dialog[open]'));
  });
