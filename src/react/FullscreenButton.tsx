import { useEffect, useState, useSyncExternalStore } from 'react';
import './FullscreenButton.css';

function subscribe(notify: () => void) {
  document.addEventListener('fullscreenchange', notify);
  return () => document.removeEventListener('fullscreenchange', notify);
}

const isFullscreen = () => !!document.fullscreenElement;

export function FullscreenButton() {
  const active = useSyncExternalStore(subscribe, isFullscreen);
  const [failed, setFailed] = useState(false);
  const label = active ? 'Exit fullscreen' : 'Fullscreen';

  useEffect(() => {
    if (!failed) return;
    const timer = window.setTimeout(() => setFailed(false), 5000);
    return () => window.clearTimeout(timer);
  }, [failed]);

  if (!document.fullscreenEnabled || !document.documentElement.requestFullscreen) return null;

  async function toggle() {
    setFailed(false);
    try {
      // The canvas, sign-in form and touch controls live in different DOM
      // trees. Keep them together, including the dialog that started this tap.
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      setFailed(true);
    }
  }

  return <>
    <button type="button" className="ss-fullscreen" onClick={toggle} aria-label={label} title={label}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none"
        stroke="currentColor" strokeWidth="2.5" strokeLinecap="square">
        <path d={active
          ? 'M3 8h5V3 M16 3v5h5 M21 16h-5v5 M8 21v-5H3'
          : 'M3 8V3h5 M16 3h5v5 M21 16v5h-5 M8 21H3v-5'} />
      </svg>
      <span>{label}</span>
    </button>
    {failed && <span role="status" className="ss-fullscreen-error">
      {active ? 'Use your browser to exit fullscreen.' : 'Fullscreen unavailable. Try opening the game directly in your browser.'}
    </span>}
  </>;
}
