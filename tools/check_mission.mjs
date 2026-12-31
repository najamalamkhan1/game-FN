// The mission "Iron Commander" from start to end, without a browser and on a clock of its own (20 s).   node tools/check_mission.mjs
// Every place of the map can be reached; every stage follows the one before; all ways to win and to lose; a second mission after the first.
let T = 1000; Object.defineProperty(performance, 'now', { value: () => T * 1000 });
const { loadMap } = await import('../shared/maps.js'), { navOf } = await import('../server/nav.js'), { MissionRoom } = await import('../server/mission.js');
const { bodyCollides, makeBody } = await import('../shared/physics.js');
const map = await loadMap('deadfront'), nav = navOf(map), P = map.places, W = Object.fromEntries((await import('../shared/weapons.js')).PRIMARIES.map((k) => [k, 1])), { WEAPONS } = await import('../shared/weapons.js');
let bad = 0; const say = (ok, what, more = '') => { if (!ok) bad++; console.log(ok ? 'ok ' : 'BAD', what, more); };
const far = (a, b) => Math.hypot(a.x - b[0], a.z - b[1]);

// ---------- places ----------
const all = Object.entries({ start: P.start, radio: P.radio, alarm: P.alarm, helipad: P.helipad, out: P.out, ...P.back }); P.commander.forEach((c) => { all.push([c.name, c.at]); c.guards.forEach((g) => all.push([c.name + ' guard', g])); });
P.patrols.flat().forEach((g) => all.push(['patrol', g])); [...P.posts, ...P.base].forEach((g) => all.push(["post", g])); P.waves.forEach((g) => all.push(['wave', g]));
const off = all.filter(([, [x, z]]) => bodyCollides(map.boxes, x, 0, z, 1.85) || !nav.isWalkable(x, z) || !nav.findPath(...P.start, x, z)); say(!off.length, `${all.length} places free and reached on foot`, JSON.stringify(off));

// ---------- a player made of a room and a list of what it was told ----------
function begin(hard, spot) {
  const room = new MissionRoom({ code: 'TEST', map, hard, toLobby: (id) => { room.sentHome = true; room.removePlayer(id); }, won: (run) => { room.kept = run; return { first: true }; } }); room.destroy(); // (its own clock stands still)
  if (spot !== undefined) { room.spot = P.commander[spot]; room.cast[0].at = room.spot.at; room.spot.guards.forEach((g, i) => { room.cast[1 + i].at = g; }); }
  const got = [], me = room.addHuman({ id: 'me', name: 'Me', ws: { readyState: 1, send: (s) => { const m = JSON.parse(s); if (m.t !== 'snap') got.push(m); } } });
  me.spawnedAt = T; const g = { room, me, got, most: 0, slow: 0, last: (t) => got.filter((m) => m.t === t).at(-1), alive: () => [...room.players.values()].filter((p) => p.bot && p.alive) };
  g.run = (seconds, each) => { for (let i = 0; i < seconds * 20 && !(each && each())
    ; i++) { T += 0.05; room.at = T; const a = process.hrtime.bigint(); room.tick(); g.slow = Math.max(g.slow, Number(process.hrtime.bigint() - a) / 1e6); g.most = Math.max(g.most, g.alive().length); if (g.god) me.spawnedAt = T; } };
  g.walk = (to, crouch = false, speed = crouch ? 3.2 : 6.2) => { const way = nav.findPath(me.body.x, me.body.z, ...to) || []; me.body.crouch = crouch; let k = 0, t0 = T;
    g.run(120, () => { if (k >= way.length || !me.alive || room.state === 'ended') return true; const d = far(me.body, way[k]); if (d < 0.35) { k++; return false; } me.body.x += (way[k][0] - me.body.x) / d * Math.min(d, speed / 20); me.body.z += (way[k][1] - me.body.z) / d * Math.min(d, speed / 20); return false; }); return T - t0; };
  g.at = ([x, z]) => { me.body = makeBody(x, 0, z); };
  g.use = (s) => { room.handle(me, { t: 'use', on: true }); g.run(s); room.handle(me, { t: 'use', on: false }); };
  return g;
}
const boss = (g) => g.room.boss();

// ---------- the whole mission, once for each place of the commander ----------
for (let i = 0; i < P.commander.length; i++) {
  const g = begin(false, i), { room } = g; g.god = true; g.run(1);
  say(g.last('mission').stage === 'radio' && g.last('mission').at.join() === P.radio.join(), P.commander[i].name + ': begins with the way to the radio room');
  g.walk(P.radio); g.use(1); say(room.stage !== 'commander' || room.helped, '  the map takes two seconds'); g.use(1.5); say(room.stage === 'commander', '  then it says where he is', g.got.filter((m) => m.t === 'toast').at(-1)?.text);
  if (!i && !room.helped) { g.walk(P.alarm); g.use(3.3); say(!room.alarm, '  alarm cut'); }
  g.walk([P.commander[i].at[0] - 1, P.commander[i].at[1]]); g.run(2); const b = boss(g); say(b?.alive, '  he is there');
  room.damage(b, 150, g.me, 'ar', false); g.run(0.1); say(!room.fled, '  stands his ground with 250 of 400'); room.damage(b, 60, g.me, 'ar', false); say(room.fled, '  flees at half');
  let there = null; const t0 = T; g.run(50, () => { if (far(b.body, P.helipad) < 2.5) there ??= T - t0; return there !== null; }); say(there !== null, '  reaches the helipad', there?.toFixed(0) + ' s');
  const shots = g.got.filter((m) => m.t === 'shot' && m.id === b.id).length; g.at([P.helipad[0] - 8, P.helipad[1] + 7]); g.run(5); say(g.got.filter((m) => m.t === 'shot' && m.id === b.id).length > shots, '  and fights there');
  room.damage(b, 999, g.me, 'ar', true); g.run(6); say(room.stage === 'out' && g.last('mission').at.join() === P.out.join(), '  dead: out to the exit'); say(g.alive().some((q) => q.cast.rush), '  with others behind', g.alive().filter((q) => q.cast.rush).length);
  g.walk(P.out); g.run(1); const e = g.last('missionEnd'); say(e?.won && e.first && e.stars.join() === 'true,true,true' && room.kept.stars.every(Boolean) && room.kept.best === e.time && room.kept.hard === false, '  won, three stars, kept', JSON.stringify(e));
  say(g.most <= 9, '  never more than nine enemies', `most ${g.most}, slowest tick ${g.slow.toFixed(0)} ms`);
  room.handle(g.me, { t: 'again' }); g.run(1); const m = g.last('mission'); say(room.state === 'playing' && m.stage === 'radio' && m.alarm && m.lives === 3 && !room.helped && g.me.alive && far(g.me.body, P.back.field) < 1, '  and once more from the beginning');
}
// ---------- the ways to lose ----------
{ const g = begin(false, 0); g.god = true; g.at([60, -12]); g.run(1); g.room.damage(boss(g), 250, g.me, 'ar'); g.at(P.start); g.run(63); const e = g.last('missionEnd'); say(e && !e.won && e.why === 'escaped' && !g.room.kept, 'he escapes after a minute');
  g.run(182); say(g.room.sentHome, 'nobody plays on: back to the lobby through the server'); }
{ const g = begin(false, 0); g.god = true; g.at([60, -12]); g.run(1); g.room.damage(boss(g), 999, g.me, 'ar'); g.at(P.start); g.run(92); say(g.last('missionEnd')?.why === 'late', 'not out within 90 s'); }
{ const g = begin(false, 0); for (let k = 0; k < 3; k++) { g.run(6); g.room.kill(g.me, null, 'fall'); } const e = g.last('missionEnd'); say(e?.why === 'lives' && e.lost === 3, 'three lives'); }
{ const g = begin(true, 0); g.run(1); g.room.kill(g.me, null, 'fall'); say(g.last('missionEnd')?.why === 'lives', 'Hard: one life'); }
// ---------- what they notice ----------
{ const g = begin(false, 0), s = () => g.alive().find((q) => q.cast.role === 'sniper'); g.god = true; g.run(1); g.at([-66, 26]); g.run(6); say(s().ai.mind === 2, 'the sniper sees who stands in the open field'); g.run(20); const b = s().body; say(Math.abs(b.y - P.sniper[1]) < 0.01 && far(b, [P.sniper[0], P.sniper[2]]) < 0.01, 'and stays on his stand', `y ${b.y.toFixed(2)}`); }
{ // the quiet way in the north to the back door of the radio room, by somebody who does not even look out for the patrols: who does gets through more often
  const n = (crouch) => { let k = 0; for (let i = 0; i < 24; i++) { const g = begin(false, 0); let seen = false; const f = g.room.fightOn.bind(g.room); g.room.fightOn = (...a) => { seen = true; f(...a); }; g.god = true; g.run(0.2);
    for (const p of [[-90, -19], [-85.5, -38], [-60, -46], [-45, -50], [-29, -55], [-3, -55], [-3.5, -40], [-5, -23], [-7, -8], [-7, 6], [-7, 22], [5, 23.5], P.radio]) if (!seen) g.walk(p, crouch); if (!seen) k++; } return k; };
  const low = n(true), up = n(false); say(low >= 2 && low > up, 'unseen all the way to the map', `${low} of 24 times crouching, ${up} of 24 running`); }
{ const g = begin(false, 0); g.run(1); g.at([-28, -2]); g.room.map = map; g.run(0.1); const q = g.alive().filter((o) => far(o.body, [-28, -2]) < 17); g.room.noise([-28, -2], 55); say(q.every((o) => o.ai.mind === 2), 'a shot close by: they come', q.length); g.at(P.start); for (const o of g.alive()) o.ai.target = null; g.run(40); say(g.alive().filter((o) => o.cast.role !== 'sniper').some((o) => o.ai.mind === 0), 'and give up after a while'); }
{ const g = begin(false, 0); let threw = ''; for (const m of [{ t: 'use' }, { t: 'use', on: {} }, { t: 'team' }, { t: 'bots', count: 9 }, { t: 'restart' }, { t: 'open', value: true }, { t: 'loadout', primary: 'x' }, { t: 'state' }]) try { g.room.handle(g.me, m); g.run(0.2); } catch (e) { threw ||= m.t + ': ' + e.message; }
  say(!threw && g.me.team === 'A' && !g.room.openToPublic && g.room.isFullForHumans(), 'no message changes sides or lets others in', threw); }
// ---------- the player closes the page while they look for him: the room lives on for 20 s ----------
{ const g = begin(false, 0); g.run(1); for (const q of g.alive()) q.ai.doubt = 0.9; g.room.removePlayer('me'); let wrong = ''; try { g.run(3); } catch (e) { wrong = e.message; } say(!wrong, 'he leaves while they suspect him: the garrison goes on', wrong); }

// ---------- the undergrowth ----------
{ const { BUSHES, inBush, MAP_BOXES } = await import('../shared/deadfront.js'), all = Object.values(P.back).concat([P.start, P.radio, P.alarm, P.out, P.helipad]);
  const wrong = BUSHES.filter(([x, z, r]) => MAP_BOXES.some((b) => b[1] < 1 && b[4] > 0.15 && Math.hypot(Math.max(b[0] - x, 0, x - b[3]), Math.max(b[2] - z, 0, z - b[5])) < 0.5) || all.some((p) => Math.hypot(p[0] - x, p[1] - z) < r)); say(!wrong.length, `${BUSHES.length} bushes stand free, none where somebody comes back or has to stand`, JSON.stringify(wrong));
  // a guard looks at a bush with him in it. What the guard makes of it in a second and a half
  const look = (metres, crouch, shot) => { const g = begin(false, 0), [x, z] = BUSHES.find(([X, Z]) => [1, 2, 3, 4, 8, 12, 15].every((d) => !bodyCollides(map.boxes, X + d, 0, Z, 1.85))); g.god = true; g.run(0.1); const q = g.alive().find((o) => o.cast.role !== 'sniper'); g.room.players.forEach((o) => { if (o.bot && o !== q) o.alive = false; });
    g.at([x, z]); g.me.body.crouch = crouch; q.body = makeBody(x + metres, 0, z); q.yaw = Math.PI / 2; q.ai.mind = 0; g.room.shotAt = shot ? T : undefined; return { s: Math.max(...[0, Math.PI / 2, Math.PI, -Math.PI / 2].map((a) => { q.yaw = a; return g.room.sight(q, g.me); })), g, q, x, z }; };
  say(look(12, true).s === 0, 'crouched in a bush: not seen from 12 m'); say(look(12, false).s > 0, 'standing in it: seen'); say(look(3, true).s > 0, 'from 3 m: seen all the same'); say(look(12, true, true).s > 0, 'after a shot out of it: seen');
  const { g, q, x, z } = look(12, true), hp = q.hp; g.room.fire(g.me, WEAPONS.ar, [x, 1.1, z], [[1, 0, 0]], T); say(q.hp < hp, 'a bush stops no bullet', `${hp} to ${q.hp}`); say(inBush(x, z), 'and the page says he is hidden'); }
// ---------- what they do to somebody who walks straight in and never shoots ----------
{ const d = [false, true].map((hard) => { let s = 0; for (let i = 0; i < 5; i++) { const g = begin(hard, 0), t = T; for (const p of [[-46, 4], [0, 4], [22, 0], [44, 0]]) g.walk(p); g.run(60, () => !g.me.alive); s += T - t; } return s / 5; }); say(d[1] <= d[0] + 3, 'walking straight in without a shot, one lives', d.map((x) => x.toFixed(0) + ' s').join(', Hard ')); }
console.log(bad ? `${bad} BAD` : 'the mission works'); process.exit(bad ? 1 : 0);
