import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type Phaser from 'phaser';
import { getHint } from '../input/hints';
import { getActiveInput } from '../input/manager';
import { opensDialog, type Control } from '../input/source';
import { state } from '../systems/save';
import './TouchControls.css';

const coarse = '(any-pointer: coarse)';
function hasTouch() {
  return navigator.maxTouchPoints > 0 || window.matchMedia(coarse).matches;
}
function subscribeTouch(notify: () => void) {
  const media = window.matchMedia(coarse);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}
const onProgress = (notify: () => void) => state.onChange(notify);
const hasBlaster = () => state.hasBlaster();

// Small two-tone silhouettes stay distinct even without the button colors.
const arrow = 'M9 3h6v4h4v4h3v4h-7v6H9v-6H2v-4h3V7h4Z';
const buttons: Record<Control, [label: string, shape: string]> = {
  left: ['Move left', arrow],
  right: ['Move right', arrow],
  up: ['Aim up', arrow],
  down: ['Aim down', arrow],
  jump: ['Jump', 'M10 2h4v3h3v3h3v4h-6v5h-4v-5H4V8h3V5h3ZM4 19h16v3H4Z'],
  attack: ['Attack', 'M16 2h6v6l-9 9-6-6Zm-12 8 10 10-2 2-4-4-4 4-2-2 4-4-4-4Z'],
  interact: ['Interact', 'M4 2h14v6h-3V5H7v14h8v-3h3v6H4Zm12 6 6 4-6 4v-2H9v-4h7Z'],
  eat: ['Eat', 'M12 6V3h6v3h-4v2h4v2h3v7h-2v3h-3v2H8v-2H5v-3H3v-7h3V8h4V6ZM4 2h5v2h2v3H6V5H4Z'],
  blast: ['Blast', 'M2 6h3V4h7v2h5v2h5v4h-5v2h-5v4H9v-4H7v7H2v-5h2v-3H2Z'],
  inventory: ['Inventory', 'M8 2h8v3h3v3h2v13H3V8h2V5h3Zm2 2v2h4V4ZM6 11v2h12v-2Zm0 5v2h12v-2Z'],
  journal: ['Journal', 'M2 4h8v2h4V4h8v16h-8v2h-4v-2H2Zm3 3v10h5V7Zm9 0v10h5V7Z'],
  toggleSound: ['Toggle sound', 'M2 9h5l6-6v18l-6-6H2Zm14-2h2v10h-2Zm4-3h2v16h-2Z'],
  pause: ['Pause', 'M5 4h5v16H5Zm9 0h5v16h-5Z'],
};

interface Props {
  game: Phaser.Game;
  place: 'planet' | 'room';
  disabled?: boolean;
}

/** This layer uses viewport pixels, independent of Phaser's FIT transform. */
export function TouchControls({ game, place, disabled = false }: Props) {
  const touch = useSyncExternalStore(subscribeTouch, hasTouch);
  const subscribeHint = useCallback((notify: () => void) => {
    game.events.on('ss-action-hint', notify);
    return () => { game.events.off('ss-action-hint', notify); };
  }, [game]);
  const hint = useSyncExternalStore(subscribeHint, () =>
    getHint(game.scene.getScene(place === 'room' ? 'SecretRoom' : 'Planet')));
  const equipped = useSyncExternalStore(onProgress, hasBlaster);
  useEffect(() => {
    if (disabled) getActiveInput(game)?.reset('menu');
  }, [game, disabled]);
  if (!touch || disabled) return null;

  function button(control: Control) {
    const [label, shape] = buttons[control];
    const target = hint === 'Jump' ? 'jump' : hint === 'Sword' ? 'attack' : hint === 'Blast' ? 'blast' : 'interact';
    const caption = target === control && hint ? hint : undefined;
    return (
      <button
        type="button"
        aria-label={label}
        aria-description={caption}
        data-control={control}
        data-hint={caption}
        onContextMenu={(event) => event.preventDefault()}
        onTouchEnd={(event) => {
          // A delayed compatibility click could land on the newly opened dialog.
          if (opensDialog(control) && event.cancelable) event.preventDefault();
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          getActiveInput(game)?.pressPointer(event.pointerId, control, event.currentTarget);
        }}
        onClick={(event) => {
          // Physical pointers already use the down/up handlers. Keyboard
          // and assistive clicks have no pointer sequence.
          if (event.detail === 0) getActiveInput(game)?.tap(control);
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={shape} fill="currentColor" fillRule="evenodd" />
        </svg>
        {caption && <span aria-hidden="true">{caption}</span>}
      </button>
    );
  }

  return createPortal(
    <div data-touch-controls="" role="group" aria-label="Scout controls">
      <div className="ss-pad">
        {button('up')}{button('left')}{button('right')}{button('down')}
      </div>
      <div className="ss-actions">
        <div>{button('eat')}{equipped && button('blast')}{button('interact')}</div>
        <div>{button('attack')}{button('jump')}</div>
      </div>
      <div className="ss-tools">
        {button('inventory')}{button('journal')}{button('toggleSound')}{button('pause')}
      </div>
    </div>,
    document.body
  );
}
