import { useLayoutEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type Phaser from 'phaser';
import { THEMES, useTheme } from 'puxel';
import { practicing } from '../systems/levelCode';
import { state } from '../systems/save';
import { audio } from '../systems/audio';
import { signOutUser } from '../lib/supabase';
import { isSettingsOpen, setSettingsOpen, subscribeSettings } from './settingsStore';
import './SettingsPanel.css';

const controls = [
  ['Move', '← → / A D', 'Left/right'],
  ['Jump', 'Space', 'Big ↑'],
  ['Swing', 'X or J', 'Sword'],
  ['Aim sword', '↑ ↓ / W S', 'Automatic'],
  ['Use', 'E', 'Door'],
  ['Eat', 'F', 'Apple'],
  ['Blast', 'B', 'Blaster'],
  ['Bag', 'I', 'Pause → Bag'],
  ['Journal', 'L', 'Pause → Journal'],
  ['Pause', 'Esc', 'Pause'],
  ['Sound', 'M', 'Pause → Menu'],
];

function PlayGuide() {
  return <section className="scout-guide" aria-labelledby="guide-title">
    <h3 id="guide-title">How to play</h3>
    <p>On a phone or tablet, turn sideways. Hold left or right and tap Jump or Sword. Your sword aims up or down at nearby enemies when a forward swing would miss.</p>
    <table aria-labelledby="guide-title">
      <thead><tr><th>Action</th><th>Keyboard</th><th>Touch</th></tr></thead>
      <tbody>{controls.map(([action, keys, touch]) =>
        <tr key={action}><th scope="row">{action}</th><td><kbd>{keys}</kbd></td><td>{touch}</td></tr>
      )}</tbody>
    </table>
    <p>The door button lights up with Fly, Enter or Exit. Tap it or press E.</p>
    <p>↑ and W also jump on a keyboard. Find the Spaceblaster on Jupiter to unlock Blast.</p>
  </section>;
}

function ThemePicker() {
  const { theme, setTheme } = useTheme();
  const [temporary, setTemporary] = useState(false);
  return <section aria-labelledby="theme-title">
    <h3 id="theme-title">Theme</h3>
    <div className="scout-themes" role="group" aria-labelledby="theme-title">
      {THEMES.map(name =>
        <button key={name} type="button" aria-pressed={theme === name}
          onClick={() => {
            // Puxel updates its context before writing the device preference.
            try { setTheme(name); setTemporary(false); }
            catch { setTemporary(true); }
          }}>
          <span className="scout-swatch" aria-hidden="true">
            {[1, 2, 3, 4].map(n => <i key={n} style={{ background: `var(--px-theme-swatch-${name}-${n})` }} />)}
          </span>
          {name}
        </button>
      )}
    </div>
    {temporary && <p role="status">This look will last until you reload.</p>}
  </section>;
}

function SettingsDialog({ game }: { game: Phaser.Game }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [, refresh] = useReducer(n => n + 1, 0);
  const [switching, setSwitching] = useState(false);

  useLayoutEffect(() => {
    const el = dialog.current!;
    const unsubscribe = state.onChange(refresh);
    el.showModal();
    return () => {
      unsubscribe();
      el.close();
    };
  }, []);

  async function switchPlayer() {
    setSwitching(true);
    if (practicing()) state.loadLocal();
    else if (state.authed) await signOutUser();
    setSettingsOpen(false);
    game.scene.getScenes(true).forEach(scene => {
      if (scene.scene.key !== 'Boot') game.scene.stop(scene.scene.key);
    });
    game.scene.start('SignIn');
  }

  return createPortal(<div className="field-book">
    <dialog className="scout-settings" aria-labelledby="settings-title" ref={dialog}
      onKeyDown={event => event.stopPropagation()}
      onCancel={event => {
        event.preventDefault();
        if (!switching) setSettingsOpen(false);
      }}>
      <header>
        <h2 id="settings-title">Settings</h2>
        <button type="button" disabled={switching} onClick={() => setSettingsOpen(false)}>Close</button>
      </header>
      <div className="fb-content scout-settings-content" tabIndex={0} role="region" aria-label="Settings and controls">
        <div className="scout-preferences">
          <section className="scout-player">
            <h3>{state.playerName}</h3>
            <p role="status">{state.status}</p>
          </section>
          <button type="button" className="scout-switch" disabled={switching} onClick={switchPlayer}>
            {switching ? 'Switching…' : practicing() ? 'End practice' : state.authed ? 'Sign out' : 'Switch player'}
          </button>
          <button type="button" role="switch" aria-label="Sound" aria-checked={audio.enabled}
            className="scout-sound" disabled={switching} onClick={() => audio.toggle()}>
            Sound <span>{audio.enabled ? 'On' : 'Off'}</span>
          </button>
          <ThemePicker />
        </div>
        <PlayGuide />
      </div>
    </dialog>
  </div>, document.body);
}

export function SettingsPanel({ game }: { game: Phaser.Game }) {
  const open = useSyncExternalStore(subscribeSettings, isSettingsOpen);
  return open ? <SettingsDialog game={game} /> : null;
}
