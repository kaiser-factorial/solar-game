import { useEffect, useState } from 'react';

// A laptop can have a touch screen and still be used primarily with a mouse.
// Prefer the primary pointer until someone actually touches the game.
export function useTouchLayout() {
  const [media] = useState(() => window.matchMedia('(pointer: coarse)'));
  const [touch, setTouch] = useState(() => media.matches ||
    (navigator.maxTouchPoints > 0 && !window.matchMedia('(pointer: fine)').matches));
  useEffect(() => {
    const pointer = (event: PointerEvent) => {
      if (event.pointerType === 'touch') setTouch(true);
      else if (event.pointerType === 'mouse' && !media.matches) setTouch(false);
    };
    const changed = () => setTouch(media.matches);
    media.addEventListener('change', changed);
    window.addEventListener('pointerdown', pointer, true);
    return () => {
      media.removeEventListener('change', changed);
      window.removeEventListener('pointerdown', pointer, true);
    };
  }, [media]);
  return touch;
}
