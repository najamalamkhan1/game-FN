// The real game with bots on the REAL graphics card: frame rate, freezes, and what players, gun and shots add.
//   node tools/mapv2/bench_match.mjs              -> this working copy (BOTS=9, GFX=low|medium|high|ultra)
//   OLD=<commit> node tools/mapv2/bench_match.mjs -> that commit instead
//   PARTS=play,views,close,gun,profile picks parts (also freeze, events; pics and look write pictures to LOOK=<folder>); SHOT=<file.jpg> saves the last view
// Close other game tabs first: two of them share the card and give wrong numbers. Takes about 1.5 minutes.
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '../../../Industrial-District/test/node_modules/playwright-core/index.mjs';
process.env.FIRELINE_HOST = '127.0.0.1'; process.env.PORT = '39178';
let root = fileURLToPath(new URL('../../', import.meta.url));
if (process.env.OLD) { // that commit, unpacked once beside the other temporary files, with this copy's node_modules
  const dir = join(tmpdir(), 'fireline-' + process.env.OLD.replace(/\W/g, ''));
  if (!existsSync(dir)) { mkdirSync(dir); execSync(`git archive ${process.env.OLD.replace(/\W/g, '')} public server shared package.json | tar -x -C "${dir.replaceAll('\\', '/')}"`, { cwd: root, shell: 'bash' }); symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction'); }
  root = dir;
}
const code = (f) => import(pathToFileURL(join(root, f)));
const { Room } = await code('server/room.js');
// the measuring player neither dies nor runs out of rounds, so every part measures the same thing
const { damage, fire } = Room.prototype;
Room.prototype.damage = function (q, dmg, ...r) { if (!q.bot) { q.hp = 100000; damage.call(this, q, dmg, ...r); q.hp = 100; return; } damage.call(this, q, dmg, ...r); };
Room.prototype.fire = function (p, w, ...r) { fire.call(this, p, w, ...r); if (!p.bot) p.mags[p.weapon] = w.mag; };
await code('server/index.js');
const PARTS = (process.env.PARTS || 'play,views,close,gun,profile').split(',');
const VIEWS = { yard: [0, 1.7, 42, 0], yardWest: [12, 1.7, 8, Math.PI / 2], centre: [0, 1.7, 0, Math.PI] };
let browser;
const t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(0) + ' s';
setTimeout(() => { console.log('out of time'); process.exit(1); }, 240000);
try {
  // a profile folder of its own keeps the compiled shaders between runs (the first run is a minute longer)
  browser = await chromium.launchPersistentContext(join(tmpdir(), 'fireline-bench-profile'), { viewport: { width: 1440, height: 810 }, channel: 'chrome', headless: true,
    args: ['--mute-audio', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
  const p = browser.pages()[0] || await browser.newPage();
  p.on('pageerror', (e) => console.log('page error', e.message));
  p.on('console', (m) => { if (m.type() === 'error') console.log('console error', m.text().slice(0, 400)); });
  await p.addInitScript((g) => {
    if (g) localStorage.setItem('fl_settings', JSON.stringify({ gfx: g })); else localStorage.removeItem('fl_settings');
    // the menu's 3D stage would take the whole card while the map loads: slow frames until the match runs
    const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => (window.__uncap ? raf(f) : setTimeout(() => raf(f), 250));
    window.__links = 0; const L = WebGL2RenderingContext.prototype.linkProgram; WebGL2RenderingContext.prototype.linkProgram = function (x) { window.__links++; return L.call(this, x); };
    window.__ev = []; for (const k of ['texImage2D', 'texStorage2D', 'texSubImage2D', 'compressedTexImage2D', 'bufferData', 'renderbufferStorage', 'generateMipmap']) { const f = WebGL2RenderingContext.prototype[k]; WebGL2RenderingContext.prototype[k] = function (...a) { window.__ev.push([performance.now(), k, a[k === 'bufferData' ? 1 : 3]?.byteLength || a[3] || 0]); return f.apply(this, a); }; }
    window.__first = []; const I = WebGL2RenderingContext.prototype.getProgramInfoLog; WebGL2RenderingContext.prototype.getProgramInfoLog = function (x) { const a = performance.now(), r = I.call(this, x); if (window.__game?.inGame) { const src = this.getShaderSource(this.getAttachedShaders(x)[1]) || this.getShaderSource(this.getAttachedShaders(x)[0]); window.__first.push(`${(performance.now() - a).toFixed(0)} ms ${(src.match(/#define SHADER_(TYPE|NAME) .*/g) || []).join(' ')} ${(src.match(/#define (USE|CAMO|NUM_POINT)\S* ?.*/g) || []).join(',').slice(0, 300)}`); } return r; };
  }, process.env.GFX || '');
  await p.goto('http://127.0.0.1:39178/?nolock=1');
  await p.waitForFunction(() => !document.querySelector('#btnCreate').disabled && window.__warmed, null, { timeout: 120000 });
  console.log('menu ready after', at(), '·', await p.evaluate(() => window.__links), 'shaders');
  await p.evaluate((n) => { window.__uncap = 1; const b = document.querySelector('#botCount'); if (![...b.options || []].some((o) => o.value === n) && b.options) b.add(new Option(n, n)); b.value = n; document.querySelector('#btnCreate').click(); }, process.env.BOTS || '9');
  await p.waitForFunction(() => window.__game.inGame && window.__game.alive, null, { timeout: 20000 });
  await p.evaluate(() => { document.querySelector('#pause')?.classList.add('hidden'); window.__fire = false; window.__t = setInterval(() => { const g = window.__game; g.firing = g.alive && window.__fire; if (g.firing) g.mags[g.weapon] = 30; }, 30); });
  // average, slow frames and how many fighters were really drawn
  const run = (ms) => p.evaluate((ms) => new Promise((ok) => { const d = []; let seen = 0, n = 0; const a = performance.now(); let l = a, k = window.__links;
    const f = () => { const t = performance.now(); d.push(t - l); l = t; n++; for (const r of window.__game.remotes.values()) if (r.model.visible) seen++;
      if (t - a < ms) requestAnimationFrame(f); else { d.sort((x, y) => x - y); ok({ ms: (t - a) / n, p95: d[Math.floor(d.length * .95)], worst: d.slice(-3).reverse(), over100: d.filter((x) => x > 100).length, seen: seen / n, links: window.__links - k }); } };
    requestAnimationFrame(f); }), ms);
  const say = (name, r) => console.log(name.padEnd(22), `${r.ms.toFixed(1)} ms (${Math.round(1000 / r.ms)} fps)  slowest 5% ${r.p95.toFixed(0)} ms  worst ${r.worst.map((x) => x.toFixed(0)).join('/')}  frozen ${r.over100}x  fighters drawn ${r.seen.toFixed(1)}  new shaders ${r.links}`);
  const show = (on) => p.evaluate((on) => { for (const r of window.__game.remotes.values()) r.model.traverse((q) => { if (on) q.layers.enable(0); else q.layers.disable(0); }); }, on);
  const pair = async (name) => { const A = [], B = []; let seen = 0; for (let i = 0; i < 3; i++) { const a = await run(1000); A.push(a.ms); seen += a.seen / 3; await show(false); B.push((await run(800)).ms); await show(true); }
    const mid = (v) => v.sort((a, b) => a - b)[1]; console.log(name.padEnd(22), `with players ${mid(A).toFixed(1)} ms (${Math.round(1000 / mid(A))} fps), not drawn ${mid(B).toFixed(1)} ms, fighters drawn ${seen.toFixed(1)}`); };
  if (PARTS.includes('play')) { // the first half minute of a match, turning round slowly and firing half the time
    await p.evaluate(() => { window.__p = setInterval(() => { window.__game.yaw += .02; window.__fire = performance.now() % 4000 < 2000; }, 30); });
    for (let i = 0; i < 3; i++) say(`play, part ${i + 1}`, await run(8000));
    await p.evaluate(() => { clearInterval(window.__p); window.__fire = false; });
  }
  if (PARTS.includes('views')) for (const [name, [x, y, z, yaw]] of Object.entries(VIEWS)) {
    await p.evaluate((v) => { window.__fly = v; }, { x, y, z, yaw, pitch: 0 }); await p.waitForTimeout(800); await pair(name);
  }
  if (PARTS.includes('close')) { // 2.5 m behind a fighter
    await p.evaluate(() => { const f = () => { const r = [...window.__game.remotes.values()].find((q) => q === window.__who && q.buf.at(-1)?.alive) || [...window.__game.remotes.values()].find((q) => q.buf.at(-1)?.alive); window.__who = r; if (r) { const m = r.model, a = m.rotation.y; window.__fly = { x: m.position.x + Math.sin(a) * 2.5, y: m.position.y + 1.5, z: m.position.z + Math.cos(a) * 2.5, yaw: a, pitch: -.1 }; } if (!window.__stop) requestAnimationFrame(f); }; f(); });
    await p.waitForTimeout(500); await pair('close to a fighter');
  }
  await p.evaluate(() => { window.__stop = 1; }); await p.waitForTimeout(100); await p.evaluate(() => { window.__fly = null; });
  const hand = (on) => p.evaluate((on) => { const v = window.__vm(), h = v && (v.holder || v.group); if (h) h.visible = on; }, on);
  if (PARTS.includes('gun')) for (let i = 0; i < 2; i++) {
    await hand(false); say('gun hidden', await run(1200)); await hand(true); say('gun in hand', await run(1200));
    await p.evaluate(() => { window.__fire = true; }); say('firing', await run(2000)); await p.evaluate(() => { window.__fire = false; });
  }
  if (PARTS.includes('profile')) {
    const cdp = await p.context().newCDPSession(p); await p.evaluate(() => { window.__fire = true; });
    await cdp.send('Profiler.enable'); await cdp.send('Profiler.start'); await p.waitForTimeout(4000);
    const { profile } = await cdp.send('Profiler.stop'), dt = profile.timeDeltas, by = new Map(), id = new Map(profile.nodes.map((n) => [n.id, n]));
    profile.samples.forEach((s, i) => { const f = id.get(s).callFrame, k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`; by.set(k, (by.get(k) || 0) + dt[i]); });
    const all = dt.reduce((a, b) => a + b, 0);
    for (const [k, v] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 24)) console.log(`  ${(100 * v / all).toFixed(1).padStart(5)} %  ${k}`);
  }
  if (PARTS.includes('events')) { // what was sent to the card, and what went on in the match, just before each frozen frame
    const out = await p.evaluate(() => new Promise((ok) => { const e = window.__effects, G = window.__game, o = []; for (const k of ['explosion', 'syncSmokes']) { const f = e[k]; e[k] = function (...a) { if (k !== 'syncSmokes' || a[0].length !== e.smokes.size) window.__ev.push([performance.now(), k, 0]); return f.apply(e, a); }; }
      window.__ev.length = 0; window.__p = setInterval(() => { G.yaw += .02; window.__fire = performance.now() % 4000 < 2000; }, 30); const a = performance.now(); let l = a;
      const f = () => { const t = performance.now(); if (t - l > 90 || o.w !== document.querySelector("#game").width) { o.w = document.querySelector("#game").width; const by = {}; for (const [w, k, n] of window.__ev) if (w > l - 120) { by[k] ??= [0, 0]; by[k][0]++; by[k][1] += +n || 0; } o.push(`${((l - a) / 1000).toFixed(1)} s: ${(t - l).toFixed(0)} ms, canvas ${document.querySelector("#game").width}, heap ${(performance.memory.usedJSHeapSize/1e6).toFixed(0)}, alive ${G.alive}, gun ${G.weapon}, dom ${document.body.innerText.length}, smoke ${e.smokes.size}, particles ${e.fx?.n}, drawn ${[...G.remotes.values()].filter((r) => r.model.visible).length} ` + JSON.stringify(by)); } if (window.__ev.length > 4000) window.__ev.splice(0, 2000); l = t; if (t - a < 32000) requestAnimationFrame(f); else { clearInterval(window.__p); window.__fire = false; ok(o); } }; requestAnimationFrame(f); }));
    console.log(out.join('\n'));
  }
  if (PARTS.includes('freeze')) { // what the page was doing during its slowest frames
    const cdp = await p.context().newCDPSession(p); await p.evaluate(() => { window.__p = setInterval(() => { window.__game.yaw += .02; window.__fire = performance.now() % 4000 < 2000; }, 30); });
    await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); await cdp.send('Profiler.start');
    await p.waitForTimeout(16000);
    const { profile } = await cdp.send('Profiler.stop'), id = new Map(profile.nodes.map((n) => [n.id, n])), up = new Map(); for (const n of profile.nodes) for (const c of n.children || []) up.set(c, n.id);
    const stack = (n) => { const o = []; for (let k = n; k; k = up.get(k)) { const f = id.get(k).callFrame; o.push(`${f.functionName || '(anon)'}:${f.lineNumber + 1}`); } return o; };
    let t = profile.startTime, start = t, cur = [], runs = []; // a stretch between two idle or program-only moments is one frame
    profile.samples.forEach((n, i) => { t += profile.timeDeltas[i]; const st = stack(n); const inFrame = st.some((x) => x.startsWith('frame:')); if (profile.timeDeltas[i] > 60000) console.log(`   one sample ${(profile.timeDeltas[i] / 1000).toFixed(0)} ms at ${((t - profile.startTime) / 1e6).toFixed(1)} s: ${st.slice(0, 6).join(' < ')}`);
      if (inFrame) { if (!cur.length) start = t; cur.push([profile.timeDeltas[i], st]); } else if (cur.length) { runs.push([t - start, start, cur]); cur = []; } });
    for (const [d, at0, c] of runs.sort((a, b) => b[0] - a[0]).slice(0, 5)) { const by = new Map(); for (const [w, st] of c) { const k = st.slice(0, 5).join(' < '); by.set(k, (by.get(k) || 0) + w); }
      console.log(` frame ${(d / 1000).toFixed(0)} ms at ${((at0 - profile.startTime) / 1e6).toFixed(1)} s`); for (const [k, v] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 3)) console.log(`     ${(v / 1000).toFixed(0)} ms  ${k}`); }
    await p.evaluate(() => { clearInterval(window.__p); window.__fire = false; });
  }
  if (PARTS.includes('pics')) for (const [name, v] of Object.entries({ factory: [-4, 1.7, 22, 1.05], hall: [26, 1.7, -12, Math.PI], metro: [5.5, -3.4, 19, 0] })) { // the same places, to compare levels
    await p.evaluate((v) => { window.__fly = { x: v[0], y: v[1], z: v[2], yaw: v[3], pitch: -.05 }; }, v); await p.waitForTimeout(1200); writeFileSync(join(process.env.LOOK, `${name}_${process.env.GFX || 'medium'}.jpg`), await p.screenshot({ type: 'jpeg', quality: 90 })); console.log(name, (await run(1200)).ms.toFixed(1), 'ms'); await p.evaluate(() => { window.__fly = null; });
  }
  if (PARTS.includes('switch')) { // every level chosen from the pause menu in the middle of a match, a grenade after each
    for (const g of ['high', 'ultra', 'low', 'medium']) { await p.evaluate((g) => { document.querySelector('#pause').classList.remove('hidden'); document.querySelector(`#pause [data-gfx=${g}]`).click(); }, g); const a = await run(1500);
      if (process.env.LOOK && g === 'ultra') writeFileSync(join(process.env.LOOK, 'pause.jpg'), await p.screenshot({ type: 'jpeg', quality: 88 }));
      await p.evaluate(() => { document.querySelector('#pause').classList.add('hidden'); const b = window.__game.body; window.__effects.explosion(b.x - Math.sin(window.__game.yaw) * 6, 0, b.z - Math.cos(window.__game.yaw) * 6); }); say(g + ': change', a); await p.waitForTimeout(130); if (process.env.LOOK) writeFileSync(join(process.env.LOOK, `boom_${g}.jpg`), await p.screenshot({ type: 'jpeg', quality: 88 })); say(g + ': play', await run(2500)); }
  }
  if (PARTS.includes('look')) { // pictures into the folder LOOK: hit, aiming and firing, each gun
    const pic = async (n) => writeFileSync(join(process.env.LOOK, n + '.jpg'), await p.screenshot({ type: 'jpeg', quality: 88 }));
    // a picture of a chosen moment: the game's own clock stands still from the frame that drew it
    await p.evaluate(() => { const raf = window.requestAnimationFrame; window.__hold = 0; window.requestAnimationFrame = (f) => raf(function g(t) { if (window.__hold > 1) return raf(g); f(t); if (window.__hold === 1 && f.name === 'frame') window.__hold = 2; }); });
    const moment = async (n, before) => { await p.evaluate(before); await p.waitForFunction(() => window.__hold === 2, null, { timeout: 4000 }).catch(() => {}); await pic(n); await p.evaluate(() => { window.__hold = 0; }); };
    await p.evaluate(() => { window.__fire = false; });
    for (const g of (process.env.GUNS || 'ar,shotgun,sniper').split(',')) {
      await p.evaluate((g) => { window.__gun?.(g); }, g); await p.waitForTimeout(900);
      for (const k of [1, 2, 3]) await moment(`fire_${g}_${k}`, () => { const G = window.__game; G.pitch = -.05; G.nextFire = 0; G.triggerReleased = true; if (window.__shoot) setTimeout(window.__shoot, 0); else window.__fire = true; const s = G.shotN | 0; const w = () => { if ((G.shotN | 0) > s) { window.__hold = window.__shoot ? 1 : 2; window.__fire = false; } else setTimeout(w, 0); }; w(); });
    }
    await p.evaluate(() => { window.__hurt?.hit(34, [window.__game.body.x + 9, window.__game.body.z - 9]); }); await p.waitForTimeout(120); await pic('hit');
    await p.evaluate(() => { const G = window.__game; G.adsHeld = true; }); await p.waitForTimeout(700); await p.evaluate(() => { window.__fire = true; }); await p.waitForTimeout(400); await pic('aim_fire');
    await p.evaluate(() => { window.__fire = false; window.__game.adsHeld = false; });
  }
  if (process.env.SHOT) writeFileSync(process.env.SHOT, await p.screenshot({ type: 'jpeg', quality: 85 }));
  const first = await p.evaluate(() => window.__first); if (first.length) console.log('shaders first used during the match:\n  ' + first.join('\n  '));
  console.log('done after', at());
} catch (e) { console.log(e.message); } finally { await browser?.close(); process.exit(0); }
