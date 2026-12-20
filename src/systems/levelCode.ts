import { state } from './save';
import { PLAYABLE, UNLOCK_PREREQ } from './travel';

// Public test shortcuts. Only exact planet IDs are accepted, never save data.
export function levelId(code: string): string | undefined {
  const id = code.trim().toLowerCase();
  return PLAYABLE.includes(id) ? id : undefined;
}

let session: string | undefined;

export function practicing(): boolean {
  return state.temporary && session === state.profileId;
}

// A link into a jump trial must never move an expedition with a real save.
export function crossingPractice(): boolean {
  return practicing() && new URLSearchParams(location.search).get('crossing') === '1';
}

export function startPractice(code: string): string {
  const id = levelId(code);
  if (!id) throw new Error('Unknown level');
  const path: string[] = [];
  for (let prev = UNLOCK_PREREQ[id]; prev; prev = UNLOCK_PREREQ[prev]) path.unshift(prev);
  // Give only the prerequisite wins, never credit for the chosen encounter.
  state.startTemporaryGuest('Practice');
  session = state.profileId;
  for (const world of path) {
    state.addOrb(world);
    if (world === 'jupiter') state.claimBlaster(world);
  }
  state.save.currentPlanet = id;
  return id;
}
