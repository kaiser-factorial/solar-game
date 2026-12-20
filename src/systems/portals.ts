import Phaser from 'phaser';
import type { AbilityId, PlayerContext, RoomReturn, SecretDef, UICommand } from '../contracts/game';
import type { Player } from '../entities/Player';
import { createInputSource } from '../input/manager';
import { MoonGate } from '../rooms/MoonGate';
import { MOON_SECRETS } from '../rooms/moon';
import type { RoomLaunch } from '../rooms/SecretRoom';
import { audio } from './audio';
import { BALANCE } from './balance';
import type { Expedition } from './expedition';
import { state } from './save';
import { toast } from './ui';

type Gate = {
  secret: SecretDef;
  art: MoonGate;
  sensor: Phaser.Physics.Arcade.Image;
  floor: number;
};

/** Non-solid sensors. Only authored gates consume bolts. The boss path stays clear. */
export class Portals {
  private readonly gates: Gate[] = [];
  private readonly sensors: Phaser.Physics.Arcade.StaticGroup;
  private near?: Gate;
  private hint: 'Enter' | 'Sword' | 'Blast' | null = null;

  constructor(
    private scene: Phaser.Scene,
    private trip: Expedition,
    private scout: PlayerContext,
    private player: Player,
    private ui: (actions: readonly UICommand[]) => void,
    private now: () => number,
    groundTop: (col: number) => number,
    slashes: Phaser.Physics.Arcade.Group,
    bolts: Phaser.Physics.Arcade.Group,
  ) {
    this.sensors = scene.physics.add.staticGroup();
    if (trip.planetId !== 'moon') return;
    const progress = state.planet('moon');
    for (const secret of MOON_SECRETS) {
      const col = secret.anchor.column;
      const x = (col + 0.5) * BALANCE.tile;
      const floor = groundTop(col);
      const art = new MoonGate(scene, secret, x, floor,
        progress.openedEntrances.includes(secret.id), progress.completedSecrets.includes(secret.id));
      const sensor = this.sensors.create(x, floor - 32, 'tile') as Phaser.Physics.Arcade.Image;
      sensor.setVisible(false).setDisplaySize(52, 64).refreshBody();
      const gate = { secret, art, sensor, floor };
      this.gates.push(gate);
      sensor.setData('gate', gate);
    }
    scene.physics.add.overlap(slashes, this.sensors, (slash, sensor) => {
      if ((slash as Phaser.Physics.Arcade.Image).active) this.strike((sensor as Phaser.GameObjects.Image).getData('gate'), 'sword');
    });
    scene.physics.add.overlap(bolts, this.sensors, (bolt, sensor) => {
      if (!(bolt as Phaser.Physics.Arcade.Image).active) return;
      const gate: Gate = (sensor as Phaser.GameObjects.Image).getData('gate');
      if (this.open(gate)) return;
      this.strike(gate, 'spaceblaster');
      bolt.destroy();
    });
  }

  scan(slash: Phaser.Physics.Arcade.Image): void {
    for (const gate of this.gates) {
      if (this.scene.physics.overlap(slash, gate.sensor)) this.strike(gate, 'sword');
    }
  }

  private open({ secret }: Gate): boolean {
    return state.planet(this.trip.planetId).openedEntrances.includes(secret.id);
  }

  private strike(gate: Gate, tool: AbilityId): void {
    if (!this.trip.active(this.trip.planet) || this.open(gate)) return;
    const { secret, art } = gate;
    state.discoverSecret(this.trip.planetId, secret.id);
    if (secret.requires?.ability !== tool || !this.scout.progress.hasAbility(tool)) {
      art.flash(false);
      return;
    }
    const result = state.openEntrance(this.trip.planetId, secret.id);
    if (result !== 'granted') {
      if (result === 'storage-error') toast(this.scene, 'The seal could not be saved.');
      return;
    }
    art.setOpen(true, false);
    art.flash(true);
    this.near = undefined;
    audio.sfx('pickup');
  }

  actionHint() { return this.hint; }

  update(interact: boolean): boolean {
    const { player, trip } = this;
    if (!this.gates.length || !trip.active(trip.planet)) return false;
    const near = this.gates.find(g =>
      Math.abs(g.sensor.x - player.x) < 96 && Math.abs(g.sensor.y - player.y) < 86);
    if (near !== this.near) {
      this.near?.art.hint(false, false);
      this.near = near;
      if (near) state.discoverSecret(trip.planetId, near.secret.id);
    }
    this.hint = null;
    if (!near) return false;

    // Give the same guidance on the seal and the touch controls. Being
    // close enough to discover a gate does not mean it can be entered.
    const dx = near.sensor.x - player.x;
    const inReach = Math.abs(dx) <= 64;
    const ability = near.secret.requires?.ability ?? 'sword';
    const equipped = this.scout.progress.hasAbility(ability);
    let advice = '';
    if (this.open(near)) {
      if (inReach) this.hint = 'Enter';
      else advice = 'Move closer!';
    } else if (equipped) {
      if (ability === 'sword' && !inReach) advice = 'Move closer!';
      else if (dx * player.facing < 0) advice = 'Face the door!';
      else this.hint = ability === 'spaceblaster' ? 'Blast' : 'Sword';
    }
    near.art.hint(true, equipped, advice);
    if (!interact || this.hint !== 'Enter') return false;
    this.enter(near);
    return true;
  }

  private enter(gate: Gate): void {
    const { scene, trip, player } = this;
    const { secret } = gate;
    const origin = trip.enter(secret);
    if (!origin) return;
    const back: RoomReturn = {
      parent: trip.planet, entranceId: secret.id,
      safeSpawn: { x: gate.sensor.x, y: gate.floor - 29 },
      facing: player.facing === -1 ? -1 : 1,
    };
    const completed = () => state.planet(trip.planetId).completedSecrets.includes(secret.id);
    this.scout.input.reset('scene');
    gate.art.hint(false, false);
    this.near = undefined;
    const data: RoomLaunch = {
      origin, secret, completed: completed(),
      makePlayer: room => {
        // ScenePlugin launches are queued. Mount menus only after the
        // destination is active so orientation changes can pause it.
        room.events.once(Phaser.Scenes.Events.CREATE, () => {
          scene.game.events.emit('ss-scene', 'room');
          audio.music(secret.requires?.ability === 'spaceblaster' ? 'neptune' : 'saturn');
        });
        return trip.participant(origin, createInputSource(room));
      },
      onUI: this.ui,
      leave: died => {
        if (back.parent !== trip.planet || !trip.leave(origin)) return;
        scene.scene.stop('SecretRoom');
        if (died) this.scout.progress.healFull();
        gate.art.setOpen(true, completed());
        player.body!.reset(back.safeSpawn.x, back.safeSpawn.y);
        player.facing = back.facing;
        player.setFlipX(back.facing < 0);
        player.protectUntil(this.now() + 1500);
        this.scout.input.reset('scene');
        scene.scene.wake('Planet');
        scene.scene.wake('HUD');
        if (died) toast(scene, 'Back at the door. Your finds are safe!');
      },
    };
    scene.scene.sleep('HUD');
    scene.scene.sleep('Planet');
    scene.scene.launch('SecretRoom', data);
  }
}
