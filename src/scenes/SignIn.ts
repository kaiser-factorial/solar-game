import Phaser from 'phaser';
import { state, type Character } from '../systems/save';
import { exportGuest, GuestSelectionError, previewGuest } from '../systems/profiles';
import { configured, signInWithNamePin, signOutUser } from '../lib/supabase';
import { levelId, startPractice } from '../systems/levelCode';
import { PLANETS } from '../content';
import { sprinkleStars } from '../systems/ui';

const allowCodes = (import.meta.env.DEV || import.meta.env.MODE === 'playtest') && !configured();

// Keep the form outside Phaser's FIT transform so touch targets retain their CSS size.
const style = `
  #ss-lobby {
    position: fixed; inset: 0; z-index: 20; overflow: auto; overscroll-behavior: contain;
    display: flex; padding: max(12px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right))
      max(12px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
    color: #eaf2ff; text-align: center; font: 16px/1.35 "Courier New", monospace;
    background: radial-gradient(ellipse at 50% 95%, #28318370, transparent 70%);
    touch-action: pan-y;
  }
  #ss-lobby section { width: min(100%, 380px); margin: auto; }
  #ss-lobby h1 {
    margin: 0 0 10px; color: #ffe08a; font: bold clamp(28px, 7vh, 48px)/1 "Courier New", monospace;
    letter-spacing: .08em; text-shadow: 0 4px #603453;
  }
  #ss-lobby h2, #ss-lobby p { margin: 0; font: inherit; }
  #ss-lobby h2 { font-size: 20px; font-weight: bold; }
  #ss-lobby .ss-welcome-name { font-size: 28px; font-weight: bold; }
  #ss-lobby nav { display: grid; gap: 10px; }
  #ss-lobby button, #ss-lobby input {
    width: 100%; min-height: 48px; box-sizing: border-box; border-radius: 10px;
    padding: 8px 12px; font: bold 17px/1.2 "Courier New", monospace;
    overflow-wrap: anywhere; color: #eaf2ff; border: 2px solid #5166a3; background: #101530;
  }
  #ss-lobby input { text-align: center; }
  #ss-lobby button { cursor: pointer; touch-action: manipulation; }
  #ss-lobby button.primary { background: #1c3f7a; border-color: #7fd4ff; }
  #ss-lobby button:hover { background: #2a508c; }
  #ss-lobby :focus-visible { outline: 3px solid #ffe08a; outline-offset: 1px; }
  #ss-lobby .subtle { font-size: 14px; color: #b1c5f5; }
  #ss-lobby #ss-msg { color: #ffe08a; margin-top: 8px; }
  #ss-lobby #ss-files {
    color: #b1c5f5; border-color: transparent; background: none; font-size: 15px; text-decoration: underline;
  }
  #ss-lobby .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  @media (max-height: 460px) {
    #ss-lobby h1 { font-size: 26px; margin-bottom: 6px; }
    #ss-lobby nav { gap: 6px; }
    #ss-lobby .ss-welcome-name { font-size: 23px; }
  }
`;

export class SignInScene extends Phaser.Scene {
  private lobby!: HTMLElement;
  private actions!: HTMLElement;
  private pending = false;

  constructor() {
    super('SignIn');
  }

  create(data: { savedGuest?: string; unsaved?: { name: string; character: Character } } = {}): void {
    sprinkleStars(this);
    this.pending = false;
    const lobby = this.lobby = document.createElement('div');
    lobby.id = 'ss-lobby';
    lobby.innerHTML = `<style>${style}</style><section>
      <h1>MOON SHARD</h1>
      <div id="ss-display"></div>
      <nav id="ss-main" aria-label="Choose a scout"></nav>
      <p id="ss-msg" class="subtle" role="status"></p>
    </section>`;
    this.actions = lobby.querySelector('nav')!;
    document.body.appendChild(lobby);
    // The overlay can now mount its fullscreen button in the lobby.
    this.game.events.emit('ss-scene', 'signin');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => lobby.remove());
    if (data.savedGuest) {
      this.savedScout(data.savedGuest);
      delete data.savedGuest;
      return;
    }
    const draft = data.unsaved;
    if (draft) {
      delete data.unsaved;
      this.screen('<h2>Storage is full or unavailable</h2><p>Progress in a temporary game will be lost when you leave.</p>');
      this.button('ss-temporary', 'Play without saving', () => {
        state.startTemporaryGuest(draft.name);
        state.character = draft.character;
        this.next();
      });
      this.button('ss-back', 'Back', () => this.showHome());
      return;
    }
    if (allowCodes) {
      const openLink = () => {
        const code = levelId(/^#level=([a-zA-Z]+)$/.exec(location.hash)?.[1] ?? '');
        if (!code || this.pending || state.temporary) return false;
        this.showLevelCode(code.toUpperCase());
        return true;
      };
      window.addEventListener('hashchange', openLink);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => window.removeEventListener('hashchange', openLink));
      if (openLink()) return;
    }
    this.showHome();
    if (state.warning) this.message(state.warning);
  }

  private savedScout(id: string): void {
    this.screen('<h2>Scout saved!</h2><p>We couldn’t switch players. Check device storage and try again.</p>');
    this.button('ss-retry-switch', 'Try again', () => {
      state.switchGuest(id);
      this.showHome();
    }).className = 'primary';
    this.button('ss-back', 'Back', () => this.showHome());
  }

  private message(text: string): void {
    this.lobby.querySelector('#ss-msg')!.textContent = text;
  }

  private screen(markup: string): void {
    this.actions.innerHTML = markup;
    this.lobby.scrollTop = 0;
    this.message('');
  }

  private button(id: string, text: string, click: () => void | Promise<void>, parent = this.actions): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = id;
    button.textContent = text;
    button.onclick = async () => {
      if (this.pending) return;
      this.pending = true;
      const lobby = this.lobby;
      try {
        await click();
      } catch {
        if (this.lobby === lobby) this.message('Could not open or save this scout. Try again after checking storage.');
      } finally {
        if (this.lobby === lobby) this.pending = false;
      }
    };
    parent.appendChild(button);
    return button;
  }

  private pair(): HTMLElement {
    const row = document.createElement('div');
    row.className = 'pair';
    this.actions.appendChild(row);
    return row;
  }

  private next(): void {
    this.scene.start(state.character ? 'StarMap' : 'CharacterCreator', {});
  }

  private showHome(): void {
    if (!state.profileId) return this.showNew();
    this.screen(`<h2>Welcome back!</h2><div class="ss-welcome-name"></div><p class="subtle"></p>`);
    this.actions.querySelector('.ss-welcome-name')!.textContent = state.playerName;
    this.actions.querySelector('p')!.textContent = state.status;
    this.button('ss-continue', '▶ Continue', () => this.next()).className = 'primary';
    if (state.guests().some(p => p.owner.profileId !== state.profileId)) {
      this.button('ss-switch', 'Switch scout', () => this.showGuests());
    }
    this.button('ss-new', 'New player', () => {
      this.screen(state.temporary
        ? '<h2>Leave this temporary game?</h2><p>This scout will be lost.</p>'
        : '<h2>Start a new scout?</h2><p>Your current game stays safe on this device.</p>');
      this.button('ss-new-yes', 'Yes, start fresh', async () => {
        if (state.authed || state.temporary) await signOutUser();
        this.showNew();
        this.message(state.warning);
      }).className = 'primary';
      this.button('ss-new-cancel', 'Never mind', () => this.showHome());
    });
    if (!state.authed && !state.temporary) {
      if (configured()) this.button('ss-online', 'Sign in', () => this.showLogin(''));
      this.extraActions(true);
    }
  }

  private showGuests(): void {
    this.screen('<h2>Choose a local scout</h2>');
    for (const profile of state.guests()) {
      const id = profile.owner.profileId;
      const title = `${profile.playerName} · ${profile.save.orbs.length} shards · ${id.slice(0, 4)}`;
      const button = this.button('ss-guest-' + id, title, async () => {
        if (state.authed) await signOutUser();
        state.switchGuest(id);
        this.showHome();
      });
      button.dataset.profileId = id;
    }
    this.button('ss-back', 'Back', () => this.showHome());
  }

  private showNew(): void {
    this.screen(`<h2>Who's playing?</h2>
      <input id="ss-name" aria-label="Scout name" maxlength="12" placeholder="Your name" autocomplete="off">`);
    const name = () => this.lobby.querySelector<HTMLInputElement>('#ss-name')!.value.trim();
    // A new scout stays a draft until Blast Off. Going back must not create a
    // second save or displace the previous player on this device.
    if (state.profileId) {
      this.button('ss-continue', '▶ Continue as ' + state.playerName, () => this.next()).className = 'primary';
    } else if (state.guests().length) {
      this.button('ss-continue', '▶ Continue', () => this.showGuests()).className = 'primary';
    }
    this.button('ss-guest', 'Play as guest', () => {
      this.scene.start('CharacterCreator', { guestName: name() || 'Scout' });
    }).className = this.actions.querySelector('#ss-continue') ? '' : 'primary';
    if (configured()) this.button('ss-online', 'Sign in', () => this.showLogin(name()));
    this.extraActions(false);
    this.message('Guest games stay in this browser.');
  }

  private extraActions(canExport: boolean): void {
    if (allowCodes) this.button('ss-code', 'Level code', () => this.showLevelCode(''));
    this.button('ss-files', 'Save files', () => {
      this.screen('<h2>Save files</h2><p class="subtle">Move a scout between browsers. Importing creates a separate scout.</p>');
      this.transferButtons(canExport);
      this.button('ss-back', 'Back', () => this.showHome());
    });
  }

  private showLevelCode(code: string): void {
    if (!allowCodes) return;
    this.screen(`<h2>Level code</h2><p class="subtle">Practice without saving. Your scout stays safe.</p>
      <input id="ss-level" aria-label="Planet code" maxlength="12" placeholder="Planet name" autocapitalize="characters" autocomplete="off">`);
    const input = this.actions.querySelector<HTMLInputElement>('#ss-level')!;
    input.value = code.slice(0, 12);
    const clearLink = () => {
      if (location.hash.startsWith('#level=')) history.replaceState(history.state, '', location.pathname + location.search);
    };
    const go = this.button('ss-practice', 'Start practice', () => {
      if (!levelId(input.value)) {
        this.message('Try a planet name like MOON or EARTH.');
        return;
      }
      clearLink();
      this.scene.start('Planet', { planetId: startPractice(input.value) });
    });
    go.className = 'primary';
    const preview = () => {
      const id = levelId(input.value);
      go.textContent = id ? 'Practice · ' + PLANETS[id].name : 'Start practice';
      this.message(!id && input.value ? 'Try a planet name like MOON or EARTH.' : '');
    };
    input.oninput = preview;
    input.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) go.click(); };
    preview();
    this.button('ss-back', 'Back', () => {
      clearLink();
      this.showHome();
    });
  }

  private showLogin(name: string): void {
    this.screen(`<h2>Existing account</h2><p class="subtle">Cloud sync is paused. Progress stays on this device.</p>
      <input id="ss-name" aria-label="Scout name" maxlength="12" placeholder="Your name" autocomplete="off">
      <input id="ss-pin" aria-label="Secret PIN" maxlength="4" inputmode="numeric" type="password"
        placeholder="4-digit PIN" autocomplete="off">`);
    const field = (id: string) => this.lobby.querySelector<HTMLInputElement>(id)!;
    field('#ss-name').value = name;
    this.button('ss-play', 'Sign in', async () => {
      const scout = field('#ss-name').value.trim();
      const pin = field('#ss-pin').value;
      if (scout.length < 2 || !/^\d{4}$/.test(pin)) return this.message('Enter your name and four-digit PIN.');
      field('#ss-pin').value = '';
      this.message('Opening your scout…');
      const result = await signInWithNamePin(scout, pin);
      if (!result.ok) return this.message(result.error ?? 'Could not sign in.');
      this.next();
    }).className = 'primary';
    this.button('ss-back', 'Back', () => this.showHome());
  }

  private transferButtons(canExport: boolean): void {
    const row = canExport ? this.pair() : this.actions;
    if (canExport) {
      this.button('ss-export', 'Export game', () => {
        const file = new Blob([exportGuest(state.profileId)], { type: 'application/json' });
        const link = document.createElement('a');
        link.download = 'moon-shard-' + state.profileId.slice(0, 8) + '.json';
        link.href = URL.createObjectURL(file);
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      }, row);
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.hidden = true;
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        if (file.size > 1_000_000) throw new Error();
        const raw = await file.text();
        if (!input.isConnected) return;
        const profile = previewGuest(raw);
        this.screen('<h2>Import as a separate scout?</h2><p></p>');
        this.actions.querySelector('p')!.textContent = `${profile.playerName} • ${profile.save.orbs.length} shards`;
        this.button('ss-import-confirm', 'Import game', () => {
          try {
            state.importGuest(raw);
            this.showHome();
          } catch (error) {
            if (error instanceof GuestSelectionError) return this.savedScout(error.id);
            this.message('This scout already exists or could not be saved.');
          }
        }).className = 'primary';
        this.button('ss-back', 'Cancel', () => this.showHome());
      } catch {
        this.message('Choose an exported Moon Shard guest game.');
      }
    };
    row.appendChild(input);
    this.button('ss-import', 'Import game', () => {
      input.value = '';
      input.click();
    }, row);
  }
}
