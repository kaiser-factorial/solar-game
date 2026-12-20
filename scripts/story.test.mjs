import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const { outputFiles } = await build({
  bundle: true, write: false, format: 'esm', platform: 'node',
  entryPoints: ['src/systems/story.ts'],
});
const { chapters, storyFor } = await import('data:text/javascript;base64,' +
  Buffer.from(outputFiles[0].contents).toString('base64'));

const route = ['moon', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];
test('eight main shards join the two lines without inward travel or a room reward', () => {
  for (let i = 0; i <= route.length; i++) {
    const orbs = route.slice(0, i);
    const { earned, steps, hint } = storyFor({ orbs, planets: {} });
    assert.equal(steps, i);
    assert.deepEqual(earned, ['opening', ...orbs]);
    assert.ok(hint.toLowerCase().includes(route[i] ?? 'journal'));
  }
});

test('secrets and inner planets add only their own pages and only when completed', () => {
  const rooms = ['moon:crack', 'moon:vault'];
  for (const id of rooms) {
    const moon = { openedEntrances: rooms, discoveredSecrets: rooms, completedSecrets: [id] };
    const save = { orbs: ['moon', 'earth', 'venus', 'mercury'], planets: { moon } };
    const original = structuredClone(save);
    const { earned, steps } = storyFor(save);
    assert.equal(steps, 2);
    assert.equal(earned.length, 6);
    assert.ok(earned.includes(id) && earned.includes('venus') && earned.includes('mercury'));
    assert.deepEqual(save, original);
  }
  const all = storyFor({ orbs: [...route, 'venus', 'mercury'], planets: { moon: { completedSecrets: rooms } } });
  assert.equal(all.earned.length, 13);
  assert.deepEqual(all.earned, Object.keys(chapters));
});

test('old partial victories, repeat claims and new profiles cannot add phantom pages', () => {
  const old = { orbs: ['moon', 'jupiter'], planets: {
    jupiter: { bossDefeated: true }, pluto: { bossDefeated: true },
  } };
  assert.deepEqual(storyFor(old).earned, ['opening', 'moon', 'jupiter', 'pluto']);
  assert.equal(storyFor(old).steps, 8);
  assert.deepEqual(storyFor({ orbs: [], planets: {} }).earned, ['opening']);
});
