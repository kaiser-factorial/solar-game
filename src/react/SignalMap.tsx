import './signalMap.css';

type SignalProps = { steps: number; scene: string; answered: boolean };
type Point = readonly [number, number];
const cream = '#fff3cb';
const mint = '#69ffe0';
const gold = '#ffca63';
const ink = '#09112e';

function Spark({ x, y, color = cream }: { x: number; y: number; color?: string }) {
  return <path transform={`translate(${x} ${y})`} fill={color} d="M-1-4h2v3h3v2H1v3h-2V1h-3v-2h3z"/>;
}

function Night() {
  return <>
    <path fill={ink} d="M0 0h320v84H0z"/>
    <path fill="#101c46" d="M0 0h69v5h19v5h14v5H83v6H68v7H42v15H15v11H0zM320 84H186v-5h27v-5h20V63h22v-8h17V45h16V29h32z"/>
    <path fill="#1a2554" d="M0 0h49v7h21v5H46v7H31v12H16v7H0zM320 84h-82v-4h21v-5h15V65h20v-8h12V44h14z"/>
    <path fill="#27376c" d="M0 4h14v5h8v6H8v6H0zM269 84v-4h22v-9h18v-5h11v18z"/>
    <path fill="#495ca2" d="M3 30h2v2H3zM12 6h2v2h-2zM28 3h1v1h-1zM53 7h3v2h-3zM68 26h1v1h-1zM80 7h1v1h-1zM84 31h2v2h-2zM96 21h2v2h-2zM99 45h2v2h-2zM115 27h2v2h-2zM122 5h2v2h-2zM125 39h1v1h-1zM140 2h1v1h-1zM183 11h2v2h-2zM199 41h2v2h-2zM203 6h1v1h-1zM209 37h1v1h-1zM224 25h2v2h-2zM236 8h2v2h-2zM241 40h1v1h-1zM259 16h2v2h-2zM268 6h1v1h-1zM300 9h1v1h-1zM314 20h2v2h-2zM306 54h2v2h-2zM280 63h2v2h-2zM245 57h2v2h-2zM235 76h2v2h-2zM184 78h2v2h-2zM132 75h2v2h-2zM107 70h2v2h-2zM84 78h2v2h-2zM59 64h2v2h-2zM7 56h2v2H7z"/>
    <path fill="#b9d9ff" d="M7 24h2v2H7zM22 9h1v1h-1zM50 15h1v1h-1zM64 45h2v2h-2zM73 22h2v2h-2zM85 14h2v2h-2zM105 32h1v1h-1zM120 14h1v1h-1zM196 27h2v2h-2zM214 23h1v1h-1zM233 20h2v2h-2zM254 6h1v1h-1zM266 27h2v2h-2zM287 11h1v1h-1zM311 38h1v1h-1zM309 72h2v2h-2zM268 66h1v1h-1zM237 69h1v1h-1zM198 68h2v2h-2zM118 78h1v1h-1zM98 56h1v1h-1zM77 64h2v2h-2zM40 76h1v1h-1z"/>
    <g className="signal-twinkle">
      <Spark x={59} y={22} color={mint}/><Spark x={110} y={11}/>
      <Spark x={211} y={15} color="#c496ff"/><Spark x={246} y={22}/>
      <Spark x={101} y={44} color="#8ebeef"/><Spark x={310} y={12} color={gold}/>
    </g>
    <path fill="#607fea" d="M79 25h4v-2h4v-2h4v-2h4v2h-4v2h-4v2h-4v2h-4z"/>
    <path fill="#a9deff" d="M77 25h5v3h-5z"/>
  </>;
}

/** Two little helmets and a pair of mittens peeking over the sill. */
function Explorer({ color }: { color: string }) {
  return <>
    <path fill={color} d="M-4 0h8v2h2v10h-2v2h1v3H-5v-3h1v-2h-2V2h2z"/>
    <path fill="#fffcee" d="M-4 1h5v1h-4v2h-2V2h1zM-2 13h4v2h-4z"/>
    <path fill="#15214d" d="M-4 5h8v1h1v4H4v1h-8v-1h-1V6h1z"/>
    <path fill="#7f92d5" d="M-4 5h4v1h-4z"/>
    <path fill="#fffbe1" d="M-3 7h2v2h-2zM1 7h2v2H1z"/>
    <path fill={color} d="M-6 15h4v3h-4zM2 15h4v3H2z"/>
  </>;
}

function Rocket({ visitor = false }: { visitor?: boolean }) {
  const trim = visitor ? gold : '#ff695c';
  return <g transform={visitor ? 'translate(287 0)' : 'translate(33 0)'}>
    <g transform={visitor ? 'scale(-1 1)' : undefined}>
      <path fill="#293665" d="M-33 66h23v-1h24v3h11v3h10v4h8v4h9v5h-85z"/>
      <path fill="#6576ba" d="M-33 66h23v-1h24v3h11v3h10v4H23v-2H10v-2h-22v2h-12v-3h-9z"/>
      <path fill="#a0bced" d="M-33 66h23v-1h24v3h11v2H7v-1h-26v-1h-14z"/>
      <path fill="#182047" d="M-29 74h7v3h-7zM-19 79h12v2h-12zM2 73h9v3H2zM15 79h10v2H15z"/>
    </g>
    <path fill={trim} d="M-15 39h30v4h4v6h3v13h-5v-5h-5v3h-24v-3h-5v5h-5V49h3v-6h4z"/>
    <path fill="#a93758" d="M-19 50h4v7h-4zM15 50h4v7h-4z"/>
    <path fill="#8c9bcc" d="M-13 56h5v9h-8v-3h3zM8 56h5v6h3v3H8zM-6 56H6v6H-6z"/>
    <path fill={cream} d="M-2 5h4v4h4v4h3v5h3v4h3v5h2v24h-2v5h-3v3h-24v-3h-3v-5h-2V27h2v-5h3v-4h3v-5h3V9h4z"/>
    <path fill="#a8bce3" d="M5 16h4v2h3v4h3v5h2v24h-2v5h-3v3H5v-6h6V26H8v-5H5z"/>
    <path fill={trim} d="M-2 5h4v4h4v4h3v5h3v3h-24v-3h3v-5h3V9h4zM-15 53h30v3h-30z"/>
    <path fill="#ffe0a8" d="M-6 14h3v4h-3zM-3 10h2v3h-2z"/>
    <path fill="#475b9d" d="M-12 26h24v2h3v19h-3v2h-24v-2h-3V28h3z"/>
    <path fill={ink} d="M-11 28h22v2h3v15h-28V30h3z"/>
    <g transform="translate(-7 29)"><Explorer color={visitor ? '#d19bff' : mint}/></g>
    <g transform="translate(7 30)"><Explorer color={visitor ? '#ffc646' : '#ff847a'}/></g>
  </g>;
}

function FarStar() {
  return <g transform="translate(286 36)">
    <circle r="25" fill="#382956" opacity=".55"/>
    <circle r="17" fill="#603456"/>
    <circle r="11" fill="#aa4c52"/>
    <path fill={gold} d="M-1-22h2v9h2v6h3v2h4v2h9v4h-9v2H6v3H3v6H1v10h-2V12h-2V6h-3V3h-4V1h-9v-4h9v-2h4v-2h3v-6h2z"/>
    <path fill="#fffbdc" d="M-1-11h2v6h2v3h6v3H3v3H1v6h-2V4h-2V1h-6v-3h6v-3h2z"/>
    <path className="signal-twinkle" fill="#ffb65c" d="M-16-13h3v3h-3zM12 11h3v3h-3zM10-13h2v3h-2zM-15 10h2v3h-2z"/>
  </g>;
}

const outbound: Point[] = [[50,38],[64,34],[77,43],[89,55],[105,60],[119,57],[136,62],[150,68],[160,68]];
const reply: Point[] = [[270,36],[255,33],[239,39],[229,51],[215,56],[200,54],[185,61],[170,68],[160,68]];

function Trail({ route, color, steps }: { route: Point[]; color: string; steps: number }) {
  const points = route.slice(0, steps + 1);
  const [x, y] = points[steps];
  if (!steps) return null;
  return <g fill={color}>
    <polyline points={points.join(' ')} fill="none" stroke={color} strokeWidth="2"/>
    {points.slice(1, -1).map(([px, py]) =>
      <path key={px} transform={`translate(${px} ${py})`} fill={ink} stroke={color} strokeWidth="2" d="M-2-2h4v4h-4z"/>)}
    {steps < 8 && <>
      <circle cx={x} cy={y} r="7" opacity=".18"/>
      <path transform={`translate(${x} ${y})`} d="M-2-5h4v3h3v4H2v3h-4V2h-3v-4h3z"/>
      <Spark x={x} y={y} color="white"/>
    </>}
  </g>;
}

function Notebook() {
  return <>
    <path fill="#565fbc" d="M5 10h22v2h10v-2h22v32H37v2H27v-2H5z"/>
    <path fill="#ffb34d" d="M5 8h22v2h10V8h22v31H37v2H27v-2H5z"/>
    <path fill={cream} d="M8 5h15v2h6v2h6V7h6V5h15v30H39v2H25v-2H8z"/>
    <path fill="#da9f71" d="M30 9h4v29h-4z"/>
    <path fill="#4388b0" d="M11 18h4v4h-4zM19 18h4v4h-4zM13 28h11v2H13z"/>
    <path fill="#ff9460" d="M38 22h4v4h-4zM45 22h4v4h-4zM52 22h3v6h-3z"/>
    <Spark x={42} y={14} color="#eb8546"/>
    <g transform="translate(56 3) rotate(38)">
      <path fill="#6b374b" d="M0 0h7v25H5v3H2v-3H0z"/>
      <path fill={gold} d="M0 3h7v18H0z"/><path fill="#fff7b4" d="M0 4h2v17H0zM1 21h5v3H1z"/>
      <path fill="#ff7a84" d="M0 0h7v4H0z"/>
    </g>
  </>;
}

function World({ moon }: { moon: boolean }) {
  return <g transform="translate(24 23)">
    <circle r="19" fill={moon ? '#737dc3' : '#4850b8'}/>
    <circle cx="-2" cy="-2" r="17" fill={moon ? '#bdceff' : '#398cff'}/>
    <path fill={moon ? '#f5f6ff' : '#8bdeff'} d="M-15-6h3v-5h4v-3h9v-3H-9v3h-4v4h-2z"/>
    {moon ? <>
      <path fill="#868ed4" d="M-7-9h6v6h-6zM3-6h3v3H3zM5 3h5v5H5zM-11 6h5v3h-5z"/>
      <circle fill="none" stroke={mint} strokeWidth="2" cx="20" cy="0" r="10"/>
      <circle fill="none" stroke={gold} strokeWidth="2" cx="20" cy="0" r="15"/>
      <Spark x={20} y={0}/>
    </> : <>
      <path fill="#64e7a3" d="M-14-10h9v4h5v5h-6v4h5v5h-3v5h-4V5h-4V0h-5v-6h3zM4-14h5v3h4v6h-3v4H6v-4H3v-4h4v-2H4zM6 3h4V1h5v7h-4v3H7z"/>
      <path fill="#eef9ff" d="M-13-11h6v-2h5v3h-11zM3 0h11v2H3zM-7 11h9v2h-9z"/>
      <path fill={gold} d="M23-5h3v-3h3v3h-3v3h-3zM21 4h2v5h-2zM26 13h4v2h-4z"/>
      <circle cx="29" cy="5" r="5" fill="#459bff"/><path fill={mint} d="M26 3h4v3h-4z"/>
    </>}
  </g>;
}

function Boot({ color }: { color: string }) {
  return <>
    <path fill={color} d="M1 0h12v12h7v2h4v6H0V6h1z"/>
    <path fill={cream} d="M0 0h14v4H0zM4 6h5v3H4zM14 13h6v2h-6z"/>
    <path fill="#8aa8db" d="M0 18h24v4H0z"/>
    <path fill="#495086" d="M1 22h5v2H1zM9 22h5v2H9zM17 22h5v2h-5z"/>
  </>;
}

function Stomp() {
  return <>
    <path fill="#a73859" d="M0 34h30v6h-5v4H7v-4H0zM38 26h27v6h-5v4H43v-4h-5z"/>
    <path fill="#ff9057" d="M0 33h30v5H0zM38 25h27v5H38z"/>
    <path fill={gold} d="M0 32h30v3H0zM1 24h3v4H1zM29 25h5v3h-5z"/>
    <path fill={mint} d="M38 24h27v3H38zM43 9V5l14-3v14h-6v-4h3V7l-8 1v11h-7v-5h4z"/>
    <g transform="translate(5 4) rotate(9 10 24)"><Boot color="#ff5743"/></g>
  </>;
}

function Storm() {
  return <>
    <circle cx="32" cy="23" r="20" fill="#ac545b"/>
    <path fill="#ffc476" d="M19 8h26v4H19zM13 17h38v6H13zM16 32h32v4H16z"/>
    <path fill="#fff0ba" d="M21 7h22v3H21zM12 20h40v3H12zM24 38h16v2H24z"/>
    <path fill="#5559a3" d="M1 19h5v-6h6V9h7v3h7v3h10v-5h6V7h8v5h6v6h6v7H1z"/>
    <path fill="#a1acf2" d="M6 15v-3h5V8h9v3h6v4h-5v-3h-8v3zM36 12V9h6V6h9v5h4v3h-7v-4h-4v2z"/>
    <path fill={mint} d="M19 17h11l-9 11h8L9 46l6-13H7z"/>
    <path fill={gold} d="M40 16h10l-8 11h9L31 46l6-14h-8z"/>
    <path fill="white" d="M20 18h4L13 30h-2zM41 17h4L34 29h-2z"/>
  </>;
}

function Porthole() {
  return <>
    <circle cx="32" cy="24" r="20" fill="#dc8051"/>
    <circle cx="31" cy="22" r="18" fill={gold}/>
    <ellipse cx="32" cy="24" rx="33" ry="7" fill="none" stroke={cream} strokeWidth="3" transform="rotate(-18 32 24)"/>
    <circle cx="32" cy="24" r="15" fill="#4c5189"/>
    <circle cx="32" cy="24" r="12" fill={ink}/>
    {[0, 180].map(angle =>
      <g key={angle} transform={`rotate(${angle} 32 24) translate(22 19)`}>
        <path fill={angle ? gold : mint} d="M2 0h5v2h2v8H7v2H2v-2H0V2h2z"/>
        <path fill={ink} d="M1 4h2v3H1zM6 4h2v3H6zM3 8h3v2H3z"/>
      </g>)}
  </>;
}

function Gust() {
  return <>
    <circle cx="32" cy="24" r="18" fill="#2983ac"/>
    <circle cx="30" cy="22" r="16" fill="#56d6ce"/>
    <path fill="#a7fff3" d="M17 15h3v-4h6V9h6v4h-8v4h-7z"/>
    <path fill="none" stroke="#d9faff" strokeWidth="3" d="M0 20h42v-3h3v-6h-3V8h-5v3h-2v3M12 26h42v-3h4v-5h-5M6 32h29v3h3v5h-3v2h-6v-3"/>
    <path fill={gold} d="M0 11h3v4H0zM7 11h3v4H7zM48 35h3v4h-3zM54 31h4v10h-4zM61 29h4v14h-4z"/>
  </>;
}

function Landing() {
  return <>
    <circle cx="32" cy="23" r="18" fill="#434bc0"/>
    <path fill="#6393fe" d="M15 17h6v-5h8V9h11v3h-5v4H24v5h-9zM50 24v4H35v-3h7v-1z"/>
    <path fill={cream} d="M27 3h3v33h-3z"/>
    <path fill="#ff8348" d="M30 5h11v3h14l-5 5 5 6H41v-3H30z"/>
    <path fill={gold} d="M30 5h11v3h12v4H41v-2H30z"/>
    <path fill="#646ab6" d="M5 34h53v4h-6v4H41v4H22v-3H10v-4H5z"/>
    <path fill={mint} d="M4 33h55v4H4zM10 37h6v4h-6zM42 37h4v3h-4z"/>
    <Spark x={10} y={14} color={mint}/>
  </>;
}

function Saucepan({ hot }: { hot: boolean }) {
  return <g transform={hot ? undefined : 'translate(64 0) scale(-1 1)'}>
    <path fill={hot ? '#a33a64' : '#87568a'} d="M-2 37h9v-5h9v4h10v-3h13v5h13v-6h8v5h6v9H-2z"/>
    <path fill={hot ? '#ff8c40' : gold} d="M1 41h9v-4h4v5h8v3H9v-2H1zM46 43v-3h8v-4h3v5h6v3H52z"/>
    <path fill="#6d8bc3" d="M12 26h32v12h-4v4H16v-4h-4z"/>
    <path fill="#b4dbfa" d="M15 30h16v9H17v-3h-2zM44 28h17v4H44z"/>
    <path fill="white" d="M10 25h36v4H10zM18 31h4v6h-4z"/>
    <path fill="#ec8257" d="M50 27h13v6H50z"/>
    <g transform={hot ? 'translate(14 0) rotate(8 12 24)' : 'translate(32 -2) rotate(-14 10 24)'}>
      <Boot color={hot ? mint : '#d69aff'}/>
    </g>
    <Spark x={hot ? 42 : 23} y={19} color={gold}/>
    <path fill={gold} d="M5 11h3v6H5zM0 20h6v3H0zM48 13h4v4h-4z"/>
  </g>;
}

function Echo({ vault }: { vault: boolean }) {
  if (vault) return <>
    <circle cx="32" cy="25" r="20" fill="#737ccd"/>
    <circle cx="32" cy="25" r="16" fill="#374377"/>
    <circle cx="32" cy="25" r="11" fill="none" stroke={ink} strokeWidth="4"/>
    <path fill="#9fb6ff" d="M30 10h4v30h-4zM17 23h30v4H17z"/>
    <circle cx="32" cy="25" r="6" fill={ink}/><circle cx="32" cy="25" r="3" fill={mint}/>
    {[0, 1].map(n =>
      <g key={n} transform={n ? 'translate(64 6) scale(-1 1)' : undefined}>
        <path fill={n ? gold : mint} d="M2 3h21v3h3v13h-4v5l-7-5H2v-3H0V6h2z"/>
        <path fill={ink} d="M5 10h3v4H5zM11 7h3v9h-3zM17 9h3v5h-3z"/>
      </g>)}
  </>;

  return <>
    <path fill="#574791" d="M0 8h7V4h13V1h28v3h9v4h7v24h-5v12H5V32H0z"/>
    <path fill="#192052" d="M6 16h5V9h6v6h5V8h6v3h11V8h4v7h6v-4h6v7h4v20H6z"/>
    <path fill="#b698ff" d="M5 36h3V23h3v6h4v7h8v5H5zM45 5h5v6h-2v9h-3zM53 39V27h3v5h4v7z"/>
    <path fill={mint} d="M19 19h4v13h-9v-6h5zM23 17h7v5h-7z"/>
    <path fill="#75b4ff" d="M39 19h4v13h-9v-6h5zM43 17h7v5h-7z"/>
    <path fill="none" stroke="#799cdc" strokeWidth="2" d="M26 25h2v6h-2M30 23h2v10h-2"/>
    <path fill="#4ee4ec" d="M12 37h38v3H12zM22 42h32v2H22z"/>
  </>;
}

function Sun() {
  return <g transform="translate(32 19)">
    <circle r="22" fill="#833a55" opacity=".5"/>
    <circle r="17" fill="#f86d42"/>
    <path fill={gold} d="M-2-23h4v9h-4zM-2 14h4v10h-4zM-25-2h9v4h-9zM16-2h9v4h-9zM-17-17h5v5h-5zM12-17h5v5h-5zM-17 12h5v5h-5zM12 12h5v5h-5z"/>
    <circle r="14" fill={gold}/>
    <circle cx="-1" cy="-1" r="11" fill="#fff197"/>
    <path fill="white" d="M-9-5h3v-3h6v3h-4v3h-2v3h-3z"/>
  </g>;
}

function Doodle({ scene }: { scene: string }) {
  switch (scene) {
    case 'moon': return <World moon/>;
    case 'earth': return <World moon={false}/>;
    case 'mars': return <Stomp/>;
    case 'jupiter': return <Storm/>;
    case 'saturn': return <Porthole/>;
    case 'uranus': return <Gust/>;
    case 'neptune': return <Landing/>;
    case 'pluto': return <Sun/>;
    case 'mercury': return <Saucepan hot={false}/>;
    case 'venus': return <Saucepan hot/>;
    case 'moon:crack': return <Echo vault={false}/>;
    case 'moon:vault': return <Echo vault/>;
    default: return <Notebook/>;
  }
}

// A small sole and a separate heel. Each explorer's trail matches their helmet.
const prints: { color: string; path: Point[] }[] = [
  { color: mint, path: [[58,60],[70,55],[82,60],[94,66],[106,72],[118,74],[130,70],[142,60],[154,52],[166,55],[178,68]] },
  { color: '#ff847a', path: [[54,72],[66,75],[78,71],[90,62],[102,55],[114,51],[126,56],[138,68],[150,75],[162,71],[174,60]] },
  { color: gold, path: [[263,61],[251,57],[239,61],[227,70],[215,74],[203,72],[191,65],[179,54],[167,51],[155,60],[143,71]] },
  { color: '#d19bff', path: [[267,73],[255,75],[243,72],[231,61],[219,54],[207,51],[195,56],[183,65],[171,74],[159,77],[147,67]] },
];

function Celebration() {
  return <>
    {prints.map(({ color, path }) =>
      <g key={color} fill={color}>
        {path.map(([x, y], i) => {
          const [tx, ty] = path[i + 1] ?? path[i - 1];
          const bearing = Math.atan2(ty - y, tx - x) * 180 / Math.PI + (i === path.length - 1 ? 180 : 0);
          return <path key={i} transform={`translate(${x} ${y}) rotate(${bearing}) translate(0 ${i % 2 ? 2 : -2})`}
            d="M-4-2h2v4h-2zM0-3h3v1h1v4H3v1H0z"/>;
        })}
      </g>)}
    <g className="signal-twinkle">
      <path fill={mint} d="M67 8h3v6h-3zM119 32h6v3h-6zM229 8h4v4h-4zM198 25h3v7h-3z"/>
      <path fill="#ff8494" d="M77 23h4v4h-4zM104 17h3v6h-3zM186 5h5v3h-5zM238 34h3v6h-3z"/>
      <Spark x={93} y={32} color={gold}/><Spark x={222} y={29} color={mint}/>
    </g>
  </>;
}

export function SignalMap({ steps, scene, answered }: SignalProps) {
  const count = Math.min(8, Math.max(0, Math.trunc(steps) || 0));
  const reveal = scene === 'pluto';
  const celebrating = reveal && answered;
  return <svg width="100%" viewBox="0 0 320 84" style={{ display: 'block', height: 'auto' }}
    className="signal-map" aria-hidden="true" shapeRendering="crispEdges"
    data-scene={scene} data-steps={count} data-answered={celebrating}>
    <Night/>
    <g opacity={celebrating ? 0.14 : 1}>
      <Trail route={outbound} color={mint} steps={count}/>
      <Trail route={reply} color={gold} steps={count}/>
      {count === 8 && <g transform="translate(160 68)">
        <circle r="9" fill={cream} opacity=".22"/>
        <path fill={cream} d="M-1-7h2v4h2v2h4v2H3v2H1v4h-2V3h-2V1h-4v-2h4v-2h2z"/>
      </g>}
    </g>
    <Rocket/>
    {reveal ? <Rocket visitor/> : <FarStar/>}
    <g transform="translate(128 5)"><Doodle scene={scene}/></g>
    {celebrating && <Celebration/>}
  </svg>;
}
