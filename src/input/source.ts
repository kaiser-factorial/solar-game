import type { Action, InputFrame, InputSource, UICommand } from '../contracts/game';

export type Direction = 'left' | 'right' | 'up' | 'down';
export type Control = Direction | Action | UICommand;

const bindings: Partial<Record<string, Control>> = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  Space: 'jump', KeyX: 'attack', KeyJ: 'attack', KeyE: 'interact',
  KeyB: 'blast', KeyF: 'eat', KeyI: 'inventory', KeyL: 'journal',
  Escape: 'pause', KeyM: 'toggleSound',
};

type Pointer = { target: HTMLElement; control: Control };
type Press = { control: Action | UICommand; pointer?: Pointer };
export const activatesOnRelease = (control: Control) =>
  control === 'inventory' || control === 'journal' || control === 'pause' || control === 'interact';

/** One visit's input. Sampling consumes edges, while held directions persist. */
export class VisitInput implements InputSource {
  private readonly keys = new Map<string, Control>();
  private readonly pointers = new Map<number, Pointer>();
  private readonly taps = new Set<Control>();
  private queue: Press[] = [];
  private lastTick?: number;
  private active = false;
  private destroyed = false;

  constructor(private readonly onDestroy: () => void) {}

  activate(): void {
    if (this.active || this.destroyed) return;
    this.active = true;
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('keyup', this.keyUp);
    window.addEventListener('pointerup', this.pointerUp, true);
    window.addEventListener('pointercancel', this.pointerCancel, true);
    window.addEventListener('blur', this.blur);
    document.addEventListener('visibilitychange', this.visibility);
    window.screen.orientation?.addEventListener('change', this.rotate);
    window.addEventListener('orientationchange', this.rotate);
  }

  suspend(): void {
    if (!this.active) return;
    this.active = false;
    window.removeEventListener('keydown', this.keyDown);
    window.removeEventListener('keyup', this.keyUp);
    window.removeEventListener('pointerup', this.pointerUp, true);
    window.removeEventListener('pointercancel', this.pointerCancel, true);
    window.removeEventListener('blur', this.blur);
    document.removeEventListener('visibilitychange', this.visibility);
    window.screen.orientation?.removeEventListener('change', this.rotate);
    window.removeEventListener('orientationchange', this.rotate);
    this.reset('scene');
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.suspend();
    this.onDestroy();
  }

  private blur = () => this.reset('blur');
  private rotate = () => this.reset('rotate');
  private visibility = () => { if (document.hidden) this.blur(); };

  private keyDown = (event: KeyboardEvent) => {
    const control = bindings[event.code];
    if (!control || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
    const target = event.target;
    if (target instanceof HTMLElement &&
        (target.isContentEditable || target.closest('input, textarea, select, [role="textbox"], [role="dialog"]'))) return;
    if (event.code === 'Space' && target instanceof HTMLElement && target.closest('button, a[href]')) return;
    event.preventDefault();
    if (event.repeat || this.keys.has(event.code)) return;
    this.keys.set(event.code, control);
    // Up/W both aim and jump. Touch has a dedicated jump button.
    this.enqueue(control === 'up' ? 'jump' : control);
  };

  private keyUp = (event: KeyboardEvent) => { this.keys.delete(event.code); };

  /** An assistive click has no pointer to hold. Apply its direction for one tick. */
  tap(control: Control): void {
    if (!this.active) return;
    this.taps.add(control);
    this.enqueue(control);
  }

  pressPointer(id: number, control: Control, target: HTMLElement): void {
    if (!this.active || this.pointers.has(id)) return;
    const pointer = { target, control };
    this.pointers.set(id, pointer);
    target.dataset.pressed = 'true';
    target.addEventListener('lostpointercapture', this.pointerCancel);
    // Window up/cancel also covers browsers where native capture is unavailable.
    try { target.setPointerCapture(id); } catch { /* pointer already released */ }
    // Keep the pressed button mounted through pointerup. Switching scenes
    // on pointerdown can send the same tap to a planet under the Fly button.
    if (!activatesOnRelease(control)) this.enqueue(control, pointer);
  }

  private pointerUp = (event: PointerEvent) => this.release(event.pointerId, false);
  private pointerCancel = (event: PointerEvent) => this.release(event.pointerId, true);

  private release(id: number, cancel: boolean): void {
    const pointer = this.pointers.get(id);
    if (!pointer) return;
    if (cancel) this.queue = this.queue.filter(press => press.pointer !== pointer);
    else if (activatesOnRelease(pointer.control)) this.enqueue(pointer.control);
    this.pointers.delete(id);
    const { target } = pointer;
    if (![...this.pointers.values()].some(other => other.target === target)) {
      delete target.dataset.pressed;
      target.removeEventListener('lostpointercapture', this.pointerCancel);
    }
    if (target.hasPointerCapture?.(id)) target.releasePointerCapture(id);
  }

  private enqueue(control: Control, pointer?: Pointer): void {
    if (control === 'up' || control === 'down' || control === 'left' || control === 'right') return;
    this.queue.push({ control, pointer });
  }

  reset(_reason: Parameters<InputSource['reset']>[0]): void {
    this.keys.clear();
    this.taps.clear();
    this.queue = [];
    for (const id of this.pointers.keys()) this.release(id, true);
  }

  sample(tick: number): InputFrame {
    const tappedAttack = this.taps.has('attack');
    const held = new Set(this.keys.values());
    for (const { control } of this.pointers.values()) held.add(control);
    if (tick !== this.lastTick) {
      for (const control of this.taps) held.add(control);
      this.taps.clear();
    }
    const moveX = Number(held.has('right')) - Number(held.has('left'));
    const aimY = Number(held.has('down')) - Number(held.has('up'));
    const presses: Action[] = [];
    const ui: UICommand[] = [];
    let assistAim = false;
    if (tick !== this.lastTick) {
      this.lastTick = tick;
      for (const { control, pointer } of this.queue) {
        if (control === 'attack' && !aimY && (pointer || tappedAttack)) assistAim = true;
        switch (control) {
          case 'inventory': case 'journal': case 'toggleSound': case 'pause':
            ui.push(control);
            break;
          default:
            presses.push(control);
        }
      }
      this.queue = [];
    }
    return { moveX, aimX: moveX, aimY, presses, ui, ...(assistAim && { assistAim }) };
  }
}
