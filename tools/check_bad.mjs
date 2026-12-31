// What a page must not be able to do, and what an honest one must still be able to: node tools/check_bad.mjs   (about 30 s)
// Broken messages, cheats and a damaged accounts file against servers of its own (own ports, own data folder); then honest
// players running, sliding, jumping and climbing over both maps on good and bad lines: none of them may be put back.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { Room } from '../server/room.js';
import { navOf } from '../server/nav.js';
import { loadMap } from '../shared/maps.js';
import { makeBody, stepBody, bodyCollides } from '../shared/physics.js';
import { PLAYER, WEAPONS } from '../shared/weapons.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms)), temp = fs.mkdtempSync(path.join(os.tmpdir(), 'fireline-')), servers = [];
const until = async (is) => { for (let i = 0; i < 250 && !is(); i++) await wait(20); }; // (a busy computer takes its time)
let bad = 0, port = 39400; const ok = (name, is, more = '') => { if (!is) bad++; console.log(is ? 'ok ' : 'BAD', name, more); };
async function serve(prepare, env) {
  const P = port++, dir = path.join(temp, String(P)); fs.mkdirSync(dir); prepare?.(dir);
  const p = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: P, FIRELINE_HOST: '127.0.0.1', DATA_DIR: dir, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }), s = { P, dir, p, ended: false, said: '' };
  servers.push(p); p.on('exit', () => { s.ended = true; }); p.stderr.on('data', (d) => { s.said += d; }); await new Promise((r) => p.stdout.once('data', r));
  s.post = (at, body, headers) => fetch(`http://127.0.0.1:${P}/api/${at}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return s;
}
async function page(s, token, headers, proof) {
  const ws = new WebSocket(`ws://127.0.0.1:${s.P}/ws`, { headers }), c = { ws, got: {}, all: [], send: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)) };
  ws.on('error', () => {}); ws.on('message', (d) => { const m = JSON.parse(d); c.got[m.t] = m; if (m.t !== 'snap') c.all.push(m); });
  await new Promise((r) => ws.once('open', r)); c.send({ t: 'hello', map: 'factory', token, proof }); await until(() => c.got.welcome);
  c.seen = (o = c) => c.got.snap.p.find((p) => p[0] === o.got.welcome.id); return c;
}
async function duel(s) { const a = await page(s), b = await page(s); a.send({ t: 'create', mode: 'ffa', bots: 0 }); await until(() => a.got.joined); b.send({ t: 'joinCode', map: 'factory', code: a.got.joined.room.code }); await until(() => b.got.joined && b.got.snap && a.seen(b)); return [a, b]; }

async function broken() {
  const s = await serve(), [a, b] = await duel(s), at = a.got.spawn, o = [at.x, at.y + 1.62, at.z];
  a.send({ t: 'shoot', weapon: 'ar', o, d: [null] }); a.send('{"t":"chat","text":{"toString":1,"valueOf":1}}'); a.send('{"t":"joinCode","code":{"toString":1,"valueOf":1}}'); a.send('null'); a.send('[]'); a.send('{');
  (await page(s)).ws.send('x'.repeat(20000)); await wait(400);
  ok('broken messages do not end the server', !s.ended, s.ended ? s.said.match(/\w*Error.*/)?.[0] : '');
  if (s.ended) return;
  for (const yaw of ['1e300', '1e999', '"x"', '-50']) { a.send(`{"t":"state","x":${at.x},"y":${at.y},"z":${at.z},"yaw":${yaw},"pitch":0}`); await wait(120); const y = b.seen(a)[4]; ok(`looking ${yaw}: the others get an angle`, Number.isFinite(y) && Math.abs(y) < 3.2, y); }
  await wait(900); a.send('{"t":"nade","kind":"frag","yaw":1e999,"pitch":1e999}'); await wait(2700);
  ok('a grenade thrown nowhere leaves everybody mortal', [a, b].every((c) => Number.isFinite(b.seen(c)[7])), JSON.stringify(b.got.snap.p.map((p) => p[7])));
  b.send({ t: 'nade', kind: 'frag', yaw: 0, pitch: -1.5 }); await wait(2500); ok('and grenades still hurt', b.seen()[7] < 100 || !(b.seen()[6] & 1), b.seen()[7]);
}
async function cheats() {
  const s = await serve(), [a, b] = await duel(s), up = a.got.spawn, put = (c) => c.all.filter((m) => m.t === 'correct').length;
  a.send({ t: 'state', x: up.x, y: 28, z: up.z, yaw: 0, pitch: 0 }); await wait(120); ok('nobody flies up', a.seen()[2] < 2, a.seen()[2]);
  const spot = b.got.spawn, dir = spot.x > 0 ? -1 : 1; let x = spot.x, far = 0; // 0.3 m at a time, 120 times a second: four times too fast
  for (let t0 = performance.now(), n = 0; performance.now() - t0 < 1500;) { while (n < (performance.now() - t0) * 0.12) { x += dir * 0.3; n++; b.send({ t: 'state', x, y: 0, z: spot.z, yaw: 0, pitch: 0 }); } await wait(5); }
  await wait(120); far = Math.abs(b.seen()[1] - spot.x); ok('nobody runs at 36 m/s', far < 25, `${far.toFixed(0)} m in 1.5 s, put back ${put(b)} times`);
  let y = a.seen()[2]; for (let i = 0; i < 60; i++) { y = Math.min(up.y + 1.2, y + 0.2); a.send({ t: 'state', x: up.x, y, z: up.z, yaw: 0, pitch: 0 }); await wait(33); }
  ok('nobody hangs in the air', put(a) > 1, `put back ${put(a) - 1} times in 2 s`);
  const guns = async (c, w, d, each, ms) => { let shots = 0; const me = c.got.spawn, on = (m) => { if (JSON.parse(m).t === 'shot') shots++; }; c.send({ t: 'loadout', primary: w }); await wait(600); c.ws.on('message', on); for (const t0 = performance.now(); performance.now() - t0 < ms; await wait(each)) { const p = c.seen(); c.send({ t: 'shoot', weapon: w, o: [p[1], p[2] + 1.62, p[3]], d }); await wait(20); c.send({ t: 'loadout', primary: w }); } c.ws.off('message', on); return shots; };
  const shots = await guns(a, 'sniper', [[0, 1, 0]], 330, 8000); ok('choosing the gun again is no reload', shots <= 6, `${shots} sniper shots in 8 s`);
}
// one page, or one address, wants everything at once
async function floods() {
  const s = await serve(), [a, b] = await duel(s), count = (c, t) => c.all.filter((m) => m.t === t).length;
  a.all.length = 0; for (let i = 0; i < 100; i++) b.send({ t: 'chat', text: 'x' + i }); await wait(600);
  const lines = count(a, 'chat'); ok('chat cannot be flooded', lines >= 3 && lines <= 7, `${lines} of 100 lines`);
  const c = await page(s), d = await page(s); d.send({ t: 'quick', mode: 'ffa' }); await until(() => d.got.joined); d.all.length = 0;
  for (let i = 0; i < 200; i++) c.send({ t: 'quick', mode: 'ffa' }); await wait(600);
  ok('nor Play', c.got.joined && count(d, 'chat') < 40, `${count(d, 'chat')} lines for the others of 200 times Play`);
  const cf = { 'cf-connecting-ip': '203.0.113.7' }, many = []; for (let i = 0; i < 20; i++) many.push(await page(s, undefined, cf));
  const ends = (h) => new Promise((r) => { const ws = new WebSocket(`ws://127.0.0.1:${s.P}/ws`, { headers: h }); ws.on('error', () => {}); ws.on('close', (code) => r(code)); setTimeout(() => { r(0); ws.close(); }, 500); });
  const [more, other] = await Promise.all([ends(cf), ends({ 'cf-connecting-ip': '203.0.113.8' })]); ok('one address opens 20 pages, others come in', more === 4029 && other === 0, `${more} ${other}`);
  many[0].ws.close(); await wait(200); ok('and one more when one is closed', await ends(cf) === 0);
  const r = await fetch(`http://127.0.0.1:${s.P}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' }), said = await r.text();
  ok('a broken request is told nothing about this computer', r.status === 400 && said.length < 60, said.slice(0, 60));
}
async function accounts() {
  const s = await serve((d) => fs.writeFileSync(d + '/users.json', '{"users":{"old_one":{"name":"old_one"')); await s.post('register', { name: 'checker', password: 'test-pass' }); await wait(500);
  ok('a damaged accounts file is kept', fs.readdirSync(s.dir).some((f) => f.includes('damaged') && fs.readFileSync(path.join(s.dir, f), 'utf8').includes('old_one')), fs.readdirSync(s.dir).join());
  // the host of a private room begins the match anew: what was played counts for the account all the same
  const { token } = await (await s.post('login', { name: 'checker', password: 'test-pass' })).json(), h = await page(s, token); h.send({ t: 'create', mode: 'ffa', bots: 0 }); await until(() => h.got.spawn && h.got.snap);
  for (let i = 0; i < 40 && h.seen()[6] & 1; i++) { h.send({ t: 'nade', kind: 'frag', yaw: 0, pitch: -1.5 }); await wait(250); } // (too soon costs none)
  h.send({ t: 'restart' }); h.send({ t: 'restart' }); let me; for (let i = 0; i < 50 && !me?.deaths; i++) { await wait(40); me = await (await fetch(`http://127.0.0.1:${s.P}/api/me`, { headers: { 'x-token': token } })).json(); }
  ok('a match begun anew keeps its kills and deaths, once', me.deaths === 1 && me.matches === 1, JSON.stringify(me));
  for (let i = 0; i < 3; i++) { h.all.length = 0; h.send({ t: 'leave' }); h.send({ t: 'create', mode: 'ffa', bots: 0 }); await until(() => h.all.some((m) => m.t === 'joined')); } h.send({ t: 'leave' }); await wait(200);
  me = await (await fetch(`http://127.0.0.1:${s.P}/api/me`, { headers: { 'x-token': token } })).json(); ok('to come and go is no match played', me.matches === 1, `${me.matches} matches`);
  const twice = await Promise.all([1, 2].map(() => s.post('register', { name: 'same_name', password: 'test-pass' }))); ok('one name, asked for twice at once, is given once', twice.filter((r) => r.status === 200).length === 1, twice.map((r) => r.status).join());
  for (let i = 0; i < 25; i++) await s.post('login', { name: 'nobody_x', password: 'x' }, { 'cf-connecting-ip': '203.0.113.1' });
  const other = await s.post('login', { name: 'checker', password: 'test-pass' }, { 'cf-connecting-ip': '203.0.113.2' }), same = await s.post('login', { name: 'checker', password: 'test-pass' }, { 'cf-connecting-ip': '203.0.113.1' });
  ok('through the tunnel one guesser shuts out only themselves', other.status === 200 && same.status === 429, `${other.status} ${same.status}`);
  const f = await serve((d) => fs.mkdirSync(d + '/users.json.tmp')); await f.post('register', { name: 'checker', password: 'test-pass' }); await wait(500); ok('accounts that cannot be saved do not end the server', !f.ended);
  fs.rmdirSync(f.dir + '/users.json.tmp'); await wait(5600); ok('and are saved as soon as they can be', fs.existsSync(f.dir + '/users.json'));
}
// the rules of a match, asked of a room directly: a wall 0.5 m thick on an empty field, then every thin wall of both maps
async function missions() { // a mission (server/mission.js) over a real line
  const [shut, s] = await Promise.all([serve(null, { FIRELINE_TEST_MAPS: '' }), serve(null, { FIRELINE_TEST_MAPS: '1' })]), c = await page(shut), d = await page(s), e = await page(s);
  c.send({ t: 'mission', map: 'harbor' }); await until(() => c.got.error); ok('no mission on a closed map', c.got.error && !c.got.joined);
  for (const t of ['quick', 'create']) { delete c.got.error; c.send({ t, map: 'deadfront', mode: 'tdm' }); await until(() => c.got.error); ok(`no match on a mission's map (${t})`, c.got.error && !c.got.joined); }
  c.send({ t: 'mission', map: 'deadfront' }); await until(() => c.got.joined); ok('the mission is open to players', c.got.joined?.room.mission === 'iron');
  const g = await page(shut), h = await page(shut); g.send({ t: 'joinCode', map: 'deadfront', code: c.got.joined.room.code }); await until(() => g.got.error || g.got.joined); ok('nobody comes into it by its code', g.got.error && !g.got.joined);
  g.send({ t: 'partyCreate' }); await until(() => g.got.party?.code); h.send({ t: 'partyJoin', code: g.got.party.code }); await until(() => g.got.party.members.length === 2); delete g.got.error; g.send({ t: 'mission', map: 'deadfront' }); await until(() => g.got.error); ok('nor a party into one', g.got.error && !g.got.joined);
  d.send({ t: 'mission', map: 'port' }); await until(() => d.got.error); ok('nor on a map without one', d.got.error && !d.got.joined);
  const sent = performance.now(); for (const hard of [{ valueOf: 1 }, 'x', null]) e.send({ t: 'mission', map: 'deadfront', hard }); for (const map of [{}, null, '__proto__', 7]) e.send({ t: 'mission', map }); for (let i = 0; i < 200; i++) e.send({ t: 'mission', map: 'deadfront' });
  await until(() => e.got.snap); await wait(800); const most = 12 + Math.ceil(3 * (performance.now() - sent) / 1000), n = e.all.filter((m) => m.t === 'joined').length; ok('200 times Accept start few missions', n >= 1 && n <= most && !s.ended && e.got.mission?.lives === 3, `${n} missions, at most ${most}` /* 12 at once and 3 a second: allowance() in server/index.js */);
}
async function rewards() { // stars, and the skin they bring: only what this server has signed counts
  const secret = 'ab'.repeat(32), s = await serve((d) => fs.writeFileSync(d + '/users.json', JSON.stringify({ users: {}, tokens: {}, secret }))), say = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const run = (stars, hard, best) => ({ iron: { stars, hard, best } }), sign = (o, by = secret) => { const t = say(o); return `${t}.${crypto.createHmac('sha256', by).update(t).digest('base64url')}`; };
  const guest = async (proof) => { const c = await page(s, null, undefined, proof); c.send({ t: 'partyCreate' }); c.send({ t: 'look', w: 'smg', sk: 'iron' }); await until(() => c.got.party?.members[0]?.sk); c.sk = c.got.party.members[0].sk; return c; };
  const real = sign(run([true, false, true], false, 700)), good = await guest(real); ok('a guest keeps his stars and the skin', good.sk === 'iron' && good.got.welcome.missions.iron.best === 700);
  good.send({ t: 'create', map: 'factory', mode: 'ffa', bots: 0 }); await until(() => good.got.roster); good.send({ t: 'skin', skin: 'iron' }); const worn = () => good.got.roster.list[0]; await until(() => worn().sk === 'iron'); ok('and wears it in a match', worn().sk === 'iron', JSON.stringify(worn()));
  for (const [name, proof] of Object.entries({ none: undefined, 'one of his own': sign(run([true, true, true], true, 1), 'x'), 'unsigned': say(run([true], true, 1)), 'a changed one': say(run([true, true, true], true, 1)) + '.' + real.split('.')[1], 'no text': { a: 1 }, 'an endless one': 'x'.repeat(9000) })) { const c = await guest(proof); ok(`proof, ${name}: nothing`, c.sk === 'default' && !Object.keys(c.got.welcome.missions).length, c.sk); }
  const made = await (await s.post('register', { name: 'null', password: 'test-pass', proof: real })).json(), me = await page(s, made.token); ok('an account takes the stars over', me.got.welcome.missions.iron?.stars.join() === 'true,false,true');
  ok('nobody else has them', !Object.keys((await page(s)).got.welcome.missions).length);
  const again = await (await s.post('login', { name: 'null', password: 'test-pass', proof: sign(run([true, true, false], true, 500)) })).json(), now = (await page(s, again.token)).got.welcome.missions.iron; ok('the best of both is kept', now.stars.every(Boolean) && now.hard && now.best === 500, JSON.stringify(now));
}
async function rules() {
  const maps = [await loadMap('factory'), await loadMap('port')], field = { ...maps[0], floor: 0, boxes: Object.assign([[-20, 0, -.5, 20, 4, 0]], { floor: 0 }) }; field.shots = field.boxes;
  const room = (mode, map = field) => { const r = new Room({ code: 'R', map: maps[0], mode, isPrivate: true, botCount: 0 }); clearTimeout(r.timer); r.map = map; return r; };
  const join = (r, id, team) => { const got = {}, p = r.addHuman({ id, name: id, ws: { readyState: 1, bufferedAmount: 0, send(d) { const m = JSON.parse(d); got[m.t] = m; } } }, team); p.got = got; return p; };
  const put = (p, x, z) => { Object.assign(p.body, { x, y: 0, z, vx: 0, vz: 0, crouch: false }); Object.assign(p, { history: [], spawnedAt: -99, alive: true, hp: 100, reserve: 25, ground0: 0, inAir: 0, nextFireAt: 0, nextNadeAt: 0, frags: 2 }); p.mags[p.primary] = WEAPONS[p.primary].mag; };
  // a jump ends a slide, with its speed; not under something low
  const slideJump = (boxes) => { const b = makeBody(0, 0, 0); let top = 0; for (let i = 0; i < 90; i++) { stepBody(b, { mx: 0, mz: 1, jump: i === 15, crouch: false, slide: i === 5, speedMult: 1 }, 1 / 60, Object.assign(boxes, { floor: 0 })); top = Math.max(top, b.y); } return top; };
  ok('one can jump out of a slide', slideJump([]) > 1); ok('but not under something low', slideJump([[-9, 1.4, -9, 9, 2, 9, 'x']]) === 0);
  const r = room('ffa'), a = join(r, 'a'), b = join(r, 'b');
  const shot = (z, foe) => { put(a, 0, 1); put(b, 0, foe); const o = [0, 1.62, z], d = [0, 1 - 1.62, foe - z]; r.handle(a, { t: 'shoot', weapon: a.primary, o, d: [d] }); return 100 - b.hp; };
  ok('nobody shoots from the other side of a wall', shot(-.8, -6) === 0); ok('and past no wall a shot still counts', shot(.9, 6) > 0);
  for (const far of [.36, .5, .8]) { put(a, 0, far); put(b, 2.5, 1.2); r.nades = []; r.handle(a, { t: 'nade', kind: 'frag', yaw: 0, pitch: 0 }); const n = r.nades[0]; for (let i = 0; i < 20; i++) r.stepNades(); ok(`a grenade thrown at a wall ${far} m away comes back`, n.z > .5 && n.y < 1, `z ${n.z.toFixed(1)}, y ${n.y.toFixed(1)}`); }
  Object.assign(a, { kills: 30, score: 3000 }); Object.assign(b, { kills: 26, score: 3100 }); r.checkWin(); ok('30 kills win a free for all', b.got.matchEnd?.winner === 'a'); r.destroy();
  const t = room('tdm'), c = join(t, 'c', 'A'); join(t, 'd', 'B'); put(c, 0, 5); c.hp = 5; t.handle(c, { t: 'team' });
  ok('changing team is a death, not a way out of one', c.team === 'B' && !c.alive && c.deaths === 1 && c.got.died?.respawnIn === PLAYER.respawnTime, `team ${c.team}, deaths ${c.deaths}`); t.destroy();
  for (const map of maps) { // standing free on one side, a message later free on the other
    const q = room('ffa', map), p = join(q, 'p'); let walls = 0, passed = 0;
    for (const w of map.boxes) {
      const X = w[3] - w[0], Z = w[5] - w[2], thick = Math.min(X, Z); if (w[1] > .3 || w[4] < 2 || thick > .7 || Math.max(X, Z) < 1.5) continue;
      const at = (s) => { const c = [(w[0] + w[3]) / 2, (w[2] + w[5]) / 2]; c[X < Z ? 0 : 1] += s * (thick / 2 + .36); return c; }, [from, to] = [at(-1), at(1)];
      if ([from, to].some(([x, z]) => bodyCollides(map.boxes, x, .006, z, 1.788))) continue;
      walls++; put(p, ...from); p.lastStateAt = performance.now() / 1000 - .034; q.handle(p, { t: 'state', x: to[0], y: 0, z: to[1], yaw: 0, pitch: 0 }); if (Math.hypot(p.body.x - to[0], p.body.z - to[1]) < .01) passed++;
    }
    ok(`nobody steps through the walls of the ${map === maps[0] ? 'factory' : 'port'}`, walls > 9 && !passed, `${passed} of ${walls}`); q.destroy();
  }
}
// ten honest players on a map, each on a line of their own, moved as main.js moves them
async function honest(id) {
  const map = await loadMap(id), nav = navOf(map), room = new Room({ code: 'H' + id, map, mode: 'ffa', isPrivate: true, botCount: 0 }), all = []; let back = 0, metres = 0, highest = 0, lowest = 0; const where = [];
  for (let i = 0; i < 10; i++) {
    const [ping, uneven, stall] = [[.02, .005, 0], [.12, .03, 0], [.3, .08, 0], [.12, .03, .3], [.1, .05, 2.8]][i % 5], fps = [20, 60, 144][i % 3], w = { path: [], k: 0 }; let last = 0; const t0 = performance.now();
    const up = (m) => { let at = performance.now() / 1000 + ping / 2 + Math.random() * uneven; const k = (at - t0 / 1000 + i * .3) % 7; if (k < stall) at += stall - k; last = Math.max(at, last); line.push([last, m]); };
    const line = []; w.arrive = () => { while (line.length && line[0][0] <= performance.now() / 1000) room.handle(w.p, line.shift()[1]); }; // in the order they were sent, as a real line does
    w.p = room.addHuman({ id: 'h' + i, name: 'h' + i, ws: { readyState: 1, bufferedAmount: 0, send(d) { const m = JSON.parse(d); if (m.t === 'spawn') w.b = makeBody(m.x, m.y, m.z); if (m.t === 'correct') { back++; where.push([i, w.b.x, w.b.y, w.b.z, m.x, m.y, m.z].map((v) => +v.toFixed(2)).join(' ')); Object.assign(w.b, { x: m.x, y: m.y, z: m.z, vx: 0, vz: 0 }); } } } }, 'F');
    let then = performance.now(), sent = 0, free = 0; w.move = () => {
      const t = performance.now(); if (t - then < 1000 / fps) return; let dt = Math.min(.09, (t - then) / 1000); then = t; const b = w.b;
      if (w.under && (!w.path || w.k >= w.path.length)) { w.ends.reverse(); w.path = [w.ends[1]]; w.k = 0; }
      if (!w.path || w.k >= w.path.length) { const g = nav.randomOpenPoint(); w.path = nav.findPath(b.x, b.z, ...g) || [g]; w.k = 0; }
      if (Math.random() < dt * .25) free = t + 1500 * Math.random(), w.a = Math.random() * 7; // off the path: against walls, up on things, down the stairs
      const [gx, gz] = w.path[w.k], d = Math.hypot(gx - b.x, gz - b.z); if (d < .8) w.k++; if (Math.random() < dt * .1) w.path = null;
      const [mx, mz] = t < free ? [Math.sin(w.a), Math.cos(w.a)] : [(gx - b.x) / (d || 1), (gz - b.z) / (d || 1)], input = { mx, mz, jump: Math.random() < dt * 1.5, crouch: Math.random() < dt, slide: Math.random() < dt * 2, speedMult: 1.05 }, x = b.x, z = b.z;
      for (; dt > 0; dt -= 1 / 60) { stepBody(b, input, Math.min(dt, 1 / 60), map.boxes); input.slide = false; }
      metres += Math.hypot(b.x - x, b.z - z); highest = Math.max(highest, b.y); lowest = Math.min(lowest, b.y);
      if (t - sent > 1000 / 30) { sent = t; up({ t: 'state', x: +b.x.toFixed(3), y: +b.y.toFixed(3), z: +b.z.toFixed(3), yaw: 0, pitch: 0, c: b.crouch || b.slideT > 0 ? 1 : 0, g: b.onGround ? 1 : 0, at: t / 1000 }); }
    };
    all.push(w);
  }
  // and one drops from the highest place there is (well inside: beyond the edge of the map everybody is put back)
  const tall = [...map.boxes].filter((b) => b[3] - b[0] > 1 && b[5] - b[2] > 1 && b[4] < 25 && Math.max(-b[0], b[3], -b[2], b[5]) < map.half - 8 && !bodyCollides(map.boxes, (b[0] + b[3]) / 2, b[4] + .01, (b[2] + b[5]) / 2, PLAYER.height)).sort((a, b) => b[4] - a[4])[0], w = all[0];
  Object.assign(w.b, { x: (tall[0] + tall[3]) / 2, y: tall[4] + .001, z: (tall[2] + tall[5]) / 2 }); Object.assign(w.p.body, { x: w.b.x, y: w.b.y, z: w.b.z }); w.p.ground0 = w.b.y;
  // three go to and fro through the station under the street, up and down its stairs; one of them on the worst line
  const tunnel = map.bots.tunnel; if (tunnel) for (const i of [2, 4, 7]) {
    const q = all[i]; q.under = true; q.ends = [[tunnel.x, tunnel.out], [tunnel.x, -tunnel.out]]; Object.assign(q.b, makeBody(tunnel.x, 0, tunnel.out)); Object.assign(q.p.body, { x: q.b.x, y: 0, z: q.b.z }); q.path = [q.ends[1]]; q.k = 0;
  }
  const T = setInterval(() => all.forEach((q) => { q.move(); q.arrive(); }), 4); await wait(22000); clearInterval(T); await wait(1300); room.destroy();
  ok(`honest players on the ${id} are left alone`, back === 0, `${Math.round(metres)} m, from ${lowest.toFixed(1)} to ${highest.toFixed(1)} m high, put back ${back} times${where.length ? '\n' + where.slice(0, 12).join('\n') : ''}`);
}
try { await Promise.all([broken(), cheats(), accounts(), floods(), missions(), rewards(), rules(), honest('factory'), honest('port')]); } catch (e) { bad++; console.log('BAD', e); }
for (const p of servers) p.kill(); await wait(300); fs.rmSync(temp, { recursive: true, force: true });
console.log(bad ? `${bad} wrong` : 'nothing gets through'); process.exit(bad ? 1 : 0);
