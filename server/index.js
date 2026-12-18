import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { Room } from './room.js';
import * as accounts from './accounts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 3000;

const app = express();
app.use(express.json({ limit: '10kb' }));
app.use('/shared', express.static(path.join(ROOT, 'shared')));
app.use('/vendor/three', express.static(path.join(ROOT, 'node_modules/three/build')));
app.use('/vendor/three-addons', express.static(path.join(ROOT, 'node_modules/three/examples/jsm')));
app.use(express.static(path.join(ROOT, 'public')));

// --- accounts API ---
const attempts = new Map(); // ip -> {n, t}
function limited(req) {
  const ip = req.socket.remoteAddress;
  const a = attempts.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 60000) { a.n = 0; a.t = Date.now(); }
  a.n++; attempts.set(ip, a);
  return a.n > 20;
}
app.post('/api/register', (req, res) => {
  if (limited(req)) return res.status(429).json({ error: 'Too many attempts, wait a minute' });
  const r = accounts.register(req.body?.name, req.body?.password);
  res.status(r.error ? 400 : 200).json(r);
});
app.post('/api/login', (req, res) => {
  if (limited(req)) return res.status(429).json({ error: 'Too many attempts, wait a minute' });
  const r = accounts.login(req.body?.name, req.body?.password);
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
    if (!rooms.has(c)) return c;
  }
}
function findPublicRoom(mode) {
  let best = null;
  for (const r of rooms.values()) {
    if (r.mode !== mode || !r.openToPublic || r.isFullForHumans() || r.state !== 'playing') continue;
    if (!best || r.humanCount() > best.humanCount()) best = r;
  }
  return best;
}
// ---------- parties: you + up to 2 friends, queue into matches together ----------
const PARTY_MAX = 3;
const parties = new Map(); // code -> { code, leaderId, members: [clientId] }
function partyCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    let c = '';
    for (let i = 0; i < 5; i++) c += chars[Math.floor(Math.random() * chars.length)];
    if (!parties.has(c) && !rooms.has(c)) return c;
  }
}
function sendParty(party) {
  const msg = { t: 'party', code: party.code, leaderId: party.leaderId, members: party.members.map((id) => ({ id, name: clients.get(id)?.name || '?' })) };
  for (const id of party.members) clients.get(id)?.ws.send(JSON.stringify(msg));
}
function leaveParty(c) {
  const party = c.party;
  if (!party) return;
  c.party = null;
  party.members = party.members.filter((id) => id !== c.id);
  if (c.ws.readyState === 1) c.ws.send(JSON.stringify({ t: 'party', code: null, leaderId: null, members: [] }));
  if (!party.members.length) { parties.delete(party.code); return; }
  if (party.leaderId === c.id) party.leaderId = party.members[0];
  sendParty(party);
}
// a public room with space for n humans together (on one team in TDM)
function teamWithSpace(room, n) {
  if (room.mode === 'ffa') return 'F';
  const a = 5 - room.teamCount('A', true), b = 5 - room.teamCount('B', true);
  if (a < n && b < n) return null;
  return a >= b ? 'A' : 'B';
}
function findPublicRoomFor(mode, n) {
  let best = null;
  for (const r of rooms.values()) {
    if (r.mode !== mode || !r.openToPublic || r.state !== 'playing') continue;
    if (r.humanCount() + n > 10 || !teamWithSpace(r, n)) continue;
    if (!best || r.humanCount() > best.humanCount()) best = r;
  }
  return best;
}

function leaveRoom(c) {
  if (!c.room) return;
  c.room.removePlayer(c.id);
  c.room = null;
}

wss.on('connection', (ws, req) => {
  const c = { id: 'p' + (nextClientId++), ws, name: null, guestN: null, accountKey: null, room: null, party: null };
  clients.set(c.id, c);
  ws.on('message', (data) => {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'hello') {
      const u = accounts.userFromToken(m.token);
      if (u) { c.name = u.name; c.accountKey = u.key; }
      else { const g = guestName(); c.name = g.name; c.guestN = g.n; }
      ws.send(JSON.stringify({ t: 'welcome', id: c.id, name: c.name, account: !!u }));
      return;
    }
    if (!c.name) return;
    if (m.t === 'quick') {
      const mode = m.mode === 'ffa' ? 'ffa' : 'tdm';
      // in a party only the leader starts, and the whole party goes in together
      if (c.party && c.party.leaderId !== c.id) return ws.send(JSON.stringify({ t: 'error', text: 'Your party leader starts the match.' }));
      const group = (c.party ? c.party.members : [c.id]).map((id) => clients.get(id)).filter(Boolean);
      group.forEach(leaveRoom);
      let room = findPublicRoomFor(mode, group.length);
      if (!room) { room = new Room({ code: newCode(), mode, isPrivate: false }); rooms.set(room.code, room); }
      const team = teamWithSpace(room, group.length);
      for (const g of group) { g.room = room; room.addHuman(g, team === 'F' ? undefined : team); }
      return;
    }
    if (m.t === 'partyCreate') {
      if (!c.party) {
        const party = { code: partyCode(), leaderId: c.id, members: [c.id] };
        parties.set(party.code, party); c.party = party;
      }
      sendParty(c.party);
      return;
    }
    if (m.t === 'partyJoin') {
      const party = parties.get(String(m.code || '').toUpperCase().trim());
      if (!party) return ws.send(JSON.stringify({ t: 'error', text: 'That party is gone. Ask for a new invite link.' }));
      if (party === c.party) return sendParty(party);
      if (party.members.length >= PARTY_MAX) return ws.send(JSON.stringify({ t: 'error', text: 'That party is full (3 players).' }));
      leaveParty(c);
      party.members.push(c.id); c.party = party;
      sendParty(party);
      return;
    }
    if (m.t === 'partyLeave') { leaveParty(c); return; }
    if (m.t === 'partyKick') {
      if (c.party && c.party.leaderId === c.id && m.id !== c.id) { const k = clients.get(m.id); if (k && k.party === c.party) leaveParty(k); }
      return;
    }
    if (m.t === 'create') {
      leaveRoom(c);
      // custom room: no bots unless the host asks for them; the host's party comes along
      const room = new Room({ code: newCode(), mode: m.mode, isPrivate: true, hostId: c.id, botCount: Math.max(0, Math.min(9, m.bots ?? 0)) });
      rooms.set(room.code, room);
      const group = (c.party && c.party.leaderId === c.id ? c.party.members : [c.id]).map((id) => clients.get(id)).filter(Boolean);
      group.forEach(leaveRoom);
      c.room = room; room.addHuman(c, 'A');
      for (const g of group) if (g !== c) { g.room = room; room.addHuman(g, 'A'); }
      return;
    }
    if (m.t === 'joinCode') {
      const room = rooms.get(String(m.code || '').toUpperCase().trim());
      if (!room) return ws.send(JSON.stringify({ t: 'error', text: 'Room not found. Check the code.' }));
      if (room.isFullForHumans()) return ws.send(JSON.stringify({ t: 'error', text: 'That room is full (10 players).' }));
      leaveRoom(c);
      // friends joining a private room by code/link go to the host's team (if it has space)
      const host = room.isPrivate ? room.players.get(room.hostId) : null;
      c.room = room; room.addHuman(c, m.team || (host ? host.team : undefined));
      return;
    }
    if (m.t === 'leave') { leaveRoom(c); ws.send(JSON.stringify({ t: 'left' })); return; }
    if (c.room) {
      const p = c.room.players.get(c.id);
      if (p) c.room.handle(p, m);
    }
  });
  ws.on('close', () => {
    leaveRoom(c);
    leaveParty(c);
    if (c.guestN) usedGuestNumbers.delete(c.guestN);
    clients.delete(c.id);
  });
});

// clean up empty rooms
setInterval(() => {
  const t = performance.now() / 1000;
  for (const [code, r] of rooms) {
    if (r.humanCount() === 0 && r.emptySince && t - r.emptySince > 20) { r.destroy(); rooms.delete(code); }
  }
}, 5000);

app.get('/api/status', (req, res) => {
  res.json({ online: clients.size, rooms: [...rooms.values()].filter((r) => r.openToPublic).map((r) => ({ mode: r.mode, players: r.humanCount() })) });
});

server.listen(PORT, process.env.FIRELINE_HOST || undefined, () => console.log(`Game server running at http://localhost:${PORT}`));
