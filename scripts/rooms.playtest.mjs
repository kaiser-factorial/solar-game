// Standalone room test. No dev server, live account, storage or network required.
// BROWSER_EXECUTABLE=/path/to/chrome node scripts/rooms.playtest.mjs
import { strict as assert } from 'node:assert';
import { build } from 'esbuild';
const { default: puppeteer } = await import(process.env.PUPPETEER_MODULE || 'puppeteer-core');

const bundle = await build({
  write: false, bundle: true, platform: 'browser', stdin: {
    resolveDir: process.cwd(),
    contents: `
      import Phaser from 'phaser';
      import { makeCoreTextures } from './src/systems/textures';
      import { MOON_SECRETS } from './src/rooms/moon';
      import { MoonGate } from './src/rooms/MoonGate';
      import { SecretRoomScene } from './src/rooms/SecretRoom';
      class Surface extends Phaser.Scene {
        constructor() { super('Surface') }
        create() {
          makeCoreTextures(this);
          for (const [i,d] of MOON_SECRETS.entries()) {
            const x = 227 + i * 506;
            const door = new MoonGate(this, d, x, 280, false, false);
            door.hint(true, !i);
            new MoonGate(this, d, x - 86, 280, true, false);
            new MoonGate(this, d, x + 86, 280, true, true);
          }
        }
      }
      const game = window.testGame = new Phaser.Game({
        type: Phaser.AUTO, width: 960, height: 540, pixelArt: true, backgroundColor: '#0b0d1a',
        scene: [Surface, SecretRoomScene], physics: {default: 'arcade'},
      });
      const r = () => game.scene.getScene('SecretRoom');
      window.enter = (index, completed, failedWrite) => {
        const secret = MOON_SECRETS[index];
        const origin = {actorId:'scout', worldId:secret.roomId, visitId:'v1'};
        const trace = window.trace = {claims:[], resets:[], stops:0, events:[], damage:[], jumps:[], meals:[]};
        window.action = '';
        window.move = '';
        game.scene.start('SecretRoom', {
          secret, origin, completed,
          onUI: commands=>trace.events.push(...commands),
          makePlayer: () => ({
            actorId:'scout', profileId:'test', character:{skin:0,hair:1,suit:2,visor:0,accessory:0,pattern:0},
            progress:{
              snapshot:()=>({ planets:{} }),
              hasAbility:()=>true,
              eat:item=>{trace.meals.push(item);return {kind:'healed',id:item}},
              claim:(visit,id)=>{
                if (visit!==origin || id!==secret.rewardId) throw Error('wrong claim source');
                trace.claims.push(id);
                return failedWrite?'storage-error':'granted';
              },
              damage:n=>{trace.damage.push(n);return 'dead'},
            },
            input:{
              reset:reason=>trace.resets.push(reason),
              destroy:()=>trace.stops++,
              sample:()=>{
                const p = r().player;
                const jump = window.move==='climb' && p.x<690 && p.body.blocked.down;
                if (jump) trace.jumps.push([Math.round(p.x),Math.round(p.y)]);
                const moveX = window.move && p.x<782 ? 1 : 0;
                const ui = window.action==='journal'?['journal']:[];
                const presses = jump?['jump']:ui.length?[]:[window.action].filter(Boolean);
                window.action='';
                return {moveX,aimX:moveX,aimY:0,ui,presses};
              },
            }
          }),
          leave:died=>{trace.died=died;game.scene.stop('SecretRoom')},
        });
      };
    `,
  },
});
const browser = await puppeteer.launch({
  executablePath: process.env.BROWSER_EXECUTABLE,
  headless: true,
  args: JSON.parse(process.env.ROOMS_BROWSER_ARGS || '[]'),
});
const errors = [];
try {
  const page = await browser.newPage();
  page.on('pageerror', e => {errors.push(e.message); console.error(e.message)});
  await page.setRequestInterception(true);
  page.on('request', req => /^(blob|data):/.test(req.url()) ? req.continue() : req.abort());
  console.log(await browser.version());
  await page.setViewport({width:960,height:540});
  await page.setContent('<style>body{margin:0}</style>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const wait = fn => page.waitForFunction(fn, {timeout:12000});
  const shot = async name => {
    if (process.env.ROOMS_SHOTS) await page.screenshot({path: process.env.ROOMS_SHOTS + name + '.png'});
  };
  const enter = async (index, solved=false, fail=false) => {
    await page.evaluate((...a)=>window.enter(...a),index,solved,fail);
    await wait(()=>testGame.scene.isActive('SecretRoom') && testGame.scene.getScene('SecretRoom').player?.body.blocked.down);
    assert.equal(await page.evaluate(()=>testGame.events.listenerCount('ss-eat')),1);
  };
  const leave = async died => {
    if (!died) await page.evaluate(()=>{window.action='interact'});
    await wait(()=>!testGame.scene.isActive('SecretRoom'));
    const t = await page.evaluate(()=>trace);
    assert.equal(t.resets[0], 'scene');
    assert.equal(t.stops, 1);
    assert.equal(await page.evaluate(()=>!!testGame.scene.getScene('SecretRoom').scout), false);
    assert.equal(t.died, died);
    assert.equal(await page.evaluate(()=>testGame.events.listenerCount('ss-eat')),0);
    return t;
  };
  await wait(()=>window.testGame?.scene.isActive('Surface'));
  await shot('gates');
  for (const [i,id] of ['crack','vault'].entries()) {
    await enter(i);
    await shot(id);
    await page.evaluate(()=>{window.action='journal';testGame.events.emit('ss-eat','berry')});
    await wait(()=>trace.events.length>0);
    const early=await leave(false);
    assert.deepEqual(early.claims, []);
    assert.deepEqual(early.meals, ['berry']);
    assert.deepEqual(early.events, ['journal']);

    for (const solved of [false,true]) {
      await enter(i,solved);
      await page.evaluate(()=>{window.move='climb'});
      await wait(()=>{
        const p=testGame.scene.getScene('SecretRoom').player;
        return p.x>=780 && p.body.blocked.down;
      });
      await new Promise(resolve=>setTimeout(resolve,450));
      await shot(id+'-arrival');
      const t = await page.evaluate(()=>trace);
      console.log(id,solved?'revisit':'first visit', t);
      assert.deepEqual(t.damage, []);
      assert.deepEqual(t.claims, solved?[]:['moon:reward:'+id]);
      await leave(false);
    }
  }
  await enter(1);
  await page.evaluate(()=>{window.move='walk'});
  const dead = await leave(true);
  assert.deepEqual(dead.damage,[0.5]);
  assert.deepEqual(dead.claims,[]);
  await enter(0,false,true);
  await page.evaluate(()=>{window.move='climb'});
  await wait(()=>trace.claims.length>0);
  await new Promise(resolve=>setTimeout(resolve,500));
  assert.deepEqual(await page.evaluate(()=>trace.claims),['moon:reward:crack']);
  assert.equal(await page.evaluate(()=>testGame.scene.getScene('SecretRoom').claimed),false);
  assert.deepEqual(errors,[]);
  console.log('PASS: early exits, arrival and revisit both rooms, death, failed storage, listener cleanup');
} finally {
  await browser.close();
}
