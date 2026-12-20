import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type Phaser from 'phaser';
import { ITEMS, PLANETS } from '../content';
import type { UICommand } from '../contracts/game';
import { getActiveInput } from '../input/manager';
import { MOON_LABELS, MOON_SECRETS } from '../rooms/moon';
import { practicing } from '../systems/levelCode';
import { state } from '../systems/save';
import { treasureId } from '../systems/profiles';
import { canLand, PLAYABLE, UNLOCK_PREREQ } from '../systems/travel';
import { audio } from '../systems/audio';
import { setSettingsOpen } from './settingsStore';
import { TouchControls } from './TouchControls';
import { FullscreenButton } from './FullscreenButton';
import './fieldBook.css';

type Panel = 'worlds' | Exclude<UICommand, 'toggleSound'>;
type Place = 'starmap' | 'planet' | 'room';
const titles = { worlds: 'Choose a world', inventory: 'Your bag', journal: 'Explorer’s journal', pause: 'Game paused' };

function Globe({ id }: { id: string }) {
  const color = PLANETS[id].palette.accent;
  return (
    <svg aria-hidden="true" width="40" height="40" viewBox="0 0 20 20" shapeRendering="crispEdges">
      <path fill={color} d="M7 2h6v1h2v2h2v2h1v6h-1v2h-2v2h-2v1H7v-1H5v-2H3v-2H2V7h1V5h2V3h2z" />
      <path opacity=".35" fill="#080d25" d="M15 5h2v2h1v6h-1v2h-2v2h-2v1H7v-1H5v-2h6v-2h3V9h1z"/>
      <path opacity=".6" fill="white" d="M6 4h5v1H8v1H6v2H4V6h2z"/>
      {id === 'saturn' || id === 'uranus'
        ? <path fill="none" stroke={color} strokeWidth="1.5" d="M3 10C-8 19 26 8 17 8"/>
        : id === 'jupiter' || id === 'neptune'
          ? <path fill="#432459" opacity=".5" d="M2 8h16v2H2zM3 12h11v1H3z"/>
          : <path fill="#080d25" opacity=".28" d="M5 10h3v3H5zM11 6h2v2h-2zM10 12h1v1h-1z"/>}
    </svg>
  );
}

function Destinations({ land }: { land: (world: string) => void }) {
  return <div className="fb-destinations">
    {PLAYABLE.map(id => {
      const allowed = canLand(id);
      const name = id === 'moon' ? 'Moon' : id === 'pluto' ? 'Pluto' : PLANETS[id].name;
      return <button key={id} disabled={!allowed} onClick={() => land(id)}
        aria-label={allowed ? `Land on ${name}` : `${name} locked`}>
        <Globe id={id} />
        <span>{name}<small>{allowed
          ? state.save.orbs.includes(id) ? 'Shard found' : 'Land here'
          : `Beat ${PLANETS[UNLOCK_PREREQ[id]].name.replace(/^The /, '')} first`}</small></span>
      </button>;
    })}
  </div>;
}

function Journal() {
  const [index, setIndex] = useState(Math.max(0, PLAYABLE.indexOf(state.save.currentPlanet)));
  const id = PLAYABLE[index];
  const world = PLANETS[id];
  const record = state.save.planets[id];
  const total = world.collectibles.treasure.count;
  const known = new Set(record?.collectedIds);
  const secrets = id === 'moon' ? MOON_SECRETS : [];
  const shards = state.save.orbs;
  const turn = (offset: number) => setIndex((index + offset + PLAYABLE.length) % PLAYABLE.length);
  return <article className="fb-page">
    <div className="fb-page-turn">
      <button aria-label="Previous world" onClick={() => turn(-1)}>‹</button>
      <Globe id={id} /><h3>{world.name}</h3>
      <small>{index + 1} / {PLAYABLE.length}</small>
      <button aria-label="Next world" onClick={() => turn(1)}>›</button>
    </div>
    <div className="fb-line"><strong>{world.collectibles.treasure.name}</strong>
      <b>{state.treasureCount(id)} / {total}</b></div>
    <div className="fb-gems">
      {Array.from({ length: total }, (_, n) => {
        const found = known.has(treasureId(id, n + 1));
        const label = `Stone ${n + 1} ${found ? 'found' : 'missing'}`;
        return <span key={n} role="img" aria-label={label} title={label} data-found={found}>◆</span>;
      })}
    </div>
    {!!record?.legacyTreasureCredit && <p>{record.legacyTreasureCredit} kept from your old save.
      Each stone lights up when you find its spot.</p>}
    <div className="fb-line"><strong>Boss shard</strong>
      <b>{shards.includes(id) ? '★ Found' : '☆ Still out there'}</b></div>
    {secrets.length > 0 && <div className="fb-secrets">
      {secrets.map((secret, n) => {
        const seen = record?.discoveredSecrets.includes(secret.id);
        const open = record?.openedEntrances.includes(secret.id);
        const solved = record?.completedSecrets.includes(secret.id);
        const labels = MOON_LABELS[secret.id];
        return <section key={secret.id}>
          <strong>{seen ? labels.name : `Secret ${n + 1}`}</strong>
          <p>{solved ? `★ ${labels.reward} found!` : open ? 'Door open. Go inside to find the prize.'
            : !seen ? 'Look for a glint on the Moon.'
            : secret.requires?.ability === 'spaceblaster' && state.hasBlaster()
              ? 'Go back and shoot the lock!' : secret.clue}</p>
        </section>;
      })}
    </div>}
    {!canLand(id) && <p>Defeat the boss on {PLANETS[UNLOCK_PREREQ[id]].name} to land here.</p>}
  </article>;
}

function Bag({ eat }: { eat: (id: string) => void }) {
  const entries = Object.entries(state.save.inventory).filter(([, n]) => n > 0);
  return <div className="fb-bag">
    <div className="fb-line"><strong>Equipment</strong><b>{state.hasBlaster() ? 'Sword + Spaceblaster' : 'Sword'}</b></div>
    <div className="fb-line"><strong>Boss shards</strong><b>★ {state.save.orbs.length} / {PLAYABLE.length}</b></div>
    {!entries.length && <p>Pick up a stone or a snack to put it in your bag.</p>}
    {entries.map(([id, count]) => {
      if (id === 'spaceblaster') return null;
      const prize = MOON_SECRETS.find(s => s.rewardId === id);
      const item = ITEMS[id];
      const name = prize ? MOON_LABELS[prize.id].reward : item?.name ?? id;
      return <div className="fb-line" key={id}>
        <span>{prize ? '★' : item?.kind === 'food' ? '●' : '◆'} {name} × {count}</span>
        {item?.kind === 'food' && <button aria-label={`Eat ${name}`} onClick={() => eat(id)}>Eat</button>}
      </div>;
    })}
    <p>Eat a snack to heal. At full health you get a power boost!</p>
  </div>;
}

// Browsers can omit click when another finger is still resting on a
// movement key. Only a fresh secondary tap on this same button can dismiss.
// Normal taps, assistive activation and keyboard keep native click behavior.
function DismissButton({ close, children }: { close: () => void; children: string }) {
  const contact = useRef<number | null>(null);
  return <button type="button" onClick={close}
    onPointerDown={e => {
      if (e.pointerType === 'touch' && !e.isPrimary) contact.current = e.pointerId;
    }}
    onPointerCancel={e => { if (contact.current === e.pointerId) contact.current = null; }}
    onPointerUp={e => {
      if (contact.current !== e.pointerId) return;
      contact.current = null;
      if (e.currentTarget.contains(document.elementFromPoint(e.clientX, e.clientY))) close();
    }}
  >{children}</button>;
}

export function FieldBook({ game, place, touch }: { game: Phaser.Game; place: Place; touch: boolean }) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [portrait, setPortrait] = useState(() => innerHeight > innerWidth);
  const [, refresh] = useReducer(n => n + 1, 0);
  const dialog = useRef<HTMLDialogElement>(null);
  const playing = place !== 'starmap';
  const rotate = playing && portrait && touch;
  const frozen = !!panel || rotate;

  useEffect(() => {
    const resize = () => setPortrait(innerHeight > innerWidth);
    window.addEventListener('resize', resize);
    const show = (next: Panel) => setPanel(next);
    game.events.on('ss-panel', show);
    const unsubscribe = state.onChange(refresh);
    return () => {
      game.events.off('ss-panel', show);
      window.removeEventListener('resize', resize);
      unsubscribe();
    };
  }, [game]);

  useEffect(() => {
    if (!playing) return;
    // Returning from another app should never resume combat behind a menu.
    const pause = () => {
      if (document.hidden) setPanel(current => current ?? 'pause');
    };
    document.addEventListener('visibilitychange', pause);
    return () => document.removeEventListener('visibilitychange', pause);
  }, [playing]);

  useLayoutEffect(() => {
    if (!frozen || !playing) return;
    const key = place === 'room' ? 'SecretRoom' : 'Planet';
    getActiveInput(game)?.reset('menu');
    if (!game.scene.isActive(key)) return;
    game.scene.pause(key);
    return () => {
      if (game.scene.isPaused(key)) game.scene.resume(key);
      getActiveInput(game)?.reset('menu');
    };
  }, [game, place, frozen, playing]);

  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el || !frozen) return;
    el.showModal();
    const keyboard = (event: KeyboardEvent) => {
      if (event.repeat || rotate || (event.code === 'KeyI' && !playing)) return;
      if (event.code === 'KeyI' || event.code === 'KeyL' || event.code === 'Escape') {
        event.preventDefault();
        const next = event.code === 'KeyI' ? 'inventory' : event.code === 'KeyL' ? 'journal' : null;
        setPanel(previous => previous === next ? null : next);
      }
    };
    window.addEventListener('keydown', keyboard, true);
    return () => {
      window.removeEventListener('keydown', keyboard, true);
      el.close();
    };
  }, [frozen, rotate, playing]);

  return <>
    {playing && touch && <TouchControls game={game} place={place} disabled={frozen} />}
    {createPortal(<div className="field-book">
      {state.saveFailed && !frozen && <div className="fb-warning" data-save-warning role="alert">
        Couldn't save. Check storage and other tabs.
      </div>}
      {!playing && !panel && <nav className="fb-tools" aria-label="Star map">
        <button onClick={() => setPanel('worlds')}>Worlds</button>
        <button onClick={() => setPanel('journal')}>Journal</button>
        <FullscreenButton />
        <button onClick={() => setSettingsOpen(true)}>Settings</button>
      </nav>}
      {frozen && <dialog ref={dialog} aria-labelledby="fb-title" onCancel={event => {
        event.preventDefault();
        if (!rotate) setPanel(null);
      }}>
        <header><h2 id="fb-title">{rotate ? 'Turn your screen' : panel === 'pause' && practicing() ? 'Practice · unsaved' : panel && titles[panel]}</h2>
          {!rotate && <DismissButton close={() => setPanel(null)}>Close</DismissButton>}
        </header>
        <div className="fb-content" key={rotate ? 'rotate' : panel}>
          {state.saveFailed && <p className="fb-save-help" role="alert">
            Couldn't save. Check storage and other tabs. If a pickup stays on screen, step away and come back to try again.
          </p>}
          {rotate ? <><p>Turn your device sideways to play. Your adventure is paused.</p><FullscreenButton /></>
            : panel === 'worlds' ? <Destinations land={id => {
                setPanel(null);
                game.events.emit('ss-travel', id);
              }} />
            : panel === 'journal' ? <Journal />
            : panel === 'inventory' ? <Bag eat={id => game.events.emit('ss-eat', id)} />
            : <div className="fb-options">
                <DismissButton close={() => setPanel(null)}>Resume</DismissButton>
                {practicing() && <button onClick={() => location.reload()}>End practice</button>}
                <button onClick={() => setPanel('inventory')}>Bag</button>
                <button onClick={() => setPanel('journal')}>Journal</button>
                <button onClick={() => audio.toggle()}>Sound {audio.enabled ? 'on' : 'off'}</button>
                <FullscreenButton />
              </div>}
        </div>
      </dialog>}
    </div>, document.body)}
  </>;
}
