// MOON_CHROME=/path/to/chrome node scripts/offline/ledge-hop.mjs
// Use real Arcade collisions with a 32px static tile group, without a server.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chrome } from './browser.mjs';
import puppeteer from 'puppeteer-core';

const { outputFiles } = await build({
  bundle: true, write: false, format: 'iife', globalName: 'fixture',
  stdin: { resolveDir: process.cwd(), contents: `
    export {default as Phaser} from 'phaser';
    export {Monster} from './src/entities/Monster';
    export {PLANETS} from './src/content';
    export {makeCoreTextures} from './src/systems/textures';
  ` },
});

const browser = await puppeteer.launch({
  executablePath: chrome(), headless: 'shell',
  args: ['--disable-background-networking', ...(process.env.MOON_SINGLE_PROCESS === '1'
    ? ['--single-process', '--in-process-gpu'] : [])],
});

try {
  const page = await browser.newPage();
  await page.setOfflineMode(true);
  await page.addScriptTag({ content: outputFiles[0].text });
  const cases = await page.evaluate(() => new Promise((resolve, reject) => {
    const { Phaser, Monster, PLANETS, makeCoreTextures } = fixture;
    new Phaser.Game({
      type: Phaser.CANVAS, width: 960, height: 540, audio: { noAudio: true },
      physics: { default: 'arcade' },
      scene: { create() {
        try {
          makeCoreTextures(this);
          const { add, world } = this.physics;
          const results = [];
          const run = (planet, def, dir, mode) => {
            world.gravity.y = Math.max(380, 2600 * planet.gravity);
            const ground = add.staticGroup();
            const floor = mode === 'edge' ? 60 : 444;
            for (let col = 0; col < 30; col++) {
              const x = 32 * col + 16;
              const offset = (x - 480) * dir;
              const high = mode === 'wall' || (mode === 'stairs' && offset > 32);
              const tiles = offset < 0 || mode === 'flat' ? 0 : high ? 2 : 1;
              const height = 540 - floor + tiles * 32;
              ground.create(x, 540 - height / 2, 'tile').setDisplaySize(32, height).refreshBody();
            }
            if (mode === 'roof') ground.create(480 - dir * 16, floor - 64, 'tile').refreshBody();
            // A static collectible over the step should never count as a roof.
            const pickup = add.staticImage(480 + dir * 16, floor - 74, 'gem');
            const scout = { x: 480 + dir * (mode === 'far' ? 350 : 130), y: floor - (mode === 'stairs' ? 89 : 57) };
            const mon = new Monster(this, 480 - dir * 55, floor - 12, def, 0xffffff);
            mon.setCollideWorldBounds(true);
            if (mode === 'wander') {
              mon.dir = dir; // Start toward the ledge, without relying on a random turn.
              mon.nextTurnAt = 5000;
            }
            const collider = add.collider(mon, ground);
            const jumps = [];
            let peak = 0, hitAt = null, reached = false, touched = false;
            for (let i = 0; i < world.fps * 3; i++) {
              world.singleStep();
              const time = i * 1000 / world.fps;
              const body = mon.body;
              if (body.blocked.right || body.blocked.left) touched = true;
              if (mode === 'hit' && hitAt === null && touched) {
                mon.hit(scout.x);
                hitAt = time;
              }
              const before = body.velocity.y;
              mon.act(time, scout, ground);
              if (body.velocity.y < before && body.velocity.y < 0) jumps.push(time);
              if (time === hitAt && dir * body.velocity.x >= 0) throw Error('Chase overwrote knockback');
              peak = Math.max(peak, floor - body.bottom);
              if (dir * (mon.x - 480) > 80 && body.blocked.down) reached = true;
            }
            results.push({ planet: planet.id, dir, mode, jumps, peak, reached, hitAt, touched });
            collider.destroy();
            mon.destroy();
            pickup.destroy();
            ground.clear(true, true);
            ground.destroy();
            world.postUpdate();
          };

          for (const planet of Object.values(PLANETS)) {
            const def = planet.monsters.find(m => m.behavior === 'chase');
            if (!def) continue;
            for (const dir of [-1, 1]) {
              for (const mode of ['step', 'stairs', 'hit', 'roof', 'edge', 'wall', 'far', 'flat']) run(planet, def, dir, mode);
            }
          }
          run(PLANETS.moon, PLANETS.moon.monsters.find(m => m.behavior === 'wander'), 1, 'wander');
          run(PLANETS.pluto, PLANETS.pluto.monsters.find(m => m.behavior === 'fly'), 1, 'fly');
          resolve(results);
        } catch (error) { reject(error); }
      } },
    });
  }));

  for (const result of cases) {
    const why = JSON.stringify(result);
    const { jumps, mode, peak, hitAt } = result;
    if (mode === 'wander') assert(result.touched, why);
    if (mode === 'fly') assert(!result.touched && !result.reached, why);
    if (['step', 'stairs', 'hit'].includes(mode)) {
      assert(result.reached, why);
      assert.equal(jumps.length, mode === 'stairs' ? 2 : 1, why);
      if (mode === 'stairs') assert(jumps[1] - jumps[0] >= 900, why);
      if (mode === 'hit') assert(hitAt !== null && jumps[0] - hitAt >= 450, why);
      if (mode === 'step') assert(peak >= 40 && peak <= 44, why);
    } else assert.equal(jumps.length, 0, why);
  }
  console.log('PASS', cases.length, 'ledge pursuit cases.');
} finally {
  await browser.close();
}
