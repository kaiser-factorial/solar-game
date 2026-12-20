import { PLANETS } from '../content';
import type { Owner } from '../contracts/game';
import type { Character, SaveData, SaveV2, WorldProgress } from './save';
import { SECRET_REWARDS } from './profilesSecrets';

export interface Profile {
  owner: Owner;
  revision: number;
  dirty: boolean;
  playerName: string;
  character: Character | null;
  save: SaveV2;
  importedFrom?: string;
}

const PREFIX = 'moon-shard:v2:';
const GUEST = PREFIX + 'guest:';
const ACTIVE = PREFIX + 'active-guest';
const BACKUP = PREFIX + 'legacy-backup';
const LEGACY = 'solar-scouts-v1';
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const text = (x: unknown): x is string => typeof x === 'string';
const count = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
export const isPlanet = (id: string) => Object.prototype.hasOwnProperty.call(PLANETS, id);

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Unrecognized save data. The original was left untouched.');
}

function record(x: unknown): x is Record<string, unknown> {
  return x !== null && typeof x === 'object' && !Array.isArray(x);
}

function ids(x: unknown, valid: (id: string) => boolean): string[] {
  check(Array.isArray(x) && new Set(x).size === x.length && x.every(id => text(id) && valid(id)));
  return [...x];
}

export function treasureId(planetId: string, ordinal: number): string {
  return `${planetId}:treasure:${String(ordinal).padStart(3, '0')}`;
}

export function emptyProgress(): WorldProgress {
  return {
    collectedIds: [], discoveredSecrets: [], openedEntrances: [], completedSecrets: [],
    legacyTreasureCredit: 0,
  };
}

function progress(id: string, value: unknown, legacy: boolean): WorldProgress {
  check(record(value));
  const result = emptyProgress();
  if ('bossDefeated' in value) {
    check(typeof value.bossDefeated === 'boolean');
    result.bossDefeated = value.bossDefeated;
  }
  const goal = PLANETS[id].collectibles.treasure.count;
  if (legacy) {
    const credit = value.treasureFound === undefined ? 0 : value.treasureFound;
    check(count(credit));
    result.legacyTreasureCredit = Math.min(goal, credit);
    return result;
  }
  check(count(value.legacyTreasureCredit) && value.legacyTreasureCredit <= goal);
  result.legacyTreasureCredit = value.legacyTreasureCredit;
  const secret = (key: string) => SECRET_REWARDS[key]?.planetId === id;
  result.discoveredSecrets = ids(value.discoveredSecrets, secret);
  result.openedEntrances = ids(value.openedEntrances, key => result.discoveredSecrets.includes(key));
  result.completedSecrets = ids(value.completedSecrets, key => result.openedEntrances.includes(key));
  const rewards = result.completedSecrets.map(key => SECRET_REWARDS[key].rewardId);
  result.collectedIds = ids(value.collectedIds, key => {
    if (rewards.includes(key)) return true;
    const n = Number(key.split(':')[2]);
    return Number.isInteger(n) && n >= 1 && n <= goal && key === treasureId(id, n);
  });
  check(rewards.every(key => result.collectedIds.includes(key)));
  return result;
}

export function readCharacter(raw: unknown, legacy = false): Character | null {
  if (raw === null || (legacy && (raw === undefined || (record(raw) && !Object.keys(raw).length)))) return null;
  check(record(raw));
  const slot = (name: keyof Character) => {
    const n = raw[name];
    // The first creator pre-dates the accessory and chest decal choices.
    if (legacy && n === undefined && (name === 'accessory' || name === 'pattern')) return 0;
    check(count(n) && n < 6);
    return n;
  };
  return { skin: slot('skin'), hair: slot('hair'), suit: slot('suit'), visor: slot('visor'),
    accessory: slot('accessory'), pattern: slot('pattern') };
}

/** Construct a detached, allow-listed value. Unexpected versions never receive defaults. */
export function readSave(raw: unknown, version: 1 | 2): SaveV2 {
  check(record(raw) && raw.version === version);
  const { settings, hearts, inventory, planets, currentPlanet } = raw;
  check(record(settings) && text(settings.controls) &&
    ['keyboard', 'mouse', 'face', 'hand'].includes(settings.controls));
  check(settings.sound === undefined || settings.sound === 'on' || settings.sound === 'off');
  check(record(hearts) && count(hearts.max) && hearts.max > 0 && typeof hearts.current === 'number' &&
    count(hearts.current * 2) && hearts.current <= hearts.max);
  check(text(currentPlanet) && (!currentPlanet || isPlanet(currentPlanet)));
  check(record(inventory) && record(planets));
  const save: SaveV2 = {
    version: 2,
    settings: { controls: settings.controls as SaveData['settings']['controls'], sound: settings.sound },
    hearts: { current: hearts.current, max: hearts.max },
    inventory: {}, planets: {}, currentPlanet, orbs: ids(raw.orbs, isPlanet),
  };
  for (const [key, amount] of Object.entries(inventory)) {
    check(/^[a-z0-9][a-z0-9:_-]*$/i.test(key) && !(key in Object.prototype) && count(amount));
    save.inventory[key] = amount;
  }
  for (const [id, value] of Object.entries(planets)) {
    check(isPlanet(id));
    const world = progress(id, value, version === 1);
    save.planets[id] = world;
    for (const secret of world.completedSecrets) check(save.inventory[SECRET_REWARDS[secret].rewardId] === 1);
  }
  for (const [secret, gate] of Object.entries(SECRET_REWARDS)) {
    const world = save.planets[gate.planetId];
    if (world?.openedEntrances.includes(secret) && gate.ability === 'spaceblaster') {
      check(save.inventory.spaceblaster > 0);
    }
    if (gate.rewardId in save.inventory) check(world?.completedSecrets.includes(secret));
  }
  return save;
}

export function scoutName(value: unknown): string {
  check(text(value) && value.trim() && value.length <= 64);
  return value;
}

function profileKey(owner: Owner): string {
  return owner.kind === 'guest' ? GUEST + owner.profileId : PREFIX + 'account:' + owner.authUserId;
}

function parseProfile(raw: string): Profile {
  const p: unknown = JSON.parse(raw);
  check(record(p) && record(p.owner) && text(p.owner.profileId) && uuid.test(p.owner.profileId));
  check(count(p.revision) && typeof p.dirty === 'boolean');
  const { kind, profileId, authUserId } = p.owner;
  check(kind === 'guest' || (kind === 'account' && text(authUserId) && /^[a-z0-9_-]+$/i.test(authUserId)));
  check(p.importedFrom === undefined || (text(p.importedFrom) && uuid.test(p.importedFrom)));
  return {
    owner: kind === 'guest' ? { kind, profileId } : { kind, profileId, authUserId: authUserId as string },
    revision: p.revision, dirty: p.dirty, playerName: scoutName(p.playerName),
    character: readCharacter(p.character), save: readSave(p.save, 2), importedFrom: p.importedFrom,
  };
}

export function readProfile(key: string): Profile | null {
  const raw = localStorage.getItem(key);
  if (raw === null) return null;
  const profile = parseProfile(raw);
  check(profileKey(profile.owner) === key);
  return profile;
}

export const readAccount = (id: string) => readProfile(PREFIX + 'account:' + id);
export const readGuest = (id: string) => readProfile(GUEST + id);

function readBytes(key: string): string | null {
  // A transient read error immediately after a successful write must not leave
  // the live profile one revision behind its own committed award.
  try { return localStorage.getItem(key); } catch { return localStorage.getItem(key); }
}

function writeVerified(key: string, bytes: string): void {
  localStorage.setItem(key, bytes);
  if (readBytes(key) !== bytes) throw new Error('Could not verify saved progress. Reload to recover.');
}

/**
 * Reject stale tab revisions and overlapping writers. The short advisory marker
 * is per slot and expires after a crash. localStorage cannot provide database CAS.
 */
export function writeProfile(profile: Profile, expectedRevision: number | null): void {
  const key = profileKey(profile.owner);
  const raw = JSON.stringify(profile);
  parseProfile(raw);
  // Separate tickets cannot replace one another if two tabs both saw an
  // empty slot. A conflicting tab retries later. Only remove our own ticket
  // or an expired ticket, including after a browser crash.
  const namespace = PREFIX + 'writing:' + key + ':';
  const marker = namespace + newId();
  const expires = Date.now() + 5000;
  const busy = 'Save changed in another tab. Reload before continuing.';
  try {
    writeVerified(marker, String(expires));
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const other = localStorage.key(i);
      if (!other?.startsWith(namespace) || other === marker) continue;
      if (Number(readBytes(other)) > Date.now()) throw new Error(busy);
      localStorage.removeItem(other);
    }
    const previous = readProfile(key);
    if ((previous?.revision ?? null) !== expectedRevision ||
        (previous && previous.owner.profileId !== profile.owner.profileId) ||
        readBytes(marker) !== String(expires) || Date.now() >= expires) throw new Error(busy);
    writeVerified(key, raw);
  } finally {
    try { localStorage.removeItem(marker); } catch { /* An interrupted ticket expires on its own. */ }
  }
}

export function activeSelection(): string | null {
  return localStorage.getItem(ACTIVE);
}

export function selectGuest(id: string | null): void {
  try {
    writeVerified(ACTIVE, id ?? '');
  } catch (error) {
    if (id === null) localStorage.removeItem(ACTIVE);
    throw error;
  }
}

export function selectAccount(id: string): void {
  if (selectedAccount() !== id) writeVerified(ACTIVE, 'account:' + id);
}

export function selectedAccount(): string | null {
  const selection = activeSelection();
  return selection?.startsWith('account:') ? selection.slice(8) : null;
}

export function guestProfiles(): Profile[] {
  const guests: Profile[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(GUEST)) continue;
    try {
      const profile = readProfile(key);
      if (profile) guests.push(profile);
    } catch {
      // A bad slot stays untouched. Other guests must still be selectable.
    }
  }
  return guests;
}

export function newId(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  // randomUUID requires a secure context, including for LAN device playtests.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return [...bytes].map((n, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') +
    n.toString(16).padStart(2, '0')).join('');
}

/** A v1 local slot has no trustworthy account owner. Keep it as a separate local recovery. */
export function loadGuest(): { profile: Profile | null; warning?: string } {
  const active = activeSelection();
  if (active === '' || active?.startsWith('account:')) return { profile: null };
  if (active) {
    const profile = readGuest(active);
    check(profile);
    return { profile };
  }
  const raw = localStorage.getItem(LEGACY);
  if (raw === null) return { profile: null };
  let copy = localStorage.getItem(BACKUP);
  if (!copy) {
    copy = JSON.stringify({ raw, profileId: newId() });
    writeVerified(BACKUP, copy);
  }
  const backup: unknown = JSON.parse(copy);
  check(record(backup) && text(backup.profileId) && uuid.test(backup.profileId));
  if (backup.raw !== raw) return { profile: null, warning: 'The older game changed. Its save is preserved separately.' };
  const id = backup.profileId;
  // Resume a partially finished migration using the same ID, never a second copy.
  const previous = readGuest(id);
  if (previous) {
    selectGuest(id);
    return { profile: previous };
  }
  const source: unknown = JSON.parse(raw);
  check(record(source));
  const profile: Profile = {
    owner: { kind: 'guest', profileId: id }, revision: 1, dirty: false,
    playerName: scoutName(source.playerName ?? 'Scout'), character: readCharacter(source.character, true),
    save: readSave(source.save, 1),
  };
  writeProfile(profile, null);
  selectGuest(id);
  return { profile, warning: 'Recovered on this device. Your original save is safe.' };
}

export function exportGuest(profileId: string): string {
  const profile = readGuest(profileId);
  check(profile);
  return JSON.stringify(profile);
}

export function previewGuest(raw: string): Profile {
  const profile = parseProfile(raw);
  check(profile.owner.kind === 'guest');
  return profile;
}

// Saving a new guest and choosing the default scout are separate browser
// writes. If the second fails, keep the verified slot and retry only selection.
export class GuestSelectionError extends Error {
  constructor(readonly id: string) {
    super('Scout saved. Could not select that scout.');
  }
}

export function createGuestSlot(profile: Profile): void {
  check(profile.owner.kind === 'guest');
  writeProfile(profile, null);
  try {
    selectGuest(profile.owner.profileId);
  } catch {
    throw new GuestSelectionError(profile.owner.profileId);
  }
}

export function importGuest(raw: string): Profile {
  const source = previewGuest(raw);
  const id = source.importedFrom ?? source.owner.profileId;
  const duplicate = guestProfiles().some(p =>
    (p.importedFrom ?? p.owner.profileId) === id || p.owner.profileId === source.owner.profileId);
  if (duplicate) throw new Error('This scout has already been imported here.');
  const profile: Profile = {
    ...source, owner: { kind: 'guest', profileId: newId() },
    importedFrom: id, revision: 1, dirty: false,
  };
  createGuestSlot(profile);
  return profile;
}
