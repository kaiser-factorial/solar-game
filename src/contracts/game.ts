// Shared boundaries for the upcoming adapters. No runtime or save-format switch here.
import type { Character, PlanetProgress, SaveData } from '../systems/save';
import type { InputIntent } from '../input/types';

export type Action = 'jump' | 'attack' | 'interact' | 'blast' | 'eat';
export type UICommand = 'inventory' | 'journal' | 'pause' | 'toggleSound';
export type InputFrame = Readonly<Pick<InputIntent, 'moveX' | 'aimX' | 'aimY'> & {
  /** Allow this swing to target a vertical enemy if a forward swing would miss. */
  assistAim?: boolean;
  presses: readonly Action[];
  ui: readonly UICommand[];
}>;

export interface InputSource {
  /** One consumer per tick. Drain each press once and normalize axes to [-1, 1]. */
  sample(tick: number): InputFrame;
  /** Release held axes, captured pointers and queued actions. */
  reset(reason: 'cancel' | 'blur' | 'rotate' | 'menu' | 'scene'): void;
  destroy(): void;
}

export type AbilityId = 'sword' | 'spaceblaster';

export interface SecretDef {
  readonly id: string;
  readonly roomId: string;
  readonly anchor: { readonly column: number };
  readonly entrance: 'cracked-wall' | 'hidden-door' | 'buried-hatch';
  readonly requires?: { readonly ability: AbilityId };
  readonly clue: string;
  readonly rewardId: string;
}

// The legacy counter is input to migration. Journal totals derive from credit and IDs.
export type PlanetProgressV2 = Readonly<Omit<PlanetProgress, 'treasureFound'> & {
  legacyTreasureCredit: number;
  collectedIds: readonly string[];
  discoveredSecrets: readonly string[];
  openedEntrances: readonly string[];
  completedSecrets: readonly string[];
}>;

export type ProgressView = Readonly<{
  version: 2;
  settings: Readonly<SaveData['settings']>;
  hearts: Readonly<SaveData['hearts']>;
  orbs: readonly string[];
  currentPlanet: string;
  inventory: Readonly<Partial<Record<string, number>>>;
  planets: Readonly<Partial<Record<string, PlanetProgressV2>>>;
}>;

// Separate storage identity, signed-in account and transient actor. A guest cannot upload.
export type Owner =
  | { readonly kind: 'guest'; readonly profileId: string }
  | { readonly kind: 'account'; readonly profileId: string; readonly authUserId: string };

export interface ProfileSnapshot {
  readonly owner: Owner;
  readonly playerName: string;
  readonly character: Readonly<Character> | null;
  readonly save: ProgressView;
  readonly revision: number;
  readonly dirty: boolean;
}

/** Capture a detached copy at enqueue time. Check generation and owner on completion. */
export interface PendingWrite {
  readonly snapshot: ProfileSnapshot & { readonly owner: Extract<Owner, { kind: 'account' }> };
  readonly sessionGeneration: number;
  readonly expectedRemoteRevision: number | null;
}

export type EventOrigin = Readonly<{ actorId: string; visitId: string; worldId: string }>;

// A transient anchor for a suspended planet. Never persist scene objects or coordinates.
export interface RoomReturn {
  readonly parent: EventOrigin;
  readonly entranceId: string;
  readonly safeSpawn: { readonly x: number; readonly y: number };
  readonly facing: -1 | 1;
}

export type ClaimResult = 'granted' | 'already-owned' | 'invalid' | 'storage-error';
export type EatResult = Readonly<{ kind: 'healed' | 'powerup'; id: string }> | null;

export interface ProgressPort {
  snapshot(): ProgressView;
  damage(amount: number): 'alive' | 'dead';
  healFull(): void;
  /** Validate active origin and registered claim. Award items and flags atomically, once. */
  claim(origin: EventOrigin, claimId: string): ClaimResult;
  eat(itemId?: string): EatResult;
  hasAbility(id: AbilityId): boolean;
}

export interface PlayerContext {
  readonly actorId: string;
  readonly profileId: string;
  readonly character: Readonly<Character>;
  readonly input: InputSource;
  readonly progress: ProgressPort;
}
