// Run on Node 22+ from the game root. Exercise real save and visit code
// using temporary guest slots only. No DOM, browser storage, SDK or network.
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const { outputFiles } = await build({
  bundle: true, write: false, format: 'esm', platform: 'node',
  stdin: { resolveDir: process.cwd(), contents: `
    export { Expedition } from './src/systems/expedition';
    export { state } from './src/systems/save';
    export { canLand } from './src/systems/travel';
    export { SECRET_REWARDS } from './src/systems/profilesSecrets';
    export { MOON_SECRETS } from './src/rooms/moon';
  ` },
});
const mod = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const { Expedition, state, canLand, SECRET_REWARDS, MOON_SECRETS } = mod;
const sword = MOON_SECRETS.find(s => s.requires.ability === 'sword');
const vault = MOON_SECRETS.find(s => s.requires.ability === 'spaceblaster');
const input = { sample() { throw Error('This test must not sample input'); }, reset() {}, destroy() {} };

test('authored seals and persisted reward identities match exactly', () => {
  assert.deepEqual(Object.keys(SECRET_REWARDS).sort(), MOON_SECRETS.map(s => s.id).sort());
  for (const def of MOON_SECRETS) {
    assert.deepEqual(SECRET_REWARDS[def.id], {
      planetId: 'moon', rewardId: def.rewardId, ability: def.requires.ability,
    });
  }
});

test('only the current visit can earn its own award, once', () => {
  state.startTemporaryGuest('Scout');
  const trip = new Expedition('moon');
  const { progress } = trip.participant(trip.planet, input);
  const stone = 'moon:treasure:001';
  assert.equal(trip.enter(sword), null);
  assert.equal(state.openEntrance('moon', vault.id), 'invalid');
  assert.equal(state.openEntrance('moon', sword.id), 'granted');
  const room = trip.enter(sword);
  assert.ok(room);
  const visit = trip.participant(room, input);
  assert.equal(progress.claim(trip.planet, stone), 'invalid');
  assert.equal(visit.progress.claim(room, vault.rewardId), 'invalid');
  assert.equal(visit.progress.claim({ ...room, actorId: 'other' }, sword.rewardId), 'invalid');
  assert.equal(visit.progress.claim(room, sword.rewardId), 'granted');
  assert.equal(visit.progress.claim(room, sword.rewardId), 'already-owned');
  assert.equal(state.treasureCount('moon'), 0);
  assert.equal(trip.leave(room), true);
  assert.equal(trip.leave(room), false);
  assert.equal(visit.progress.claim(room, sword.rewardId), 'invalid');
  assert.equal(progress.claim(trip.planet, stone), 'granted');
  assert.equal(progress.claim(trip.planet, stone), 'already-owned');
  assert.equal(state.treasureCount('moon'), 1);
  assert.equal(state.save.inventory[sword.rewardId], 1);
  assert.equal(progress.claim(trip.planet, 'moon:treasure:999'), 'invalid');
  assert.equal(progress.claim(trip.planet, 'earth:shard'), 'invalid');
  trip.end();
  assert.equal(progress.claim(trip.planet, 'moon:shard'), 'invalid');
});

test('a previous scout cannot consume food or claim for the next scout', () => {
  state.startTemporaryGuest('A');
  const old = new Expedition('moon');
  const { progress } = old.participant(old.planet, input);
  state.startTemporaryGuest('B');
  state.addItem('star-berry');
  const before = state.snapshot();
  assert.equal(progress.claim(old.planet, 'moon:shard'), 'invalid');
  assert.equal(progress.eat(), null);
  progress.damage(1);
  assert.deepEqual(state.snapshot(), before);
});

test('an old shard unlocks travel without another heart or a fabricated claim', () => {
  state.startTemporaryGuest('Scout');
  assert.equal(canLand('earth'), false);
  state.save.orbs.push('moon');
  const before = state.snapshot();
  assert.equal(canLand('earth'), true);
  assert.equal(state.addOrb('moon'), 'already-owned');
  assert.deepEqual(state.snapshot(), before);
});

test('even an unlocked second gate cannot substitute its reward into a live visit', () => {
  state.startTemporaryGuest('Scout');
  assert.equal(state.claimBlaster('jupiter'), 'granted');
  state.openEntrance('moon', sword.id);
  assert.equal(state.openEntrance('moon', vault.id), 'granted');
  const trip = new Expedition('moon');
  const mixed = { ...vault, roomId: sword.roomId };
  assert.equal(trip.enter(mixed), null);
  const origin = trip.enter(sword);
  const visit = trip.participant(origin, input);
  assert.equal(visit.progress.claim(origin, vault.rewardId), 'invalid');
  assert.equal(visit.progress.claim(origin, sword.rewardId), 'granted');
  trip.leave(origin);
  assert.throws(() => trip.participant(origin, input), /visit has ended/);
  assert.equal(state.save.inventory[vault.rewardId], undefined);
});

test('the Spaceblaster belongs to one active Jupiter visit', () => {
  state.startTemporaryGuest('Scout');
  const id = 'jupiter:weapon:spaceblaster';
  const other = new Expedition('moon');
  assert.equal(other.participant(other.planet, input).progress.claim(other.planet, id), 'invalid');
  const trip = new Expedition('jupiter');
  const { progress } = trip.participant(trip.planet, input);
  assert.equal(progress.claim(other.planet, id), 'invalid');
  assert.equal(progress.claim(trip.planet, 'jupiter:weapon:unknown'), 'invalid');
  assert.equal(progress.hasAbility('spaceblaster'), false);
  assert.equal(progress.claim(trip.planet, id), 'granted');
  assert.equal(progress.hasAbility('spaceblaster'), true);
  assert.equal(progress.claim(trip.planet, id), 'already-owned');
  trip.end();
  assert.equal(progress.claim(trip.planet, id), 'invalid');
  assert.equal(state.save.inventory.spaceblaster, 1);
});
