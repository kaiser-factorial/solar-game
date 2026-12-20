import Phaser from 'phaser';
import type { Boss } from './Boss';
import type { EarlyBossFight, Encounter } from './EarlyBossFight';
import { txt } from '../systems/ui';

const ink = 0x17112f;
const mint = 0x72ffdc;
const gold = 0xffda61;
const ivory = 0xfff9df;
const danger = 0xff5c48;

// Authored at 1:1 in world pixels. A cut stem and a large blossom give
// distinct silhouettes even on muted phones or in grayscale.
function growTextures(scene: Phaser.Scene) {
  if (scene.textures.exists('warden-knot')) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  for (const id of ['warden-knot', 'cut-stem', 'warden-bloom']) {
    g.clear();
    g.fillStyle(ink).fillRect(24, 30, 12, 30);
    g.fillStyle(0x86c53f).fillRect(27, 30, 5, 30);
    g.fillStyle(ink).fillTriangle(30, 53, 5, 38, 22, 38).fillTriangle(30, 55, 54, 42, 39, 40);
    g.fillStyle(0xc8f051).fillTriangle(27, 48, 13, 41, 21, 41).fillTriangle(33, 50, 47, 44, 40, 43);
    if (id === 'warden-knot') {
      g.fillStyle(ink).fillCircle(30, 28, 24);
      g.fillStyle(0x936135).fillCircle(30, 28, 20);
      g.lineStyle(6, gold).strokeCircle(30, 28, 15);
      g.lineStyle(14, ink).lineBetween(13, 46, 47, 10);
      g.lineStyle(6, ivory).lineBetween(14, 45, 46, 11);
    } else if (id === 'warden-bloom') {
      for (const r of [13, 9]) {
        for (let i = 0; i < 6; i++) {
          const angle = i * Math.PI / 3;
          g.fillStyle(r === 13 ? ink : 0xffa9ef).fillCircle(30 + Math.cos(angle) * 16, 29 + Math.sin(angle) * 16, r);
        }
      }
      g.fillStyle(ink).fillCircle(30, 29, 14);
      g.fillStyle(gold).fillCircle(30, 29, 10);
      g.fillStyle(ivory).fillRect(24, 23, 7, 7);
    } else {
      g.fillStyle(ivory).fillRect(24, 30, 12, 5);
    }
    g.generateTexture(id, 60, 60);
  }
  g.destroy();
}

export class DuelArt {
  private marks: Phaser.GameObjects.Graphics;
  private cue: Phaser.GameObjects.Text;
  private timer: Phaser.GameObjects.Graphics;

  constructor(private boss: Boss) {
    growTextures(boss.scene);
    this.marks = boss.scene.add.graphics().setDepth(5);
    this.timer = boss.scene.add.graphics().setDepth(11).setScrollFactor(0);
    this.cue = txt(boss.scene, 480, 130, '', 25).setFontStyle('bold')
      .setDepth(12).setScrollFactor(0).setBackgroundColor('#14112f')
      .setPadding(13, 5).setVisible(false);
  }

  burst(x: number, y: number) {
    const burst = this.boss.scene.add.graphics({x, y}).setDepth(6);
    for (let i = 0; i < 12; i++) {
      burst.fillStyle(ink).fillTriangle(-8, -35, 8, -35, 0, -110);
      burst.fillStyle(danger).fillTriangle(-5, -38, 5, -38, 0, -96);
      burst.rotateCanvas(Math.PI / 6);
    }
    this.boss.scene.tweens.add({ targets: burst, alpha: 0, duration: 350, onComplete: () => burst.destroy() });
  }

  draw(kind: Encounter, phase: EarlyBossFight['phase'], dir: number, pod: Phaser.GameObjects.Image | undefined,
    time: number, progress: number) {
    const g = this.marks.clear();
    const body = this.boss.body as Phaser.Physics.Arcade.Body;
    const { x } = body.center;
    const { y } = this.boss;
    const floor = body.bottom;
    const moon = kind === 'lunar-charge';
    const beat = Math.sin(time / 140);
    const open = phase === 'open';
    const text = open ? (moon ? 'Get close and swing!' : 'Strike the flower!')
      : phase === 'recover' ? 'Get ready…'
      : phase === 'ready' ? (moon ? 'Watch the arrows!' : 'Watch the vine!')
      : moon ? 'Jump over the charge!'
      : phase === 'warn' ? 'A knot is growing!'
      : phase === 'return' ? 'Vine cut!' : 'Face the knot and cut!';
    if (this.cue.text !== text) this.cue.setText(text).setVisible(true).setColor(open ? '#72ffdc' : '#ffdf75');
    this.timer.clear();
    if (open || phase === 'seed' || phase === 'warn') {
      const w = this.cue.width;
      this.timer.fillStyle(ink).fillRect(480 - w / 2, 147, w, 8);
      this.timer.fillStyle(open ? mint : phase === 'seed' && progress > 0.7 ? danger : gold)
        .fillRect(482 - w / 2, 148, (w - 4) * (1 - progress), 5);
    }

    if (open) {
      // An exposed fissure and orbiting stars replace the dark guard.
      const cy = floor - 32;
      g.fillStyle(ink).fillCircle(x, cy, 22);
      g.lineStyle(4, mint).strokeCircle(x, cy, 21 + beat);
      g.lineStyle(5, ivory).beginPath().moveTo(x + 6, cy - 14).lineTo(x - 5, cy)
        .lineTo(x + 4, cy).lineTo(x - 6, cy + 14).strokePath();
      for (let i = 0; i < 3; i++) {
        const a = time / 310 + i * Math.PI * 2 / 3;
        const sx = x + Math.cos(a) * 44, sy = y - 69 + Math.sin(a) * 10;
        g.fillStyle(ink).fillRect(sx - 11, sy - 5, 22, 10).fillRect(sx - 5, sy - 11, 10, 22);
        g.fillStyle(gold).fillRect(sx - 9, sy - 3, 18, 6).fillRect(sx - 3, sy - 9, 6, 18);
      }
    } else if (phase !== 'recover') {
      // A shield covers the belly. It is deliberately separate from the
      // physics sprite so the animation cannot push its feet into the floor.
      const cy = floor - 34;
      for (const r of [27, 23, 18]) {
        g.fillStyle(r === 27 ? ink : r === 23 ? (moon ? 0xc6d5f8 : 0xc2ef68) : 0x362f50);
        g.fillRect(x - r, cy - r, r * 2, r).fillTriangle(x - r, cy, x + r, cy, x, cy + r);
      }
      g.fillStyle(ivory).fillRect(x - 8, cy - 8, 16, 11);
      g.lineStyle(3, ivory).strokeCircle(x, cy - 10, 5);
    }

    if (moon && (phase === 'warn' || phase === 'rush' || (phase === 'ready' && progress > 0.65))) {
      for (let i = 0; i < 3; i++) {
        const cx = x + dir * (90 + i * 51 + beat * 5), cy = floor - 22;
        for (const width of [14, 7]) {
          g.lineStyle(width, width === 14 ? ink : phase === 'rush' ? danger : gold)
            .beginPath().moveTo(cx - dir * 8, cy - 14).lineTo(cx + dir * 8, cy)
            .lineTo(cx - dir * 8, cy + 14).strokePath();
        }
      }
    }
    if (!moon && pod) {
      if (!open) {
        const end = Phaser.Math.Linear(pod.x, x, phase === 'return' ? progress : 0);
        for (const width of [16, 9]) {
          g.lineStyle(width, width === 16 ? ink : 0x70b341).beginPath().moveTo(x, floor - 10);
          for (let i = 1; i <= 24; i++) {
            g.lineTo(Phaser.Math.Linear(x, end, i / 24), floor - 12 + 4 * Math.sin(time / 190 + i * 0.8));
          }
          g.strokePath();
        }
        for (let i = 0; i < 3; i++) {
          const pulse = Phaser.Math.Linear(end, x, (time / 1250 + i / 3) % 1);
          g.fillStyle(gold).fillCircle(pulse, floor - 13, 4);
        }
      }
      if (phase !== 'return') {
        const ty = pod.y - 46 + beat * 5;
        g.fillStyle(ink).fillTriangle(pod.x - 15, ty - 9, pod.x + 15, ty - 9, pod.x, ty + 9);
        g.fillStyle(open ? mint : gold).fillTriangle(pod.x - 10, ty - 6, pod.x + 10, ty - 6, pod.x, ty + 5);
      }
    }
  }

  destroy() {
    this.marks.destroy();
    this.timer.destroy();
    this.cue.destroy();
  }
}
