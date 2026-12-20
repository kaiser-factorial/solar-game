// node --test scripts/profiles.test.cjs
// Actual game modules with isolated storage, synthetic account rows and no real SDK.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readFileSync } = require('node:fs');
const { resolve, dirname } = require('node:path');
const { webcrypto } = require('node:crypto');
const ts = require('typescript');
const root = resolve(__dirname, '..');
const legacy = 'solar-scouts-v1';
const prefix = 'moon-shard:v2:';
const active = prefix + 'active-guest';
const guestKey = id => prefix + 'guest:' + id;
const accountKey = id => prefix + 'account:' + id;
const hero = { skin: 0, hair: 1, suit: 3, visor: 0, accessory: 0, pattern: 0 };
const old = {
  save: {
    version: 1, settings: { controls: 'keyboard', sound: 'off' },
    hearts: { max: 4, current: 3.5 }, orbs: ['moon'], currentPlanet: 'earth',
    inventory: { 'moon-silver': 9, 'star-berry': 0, spaceblaster: 1 },
    planets: { moon: { treasureFound: 8, bossDefeated: true } },
  },
  character: hero, playerName: 'Legacy',
};
const legacyBytes = JSON.stringify(old, null, 2);
const oldSlots = () => new Map([[legacy, legacyBytes]]);
const programs = new Map();

function game(db = new Map()) {
  const modules = new Map();
  const storage = {
    getItem: key => db.get(key) ?? null,
    setItem: (key, data) => db.set(key, data),
    removeItem: key => db.delete(key),
    get length() { return db.size; },
    key(index) { return [...db.keys()][index]; },
  };
  const effects = [];
  const fixture = {
    id: 'account-A',
    profile: { data: { id: 'account-A', player_name: 'Account A', character: {} } },
    row: { data: { id: 'account-A', data: structuredClone(old.save) } },
  };
  const sdk = {
    auth: {
      async getSession() { return { data: { session: { user: { id: fixture.id } } } }; },
      async getUser() { return { data: { user: { id: fixture.id } } }; },
      async signInWithPassword() { return this.getUser(); },
      async signUp() { effects.push('signup'); },
      async signOut() { return {}; },
    },
    from(table) {
      return {
        select() { return this; },
        eq(key, id) { assert.equal(key, 'id'); assert.equal(id, fixture.id); return this; },
        async maybeSingle() { return table === 'scouts_profiles' ? fixture.profile : fixture.row; },
        async upsert() { effects.push(table); },
      };
    },
  };
  function load(file) {
    if (modules.has(file)) return modules.get(file);
    if (file.endsWith('.json')) return JSON.parse(readFileSync(file, 'utf8'));
    if (!programs.has(file)) {
      const source = readFileSync(file + '.ts', 'utf8');
      const { outputText } = ts.transpileModule(source, {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
      });
      programs.set(file, new vm.Script(outputText, { filename: file + '.ts' }));
    }
    const exports = {};
    modules.set(file, exports);
    programs.get(file).runInNewContext({
      exports, structuredClone, crypto: webcrypto, localStorage: storage,
      setTimeout(fn) { effects.push('timer'); return fn; },
      require(name) {
        if (name === '@supabase/supabase-js') return { createClient: () => sdk };
        if (name === './config') return { SUPABASE_URL: 'fake', SUPABASE_KEY: 'fake' };
        assert.ok(name.startsWith('.'), 'unexpected import ' + name);
        return load(resolve(dirname(file), name));
      },
    });
    return exports;
  }
  const { state } = load(resolve(root, 'src/systems/save'));
  const online = load(resolve(root, 'src/lib/supabase'));
  const profiles = load(resolve(root, 'src/systems/profiles'));
  state.loadLocal();
  const stored = () => JSON.parse(db.get(guestKey(state.profileId)));
  const { PLANETS, FOOD_HEALS } = load(resolve(root, 'src/content'));
  return { state, online, profiles, stored, fixture, db, sdk, storage, effects, PLANETS, FOOD_HEALS };
}

test('v1 preserves exact bytes, backup, half-hearts, settings, blaster and unlocks', () => {
  const { db, stored, state } = game(oldSlots());
  const original = structuredClone(old.save);
  const v2 = stored();
  assert.equal(db.get(legacy), legacyBytes);
  assert.equal(JSON.parse(db.get(prefix + 'legacy-backup')).raw, legacyBytes);
  assert.equal(v2.save.version, 2);
  assert.equal(v2.playerName, old.playerName);
  assert.deepEqual(v2.character, hero);
  for (const key of ['settings','inventory','orbs','hearts','currentPlanet']) assert.deepEqual(v2.save[key], original[key]);
  assert.equal(v2.save.planets.moon.bossDefeated, true);
  assert.deepEqual(v2.save.planets.moon.collectedIds, []);
  assert.equal(state.treasureCount('moon'), 8);
  assert.equal(state.hasBlaster(), true);
  const before = [...db];
  assert.equal(game(db).state.profileId, state.profileId);
  assert.deepEqual([...db], before);
});

test('older characters get neutral optional cosmetics and counters cap without destroying inventory', () => {
  const version = structuredClone(old);
  delete version.character.accessory;
  delete version.character.pattern;
  version.save.planets.moon.treasureFound = 111;
  version.save.inventory['moon-silver'] = 111;
  const g = game(new Map([[legacy, JSON.stringify(version)]]));
  assert.deepEqual(g.stored().character, hero);
  assert.equal(g.state.treasureCount('moon'), 10);
  assert.equal(g.state.save.inventory['moon-silver'], 111);
  assert.equal(g.state.planet('moon').collectedIds.length, 0);
});

test('shards award one heart once, do not refill health twice and respect old high limits', () => {
  const { state, stored } = game();
  state.startGuest('Guest');
  assert.equal(state.addOrb('moon'), 'granted');
  state.damage(0.5);
  const before = stored();
  assert.equal(before.save.hearts.max, 4);
  assert.equal(before.save.hearts.current, 3.5);
  assert.equal(before.save.planets.moon.bossDefeated, true);
  assert.equal(state.addOrb('moon'), 'already-owned');
  assert.deepEqual(stored(), before);
  for (const cap of [10, 12]) {
    state.save.hearts.max = cap;
    state.addOrb(cap === 10 ? 'earth' : 'venus');
    assert.equal(stored().save.hearts.max, cap);
  }
  assert.equal(state.addOrb('none'), 'invalid');
});

test('either legacy boss flag alone blocks a duplicate reward', () => {
  for (const missing of ['flag', 'orb']) {
    const version = structuredClone(old);
    if (missing === 'flag') delete version.save.planets.moon.bossDefeated;
    else version.save.orbs = [];
    const { state, stored } = game(new Map([[legacy, JSON.stringify(version)]]));
    const before = stored();
    assert.equal(state.addOrb('moon'), 'already-owned');
    assert.deepEqual(stored(), before);
  }
});

test('first treasure commits credit and inventory together, survives reload and rejects duplicate and bad ordinals', () => {
  const { state, db, stored } = game();
  state.startGuest('A');
  for (const n of [0, -1, 2.5, 11, NaN]) assert.equal(state.claimTreasure('moon', n), 'invalid');
  assert.equal(state.claimTreasure('moon', 1), 'granted');
  assert.deepEqual(stored().save.planets.moon.collectedIds, ['moon:treasure:001']);
  assert.equal(stored().save.inventory['moon-silver'], 1);
  const again = game(db);
  assert.equal(again.state.claimTreasure('moon', 1), 'already-owned');
  assert.equal(again.state.treasureCount('moon'), 1);
  assert.equal(again.stored().save.inventory['moon-silver'], 1);
});

test('historical credit uses max, not sum, and excludes chamber rewards', () => {
  const { state, db } = game(oldSlots());
  for (let n = 1; n <= 3; n++) state.claimTreasure('moon', n);
  assert.equal(state.treasureCount('moon'), 8);
  for (let n = 4; n <= 9; n++) state.claimTreasure('moon', n);
  assert.equal(state.treasureCount('moon'), 9);
  state.openEntrance('moon', 'moon:crack');
  assert.equal(state.claimSecret('moon', 'moon:crack'), 'granted');
  const after = game(db).state;
  assert.equal(after.treasureCount('moon'), 9);
  assert.equal(after.save.inventory['moon-silver'], 18);
  assert.equal(after.claimSecret('moon', 'moon:crack'), 'already-owned');
  assert.equal(after.save.inventory['moon:reward:crack'], 1);
});

test('secrets require a registered entrance and the matching ability', () => {
  const { state, db } = game();
  state.startGuest('A');
  assert.equal(state.discoverSecret('moon', 'moon:vault'), 'granted');
  assert.equal(state.openEntrance('moon', 'moon:vault'), 'invalid');
  assert.equal(state.openEntrance('earth', 'moon:crack'), 'invalid');
  assert.equal(state.openEntrance('moon', 'unknown'), 'invalid');
  assert.equal(state.claimSecret('moon', 'moon:crack'), 'invalid');
  state.addItem('spaceblaster');
  assert.equal(state.openEntrance('moon', 'moon:vault'), 'invalid');
  assert.equal(state.claimBlaster('jupiter'), 'granted');
  assert.equal(state.openEntrance('moon', 'moon:vault'), 'granted');
  assert.equal(state.claimSecret('moon', 'moon:vault'), 'granted');
  assert.equal(game(db).state.claimSecret('moon', 'moon:vault'), 'already-owned');
  assert.equal(state.treasureCount('moon'), 0);
});

test('targeted eating never spends a different food and snapshot cannot mutate state', () => {
  const { state, FOOD_HEALS } = game(oldSlots());
  state.addItem('star-berry');
  state.addItem('honey-apple');
  assert.equal(state.eatFood(FOOD_HEALS, 'honey-apple').kind, 'healed');
  assert.equal(state.eatFood(FOOD_HEALS, 'honey-apple'), null);
  assert.equal(state.save.inventory['star-berry'], 1);
  assert.equal(state.eatFood(FOOD_HEALS).kind, 'powerup');
  const snapshot = state.snapshot();
  snapshot.hearts.max = 100;
  assert.equal(state.save.hearts.max, 4);
});

test('two guests with the same name switch by ID without erasure', () => {
  const { state, db } = game();
  state.startGuest('Scout');
  const first = state.profileId;
  state.character = hero;
  state.addOrb('moon');
  state.resetForSignOut();
  state.startGuest('Scout');
  const second = state.profileId;
  assert.notEqual(second, first);
  assert.equal(state.character, null);
  state.addItem('star-berry', 2);
  assert.equal(game(db).state.profileId, second);
  state.switchGuest(first);
  assert.equal(state.character.suit, hero.suit);
  assert.equal(state.save.inventory['star-berry'], undefined);
  assert.equal(state.save.hearts.max, 4);
  assert.equal(game(db).state.guests().length, 2);
  state.switchGuest(second);
  assert.equal(state.save.hearts.max, 3);
});

test('guest transfer validates preview, makes a new slot, rejects repeated imports and strips unrelated data', () => {
  const original = game(oldSlots());
  const raw = original.profiles.exportGuest(original.state.profileId);
  const destination = game();
  destination.state.startGuest('Local');
  const local = destination.state.profileId;
  const imported = JSON.stringify({ ...JSON.parse(raw), token: 'synthetic' });
  assert.equal(destination.profiles.previewGuest(imported).playerName, 'Legacy');
  assert.equal(destination.state.guests().length, 1);
  destination.state.importGuest(imported);
  assert.notEqual(destination.state.profileId, original.state.profileId);
  assert.doesNotMatch(destination.profiles.exportGuest(destination.state.profileId), /synthetic/);
  assert.throws(() => destination.state.importGuest(raw));
  assert.throws(() => destination.state.importGuest('{"save":{"version":99}}'));
  destination.state.switchGuest(local);
  assert.equal(destination.state.playerName, 'Local');
});

test('unreadable v1 and v2 data remain untouched, even after another player saves', () => {
  for (const raw of ['{', '{"save":{"version":99}}', JSON.stringify({ ...old, save: { ...old.save, inventory: null } })]) {
    const { db, state } = game(new Map([[legacy, raw]]));
    assert.equal(state.profileId, '');
    assert.ok(state.warning);
    state.startGuest('Independent');
    state.touch();
    game(db);
    assert.equal(db.get(legacy), raw);
  }
  const { state, db, stored } = game(oldSlots());
  const key = guestKey(state.profileId);
  const broken = stored();
  broken.save.planets.moon.collectedIds = ['moon:treasure:001','moon:treasure:001'];
  const raw = JSON.stringify(broken);
  db.set(key, raw);
  const next = game(db);
  assert.equal(next.state.profileId, '');
  assert.ok(next.state.warning);
  next.state.startGuest('Independent');
  assert.equal(db.get(key), raw);
});

test('interruption at each migration write retains raw v1 and resumes into one slot', () => {
  for (const failAt of [1, 2, 3, 4]) {
    const { storage, state, db } = game();
    db.set(legacy, legacyBytes);
    const original = storage.setItem;
    let n = 0;
    storage.setItem = (...args) => { if (++n === failAt) throw new Error('quota'); original(...args); };
    state.loadLocal();
    assert.ok(state.warning);
    assert.equal(db.get(legacy), legacyBytes);
    const after = game(db);
    assert.equal(after.state.playerName, 'Legacy');
    assert.equal(after.state.guests().length, 1);
  }
});

test('failed claims never mutate, stale tabs cannot clobber and temporary sessions never persist', () => {
  const { state, storage, db, stored } = game(oldSlots());
  const stale = game(db);
  state.claimTreasure('moon', 1);
  const before = stored();
  assert.equal(stale.state.addOrb('earth'), 'storage-error');
  assert.deepEqual(stored(), before);
  storage.setItem = () => { throw new Error('quota'); };
  assert.equal(state.claimTreasure('moon', 2), 'storage-error');
  assert.equal(state.save.inventory['moon-silver'], 10);
  assert.deepEqual(stored(), before);
  assert.match(state.status, /Could not save/);
  state.startTemporaryGuest('Test');
  assert.equal(state.addOrb('moon'), 'granted');
  assert.equal(game(db).state.playerName, 'Legacy');
});

const login = g => g.online.signInWithNamePin('Account', '1234');

test('verified v1 account uses its own identity, persists local dirty progress and never uploads to legacy tables', async () => {
  const g = game(oldSlots());
  const guest = g.state.profileId;
  assert.equal((await login(g)).ok, true);
  assert.equal(g.state.authed, true);
  assert.equal(g.state.authUserId, 'account-A');
  assert.notEqual(g.state.profileId, guest);
  assert.equal(g.state.character, null);
  assert.equal(g.state.playerName, 'Account A');
  assert.match(g.state.status, /cloud sync paused/);
  g.state.addItem('star-berry', 4);
  g.state.flush();
  assert.equal(JSON.parse(g.db.get(accountKey('account-A'))).dirty, true);
  const reload = game(g.db);
  await reload.online.restoreSession();
  assert.equal(reload.state.save.inventory['star-berry'], 4);
  assert.equal(reload.state.authUserId, 'account-A');
  assert.deepEqual(reload.effects, []);
  await reload.online.signOutUser();
  reload.state.switchGuest(guest);
  assert.equal(reload.state.character.suit, hero.suit);
  assert.equal(reload.state.save.inventory['star-berry'], 0);
  assert.equal(g.db.get(legacy), legacyBytes);
  assert.deepEqual(g.effects, []);
});

test('verified account B starts empty, never inheriting guest or account A data', async () => {
  const g = game(oldSlots());
  assert.equal((await login(g)).ok, true);
  g.state.addOrb('earth');
  await g.online.signOutUser();
  g.fixture.id = 'account-B';
  g.fixture.row = { data: null };
  g.fixture.profile = { data: null };
  assert.equal((await login(g)).ok, true);
  assert.equal(g.state.authUserId, 'account-B');
  assert.equal(g.state.character, null);
  assert.equal(g.state.save.orbs.length, 0);
  assert.equal(g.state.hasBlaster(), false);
  g.state.addItem('star-berry', 5);
  await g.online.signOutUser();
  g.fixture.id = 'account-A';
  assert.equal((await login(g)).ok, true);
  assert.equal(g.state.save.orbs.length, 2);
  assert.equal(g.state.save.inventory['star-berry'], 0);
  assert.deepEqual(g.effects, []);
});

for (const [label, corrupt] of [
  ['failed profile read', f => f.profile = { data: null, error: { message: 'offline' } }],
  ['failed save read', f => f.row = { data: null, error: { message: 'offline' } }],
  ['missing save row with existing profile', f => f.row = { data: null }],
  ['future schema', f => f.row.data.data.version = 99],
  ['v2 in legacy table', f => f.row.data.data.version = 2],
  ['v1 with null inventory', f => f.row.data.data.inventory = null],
  ['cross-account profile', f => f.profile.data.id = 'account-B'],
  ['cross-account save', f => f.row.data.id = 'account-B'],
  ['malformed appearance', f => f.profile.data.character = { suit: 6 }],
]) {
  test(label + ' does not adopt or schedule uploads', async () => {
    const g = game(oldSlots());
    const before = [...g.db];
    corrupt(g.fixture);
    assert.equal((await login(g)).ok, false);
    assert.equal(g.state.authed, false);
    assert.equal(g.state.playerName, 'Legacy');
    assert.deepEqual([...g.db], before);
    assert.deepEqual(g.effects, []);
  });
}

test('failed login cannot create an account', async () => {
  const g = game();
  g.sdk.auth.signInWithPassword = async () => ({ error: { message: 'offline' } });
  assert.equal((await login(g)).ok, false);
  assert.deepEqual(g.effects, []);
});

test('delayed auth lookup and delayed legacy read cannot modify a subsequent guest', async () => {
  for (const stage of ['auth', 'row']) {
    const g = game();
    let release;
    const pause = new Promise(resolve => { release = resolve; });
    if (stage === 'auth') g.sdk.auth.getUser = () => pause;
    else g.fixture.row = pause;
    const pending = login(g);
    await new Promise(resolve => setImmediate(resolve));
    await g.online.signOutUser();
    g.state.startGuest('B');
    g.state.addItem('star-berry', 5);
    release(stage === 'auth'
      ? { data: { user: { id: 'account-A' } } }
      : { data: { id: 'account-A', data: old.save } });
    await pending;
    assert.equal(g.state.playerName, 'B');
    assert.equal(g.state.save.inventory['star-berry'], 5);
    assert.equal(g.db.has(accountKey('account-A')), false);
    assert.deepEqual(g.effects, []);
  }
});

test('changed verified account after a delayed read cannot use the prior identity', async () => {
  const g = game();
  let calls = 0;
  g.sdk.auth.getUser = async () => ({ data: { user: { id: ++calls === 1 ? 'account-A' : 'account-B' } } });
  assert.equal((await login(g)).ok, false);
  assert.equal(g.state.authed, false);
  assert.equal(g.db.size, 0);
  assert.deepEqual(g.effects, []);
});

test('account slots cannot appear in guest picker, transfer, or another account namespace', async () => {
  const g = game();
  assert.equal((await login(g)).ok, true);
  assert.equal(g.state.guests().length, 0);
  const raw = g.db.get(accountKey('account-A'));
  assert.throws(() => g.profiles.previewGuest(raw));
  assert.throws(() => g.profiles.exportGuest(g.state.profileId));
  g.db.set(guestKey(g.state.profileId), raw);
  assert.equal(g.state.guests().length, 0);
  g.db.set(accountKey('account-B'), raw);
  await g.online.signOutUser();
  g.fixture.id = 'account-B';
  assert.equal((await login(g)).ok, false);
  assert.equal(g.state.authed, false);
  assert.deepEqual(g.effects, []);
});

test('interleaved writers detect stale revision before committing a second award', () => {
  const a = game(oldSlots());
  const b = game(a.db);
  const put = a.storage.setItem;
  let result;
  a.storage.setItem = (key, bytes) => {
    a.storage.setItem = put;
    result = b.state.claimTreasure('moon', 2);
    put(key, bytes);
  };
  assert.equal(a.state.claimTreasure('moon', 1), 'storage-error');
  assert.equal(result, 'granted');
  assert.deepEqual(a.stored().save.planets.moon.collectedIds, ['moon:treasure:002']);
});

test('transient readback failure preserves the award exactly once and future writes work', () => {
  const g = game(oldSlots());
  const read = g.storage.getItem, write = g.storage.setItem;
  let fail = false;
  g.storage.setItem = (key, bytes) => { write(key,bytes); fail = key === guestKey(g.state.profileId); };
  g.storage.getItem = key => {
    if (fail) { fail = false; throw new Error('interruption'); }
    return read(key);
  };
  assert.equal(g.state.claimTreasure('moon', 1), 'granted');
  assert.equal(g.state.claimTreasure('moon', 1), 'already-owned');
  assert.equal(g.state.claimTreasure('moon', 2), 'granted');
  assert.equal(g.stored().save.inventory['moon-silver'], 11);
});

test('restore needs a matching confirmed account selection, including after failed sign-in and sign-out', async () => {
  const g = game();
  g.fixture.row.error = { message: 'offline' };
  assert.equal((await login(g)).ok, false);
  const a = game(g.db);
  await a.online.restoreSession();
  assert.equal(a.state.authed, false);
  assert.equal((await login(a)).ok, true);
  const b = game(a.db);
  b.fixture.id = 'account-B';
  await b.online.restoreSession();
  assert.equal(b.state.authed, false);
  a.storage.setItem = () => { throw new Error('quota'); };
  a.sdk.auth.signOut = async () => ({ error: { message: 'offline' } });
  await a.online.signOutUser();
  const after = game(a.db);
  await after.online.restoreSession();
  assert.equal(after.state.authed, false);
  assert.ok(a.db.has(accountKey('account-A')));
});

test('re-exporting an imported guest cannot bypass duplicate detection', () => {
  const a = game(oldSlots());
  const b = game();
  b.state.importGuest(a.profiles.exportGuest(a.state.profileId));
  assert.throws(() => a.state.importGuest(b.profiles.exportGuest(b.state.profileId)));
  assert.equal(a.state.guests().length, 1);
});

test('cross-tab sign-out and guest switch invalidate a pending account restore', async () => {
  const a = game();
  assert.equal((await login(a)).ok, true);
  const b = game(a.db);
  let release;
  b.sdk.auth.getSession = () => new Promise(resolve => { release = resolve; });
  const pending = b.online.restoreSession();
  a.sdk.auth.signOut = async () => ({ error: { message: 'offline' } });
  await a.online.signOutUser();
  a.state.startGuest('Guest');
  release({data:{session:{user:{id:'account-A'}}}});
  await pending;
  assert.equal(b.state.authUserId, null);
  assert.equal(a.db.get(active), a.state.profileId);
  assert.deepEqual(b.effects, []);
});

test('parallel same-slot writers see separate tickets and expired tickets recover', () => {
  const a = game(oldSlots()), b = game(a.db);
  const put = a.storage.setItem;
  const key = guestKey(a.state.profileId);
  const marker = prefix + 'writing:' + key + ':expired';
  a.db.set(marker, String(Date.now() - 100));
  let bResult;
  a.storage.setItem = (destination, bytes) => {
    if (destination === key) bResult = b.state.claimTreasure('moon', 2);
    put(destination, bytes);
  };
  assert.equal(a.state.claimTreasure('moon', 1), 'granted');
  assert.equal(bResult, 'storage-error');
  assert.deepEqual(a.stored().save.planets.moon.collectedIds, ['moon:treasure:001']);
  assert.equal(a.db.has(marker), false);
});

test('import rejects orphaned reward inventory and impossible opened vaults', () => {
  const { stored, profiles } = game(oldSlots());
  const raw = stored();
  raw.save.inventory['moon:reward:vault'] = 1;
  assert.throws(() => profiles.previewGuest(JSON.stringify(raw)));
  const moon = raw.save.planets.moon;
  moon.completedSecrets = moon.openedEntrances = moon.discoveredSecrets = ['moon:vault'];
  moon.collectedIds = ['moon:reward:vault'];
  assert.doesNotThrow(() => profiles.previewGuest(JSON.stringify(raw)));
  delete raw.save.inventory.spaceblaster;
  assert.throws(() => profiles.previewGuest(JSON.stringify(raw)));
});

test('only a registered Jupiter pickup awards a single Spaceblaster to an active profile', () => {
  const { state, stored, db } = game();
  assert.equal(state.claimBlaster('jupiter'), 'invalid');
  state.startGuest('Explorer');
  const start = stored();
  state.addItem('spaceblaster', 4);
  assert.equal(state.claimBlaster('moon'), 'invalid');
  assert.equal(state.claimBlaster('unknown'), 'invalid');
  assert.deepEqual(stored(), start);
  assert.equal(state.hasBlaster(), false);
  assert.equal(state.claimBlaster('jupiter'), 'granted');
  const after = stored();
  assert.equal(after.save.inventory.spaceblaster, 1);
  assert.equal(after.revision, start.revision + 1);
  assert.equal(state.claimBlaster('jupiter'), 'already-owned');
  assert.equal(game(db).state.claimBlaster('jupiter'), 'already-owned');
  assert.deepEqual(stored(), after);
});

test('Jupiter must still register the Spaceblaster and a legacy owner keeps the original item', () => {
  const { state, stored, PLANETS } = game(oldSlots());
  const before = stored();
  assert.equal(state.claimBlaster('jupiter'), 'already-owned');
  assert.deepEqual(stored(), before);
  state.startTemporaryGuest('Visitor');
  PLANETS.jupiter.collectibles.weapon = { id: 'another-weapon', name: 'Other' };
  assert.equal(state.claimBlaster('jupiter'), 'invalid');
  delete PLANETS.jupiter.collectibles.weapon;
  assert.equal(state.claimBlaster('jupiter'), 'invalid');
  assert.equal(state.hasBlaster(), false);
});

test('a rejected weapon stays unavailable through flush and can be claimed once after recovery', () => {
  const { state, storage, stored } = game();
  state.startGuest('Explorer');
  const before = stored();
  const write = storage.setItem;
  storage.setItem = (key, bytes) => {
    if (key === guestKey(state.profileId)) throw new Error('quota');
    write(key, bytes);
  };
  const changes = [];
  state.onChange(() => changes.push([state.hasBlaster(), state.saveFailed]));
  assert.equal(state.claimBlaster('jupiter'), 'storage-error');
  assert.equal(state.saveFailed, true);
  assert.equal(state.hasBlaster(), false);
  assert.equal(state.openEntrance('moon', 'moon:vault'), 'invalid');
  assert.deepEqual(stored(), before);
  storage.setItem = write;
  state.flush();
  assert.deepEqual(stored(), before);
  assert.equal(state.saveFailed, true);
  assert.equal(state.claimBlaster('jupiter'), 'granted');
  assert.equal(state.saveFailed, false);
  assert.equal(stored().save.inventory.spaceblaster, 1);
  assert.deepEqual(changes, [[false, true], [true, false]]);
});

test('retrying an unsaved edit does not carry a rejected unique pickup into the profile', () => {
  const { state, storage, stored } = game();
  state.startGuest('Explorer');
  const before = stored();
  const write = storage.setItem;
  storage.setItem = () => { throw new Error('quota'); };
  state.save.currentPlanet = 'jupiter';
  assert.equal(state.touch(), false);
  assert.equal(state.claimBlaster('jupiter'), 'storage-error');
  state.flush();
  assert.equal(state.saveFailed, true);
  assert.deepEqual(stored(), before);
  storage.setItem = write;
  state.flush();
  assert.equal(state.saveFailed, false);
  assert.equal(stored().save.currentPlanet, 'jupiter');
  assert.equal(stored().save.inventory.spaceblaster, undefined);
  assert.equal(stored().revision, before.revision + 1);
});

test('a stale tab never replaces newer progress with a weapon or an edit', () => {
  const { state, db, stored } = game();
  state.startGuest('Explorer');
  const other = game(db);
  assert.equal(state.addOrb('moon'), 'granted');
  const newer = stored();
  assert.equal(other.state.claimBlaster('jupiter'), 'storage-error');
  assert.equal(other.state.hasBlaster(), false);
  other.state.save.currentPlanet = 'jupiter';
  assert.equal(other.state.touch(), false);
  other.state.flush();
  assert.equal(other.state.saveFailed, true);
  assert.deepEqual(stored(), newer);
  other.state.loadLocal();
  assert.equal(other.state.saveFailed, false);
  assert.equal(other.state.claimBlaster('jupiter'), 'granted');
  assert.deepEqual(stored().save.orbs, ['moon']);
  assert.equal(stored().save.inventory.spaceblaster, 1);
});

test('generic pickups accept only authored foods and leave legacy inventory and future saves intact', () => {
  const { state, stored, db, PLANETS } = game(oldSlots());
  const before = stored();
  const worlds = Object.values(PLANETS);
  for (const id of ['moon:reward:vault', 'moon:reward:crack', 'moon:treasure:001', 'spaceblaster',
    'unknown-food', '__proto__', 'constructor', ...worlds.map(p => p.collectibles.treasure.id)]) {
    state.addItem(id);
  }
  assert.deepEqual(state.snapshot(), before.save);
  assert.deepEqual(stored(), before);
  assert.equal(state.saveFailed, false);
  for (const world of worlds) state.addItem(world.collectibles.food.id, 2);
  const after = game(db).state;
  for (const { collectibles } of worlds) assert.equal(after.save.inventory[collectibles.food.id], 2);
  assert.equal(after.save.inventory['moon-silver'], 9);
  assert.equal(after.claimTreasure('moon', 1), 'granted');
  assert.equal(db.get(legacy), legacyBytes);
});

test('invalid food counts and overflow cannot mutate or poison the active profile', () => {
  const { state, stored } = game();
  state.startGuest('Scout');
  state.addItem('star-berry', 1);
  const before = stored();
  for (const n of [0, -1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, Number.MAX_SAFE_INTEGER]) {
    state.addItem('star-berry', n);
  }
  assert.deepEqual(state.snapshot(), before.save);
  assert.deepEqual(stored(), before);
  assert.equal(state.saveFailed, false);
  state.addItem('star-berry');
  assert.equal(stored().save.inventory['star-berry'], 2);
});

test('a saved guest survives selection failure and can be selected without a second write to the slot', () => {
  const source = game(oldSlots());
  const raw = source.profiles.exportGuest(source.state.profileId);
  for (const action of ['create', 'import']) {
    const { state, profiles, storage, db } = game();
    state.startGuest('Current');
    const prior = state.profileId;
    const original = db.get(guestKey(prior));
    const set = storage.setItem;
    storage.setItem = (key, bytes) => {
      if (key === active) throw new Error('selector unavailable');
      set(key, bytes);
    };
    let savedId;
    assert.throws(() => action === 'create' ? state.startGuest('New', hero) : state.importGuest(raw),
      error => {
        assert.ok(error instanceof profiles.GuestSelectionError);
        savedId = error.id;
        return true;
      });
    assert.equal(state.profileId, prior);
    assert.equal(db.get(active), prior);
    assert.equal(db.get(guestKey(prior)), original);
    const saved = db.get(guestKey(savedId));
    assert.deepEqual(JSON.parse(saved).character, hero);
    assert.equal(state.guests().length, 2);
    storage.setItem = set;
    state.switchGuest(savedId);
    assert.equal(state.profileId, savedId);
    assert.equal(db.get(guestKey(savedId)), saved);
    assert.equal(state.guests().length, 2);
    assert.equal(game(db).state.profileId, savedId);
  }
});
