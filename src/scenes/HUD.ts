import Phaser from 'phaser';
import { state } from '../systems/save';
import { PLANETS, ITEMS, FOOD_HEALS } from '../content';
import { txt } from '../systems/ui';

export class HUDScene extends Phaser.Scene {
  private planetId = '';
  private row!: Phaser.GameObjects.Container;
  private bossBar!: Phaser.GameObjects.Container;
  private unsub: (() => void) | null = null;

  constructor() {
    super('HUD');
  }

  init(data: { planetId: string }): void {
    this.planetId = data.planetId;
  }

  create(): void {
    this.row = this.add.container(0, 36).setDepth(100);
    this.bossBar = this.add.container(0, 0).setDepth(100).setVisible(false);
    this.render();

    this.unsub = state.onChange(() => this.render());
    this.game.events.on('ss-boss', this.onBoss, this);

    // The control hint is the React <Kbd> overlay now (src/react/GameOverlay.tsx).

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsub?.();
      this.unsub = null;
      this.game.events.off('ss-boss', this.onBoss, this);
    });
  }

  // Hearts are the React <HealthBar> overlay (src/react/GameOverlay.tsx) — this
  // row leaves the top right free for touch controls.
  private render(): void {
    this.row.removeAll(true);
    const planet = PLANETS[this.planetId];
    if (planet) {
      const tId = planet.collectibles.treasure.id;
      const treasure = state.treasureCount(this.planetId);
      const food = Object.keys(FOOD_HEALS).reduce((n, id) => n + (state.save.inventory[id] ?? 0), 0);
      this.row.add(this.add.rectangle(106, 50, 198, 30, 0x14112f, 0.9));
      this.row.add(this.add.image(24, 50, 'gem').setTint(ITEMS[tId].accent).setScale(0.8));
      this.row.add(txt(this, 56, 50, `${treasure}/${planet.collectibles.treasure.count}`, 15).setOrigin(0, 0.5));
      this.row.add(this.add.image(124, 50, 'food').setScale(0.9));
      this.row.add(txt(this, 150, 50, `x${food}`, 15).setOrigin(0, 0.5));
    }
  }

  private onBoss(info: { name: string; hp: number; max: number } | null): void {
    this.bossBar.removeAll(true);
    if (!info) {
      this.bossBar.setVisible(false);
      return;
    }
    this.bossBar.setVisible(true);
    this.bossBar.add(txt(this, 480, 64, info.name, 21, '#fff2bf')
      .setBackgroundColor('#14112f').setFontStyle('bold').setPadding(12, 3));
    this.bossBar.add(this.add.rectangle(480, 88, 404, 16, 0x30122a));
    const w = Math.max(0, 400 * (info.hp / info.max));
    this.bossBar.add(this.add.rectangle(280 + w / 2, 88, w, 12, 0xff3355));
  }
}
