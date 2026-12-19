import Phaser from 'phaser';
import type { InputSource } from '../contracts/game';
import { VisitInput } from './source';
import type { ControlScheme } from './types';
import { KeyboardControls } from './keyboard';

/**
 * Phase 2 registers mouse/face/hand schemes here, selected via
 * state.save.settings.controls. The MVP always returns keyboard —
 * webcam schemes must fall back here automatically when tracking drops.
 */
export function createControls(scene: Phaser.Scene): ControlScheme {
  return new KeyboardControls(scene);
}

const active = new WeakMap<Phaser.Game, VisitInput>();

export function getActiveInput(game: Phaser.Game): VisitInput | undefined {
  return active.get(game);
}

/** Construct only when the scene takes control. A sleeping parent keeps its adapter. */
export function createInputSource(scene: Phaser.Scene): InputSource {
  const { game, events } = scene;
  const activate = () => {
    const previous = active.get(game);
    if (previous === input) return;
    previous?.suspend();
    active.set(game, input);
    input.activate();
  };
  const suspend = () => {
    if (active.get(game) === input) active.delete(game);
    input.suspend();
  };
  const destroy = () => input.destroy();
  const input = new VisitInput(() => {
    if (active.get(game) === input) active.delete(game);
    events.off('sleep', suspend);
    events.off('pause', suspend);
    events.off('wake', activate);
    events.off('resume', activate);
    events.off('shutdown', destroy);
    events.off('destroy', destroy);
  });
  events.on('sleep', suspend);
  events.on('pause', suspend);
  events.on('wake', activate);
  events.on('resume', activate);
  events.once('shutdown', destroy);
  events.once('destroy', destroy);
  activate();
  return input;
}
