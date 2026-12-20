import { PLANETS } from '../content';
import { state } from '../systems/save';
import { canLand, PLAYABLE, UNLOCK_PREREQ } from '../systems/travel';
import './CompactStarMap.css';

// The main route turns back at Saturn. Earth also branches to the two caves.
// Transposing these anchors keeps both paths intact when the device rotates.
const chart: Record<string, [number, number, string]> = {
  moon:    [9, 24, '#e1e7ff'],
  earth:   [29, 19, '#55b1ff'],
  mars:    [50, 27, '#ff8153'],
  jupiter: [71, 19, '#ffd39a'],
  saturn:  [91, 24, '#ffe499'],
  uranus:  [91, 79, '#72f9e5'],
  neptune: [71, 74, '#6996ff'],
  pluto:   [50, 82, '#cdaeff'],
  venus:   [29, 74, '#ffb453'],
  mercury: [9, 80, '#ecc4a8'],
};

const craters = <path fill="#080d25" opacity=".28" d="M5 10h3v3H5zM11 6h2v2h-2zM10 12h1v1h-1z"/>;

function markings(id: string) {
  switch (id) {
    case 'earth': return <path fill="#70ee87" d="M4 6h6v2H8v2H5V9H3V7h1zM7 11h5v2h-2v3H8v-2H7zM13 5h2v2h2v4h-4V9h-2V7h2z"/>;
    case 'jupiter': return <>
      <path fill="#be5c37" d="M4 6h12v2H4zM2 10h16v1H2zM4 13h12v2H4z"/>
      <path fill="#fff1c7" d="M3 8h14v1H3zM4 12h12v1H4z"/>
      <path fill="#eb573e" d="M11 11h4v3h-4z"/>
    </>;
    case 'saturn': case 'uranus': return <ellipse cx="10" cy="10" rx="11" ry="3" stroke={id === 'saturn' ? '#ffc66a' : '#b4fff7'}
      transform={id === 'saturn' ? 'rotate(-21 10 10)' : 'rotate(62 10 10)'} fill="none" strokeWidth="1.5"/>;
    case 'neptune': case 'venus': return <path fill={id === 'neptune' ? '#9ef7ff' : '#fff59f'}
      d="M4 6h8V5h3v2H5v1H3V7h1zM9 11h5v-1h4v2h-4v1H9zM5 14h4v1H5z"/>;
    case 'pluto': return <path fill="#efecff" d="M8 9h3v1h1V9h3v4h-2v2h-3v-2H8z"/>;
    default: return craters;
  }
}

export function Globe({ id, detailed = false }: { id: string; detailed?: boolean }) {
  const color = detailed ? chart[id][2] : PLANETS[id].palette.accent;
  return (
    <svg aria-hidden="true" width="40" height="40" viewBox="0 0 20 20" shapeRendering="crispEdges">
      <path fill={color} d="M7 2h6v1h2v2h2v2h1v6h-1v2h-2v2h-2v1H7v-1H5v-2H3v-2H2V7h1V5h2V3h2z" />
      {detailed && markings(id)}
      <path opacity=".35" fill="#080d25" d="M15 5h2v2h1v6h-1v2h-2v2h-2v1H7v-1H5v-2h6v-2h3V9h1z"/>
      <path opacity=".6" fill="white" d="M6 4h5v1H8v1H6v2H4V6h2z"/>
      {!detailed && (id === 'saturn' || id === 'uranus'
        ? <path fill="none" stroke={color} strokeWidth="1.5" d="M3 10C-8 19 26 8 17 8"/>
        : id === 'jupiter' || id === 'neptune'
          ? <path fill="#432459" opacity=".5" d="M2 8h16v2H2zM3 12h11v1H3z"/>
          : craters)}
    </svg>
  );
}

function Starfield() {
  return <svg className="cm-sky" aria-hidden="true" shapeRendering="crispEdges">
    <defs>
      <pattern id="cm-stars" width="267" height="173" patternUnits="userSpaceOnUse">
        <path fill="#456298" d="M9 72h2v2H9zM32 24h2v2h-2zM17 121h2v2h-2zM57 43h2v2h-2zM74 163h2v2h-2zM79 119h2v2h-2zM116 86h2v2h-2zM132 12h2v2h-2zM159 121h2v2h-2zM240 152h2v2h-2zM256 96h2v2h-2zM215 70h2v2h-2zM217 6h2v2h-2z"/>
        <path fill="#b8dbff" d="M21 51h2v2h-2zM52 101h2v2h-2zM61 11h2v2h-2zM107 31h2v2h-2zM119 138h2v2h-2zM164 86h2v2h-2zM221 112h2v2h-2zM251 42h2v2h-2z"/>
        <path fill="#fff1ae" d="M90 61h2v3h3v2h-3v3h-2v-3h-3v-2h3zM187 151h3v3h-3z"/>
        <path fill="#8abaff" d="M185 28h2v3h3v2h-3v3h-2v-3h-3v-2h3zM22 144h3v3h-3z"/>
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#cm-stars)"/>
  </svg>;
}

function Badge({ locked, found }: { locked: boolean; found: boolean }) {
  return <svg className="cm-badge" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
    {found ? <>
      <path fill="#ffb444" d="M6 0h4v4h4v2h2v4h-6v5H6v-5H0V6h2V4h4z"/>
      <path fill="#fff8bd" d="M7 2h2v4h4v2H9v4H7V8H3V6h4z"/>
    </> : locked ? <>
      <path fill="#cad7fe" d="M5 1h6v2h2v4h2v8H1V7h2V3h2z"/>
      <path fill="#152652" d="M6 4h4v3H6zM7 9h2v4H7z"/>
    </> : <path fill="#70ffdb" d="M7 0h2v3h2v3h2v5h2v4h-3v-3H4v3H1v-4h2V6h2V3h2zM7 6v3h2V6z" fillRule="evenodd"/>}
  </svg>;
}

interface ChartProps {
  portrait: boolean;
  hint: string;
  land: (id: string) => void;
}

export function CompactStarMap({ portrait, hint, land }: ChartProps) {
  const point = (id: string) => {
    const [x, y] = chart[id];
    return portrait ? [y, x] : [x, y];
  };
  return <section data-compact-map="" className="cm-map" aria-label="Star chart" data-tall={portrait}>
    <Starfield/>
    <div className="cm-log">
      <div className="cm-scout">
        <svg viewBox="0 0 20 20" shapeRendering="crispEdges" aria-hidden="true">
          <path fill="#eaf5ff" d="M6 0h8v2h3v4h2v7h-3v2h2v5H2v-5h2v-2H1V6h2V2h3z"/>
          <path fill="#3569aa" d="M4 4h12v2h2v6h-2v2H4v-2H2V6h2z"/>
          <path fill="#101e4b" d="M4 7h12v5H4z"/>
          <path fill="#72f6d4" d="M6 8h2v3H6zM12 8h2v3h-2zM6 16h8v4H6z"/>
          <path fill="#fff" d="M5 4h5v2H5z"/>
        </svg>
        <span><strong title={state.playerName}>{state.playerName}</strong><span>{state.status}</span></span>
      </div>
      <div className="cm-hint">{hint}</div>
      <div className="cm-score" aria-label={`${state.save.orbs.length} of ${PLAYABLE.length} shards`}>
        <span aria-hidden="true">{PLAYABLE.map(id => <i key={id} data-found={state.save.orbs.includes(id)}/>)}</span>
        {state.save.orbs.length} / {PLAYABLE.length}
      </div>
    </div>
    <div className="cm-chart">
      <svg className="cm-route" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {PLAYABLE.map(id => {
          const previous = UNLOCK_PREREQ[id];
          if (!previous) return null;
          const [x1, y1] = point(previous);
          const [x2, y2] = point(id);
          return <line key={id} x1={x1} y1={y1} x2={x2} y2={y2} vectorEffect="non-scaling-stroke"
            stroke={canLand(id) ? '#ffdd79' : '#7697dd'} strokeWidth="3"
            strokeDasharray={canLand(id) ? undefined : '5 6'}/>;
        })}
      </svg>
      {PLAYABLE.map(id => {
        const [x, y] = point(id);
        const allowed = canLand(id);
        const found = state.save.orbs.includes(id);
        const name = id === 'moon' ? 'Moon' : id === 'pluto' ? 'Pluto' : PLANETS[id].name;
        const status = !allowed ? `Beat ${PLANETS[UNLOCK_PREREQ[id]].name.replace(/^The /, '')} first`
          : found ? 'Shard found' : 'Ready to land';
        return <button type="button" className="cm-world" key={id} data-world={id} data-shard={found}
          disabled={!allowed} style={{ left: `${x}%`, top: `${y}%` }} title={status}
          aria-label={allowed ? `Fly to ${name}` : `${name} is locked`} aria-description={status}
          onClick={() => land(id)}>
          <span className="cm-planet"><Globe id={id} detailed/><Badge locked={!allowed} found={found}/></span>
          <span className="cm-name">{name}</span>
        </button>;
      })}
    </div>
  </section>;
}
