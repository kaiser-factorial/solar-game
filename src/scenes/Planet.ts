import { assistedSwordAim } from '../input/swordAim';
import { publishHint } from '../input/hints';
import Phaser from 'phaser';
import { marsEcho } from '../systems/marsEcho';
import { BALANCE } from '../systems/balance';
import { mulberry32 } from '../systems/rng';
import { crossingFor, type Crossing } from '../systems/crossings';
import { crossingPractice } from '../systems/levelCode';
import { blocksReturnPath, generateHeights, generateCave, maxJumpTiles } from '../systems/terrain';
import { state } from '../systems/save';
import { PLANETS, ORB_COLORS, hexToInt, type PlanetDef } from '../content';
import { ensurePlayerTexture } from '../systems/textures';
import { createInputSource } from '../input/manager';
import type { InputSource, PlayerContext, UICommand } from '../contracts/game';
import { treasureId } from '../systems/profiles';
import { Expedition } from '../systems/expedition';
import { Portals } from '../systems/portals';
import type { InputIntent } from '../input/types';
import { Player } from '../entities/Player';
import { Monster } from '../entities/Monster';
import { Boss } from '../entities/Boss';
import { launchHostileShot } from '../entities/HostileShot';
import { Debris } from '../entities/Debris';
import { txt, sprinkleStars, toast } from '../systems/ui';
import { audio, type TrackName } from '../systems/audio';

const TILE = BALANCE.tile;
const H = BALANCE.worldHeight;
const LANDING_X = 3 * TILE + TILE / 2;

// Each world's boss fight swaps the exploration theme for a battle track the
// moment you reach the boss. Four battle themes, grouped by boss character.
const BOSS_TRACK: Record<string, TrackName> = {
  moon: 'boss-rumble',
  mars: 'boss-rumble',
  venus: 'boss-rumble',
  earth: 'boss-tempest',
  jupiter: 'boss-tempest',
  saturn: 'boss-tempest',
  neptune: 'boss-tempest',
  uranus: 'boss-frost',
  pluto: 'boss-frost',
  mercury: 'boss-solar',
};

export class PlanetScene extends Phaser.Scene {
  private planetId!: string;
  private def!: PlanetDef;
  private crossing?: Crossing;
  private heights: number[] = [];
  private ground!: Phaser.Physics.Arcade.StaticGroup;
  private monsters!: Phaser.Physics.Arcade.Group;
  private slashes!: Phaser.Physics.Arcade.Group;
  private bolts!: Phaser.Physics.Arcade.Group;
  private nextBlasterAt = 0;
  private player!: Player;
  private boss: Boss | null = null;
  private controls!: InputSource;
  private trip!: Expedition;
  private scout!: PlayerContext;
  private portals!: Portals;
  private elapsed = 0;
  private rocketX = 0;
  private rocketSprite!: Phaser.GameObjects.Image;
  private spawnPoint = { x: 0, y: 0 };
  private arenaX = 0;
  private farWall?: Phaser.GameObjects.Rectangle;
  private arenaWall?: Phaser.GameObjects.Rectangle;
  private arenaSpawn = { x: 0, y: 0 };
  private rocketHint!: Phaser.GameObjects.Text;
  private pickupsSinceFlush = 0;
  private rejected = new Set<Phaser.Physics.Arcade.Image>();
  private treasureComplete = false;
  private debris!: Phaser.Physics.Arcade.Group;
  private pendingShard = false;
  private clearedOnArrival = false;
  private framingReward = false;
  private bossRocks!: Phaser.Physics.Arcade.Group;
  private contactSafeUntil = new WeakMap<Phaser.GameObjects.GameObject, number>();
  private swordHitSafeUntil = new WeakMap<Phaser.GameObjects.GameObject, number>();
  private accentColor = 0xffffff;

  constructor() {
    super('Planet');
  }

  init(data: { planetId: string }): void {
    this.planetId = data.planetId;
    // Phaser reuses this scene. Cleared planets skip boss creation entirely,
    // so drop the previous visit's objects before registering any colliders.
    this.boss = null;
    this.pendingShard = false;
    this.framingReward = false;
    this.farWall = undefined;
    this.arenaWall = undefined;
    this.activeBanner = undefined;
    this.elapsed = 0;
    this.nextBlasterAt = 0;
    this.pickupsSinceFlush = 0;
  }

  create(): void {
    this.game.events.emit('ss-scene', 'planet');
    this.def = PLANETS[this.planetId];
    const def = this.def;
    const accent = hexToInt(def.palette.accent);
    this.accentColor = accent;
    // Don't re-play the "all collected!" celebration if this planet was already
    // cleared on a previous visit.
    this.treasureComplete =
      state.treasureCount(this.planetId) >= def.collectibles.treasure.count;
    const groundCol = hexToInt(def.palette.ground);
    const cols = def.terrain.width;
    const W = cols * TILE;

    this.physics.world.gravity.y = Math.max(380, 2600 * def.gravity);
    this.physics.world.setBounds(0, 0, W, H);
    this.cameras.main.setBounds(0, 0, W, H);
    this.cameras.main.setBackgroundColor(def.palette.sky);
    const isCave = def.terrain.style === 'cave';
    // Caves are enclosed rock, not open sky — swap the dense starfield for a few
    // faint mineral glints in the dark.
    sprinkleStars(this, isCave ? 34 : 160, isCave ? 0.15 : 0.25, W * 0.25 + 960, H);

    // --- terrain (seeded: identical on every visit & device) ---
    const rng = mulberry32(def.terrain.seed);
    this.ground = this.physics.add.staticGroup();
    let ceiling: number[] | null = null;
    if (isCave) {
      const cave = generateCave(rng, cols, def.terrain.verticality ?? 0.5);
      this.heights = cave.floor;
      ceiling = cave.ceiling;
    } else {
      this.heights = generateHeights(rng, cols, def.terrain.verticality ?? 0.2);
    }
    this.crossing = crossingFor(this.planetId, this.heights);
    for (let i = 0; i < cols; i++) {
      if (this.crossing?.gap(i)) continue;
      const hh = this.heights[i] * TILE;
      const img = this.ground.create(i * TILE + TILE / 2, H - hh / 2, 'tile') as Phaser.Physics.Arcade.Image;
      img.setDisplaySize(TILE, hh).setTint(groundCol).refreshBody();
    }
    const groundTop = (col: number) => H - this.heights[col] * TILE;

    if (ceiling) {
      // Enclosed roof — solid tiles hanging from the top, part of `ground` so
      // the player bonks their head in the tube pinches. A shade darker than the
      // floor so the rock reads as overhead.
      const ceilCol = Phaser.Display.Color.IntegerToColor(groundCol).darken(28).color;
      for (let i = 0; i < cols; i++) {
        const ch = ceiling[i] * TILE;
        const img = this.ground.create(i * TILE + TILE / 2, ch / 2, 'tile') as Phaser.Physics.Arcade.Image;
        img.setDisplaySize(TILE, ch).setTint(ceilCol).refreshBody();
      }
      this.decorateCave(cols, groundTop, ceiling, accent);
    }

    const pads: { x: number; y: number; width: number }[] = [];
    // --- floating platforms (surface only — caves get their verticality from
    //     the tube corridors). stepsAbove is scaled to THIS planet's actual jump
    //     reach — a fixed "3-5 tiles up" would be unreachable on a heavy planet
    //     like Jupiter (~2.5 tile jump) and wastefully modest on a floaty one
    //     like Pluto. ---
    if (!isCave) {
      const jumpTiles = maxJumpTiles(def.gravity);
      const platformMaxSteps = Math.max(2, Math.floor(jumpTiles * 0.65));
      for (let i = 10; i < cols - 30; ) {
        if (rng() < BALANCE.platformChance) {
          const width = 2 + Math.floor(rng() * 3);
          const stepsAbove = 2 + Math.floor(rng() * Math.max(1, platformMaxSteps - 1));
          if (!this.crossing?.overlapsApproach(i, width) && !blocksReturnPath(this.heights, i, width, stepsAbove)) {
            let highestTop = H;
            for (let c = i; c < i + width && c < cols; c++) highestTop = Math.min(highestTop, groundTop(c));
            const platformY = highestTop - stepsAbove * TILE;
            if (this.planetId === 'mars') pads.push({ x: i * TILE, y: platformY - TILE / 2, width: width * TILE });
            for (let c = i; c < i + width && c < cols; c++) {
              const img = this.ground.create(c * TILE + TILE / 2, platformY, 'tile') as Phaser.Physics.Arcade.Image;
              img.setDisplaySize(TILE, TILE).setTint(groundCol).refreshBody();
            }
          }
          // Keep the gap draw even for omitted ledges. Pickups share this seed.
          i += width + BALANCE.platformMinGapCols + Math.floor(rng() * (BALANCE.platformMaxGapCols - BALANCE.platformMinGapCols));
        } else {
          i += 4;
        }
      }
    }

    // --- landing site ---
    this.rocketX = LANDING_X;
    this.rocketSprite = this.add.image(this.rocketX, groundTop(3) - 31, 'rocket').setDepth(3);
    this.spawnPoint = { x: this.rocketX + 40, y: groundTop(3) - 60 };

    // --- player + controls ---
    this.trip = new Expedition(this.planetId);
    this.controls = createInputSource(this);
    this.scout = this.trip.participant(this.trip.planet, this.controls);
    const texKey = ensurePlayerTexture(this, this.scout.character);
    this.player = new Player(this, this.spawnPoint.x, this.spawnPoint.y, texKey, this.scout.progress);
    if (this.planetId === 'mars') {
      if (this.crossing) pads.push(...this.crossing.pads);
      marsEcho(this, this.player, pads);
    }
    this.cameras.main.startFollow(this.player, true, 0.12, 0.12);

    // --- collectibles (seeded placement) ---
    const pickups = this.physics.add.staticGroup();
    const claimed = new Set(state.planet(this.planetId).collectedIds);
    const scatter = (
      texture: string,
      tint: number | null,
      itemId: string,
      kind: 'treasure' | 'food',
      count: number
    ) => {
      for (let n = 0; n < count; n++) {
        const col = 8 + Math.floor(rng() * (cols - 38));
        // Always take the original RNG draw before filtering by stable ordinal.
        const claimId = kind === 'treasure' ? treasureId(this.planetId, n + 1) : undefined;
        if (claimId && claimed.has(claimId)) continue;
        const item = pickups.create(col * TILE + TILE / 2, groundTop(col) - 42, texture) as Phaser.Physics.Arcade.Image;
        if (tint !== null) item.setTint(tint);
        item.setData({ itemId, kind, claimId });
        this.tweens.add({
          targets: item,
          y: item.y - 6,
          yoyo: true,
          repeat: -1,
          duration: 700 + n * 60,
          ease: 'Sine.inOut',
        });
      }
    };
    scatter('gem', accent, def.collectibles.treasure.id, 'treasure', def.collectibles.treasure.count);
    // Each planet's fruit has its own shape (texture 'food-<id>'); fall back to
    // the generic snack sprite for any food without a bespoke drawing yet.
    const foodTex = this.textures.exists(`food-${def.collectibles.food.id}`)
      ? `food-${def.collectibles.food.id}`
      : 'food';
    scatter(foodTex, null, def.collectibles.food.id, 'food', def.collectibles.food.count);

    // One-time findable weapon (the spaceblaster on Jupiter). Only placed while
    // unowned; a seeded mid-column spot in the first half of the level keeps it
    // reachable early and identical on every visit. Full-color 'blaster' art: no tint.
    if (def.collectibles.weapon && !state.hasBlaster()) {
      const weapon = def.collectibles.weapon;
      const wcol = Phaser.Math.Clamp(
        8 + Math.floor(rng() * Math.max(1, Math.floor(cols * 0.35))),
        8,
        cols - 8
      );
      const gun = pickups.create(
        wcol * TILE + TILE / 2,
        groundTop(wcol) - 46,
        'blaster'
      ) as Phaser.Physics.Arcade.Image;
      gun.setData({ itemId: weapon.id, kind: 'weapon', claimId: `${this.planetId}:weapon:${weapon.id}` });
      this.tweens.add({
        targets: gun,
        y: gun.y - 6,
        yoyo: true,
        repeat: -1,
        duration: 760,
        ease: 'Sine.inOut',
      });
    }

    // --- monsters (seeded spawn, lively movement) ---
    this.monsters = this.physics.add.group();
    const spawns = def.monsters.flatMap(mdef => Array.from({ length: mdef.count }, () => ({
      mdef, col: 12 + Math.floor(rng() * (cols - 44)),
    })));
    this.crossing?.clearApproaches(spawns);
    for (const { mdef, col } of spawns) {
      const m = new Monster(this, col * TILE + TILE / 2, groundTop(col) - 40, mdef, accent);
      m.setCollideWorldBounds(true);
      this.monsters.add(m);
    }

    this.crossing?.mount(this, this.player, this.monsters);
    const startAtBank = this.crossing && crossingPractice();
    if (this.crossing && startAtBank) {
      (this.player.body as Phaser.Physics.Arcade.Body).reset(this.crossing.left - 52, this.crossing.bankY - 26);
      this.cameras.main.centerOn(this.player.x, H / 2);
    }

    // --- boss (skipped if already beaten) ---
    this.arenaX = (cols - 24) * TILE;
    this.clearedOnArrival = !!state.save.planets[this.planetId]?.bossDefeated || state.save.orbs.includes(this.planetId);
    if (!this.clearedOnArrival) {
      // Leave room for the third action button once Jupiter grants the blaster.
      const compact = this.framesArena();
      const farEdge = compact ? this.arenaX + (this.planetId === 'jupiter' ? 392 : 432) : (cols - 3) * TILE;
      const spawn = compact ? farEdge : (cols - 8) * TILE;
      this.boss = new Boss(this, spawn, groundTop(cols - 8) - 70, def.boss, accent);
      this.boss.setCollideWorldBounds(true);
      // Confine to the flat arena — it never jumps, so if it wandered into
      // the bumpy overworld terrain it could get physically wedged against
      // a step and never reach the player again.
      this.boss.setArenaBounds(this.arenaX, farEdge);
    }

    // --- hazards: debris (data-driven per planet). 'fall' rains from the top,
    //     'horizontal' flies in from a screen edge at player height, 'mixed'
    //     rolls one or the other each spawn. Group defaults to no gravity so
    //     debris keeps its predictable authored speed — adding a body to an
    //     Arcade group otherwise re-enables gravity from the world default,
    //     which would accelerate falling debris and drag horizontal debris down. ---
    this.debris = this.physics.add.group({ allowGravity: false });
    if (def.hazards?.debris) {
      const hz = def.hazards.debris;
      this.time.addEvent({
        delay: hz.intervalMs,
        loop: true,
        callback: () => {
          if (this.quietArena()) return;
          const cam = this.cameras.main;
          const mode =
            hz.direction === 'mixed'
              ? Math.random() < 0.5
                ? 'horizontal'
                : 'fall'
              : hz.direction ?? 'fall';
          if (mode === 'horizontal') {
            // Fly in from just off the left or right camera edge, at a height
            // band around the player, heading across the view.
            const fromLeft = Math.random() < 0.5;
            const x = fromLeft ? cam.worldView.x - 20 : cam.worldView.right + 20;
            const y = this.player.y + (Math.random() - 0.5) * 80;
            const vx = (fromLeft ? 1 : -1) * hz.speed;
            this.spawnDebris(new Debris(this, x, y, vx, hz.damage, accent, 'debris', 'horizontal'));
          } else {
            const x = cam.worldView.x + Math.random() * cam.worldView.width;
            this.spawnDebris(new Debris(this, x, -20, hz.speed, hz.damage, accent, 'debris', 'fall'));
          }
        },
      });
    }
    this.bossRocks = this.physics.add.group();
    this.onVisitEvent(
      'boss-special',
      (payload: {
        type: string;
        x: number;
        y: number;
        targetX?: number;
        targetY?: number;
        minionId?: string;
        max?: number;
      }) => {
        if (!this.player) return;
        switch (payload.type) {
          case 'rockThrow':
            launchHostileShot(this, this.bossRocks, payload.x, payload.y, this.player.x, this.player.y);
            break;
          case 'projectileBarrage': {
            const dx = (payload.targetX ?? this.player.x) - payload.x;
            const dy = (payload.targetY ?? this.player.y) - payload.y;
            const baseAngle = Math.atan2(dy, dx);
            const range = Math.max(1, Math.hypot(dx, dy));
            const spread = Phaser.Math.DegToRad(BALANCE.bossBarrageSpreadDeg);
            for (const off of [-spread, 0, spread]) {
              const a = baseAngle + off;
              launchHostileShot(this, this.bossRocks,
                payload.x,
                payload.y,
                payload.x + Math.cos(a) * range,
                payload.y + Math.sin(a) * range
              );
            }
            break;
          }
          case 'groundPound': {
            const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, payload.x, payload.y);
            if (dist < BALANCE.bossGroundPoundRadius) {
              this.hurtPlayer(BALANCE.bossGroundPoundDamage, payload.x);
            }
            break;
          }
          case 'summonMinions': {
            const mdef = def.monsters.find((m) => m.id === payload.minionId);
            if (!mdef) break;
            const activeMinions = this.monsters.getChildren().filter((m) => m.active && m.getData('isMinion')).length;
            const toSpawn = Math.max(0, (payload.max ?? 2) - activeMinions);
            for (let n = 0; n < toSpawn; n++) {
              const spawnX = payload.x + (n - toSpawn / 2) * 48;
              const m = new Monster(this, spawnX, payload.y - 60, mdef, accent);
              m.setCollideWorldBounds(true).setData('isMinion', true);
              this.monsters.add(m);
              this.poof(spawnX, payload.y - 60, accent);
            }
            break;
          }
          case 'powerupDrop':
            this.spawnMidFightPowerup(payload.x, payload.y);
            break;
        }
      }
    );
    this.onVisitEvent(
      'monster-special',
      (payload: { type: string; x: number; y: number; targetX: number; targetY: number }) => {
        if (this.quietArena()) return;
        if (payload.type === 'shoot') {
          launchHostileShot(this, this.bossRocks, payload.x, payload.y, payload.targetX, payload.targetY);
        } else if (payload.type === 'drop-flame') {
          // A flame falls straight down and joins the debris group, so it
          // already collides with the ground, overlaps (and damages) the
          // player, and is swept off-world. Full-color 'flame' texture: no tint.
          this.spawnDebris(new Debris(this, payload.x, payload.y, BALANCE.flameDropSpeed, 1, null, 'flame', 'fall'));
        }
      }
    );

    // --- physics wiring ---
    this.slashes = this.physics.add.group({ allowGravity: false });
    // Blaster bolts — no gravity so they fly dead straight at their authored speed.
    this.bolts = this.physics.add.group({ allowGravity: false });
    this.physics.add.collider(this.player, this.ground);
    this.physics.add.collider(this.monsters, this.ground);
    if (this.boss) this.physics.add.collider(this.boss, this.ground);
    this.physics.add.collider(this.debris, this.ground, (d) => {
      const deb = this.arcadeObject<Debris>(d);
      this.poof(deb.x, deb.y, accent);
      deb.destroy();
    });
    this.physics.add.overlap(this.player, this.debris, (_p, d) => {
      const deb = this.arcadeObject<Debris>(d);
      if (!deb.active) return;
      this.hurtPlayer(deb.damage, deb.x);
      this.poof(deb.x, deb.y, accent);
      deb.destroy();
    });
    this.physics.add.overlap(this.player, this.bossRocks, (_p, r) => {
      const rock = this.arcadeObject<Phaser.Physics.Arcade.Image>(r);
      if (!rock.active) return;
      this.hurtPlayer(BALANCE.bossRockDamage, rock.x);
      this.poof(rock.x, rock.y, accent);
      rock.destroy();
    });
    this.physics.add.collider(this.bossRocks, this.ground, (r) => {
      const rock = this.arcadeObject<Phaser.Physics.Arcade.Image>(r);
      this.poof(rock.x, rock.y, accent);
      rock.destroy();
    });

    this.physics.add.overlap(this.player, pickups, (_p, item) => {
      const it = item as Phaser.Physics.Arcade.Image;
      if (!it.active || this.rejected.has(it) || !this.trip.active(this.trip.planet)) return;
      const id = it.getData('claimId') as string | undefined;
      if (id) {
        const result = this.scout.progress.claim(this.trip.planet, id);
        if (result === 'storage-error') {
          // Keep the pickup in the world. Retry on a new approach, never
          // every physics tick and never via a later unrelated metadata edit.
          this.rejected.add(it);
          toast(this, 'Could not save. Step away and try again.');
          return;
        }
        if (result !== 'granted') { it.destroy(); return; }
      }
      this.collect(it.getData('itemId'), it.getData('kind'), it.x, it.y);
      it.destroy();
    });
    // Slash-vs-enemy overlaps are registered before the player-vs-enemy touch
    // overlaps below so a hit that lands this frame calls protectPlayerFrom()
    // in time — Arcade Physics runs overlap callbacks in registration order
    // within a single step, and touch-damage must see that same-frame flag.
    this.physics.add.overlap(this.slashes, this.monsters, (s, m) => {
      const slash = this.arcadeObject<Phaser.Physics.Arcade.Image>(s);
      const mon = this.arcadeObject<Monster>(m);
      this.hitMonsterWithSlash(slash, mon);
    });
    if (this.boss) {
      // Phaser calls sprite-vs-group handlers with the sprite first even
      // when the group was registered first. Keep this order explicit so
      // hit tracking lives on the swing and only a spent bolt is destroyed.
      this.physics.add.overlap(this.boss, this.slashes, (_boss, s) => {
        const slash = this.arcadeObject<Phaser.Physics.Arcade.Image>(s);
        if (slash.active && this.boss) this.hitBossWithSlash(slash, this.boss);
      });
    }
    // Blaster bolt overlaps — reuse the melee damage helpers so powered damage,
    // boss HP events and defeat all work identically. A bolt is one-shot: it
    // applies its hit then destroys itself. Arcade collects overlap pairs before
    // invoking callbacks, so destroying the monster/bolt here is safe (same as
    // the slash overlaps above) — no manual group iteration is done.
    this.physics.add.overlap(this.bolts, this.monsters, (bo, m) => {
      const bolt = this.arcadeObject<Phaser.Physics.Arcade.Image>(bo);
      const mon = this.arcadeObject<Monster>(m);
      if (!bolt.active || !mon.active) return;
      this.hitMonsterWithSlash(bolt, mon);
      bolt.destroy();
    });
    if (this.boss) {
      this.physics.add.overlap(this.boss, this.bolts, (_boss, bo) => {
        const bolt = this.arcadeObject<Phaser.Physics.Arcade.Image>(bo);
        const boss = this.boss;
        if (!bolt.active || !boss || !boss.active) return;
        this.hitBossWithSlash(bolt, boss);
        bolt.destroy();
      });
    }
    // Check gate sensors before terrain consumes a bolt.
    this.portals = new Portals(this, this.trip, this.scout, this.player,
      commands => this.handleUI(commands), () => this.elapsed, groundTop, this.slashes, this.bolts);
    // Bolts die on terrain (simplest + reads well): a quick spark, then gone.
    this.physics.add.collider(this.bolts, this.ground, (bo) => {
      const bolt = this.arcadeObject<Phaser.Physics.Arcade.Image>(bo);
      if (!bolt.active) return;
      this.poof(bolt.x, bolt.y, this.accentColor);
      bolt.destroy();
    });
    this.physics.add.overlap(this.player, this.monsters, (_p, m) => {
      const mon = this.arcadeObject<Monster>(m);
      // Falling onto a lil guy from above = a Mario-style stomp.
      // Use Arcade body bounds instead of sprite centers so short/offset bodies
      // still count when the player visually lands on top.
      if (this.isStomping(mon)) {
        (this.player.body as Phaser.Physics.Arcade.Body).setVelocityY(-BALANCE.stompBounce);
        audio.sfx('stomp');
        this.floaty(mon.x, mon.y - 20, 'SQUISH!', '#ffe08a');
        this.protectPlayerFrom(mon);
        if (mon.hit(this.player.x, BALANCE.stompDamage)) {
          this.poof(mon.x, mon.y, accent);
          mon.destroy();
        }
        return;
      }
      if (this.quietArena() || this.isPlayerProtectedFrom(mon)) return;
      this.hurtPlayer(mon.def.damage, mon.x);
    });
    if (this.boss) {
      this.physics.add.overlap(this.player, this.boss, () => {
        if (this.boss?.awake && (this.boss.duel
          ? this.boss.duel.contact() : !this.isPlayerProtectedFrom(this.boss))) {
          this.hurtPlayer(def.boss.damage, this.boss.x);
        }
      });
    }

    // Physics runs before controls on the first frame after a menu closes.
    const stopWalking = () => this.player.setVelocityX(0);
    const onWake = () => {
      this.game.events.emit('ss-scene', 'planet');
      audio.music(this.planetId as TrackName);
    };
    this.events.on(Phaser.Scenes.Events.WAKE, onWake);
    this.events.on(Phaser.Scenes.Events.PAUSE, stopWalking);
    this.game.events.on('ss-eat', this.eat, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      publishHint(this, null);
      this.events.off(Phaser.Scenes.Events.WAKE, onWake);
      this.events.off(Phaser.Scenes.Events.PAUSE, stopWalking);
      this.game.events.off('ss-eat', this.eat, this);
      this.rejected.clear();
      this.trip.end();
      this.controls.destroy();
    });

    this.rocketHint = txt(this, this.rocketX, groundTop(3) - 80, 'Press E to fly', 20, '#ffe08a')
      .setBackgroundColor('#080d25').setFontStyle('bold').setPadding(8, 4)
      .setDepth(4) // Keep the scout in front of the sign during a jump.
      .setVisible(false);

    // The kids tap the rocket hull. The reply comes from a fixed star,
    // so the player can keep walking while watching it through the camera.
    this.onVisitEvent<boolean>('ss-knock', fromStar => {
      const flash = this.add.graphics().setDepth(2);
      if (fromStar) {
        flash.setScrollFactor(0).setPosition(727, 143);
        flash.fillStyle(0xffcc56, 0.28).fillCircle(0, 0, 20);
        flash.fillStyle(0xffd664).fillRect(-3, -18, 6, 36).fillRect(-16, -3, 32, 6);
        flash.fillStyle(0xfffbd9).fillRect(-6, -6, 12, 12);
      } else {
        flash.setPosition(this.rocketSprite.x, this.rocketSprite.y);
        flash.lineStyle(3, 0x98ffeb, 0.85).strokeCircle(0, 0, 33);
      }
      this.tweens.add({ targets: flash, scale: 1.6, alpha: 0, duration: 290, onComplete: () => flash.destroy() });
    });

    this.scene.launch('HUD', { planetId: this.planetId });
    if (!startAtBank) this.banner(def.name.toUpperCase(), hexToInt(def.palette.accent));
    audio.music(this.planetId as TrackName);
    state.flush();
  }

  // Scene event listeners survive shutdown. Remove only our own handler.
  private onVisitEvent<T>(event: string, handler: (payload: T) => void): void {
    this.events.on(event, handler);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off(event, handler));
  }

  private collect(itemId: string, kind: string, x: number, y: number): void {
    if (kind === 'food') state.addItem(itemId);
    audio.sfx('pickup');
    if (kind === 'weapon') {
      // A findable weapon — big celebratory moment + how-to-fire toast.
      state.flush();
      this.game.events.emit('ss-celebrate', { variant: 'sparkles', tone: 'success' });
      this.banner('SPACEBLASTER GET!', this.accentColor);
      toast(this, 'Tap Blast or press B to fire!');
      return;
    }
    if (kind === 'treasure') {
      const goal = this.def.collectibles.treasure.count;
      const found = state.treasureCount(this.planetId);
      // Show progress toward the level's goal on every pickup, then a big
      // "you got them all!" moment when the set is complete.
      this.floaty(x, y - 10, `${found}/${goal}`, '#ffe08a');
      if (found >= goal && !this.treasureComplete) {
        this.treasureComplete = true;
        this.game.events.emit('ss-celebrate', { variant: 'sparkles', tone: 'success' });
        this.banner(`ALL ${goal} ${this.def.collectibles.treasure.name.toUpperCase()}!`, this.accentColor);
        state.flush();
      }
    } else {
      this.floaty(x, y - 10, '+1', '#8aff9e');
    }
    if (++this.pickupsSinceFlush >= 5) {
      this.pickupsSinceFlush = 0;
      state.flush();
    }
  }

  private handleUI(commands: readonly UICommand[]): boolean {
    for (const command of commands) {
      if (command === 'toggleSound') audio.toggle();
      else {
        this.game.events.emit('ss-panel', command);
        return true;
      }
    }
    return false;
  }

  private eat(id?: string): void {
    if (!this.trip.active(this.trip.planet)) return;
    const result = this.scout.progress.eat(id);
    if (result?.kind === 'healed') {
      audio.sfx('eat');
      this.floaty(this.player.x, this.player.y - 40, '+1 ♥ yum!', '#8aff9e');
    } else if (result?.kind === 'powerup') {
      this.grantPowerup();
    } else {
      audio.sfx('denied');
      toast(this, 'No food in your bag yet!');
    }
  }

  /** Eating food at full health powers you up instead of being wasted. */
  private grantPowerup(): void {
    this.player.activatePower(this.elapsed);
    audio.sfx('eat');
    this.game.events.emit('ss-celebrate', { variant: 'sparkles', tone: 'success' });
    this.floaty(this.player.x, this.player.y - 40, 'POWERED UP!', '#ffe066');
    toast(this, 'Speed & attack boosted for a bit!');
  }

  /**
   * Add a debris/flame hazard to the shared group, THEN launch it — a body
   * added to an Arcade group inherits the group's velocity/gravity defaults, so
   * the authored motion has to be (re)applied after add(), not before.
   */
  private spawnDebris(deb: Debris): void {
    this.debris.add(deb);
    deb.launch();
  }

  /** A boss entering its toughest phase drops a grabbable comeback powerup. */
  private spawnMidFightPowerup(x: number, y: number): void {
    const orb = this.physics.add.image(x, y, 'orb').setTint(0xffe066).setDepth(6);
    orb.setBounce(0.4);
    this.physics.add.collider(orb, this.ground);
    this.tweens.add({ targets: orb, scale: 1.5, yoyo: true, repeat: -1, duration: 400 });
    this.physics.add.overlap(this.player, orb, () => {
      if (!orb.active) return;
      orb.destroy();
      this.grantPowerup();
    });
    this.time.delayedCall(12000, () => {
      if (orb.active) {
        this.tweens.add({ targets: orb, alpha: 0, duration: 500, onComplete: () => orb.destroy() });
      }
    });
  }

  private quietArena(): boolean {
    return !!this.crossing?.nearby(this.player.x) || (this.pendingShard && this.player.x >= this.arenaX - 96) || !!(this.boss?.awake && this.boss.duel);
  }

  private clearShots(): void {
    for (const group of [this.debris, this.bossRocks]) {
      for (const shot of group.getChildren().slice()) shot.destroy();
    }
  }

  private hurtPlayer(damage: number, fromX: number): void {
    if (this.crossing?.nearby(this.player.x) || (this.pendingShard && this.quietArena())) return;
    const result = this.player.hurt(damage, fromX, this.elapsed);
    if (result === 'hit') audio.sfx('hurt');
    if (result === 'dead') {
      audio.sfx('die');
      this.cameras.main.flash(300, 255, 60, 60);
      // While the arena is sealed for a boss fight, respawn INSIDE it — sending
      // the player back to the far landing pad would strand them on the wrong
      // side of the wall and soft-lock the fight.
      const respawn = this.arenaWall || this.pendingShard ? this.arenaSpawn : this.spawnPoint;
      this.banner(this.pendingShard ? 'Back to your shard!' : this.arenaWall ? 'OUCH! try again!' : 'OUCH! back to the rocket...', 0xff6666);
      this.clearShots();
      this.player.protectUntil(this.elapsed + 2400);
      this.player.setPosition(respawn.x, respawn.y);
      this.player.setVelocity(0, 0);
      this.scout.progress.healFull(); // kid-friendly: keep everything, try again
    }
  }

  private framesArena(): boolean {
    return !!this.def.boss.encounter || this.planetId === 'jupiter';
  }

  /**
   * Drop a shimmering energy barrier at the arena mouth so there's no fleeing
   * once the boss wakes — a real wall the player collides with. Removed on
   * victory (openArena). Some levels already fence the arena with a big
   * dropoff; this makes every boss commit-to-the-fight, per playtest feedback.
   */
  private sealArena(): void {
    if (this.arenaWall) return;
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const wallX = Math.min(this.arenaX, body.left - 20); // just behind the player
    const wall = this.add.rectangle(wallX, H / 2, 12, H, this.accentColor, 0.16).setDepth(2);
    wall.setStrokeStyle(2, this.accentColor, 0.6);
    this.physics.add.existing(wall, true); // static solid body
    this.physics.add.collider(this.player, wall);
    this.tweens.add({ targets: wall, alpha: 0.34, yoyo: true, repeat: -1, duration: 650 });
    this.arenaWall = wall;
    if (this.framesArena()) {
      // Show the whole windup from the instant the scout crosses the line.
      // In FIT mode the full-height view can pan away from the opponent.
      const camera = this.cameras.main;
      camera.stopFollow();
      camera.centerOn(this.physics.world.bounds.width - camera.width / 2, H / 2);
      const right = this.arenaX + (this.planetId === 'jupiter' ? 450 : 490);
      const limit = this.add.rectangle(right, H / 2, 12, H, this.accentColor, 0.16).setDepth(2);
      limit.setStrokeStyle(2, this.accentColor, 0.65);
      this.physics.add.existing(limit, true);
      this.physics.add.collider(this.player, limit);
      this.farWall = limit;
      if (body.right > right - 6) body.reset(right - 24, this.player.y);
    }
    // A safe re-entry point on the flat arena floor for mid-fight deaths.
    const arenaCol = Math.min(this.heights.length - 1, Math.floor(this.arenaX / TILE) + 4);
    this.arenaSpawn = { x: this.arenaX + 70, y: H - this.heights[arenaCol] * TILE - 60 };
  }

  private openArena(): void {
    if (this.farWall) {
      this.farWall.destroy();
      this.farWall = undefined;
      // Keep the shard in frame until pickup or a deliberate walk back.
      this.framingReward = true;
    }
    this.arenaWall?.destroy();
    this.arenaWall = undefined;
  }

  private protectPlayerFrom(enemy: Phaser.GameObjects.GameObject): void {
    this.contactSafeUntil.set(enemy, this.elapsed + BALANCE.enemyHitContactCooldownMs);
  }

  private isPlayerProtectedFrom(enemy: Phaser.GameObjects.GameObject): boolean {
    return this.elapsed < (this.contactSafeUntil.get(enemy) ?? 0);
  }

  private canTakeSwordHit(enemy: Phaser.GameObjects.GameObject): boolean {
    if (this.elapsed < (this.swordHitSafeUntil.get(enemy) ?? 0)) return false;
    this.swordHitSafeUntil.set(enemy, this.elapsed + BALANCE.attackDurationMs);
    return true;
  }

  private isStomping(mon: Monster): boolean {
    const playerBody = this.player.body as Phaser.Physics.Arcade.Body | null;
    const monsterBody = mon.body as Phaser.Physics.Arcade.Body | null;
    if (!playerBody || !monsterBody || !mon.active) return false;
    const falling = playerBody.velocity.y > BALANCE.stompMinFallSpeed || playerBody.deltaY() > 0;
    const aboveMonster = playerBody.bottom <= monsterBody.center.y + BALANCE.stompTopTolerance;
    const centeredAbove = playerBody.center.y < monsterBody.center.y;
    return falling && aboveMonster && centeredAbove;
  }

  private arcadeObject<T extends Phaser.GameObjects.GameObject>(
    value: Phaser.Types.Physics.Arcade.GameObjectWithBody | Phaser.Physics.Arcade.Body | Phaser.Physics.Arcade.StaticBody | Phaser.Tilemaps.Tile
  ): T {
    return ((value as Phaser.Physics.Arcade.Body | Phaser.Physics.Arcade.StaticBody).gameObject ?? value) as T;
  }

  private slashHits<T extends Phaser.GameObjects.GameObject>(slash: Phaser.Physics.Arcade.Image): Set<T> {
    const slashWithHits = slash as Phaser.Physics.Arcade.Image & { __hits?: Set<Phaser.GameObjects.GameObject> };
    let hits = slashWithHits.__hits as Set<T> | undefined;
    if (!hits) {
      hits = new Set<T>();
      slashWithHits.__hits = hits as Set<Phaser.GameObjects.GameObject>;
    }
    return hits;
  }

  private hitMonsterWithSlash(slash: Phaser.Physics.Arcade.Image, mon: Monster): void {
    const hits = this.slashHits<Monster>(slash);
    if (hits.has(mon) || !mon.active) return;
    hits.add(mon);
    if (!this.canTakeSwordHit(mon)) return;
    this.protectPlayerFrom(mon);
    const damage = this.player.isPowered(this.elapsed) ? 2 : 1;
    if (mon.hit(this.player.x, damage)) {
      this.poof(mon.x, mon.y, this.accentColor);
      mon.destroy();
    }
  }

  private hitBossWithSlash(slash: Phaser.Physics.Arcade.Image, boss: Boss): void {
    const hits = this.slashHits<Boss>(slash);
    if (!boss.active || !boss.awake || (boss.duel && !boss.duel.open) || hits.has(boss)) return;
    hits.add(boss);
    if (!this.canTakeSwordHit(boss)) return;
    this.protectPlayerFrom(boss);
    const damage = this.player.isPowered(this.elapsed) ? 2 : 1;
    const defeated = boss.hit(this.player.x, damage);
    this.game.events.emit('ss-boss', { name: this.def.boss.name, hp: Math.max(0, boss.hp), max: boss.maxHp });
    if (defeated) this.bossDefeated();
  }

  private slashOverlaps(slash: Phaser.Physics.Arcade.Image, target: Phaser.GameObjects.GameObject): boolean {
    const a = slash.body as Phaser.Physics.Arcade.Body | null;
    const b = (target.body as Phaser.Physics.Arcade.Body | null) ?? null;
    if (!a || !b) return false;
    return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  }

  private scanSlashHits(slash: Phaser.Physics.Arcade.Image): void {
    this.portals.scan(slash);
    const boss = this.boss;
    if (boss?.awake && boss.duel?.slash(slash.body as Phaser.Physics.Arcade.Body, this.elapsed)) {
      this.hitBossWithSlash(slash, boss);
    }
    // Snapshot the list first: a killing blow here calls mon.destroy(), which
    // removes it from this.monsters mid-iteration. Phaser's Set.iterate caches
    // the length, so a same-scan removal makes it read an undefined entry on the
    // next index and throw — which kills the whole game loop (a hard freeze,
    // music still playing). More likely mid-fight when minions crowd the player.
    for (const mon of this.monsters.getChildren().slice() as Monster[]) {
      if (mon?.active && this.slashOverlaps(slash, mon)) this.hitMonsterWithSlash(slash, mon);
    }
    if (this.boss?.active && this.slashOverlaps(slash, this.boss)) {
      this.hitBossWithSlash(slash, this.boss);
    }
  }

  private attackDirection(intent: InputIntent): { x: number; y: number } {
    if (intent.aimY !== 0) return { x: 0, y: intent.aimY };
    if (intent.aimX !== 0) return { x: intent.aimX, y: 0 };
    return { x: this.player.facing, y: 0 };
  }

  /** Glowing crystals clinging to a cave's floor and ceiling — decoration only. */
  private decorateCave(
    cols: number,
    groundTop: (c: number) => number,
    ceiling: number[],
    tint: number
  ): void {
    for (let i = 8; i < cols - 28; i += 6) {
      this.addCrystal(i * TILE + TILE / 2, groundTop(i) - 5, tint, false);
      const j = i + 3;
      if (j < cols - 28) this.addCrystal(j * TILE + TILE / 2, ceiling[j] * TILE + 5, tint, true);
    }
  }

  private addCrystal(x: number, y: number, tint: number, fromCeiling: boolean): void {
    // Depth 0 + created before the player/monsters, so they read as wall
    // decoration behind the action rather than obscuring it.
    const glow = this.add.image(x, y, 'gem').setTint(tint).setScale(1.7).setAlpha(0.3).setDepth(0);
    const core = this.add.image(x, y, 'gem').setTint(0xffffff).setScale(0.85).setAlpha(0.7).setDepth(0);
    if (fromCeiling) {
      glow.setFlipY(true);
      core.setFlipY(true);
    }
    this.tweens.add({ targets: glow, alpha: 0.12, yoyo: true, repeat: -1, duration: 1100 + (x % 500) });
  }

  private createSlash(intent: InputIntent): void {
    const dir = this.attackDirection(intent);
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    let x = body.center.x;
    let y = body.center.y;
    if (dir.x !== 0) {
      x = body.center.x + dir.x * BALANCE.attackReach;
      y = body.center.y;
    } else if (dir.y > 0) {
      y = body.bottom + BALANCE.attackReach / 2;
    } else if (dir.y < 0) {
      y = body.top - BALANCE.attackReach / 2;
    }
    const slash = this.slashes.create(
      x,
      y,
      'slash'
    ) as Phaser.Physics.Arcade.Image;
    (slash as Phaser.Physics.Arcade.Image & { __hits: Set<Phaser.GameObjects.GameObject> }).__hits = new Set();
    slash.setDepth(6);
    slash.setFlipX(dir.x < 0);
    slash.setAngle(dir.y !== 0 ? 90 : 0);
    if (dir.y < 0) slash.setFlipX(false).setFlipY(true);
    // Keep the gameplay hitbox generous for kid-friendly timing in every aim direction.
    (slash.body as Phaser.Physics.Arcade.Body).setSize(46, 46);
    this.scanSlashHits(slash);
    this.time.delayedCall(30, () => {
      if (slash.active) this.scanSlashHits(slash);
    });
    this.time.delayedCall(BALANCE.attackDurationMs, () => slash.destroy());
  }

  /**
   * Fire a horizontal energy bolt from the spaceblaster. Requires ownership;
   * enforces a cooldown so a held key can't spray bolts. The bolt reuses the
   * melee hit helpers on overlap (see the this.bolts wiring), so it applies the
   * same powered damage and drives boss HP/defeat.
   */
  private fireBlaster(): void {
    if (!this.scout.progress.hasAbility('spaceblaster')) {
      audio.sfx('denied');
      return;
    }
    if (this.elapsed < this.nextBlasterAt) return;
    this.nextBlasterAt = this.elapsed + BALANCE.blasterCooldownMs;

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const dir = this.player.facing;
    const bolt = this.bolts.create(
      body.center.x + dir * 20,
      body.center.y,
      'bolt'
    ) as Phaser.Physics.Arcade.Image;
    (bolt as Phaser.Physics.Arcade.Image & { __hits: Set<Phaser.GameObjects.GameObject> }).__hits = new Set();
    bolt.setDepth(6);
    bolt.setFlipX(dir < 0);
    (bolt.body as Phaser.Physics.Arcade.Body).setVelocityX(dir * BALANCE.blasterBoltSpeed);
    (bolt.body as Phaser.Physics.Arcade.Body).setSize(16, 10);
    audio.sfx('attack');
    // Safety net so a bolt that somehow never hits terrain or the world edge
    // still can't leak (the per-frame off-world sweep covers the rest).
    this.time.delayedCall(2500, () => {
      if (bolt.active) bolt.destroy();
    });
  }

  private bossDefeated(): void {
    if (!this.boss) return;
    const boss = this.boss;
    boss.duel?.destroy();
    this.pendingShard = true;
    this.clearShots();
    this.boss = null;
    this.game.events.emit('ss-boss', null);
    this.openArena(); // fight's over — drop the barrier, restore the calm theme
    audio.music(this.planetId as TrackName);
    const body = boss.body as Phaser.Physics.Arcade.Body | null;
    body?.stop();
    body?.setEnable(false);
    this.cameras.main.shake(400, 0.01);
    this.tweens.add({
      targets: boss,
      alpha: 0,
      scale: 0.2,
      duration: 600,
      onComplete: () => boss.destroy(),
    });
    const orb = this.physics.add.image(boss.x, boss.y - 50, 'orb').setTint(ORB_COLORS[this.planetId]).setDepth(6);
    orb.setBounce(0.5);
    this.physics.add.collider(orb, this.ground);
    this.tweens.add({ targets: orb, scale: 1.4, yoyo: true, repeat: -1, duration: 500 });
    this.physics.add.overlap(this.player, orb, () => {
      if (!orb.active || !this.trip.active(this.trip.planet)) return;
      const oldMax = state.save.hearts.max;
      const result = this.scout.progress.claim(this.trip.planet, `${this.planetId}:shard`);
      if (result === 'storage-error') {
        toast(this, 'No save space. Make room before picking up the shard.');
        orb.disableBody(true, false);
        this.time.delayedCall(2500, () => orb.enableBody(false, 0, 0, true, true));
        return;
      }
      if (result !== 'granted' && result !== 'already-owned') return;
      this.pendingShard = false;
      this.player.protectUntil(this.elapsed + 2500);
      const orbX = orb.x;
      orb.destroy();
      audio.sfx('orb');
      this.game.events.emit('ss-celebrate', { variant: this.def.celebration ?? 'confetti', tone: 'success' });
      const bonus = state.save.hearts.max > oldMax ? '  +1 ♥' : '';
      this.banner(`${this.def.name.toUpperCase()} SHARD GET!${bonus}`, ORB_COLORS[this.planetId]);
      this.relocateRocket(orbX);
      if (result === 'granted') this.game.events.emit('ss-signal', this.planetId);
      if (!this.registry.get('ss-touch-controls')) toast(this, 'Your ride is here! Press E to fly.');
    });
  }

  /** No more trekking back across the whole level — the rocket comes to you. */
  private relocateRocket(x: number): void {
    const col = Phaser.Math.Clamp(Math.floor(x / TILE), 0, this.heights.length - 1);
    const groundY = H - this.heights[col] * TILE;
    this.rocketX = x;
    // After the shard's grace period, a late hit should still return the
    // scout to the rocket, even when it has moved across the planet.
    this.spawnPoint = { x, y: groundY - 60 };
    this.rocketSprite.setPosition(x, groundY - 31).setAlpha(0).setScale(0.4);
    this.tweens.add({ targets: this.rocketSprite, alpha: 1, scale: 1, duration: 500, ease: 'Back.out' });
    this.rocketHint.setPosition(x, groundY - 80);
    this.poof(x, groundY - 20, this.accentColor);
  }

  private poof(x: number, y: number, tint: number): void {
    for (let i = 0; i < 6; i++) {
      const p = this.add.image(x, y, 'star').setTint(tint).setScale(3).setDepth(7);
      this.tweens.add({
        targets: p,
        x: x + (Math.random() - 0.5) * 80,
        y: y - Math.random() * 60,
        alpha: 0,
        duration: 400,
        onComplete: () => p.destroy(),
      });
    }
  }

  private floaty(x: number, y: number, s: string, color: string): void {
    const t = txt(this, x, y, s, 16, color).setDepth(20);
    this.tweens.add({ targets: t, y: y - 30, alpha: 0, duration: 800, onComplete: () => t.destroy() });
  }

  private activeBanner?: Phaser.GameObjects.Text;
  private banner(s: string, tintColor = 0xffe08a): void {
    // Only one banner on screen at a time — otherwise landing on a planet and
    // immediately rushing the boss arena stacks the "<PLANET>" and "<BOSS>!!"
    // banners at the same spot into unreadable overlapping text.
    this.activeBanner?.destroy();
    const color = '#' + tintColor.toString(16).padStart(6, '0');
    const t = txt(this, 480, 200, s, 34, color)
      .setBackgroundColor('#080d25').setFontStyle('bold').setPadding(14, 5)
      .setScrollFactor(0).setDepth(300).setScale(0.3);
    this.activeBanner = t;
    t.once(Phaser.GameObjects.Events.DESTROY, () => {
      if (this.activeBanner === t) this.activeBanner = undefined;
    });
    this.tweens.add({ targets: t, scale: 1, duration: 300, ease: 'Back.out' });
    this.time.delayedCall(2000, () =>
      this.tweens.add({ targets: t, alpha: 0, duration: 400, onComplete: () => t.destroy() })
    );
  }

  update(_time: number, delta: number): void {
    // Game time advances while Planet sleeps. Combat time advances only here.
    this.elapsed += delta;
    const time = this.elapsed;
    if (!this.trip.active(this.trip.planet)) return;
    for (const item of this.rejected) {
      if (!item.active || !this.physics.overlap(this.player, item)) this.rejected.delete(item);
    }
    if (this.framingReward && (!this.pendingShard || this.player.x < this.arenaX - 96)) {
      this.framingReward = false;
      this.cameras.main.startFollow(this.player, true, 0.12, 0.12);
    }
    const frame = this.controls.sample(this.game.loop.frame);
    if (this.handleUI(frame.ui)) return;
    const intent: InputIntent = {
      moveX: frame.moveX, aimX: frame.aimX, aimY: frame.aimY,
      jump: frame.presses.includes('jump'), attack: frame.presses.includes('attack'),
      interact: frame.presses.includes('interact'),
    };
    if (this.portals.update(intent.interact)) return;
    if (frame.presses.includes('eat')) this.eat();
    if (frame.presses.includes('blast')) this.fireBlaster();

    // attack swing
    if (this.player.applyIntent(intent, time)) {
      audio.sfx('attack');
      // Keep the blade facing a nearby gate or boss. Otherwise a tap can
      // reach an enemy overhead or below when a forward swing would miss.
      if (frame.assistAim && !intent.aimY && !this.boss?.awake && this.portals.actionHint() !== 'Sword') {
        intent.aimY = assistedSwordAim(this.player, this.monsters);
      }
      this.createSlash(intent);
    }

    if (this.crossing?.update(this.player, time, intent.moveX)) {
      this.poof(this.player.x, this.player.y, this.accentColor);
    }

    // A cleared arena can sit below a cliff taller than a single jump.
    // On revisits the rocket serves either end. A live boss still requires
    // a successful shard claim, including after a failed save.
    if (this.clearedOnArrival) {
      if (this.player.x >= this.arenaX && this.rocketX === LANDING_X) {
        this.relocateRocket(this.arenaX + 3 * TILE);
        this.player.protectUntil(time + 2500);
      } else if (this.player.x <= LANDING_X + 60 && this.rocketX !== LANDING_X) {
        this.relocateRocket(LANDING_X);
      }
    }
    const nearRocket = Math.abs(this.player.x - this.rocketX) < 60;
    this.rocketHint.setVisible(nearRocket && !this.registry.get('ss-touch-controls'));
    if (intent.interact && nearRocket) {
      state.save.currentPlanet = '';
      state.touch();
      state.flush();
      this.scene.stop('HUD');
      this.scene.start('StarMap');
      return;
    }

    this.monsters.children.iterate((m) => {
      (m as Monster).act(time, this.player, this.ground);
      return true;
    });

    if (this.boss?.active) {
      if (!this.boss.awake && this.player.x > this.arenaX) {
        this.boss.wake(time);
        this.game.events.emit('ss-signal', null);
        if (this.boss.duel) this.clearShots();
        audio.sfx('boss');
        audio.music(BOSS_TRACK[this.planetId] ?? 'boss-rumble'); // battle music kicks in
        this.game.events.emit('ss-boss', { name: this.def.boss.name, hp: this.boss.hp, max: this.boss.maxHp });
        if (!this.boss.duel) this.banner(`${this.def.boss.name}!!`, 0xff6666);
        this.sealArena();
      }
      this.boss.act(time, this.player);
    }

    const atCrossing = this.crossing?.nearby(this.player.x) && this.player.body?.blocked.down;
    publishHint(this, this.boss?.duel?.hint ??
      (nearRocket ? 'Fly' : atCrossing ? 'Jump' : this.portals.actionHint()));

    // sweep any debris/rocks that missed the ground collider and fell out of the
    // world — plus horizontal debris that has flown clear off the sides.
    // Snapshot first — destroying an object mid-iterate would corrupt the
    // group's cached-length iteration and crash the game loop (same footgun as
    // scanSlashHits); this runs every frame with constantly-moving debris.
    const worldW = this.physics.world.bounds.width;
    const sweep = (g: Phaser.Physics.Arcade.Group) => {
      for (const o of g.getChildren().slice()) {
        const obj = o as Phaser.GameObjects.Sprite;
        if (!obj.active) continue;
        if (obj.y > H + 100 || obj.x < -100 || obj.x > worldW + 100) obj.destroy();
      }
    };
    sweep(this.debris);
    sweep(this.bossRocks);
    sweep(this.bolts);
  }
}
