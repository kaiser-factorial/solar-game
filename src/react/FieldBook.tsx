import { type ComponentProps, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type Phaser from 'phaser';
import { ITEMS, PLANETS } from '../content';
import type { UICommand } from '../contracts/game';
import { getActiveInput } from '../input/manager';
import { MOON_LABELS, MOON_SECRETS } from '../rooms/moon';
import { crossingPractice, practicing } from '../systems/levelCode';
import { state } from '../systems/save';
import { treasureId } from '../systems/profiles';
import { canLand, PLAYABLE, UNLOCK_PREREQ } from '../systems/travel';
import { audio } from '../systems/audio';
import { setSettingsOpen } from './settingsStore';
import { storyFor, title, type StoryId } from '../systems/story';
import { BookLink, StoryBook, StoryRadio } from './Story';
import { FoodIcon } from './FoodIcon';
import { TouchControls } from './TouchControls';
import { FullscreenButton } from './FullscreenButton';
import './fieldBook.css';

type Panel = 'worlds' | Exclude<UICommand, 'toggleSound'>;
type Place = 'starmap' | 'planet' | 'room';
type PauseTab = Exclude<Panel, 'worlds'>;
const tabs = [
  { id: 'inventory', name: 'Bag', shape: 'M5 1h6v2h2v2h2v10H1V5h2V3h2zm2 2v2h2V3zM4 8v1h8V8zm0 3v2h8v-2z' },
  { id: 'journal', name: 'Journal', shape: 'M0 2h7v1h2V2h7v12H9v1H7v-1H0zm2 2v8h5V4zm7 0v8h5V4z' },
  { id: 'pause', name: 'Menu', shape: 'M1 2h14v2H1zm0 5h14v2H1zm0 5h14v2H1z' },
] as const;

function PauseTabs({ active, select }: { active: PauseTab; select: (id: PauseTab) => void }) {
  // A keyboard shortcut can switch pages while another tab has focus.
  // Keep subsequent arrow keys anchored to the page that's actually open.
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (strip.current?.contains(document.activeElement)) {
      strip.current.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
    }
  }, [active]);

  return <div ref={strip} className="fb-tabs" role="tablist" aria-label="Pause">
    {tabs.map(({ id, name, shape }, index) => (
      <PanelButton key={id} role="tab" id={`fb-tab-${id}`} aria-selected={active === id}
        tabIndex={active === id ? 0 : -1} aria-controls="fb-pane" activate={() => select(id)}
        onKeyDown={event => {
          const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
            : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
            : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
          if (next < 0) return;
          event.preventDefault();
          select(tabs[next].id);
        }}>
        <svg aria-hidden="true" viewBox="0 0 16 16" width="20" height="20" shapeRendering="crispEdges">
          <path d={shape} fillRule="evenodd" fill="currentColor" />
        </svg>{name}
      </PanelButton>
    ))}
  </div>;
}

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

function Journal({ index, setIndex, entry, open }: {
  index: number; setIndex: (index: number) => void; entry: StoryId; open: () => void;
}) {
  const id = PLAYABLE[index];
  const world = PLANETS[id];
  const record = state.save.planets[id];
  const total = world.collectibles.treasure.count;
  const known = new Set(record?.collectedIds);
  const secrets = id === 'moon' ? MOON_SECRETS : [];
  const shards = state.save.orbs;
  const turn = (offset: number) => setIndex((index + offset + PLAYABLE.length) % PLAYABLE.length);
  return <article className="fb-page">
    <BookLink entry={entry} open={open} />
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
  const entries = Object.entries(state.save.inventory).filter(([id, n]) => n > 0 && id !== 'spaceblaster');
  const snacks = entries.filter(([id]) => ITEMS[id]?.kind === 'food');
  const loot = entries.filter(([id]) => ITEMS[id]?.kind !== 'food');
  const { current, max } = state.save.hearts;
  return <div className="fb-bag">
    <div className="fb-snack-title">
      <strong>Snacks</strong>
      <span>♥ {current} / {max} HP</span>
    </div>
    {snacks.length ? <>
      <div className="fb-snacks">
        {snacks.map(([id, count]) =>
          <div className="fb-snack" key={id}>
            <FoodIcon id={id} />
            <span>{ITEMS[id].name} <b>×{count}</b></span>
            <button aria-label={`Eat ${ITEMS[id].name}`} onClick={() => eat(id)}>Eat</button>
          </div>)}
      </div>
      <p>{current === max ? 'Full health! Eat a snack for a power boost.' : 'Eat a snack to heal.'}</p>
    </> : <p>Pick up a snack on your travels to eat it here.</p>}
    <div className="fb-line"><strong>Equipment</strong><b>{state.hasBlaster() ? 'Sword + Spaceblaster' : 'Sword'}</b></div>
    <div className="fb-line"><strong>Boss shards</strong><b>★ {state.save.orbs.length} / {PLAYABLE.length}</b></div>
    {loot.map(([id, count]) => {
      const prize = MOON_SECRETS.find(s => s.rewardId === id);
      const name = prize ? MOON_LABELS[prize.id].reward : ITEMS[id]?.name ?? id;
      return <div className="fb-line" key={id}>
        <span>{prize ? '★' : '◆'} {name}</span><b>×{count}</b>
      </div>;
    })}
  </div>;
}

// Some browsers omit click for a second finger while the first still
// holds a movement key. Only use this for idempotent tab and close actions.
function PanelButton({ activate, ...props }: ComponentProps<'button'> & { activate: () => void }) {
  const contact = useRef<number | null>(null);
  return <button {...props} type="button" onClick={activate}
    onPointerDown={e => {
      if (e.pointerType === 'touch' && !e.isPrimary) contact.current = e.pointerId;
    }}
    onPointerCancel={e => { if (contact.current === e.pointerId) contact.current = null; }}
    onPointerUp={e => {
      if (contact.current !== e.pointerId) return;
      contact.current = null;
      if (e.currentTarget.contains(document.elementFromPoint(e.clientX, e.clientY))) activate();
    }}
  />;
}

function Menu() {
  const id = state.save.currentPlanet;
  return <div className="fb-menu">
    {PLANETS[id] && <div className="fb-location"><Globe id={id} /><h3>{PLANETS[id].name}</h3></div>}
    <div className="fb-options">
      <button aria-pressed={audio.enabled} onClick={() => audio.toggle()}>
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
          <path d="M2 9h5l6-6v18l-6-6H2Z" />
          <path d={audio.enabled ? 'M16 7h2v10h-2Zm4-3h2v16h-2Z' : 'M16 9l6 6m0-6-6 6'}
            stroke="currentColor" strokeWidth={audio.enabled ? 0 : 2} />
        </svg>
        Sound {audio.enabled ? 'on' : 'off'}
      </button>
      <FullscreenButton />
      {practicing() && <button onClick={() => location.reload()}>End practice</button>}
    </div>
  </div>;
}

// Only the current listening position is transient. Awards reconstruct
// the entire book after a reload. Never carry a cue across guest switches.
const radios = new WeakMap<Phaser.Game, { generation: number; introduced: boolean; recent?: StoryId }>();

export function FieldBook({ game, place, touch }: { game: Phaser.Game; place: Place; touch: boolean }) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [signal, setSignal] = useState<StoryId | null>(null);
  const [reading, setReading] = useState(false);
  const book = storyFor(state.save);
  const receiver = radios.get(game);
  const recent = receiver?.generation === state.generation ? receiver.recent : undefined;
  const entry = recent && book.earned.includes(recent) ? recent : book.earned[book.earned.length - 1];
  // Keep the journal on the same world during a detour to the bag.
  const [page, setPage] = useState(() => Math.max(0, PLAYABLE.indexOf(state.save.currentPlanet)));
  const [portrait, setPortrait] = useState(() => innerHeight > innerWidth);
  const [, refresh] = useReducer(n => n + 1, 0);
  const dialog = useRef<HTMLDialogElement>(null);
  const playing = place !== 'starmap';
  const rotate = playing && portrait && touch;
  const frozen = !!panel || rotate;
  const tab = playing && !rotate && panel !== 'worlds' ? panel : null;
  const spread = reading && panel === 'journal' && !rotate;

  useLayoutEffect(() => {
    if (!playing) return;
    const receiver = radios.get(game);
    const radio = receiver?.generation === state.generation ? receiver
      : { generation: state.generation, introduced: false, recent: undefined };
    radios.set(game, radio);
    if (place === 'planet' && state.save.currentPlanet === 'moon' && !radio.introduced && !crossingPractice() &&
        !storyFor(state.save).earned.includes('moon')) {
      radio.introduced = true;
      setSignal('opening');
    }
    const receive = (id: StoryId | null) => {
      if (state.generation !== radio.generation) return;
      if (id && !storyFor(state.save).earned.includes(id)) return;
      if (id) radio.recent = id;
      if (id === 'pluto') {
        setSignal(null);
        setReading(true);
        setPanel('journal');
      } else setSignal(id);
    };
    game.events.on('ss-signal', receive);
    return () => { game.events.off('ss-signal', receive); };
  }, [game, place, playing]);

  useLayoutEffect(() => {
    if (panel !== 'journal') setReading(false);
  }, [panel]);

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
    // Opening directly on Pluto runs the child effect before showModal.
    el.querySelector<HTMLButtonElement>('[data-knock-back]')?.focus({ preventScroll: true });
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
      {signal && <StoryRadio key={signal} id={signal}
        clock={game.scene.getScene(place === 'room' ? 'SecretRoom' : 'Planet').time} />}
      {state.saveFailed && !frozen && <div className="fb-warning" data-save-warning role="alert">
        Couldn't save. Check storage and other tabs.
      </div>}
      {playing && !touch && !frozen && <button className="fb-pause" data-control="pause"
        onClick={() => setPanel('pause')} aria-label="Pause" title="Pause (Esc)">
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <path d="M5 4h5v16H5Zm9 0h5v16h-5Z"/>
        </svg>
      </button>}
      {!playing && !panel && <nav className="fb-tools" aria-label="Star map">
        <button onClick={() => setPanel('worlds')}>Worlds</button>
        <button onClick={() => setPanel('journal')}>Journal</button>
        <FullscreenButton />
        <button onClick={() => setSettingsOpen(true)}>Settings</button>
      </nav>}
      {frozen && <dialog ref={dialog} className={spread ? 'ss-spread' : tab ? 'fb-paused' : undefined} aria-labelledby="fb-title" onCancel={event => {
        event.preventDefault();
        if (!rotate) setPanel(null);
      }}>
        <header>
          {spread && <PanelButton data-story-back="" activate={() => setReading(false)}>‹ Journal</PanelButton>}
          <h2 id="fb-title">{spread ? title : rotate ? 'Turn your screen' : tab ? (practicing() ? 'Practice · unsaved' : 'Game paused')
            : panel === 'worlds' ? 'Choose a world' : 'Explorer’s journal'}</h2>
          {!rotate && <PanelButton activate={() => setPanel(null)}>
            {playing ? 'Resume' : 'Close'}
          </PanelButton>}
        </header>
        {spread ? <StoryBook earned={book.earned} steps={book.steps} entry={entry} /> : <>
        {tab && <PauseTabs active={tab} select={setPanel} />}
        <div className="fb-content" key={rotate ? 'rotate' : panel}
          id={tab ? 'fb-pane' : undefined} role={tab ? 'tabpanel' : undefined}
          aria-labelledby={tab ? `fb-tab-${tab}` : undefined} tabIndex={tab ? 0 : undefined}>
          {state.saveFailed && <p className="fb-save-help" role="alert">
            Couldn't save. Check storage and other tabs. If a pickup stays on screen, step away and come back to try again.
          </p>}
          {rotate ? <><p>Turn your device sideways to play. Your adventure is paused.</p><FullscreenButton /></>
            : panel === 'worlds' ? <Destinations land={id => {
                setPanel(null);
                game.events.emit('ss-travel', id);
              }} />
            : panel === 'journal' ? <Journal index={page} setIndex={setPage} entry={entry} open={() => setReading(true)} />
            : panel === 'inventory' ? <Bag eat={id => game.events.emit('ss-eat', id)} />
            : <Menu />}
        </div>
        </>}
      </dialog>}
    </div>, document.body)}
  </>;
}
