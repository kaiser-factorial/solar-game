import { state } from './save';

// The unlock graph: each world opens once its prerequisite's boss falls. The map
// BRANCHES at Earth — go inward underground (Venus → Mercury) or outward along
// the main spine (Mars → Jupiter → … → Pluto). Moon is the fixed start (no
// prerequisite) and orbits Earth's node visually rather than sitting in BODIES.
export const UNLOCK_PREREQ: Record<string, string> = {
  earth: 'moon',
  venus: 'earth',
  mercury: 'venus',
  mars: 'earth',
  jupiter: 'mars',
  saturn: 'jupiter',
  uranus: 'saturn',
  neptune: 'uranus',
  pluto: 'neptune',
};
// Everything with a glow ring / badge on the map: the start plus every world in
// the graph.
export const PLAYABLE = ['moon', ...Object.keys(UNLOCK_PREREQ)];

export function canLand(id: string): boolean {
  if (id === 'moon') return true;
  const prerequisite = UNLOCK_PREREQ[id];
  // A historical shard proves the win even if an interrupted v1 flush lost its flag.
  return !!prerequisite && (!!state.save.planets[prerequisite]?.bossDefeated ||
    state.save.orbs.includes(prerequisite));
}
