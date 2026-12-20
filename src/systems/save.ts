import { FOOD_HEALS, PLANETS } from '../content';
import type { ClaimResult, EatResult, ProgressView } from '../contracts/game';
import { SECRET_REWARDS } from './profilesSecrets';
import {
  emptyProgress, guestProfiles, importGuest, isPlanet, loadGuest, newId,
  readAccount, readCharacter, readGuest, readSave, scoutName, selectAccount, selectGuest, treasureId, writeProfile,
  type Profile,
} from './profiles';

import { BALANCE } from './balance';

export interface Character {
  skin: number;
  hair: number;
  suit: number;
  visor: number;
  /** Wearable extra: none/star clip/bandana/backpack glow/shoulder pads/antenna. */
  accessory: number;
  /** Suit chest decal: none/stripe/dots/star/bolt/heart. */
  pattern: number;
}

export interface PlanetProgress {
  bossDefeated?: boolean;
  treasureFound?: number;
}

export interface SaveData {
  version: 1;
  settings: { controls: 'keyboard' | 'mouse' | 'face' | 'hand'; sound?: 'on' | 'off' };
  hearts: { max: number; current: number };
  orbs: string[];
  currentPlanet: string;
  inventory: Record<string, number>;
  planets: Record<string, PlanetProgress>;
}

export interface WorldProgress {
  bossDefeated?: boolean;
  collectedIds: string[];
  discoveredSecrets: string[];
  openedEntrances: string[];
  completedSecrets: string[];
  legacyTreasureCredit: number;
}

export interface SaveV2 extends Omit<SaveData, 'version' | 'planets'> {
  version: 2;
  planets: Record<string, WorldProgress>;
}

export function defaultSave(): SaveV2 {
  return {
    version: 2,
    settings: { controls: 'keyboard', sound: 'on' },
    hearts: { max: BALANCE.startHearts, current: BALANCE.startHearts },
    orbs: [], currentPlanet: '', inventory: {}, planets: {},
  };
}

function emptyGuest(name = 'Scout', profileId = ''): Profile {
  return {
    owner: { kind: 'guest', profileId }, revision: 0, dirty: false, playerName: name,
    character: null, save: defaultSave(),
  };
}

type Handler = () => void;
const WRITE_ERROR = 'Could not save. Check other tabs and storage, then reload.';

class GameState {
  private current = emptyGuest();
  private handlers = new Set<Handler>();
  private failure: 'edit' | 'award' | null = null;
  private session = 0;
  private ephemeral = false;
  warning = '';

  get saveFailed(): boolean { return this.failure !== null; }
  get temporary(): boolean { return this.ephemeral; }
  get profileId(): string { return this.current.owner.profileId; }
  get generation(): number { return this.session; }
  get authed(): boolean { return this.current.owner.kind === 'account'; }
  get authUserId(): string | null {
    const owner = this.current.owner;
    return owner.kind === 'account' ? owner.authUserId : null;
  }
  get save(): SaveV2 { return this.current.save; }
  get character(): Character | null { return this.current.character; }
  set character(value: Character | null) { this.current.character = value; }
  get playerName(): string { return this.current.playerName; }
  get status(): string {
    if (this.ephemeral) return 'Temporary game • not saved';
    if (this.saveFailed) return WRITE_ERROR;
    if (!this.profileId) return 'No scout selected';
    return this.authed ? 'Saved on this device • cloud sync paused' : 'Saved on this device';
  }

  snapshot(): ProgressView { return structuredClone(this.save); }

  onChange(fn: Handler): () => void {
    this.handlers.add(fn);
    return () => { this.handlers.delete(fn); };
  }

  private notify(): void { this.handlers.forEach(fn => fn()); }

  private activate(profile: Profile, warning = '', temporary = false): void {
    this.ephemeral = temporary;
    this.session++;
    this.current = profile;
    this.warning = warning;
    this.failure = null;
    this.notify();
  }

  loadLocal(): void {
    try {
      const { profile, warning } = loadGuest();
      this.activate(profile ?? emptyGuest(), warning);
    } catch {
      this.activate(emptyGuest(), 'Could not open a save. Original data is untouched.');
    }
  }

  guests(): Profile[] {
    try { return guestProfiles(); } catch { return []; }
  }

  startGuest(name: string, character: Character | null = null): void {
    const profile = emptyGuest(scoutName(name), newId());
    profile.character = character;
    profile.revision = 1;
    writeProfile(profile, null);
    selectGuest(profile.owner.profileId);
    this.activate(profile);
  }

  startTemporaryGuest(name: string): void {
    this.activate(emptyGuest(scoutName(name), newId()), '', true);
  }

  switchGuest(id: string): void {
    const profile = readGuest(id);
    if (!profile) throw new Error('Scout not found.');
    selectGuest(id);
    this.activate(profile);
  }

  importGuest(raw: string): void {
    this.activate(importGuest(raw));
  }

  // Starts only after verifying the authenticated user. Guest data never seeds this account.
  loadAccount(id: string, playerName: string, remoteSave: unknown, character: unknown): void {
    const local = readAccount(id);
    if (local) {
      selectAccount(id);
      this.activate(local, 'Using this device’s copy. Cloud sync is paused.');
      return;
    }
    const profile: Profile = {
      owner: { kind: 'account', authUserId: id, profileId: newId() },
      revision: 1, dirty: false, playerName: scoutName(playerName),
      save: remoteSave === null ? defaultSave() : readSave(remoteSave, 1),
      character: readCharacter(character, true),
    };
    writeProfile(profile, null);
    selectAccount(id);
    this.activate(profile);
  }

  resetForSignOut(): void {
    // Do not delete any guest or account slot. Invalidate delayed auth results immediately.
    this.activate(emptyGuest());
    try { selectGuest(null); } catch { this.warning = 'Could not update the device’s last scout.'; }
  }

  private persist(profile: Profile): boolean {
    if (!this.profileId) return false;
    const next = { ...profile, revision: this.current.revision + 1, dirty: this.authed };
    try {
      if (!this.ephemeral) writeProfile(next, this.current.revision);
    } catch {
      // Only edits to the current profile are safe to retry on flush. A
      // failed award must be earned again and cannot erase a pending edit.
      if (profile === this.current) this.failure = 'edit';
      else this.failure ??= 'award';
      this.notify();
      return false;
    }
    this.current = next;
    this.failure = null;
    this.notify();
    return true;
  }

  touch(): boolean { return this.persist(this.current); }

  // All writes are local and synchronous until a revision-checked server endpoint exists.
  flush(): void {
    if (this.failure === 'edit') this.touch();
  }

  planet(id: string): WorldProgress & { treasureFound?: number } {
    if (!isPlanet(id)) throw new Error('Unknown planet.');
    return this.save.planets[id] ??= emptyProgress();
  }

  /** Stage every unique award together. Never display a new identity after a failed write. */
  private award(id: string, update: (p: WorldProgress, save: SaveV2) => boolean): ClaimResult {
    if (!this.profileId || !isPlanet(id)) return 'invalid';
    const save = structuredClone(this.save);
    const world = save.planets[id] ??= emptyProgress();
    if (!update(world, save)) return 'already-owned';
    return this.persist({ ...this.current, save }) ? 'granted' : 'storage-error';
  }

  treasureCount(id: string): number {
    const world = this.save.planets[id];
    if (!isPlanet(id) || !world) return 0;
    const found = world.collectedIds.filter(key => key.startsWith(id + ':treasure:')).length;
    return Math.min(PLANETS[id].collectibles.treasure.count, Math.max(found, world.legacyTreasureCredit));
  }

  claimTreasure(id: string, ordinal: number): ClaimResult {
    if (!isPlanet(id)) return 'invalid';
    const treasure = PLANETS[id].collectibles.treasure;
    if (!Number.isInteger(ordinal) || ordinal < 1 || ordinal > treasure.count) return 'invalid';
    const key = treasureId(id, ordinal);
    return this.award(id, (world, save) => {
      if (world.collectedIds.includes(key)) return false;
      world.collectedIds.push(key);
      save.inventory[treasure.id] = (save.inventory[treasure.id] ?? 0) + 1;
      return true;
    });
  }

  discoverSecret(id: string, secretId: string): ClaimResult {
    if (SECRET_REWARDS[secretId]?.planetId !== id) return 'invalid';
    return this.award(id, world => {
      if (world.discoveredSecrets.includes(secretId)) return false;
      world.discoveredSecrets.push(secretId);
      return true;
    });
  }

  openEntrance(id: string, secretId: string): ClaimResult {
    const gate = SECRET_REWARDS[secretId];
    if (gate?.planetId !== id || (gate.ability === 'spaceblaster' && !this.hasBlaster())) return 'invalid';
    return this.award(id, world => {
      if (world.openedEntrances.includes(secretId)) return false;
      if (!world.discoveredSecrets.includes(secretId)) world.discoveredSecrets.push(secretId);
      world.openedEntrances.push(secretId);
      return true;
    });
  }

  claimSecret(id: string, secretId: string): ClaimResult {
    const gate = SECRET_REWARDS[secretId];
    if (gate?.planetId !== id || !this.save.planets[id]?.openedEntrances.includes(secretId) ||
        (gate.ability === 'spaceblaster' && !this.hasBlaster())) return 'invalid';
    return this.award(id, (world, save) => {
      if (world.completedSecrets.includes(secretId) || world.collectedIds.includes(gate.rewardId)) return false;
      world.completedSecrets.push(secretId);
      world.collectedIds.push(gate.rewardId);
      save.inventory[gate.rewardId] = 1;
      return true;
    });
  }

  addOrb(id: string): ClaimResult {
    return this.award(id, (world, save) => {
      if (world.bossDefeated || save.orbs.includes(id)) return false;
      save.orbs.push(id);
      if (save.hearts.max < BALANCE.maxHeartsCap) save.hearts.max++;
      save.hearts.current = save.hearts.max;
      world.bossDefeated = true;
      return true;
    });
  }

  claimBlaster(planetId: string): ClaimResult {
    if (planetId !== 'jupiter' || PLANETS[planetId]?.collectibles.weapon?.id !== 'spaceblaster') return 'invalid';
    return this.award(planetId, (_, save) => {
      if (save.inventory.spaceblaster > 0) return false;
      save.inventory.spaceblaster = 1;
      return true;
    });
  }

  /** Only food respawns. Every unique collectible must go through its claim. */
  addItem(id: string, n = 1): void {
    if (!this.profileId || typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(FOOD_HEALS, id)) return;
    if (!Number.isSafeInteger(n) || n <= 0) return;
    const next = (this.save.inventory[id] ?? 0) + n;
    if (!Number.isSafeInteger(next)) return;
    this.save.inventory[id] = next;
    this.touch();
  }

  hasBlaster(): boolean { return (this.save.inventory.spaceblaster ?? 0) > 0; }

  damage(amount: number): boolean {
    this.save.hearts.current = Math.max(0, this.save.hearts.current - amount);
    this.touch();
    return this.save.hearts.current <= 0;
  }

  healFull(): void {
    this.save.hearts.current = this.save.hearts.max;
    this.touch();
  }

  eatFood(foods: Record<string, number>, itemId?: string): EatResult {
    for (const [id, heals] of Object.entries(foods)) {
      if ((itemId !== undefined && itemId !== id) || (this.save.inventory[id] ?? 0) <= 0) continue;
      this.save.inventory[id]--;
      const { hearts } = this.save;
      const kind = hearts.current < hearts.max ? 'healed' : 'powerup';
      hearts.current = Math.min(hearts.max, hearts.current + heals);
      this.touch();
      return { kind, id };
    }
    return null;
  }
}

export const state = new GameState();

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') state.flush();
  });
}
