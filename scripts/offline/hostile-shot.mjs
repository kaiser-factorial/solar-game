// MOON_CHROME=/path/to/chrome node scripts/offline/hostile-shot.mjs
// Exercise Phaser's real fixed steps in an offline page, without a game server.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import puppeteer from 'puppeteer-core';
import earth from '../../content/planets/earth.json' with { type: 'json' };
import jupiter from '../../content/planets/jupiter.json' with { type: 'json' };

const { outputFiles } = await build({
  bundle: true, write: false, format: 'iife', globalName: 'fixture',
  stdin: { resolveDir: process.cwd(), contents: `
    export {default as Phaser} from 'phaser';
    export {launchHostileShot} from './src/entities/HostileShot';
    export {makeCoreTextures} from './src/systems/textures';
  ` },
});

assert(process.env.MOON_CHROME, 'Set MOON_CHROME to a Chrome or Chromium executable.');
const browser = await puppeteer.launch({
  executablePath: process.env.MOON_CHROME, headless: 'shell',
  args: ['--disable-background-networking', ...(process.env.MOON_SINGLE_PROCESS === '1'
    ? ['--single-process', '--in-process-gpu'] : [])],
});

try {
  const page = await browser.newPage();
  await page.setOfflineMode(true);
  await page.addScriptTag({ content: outputFiles[0].text });
  const cases = await page.evaluate(gravities => new Promise((resolve, reject) => {
    const { Phaser, launchHostileShot, makeCoreTextures } = fixture;
    new Phaser.Game({
      type: Phaser.CANVAS, width: 960, height: 540, audio: { noAudio: true },
      physics: { default: 'arcade' },
      scene: { create() {
        try {
          makeCoreTextures(this);
          const { add, world } = this.physics;
          const shots = add.group({ allowGravity: false });
          const stationary = (x, y, w, h) => {
            const box = this.add.rectangle(x, y, w, h);
            add.existing(box, true);
            return box;
          };
          const floor = stationary(480, 460, 960, 32);
          const results = [];
          for (const gravity of gravities) {
            world.gravity.y = gravity;
            for (const dx of [64, -64, 180, -180, 300, -300]) {
              for (const mode of ['still', 'dodge', 'wall']) {
                const shot = launchHostileShot(this, shots, 480 + dx, 314, 480, 419);
                // Player.ts places the center of the scout's 20×42 body 4 px below the sprite.
                const scout = stationary(mode === 'dodge' ? 480 - Math.sign(dx) * 80 : 480, 423, 20, 42);
                const wall = mode === 'wall' && stationary(480 + dx / 2, 220, 8, 440);
                let hitAt = null, closest = Infinity, end;
                for (let step = 1; step <= world.fps * 3; step++) {
                  world.singleStep();
                  if (wall && world.collide(shots, wall)) { end = 'wall'; break; }
                  if (world.collide(shots, floor)) { end = 'floor'; break; }
                  if (world.overlap(shots, scout)) hitAt ??= step / world.fps;
                  closest = Math.min(closest, Math.hypot(shot.x - 480, shot.y - 419));
                }
                results.push({ gravity, dx, mode, hitAt, closest, end });
                shot.destroy();
                scout.destroy();
                if (wall) wall.destroy();
              }
            }
          }
          resolve(results);
        } catch (err) { reject(err); }
      } },
    });
  }), [earth, jupiter].map(planet => Math.max(380, 2600 * planet.gravity)));

  for (const result of cases) {
    const why = JSON.stringify(result);
    assert.equal(result.end, result.mode === 'wall' ? 'wall' : 'floor', why);
    if (result.mode !== 'wall') assert(result.closest < 5, why);
    if (result.mode === 'still') assert(result.hitAt > 0.5 && result.hitAt <= 1.5, why);
    else assert.equal(result.hitAt, null, why);
  }
  console.log('PASS', cases.length, 'hostile trajectories including stationary, dodge and terrain cases.');
} finally {
  await browser.close();
}
