// One match room on one map (loadMap in shared/maps.js): players (humans + bots), authoritative hits, grenades, smokes, scoring, respawns.
import { WEAPONS, PRIMARIES, GRENADES, PLAYER, FIGHTERS, SECOND, damageAtDistance } from '../shared/weapons.js';
import { SKINS, validSkin } from '../shared/skins.js';
import { bodyCollides, groundUnder, makeBody, stepBody, raycastMap, rayBox, hitboxes, hasLineOfSight, dirFromAngles, eyeHeight } from '../shared/physics.js';
import { navOf } from './nav.js';
import { prepareSpawns, chooseSpawn, lookFrom, homeSide } from './spawns.js';
import { addStats } from './accounts.js';

export const TICK = 20;
const DT = 1 / TICK;
// so many a second, and a few at once: true as long as there is one left
export function allowance(rate, most) { let left = most, then = now(); return () => { const t = now(); left = Math.min(most, left + (t - then) * rate); then = t; return left >= 1 && !!left--; }; }
const MAX_PLAYERS = 10;
const MATCH_TIME = 6 * 60;
const READY_WAIT = 20; // seconds: after the first one wants to play on, the others have this long to say so too
const END_WAIT = 180; // seconds: nobody wants to: everybody back to the lobby
const LEFT_WAIT = 20; // seconds a team may be gone (a reload, a broken line) before the match is over
const SCORE_LIMIT = { tdm: 60, ffa: 30 };
const INTERP_DELAY = 0.12; // as DELAY in public/js/others_motion.js
const REWIND = 0.5; // seconds: a shot is judged by what the shooter saw, but never by something older. Enough for a ping of 350 ms
const BUNCH = 0.2; // seconds: an uneven line brings shots in bunches. One may come this much too early; over time nobody shoots faster
const BEHIND = 4096; // bytes that a line has not taken yet: positions are left out until it has, it would only bring old ones
// What a page says about its own player is believed only as far as a body can move (measured: 7.8 m/s over 1.5 s, sliding all the time).
const PACE = 8.2, RESERVE = 25; // m/s, and metres saved up while a line stood still (3 s of it)
const LEAP = 1.75; // metres above the last ground: a jump and a step
const LOW = 0.45; // metres: so near above the ground counts as on it
const BOT_NAMES = ['Hawk', 'Viper', 'Raven', 'Cobra', 'Falcon', 'Tiger', 'Wolf', 'Shadow', 'Blaze', 'Storm', 'Ghost', 'Ace', 'Rocket', 'Bolt', 'Nova', 'Fury', 'Titan', 'Jinx', 'Rex', 'Echo'];
const now = () => performance.now() / 1000;
const r2 = (v) => Math.round(v * 100) / 100;

let nextEntityId = 1;

// bots wear a random camo, or are the second fighter with that gun
const botLook = (f) => { const all = [...SKINS[f], ...(SECOND[f] ? [SECOND[f].id] : [])]; return all[Math.floor(Math.random() * all.length)]; };

export class Room {
  // humansOnly: friends came as a team, so no bots; it begins once there is somebody to play against. toLobby(id): takes a player out
  constructor({ code, map, mode, isPrivate, hostId, botCount, humansOnly, toLobby }) {
    this.humansOnly = !!humansOnly; this.toLobby = toLobby || ((id) => this.removePlayer(id));
    this.code = code;
    this.map = map; this.nav = navOf(map);
    this.mode = mode === 'ffa' ? 'ffa' : 'tdm';
    this.isPrivate = !!isPrivate;
    this.openToPublic = !isPrivate;
    this.hostId = hostId || null;
    this.players = new Map();
    this.nades = [];
    this.smokes = [];
    this.teamScore = { A: 0, B: 0 };
    this.targetBots = isPrivate ? (botCount ?? 4) : humansOnly ? 0 : MAX_PLAYERS;
    this.state = humansOnly ? 'waiting' : 'playing'; // waiting (for opponents) -> playing -> ended -> playing, when the players want to
    this.endsAt = now() + MATCH_TIME;
    this.restartAt = 0; this.leftAt = 0;
    this.emptySince = now();
    this.rosterDirty = true;
    this.lastRosterAt = 0;
    this.botNameIdx = Math.floor(Math.random() * BOT_NAMES.length);
    prepareSpawns(map, this.nav); this.flip = Math.random() < 0.5; this.fought = false; // which team has which end; the first kill has fallen
    this.at = now(); this.next();
  }

  destroy() { this.gone = true; clearTimeout(this.timer); }
  // Ticks are due every DT; the computer's timer comes late by up to 30 ms. `at` is when a tick was due: bots move the same
  // way in each, so with this time (sent as ts) they move evenly on the players' screens.
  next() {
    this.at += DT; if (now() - this.at > 0.25) this.at = now();
    this.timer = setTimeout(() => { try { this.tick(); } catch (e) { console.error(`room ${this.code}:`, e); } finally { if (!this.gone) this.next(); } }, Math.max(0, (this.at - now()) * 1000));
  }
  // how old a player's last position is (seconds): players send theirs at their own times
  age(p) { return p.bot || !p.alive ? 0 : Math.max(-0.05, Math.min(0.2, this.at - (p.madeAt ?? p.lastStateAt))); }

  humanCount() { let n = 0; for (const p of this.players.values()) if (!p.bot) n++; return n; }
  isFullForHumans() { return this.humanCount() >= MAX_PLAYERS; }

  // ---------- membership ----------
  addHuman(client, preferredTeam) {
    const p = this.newPlayer({ id: client.id, name: client.name, bot: false, ws: client.ws, accountKey: client.accountKey }); p.missions = client.missions;
    p.team = this.pickTeam(preferredTeam, false);
    this.players.set(p.id, p);
    if (!this.hostId) this.hostId = p.id;
    this.emptySince = 0;
    this.balanceBots(p.team);
    this.spawn(p);
    this.rosterDirty = true;
    this.send(p, { t: 'joined', room: this.info(), you: { id: p.id, team: p.team } });
    if (this.state === 'ended') this.again(p); // came in between two matches: is ready for the next one
    this.broadcast({ t: 'chat', from: null, text: `${p.name} joined the match` }, p.id);
    return p;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    if (!p.bot) {
      if (p.accountKey && !p.statsSaved) addStats(p.accountKey, p.kills, p.deaths);
      this.broadcast({ t: 'chat', from: null, text: `${p.name} left the match` });
      if (this.hostId === id) {
        const next = [...this.players.values()].find((q) => !q.bot);
        this.hostId = next ? next.id : null;
        this.broadcastInfo();
      }
      if (this.humanCount() === 0) this.emptySince = now();
      this.balanceBots();
      if (this.state === 'ended') this.tellReady();
    }
    this.rosterDirty = true;
  }

  info() {
    return { code: this.code, map: this.map.id, mode: this.mode, isPrivate: this.isPrivate, openToPublic: this.openToPublic, hostId: this.hostId, targetBots: this.targetBots, endsIn: Math.max(0, this.endsAt - now()), state: this.state };
  }
  broadcastInfo() { this.broadcast({ t: 'roomInfo', room: this.info() }); }

  newPlayer({ id, name, bot, ws, accountKey }) {
    const primary = bot ? PRIMARIES[Math.floor(Math.random() * PRIMARIES.length)] : 'ar';
    return {
      id, name, bot, ws, accountKey: accountKey || null, team: 'A',
      body: makeBody(0, 0, 0), yaw: 0, pitch: 0, ads: false,
      hp: PLAYER.maxHp, alive: false, respawnAt: 0, lastDamage: 0, spawnedAt: 0,
      skin: bot ? botLook(FIGHTERS[primary].id) : 'default',
      primary, weapon: primary, mags: { [primary]: WEAPONS[primary].mag, pistol: WEAPONS.pistol.mag },
      reloadUntil: 0, nextFireAt: 0, frags: GRENADES.frag.perLife, smokes: GRENADES.smoke.perLife, nextNadeAt: 0,
      kills: 0, deaths: 0, assists: 0, score: 0, damagers: new Map(),
      history: [], ping: 0, lastStateAt: now(), msgCount: 0, msgWindow: now(),
      ai: bot ? { target: null, path: null, pathIdx: 0, goalAt: 0, strafe: 1, strafeUntil: 0, react: 0, lastSeen: null, stuckX: 0, stuckZ: 0, stuckT: 0, held: 0, perceiveAt: 0, aimYaw: 0, aimPitch: 0, crouchUntil: 0, jump: false } : null,
    };
  }

  pickTeam(preferred, isBot) {
    if (this.mode === 'ffa') return 'F';
    if ((preferred === 'A' || preferred === 'B') && this.teamCount(preferred, true) < 5) return preferred;
    const ha = this.teamCount('A', true), hb = this.teamCount('B', true);
    if (!isBot && ha !== hb) return ha < hb ? 'A' : 'B';
    const ta = this.teamCount('A', false), tb = this.teamCount('B', false);
    if (ta !== tb) return ta < tb ? 'A' : 'B';
    return Math.random() < 0.5 ? 'A' : 'B';
  }
  teamCount(team, humansOnly) {
    let n = 0;
    for (const p of this.players.values()) if (p.team === team && (!humansOnly || !p.bot)) n++;
    return n;
  }

  balanceBots(preferRemoveFrom) {
    const humans = this.humanCount();
    const want = humans === 0 ? 0 : Math.max(0, Math.min(this.targetBots, MAX_PLAYERS - humans));
    let bots = [...this.players.values()].filter((p) => p.bot);
    while (bots.length > want) {
      let victim = null;
      if (this.mode === 'tdm') {
        const ta = this.teamCount('A', false), tb = this.teamCount('B', false);
        const heavy = preferRemoveFrom && this.teamCount(preferRemoveFrom, false) > 5 ? preferRemoveFrom : (ta >= tb ? 'A' : 'B');
        victim = bots.find((b) => b.team === heavy) || bots[0];
      } else victim = bots[0];
      this.players.delete(victim.id);
      bots = bots.filter((b) => b !== victim);
      this.rosterDirty = true;
    }
    while (bots.length < want) {
      const name = BOT_NAMES[this.botNameIdx++ % BOT_NAMES.length];
      const b = this.newPlayer({ id: 'b' + (nextEntityId++), name, bot: true });
      b.team = this.pickTeam(null, true);
      this.players.set(b.id, b);
      this.spawn(b);
      bots.push(b);
      this.rosterDirty = true;
    }
    // keep TDM teams even: move bots from the bigger team
    if (this.mode === 'tdm') {
      for (let i = 0; i < 10; i++) {
        const ta = this.teamCount('A', false), tb = this.teamCount('B', false);
        if (Math.abs(ta - tb) <= 1) break;
        const big = ta > tb ? 'A' : 'B';
        const b = [...this.players.values()].find((p) => p.bot && p.team === big);
        if (!b) break;
        b.team = big === 'A' ? 'B' : 'A';
        this.spawn(b);
        this.rosterDirty = true;
      }
    }
  }

  // ---------- spawning ----------
  startPlace(p) { // [x, z, yaw]
    const best = chooseSpawn(this, p, now()); // server/spawns.js
    return [best[0] + (Math.random() - 0.5), best[1] + (Math.random() - 0.5), this.fought ? lookFrom(this.map, best) : this.mode === 'ffa' ? Math.atan2(best[0], best[1]) : (best[1] < 0 ? Math.PI : 0)];
  }
  spawn(p) {
    const best = this.startPlace(p);
    p.body = makeBody(best[0], 0, best[1]);
    p.yaw = best[2];
    p.pitch = 0;
    p.hp = PLAYER.maxHp; p.alive = true; p.spawnedAt = now(); p.lastDamage = 0;
    p.mags = { [p.primary]: WEAPONS[p.primary].mag, pistol: WEAPONS.pistol.mag };
    p.weapon = p.primary; p.reloadUntil = 0; p.nextFireAt = 0;
    p.frags = GRENADES.frag.perLife; p.smokes = GRENADES.smoke.perLife;
    p.damagers.clear(); p.history = [];
    p.reserve = 2; p.ground0 = p.body.y; p.inAir = 0;
    if (p.ai) { p.ai.target = null; p.ai.path = null;
      const mates=[...this.players.values()].filter(q=>q.bot && q.team===p.team);
      p.ai.crossing=mates.indexOf(p)%3===0 || Math.random()<.18;
      p.ai.exitSide=-Math.sign(best[1] || 1); p.ai.aimYaw = p.yaw; p.ai.aimPitch = 0; }
    this.send(p, { t: 'spawn', x: p.body.x, y: p.body.y, z: p.body.z, yaw: p.yaw, primary: p.primary, mags: p.mags, frags: p.frags, smokes: p.smokes });
  }

  // ---------- messages from clients ----------
  handle(p, m) {
    const t = now();
    if (t - p.msgWindow > 1) { p.msgWindow = t; p.msgCount = 0; }
    if (++p.msgCount > 150) return;
    switch (m.t) {
      case 'state': return this.onState(p, m);
      case 'shoot': return this.onShoot(p, m);
      case 'reload': return this.startReload(p);
      case 'switch': return this.onSwitch(p, m.weapon);
      case 'loadout': return this.onLoadout(p, m.primary, m.skin);
      case 'skin': p.skin = validSkin(FIGHTERS[p.primary].id, String(m.skin || ''), p.missions); this.rosterDirty = true; return;
      case 'nade': return this.onNade(p, m);
      case 'chat': {
        const text = String(m.text || '').slice(0, 120).trim();
        if (!text) return;
        if (!(p.mayChat ||= allowance(1, 5))()) return this.send(p, { t: 'toast', text: 'You are writing too fast' });
        this.broadcast({ t: 'chat', from: p.name, team: p.team, text });
        return;
      }
      case 'team': {
        if (this.mode !== 'tdm') return;
        const to = p.team === 'A' ? 'B' : 'A';
        if (this.teamCount(to, true) >= 5) return this.send(p, { t: 'toast', text: 'That team is full' });
        if (this.state === 'ended') return;
        p.team = to;
        this.balanceBots();
        if (this.state === 'playing') this.kill(p, null, 'switch', false); // a death like any other: no way out of a fight
        else this.spawn(p); // nobody to fight yet: over to the other side at once
        this.rosterDirty = true;
        return;
      }
      case 'bots': {
        if (!this.isPrivate || p.id !== this.hostId) return;
        this.targetBots = Math.max(0, Math.min(9, m.count | 0));
        this.balanceBots(); this.broadcastInfo();
        return;
      }
      case 'again': return this.again(p);
      case 'open': {
        if (!this.isPrivate || p.id !== this.hostId) return;
        this.openToPublic = !!m.value; this.broadcastInfo();
        return;
      }
      case 'restart': {
        if (!this.isPrivate || p.id !== this.hostId) return;
        this.restartMatch();
        return;
      }
      case 'pong': if (m.ts === p.pingAt) { p.ping = Math.min(999, Math.round(performance.now() - p.pingAt)); p.pingAt = null; } return;
    }
  }

  onState(p, m) {
    if (!p.alive) return;
    const t = now();
    const gone = t - p.lastStateAt, dt = Math.max(0.016, Math.min(0.5, gone));
    p.lastStateAt = t;
    const x = +m.x, y = +m.y, z = +m.z;
    if (![x, y, z].every(Number.isFinite)) return;
    const b = p.body;
    const horiz = Math.hypot(x - b.x, z - b.z);
    const maxMove = PLAYER.slideSpeed * 1.35 * dt + 1.1; // (the longest frame of a slow computer, sliding, is 0.95 m; how fast in all is up to `reserve`)
    p.reserve = Math.min(RESERVE, p.reserve + PACE * gone);
    // Nobody hangs in the air: from half a second on (an uneven line) the highest place possible comes down as a body falls.
    const under = groundUnder(this.map.boxes, x, y, z), stands = y - under < LOW; // who jumps on landing is never seen right on the ground
    const air = stands ? 0 : p.inAir + Math.min(gone, 0.25), fall = Math.max(0, air - 0.5 - PLAYER.jumpVel / PLAYER.gravity);
    const floats = !stands && y > p.ground0 + LEAP - PLAYER.gravity / 2 * fall * fall;
    const leaps = stands && under > p.ground0 + LEAP;
    // Allow rounding at stair edges and along walls (a page sends whole millimetres), reject positions inside a solid wall.
    const inside = bodyCollides(this.map.boxes,x,y+.006,z,(m.c?PLAYER.crouchHeight:PLAYER.height)-.012,PLAYER.radius-.003);
    // nor through a wall, from one side of it to the other (at the height of the chest: the way there of somebody who walked is free)
    const through = !hasLineOfSight(this.map.boxes, b.x, b.y + 1, b.z, x, y + 1, z);
    if (inside || through || horiz > maxMove || horiz > p.reserve || floats || leaps || y > 30 || y < this.map.floor - .1 || Math.abs(x) > this.map.half || Math.abs(z) > this.map.half) {
      if (floats) { b.y = p.ground0 = groundUnder(this.map.boxes, b.x, b.y, b.z); p.inAir = 0; } // down to the ground, not left hanging
      this.send(p, { t: 'correct', x: b.x, y: b.y, z: b.z });
      return;
    }
    p.reserve -= horiz; p.inAir = air; if (stands) p.ground0 = under;
    b.x = x; b.y = y; b.z = z;
    b.crouch = !!m.c;
    p.yaw = around(+m.yaw) ?? 0; p.pitch = Math.max(-1.55, Math.min(1.55, +m.pitch || 0));
    p.ads = !!m.ads; p.ground = m.g !== 0;
    // when they were there, by their own clock: the line brings the messages unevenly, the quickest tells the difference
    const o = t - m.at; if (Number.isFinite(o)) { p.clock = p.clock === undefined || Math.abs(o - p.clock) > 1 || o < p.clock ? o : p.clock + (o - p.clock) * 0.01; p.madeAt = Math.max(t - 0.2, Math.min(t, m.at + p.clock)); }
  }

  onSwitch(p, w) {
    if (w !== p.primary && w !== 'pistol') return;
    if (p.weapon !== w) { p.weapon = w; p.reloadUntil = 0; p.nextFireAt = Math.max(p.nextFireAt, now() + 0.35); }
  }

  onLoadout(p, primary, skin) {
    if (!PRIMARIES.includes(primary)) return;
    p.primary = primary;
    p.skin = validSkin(FIGHTERS[primary].id, String(skin || ''), p.missions);
    this.rosterDirty = true;
    p.mags[primary] ??= WEAPONS[primary].mag; // a gun had before in this life comes back as it was left: choosing is no reload
    p.weapon = primary; p.reloadUntil = 0; p.nextFireAt = Math.max(p.nextFireAt, now() + 0.5);
    this.send(p, { t: 'loadout', primary, mag: p.mags[primary] });
    this.rosterDirty = true;
  }

  startReload(p) {
    const w = WEAPONS[p.weapon];
    if (!p.alive || p.reloadUntil > now() || p.mags[p.weapon] >= w.mag) return;
    p.reloadUntil = now() + w.reload;
  }

  finishReloads() {
    const t = now();
    for (const p of this.players.values()) {
      if (p.reloadUntil && t >= p.reloadUntil) {
        p.mags[p.weapon] = WEAPONS[p.weapon].mag;
        p.reloadUntil = 0;
        this.send(p, { t: 'ammo', weapon: p.weapon, mag: p.mags[p.weapon] });
      }
    }
  }

  onShoot(p, m) {
    if (!p.alive || this.state === 'ended') return;
    const w = WEAPONS[m.weapon];
    if (!w || (m.weapon !== p.primary && m.weapon !== 'pistol')) return;
    if (p.weapon !== m.weapon) this.onSwitch(p, m.weapon);
    const t = now();
    if (p.reloadUntil > t + BUNCH || t < p.nextFireAt - BUNCH) return;
    if (p.reloadUntil) { p.reloadUntil = t; this.finishReloads(); }
    if ((p.mags[m.weapon] | 0) <= 0) { this.send(p, { t: 'ammo', weapon: m.weapon, mag: 0 }); return; }
    let ox = +m.o?.[0], oy = +m.o?.[1], oz = +m.o?.[2];
    if (![ox, oy, oz].every(Number.isFinite)) return;
    const eyeY = p.body.y + eyeHeight(p.body);
    if (Math.hypot(ox - p.body.x, oy - eyeY, oz - p.body.z) > 2.5) return;
    if (!hasLineOfSight(this.map.shots, p.body.x, eyeY, p.body.z, ox, oy, oz)) { ox = p.body.x; oy = eyeY; oz = p.body.z; } // said to be beyond a wall: from the eye, then
    const dirs = Array.isArray(m.d) ? m.d.slice(0, w.pellets).filter(Array.isArray) : [];
    if (!dirs.length) return;
    // the moment the shooter had on the screen, if it can be true (their ping, what is shown late, a little more)
    const guess = t - (p.ping / 2000) - INTERP_DELAY, seen = +m.seen;
    this.fire(p, w, [ox, oy, oz], dirs, Math.max(t - REWIND, seen > 0 ? Math.max(t - p.ping / 1000 - INTERP_DELAY - 0.15, Math.min(t, seen)) : guess));
  }

  // Shared by humans and bots. rewindTime: when the shooter saw the world.
  fire(p, w, origin, dirs, rewindTime) {
    const t = now();
    p.nextFireAt = Math.max(p.nextFireAt, t) + w.fireDelay;
    if (p.nextFireAt < t + w.fireDelay * 0.5) p.nextFireAt = t + w.fireDelay;
    p.mags[p.weapon] -= 1;
    const [ox, oy, oz] = origin;
    const dmgBy = new Map();
    const ends = [];
    for (const d of dirs) {
      let dx = +d[0], dy = +d[1], dz = +d[2];
      const len = Math.hypot(dx, dy, dz);
      if (!Number.isFinite(len) || len < 0.5) continue;
      dx /= len; dy /= len; dz /= len;
      const mh = raycastMap(this.map.shots, ox, oy, oz, dx, dy, dz, w.range);
      let bestT = mh ? mh.t : w.range, bestP = null, head = false;
      for (const q of this.players.values()) {
        if (q === p || !q.alive) continue;
        if (this.mode === 'tdm' && q.team === p.team) continue;
        const pos = this.rewound(q, rewindTime);
        const hb = hitboxes(pos);
        const th = rayBox(ox, oy, oz, dx, dy, dz, hb.head, bestT);
        if (th >= 0 && th < bestT) { bestT = th; bestP = q; head = true; }
        const tb = rayBox(ox, oy, oz, dx, dy, dz, hb.body, bestT);
        if (tb >= 0 && tb < bestT) { bestT = tb; bestP = q; head = false; }
      }
      ends.push([r2(ox + dx * bestT), r2(oy + dy * bestT), r2(oz + dz * bestT), bestP ? 1 : (mh ? 0 : 2), mh && !bestP && mh.normal ? mh.normal : 0]);
      if (bestP) {
        let dmg = damageAtDistance(w, bestT) * (head ? w.headMult : 1);
        const e = dmgBy.get(bestP) || { dmg: 0, head: false };
        e.dmg += dmg; e.head = e.head || head;
        dmgBy.set(bestP, e);
      }
    }
    this.broadcast({ t: 'shot', id: p.id, w: w.id, o: [r2(ox), r2(oy), r2(oz)], e: ends });
    for (const [q, e] of dmgBy) this.damage(q, Math.round(e.dmg), p, w.id, e.head);
  }

  rewound(q, time) {
    const h = q.history;
    if (!h.length || time >= h[h.length - 1].t) return { x: q.body.x, y: q.body.y, z: q.body.z, crouch: q.body.crouch };
    for (let i = h.length - 1; i > 0; i--) {
      const a = h[i - 1], b = h[i];
      if (a.t <= time && time <= b.t) {
        const k = (time - a.t) / Math.max(1e-6, b.t - a.t);
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, crouch: b.crouch };
      }
    }
    const o = h[0];
    return { x: o.x, y: o.y, z: o.z, crouch: o.crouch };
  }

  damage(q, dmg, attacker, weapon, head) {
    if (!q.alive || !(dmg > 0)) return; // (nor what is no number)
    if (now() - q.spawnedAt < 1.5 && attacker && attacker !== q) return; // short spawn protection
    q.hp -= dmg;
    q.lastDamage = now();
    if (attacker && attacker !== q) q.damagers.set(attacker.id, (q.damagers.get(attacker.id) || 0) + dmg);
    const killed = q.hp <= 0;
    if (attacker && attacker !== q) this.send(attacker, { t: 'hit', target: q.id, dmg, head, killed });
    this.send(q, { t: 'dmg', from: attacker ? [r2(attacker.body.x), r2(attacker.body.z)] : null, hp: Math.max(0, q.hp) });
    if (q.ai && attacker && attacker !== q && !q.ai.target) { q.ai.lastSeen = [attacker.body.x, attacker.body.z]; q.ai.path = null; }
    if (killed) this.kill(q, attacker, weapon, head);
  }

  kill(q, attacker, weapon, head) {
    if (!q.alive) return;
    q.alive = false; q.hp = 0;
    q.respawnAt = now() + PLAYER.respawnTime;
    q.deaths++;
    this.fought = true; q.diedAt = [q.body.x, q.body.z];
    const self = !attacker || attacker === q;
    if (!self) {
      attacker.kills++; attacker.score += 100 + (head ? 25 : 0);
      if (this.mode === 'tdm') this.teamScore[attacker.team]++;
      for (const [aid, d] of q.damagers) {
        if (aid === attacker.id || d < 20) continue;
        const a = this.players.get(aid);
        if (a) { a.assists++; a.score += 50; this.send(a, { t: 'assist', victim: q.name }); }
      }
    }
    this.broadcast({ t: 'kill', killer: self ? null : attacker.id, victim: q.id, w: weapon, head: !!head });
    this.send(q, { t: 'died', killer: self ? null : attacker.id, killerName: self ? null : attacker.name, killerHp: self ? 0 : Math.max(0, Math.round(attacker.hp)), killerWeapon: self ? null : weapon, switched: weapon === 'switch', head: !!head, respawnIn: PLAYER.respawnTime });
    this.rosterDirty = true;
    this.checkWin();
  }

  // ---------- grenades ----------
  onNade(p, m) {
    if (!p.alive || this.state === 'ended') return;
    const kind = m.kind === 'smoke' ? 'smoke' : 'frag';
    const t = now();
    if (t < p.nextNadeAt) return;
    if (kind === 'frag' ? p.frags <= 0 : p.smokes <= 0) return;
    const pitch = +m.pitch, d = dirFromAngles(around(+m.yaw) ?? p.yaw, Number.isFinite(pitch) ? Math.max(-1.55, Math.min(1.55, pitch)) : p.pitch);
    this.throwNade(p, kind, d);
  }
  throwNade(p, kind, d) {
    if (kind === 'frag') p.frags--; else p.smokes--;
    p.nextNadeAt = now() + 0.8;
    const ey = p.body.y + eyeHeight(p.body);
    const sp = 17, ahead = this.solid(p.body.x + d[0] * 0.5, ey - 0.1, p.body.z + d[2] * 0.5) ? 0 : 0.5; // right at a wall: not from inside it
    this.nades.push({
      id: nextEntityId++, kind, owner: p.id, team: p.team,
      x: p.body.x + d[0] * ahead, y: ey - 0.1, z: p.body.z + d[2] * ahead,
      vx: d[0] * sp + p.body.vx * 0.5, vy: d[1] * sp + 3, vz: d[2] * sp + p.body.vz * 0.5,
      fuseAt: now() + GRENADES[kind].fuse,
    });
    this.send(p, { t: 'nades', frags: p.frags, smokes: p.smokes });
  }

  // no room for a grenade here
  solid(x, y, z) {
    if (y < this.map.floor + 0.08) return true;
    for (const b of this.map.boxes) if (x > b[0] - 0.08 && x < b[3] + 0.08 && y > b[1] - 0.08 && y < b[4] + 0.08 && z > b[2] - 0.08 && z < b[5] + 0.08) return true;
    return false;
  }

  stepNades() {
    const t = now();
    const sub = 4, dt = DT / sub;
    for (const n of this.nades) {
      for (let i = 0; i < sub; i++) {
        n.vy -= 20 * dt;
        let nx = n.x + n.vx * dt;
        if (this.solid(nx, n.y, n.z)) { n.vx *= -0.4; nx = n.x; }
        let nz = n.z + n.vz * dt;
        if (this.solid(nx, n.y, nz)) { n.vz *= -0.4; nz = n.z; }
        let ny = n.y + n.vy * dt;
        if (this.solid(nx, ny, nz)) { n.vy *= -0.35; n.vx *= 0.65; n.vz *= 0.65; ny = n.y; }
        n.x = nx; n.y = ny; n.z = nz;
      }
    }
    const done = this.nades.filter((n) => t >= n.fuseAt);
    if (!done.length) return;
    this.nades = this.nades.filter((n) => t < n.fuseAt);
    for (const n of done) {
      this.broadcast({ t: 'boom', kind: n.kind, x: r2(n.x), y: r2(n.y), z: r2(n.z) });
      if (n.kind === 'smoke') {
        this.smokes.push({ id: n.id, x: n.x, y: n.y + 0.45, z: n.z, r: GRENADES.smoke.radius, until: t + GRENADES.smoke.duration });
        continue;
      }
      const owner = this.players.get(n.owner);
      const g = GRENADES.frag;
      for (const q of this.players.values()) {
        if (!q.alive) continue;
        const cy = q.body.y + 1;
        const dist = Math.hypot(q.body.x - n.x, cy - n.y, q.body.z - n.z);
        if (dist > g.radius) continue;
        if (this.mode === 'tdm' && owner && q !== owner && q.team === owner.team) continue;
        if (!hasLineOfSight(this.map.shots, n.x, n.y + 0.3, n.z, q.body.x, cy, q.body.z)) continue;
        let dmg = g.damage * Math.pow(1 - dist / g.radius, 0.7);
        if (q === owner) dmg *= 0.6;
        this.damage(q, Math.round(dmg), owner || null, 'frag', false);
      }
    }
  }

  smokeBlocks(ax, ay, az, bx, by, bz) {
    for (const s of this.smokes) {
      // segment-sphere test
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const fx = ax - s.x, fy = ay - s.y, fz = az - s.z;
      const a = dx * dx + dy * dy + dz * dz;
      const b = 2 * (fx * dx + fy * dy + fz * dz);
      const c = fx * fx + fy * fy + fz * fz - s.r * s.r * 0.8;
      const disc = b * b - 4 * a * c;
      if (disc < 0) continue;
      const sq = Math.sqrt(disc);
      const t1 = (-b - sq) / (2 * a), t2 = (-b + sq) / (2 * a);
      if ((t1 >= 0 && t1 <= 1) || (t2 >= 0 && t2 <= 1) || (t1 < 0 && t2 > 1)) return true;
    }
    return false;
  }

  // ---------- bots ----------
  botThink(p, t) {
    const ai = p.ai;
    const b = p.body;
    const eye = b.y + eyeHeight(b);
    let mx = 0, mz = 0, jump = false, crouch = false;

    // perception
    if (t >= ai.perceiveAt) {
      ai.perceiveAt = t + 0.2 + Math.random() * 0.1;
      let best = null, bestD = 1e9;
      for (const q of this.players.values()) {
        if (q === p || !q.alive) continue;
        if (this.mode === 'tdm' && q.team === p.team) continue;
        const dx = q.body.x - b.x, dz = q.body.z - b.z;
        const d = Math.hypot(dx, dz);
        if (d > 85 || d >= bestD) continue;
        const ang = Math.abs(angleDiff(Math.atan2(-dx, -dz), p.yaw));
        if (d > 18 && ang > 1.3) continue; // outside field of view
        const sees = (h) => hasLineOfSight(this.map.shots, b.x, eye, b.z, q.body.x, q.body.y + h, q.body.z) && !this.smokeBlocks(b.x, eye, b.z, q.body.x, q.body.y + h, q.body.z);
        const body = sees(q.body.crouch ? 0.8 : 1.2);
        if (!body && !(q.body.crouch && sees(PLAYER.crouchEye))) continue; // (who looks and shoots over low cover can be seen there)
        best = q; bestD = d; ai.headOnly = !body;
      }
      if (best && ai.target !== best.id) ai.react = t + 0.3 + Math.random() * 0.45 + (ai.slow ?? 0); // slow, miss: a mission's enemies (server/mission.js)
      ai.target = best ? best.id : null;
      if (best) ai.lastSeen = [best.body.x, best.body.z];
    }

    const target = ai.target ? this.players.get(ai.target) : null;
    const w = WEAPONS[p.weapon];
    if (target && target.alive) {
      const dx = target.body.x - b.x, dz = target.body.z - b.z;
      const dist = Math.hypot(dx, dz);
      const aimY = target.body.y + (!target.body.crouch ? 1.25 : ai.headOnly ? 1.15 : 0.75) + (Math.random() < 0.15 && !ai.headOnly ? 0.4 : 0);
      const wantYaw = Math.atan2(-dx, -dz);
      const wantPitch = Math.atan2(aimY - eye, dist);
      const turn = 7 * DT;
      ai.aimYaw += clamp(angleDiff(wantYaw, ai.aimYaw), -turn, turn);
      ai.aimPitch += clamp(wantPitch - ai.aimPitch, -turn, turn);
      p.yaw = ai.aimYaw; p.pitch = ai.aimPitch;
      // movement: strafe, keep preferred range
      if (t > ai.strafeUntil) { ai.strafe = Math.random() < 0.5 ? -1 : 1; ai.strafeUntil = t + 0.5 + Math.random() * 1.1; }
      const pref = p.weapon === 'sniper' ? 40 : p.weapon === 'shotgun' ? 6 : 18;
      const fwd = dist > pref + 6 ? 1 : dist < pref - 6 ? -0.6 : 0;
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      mx = fx * fwd + rx * ai.strafe * 0.8; mz = fz * fwd + rz * ai.strafe * 0.8;
      if (p.weapon === 'sniper') { mx *= 0.3; mz *= 0.3; }
      if (t < ai.crouchUntil) crouch = true;
      else if (Math.random() < 0.004) ai.crouchUntil = t + 1 + Math.random();
      // shooting
      const err = Math.abs(angleDiff(wantYaw, ai.aimYaw)) + Math.abs(wantPitch - ai.aimPitch);
      if (p.mags[p.weapon] <= 0) this.startReload(p);
      else if (t >= ai.react && err < 0.12 && t >= p.nextFireAt && p.reloadUntil <= t && this.state === 'playing') {
        const extra = (p.weapon === 'sniper' ? 0.012 : 0.022 + dist * 0.0006) * (ai.miss ?? 1);
        const spread = w.spreadAds + extra;
        const dirs = [];
        for (let i = 0; i < w.pellets; i++) {
          const yaw = ai.aimYaw + (Math.random() - 0.5) * 2 * spread;
          const pitch = ai.aimPitch + (Math.random() - 0.5) * 2 * spread;
          dirs.push(dirFromAngles(yaw, pitch));
        }
        this.fire(p, w, [b.x, eye, b.z], dirs, t);
        if (p.weapon === 'sniper' || p.weapon === 'shotgun') p.nextFireAt += 0.3 + Math.random() * 0.4;
        else if (Math.random() < 0.08) p.nextFireAt += 0.25 + Math.random() * 0.35; // burst pauses
      }
      // occasional grenade at a target behind cover is skipped in v1; throw at close groups
      if (p.frags > 0 && dist > 10 && dist < 22 && Math.random() < 0.004) {
        this.throwNade(p, 'frag', dirFromAngles(ai.aimYaw, ai.aimPitch + 0.35));
      }
      ai.path = null;
    } else {
      // navigate
      if (!ai.path || ai.pathIdx >= ai.path.length || t > ai.goalAt) {
        let goal;
        if (ai.lastSeen && Math.random() < 0.7) { goal = ai.lastSeen; ai.lastSeen = null; }
        else if (this.mode === 'tdm') {
          let foes = 0, mates = 0, nf = 0, nm = 0; // the enemy's end is where the enemies are: they do not stay at theirs
          for (const q of this.players.values()) if (q.alive) { if (q.team === p.team) { mates += q.body.z; nm++; } else { foes += q.body.z; nf++; } }
          const enemySide = this.fought && nf ? Math.sign(foes / nf - mates / nm) || 1 : -homeSide(this, p.team);
          const half = this.map.half, deep = half - 6, side = this.map.bots.side ?? half * 0.43; // side: from there on it is the enemy's end
          const zMin = Math.random() < 0.6 ? -deep : enemySide * side, zMax = Math.random() < 0.6 ? deep : enemySide * (half - 3);
          goal = this.nav.randomOpenPoint(Math.random, [3 - half, Math.min(zMin, zMax), half - 3, Math.max(zMin, zMax)]);
        } else goal = this.nav.randomOpenPoint();
        const tunnel = this.map.bots.tunnel; // a way under the street, straight along z
        if(tunnel && (b.y<-.12 || ai.crossing)){
          const end=ai.exitSide || 1;
          if(b.y<-.12){
            // Recover the route after a firefight in the station.
            const train=tunnel.train, door=train && b.x<train.x && train.doors.reduce((m,z)=>Math.abs(z-b.z)<Math.abs(m-b.z)?z:m);
            ai.path=[...(door ? [[train.aisle,door],[tunnel.x,door]] : [[tunnel.x,b.z]]),[tunnel.x,end*tunnel.out]];
          }else{
            const entry=-end*tunnel.in;
            ai.path=this.nav.findPath(b.x,b.z,tunnel.x,entry);
            if(ai.path)ai.path.push([tunnel.x,entry],[tunnel.x,end*tunnel.out]);
          }
          ai.crossing=false;
        }else ai.path = this.nav.findPath(b.x, b.z, goal[0], goal[1]);
        ai.pathIdx = 0;
        ai.goalAt = t + 25;
        if (!ai.path) { ai.path = [this.nav.randomOpenPoint()]; }
      }
      const wp = ai.path[ai.pathIdx];
      const dx = wp[0] - b.x, dz = wp[1] - b.z;
      const d = Math.hypot(dx, dz);
      if (d < .48) ai.pathIdx++;
      else { mx = dx / d; mz = dz / d; }
      const wantYaw = Math.atan2(-dx, -dz);
      ai.aimYaw += clamp(angleDiff(wantYaw, ai.aimYaw), -5 * DT, 5 * DT);
      ai.aimPitch *= 0.9;
      p.yaw = ai.aimYaw; p.pitch = ai.aimPitch;
      if (p.mags[p.weapon] < WEAPONS[p.weapon].mag * 0.5) this.startReload(p);
    }
    // stuck detection: hardly any way made although it wants to go. It jumps only if something really held it up: in a fight one steps
    // to and fro on the spot, and on open ground those jumps looked like floating
    if (t - ai.stuckT > 1.5) {
      if (Math.hypot(b.x - ai.stuckX, b.z - ai.stuckZ) < 0.6 && (mx || mz)) { jump = ai.held > 10; ai.path = null; ai.strafe *= -1; }
      ai.stuckX = b.x; ai.stuckZ = b.z; ai.stuckT = t; ai.held = 0;
    }
    const x0 = b.x, z0 = b.z;
    stepBody(b, { mx, mz, jump, crouch, slide: false, speedMult: w.moveMult * 0.92 }, DT, this.map.boxes);
    if ((mx || mz) && b.onGround && Math.hypot(b.x - x0, b.z - z0) < DT * 0.8) ai.held++; // ticks against something: under 0.8 m a second
  }

  // ---------- match flow ----------
  checkWin() {
    if (this.state !== 'playing') return;
    const gone = this.humansOnly && !this.opponents(); this.leftAt = gone ? this.leftAt || now() : 0; // the other side has left
    const lim = SCORE_LIMIT[this.mode];
    let over = now() >= this.endsAt || (gone && now() - this.leftAt > LEFT_WAIT);
    if (this.mode === 'tdm' && (this.teamScore.A >= lim || this.teamScore.B >= lim)) over = true;
    if (this.mode === 'ffa') for (const p of this.players.values()) if (p.kills >= lim) over = true;
    if (!over) return;
    const why = gone ? 'left' : now() >= this.endsAt ? 'time' : 'kills';
    this.state = 'ended';
    this.restartAt = 0; this.endedAt = now(); for (const p of this.players.values()) p.ready = false;
    let winner;
    if (this.mode === 'tdm') winner = gone ? [...this.players.values()].find((p) => !p.bot)?.team || 'draw' : this.teamScore.A === this.teamScore.B ? 'draw' : (this.teamScore.A > this.teamScore.B ? 'A' : 'B');
    else {
      const top = [...this.players.values()].sort((a, b) => b.kills - a.kills || b.score - a.score)[0]; // the first to 30 kills has won, whatever points others have
      winner = top ? top.id : null;
    }
    for (const p of this.players.values()) if (!p.bot && p.accountKey) { addStats(p.accountKey, p.kills, p.deaths); p.statsSaved = true; }
    this.broadcast({ t: 'matchEnd', winner, teamScore: this.teamScore, roster: this.roster(), left: gone, why });
  }

  // is there somebody to play against?
  opponents() { return this.mode === 'ffa' ? this.humanCount() > 1 : this.teamCount('A', true) > 0 && this.teamCount('B', true) > 0; }
  // the next match begins when the players want it, never by itself
  again(p) {
    if (this.state !== 'ended' || p.ready) return;
    p.ready = true; this.restartAt ||= now() + READY_WAIT; this.tellReady();
  }
  tellReady() {
    const all = [...this.players.values()].filter((p) => !p.bot), n = all.filter((p) => p.ready).length;
    if (n && n === all.length) return this.restartMatch();
    this.broadcast({ t: 'ready', n, of: all.length, left: this.restartAt ? Math.max(0, Math.ceil(this.restartAt - now())) : 0 });
  }

  restartMatch() {
    this.state = this.humansOnly && !this.opponents() ? 'waiting' : 'playing'; this.leftAt = 0;
    this.endsAt = now() + MATCH_TIME;
    this.teamScore = { A: 0, B: 0 };
    this.nades = []; this.smokes = [];
    this.flip = !this.flip; this.fought = false; this.used = [];
    for (const p of this.players.values()) { p.alive = false; p.diedAt = null; } // everyone starts anew: nobody keeps clear of where others stood
    for (const p of this.players.values()) {
      if (p.accountKey && !p.statsSaved) addStats(p.accountKey, p.kills, p.deaths); // the host began anew in the middle of a match
      p.statsSaved = false;
      p.kills = 0; p.deaths = 0; p.assists = 0; p.score = 0;
      this.spawn(p);
    }
    this.rosterDirty = true;
    this.broadcast({ t: 'matchStart', room: this.info() });
  }

  roster() {
    return [...this.players.values()].map((p) => ({
      id: p.id, name: p.name, team: p.team, bot: p.bot, acct: !!p.accountKey,
      k: p.kills, d: p.deaths, a: p.assists, s: p.score, ping: p.bot ? 0 : p.ping, w: p.primary, sk: p.skin || 'default',
    }));
  }

  tick() {
    const t = now();
    if (this.state === 'waiting') { this.endsAt = t + MATCH_TIME; if (this.opponents()) this.restartMatch(); }
    if (this.state === 'ended' && (this.restartAt ? t >= this.restartAt : t - this.endedAt > END_WAIT)) { // who has not answered goes to the lobby, the others play
      for (const p of [...this.players.values()]) if (!p.bot && !p.ready) this.toLobby(p.id);
      if (this.state === 'ended' && this.humanCount()) this.restartMatch();
    }
    if (this.state === 'playing') this.checkWin();
    this.finishReloads();

    for (const p of this.players.values()) {
      if (!p.alive) {
        if (t >= p.respawnAt && this.state !== 'ended') { this.spawn(p); this.rosterDirty = true; }
        continue;
      }
      if (p.bot) this.botThink(p, t);
      if (p.hp < PLAYER.maxHp && t - p.lastDamage > PLAYER.regenDelay) {
        p.hp = Math.min(PLAYER.maxHp, p.hp + PLAYER.regenRate * DT);
        if (!p.bot && Math.floor(p.hp) % 10 === 0) this.send(p, { t: 'hp', hp: Math.round(p.hp) });
      }
      if (p.body.y < this.map.floor - 1) this.kill(p, null, 'fall', false);
      p.history.push({ t: this.at - this.age(p), x: p.body.x, y: p.body.y, z: p.body.z, crouch: p.body.crouch });
      while (p.history.length && t - p.history[0].t > 1.2) p.history.shift();
    }
    this.stepNades();
    if (this.smokes.length) this.smokes = this.smokes.filter((s) => t < s.until);

    // snapshot
    const pl = [];
    for (const p of this.players.values()) {
      pl.push([p.id, r2(p.body.x), r2(p.body.y), r2(p.body.z), r2(p.yaw), r2(p.pitch),
        (p.alive ? 1 : 0) | (p.body.crouch ? 2 : 0) | (p.ads ? 4 : 0) | (p.reloadUntil > t ? 8 : 0) | ((p.bot ? p.body.onGround : p.ground !== false) ? 0 : 16),
        Math.max(0, Math.round(p.hp)), p.weapon, Math.round(this.age(p) * 1000)]);
    }
    const snap = {
      t: 'snap', ts: Math.round(this.at * 1000) / 1000, p: pl,
      n: this.nades.map((n) => [n.id, n.kind, r2(n.x), r2(n.y), r2(n.z)]),
      s: this.smokes.map((s) => [s.id, r2(s.x), r2(s.y), r2(s.z), s.r, r2(s.until - t)]),
      time: Math.max(0, Math.round(this.endsAt - t)), score: this.teamScore,
    };
    const json = JSON.stringify(snap);
    for (const p of this.players.values()) if (p.ws && p.ws.readyState === 1 && !(p.ws.bufferedAmount > BEHIND)) p.ws.send(json);

    if (this.rosterDirty || t - this.lastRosterAt > 2) {
      this.rosterDirty = false; this.lastRosterAt = t;
      this.broadcast({ t: 'roster', list: this.roster(), host: this.hostId });
      for (const p of this.players.values()) if (p.ws && !(p.pingAt > performance.now() - 5000)) { p.pingAt = performance.now(); this.send(p, { t: 'ping', ts: p.pingAt }); }
    }
  }

  send(p, obj) {
    if (p && p.ws && p.ws.readyState === 1) p.ws.send(JSON.stringify(obj));
  }
  broadcast(obj, exceptId) {
    const s = JSON.stringify(obj);
    for (const p of this.players.values()) if (p.ws && p.id !== exceptId && p.ws.readyState === 1) p.ws.send(s);
  }
}

// an angle within one turn; nothing if it is none (a page may send any number)
const around = (a) => (Number.isFinite(a) ? Math.atan2(Math.sin(a), Math.cos(a)) : undefined);
function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
