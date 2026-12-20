import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type Phaser from 'phaser';
import type { Beat, Chapter, Line, StoryId } from '../systems/story';
import { chapters, copilot, pilot, title } from '../systems/story';
import { audio } from '../systems/audio';
import { SignalMap } from './SignalMap';
import './story.css';

const motif: Beat[] = ['knock', 'knock', 'boot', 'ting'];
const reply: Beat[] = ['knock', 'knock', 'boot', 'ting', 'duet'];

// The scene clock stops on pause. The book uses its own short playback,
// cancelled when the reader closes or turns the page.
function play(beats: Beat[], show: (n: number) => void) {
  const timers = beats.map((beat, i) => window.setTimeout(() => {
    if (document.hidden) return;
    audio.sfx(beat);
    show(i + 1);
  }, 310 * i));
  return () => timers.forEach(clearTimeout);
}

function Marks({ beats, lit }: { beats: Beat[]; lit: number }) {
  return <span className="ss-marks" aria-hidden="true">
    {beats.map((beat, i) => <i key={i} className={beat} data-lit={i < lit} />)}
  </span>;
}

function Voice({ speaker }: { speaker: string }) {
  const first = speaker === pilot;
  const crew = first || speaker === copilot;
  return <svg viewBox="0 0 20 20" shapeRendering="crispEdges" aria-hidden="true" className="ss-face">
    {crew ? <>
      <path fill={first ? '#59cfff' : '#ff805c'} d="M6 1h8v1h2v2h2v5h2v6h-3v2h-2v2H5v-2H3v-2H0V9h2V4h2V2h2z" />
      <path fill="#f8fcff" d="M6 2h8v2H6v1H4V3h2zM3 15h14v1H3z" />
      <path fill="#101739" d="M4 6h12v1h1v6h-1v1H4v-1H3V7h1z" />
      <path fill="#ccfbff" d="M6 8h2v3H6zm6 0h2v3h-2zm-4 4h4v1H8z" />
      <path fill="#559ae1" d="M4 7h3v1H5v1H4z" />
      {!first && <path fill="#ffdb45" d="M8 1h4v4H8z" />}
    </> : <>
      <path fill="#ffb643" d="M9 0h2v4h2v3h3v2h4v2h-4v2h-3v3h-2v4H9v-4H7v-3H4v-2H0V9h4V7h3V4h2z" />
      <path fill="#fffad1" d="M9 4h2v4h2v1h3v2h-3v1h-2v4H9v-4H7v-1H4V9h3V8h2z" />
    </>}
  </svg>;
}

export function StoryRadio({ id, clock }: { id: StoryId; clock: Phaser.Time.Clock }) {
  const lines: Line[] = chapters[id].lines;
  const [index, setIndex] = useState(0);
  const [lit, setLit] = useState(0);
  useEffect(() => {
    // Schedule from one clock so even the gaps in a knock pause with the game.
    const timers: Phaser.Time.TimerEvent[] = [];
    let start = 0;
    for (const [n, [speaker, words, ...beats]] of lines.entries()) {
      if (n) timers.push(clock.delayedCall(start, () => { setIndex(n); setLit(0); }));
      beats.forEach((beat, i) => timers.push(clock.delayedCall(start + 220 + 310 * i, () => {
        setLit(i + 1);
        audio.sfx(beat);
        if (id === 'opening' || id === 'jupiter') {
          clock.scene.events.emit('ss-knock', speaker === '★');
        }
      })));
      start += Math.max(1900, words.length * 77, 800 + beats.length * 310);
    }
    timers.push(clock.delayedCall(start + 900, () => setIndex(lines.length)));
    return () => timers.forEach(timer => timer.remove(false));
  }, [clock, lines]);

  if (!lines[index]) return null;
  const [speaker, words, ...beats] = lines[index];
  return <aside data-signal={id} className="ss-radio" role="status" aria-atomic="true">
    <Voice speaker={speaker} />
    <div>
      <div className="ss-transmitter">
        <strong>{speaker === '★' ? 'Distant star' : speaker}</strong>
        <Marks beats={beats} lit={lit} />
      </div>
      <span>{words}</span>
    </div>
  </aside>;
}

export function BookLink({ open, entry }: { open: () => void; entry: StoryId }) {
  return <button className="ss-book-link" data-open-story="" onClick={open}>
    <Voice speaker="★" />
    <span>{title}<small>{chapters[entry].heading}</small></span>
    <span aria-hidden="true">›</span>
  </button>;
}

function Page({ id, steps }: { id: StoryId; steps: number }) {
  const page: Chapter = chapters[id];
  const finale = id === 'pluto';
  const [answered, setAnswered] = useState(false);
  const [lit, setLit] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const stop = useRef<() => void>(() => {});
  const beats: Beat[] = answered ? reply : finale ? motif : page.lines.flatMap(([, , ...sounds]) => sounds);
  function listen() {
    stop.current();
    setLit(0);
    stop.current = play(beats, setLit);
  }
  useLayoutEffect(() => {
    const box = panel.current!;
    box.scrollTop = 0;
    if (answered || !finale) return;
    const key = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      if (event.code === 'Space' && event.target instanceof HTMLButtonElement && event.target !== button.current) return;
      if (['Space', 'KeyW', 'ArrowUp', 'KeyX', 'KeyJ'].includes(event.code)) {
        event.preventDefault();
        setAnswered(true);
      }
    };
    button.current?.focus({ preventScroll: true });
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [finale, answered]);
  useEffect(() => {
    if (finale) listen();
    return () => stop.current();
  }, [answered, finale]);

  return <div className="ss-story-art" data-story-page={id}>
    <div className="ss-picture"><SignalMap scene={id} steps={steps} answered={answered} /></div>
    <div className="ss-story-ink" ref={panel} tabIndex={0}>
      <h3>{answered ? 'Four sets of footprints' : page.heading}</h3>
      {answered ? <div data-story-ending="" role="status">
        <p>Both rockets answer at once. Four trails of bootprints meet in the middle of the page and get completely tangled.</p>
        <p>First thing we discovered outside our solar system — somebody else likes this game.</p>
      </div> : <>
        <p>{page.text}</p>
        {id === 'opening' && <p className="ss-line">“An echo?” asks {copilot}. “Then why’d it take another turn?” says {pilot}.</p>}
        {finale && <p className="ss-line">“Whose turn?” asks {pilot}. “Ours,” says {copilot}.</p>}
      </>}
    </div>
    <div className="ss-knock">
      {finale && !answered ?
        <button data-knock-back="" ref={button} onClick={() => setAnswered(true)}>Knock back!</button> :
        <button onClick={listen}>{answered ? 'Play again' : 'Play the signal'}</button>}
      <Marks beats={beats} lit={lit} />
      {finale && !answered && <small>Or press Jump or Sword</small>}
    </div>
  </div>;
}

export function StoryBook({ earned, steps, entry }: { earned: StoryId[]; steps: number; entry: StoryId }) {
  const [current, setCurrent] = useState(entry);
  const i = Math.max(0, earned.indexOf(current));
  const id = earned[i];
  return <article className="ss-story" aria-label={title}>
    <Page key={id} id={id} steps={steps} />
    <nav aria-label="Story pages">
      <button data-story-prev="" aria-label="Previous story page" disabled={!i}
        onClick={() => setCurrent(earned[i - 1])}>‹</button>
      <span aria-live="polite">{chapters[id].place} <small>{i + 1} / {earned.length}</small></span>
      <button data-story-next="" aria-label="Next story page" disabled={i === earned.length - 1}
        onClick={() => setCurrent(earned[i + 1])}>›</button>
    </nav>
  </article>;
}
