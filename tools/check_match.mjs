// The course of a match over plain connections: node tools/check_match.mjs (starts a server of its own; about 45 s)
// Alone you get bots, friends who come as a team never do; the next match begins only when the players want it.
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';
import { Room } from '../server/room.js';
import { loadMap } from '../shared/maps.js';

const PORT = 39184, wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (name, is, ...more) => { if (!is) bad++; console.log(is ? 'ok ' : 'BAD', name, ...(is ? [] : more.map((m) => JSON.stringify(m)))); };
const server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT, FIRELINE_HOST: '127.0.0.1' } });
server.stderr.on('data', (d) => { bad++; console.log('BAD server says', String(d).slice(0, 300)); });
await new Promise((r) => server.stdout.once('data', r));
async function page() {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`), p = { got: {}, say: async (m) => { if (m.t === 'quick') delete p.got.roster; ws.send(JSON.stringify(m)); await wait(250); for (let i = 0; m.t === 'quick' && !p.got.roster && i < 40; i++) await wait(50); }, leave: () => ws.close() };
  ws.on('message', (d) => { const m = JSON.parse(d); p.got[m.t] = m; if (m.t === 'ping') ws.send(JSON.stringify({ t: 'pong', ts: m.ts })); });
  await new Promise((r) => ws.once('open', r)); await p.say({ t: 'hello' }); return p;
}
async function team(n) { const l = await page(); await l.say({ t: 'partyCreate' }); const all = [l]; while (all.length < n) { const f = await page(); await f.say({ t: 'partyJoin', code: l.got.party.code }); all.push(f); } return all; }
const bots = (p) => p.got.roster.list.filter((q) => q.bot).length, people = (p) => p.got.roster.list.length - bots(p);

try {
  const solo = await page(); await solo.say({ t: 'quick', mode: 'tdm' });
  ok('alone: 9 bots, the match runs', bots(solo) === 9 && solo.got.joined.room.state === 'playing');
  const [a, b] = await team(2); await a.say({ t: 'quick', mode: 'tdm' }); await wait(300);
  ok('two friends: no bots, one team, waiting', bots(a) === 0 && people(a) === 2 && a.got.joined.you.team === b.got.joined.you.team && a.got.joined.room.state === 'waiting', a.got.joined);
  ok('and not in the room with the bots', a.got.joined.room.code !== solo.got.joined.room.code);
  const t0 = a.got.snap.time; await wait(1500); ok('the clock stands meanwhile', a.got.snap.time === t0);
  const [c, d] = await team(2); await c.say({ t: 'quick', mode: 'tdm' }); await wait(400);
  ok('another team: same match, other side, no bots', c.got.joined.room.code === a.got.joined.room.code && c.got.joined.you.team !== a.got.joined.you.team && bots(c) === 0);
  ok('and it begins', a.got.matchStart?.room.state === 'playing' && a.got.snap.time <= 360);
  const [e, f] = await team(2); await e.say({ t: 'quick', mode: 'ffa' }); await wait(400); ok('two friends, free for all: they play each other, no bots', bots(e) === 0 && people(f) === 2 && e.got.snap.time <= 360 && (e.got.matchStart || e.got.joined).room.state === 'playing');
  for (let i = 0; i < 12; i++) solo.say({ t: 'chat', text: 'x' + i }); await wait(400); ok('no flood of messages', solo.got.toast?.text === 'You are writing too fast' && solo.got.chat.text === 'x4', solo.got.chat);
  c.leave(); d.leave(); await wait(3000); ok('a team that is gone for a moment ends nothing', !a.got.matchEnd); await wait(18500);
  ok('the other team has left: won', a.got.matchEnd?.left === true && a.got.matchEnd.winner === a.got.joined.you.team, a.got.matchEnd);

  // the end of a match, in a room of our own
  const map = await loadMap('port'), join = (room, id, team) => { const got = []; const p = room.addHuman({ id, name: id, ws: { readyState: 1, bufferedAmount: 0, send(s) { got.push(JSON.parse(s)); } } }, team); return Object.assign(p, { got, last: (t) => got.filter((m) => m.t === t).at(-1) }); };
  const gone = [], r = new Room({ code: 'E', map, mode: 'ffa', isPrivate: false, toLobby: (id) => { gone.push(id); r.removePlayer(id); } }), x = join(r, 'x'), y = join(r, 'y'), bot = [...r.players.values()].find((q) => q.bot);
  bot.kills = 30; bot.score = 3000; x.kills = 29; x.score = 3400; r.checkWin(); ok('free for all: who has 30 kills has won, not who has more points', x.last('matchEnd').winner === bot.id);
  await wait(14000); ok('the next match does not begin by itself', r.state === 'ended');
  r.handle(x, { t: 'again' }); await wait(200); ok('one is ready: the other is asked', r.state === 'ended' && y.last('ready')?.n === 1 && y.last('ready').of === 2 && y.last('ready').left === 20);
  r.handle(y, { t: 'again' }); await wait(100); ok('both are: it begins, scores at nothing', r.state === 'playing' && x.kills === 0 && bot.kills === 0 && !!y.last('matchStart'));
  x.kills = 30; r.checkWin(); r.handle(x, { t: 'again' }); r.restartAt = 1; await wait(200); ok('who does not answer goes to the lobby, the others play', gone.join() === 'y' && r.state === 'playing' && r.humanCount() === 1); r.destroy();
const q = new Room({ code: 'T', map, mode: 'tdm', isPrivate: true, botCount: 0 }), z = join(q, 'z'), was = z.team; z.hp = 5; q.handle(z, { t: 'team' }); await wait(800);
  ok('changing sides in a match is a death, not a cure', !z.alive && z.deaths === 1 && z.team !== was && z.last('died')?.switched === true, z.hp, z.deaths); q.destroy();
} finally { server.kill(); }
console.log(bad ? `${bad} wrong` : 'matches run as they should'); process.exit(bad ? 1 : 0);
