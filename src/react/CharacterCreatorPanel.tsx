import { useEffect, useSyncExternalStore } from 'react';
import type Phaser from 'phaser';
import { Icon, Button } from 'puxel';
import type { Character } from '../systems/save';
import { getCreatorSnapshot, subscribeScene } from './sceneStore';

const SLOTS: (keyof Character)[] = ['skin', 'hair', 'suit', 'visor', 'accessory', 'pattern'];
const SLOT_LABELS: Record<keyof Character, string> = {
  skin: 'Skin',
  hair: 'Hair',
  suit: 'Suit',
  visor: 'Visor',
  accessory: 'Accessory',
  pattern: 'Pattern',
};

/**
 * Chrome for the character creator — Phaser owns only the live sprite
 * preview (necessarily canvas-rendered); this panel is the interactive UI,
 * mirroring the Settings dialog's split. Phaser is the source of truth for
 * `ch` (it also has to regenerate the preview texture), so this just emits
 * intents and re-renders from the 'ss-creator-sync' echo — same one-way
 * data flow as the rest of the Phaser<->React bridge in this app.
 */
export function CharacterCreatorPanel({ game }: { game: Phaser.Game }) {
  const sync = useSyncExternalStore(subscribeScene, () => getCreatorSnapshot(game));

  // A rotation can refresh Phaser's bounds while the portrait preview is
  // raised. Restore hit testing for the next scene once that CSS is gone.
  useEffect(() => () => {
    if (game.scale?.canvasBounds) game.scale.updateBounds();
  }, [game]);

  if (!sync) return null;
  const { ch, names } = sync;

  return (
    <div className="ss-creator">
      <div className="ss-choices">
        {SLOTS.map((slot) => (
          <div className="ss-choice" key={slot}>
            <span className="ss-slot">{SLOT_LABELS[slot]}</span>
            <Button
              icon
              size="sm"
              aria-label={`Previous ${SLOT_LABELS[slot]}`}
              onClick={() => game.events.emit('ss-creator-cycle', { slot, dir: -1 })}
            >
              <Icon name="angle-left" />
            </Button>
            <span className="ss-option" aria-live="polite">
              {names[slot]?.[ch[slot]] ?? ''}
            </span>
            <Button
              icon
              size="sm"
              aria-label={`Next ${SLOT_LABELS[slot]}`}
              onClick={() => game.events.emit('ss-creator-cycle', { slot, dir: 1 })}
            >
              <Icon name="angle-right" />
            </Button>
          </div>
        ))}
      </div>
      <div className="ss-launch">
        {/* Keep the dice secondary to the launch action. */}
        <Button variant="ghost" size="sm" onClick={() => game.events.emit('ss-creator-randomize')}>
          🎲 Randomize
        </Button>
        <Button variant="primary" size="lg" pixel onClick={() => game.events.emit('ss-creator-done')}>
          🚀 BLAST OFF!
        </Button>
      </div>
    </div>
  );
}
