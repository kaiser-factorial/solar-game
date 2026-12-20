// Run from the checkout root with node --test scripts/input/visit.test.cjs.
// Use the installed TypeScript compiler and real event emitter. Stub Phaser's
// keyboard plugin and the browser event targets so no game or server is needed.
const assert = require('node:assert/strict');
const { test, afterEach } = require('node:test');
const { readFileSync } = require('node:fs');
const ts = require('typescript');
const EE = require('eventemitter3');

// Transpile only these modules. Fail if the input boundary starts depending
// on another module instead of initializing unrelated app services here.
function load(name, deps = {}) {
  const code = ts.transpileModule(readFileSync('src/input/' + name + '.ts', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  }).outputText;
  const exp = {};
  new Function('exports', 'require', code)(exp, k => {
    if (!Object.hasOwn(deps, k)) {
      throw Error(k);
    }
    return deps[k];
  });
  return exp;
}

class Target extends EE {
  addEventListener(type, func) { this.on(type, func); }
  removeEventListener(type, func) { this.off(type, func); }
}

class Pad extends Target {
  dataset = {};
  captured = new Set();
  setPointerCapture(id) { this.captured.add(id); }
  hasPointerCapture(id) { return this.captured.has(id); }
  releasePointerCapture(id) { this.captured.delete(id); }
  closest(selector) { return this.kind && selector.includes(this.kind); }
}
global.window = new Target();
global.document = new Target();
global.HTMLElement = Pad;
window.screen = { orientation: new Target() };
const phaser = { default: { Input: { Keyboard: { JustDown: k => !!k.pressed } } } };
const { createInputSource, getActiveInput, createControls } = load('manager', {
  './source': load('source'),
  './keyboard': load('keyboard', { phaser }),
});
const game = {};
const scene = () => ({ game, events: new EE() });
const setup = () => createInputSource(scene());
const key = (code, fields = {}) => window.emit('keydown', { code, preventDefault() { }, ...fields });
const up = code => window.emit('keyup', { code });
const press = (id, name, target = new Pad()) => { getActiveInput(game).pressPointer(id, name, target); return target; };
const neutral = { moveX: 0, aimX: 0, aimY: 0, presses: [], ui: [] };

afterEach(() => {
  getActiveInput(game)?.destroy();
  for (const e of [window, window.screen.orientation, document])
    assert.deepEqual(e.eventNames(), []);
  document.hidden = false;
});

test('legacy keyboard adapter remains available', () => {
  const keys = new Proxy({ RIGHT: { isDown: true }, J: { pressed: true } }, { get: (o, k) => o[k] || {} });
  const pad = createControls({ input: { keyboard: { addKeys: () => keys } } });
  assert.deepEqual(pad.update(), { moveX: 1, aimX: 1, aimY: 0, jump: false, attack: true, interact: false });
});

test('keyboard movement, shortcuts and opposite directions', () => {
  const s = setup();
  key('KeyA');
  key('ArrowUp');
  assert.deepEqual(s.sample(1), { ...neutral, moveX: -1, aimX: -1, aimY: -1, presses: ['jump'] });
  key('ArrowRight');
  key('KeyS');
  assert.deepEqual(s.sample(2), neutral);
  up('KeyA');
  up('ArrowUp');
  assert.deepEqual(s.sample(3), { ...neutral, moveX: 1, aimX: 1, aimY: 1 });
  s.reset('scene');
  key('KeyW');
  key('KeyD');
  assert.deepEqual(s.sample(4), { ...neutral, moveX: 1, aimX: 1, aimY: -1, presses: ['jump'] });
});

test('discrete shortcuts and UI retain order, do not repeat, and drain once', () => {
  const s = setup();
  for (const code of ['Space', 'KeyX', 'KeyJ', 'KeyE', 'KeyB', 'KeyF', 'KeyI', 'KeyL', 'Escape', 'KeyM']) {
    key(code);
    key(code);
    key(code, { repeat: true });
    up(code);
  }
  assert.deepEqual(s.sample(123), { ...neutral, presses: ['jump', 'attack', 'attack', 'interact', 'blast', 'eat'], ui: ['inventory', 'journal', 'pause', 'toggleSound'] });
  key('KeyF');
  assert.deepEqual(s.sample(123), neutral);
  assert.deepEqual(s.sample(124).presses, ['eat']);
  assert.deepEqual(s.sample(125), neutral);
});

test('typing, focus and browser shortcuts never issue actions', () => {
  const s = setup();
  for (const kind of ['input', 'textarea', 'select', 'dialog'])
    key('KeyX', { target: Object.assign(new Pad(), { kind }) });
  key('KeyB', { ctrlKey: true });
  key('Space', { target: Object.assign(new Pad(), { kind: 'button' }) });
  key('KeyF', { target: Object.assign(new Pad(), { isContentEditable: true }) });
  key('KeyM', { metaKey: true });
  key('KeyE', { defaultPrevented: true });
  assert.deepEqual(s.sample(1), neutral);
});

test('three pointers and hybrid keyboard: hold right, jump, strike and aim', () => {
  const s = setup(), d = press(13, 'right');
  press(42, 'jump');
  press(9, 'attack');
  key('KeyS');
  assert.deepEqual(s.sample(1), { ...neutral, moveX: 1, aimX: 1, aimY: 1, presses: ['jump', 'attack'] });
  window.emit('pointercancel', { pointerId: 42 });
  up('KeyS');
  assert.deepEqual(s.sample(2), { ...neutral, moveX: 1, aimX: 1 });
  assert(d.hasPointerCapture(13));
  d.emit('lostpointercapture', { pointerId: 13 });
  assert.deepEqual(s.sample(3), neutral);
});

test('a canceled press is removed without stealing a completed quick tap', () => {
  const s = setup();
  press(1, 'eat');
  window.emit('pointerup', { pointerId: 1 });
  press(1, 'eat');
  window.emit('pointercancel', { pointerId: 1 });
  press(3, 'journal');
  window.emit('pointerup', { pointerId: 3 });
  press(4, 'up');
  assert.deepEqual(s.sample(1), { ...neutral, aimY: -1, presses: ['eat'], ui: ['journal'] });
});

test('dialog and interaction buttons wait for release while movement and combat start immediately', () => {
  const s = setup();
  press(1, 'right');
  press(2, 'attack');
  press(3, 'toggleSound');
  const held = { ...neutral, aimX: 1, moveX: 1 };
  assert.deepEqual(s.sample(1), { ...held, assistAim: true, presses: ['attack'], ui: ['toggleSound'] });
  let tick = 1;
  for (const control of ['inventory', 'journal', 'pause', 'interact']) {
    press(4, control);
    assert.deepEqual(s.sample(++tick), held);
    window.emit('pointerup', { pointerId: 4 });
    window.emit('pointerup', { pointerId: 4 });
    const event = control === 'interact' ? { presses: [control] } : { ui: [control] };
    assert.deepEqual(s.sample(++tick), { ...held, ...event });
    assert.deepEqual(s.sample(++tick), held);
  }
});

test('a canceled or interrupted finger cannot open a dialog on release', () => {
  const s = setup();
  press(4, 'journal');
  window.emit('pointercancel', { pointerId: 4 });
  press(5, 'pause').emit('lostpointercapture', { pointerId: 5 });
  press(6, 'inventory');
  press(7, 'interact');
  s.reset('rotate');
  for (const pointerId of [4, 5, 6, 7]) window.emit('pointerup', { pointerId });
  assert.deepEqual(s.sample(1), neutral);
  getActiveInput(game).tap('journal');
  assert.deepEqual(s.sample(2), { ...neutral, ui: ['journal'] });
  assert.deepEqual(s.sample(3), neutral);
});

test('two pointers on one pad are independently released', () => {
  const s = setup();
  const p = press(1, 'left');
  press(2, 'left', p);
  window.emit('pointerup', { pointerId: 1 });
  assert.equal(s.sample(1).moveX, -1);
  assert.equal(p.dataset.pressed, 'true');
  window.emit('pointerup', { pointerId: 2 });
  assert.deepEqual(s.sample(2), neutral);
  assert.equal(p.dataset.pressed, undefined);
});

for (const reason of ['cancel', 'blur', 'rotate', 'menu', 'scene', 'hidden', 'legacyOrientation']) {
  test('reset on ' + reason + ' drops held and queued state and releases capture', () => {
    const s = setup();
    key('KeyF');
    key('KeyA');
    const p = press(4, 'inventory');
    press(6, 'right');
    if (reason === 'blur')
      window.emit('blur');
    else if (reason === 'hidden') {
      document.hidden = true;
      document.emit('visibilitychange');
      document.hidden = false;
    }
    else if (reason === 'rotate')
      window.screen.orientation.emit('change');
    else if (reason === 'legacyOrientation')
      window.emit('orientationchange');
    else
      s.reset(reason);
    assert.equal(p.captured.size, 0);
    assert.deepEqual(p.eventNames(), []);
    key('KeyF', { repeat: true });
    key('KeyA', { repeat: true });
    assert.deepEqual(s.sample(2), neutral);
    up('KeyF');
    key('KeyF');
    assert.deepEqual(s.sample(3).presses, ['eat']);
  });
}

test('Planet to Room to Planet, late shutdown cannot detach new owner', () => {
  const planet = scene(), room = scene();
  const a = createInputSource(planet);
  const p = press(1, 'attack');
  key('ArrowRight');
  planet.events.emit('sleep');
  assert.equal(p.captured.size, 0);
  assert.equal(getActiveInput(game), undefined);
  const b = createInputSource(room);
  key('KeyX');
  assert.deepEqual(a.sample(3), neutral);
  assert.deepEqual(b.sample(3).presses, ['attack']);
  room.events.emit('pause');
  assert.equal(getActiveInput(game), undefined);
  room.events.emit('resume');
  assert.equal(getActiveInput(game), b);
  press(1, 'up');
  planet.events.emit('wake');
  room.events.emit('shutdown');
  b.destroy();
  assert.equal(getActiveInput(game), a);
  assert.deepEqual(a.sample(4), neutral);
  assert.deepEqual(room.events.eventNames(), []);
  planet.events.emit('destroy');
  assert.deepEqual(planet.events.eventNames(), []);
  assert.equal(getActiveInput(game), undefined);
});

test('scene cycling does not multiply handlers or trap stale input', () => {
  for (let i = 0; i < 12; i++) {
    const owner = scene();
    const s = createInputSource(owner);
    key('KeyL');
    assert.deepEqual(s.sample(i).ui, ['journal']);
    assert.equal(window.listenerCount('keydown'), 1);
    owner.events.emit('shutdown');
    s.destroy();
    assert.deepEqual(owner.events.eventNames(), []);
  }
});

test('assistive activation is a single tick and cannot cross a reset', () => {
  const s = setup();
  const input = getActiveInput(game);
  input.tap('right');
  input.tap('jump');
  assert.deepEqual(s.sample(1), { ...neutral, moveX: 1, aimX: 1, presses: ['jump'] });
  assert.deepEqual(s.sample(2), neutral);
  input.tap('inventory');
  input.tap('left');
  input.reset('menu');
  assert.deepEqual(s.sample(3), neutral);
});

test('only a touch sword press asks for help, once, unless explicitly aiming', () => {
  const s = setup();
  press(1, 'attack');
  window.emit('pointerup', { pointerId: 1 });
  assert.equal(s.sample(1).assistAim, true);
  assert.deepEqual(s.sample(2), neutral);
  key('KeyX');
  assert.deepEqual(s.sample(3), { ...neutral, presses: ['attack'] });
  up('KeyX');
  s.tap('attack');
  assert.equal(s.sample(4).assistAim, true);
  press(2, 'attack');
  window.emit('pointercancel', { pointerId: 2 });
  assert.deepEqual(s.sample(5), neutral);
});

test('assisted swings respect reach, facing and disabled bodies', () => {
  const { assistedSwordAim } = load('swordAim', { '../systems/balance': { BALANCE: { attackReach: 40 } } });
  const player = { facing: 1, body: { center: { x: 0, y: 0 }, top: -21, bottom: 21 } };
  const enemy = (x, y) => ({ active: true, body: { enable: true, top: y-10, bottom: y+10, left: x-10, right: x+10 } });
  const aim = (...list) => assistedSwordAim(player, { getChildren: () => list });
  const above = enemy(0, -50);
  assert.equal(aim(above), -1);
  assert.equal(aim(enemy(0, 50)), 1);
  assert.equal(aim(enemy(0, 90)), 0);
  assert.equal(aim(above, enemy(40, 0)), 0);
  player.facing = -1;
  assert.equal(aim(above, enemy(40, 0)), -1);
  above.body.enable = false;
  assert.equal(aim(above), 0);
});
