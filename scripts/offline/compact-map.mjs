import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offlineSite, runCase } from './browser.mjs';

const site = await offlineSite();
const fixture = readFileSync(new URL('./moon-cleared-v1.json', import.meta.url), 'utf8');
const worlds = ['earth', 'jupiter', 'mars', 'mercury', 'moon', 'neptune', 'pluto', 'saturn', 'uranus', 'venus'];
const phone = (width, height) => ({ width, height, hasTouch: true, isMobile: true, isLandscape: width > height });

// Check the text that actually paints the name, including nested labels.
// Center checks alone miss partially overlapping targets.
function inspectMap() {
  const planets = [...document.querySelectorAll('[data-compact-map] button[data-world]')];
  const tools = [...document.querySelectorAll('.fb-tools button')];
  const targets = [...planets, ...tools];
  const boxes = targets.map(b => b.getBoundingClientRect());
  const issues = [];
  targets.forEach((button, i) => {
    const id = button.dataset.world;
    const name = id || button.getAttribute('aria-label') || button.innerText.trim();
    const box = boxes[i];
    if (box.width < 48 || box.height < 48 || box.left < 0 || box.top < 0 ||
        box.right > innerWidth || box.bottom > innerHeight) issues.push(name + ' size or bounds');
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    if (!button.contains(hit)) issues.push(name + ' obscured');
    if (boxes.slice(i + 1).some(r => box.left < r.right && box.right > r.left &&
        box.top < r.bottom && box.bottom > r.top)) issues.push(name + ' overlaps another target');
    if (!id) return;
    const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const start = node.data.toLowerCase().indexOf(id);
      if (start < 0) continue;
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + id.length);
      const r = range.getBoundingClientRect();
      const style = getComputedStyle(node.parentElement);
      if (parseFloat(style.fontSize) >= 14 && style.visibility === 'visible' && r.width > 0 &&
          r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom) return;
    }
    issues.push(id + ' missing, clipped or below 14px');
  });
  return {
    issues, tools: tools.length, worlds: planets.map(b => b.dataset.world).sort(),
    enabled: planets.filter(b => !b.disabled && b.getAttribute('aria-disabled') !== 'true')
      .map(b => b.dataset.world).sort(),
  };
}

await runCase(site, 'compact Star Map targets, locks, rotation and desktop orbits', phone(568, 255), async page => {
  const tap = async selector => (await page.waitForSelector(selector, { visible: true })).tap();
  const arrive = id => page.waitForFunction(id => {
    const { scene } = window.__game;
    return scene.isActive('HUD') && scene.getScene('Planet').planetId === id;
  }, {}, id);
  await page.evaluate(raw => localStorage.setItem('solar-scouts-v1', raw), fixture);
  await page.reload();
  await tap('#ss-continue');
  await page.waitForSelector('[data-compact-map]', { visible: true });
  await page.evaluate(() => {
    window.mapEvents = [];
    const game = window.__game;
    game.scene.getScene('StarMap').input.on('pointerdown', () => window.mapEvents.push('canvas'));
    game.events.on('ss-travel', id => window.mapEvents.push(id));
  });

  for (const [width, height] of [[568, 255], [320, 568], [844, 390]]) {
    await page.setViewport(phone(width, height));
    // The viewport can finish resizing a frame before React transposes the chart.
    await page.waitForFunction((w, h) => innerWidth === w && innerHeight === h &&
      document.querySelector('[data-compact-map]')?.dataset.tall === String(h > w), {}, width, height);
    const report = await page.evaluate(inspectMap);
    assert.deepEqual(report.issues, [], width + '×' + height + ' map geometry');
    assert.deepEqual(report.worlds, worlds);
    assert.deepEqual(report.enabled, ['earth', 'moon'], 'Only the Moon shard is earned');
    assert.equal(report.tools, 4, 'Missing map controls');
  }

  await tap('[data-compact-map] .cm-hint');
  await tap('[data-world="pluto"]');
  await tap('.fb-tools button::-p-text(Journal)');
  await page.waitForSelector('dialog[open] .fb-gems', { visible: true });
  await tap('dialog[open] header button::-p-text(Close)');
  assert.deepEqual(await page.evaluate(() => window.mapEvents), [], 'Locked tap or toolbar leaked to map');
  await tap('[data-world="earth"]');
  await arrive('earth');
  assert.deepEqual(await page.evaluate(() => window.mapEvents), ['earth'], 'Expected one direct trip');
  await tap('[data-control="interact"][data-hint="Fly"]');
  await page.waitForSelector('[data-compact-map]', { visible: true });

  // Switching from touch emulation to a desktop pointer reloads Chromium.
  await page.setViewport({ width: 1280, height: 720, isMobile: false, hasTouch: false });
  await page.waitForSelector('#ss-continue', { visible: true });
  await page.click('#ss-continue');
  await page.waitForFunction(() => window.__game.scene.getScene('StarMap').positions.moon);
  await page.waitForSelector('[data-compact-map]', { hidden: true });
  const [x, y] = await page.evaluate(() => {
    const { canvas, scene } = window.__game;
    const map = scene.getScene('StarMap');
    const point = map.positions.moon;
    const rect = canvas.getBoundingClientRect();
    return [rect.left + point.x * rect.width / map.scale.width,
      rect.top + point.y * rect.height / map.scale.height];
  });
  await page.mouse.click(x, y);
  await arrive('moon');
});
