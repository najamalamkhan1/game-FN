import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { Room, allowance } from './room.js';
import { MissionRoom } from './mission.js';
import { MAPS, FIRST_MAP, isMap, loadMap } from '../shared/maps.js';
import * as accounts from './accounts.js';
import { createParties, MOVING } from './parties.js';
import { packed } from './files.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 3000;

const app = express();
app.use(express.json({ limit: '10kb' }));
const at = (...p) => path.join(ROOT, ...p);
const files = packed([['/shared/', at('shared')], ['/vendor/three/', at('node_modules/three/build')], ['/vendor/three-addons/', at('node_modules/three/examples/jsm')], ['/', at('public')]]);
app.use(files);
app.use('/shared', express.static(path.join(ROOT, 'shared')));
app.use('/vendor/three', express.static(path.join(ROOT, 'node_modules/three/build')));
app.use('/vendor/three-addons', express.static(path.join(ROOT, 'node_modules/three/examples/jsm')));
app.use(express.static(path.join(ROOT, 'public')));

// --- accounts API ---
const attempts = new Map(); // ip -> {n, t}
const HERE = /^(::ffff:)?127\.|^::1$/;
// Whose request it is. Through a tunnel on this computer everybody has its address: Cloudflare says whose it is.
function addressOf(req) {
  const ip = req.socket.remoteAddress || '', from = (HERE.test(ip) && req.headers['cf-connecting-ip']) || ip;
  return from.includes(':') && !from.includes('.') && !HERE.test(from) ? from.split(':').slice(0, 4).join(':') : from; // (one home has a whole block of the long addresses)
}
function limited(req) {
  const ip = addressOf(req);
  if (attempts.size > 5000) attempts.clear();
  const a = attempts.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 60000) { a.n = 0; a.t = Date.now(); }
  a.n++; attempts.set(ip, a);
  return a.n > 20;
}
const failed = (e) => { console.error('account:', e); return { error: 'That did not work, please try again' }; }; // (express 4 does not catch it, and the server would end)
const takeOver = (r, req) => { if (r.token) accounts.addMissions(accounts.userFromToken(r.token).key, accounts.readProof(req.body?.proof)); }; // what he did as a guest
app.post('/api/register', async (req, res) => {
  if (limited(req)) return res.status(429).json({ error: 'Too many attempts, wait a minute' });
  const r = await accounts.register(req.body?.name, req.body?.password).catch(failed); takeOver(r, req);
  res.status(r.error ? 400 : 200).json(r);
});
app.post('/api/login', async (req, res) => {
  if (limited(req)) return res.status(429).json({ error: 'Too many attempts, wait a minute' });
  const r = await accounts.login(req.body?.name, req.body?.password).catch(failed); takeOver(r, req);
  res.status(r.error ? 400 : 200).json(r);
});
app.post('/api/logout', (req, res) => { accounts.logout(req.body?.token); res.json({ ok: true }); });
app.get('/api/me', (req, res) => {
  const u = accounts.userFromToken(req.get('x-token'));
  res.json(u ? { name: u.name, kills: u.kills, deaths: u.deaths, matches: u.matches } : { name: null });
});
app.get('/api/check-name', (req, res) => {
  const name = String(req.query.name || '');
  const err = accounts.validateName(name);
  res.json({ ok: !err && !accounts.isNameTaken(name), error: err || (accounts.isNameTaken(name) ? 'This username is already taken' : null) });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

// --- maps ---
// Each page shows one map and says which (hello, quick, create, joinCode); it only ever plays in rooms on that map.
const maps = new Map(); // id -> loadMap's answer, for the maps this server plays
for (const [id, m] of Object.entries(MAPS)) if (m.open || process.env.FIRELINE_TEST_MAPS === '1') maps.set(id, await loadMap(id));
const mapFor = (c, m) => { if (isMap(m.map)) c.map = m.map; return maps.get(c.map); }; // (nothing: that map is not played here)
const matchMap = (c, m) => { const map = mapFor(c, m); return map?.places ? null : map; }; // (a mission's map has no matches)
const NOT_OPEN = JSON.stringify({ t: 'error', text: 'That map is not open yet.' });
// everyone of a group goes into the room; whoever has another map on the page is sent to the right one first (main.js: otherMap)
function enter(room, group, team) {
  for (const g of group) {
    if (g.map === room.map.id) { g.room = room; room.addHuman(g, team); }
    else g.ws.send(JSON.stringify({ t: 'otherMap', map: room.map.id, code: room.code }));
  }
}

// --- rooms ---
const rooms = new Map(); // code -> Room
const clients = new Map(); // id -> client
let nextClientId = 1;
const usedGuestNumbers = new Set();

function guestName() {
  for (let i = 0; i < 50; i++) {
    const n = 1 + Math.floor(Math.random() * 9999);
    if (!usedGuestNumbers.has(n)) { usedGuestNumbers.add(n); return { name: 'Player_' + n, n }; }
  }
  const n = 10000 + nextClientId; usedGuestNumbers.add(n); return { name: 'Player_' + n, n };
}
function newCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    let c = '';
    for (let i = 0; i < 5; i++) c += chars[Math.floor(Math.random() * chars.length)];
    if (!rooms.has(c) && !parties.has(c)) return c;
  }
}
const parties = createParties({ newCode, isOpen: (id) => maps.has(id), freeGuest: (n) => usedGuestNumbers.delete(n) });
// a public room with space for n humans together (on one team in TDM)
function teamWithSpace(room, n) {
  if (room.mode === 'ffa') return 'F';
  const a = 5 - room.teamCount('A', true), b = 5 - room.teamCount('B', true);
  if (a < n && b < n) return null;
  return a >= b ? 'A' : 'B';
}
function findPublicRoomFor(map, mode, n, humansOnly) {
  let best = null;
  for (const r of rooms.values()) {
    if (r.map !== map || r.mode !== mode || !r.openToPublic || r.state === 'ended' || r.humansOnly !== humansOnly) continue;
    if (r.humanCount() + n > 10 || !teamWithSpace(r, n)) continue;
    if (!best || r.humanCount() > best.humanCount()) best = r;
  }
  return best;
}

function toLobby(id) { const c = clients.get(id); if (c) { leaveRoom(c); c.ws.send(JSON.stringify({ t: 'left', why: 'The next match began without you' })); } }
function leaveRoom(c) {
  if (!c.room) return;
  c.room.removePlayer(c.id);
  c.room = null;
}

// One address may have so many pages open. This computer itself is not counted: tests, or a proxy that does not say who is behind it.
const PAGES = 20, open = new Map(); // address -> pages
const LOBBY = new Set(['quick', 'mission', 'create', 'joinCode', 'leave', 'partyCreate', 'partyJoin', 'partyLeave', 'partyKick']);

wss.on('connection', (ws, req) => {
  const from = addressOf(req);
  if (!HERE.test(from)) {
    if ((open.get(from) || 0) >= PAGES) { ws.on('error', () => {}); return ws.close(4029); } // (main.js says why)
    open.set(from, (open.get(from) || 0) + 1);
    ws.on('close', () => { const n = open.get(from) - 1; if (n) open.set(from, n); else open.delete(from); });
  }
  const lobby = allowance(3, 12), looks = allowance(4, 20);
  const c = { id: 'p' + (nextClientId++), ws, name: null, guestN: null, accountKey: null, room: null, party: null, map: FIRST_MAP, missions: {} };
  clients.set(c.id, c); c.heard = performance.now(); ws.on('pong', () => { c.heard = performance.now(); });
  ws.on('error', () => {}); // a message too long or no message at all: ws closes the line by itself, but without this the server would end
  // whatever a page sends, only that message may fail, never the server with everybody's matches
  let told = false; ws.on('message', (data) => { try { onMessage(data); } catch (e) { if (!told) console.error('message not understood:', e); told = true; } });
  const onMessage = (data) => {
    c.heard = performance.now(); let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'hello') {
      mapFor(c, m);
      const u = accounts.userFromToken(m.token);
      if (c.name) return; // once per connection
      c.missions = u ? u.missions : accounts.readProof(m.proof);
      const seat = parties.held(m.seat); // its place in a party, from the page before this one
      if (u) { c.name = u.name; c.accountKey = u.key; }
      else { const g = seat?.guestN ? { name: seat.name, n: seat.guestN } : guestName(); c.name = g.name; c.guestN = g.n; }
      ws.send(JSON.stringify({ t: 'welcome', id: c.id, name: c.name, account: !!u, missions: c.missions }));
      if (!seat) return parties.none(c);
      const due = parties.back(c, seat), room = due && rooms.get(due.code); // the party started while this page was on its way
      if (room && due.leader.room === room && !room.isFullForHumans()) enter(room, [c], due.team);
      return;
    }
    if (!c.name) return;
    if (LOBBY.has(m.t) && !lobby()) return ws.send(JSON.stringify({ t: 'error', text: 'Too fast. Wait a moment and try again.' }));
    if (m.t === 'quick') {
      const mode = m.mode === 'ffa' ? 'ffa' : 'tdm';
      const map = matchMap(c, m); if (!map) return ws.send(NOT_OPEN);
      // in a party only the leader starts, and the whole party goes in together
      if (c.party && c.party.leaderId !== c.id) return ws.send(JSON.stringify({ t: 'error', text: 'Your party leader starts the match.' }));
      const { there: group, size } = parties.group(c);
      group.forEach(leaveRoom);
      const humansOnly = size > 1; // alone against and beside bots; friends who come as a team meet other teams, never bots
      let room = findPublicRoomFor(map, mode, size, humansOnly);
      if (!room) { room = new Room({ code: newCode(), map, mode, isPrivate: false, humansOnly, toLobby }); rooms.set(room.code, room); }
      const team = teamWithSpace(room, size);
      enter(room, group, team === 'F' ? undefined : team); parties.going(c, room, team);
      return;
    }
    if (m.t === 'mission') { // one player against the garrison (server/mission.js)
      const map = mapFor(c, m); if (!map?.places) return ws.send(NOT_OPEN);
      if (c.party?.members.length > 1) return ws.send(JSON.stringify({ t: 'error', text: 'This mission is for one. Leave your party first.' }));
      leaveRoom(c);
      const room = new MissionRoom({ code: newCode(), map, hard: m.hard === true, toLobby, won: (run) => { const first = !c.missions[map.mission], now = accounts.addMissions(c.accountKey, { [map.mission]: run }, c.missions); Object.assign(c.missions, now.missions); return { ...now, first }; } }); rooms.set(room.code, room);
      return enter(room, [c]);
    }
    if (m.t === 'look') return void (looks() && parties.look(c, m.w, typeof m.sk === 'string' ? m.sk : ''));
    if (m.t === 'partyCreate') return parties.create(c);
    if (m.t === 'partyJoin') { const no = parties.join(c, String(m.code || '').toUpperCase().trim()); if (no) ws.send(JSON.stringify({ t: 'error', text: no })); return; }
    if (m.t === 'partyLeave') return parties.leave(c);
    if (m.t === 'partyKick') return parties.kick(c, m.id);
    if (m.t === 'create') {
      const map = matchMap(c, m); if (!map) return ws.send(NOT_OPEN);
      leaveRoom(c);
      // custom room: no bots unless the host asks for them; the host's party comes along
      const room = new Room({ code: newCode(), map, mode: m.mode, isPrivate: true, hostId: c.id, toLobby, botCount: Math.max(0, Math.min(9, m.bots ?? 0)) });
      rooms.set(room.code, room);
      const group = parties.group(c).there;
      group.forEach(leaveRoom);
      enter(room, [c, ...group.filter((g) => g !== c)], 'A'); parties.going(c, room, 'A');
      return;
    }
    if (m.t === 'joinCode') {
      const room = rooms.get(String(m.code || '').toUpperCase().trim());
      if (!room) return ws.send(JSON.stringify({ t: 'error', text: 'Room not found. Check the code.' }));
      if (c.room === room) return; // is in already: came back into the party's match
      mapFor(c, m);
      if (c.map !== room.map.id) return ws.send(JSON.stringify({ t: 'otherMap', map: room.map.id, code: room.code }));
      if (room.isFullForHumans()) return ws.send(JSON.stringify({ t: 'error', text: 'That room is full (10 players).' }));
      leaveRoom(c);
      // friends joining a private room by code/link go to the host's team (if it has space)
      const host = room.players.get(parties.mateIn(c, room)?.id) || (room.isPrivate ? room.players.get(room.hostId) : null); // a party mate's team first
      c.room = room; room.addHuman(c, m.team || (host ? host.team : undefined));
      return;
    }
    if (m.t === 'leave') { leaveRoom(c); ws.send(JSON.stringify({ t: 'left' })); return; }
    if (c.room) {
      const p = c.room.players.get(c.id);
      if (p) c.room.handle(p, m);
    }
  };
  ws.on('close', (code) => {
    leaveRoom(c);
    if (!parties.away(c, code === MOVING) && c.guestN) usedGuestNumbers.delete(c.guestN);
    clients.delete(c.id);
  });
});

// A line that broke says nothing for minutes. Browsers answer a ping by themselves, even while the page is busy: who has not for
// SILENT ms is gone. Their place in the match is free then and their seat in the party waits for them (main.js gives up a little later).
const SILENT = 12e3;
setInterval(() => {
  for (const c of clients.values()) { if (performance.now() - c.heard > SILENT) c.ws.terminate(); else if (c.ws.readyState === 1) { c.ws.ping(); if (!c.room) c.ws.send('{"t":"here"}'); } } // (a page cannot see pings: in the lobby this tells it the line holds)
}, 4000);

// clean up empty rooms
setInterval(() => {
  const t = performance.now() / 1000;
  for (const [code, r] of rooms) {
    if (r.humanCount() === 0 && r.emptySince && t - r.emptySince > 20) { r.destroy(); rooms.delete(code); }
  }
}, 5000);

app.get('/api/status', (req, res) => {
  res.json({ online: clients.size, rooms: [...rooms.values()].filter((r) => r.openToPublic).map((r) => ({ map: r.map.id, mode: r.mode, players: r.humanCount() })) });
});

// what express cannot read is answered in one line: its own page shows the folders of this computer
app.use((e, req, res, next) => {
  if (res.headersSent) return next(e);
  const status = e.status >= 400 && e.status < 500 ? e.status : 500;
  if (status === 500) console.error('request:', e);
  res.status(status).json({ error: status === 500 ? 'That did not work, please try again' : 'Bad request' });
});

server.listen(PORT, process.env.FIRELINE_HOST || undefined, () => {
  console.log(`Game server running at http://localhost:${PORT}`);
  files.ahead([...['index.html', 'js', ...['district', 'mapv2', 'port', 'props', 'fps', 'local', 'characters'].map((d) => 'models/' + d)].map((d) => at('public', d)), at('shared'), at('node_modules/three/build/three.module.js')]);
});
