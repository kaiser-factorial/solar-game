import type Phaser from 'phaser';
import type { Character } from '../systems/save';
import type { SceneKey } from './GameOverlay';

interface CreatorSnapshot {
  ch: Readonly<Character>;
  names: Readonly<Record<string, readonly string[]>>;
}

/**
 * Plain module-level store for the active scene. Read via useSyncExternalStore
 * (not useState+useEffect), because React's effect commit is asynchronous
 * relative to Phaser's synchronous event dispatch — a fast Boot->StarMap
 * transition can otherwise emit 'ss-scene' before a useEffect subscription
 * even exists.
 *
 * Initialized to 'boot' rather than null: Phaser's own internal "start the
 * first scene" listener is registered on Core.Events.READY *during*
 * `new Phaser.Game()`, before mountReactOverlay() (called after construction
 * returns) gets to add its own READY listener. Listeners fire in
 * registration order, so Boot's create() — and its 'ss-scene' emit — always
 * runs before initSceneStore()'s listener below exists. Boot is always the
 * first scene by construction, so hardcoding it here is correct, not a guess.
 */
let current: SceneKey | null = 'boot';
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

// CharacterCreator emits its first snapshot in the same call as ss-scene.
// An entry exists only during that game's creator visit, initially awaiting data.
const creatorSnapshots = new WeakMap<Phaser.Game, CreatorSnapshot | null>();

export function initSceneStore(game: Phaser.Game): () => void {
  const onScene = (key: SceneKey) => {
    current = key;
    if (key === 'creator') creatorSnapshots.set(game, null);
    else creatorSnapshots.delete(game);
    notify();
  };
  const onCreatorSync = (snapshot: CreatorSnapshot) => {
    if (!creatorSnapshots.has(game)) return;
    creatorSnapshots.set(game, snapshot);
    notify();
  };

  game.events.on('ss-scene', onScene);
  game.events.on('ss-creator-sync', onCreatorSync);
  return () => {
    game.events.off('ss-scene', onScene);
    game.events.off('ss-creator-sync', onCreatorSync);
    creatorSnapshots.delete(game);
    current = 'boot';
  };
}

export function getCreatorSnapshot(game: Phaser.Game): CreatorSnapshot | null {
  return creatorSnapshots.get(game) ?? null;
}

export function getScene(): SceneKey | null {
  return current;
}

export function subscribeScene(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
