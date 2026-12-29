// Parties over a change of map, a reload, a login and a lost line, with plain connections: node tools/check_party.mjs [server's port, default 39181]
// (starts a server of its own, with the closed maps; about 15 s, as one seat has to run out)
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';

const PORT = process.argv[2] || 39181, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT, FIRELINE_HOST: '127.0.0.1', FIRELINE_TEST_MAPS: '1', FIRELINE_SEAT_HOLD: '9000' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => server.stdout.once('data', r));
let bad = 0; const ok = (name, is, ...more) => { if (!is) bad++; console.log(is ? 'ok ' : 'BAD', name, ...(is ? [] : more.map((m) => JSON.stringify(m)))); };

// a page: what it was last told of each kind
async function page(map = 'factory', seat = null) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`), p = { ws, got: {}, all: [], send: async (m) => { ws.send(JSON.stringify(m)); const back = new Promise((r) => ws.once('pong', r)); ws.ping(); await back; await wait(40); } };
  ws.on('message', (d) => { const m = JSON.parse(d); p.got[m.t] = m; if (m.t !== 'snap') p.all.push(m.t); });
  p.away = async (code) => { const gone = new Promise((r) => ws.once('close', r)); ws.close(code); await gone; await wait(60); };
  await new Promise((r) => ws.once('open', r)); await p.send({ t: 'hello', map, seat }); p.id = p.got.welcome.id; p.name = p.got.welcome.name; return p;
}
const names = (p) => p.got.party.members.map((m) => m.name).join();
async function party(n, map) { const l = await page(map); await l.send({ t: 'partyCreate' }); const all = [l]; while (all.length < n) { const f = await page(map); await f.send({ t: 'partyJoin', code: l.got.party.code }); all.push(f); } return all; }

try {
  await Promise.all([
    (async () => { // the leader takes the party to the port, one friend follows late
      const [l, a, b] = await party(3), { code, seat } = l.got.party;
      ok('all three in', l.got.party.members.length === 3 && a.got.party.code === code);
      ok('nobody is told another\'s key', new Set([l, a, b].map((x) => x.got.party.seat)).size === 3);
      const twin = await page('port', seat); ok('a seat in use is not given away', twin.got.party.code === null && l.got.party.members.length === 3);
      await l.away(4001); for (let i = 0; i < 100 && !a.got.party.members[0].away; i++) await wait(20); ok('friends see the leader on the way', a.got.party.members[0].away && a.got.party.leaderId === l.id);
      const L = await page('port', seat);
      ok('back: same party, name, lead', L.got.party.code === code && L.name === l.name && L.got.party.leaderId === L.id && names(L) === names(a), L.got.party);
      ok('friends are told the map', a.got.party.map === 'port');
      await a.away(4001); const A = await page('port', a.got.party.seat);
      await b.away(4001);
      await L.send({ t: 'quick', map: 'port', mode: 'tdm' });
      ok('leader and friend on one team', L.got.joined && A.got.joined && L.got.joined.room.code === A.got.joined.room.code && L.got.joined.you.team === A.got.joined.you.team);
      const B = await page('port', b.got.party.seat);
      ok('the late one goes in after them, same team', B.got.joined?.room.code === L.got.joined.room.code && B.got.joined.you.team === L.got.joined.you.team, B.got.joined);
      const n = B.all.filter((t) => t === 'joined').length; await B.send({ t: 'joinCode', map: 'port', code: L.got.joined.room.code }); ok('not twice', n === 1 && B.all.filter((t) => t === 'joined').length === 1);
      await L.send({ t: 'leave' }); await L.send({ t: 'partyKick', id: A.id }); ok('kick', A.got.party.code === null && L.got.party.members.length === 2);
      await L.send({ t: 'partyLeave' }); ok('the lead passes on', B.got.party.leaderId === B.id && B.got.party.members.length === 1);
    })(),
    (async () => { // a friend whose page still has another map
      const [l, a] = await party(2, 'port'); await a.away(4001); const A = await page('factory', a.got.party.seat);
      await l.send({ t: 'quick', map: 'port', mode: 'tdm' }); ok('sent to the map first', A.got.otherMap?.map === 'port' && !A.got.joined);
      await A.away(4001); const B = await page('port', A.got.party.seat); ok('then in, same team', B.got.joined?.you.team === l.got.joined.you.team && B.got.joined.room.code === l.got.joined.room.code);
    })(),
    (async () => { // alone: the invite stays good; a party that has gone is said to be gone
      const [l] = await party(1), { code, seat } = l.got.party; await l.away(); const f = await page(); await f.send({ t: 'partyJoin', code }); ok('invite of a leader who reloads', f.got.party.code === code);
      const L = await page('factory', seat); ok('and the leader still leads', L.got.party.leaderId === L.id && f.got.party.members.length === 2);
      const x = await page('factory', 'nonsense'); ok('unknown key', x.got.party.code === null); const y = await page('factory', { a: 1 }); ok('odd key', y.got.party.code === null);
      const full = await page(); await full.send({ t: 'partyJoin', code }); const four = await page(); await four.send({ t: 'partyJoin', code }); ok('no fourth', /full/.test(four.got.error?.text));
    })(),
    (async () => { // who never comes back
      const [l, a] = await party(2), old = l.got.party.seat; await l.away(); ok('a seat is held', a.got.party.members.length === 2);
      await wait(10000); ok('and runs out: the friend leads', a.got.party.members.length === 1 && a.got.party.leaderId === a.id, a.got.party);
      const late = await page('factory', old); ok('too late', late.got.party.code === null);
    })(),
  ]);
} finally { server.kill(); }
console.log(bad ? `${bad} wrong` : 'parties hold'); process.exit(bad ? 1 : 0);
