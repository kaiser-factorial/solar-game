import type { SecretDef } from '../contracts/game';

export const MOON_SECRETS: readonly SecretDef[] = [
  {
    id: 'moon:crack', roomId: 'moon:room:crack', rewardId: 'moon:reward:crack',
    anchor: { column: 42 }, entrance: 'cracked-wall', requires: { ability: 'sword' },
    clue: 'Try your sword on the crack!',
  },
  {
    id: 'moon:vault', roomId: 'moon:room:vault', rewardId: 'moon:reward:vault',
    anchor: { column: 119 }, entrance: 'hidden-door', requires: { ability: 'spaceblaster' },
    clue: 'Find the Spaceblaster on Jupiter.',
  },
];

export const MOON_LABELS: Record<string, { name: string; reward: string }> = {
  'moon:crack': { name: 'The Singing Grotto', reward: 'Echo Crescent' },
  'moon:vault': { name: 'The Gravity Vault', reward: 'Gravity Star' },
};

// Authored on the same 32 px grid as the Moon. Rows mark the walkable top
// of each ledge. The full-width floor lets a missed jump become another try.
export interface RoomPlan {
  readonly floor: number;
  readonly spawn: number;
  readonly exit: number;
  readonly platforms: readonly [column: number, row: number, width: number][];
  readonly vents: readonly number[];
  readonly reward: readonly [column: number, row: number];
  readonly gravity: number;
}

export const MOON_ROOMS: Readonly<Record<string, RoomPlan>> = {
  'moon:room:crack': {
    floor: 13, spawn: 5, exit: 3.5, gravity: 1320,
    platforms: [[8, 11, 5], [15, 9, 5], [22, 7, 5]],
    vents: [],
    reward: [24.5, 7],
  },
  'moon:room:vault': {
    floor: 13, spawn: 5, exit: 3.5, gravity: 1320,
    platforms: [[6, 10, 5], [12, 7, 5], [18, 10, 4], [22, 6, 5]],
    vents: [11, 17],
    reward: [24.5, 6],
  },
};
