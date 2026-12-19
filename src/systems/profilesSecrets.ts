import type { AbilityId } from '../contracts/game';

// Persistent identities. The scene chooses how to display and trigger these gates.
export const SECRET_REWARDS: Readonly<Record<string, {
  planetId: string;
  ability: AbilityId;
  rewardId: string;
}>> = {
  'moon:crack': { planetId: 'moon', ability: 'sword', rewardId: 'moon:reward:crack' },
  'moon:vault': { planetId: 'moon', ability: 'spaceblaster', rewardId: 'moon:reward:vault' },
};
