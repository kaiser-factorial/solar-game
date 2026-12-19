// Run from the game checkout with node scripts/rooms.check.mjs.
// No game boot, browser, credentials or persistent storage.
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const mod = await build({
  bundle:true, write:false, format:'esm',
  stdin:{resolveDir:process.cwd(), contents:`
    export { MOON_SECRETS, MOON_LABELS, MOON_ROOMS } from './src/rooms/moon';
    export { PLANETS } from './src/content';
    export { mulberry32 } from './src/systems/rng';
    export { generateHeights, maxJumpTiles } from './src/systems/terrain';
    export { BALANCE } from './src/systems/balance';
  `},
});
const { MOON_SECRETS, MOON_LABELS, MOON_ROOMS, PLANETS, mulberry32, generateHeights, maxJumpTiles, BALANCE } =
  await import('data:text/javascript;base64,' + Buffer.from(mod.outputFiles[0].contents).toString('base64'));

const { terrain, gravity, collectibles } = PLANETS.moon;
const { tile, jumpVelocity, playerSpeed } = BALANCE;
const rng = mulberry32(terrain.seed);
const heights = generateHeights(rng, terrain.width, terrain.verticality);
// Reproduce the original platform and pickup draws to check entrance clearance.
const occupied = new Set();
const maxSteps = Math.max(2, Math.floor(maxJumpTiles(gravity) * 0.65));
for (let i = 10; i < terrain.width - 30;) {
  if (rng() >= BALANCE.platformChance) { i += 4; continue; }
  const width = 2 + Math.floor(rng() * 3);
  const steps = 2 + Math.floor(rng() * (maxSteps - 1));
  if (steps < 4) for (let x = i; x < i + width; x++) occupied.add(x);
  i += width + BALANCE.platformMinGapCols + Math.floor(rng() * (BALANCE.platformMaxGapCols - BALANCE.platformMinGapCols));
}
for (let i = 0; i < collectibles.treasure.count + collectibles.food.count; i++) {
  occupied.add(8 + Math.floor(rng() * (terrain.width - 38)));
}
assert.equal(PLANETS.jupiter.collectibles.weapon.id, 'spaceblaster');
assert.equal(MOON_SECRETS.length, 2);
assert.equal(Object.keys(MOON_ROOMS).length, MOON_SECRETS.length);
const ids = new Set();
for (const gate of MOON_SECRETS) {
  for (const id of [gate.id, gate.roomId, gate.rewardId]) {
    assert.ok(id && !ids.has(id), 'missing or duplicate id ' + id);
    ids.add(id);
  }
  const slug = gate.id.split(':')[1];
  assert.equal(gate.rewardId, 'moon:reward:' + slug);
  assert.equal(gate.roomId, 'moon:room:' + slug);
  assert.ok(MOON_LABELS[gate.id]?.name && MOON_LABELS[gate.id].reward && gate.clue);
  assert.equal(gate.requires.ability, {crack:'sword', vault:'spaceblaster'}[slug]);
  const col = gate.anchor.column;
  assert.ok(Number.isInteger(col) && col > 6 && col < terrain.width - 27);
  for (let x = col - 1; x <= col + 1; x++) {
    assert.equal(occupied.has(x), false, 'blocked entrance at column ' + x);
    assert.equal(heights[x], heights[col], 'landing is not level');
  }
  const room = MOON_ROOMS[gate.roomId];
  assert.ok(room && room.floor * tile < BALANCE.worldHeight);
  assert.ok(Math.abs(room.spawn - room.exit) * tile < 68, 'immediate exit unavailable');
  for (const x of [room.spawn, room.exit]) {
    assert.ok(x > 1 && x < 29 && room.vents.every(c => Math.abs(c + 0.5 - x) > 1));
  }
  // Bound each step by the flight time of an unboosted jump on descent.
  // The live Arcade test checks body offsets, discrete ticks and collisions.
  let edge = room.spawn, row = room.floor;
  for (const [x, y, width] of room.platforms) {
    assert.ok(x >= 0 && width >= 1 && x + width <= 30 && y >= 3 && y < room.floor);
    const d = jumpVelocity ** 2 - 2 * room.gravity * tile * (row - y);
    assert.ok(d >= 0, 'step too high');
    const reach = playerSpeed * (jumpVelocity + Math.sqrt(d)) / room.gravity;
    assert.ok((x - edge + 1) * tile < reach, 'step too far');
    edge = x + width;
    row = y;
  }
  const [rx, ry] = room.reward;
  assert.ok(room.platforms.some(([x, y, w]) => ry === y && rx > x && rx < x + w));
  console.log('PASS', gate.id, 'anchor', col, 'floor', BALANCE.worldHeight - heights[col] * tile, gate.rewardId);
}
