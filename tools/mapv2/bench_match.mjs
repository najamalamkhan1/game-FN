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
const VIEWS = { yard: [0, 1.7, 42, 0], yardWest: [12, 1.7, 8, Math.PI / 2], centre: [0, 1.7, 0, Math.PI], metro: [5.5, -3.4, 19, 0] };
let browser;
const t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(0) + ' s';
setTimeout(() => { console.log('out of time'); process.exit(1); }, 240000);
try {
  // a profile folder of its own keeps the compiled shaders between runs (the first run is a minute longer)
  browser = await chromium.launchPersistentContext(join(tmpdir(), 'fireline-bench-profile'), { viewport: { width: 1440, height: 810 }, channel: 'chrome', headless: true,
    args: ['--mute-audio', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', ...(process.env.UNCAP ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] }); // UNCAP=1 lifts the limit of 60, but then unshown frames pile up at the card and cause freezes no player has
  const p = browser.pages()[0] || await browser.newPage();
  p.on('pageerror', (e) => console.log('page error', e.message));
  p.on('console', (m) => { if (m.type() === 'error') console.log('console error', m.text().slice(0, 400)); });
  await p.addInitScript((g) => {
    if (!window.name) { window.name = 'bench'; localStorage.removeItem('fl_quality'); } // each run starts at the level's full resolution, unless KEEP='{"level":"medium","quality":0.84}' gives one
    if (g) localStorage.setItem('fl_settings', JSON.stringify(g)); else localStorage.removeItem('fl_settings');
    // the menu's 3D stage would take the whole card while the map loads: slow frames until the match runs
    const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => (window.__uncap ? raf(f) : setTimeout(() => raf(f), 250));
    window.__links = 0; const L = WebGL2RenderingContext.prototype.linkProgram; WebGL2RenderingContext.prototype.linkProgram = function (x) { window.__links++; return L.call(this, x); };
    window.__ev = []; for (const k of ['texImage2D', 'texStorage2D', 'texSubImage2D', 'compressedTexImage2D', 'bufferData', 'renderbufferStorage', 'generateMipmap']) { const f = WebGL2RenderingContext.prototype[k]; WebGL2RenderingContext.prototype[k] = function (...a) { window.__ev.push([performance.now(), k, a[k === 'bufferData' ? 1 : 3]?.byteLength || a[3] || 0]); return f.apply(this, a); }; }
    window.__first = []; const I = WebGL2RenderingContext.prototype.getProgramInfoLog; WebGL2RenderingContext.prototype.getProgramInfoLog = function (x) { const a = performance.now(), r = I.call(this, x); if (window.__game?.inGame) { const src = this.getShaderSource(this.getAttachedShaders(x)[1]) || this.getShaderSource(this.getAttachedShaders(x)[0]); window.__first.push(`${(performance.now() - a).toFixed(0)} ms ${(src.match(/#define SHADER_(TYPE|NAME) .*/g) || []).join(' ')} ${(src.match(/#define (USE|CAMO|NUM_POINT)\S* ?.*/g) || []).join(',').slice(0, 300)}`); } return r; };
    // SKIN=night: the player wears it wherever a fighter has it (freezes on taking a gun in hand)
    for (const f of ['sarge', 'dash', 'atlas', 'breach', 'whisper']) if (g?.skin) localStorage.setItem('fl_skin_' + f, g.skin); else localStorage.removeItem('fl_skin_' + f);
  }, process.env.GFX || process.env.MODE || process.env.SKIN ? { skin: process.env.SKIN, gfx: process.env.GFX || 'medium', mode: process.env.MODE || 'tdm' } : null);
  await p.goto('http://127.0.0.1:39178/?nolock=1');
  if (process.env.KEEP) { await p.evaluate((q) => localStorage.setItem('fl_quality', q), process.env.KEEP); await p.reload(); }
  await p.waitForFunction(() => !document.querySelector('#btnCreate').disabled && window.__warmed, null, { timeout: 120000 });
  console.log('menu ready after', at(), '·', await p.evaluate(() => window.__links), 'shaders');
  if (process.env.PICK) { // PICK=0: a skin is chosen in the menu, and Play pressed that many ms later
    await p.evaluate(() => [...document.querySelectorAll('#skinList .skin')].at(-1).click()); await p.waitForTimeout(+process.env.PICK);
  }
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
  if (PARTS.includes('memory')) { // pictures and geometry kept on the card, the biggest first
    console.log(await p.evaluate(() => { const seen = new Map(), geo = new Set(); let g = 0;
      const tex = (t, who) => { const im = t.image, w = im?.width || 0, h = im?.height || 0; if (!w || seen.has(t.source.uuid)) return; const c = t.isCompressedTexture; seen.set(t.source.uuid, [w * h * (c ? 1 : 4) * (t.generateMipmaps || c ? 1.33 : 1) / 1e6, `${w}x${h} ${c ? 'compressed ' : ''}${t.name || ''} ${who}`]); };
      window.__scene.traverse((o) => { if (o.geometry && !geo.has(o.geometry)) { geo.add(o.geometry); for (const a of Object.values(o.geometry.attributes)) g += a.array?.byteLength || 0; g += o.geometry.index?.array.byteLength || 0; } for (const m of [].concat(o.material || [])) for (const v of [...Object.values(m), ...Object.values(m.userData?.uniforms || {}).map((u) => u?.value)]) if (v?.isTexture) tex(v, m.name || o.name); });
      const l = [...seen.values()].sort((a, b) => b[0] - a[0]); return `pictures ${l.length}, ${l.reduce((s, x) => s + x[0], 0).toFixed(0)} MB; geometry ${(g / 1e6).toFixed(0)} MB\n` + l.slice(0, 14).map((x) => x[0].toFixed(0) + ' MB ' + x[1]).join('\n') + '\nsizes ' + JSON.stringify(l.reduce((o, x) => { const k = x[1].split(' ')[0]; o[k] = (o[k] || 0) + 1; return o; }, {})); }));
  }
  if (PARTS.includes('trace')) { // Chrome's own record of the browser and the graphics process: what each of them did in the slowest frames (TRACE=<file> keeps it)
    const cdp = await p.context().newCDPSession(p);
    await p.evaluate(() => { window.__p = setInterval(() => { window.__game.yaw += .02; window.__fire = performance.now() % 4000 < 2000; }, 30); let l = performance.now(); const f = () => { const t = performance.now(); if (t - l > 90) performance.measure('SLOW', { start: l, end: t }); l = t; requestAnimationFrame(f); }; requestAnimationFrame(f); });
    await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { recordMode: 'recordUntilFull', includedCategories: ['blink.user_timing', 'gpu', 'gpu.angle', 'viz', 'disabled-by-default-gpu.service', 'disabled-by-default-gpu.angle'] } });
    await p.waitForTimeout(+process.env.SECS * 1000 || 16000);
    const all = []; cdp.on('Tracing.dataCollected', (m) => { for (const e of m.value) all.push(e); });
    const end = new Promise((ok) => cdp.once('Tracing.tracingComplete', ok)); await cdp.send('Tracing.end'); await end;
    if (process.env.TRACE) writeFileSync(process.env.TRACE, '{"traceEvents":[' + all.map((e) => JSON.stringify(e)).join(',\n') + ']}'); console.log('trace of', all.length, 'events'); await p.evaluate(() => clearInterval(window.__p));
  }
  if (PARTS.includes('events')) { // what was sent to the card, and what went on in the match, just before each frozen frame
    const out = await p.evaluate(([still, secs]) => new Promise((ok) => { const e = window.__effects, G = window.__game, o = []; for (const k of ['explosion', 'syncSmokes']) { const f = e[k]; e[k] = function (...a) { if (k !== 'syncSmokes' || a[0].length !== e.smokes.size) window.__ev.push([performance.now(), k, 0]); return f.apply(e, a); }; }
      if (still === 2) window.__scene.visible = false; // STILL=1 does not turn, 2 draws no map, 3 shrinks every picture to a quarter
      if (still === 3) { const done = new Set(); window.__scene.traverse((o) => { for (const m of [].concat(o.material || [])) for (const t of Object.values(m)) if (t?.isTexture && !t.isCompressedTexture && !t.isRenderTargetTexture && !t.isDataTexture && t.image?.width >= 256 && !done.has(t)) { done.add(t); const c = document.createElement('canvas'); c.width = t.image.width / 4; c.height = t.image.height / 4; try { c.getContext('2d').drawImage(t.image, 0, 0, c.width, c.height); } catch { continue; } t.dispose(); t.source = new t.source.constructor(c); t.needsUpdate = true; } }); } window.__ev.length = 0; window.__p = setInterval(() => { G.yaw += still === 1 ? 0 : .02; window.__fire = performance.now() % 4000 < 2000; }, 30); const a = performance.now(); let l = a;
      const f = () => { const t = performance.now(); if (t - l > 90 || o.w !== document.querySelector("#game").width) { o.w = document.querySelector("#game").width; const by = {}; for (const [w, k, n] of window.__ev) if (w > l - 120) { by[k] ??= [0, 0]; by[k][0]++; by[k][1] += +n || 0; } o.push(`${((l - a) / 1000).toFixed(1)} s: ${(t - l).toFixed(0)} ms, yaw ${(((G.yaw % 6.283) + 6.283) % 6.283).toFixed(2)}, canvas ${document.querySelector("#game").width}, heap ${(performance.memory.usedJSHeapSize/1e6).toFixed(0)}, alive ${G.alive}, gun ${G.weapon}, dom ${document.body.innerText.length}, smoke ${e.smokes.size}, particles ${e.fx?.n}, drawn ${[...G.remotes.values()].filter((r) => r.model.visible).length} ` + JSON.stringify(by)); } if (window.__ev.length > 4000) window.__ev.splice(0, 2000); l = t; if (t - a < secs * 1000) requestAnimationFrame(f); else { clearInterval(window.__p); window.__fire = false; ok(o); } }; requestAnimationFrame(f); }), [+process.env.STILL || 0, +process.env.SECS || 32]);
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
  if (PARTS.includes('pics')) for (const [name, v] of Object.entries({ yard: [0, 1.7, 42, 0], factory: [-4, 1.7, 22, 1.05], hall: [26, 1.7, -12, Math.PI], metro: [5.5, -3.4, 19, 0] })) { // the same places, to compare levels
    await p.evaluate((v) => { window.__fly = { x: v[0], y: v[1], z: v[2], yaw: v[3], pitch: -.05 }; }, v); await p.waitForTimeout(1200); writeFileSync(join(process.env.LOOK, `${name}_${process.env.GFX || 'medium'}.jpg`), await p.screenshot({ type: 'jpeg', quality: 90 })); console.log(name, (await run(1200)).ms.toFixed(1), 'ms'); await p.evaluate(() => { window.__fly = null; });
  }
  if (PARTS.includes('switch')) { // every level chosen from the pause menu in the middle of a match, a grenade after each
    for (const g of ['high', 'ultra', 'low', 'medium']) { await p.evaluate((g) => { document.querySelector('#pause').classList.remove('hidden'); document.querySelector(`#pause [data-gfx=${g}]`).click(); }, g); const a = await run(1500);
      if (process.env.LOOK && g === 'ultra') writeFileSync(join(process.env.LOOK, 'pause.jpg'), await p.screenshot({ type: 'jpeg', quality: 88 }));
      await p.evaluate(() => { document.querySelector('#pause').classList.add('hidden'); const b = window.__game.body; window.__effects.explosion(b.x - Math.sin(window.__game.yaw) * 6, 0, b.z - Math.cos(window.__game.yaw) * 6); }); say(g + ': change', a); await p.waitForTimeout(130); if (process.env.LOOK) writeFileSync(join(process.env.LOOK, `boom_${g}.jpg`), await p.screenshot({ type: 'jpeg', quality: 88 })); say(g + ': play', await run(2500)); }
  }
  if (PARTS.includes('bands')) { // armbands: blue on the own team, red on the enemy's, also after changing sides; none without teams (MODE=ffa)
    const count = () => p.evaluate(() => { const G = window.__game, o = { mode: G.room.mode, me: G.team }; for (const r of G.remotes.values()) { const b = r.model.userData.char?.bands[0], k = (r.team === G.team ? 'own' : 'other') + ' team: ' + (!b ? 'NO BAND' : !b.visible ? 'none' : b.material.color.b > b.material.color.r ? 'blue' : 'red'); o[k] = (o[k] || 0) + 1; } return JSON.stringify(o); });
    // their cost: shown and hidden in turn, 3 m from a fighter
    await p.evaluate(() => { const f = () => { const r = [...window.__game.remotes.values()].find((r) => r === window.__one && r.buf.at(-1)?.alive) || [...window.__game.remotes.values()].find((r) => r.buf.at(-1)?.alive); window.__one = r; if (r) { const m = r.model.position; window.__fly = { x: m.x, y: m.y + 1.6, z: m.z + 3, yaw: 0, pitch: -.05 }; } if (window.__one !== 0 && !window.__noOne) requestAnimationFrame(f); }; f(); });
    const cost = await p.evaluate(() => new Promise((ok) => { const sum = [[], []], a = performance.now(); let n = 0, l = 0, show = 1; // changed every 12 frames, so what the bots do weighs on both alike
      const f = () => { const t = performance.now(), k = n % 12; if (k > 3) sum[show].push(t - l); l = t; n++; if (n % 12 === 0) { show = [1, 0, 0, 1][(n / 12) % 4]; for (const r of window.__game.remotes.values()) for (const b of r.model.userData.char?.bands || []) b.layers[show ? 'enable' : 'disable'](0); }
        if (t - a < 25000) requestAnimationFrame(f); else ok(sum.map((v) => { v.sort((x, y) => x - y); v = v.slice(v.length * .1 | 0, v.length * .9 | 0); return v.reduce((x, y) => x + y, 0) / v.length; })); }; requestAnimationFrame(f); }));
    await p.evaluate(() => { window.__noOne = 1; for (const r of window.__game.remotes.values()) for (const b of r.model.userData.char?.bands || []) b.layers.enable(0); }); await p.waitForTimeout(100); await p.evaluate(() => { window.__fly = null; });
console.log(`with bands ${cost[1].toFixed(2)} ms, without ${cost[0].toFixed(2)} ms`);
    console.log(await count()); await p.evaluate(() => document.querySelector('#pTeam').click()); await p.waitForTimeout(1500); console.log('changed sides', await count());
  }
  if (PARTS.includes('hold')) for (const gun of (process.env.GUN || 'pistol').split(',')) { // how each fighter holds a gun, standing still in plain light: GUN=pistol or GUN=ar,smg, STATE='{"crouch":true}', into LOOK=<folder>
    const url = await p.evaluate(async ([id, state]) => {
      const F = await import('/js/fpsArms.js'), C = await import('/js/characterModels.js'), T = await import('three');
      const R = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setSize(1500, 1500); R.setScissorTest(true); R.outputColorSpace = T.SRGBColorSpace;
      const sc = new T.Scene(); sc.background = new T.Color(0x8a9096); sc.add(new T.HemisphereLight(0xffffff, 0x777777, 2.2)); const sun = new T.DirectionalLight(0xffffff, 2); sun.position.set(-2, 3, -2); sc.add(sun);
      ['sarge', 'dash', 'atlas', 'breach', 'whisper'].forEach((f, row) => {
        const m = C.makeCharacter(f, false, 'default'), g = F.makeTpGun(id); m.add(g); sc.add(m); for (let i = 0; i < 90; i++) C.poseCharacter(m, { speed: 0, vf: 0, vr: 0, alive: true, air: false, firing: false, dt: .016, ...state }, g);
        m.updateMatrixWorld(true); const h = g.position;
        [[1.6, -.9, 1.25, 0], [1.6, 1.5, 1.25, 0], [.5, -2.1, h.y, 2], [.55, 1.4, h.y, 1], [.42, .45, h.y, 2]].forEach(([d, turn, y, near], col) => { // from the front left, the right, then close by
          const cam = new T.PerspectiveCamera(near ? 45 : 50, 1, .02, 20), at = near === 2 ? m.userData.char.leftHand.getWorldPosition(new T.Vector3()) : near ? h.clone() : new T.Vector3(0, y, -.1); cam.position.set(at.x + Math.sin(turn) * d, at.y + d * .12, at.z - Math.cos(turn) * d); cam.lookAt(at);
          R.setViewport(col * 300, 1200 - row * 300, 298, 298); R.setScissor(col * 300, 1200 - row * 300, 298, 298); R.render(sc, cam); });
        // numbers too: the left palm from its grip, the barrel off straight ahead, the gun's rear ahead of the face (head bone + 11 cm)
        const c = m.userData.char, palm = c.leftHand.getWorldPosition(new T.Vector3()).lerp(c.leftKnuckle.getWorldPosition(new T.Vector3()), .55), dir = new T.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
        const head = new T.Vector3(); let hb = null; m.traverse((o) => { if (!hb && o.isBone && /Head$/.test(o.name)) hb = o; }); hb.getWorldPosition(head); const top = new T.Vector3(); (hb.children.find((o) => o.isBone) || hb).getWorldPosition(top);
        const box = new T.Box3().setFromObject(g, true); (window.__held ||= []).push(`${f}: palm ${(palm.distanceTo(g.localToWorld(g.userData.leftGrip.clone())) * 100).toFixed(1)} cm, barrel ${(Math.acos(Math.min(1, -dir.z)) * 57.3).toFixed(0)} deg, head ${head.toArray().map((v) => v.toFixed(2))} top ${top.toArray().map((v) => v.toFixed(2))}, gun x ${((box.min.x + box.max.x) / 2).toFixed(2)} y ${box.min.y.toFixed(2)}..${box.max.y.toFixed(2)} rear z ${box.max.z.toFixed(2)}`);
        sc.remove(m); });
      const out = R.domElement.toDataURL('image/jpeg', .9); R.dispose(); R.forceContextLoss(); return out; }, [gun, JSON.parse(process.env.STATE || '{}')]);
    console.log(gun); for (const l of await p.evaluate(() => window.__held.splice(0))) console.log('  ' + l);
    writeFileSync(join(process.env.LOOK, `hold_${gun}${process.env.STATE ? '_' + process.env.STATE.replace(/\W+/g, '') : ''}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  }
  if (PARTS.includes('people')) { // the fighters close by, 12 m and 30 m off, into LOOK=<folder> (WHO=dash or WHO=night: only that one; GUN=pistol: all hold it)
    if (process.env.GUN) await p.evaluate((g) => { setInterval(() => { for (const r of window.__game.remotes.values()) for (const b of r.buf) b.weapon = g; }, 4); }, process.env.GUN);
    const seen = new Set();
    for (let k = 0; k < 12; k++) {
      const who = await p.evaluate(async ([k, had, only]) => { const G = window.__game, r = [...G.remotes.values()].filter((r) => r.buf.at(-1)?.alive && r.model.position.y > -.5 && (!only || r.fighter === only || r.skin === only)).sort((a, b) => had.includes(a.fighter + a.skin) - had.includes(b.fighter + b.skin))[0]; if (!r) return null;
        const d = [1.5, 1.5, 12, 1.5, 1.5, 25][k % 6], turn = [.9, 2.6, 0, -.9, 3.7, 0.4][k % 6]; const f = () => { const m = r.model.position, a = r.model.rotation.y + turn; window.__fly = { x: m.x - Math.sin(a) * d, y: m.y + 1.4 + d * .04, z: m.z - Math.cos(a) * d, yaw: a + Math.PI, pitch: -.04 }; if (window.__folk === k) requestAnimationFrame(f); }; window.__folk = k; f();
        await new Promise((ok) => setTimeout(ok, 500)); return [r.fighter, r.skin, r.team === G.team ? 'friend' : 'enemy']; }, [k, [...seen], process.env.WHO]);
      if (!who) continue; seen.add(who[0] + who[1]); writeFileSync(join(process.env.LOOK, `people_${k}.jpg`), await p.screenshot({ type: 'jpeg', quality: 88 })); console.log(k, who.join(' '));
    }
    await p.evaluate(() => { window.__folk = -1; }); await p.waitForTimeout(100); await p.evaluate(() => { window.__fly = null; });
  }
  if (PARTS.includes('switching')) for (const g of ['smg', 'pistol', 'shotgun', 'ar']) { // taking each gun in hand for the first time
    await p.evaluate((g) => { if (g === 'pistol') dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit2', bubbles: true })); else window.__gun(g); }, g); const held = await p.evaluate(() => window.__game.weapon); if (held !== g) console.log('  holds ' + held); say('takes ' + g, await run(900));
  }
  if (PARTS.includes('hands')) { // what the player holds: one gun, visible
    const names = await p.evaluate(() => window.__hands()); console.log('hands', JSON.stringify(names));
    if (process.env.LOOK) writeFileSync(join(process.env.LOOK, `hands_${process.env.PICK || 'none'}.jpg`), await p.screenshot({ type: 'jpeg', quality: 90 }));
  }
  if (PARTS.includes('skins')) { // every gun in the player's hands in the skins SKINS=night,digital (of the fighter HOLDS=smg), into LOOK=<folder>
    for (const skin of (process.env.SKINS || 'night').split(',')) for (const g of (process.env.GUNS || 'smg,pistol').split(',')) {
      await p.evaluate(([skin, prim, g]) => { const f = { ar: 'sarge', smg: 'dash', lmg: 'atlas', shotgun: 'breach', sniper: 'whisper' }[prim]; localStorage.setItem('fl_skin_' + f, skin); window.__gun(prim); if (g === 'pistol') setTimeout(() => window.__pistol(), 100); }, [skin, process.env.HOLDS || 'smg', g]);
      await p.waitForTimeout(1300); writeFileSync(join(process.env.LOOK, `hold_${process.env.HOLDS || 'smg'}_${skin}_${g}.jpg`), await p.screenshot({ type: 'jpeg', quality: 90 }));
    }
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
    for (const [n, ms] of [['a', 0], ['b', 90], ['c', 400]]) await moment('boom_' + n, `(() => { const b = window.__game.body, y = window.__game.yaw; window.__effects.explosion(b.x - Math.sin(y + .25) * 6, 0, b.z - Math.cos(y + .25) * 6); setTimeout(() => { window.__hold = 1; }, ${ms}); })()`);
    // a bot fires, seen from three metres to its side
    await moment('bot_fire', () => { const e = window.__effects, f = e.muzzle; e.muzzle = function (...a) { const o = f.apply(e, a), q = a[0], d = a[1], x = q.x - d.z * 3, z = q.z + d.x * 3; if (!window.__hold) { window.__fly = { x, y: q.y + .3, z, yaw: Math.atan2(x - q.x, z - q.z), pitch: -.08 }; window.__hold = 1; e.muzzle = f; } return o; }; });
    await p.evaluate(() => { window.__fly = null; });
    await p.evaluate(() => { window.__hurt?.hit(34, [window.__game.body.x + 9, window.__game.body.z - 9]); }); await p.waitForTimeout(120); await pic('hit');
    await p.evaluate(() => { const G = window.__game; G.adsHeld = true; }); await p.waitForTimeout(700); await p.evaluate(() => { window.__fire = true; }); await p.waitForTimeout(400); await pic('aim_fire');
    await p.evaluate(() => { window.__fire = false; window.__game.adsHeld = false; });
  }
  console.log('canvas', await p.evaluate(() => document.querySelector('#game').width + ' ' + localStorage.getItem('fl_quality')));
  if (process.env.SHOT) writeFileSync(process.env.SHOT, await p.screenshot({ type: 'jpeg', quality: 85 }));
  const first = await p.evaluate(() => window.__first); if (first.length) console.log('shaders first used during the match:\n  ' + first.join('\n  '));
  console.log('done after', at());
} catch (e) { console.log(e.message); } finally { await browser?.close(); process.exit(0); }
