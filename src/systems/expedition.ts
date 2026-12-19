import { FOOD_HEALS, PLANETS } from '../content';
import type { ClaimResult, EventOrigin, InputSource, PlayerContext, SecretDef } from '../contracts/game';
import { MOON_SECRETS } from '../rooms/moon';
import { state } from './save';
import { treasureId } from './profiles';

// Scene callbacks may outlive a landing. Each adapter is bound to just one
// visit, including the time a chamber temporarily owns the simulation.
let nextId = 0;

export class Expedition {
  private readonly profileId = state.profileId;
  private readonly generation = state.generation;
  private readonly actorId = `local-${++nextId}`;
  private current: EventOrigin | null;
  private chamber?: SecretDef;
  readonly planet: EventOrigin;

  constructor(readonly planetId: string) {
    this.planet = this.origin(planetId);
    this.current = this.planet;
  }

  private origin(worldId: string): EventOrigin {
    return Object.freeze({ actorId: this.actorId, worldId, visitId: String(++nextId) });
  }

  active(origin: EventOrigin): boolean {
    return this.generation === state.generation && this.profileId === state.profileId && this.current === origin;
  }

  enter(secret: SecretDef): EventOrigin | null {
    // Only an authored door can mint a chamber visit and bind its reward.
    if (!this.active(this.planet) || this.planetId !== 'moon' || !MOON_SECRETS.includes(secret) ||
        !state.planet(this.planetId).openedEntrances.includes(secret.id)) return null;
    this.chamber = secret;
    this.current = this.origin(secret.roomId);
    return this.current;
  }

  leave(origin: EventOrigin): boolean {
    if (!this.active(origin) || origin === this.planet) return false;
    this.chamber = undefined;
    this.current = this.planet;
    return true;
  }

  end(): void {
    this.chamber = undefined;
    this.current = null;
  }

  participant(origin: EventOrigin, input: InputSource): PlayerContext {
    if (!this.active(origin)) throw new Error('This visit has ended');
    const room = this.chamber;
    const active = () => this.active(origin);
    const claim = (source: EventOrigin, id: string): ClaimResult => {
      if (source !== origin || !active()) return 'invalid';
      if (room) {
        if (origin.worldId !== room.roomId || id !== room.rewardId) return 'invalid';
        return state.claimSecret(this.planetId, room.id);
      }
      if (origin !== this.planet) return 'invalid';
      if (id === `${this.planetId}:shard`) return state.addOrb(this.planetId);
      if (id === 'jupiter:weapon:spaceblaster') return state.claimBlaster(this.planetId);
      const n = Number(id.split(':')[2]);
      const goal = PLANETS[this.planetId].collectibles.treasure.count;
      if (!Number.isInteger(n) || n < 1 || n > goal || id !== treasureId(this.planetId, n)) return 'invalid';
      return state.claimTreasure(this.planetId, n);
    };
    return {
      actorId: this.actorId,
      profileId: this.profileId,
      character: { ...(state.character ?? { skin: 0, hair: 1, suit: 2, visor: 0, accessory: 0, pattern: 0 }) },
      input,
      progress: {
        snapshot: () => {
          if (!active()) throw new Error('This visit has ended');
          return state.snapshot();
        },
        damage: amount => active() && state.damage(amount) ? 'dead' : 'alive',
        healFull: () => { if (active()) state.healFull(); },
        claim,
        eat: id => active() ? state.eatFood(FOOD_HEALS, id) : null,
        hasAbility: id => active() && (id === 'sword' || state.hasBlaster()),
      },
    };
  }
}
