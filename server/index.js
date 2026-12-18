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
function leaveRoom(c) {
  if (!c.room) return;
  c.room.removePlayer(c.id);
  c.room = null;
}

wss.on('connection', (ws, req) => {
  const c = { id: 'p' + (nextClientId++), ws, name: null, guestN: null, accountKey: null, room: null };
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
      leaveRoom(c);
      const mode = m.mode === 'ffa' ? 'ffa' : 'tdm';
      let room = findPublicRoom(mode);
      if (!room) { room = new Room({ code: newCode(), mode, isPrivate: false }); rooms.set(room.code, room); }
      c.room = room; room.addHuman(c);
      return;
    }
    if (m.t === 'create') {
      leaveRoom(c);
      const room = new Room({ code: newCode(), mode: m.mode, isPrivate: true, hostId: c.id, botCount: Math.max(0, Math.min(9, m.bots ?? 4)) });
      rooms.set(room.code, room);
      c.room = room; room.addHuman(c, 'A');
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
