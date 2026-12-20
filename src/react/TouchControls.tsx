import { useCallback, useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type Phaser from 'phaser';
import { getHint } from '../input/hints';
import { getActiveInput } from '../input/manager';
import { activatesOnRelease, type Control } from '../input/source';
import { state } from '../systems/save';
import './TouchControls.css';

const onProgress = (notify: () => void) => state.onChange(notify);
const hasBlaster = () => state.hasBlaster();

// Small two-tone silhouettes stay distinct even without the button colors.
const arrow = 'M9 3h6v4h4v4h3v4h-7v6H9v-6H2v-4h3V7h4Z';
const rocket = 'M10 1h4v2h2v3h2v6h2v3h2v5h-4v-3H6v3H2v-5h2v-3h2V6h2V3h2ZM10 6v4h4V6ZM9 19h6v3h-2v2h-2v-2H9Z';
type TouchControl = Exclude<Control, 'up' | 'down' | 'inventory' | 'journal' | 'toggleSound'>;
const buttons: Record<TouchControl, [label: string, shape: string]> = {
  left: ['Move left', arrow],
  right: ['Move right', arrow],
  jump: ['Jump', 'M10 2h4v3h3v3h3v4h-6v5h-4v-5H4V8h3V5h3ZM4 19h16v3H4Z'],
  attack: ['Attack', 'M16 2h6v6l-9 9-6-6Zm-12 8 10 10-2 2-4-4-4 4-2-2 4-4-4-4Z'],
  interact: ['Interact', 'M4 2h14v6h-3V5H7v14h8v-3h3v6H4Zm12 6 6 4-6 4v-2H9v-4h7Z'],
  eat: ['Eat', 'M12 6V3h6v3h-4v2h4v2h3v7h-2v3h-3v2H8v-2H5v-3H3v-7h3V8h4V6ZM4 2h5v2h2v3H6V5H4Z'],
  blast: ['Blast', 'M2 6h3V4h7v2h5v2h5v4h-5v2h-5v4H9v-4H7v7H2v-5h2v-3H2Z'],
  pause: ['Pause', 'M5 4h5v16H5Zm9 0h5v16h-5Z'],
};

interface Props {
  game: Phaser.Game;
  place: 'planet' | 'room';
  disabled?: boolean;
}

/** This layer uses viewport pixels, independent of Phaser's FIT transform. */
export function TouchControls({ game, place, disabled = false }: Props) {
  const subscribeHint = useCallback((notify: () => void) => {
    game.events.on('ss-action-hint', notify);
    return () => { game.events.off('ss-action-hint', notify); };
  }, [game]);
  const hint = useSyncExternalStore(subscribeHint, () =>
    getHint(game.scene.getScene(place === 'room' ? 'SecretRoom' : 'Planet')));
  const equipped = useSyncExternalStore(onProgress, hasBlaster);
  // Mirror the actual layout, including mouse/touch switches on hybrids.
  useLayoutEffect(() => {
    game.registry.set('ss-touch-controls', true);
    return () => { game.registry.remove('ss-touch-controls'); };
  }, [game]);
  useEffect(() => {
    if (disabled) getActiveInput(game)?.reset('menu');
  }, [game, disabled]);
  if (disabled) return null;

  function button(control: TouchControl) {
    const [label, shape] = buttons[control];
    const target = hint === 'Jump' ? 'jump' : hint === 'Sword' ? 'attack' : hint === 'Blast' ? 'blast' : 'interact';
    const caption = target === control && hint ? hint : undefined;
    const fly = caption === 'Fly';
    return (
      <button
        type="button"
        aria-label={fly ? 'Fly to star map' : label}
        aria-description={fly ? undefined : caption}
        data-control={control}
        data-hint={caption}
        onContextMenu={(event) => event.preventDefault()}
        onTouchEnd={(event) => {
          // A delayed compatibility click could land on the newly opened screen.
          if (activatesOnRelease(control) && event.cancelable) event.preventDefault();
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
          <path d={fly ? rocket : shape} fill="currentColor" fillRule="evenodd" />
        </svg>
        {caption && <span aria-hidden="true">{caption}</span>}
      </button>
    );
  }

  return createPortal(
    <div data-touch-controls="" role="group" aria-label="Scout controls">
      <div className="ss-pad">
        {button('left')}{button('right')}
      </div>
      <div className="ss-actions">
        <div>{button('eat')}{equipped && button('blast')}{button('interact')}</div>
        <div>{button('attack')}{button('jump')}</div>
      </div>
      <div className="ss-tools">
        {button('pause')}
      </div>
    </div>,
    document.body
  );
}
