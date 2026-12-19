import type Phaser from 'phaser';
import { mulberry32 } from '../systems/rng';
import { BALANCE } from '../systems/balance';
import type { RoomPlan } from './moon';

const INK = 0x0b1026;
const MINT = 0x72ffdf;
const GOLD = 0xffc262;
const WHITE = 0xfff8cc;
const TILE = BALANCE.tile;
type Pen = Phaser.GameObjects.Graphics;

/** One 240 × 135 pixel painting per chamber, scaled up at nearest neighbor.
 * Keep decoration on its own seeded stream, independent of pickup placement. */
function sky(g: Pen, vault: boolean): void {
  const rng = mulberry32(vault ? 31 : 19);
  const bands = vault
    ? [0x160f2d, 0x221539, 0x331d48, 0x4e254f, 0x793751, 0xa95058]
    : [0x090e27, 0x101c43, 0x142957, 0x183d66, 0x175676, 0x277b90];
  bands.forEach((color, i) => {
    g.fillStyle(color).fillRect(0, 19 * i, 240, 22);
    if (i > 0) {
      for (let x = 0; x < 240; x += 2) g.fillRect(x, 19 * i - Math.floor(rng() * 3), 2, 3);
    }
  });
  for (let i = 0; i < 160; i++) {
    const x = Math.floor(rng() * 240), y = Math.floor(rng() * 83);
    g.fillStyle(WHITE, 0.2 + rng() * 0.6).fillRect(x, y, 1, 1);
    if (i % 21 === 0) g.fillRect(x - 1, y, 3, 1).fillRect(x, y - 2, 1, 5);
  }

  // A crescent through an ice skylight or a solar eclipse in a brass orrery.
  const hue = vault ? GOLD : MINT;
  for (const radius of [37, 31, 26]) g.fillStyle(hue, 0.08).fillCircle(120, 53, radius);
  if (vault) {
    for (const radius of [29, 36, 54]) {
      g.lineStyle(1, 0xcf8b71, 0.45).strokeCircle(120, 53, radius);
      for (let n = 0; n < 12; n++) {
        const x = 120 + Math.round(radius * Math.cos(n * Math.PI / 6));
        const y = 53 + Math.round(radius * Math.sin(n * Math.PI / 6));
        g.fillStyle(GOLD, 0.6).fillRect(x - 1, y - 1, 2, 2);
      }
    }
    g.fillStyle(GOLD).fillCircle(120, 53, 22);
    g.fillStyle(0xfa7c50).fillCircle(120, 53, 21);
    g.fillStyle(0x200f32).fillCircle(120, 52, 20);
    g.lineStyle(1, GOLD, 0.7).lineBetween(80, 54, 160, 54);
    g.fillStyle(WHITE).fillRect(140, 51, 2, 7);
    for (const x of [13, 42, 186, 215]) {
      g.fillStyle(0x24162f).fillRect(x, 0, 12, 104);
      g.fillStyle(0x4f2949).fillRect(x + 2, 0, 6, 104);
      for (let y = 4; y < 104; y += 18) {
        g.fillStyle(0x29162e).fillRect(x - 2, y, 16, 6);
        g.fillStyle(0x974f52).fillRect(x - 2, y, 16, 1);
        g.fillStyle(GOLD).fillRect(x + 5, y + 2, 2, 2);
      }
    }
  } else {
    g.fillStyle(0x9ce9ef).fillCircle(120, 53, 20);
    g.fillStyle(0xe0fff6).fillCircle(122, 51, 18);
    g.fillStyle(0x1c3963).fillCircle(129, 46, 19);
    for (const [x, y, r] of [[106, 57, 2], [114, 65, 3], [123, 70, 1]]) {
      g.fillStyle(0x71c8db).fillCircle(x, y, r);
    }
    // Far peaks and the glacial lake below the walkway.
    for (let x = 0; x < 240; x += 6) {
      // Preserve an open sightline from the water to the lunar crescent.
      const ridge = Math.min(1, Math.abs(x - 120) / 57);
      g.fillStyle(0x124062).fillTriangle(x - 16, 91, x + 16, 91, x, 84 - 25 * rng() * ridge);
      g.fillStyle(0x0d2c51).fillTriangle(x - 12, 91, x + 6, 91, x, 87 - 17 * rng() * ridge);
    }
    g.fillStyle(0x1a5d7c).fillRect(0, 91, 240, 13);
    for (let i = 0; i < 74; i++) {
      const x = Math.floor(240 * rng());
      g.fillStyle(MINT, Math.abs(x - 120) < 18 ? 0.6 : 0.16)
        .fillRect(x, 91 + Math.floor(12 * rng()), 2 + Math.floor(7 * rng()), 1);
    }
  }

  for (let x = 0; x < 240; x += 5) {
    const depth = Math.floor(3 + rng() * 4 + 18 * ((x - 120) / 120) ** 4);
    g.fillStyle(INK).fillRect(x, 0, 5, depth);
    if (!vault) {
      g.fillStyle(0x18375d).fillTriangle(x, depth, x + 5, depth, x + 2, depth + Math.floor(rng() * depth));
    }
  }
  for (let x = 0; x < 240; x += 8) {
    const height = Math.floor(3 + rng() * 6 + 25 * ((x - 120) / 120) ** 4);
    if (vault) {
      g.fillStyle(0x361639).fillRect(x, 104 - height, 8, height);
      g.fillStyle(0xd8695b).fillRect(x + 1, 105 - height, 4, 1);
    } else {
      g.fillStyle(0x124368).fillTriangle(x, 104, x + 12, 104, x + 1, 104 - height);
      g.fillStyle(0x3179a1).fillTriangle(x, 104, x + 4, 104, x + 1, 104 - height);
    }
  }
}

function terrain(g: Pen, layout: RoomPlan, vault: boolean): void {
  const tile = TILE / 4;
  const hue = vault ? GOLD : MINT;
  const stone = vault ? 0x56324b : 0x254a71;
  for (const [left, row, count] of [[0, layout.floor, 30], ...layout.platforms]) {
    const x = left * tile, y = row * tile, w = count * tile;
    const height = row === layout.floor ? 135 - y : 5;
    g.fillStyle(INK).fillRect(x, y, w, height);
    g.fillStyle(stone).fillRect(x, y, w, 3);
    g.fillStyle(hue).fillRect(x, y, w, 1);
    for (let i = 0; i < count; i++) {
      const a = x + i * tile;
      g.fillStyle(WHITE).fillRect(a, y, 3, 1);
      g.fillStyle(INK).fillRect(a + 7, y + 1, 1, 2);
      if (row === layout.floor) {
        g.fillStyle(stone, 0.45).fillRect(a, y + 4, 7, 3 + i % 4);
        g.fillStyle(stone, 0.32).fillRect(a + 4, y + 12, 5, 2);
      } else if (vault) {
        g.fillStyle(0xac5561).fillRect(a + 1, y + 4, 6, 2);
        g.fillStyle(WHITE).fillRect(a + 3, y + 4, 2, 1);
      } else {
        const tip = y + 6 + (i * 3 + left) % 5;
        g.fillStyle(0x235392).fillTriangle(a, y + 4, a + 7, y + 4, a + 3, tip);
        g.fillStyle(0x44b9ce).fillTriangle(a, y + 4, a + 3, y + 4, a + 3, tip);
      }
    }
  }
}

export function paintRoom(scene: Phaser.Scene, id: string, plan: RoomPlan): void {
  const key = `room-art-${id}`;
  if (!scene.textures.exists(key)) {
    const g = scene.add.graphics();
    const vault = id === 'moon:vault';
    sky(g, vault);
    terrain(g, plan, vault);
    g.generateTexture(key, 240, 135);
    g.destroy();
  }
  scene.add.image(0, 0, key).setOrigin(0).setScale(4).setDepth(-5);

  if (plan.vents.length) {
    const spikes = scene.add.graphics();
    const y = plan.floor * TILE;
    for (const col of plan.vents) {
      const left = col * TILE;
      spikes.fillStyle(INK).fillRect(left - 4, y - 20, TILE + 8, 32);
      for (const x of [left, left + 16]) {
        spikes.fillStyle(0xff395b).fillRect(x, y - 4, 16, 8).fillRect(x + 3, y - 10, 10, 6);
        spikes.fillStyle(WHITE).fillRect(x + 6, y - 16, 4, 8);
      }
    }
  }

  // A few suspended glints make the still rock and distant sky feel separate.
  const hue = plan.vents.length ? GOLD : MINT;
  for (const [x, y] of [[197, 182], [332, 251], [593, 158], [655, 361], [855, 302]]) {
    const spark = scene.add.star(x, y, 4, 2, 6, hue).setDepth(-3);
    scene.tweens.add({ targets: spark, y: y - 24, alpha: 0.1, duration: 3 * x + 850, yoyo: true, repeat: -1 });
  }

  // The clear opening and framed arrow use the same silhouette in both rooms.
  const gate = scene.add.graphics({ x: plan.exit * TILE, y: plan.floor * TILE });
  gate.fillStyle(INK).fillRect(-36, -72, 72, 72).fillRect(-28, -84, 56, 12);
  gate.fillStyle(MINT).fillRect(-36, -72, 6, 72).fillRect(30, -72, 6, 72);
  gate.fillStyle(MINT).fillRect(-30, -80, 60, 8).fillRect(-24, -6, 48, 6);
  const arrow = scene.add.graphics({ x: gate.x, y: gate.y - 42 });
  arrow.fillStyle(MINT).fillTriangle(-16, 0, 16, 0, 0, -17).fillRect(-5, 0, 10, 14);
  scene.tweens.add({ targets: arrow, y: arrow.y - 6, yoyo: true, repeat: -1, duration: 600 });
}

// A 12 × 12 silhouette at 2×. The negative space distinguishes the prizes at phone scale.
const CRESCENT = [
  '....+++++...', '..+++.......', '.+++........', '.++.........',
  '+++......o..', '+++.....ooo.', '+++......o..', '.+++........',
  '.++++....+++', '..+++++++++.', '...+++++++..', '.....++.....',
];
const STAR = [
  '.....oo.....', '.....++.....', '....o++o....', '....++++....',
  '..o++++++o..', 'o++++oo++++o', 'o++++oo++++o', '..o++++++o..',
  '....++++....', '....o++o....', '.....++.....', '.....oo.....',
];

export function paintReward(scene: Phaser.Scene, id: string, x: number, y: number): Pen {
  const g = scene.add.graphics({ x, y }).setDepth(3);
  const vault = id === 'moon:vault';
  const color = vault ? GOLD : MINT;
  g.fillStyle(INK).fillCircle(0, 0, 17);
  g.lineStyle(2, color, 0.6).strokeCircle(0, 0, 18);
  (vault ? STAR : CRESCENT).forEach((row, j) => {
    [...row].forEach((pixel, i) => {
      if (pixel === '.') return;
      g.fillStyle(pixel === 'o' || j < 3 ? WHITE : color).fillRect(2 * i - 12, 2 * j - 12, 2, 2);
    });
  });
  return g;
}
