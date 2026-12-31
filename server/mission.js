// The mission "Iron Commander" (docs/iron-commander-plan.md): one player against the garrison of a map with PLACES (shared/deadfront.js).
// A MissionRoom is a match room whose bots are all on the other side and stand, walk and search instead of roaming. What it tells the page
// (public/js/mission.js): 'mission' (stage, marker, lives, countdown), 'minds' (who suspects or attacks), 'missionEnd'.
import { Room, TICK } from './room.js';
import { WEAPONS, PLAYER } from '../shared/weapons.js';
import { inTheBushes, SHOWS } from '../shared/deadfront.js';
import { makeBody, stepBody, hasLineOfSight, eyeHeight, bodyCollides } from '../shared/physics.js';

const DT = 1 / TICK, now = () => performance.now() / 1000;
const MOST = 9;                 // enemies in the world at once: with the player ten fighters, as many as any match has been measured with
const NEAR = 75, GONE = 95;     // metres: who stands nearer is there, who is calm and farther is taken out again (he keeps his health)
const USE = { radio: 2, alarm: 3 }, REACH = 2.2; // seconds of holding E, metres
const FLEE = 60, LEAVE = 90, SHARE = 22, GIVE_UP = 14; // seconds to catch him, seconds to get out; how far a guard calls; seconds of searching
const LEVELS = {
  normal: { lives: 3, hurts: 0.55, slow: 0.35, miss: 1.7, sees: 1, hp: 400 },
  hard: { lives: 1, hurts: 0.85, slow: 0.1, miss: 1.1, sees: 1.5, hp: 600 },
};
const HEARD = { sniper: 90, shotgun: 65, lmg: 65, ar: 55, smg: 45, pistol: 32 }; // metres a shot is heard; under a third of it he knows from where
const CALM = 0, WONDERS = 1, FIGHTS = 2;
const far = (b, p) => Math.hypot(b.x - p[0], b.z - p[1]);
const turned = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export class MissionRoom extends Room {
  constructor({ code, map, hard, toLobby, won }) { // won(run): keeps what was done, and says what the player has now (server/index.js)
    super({ code, map, mode: 'tdm', isPrivate: false, botCount: 0, toLobby });
    this.openToPublic = false; this.won = won; this.level = LEVELS[hard ? 'hard' : 'normal']; this.hard = !!hard;
    this.reset();
  }
  // ---------- what a match room does otherwise ----------
  isFullForHumans() { return this.humanCount() > 0; }
  pickTeam() { return 'A'; }
  balanceBots() {}
  info() { return { ...super.info(), mission: 'iron', hard: this.hard }; }
  handle(p, m) {
    if (m.t === 'use') { p.using = !!m.on; return; }
    if (m.t !== 'team' && m.t !== 'bots' && m.t !== 'open' && m.t !== 'restart') super.handle(p, m);
  }

  reset() {
    const P = this.map.places;
    for (const p of [...this.players.values()]) if (p.bot) this.players.delete(p.id);
    this.stage = 'radio'; this.lives = this.level.lives; this.alarm = true; this.began = now(); this.until = 0; this.fled = false; this.told = ''; this.minded = '';
    this.helped = false; this.use = null; this.held = 0; this.landed = false;
    this.spot = P.commander[Math.floor(Math.random() * P.commander.length)];
    const one = (role, w, at, more = {}) => ({ role, w, at, hp: role === 'commander' ? this.level.hp : PLAYER.maxHp, ...more });
    this.cast = [
      one('commander', 'lmg', this.spot.at), ...this.spot.guards.map((g) => one('elite', 'shotgun', g)),
      one('sniper', 'sniper', [P.sniper[0], P.sniper[2]], { y: P.sniper[1], yaw: Math.PI / 2 }),
      ...P.patrols.map((way) => one('patrol', 'smg', way[0], { way })),
      ...P.posts.map((g) => one('guard', 'ar', [g[0], g[1]], { yaw: g[2] })), ...P.base.map((g) => one('guard', 'ar', g)),
    ];
    this.fillAt = 0;
  }
  restartMatch() {
    this.reset(); this.state = 'playing'; this.nades = []; this.smokes = []; this.endsAt = now() + 3600;
    for (const p of this.players.values()) { p.alive = false; p.kills = p.deaths = p.score = 0; p.ready = false; this.spawn(p); }
    this.rosterDirty = true; this.broadcast({ t: 'matchStart', room: this.info() });
  }
  addHuman(client, team) { const p = super.addHuman(client, team); p.statsSaved = true; if (!this.started) this.began = now(); this.started = true; this.endsAt = now() + 3600; return p; } // (kills of bots in a mission are no match statistics)

  spawn(p) {
    if (p.bot) return;
    super.spawn(p); p.using = false; p.was = null;
    for (const q of this.players.values()) if (q.bot && q.cast.role !== 'commander') this.calm(q); // a new life, a new chance
  }
  startPlace() { // looking east, where everything is
    const back = this.map.places.back, c = this.boss()?.body, spots = this.stage === 'radio' ? [back.field] : this.stage === 'out' ? [back.base] : [back.base, back.village];
    return [...(c ? spots.find((s) => far(c, s) > 35) || spots.at(-1) : spots[0]), -Math.PI / 2];
  }
  human() { for (const p of this.players.values()) if (!p.bot) return p; }
  boss() { for (const p of this.players.values()) if (p.cast?.role === 'commander') return p; }

  // ---------- who is there ----------
  enter(c) {
    const b = this.newPlayer({ id: 'm' + c.role[0] + Math.random().toString(36).slice(2, 8), name: { commander: 'Iron Commander', elite: 'Bodyguard', sniper: 'Sniper', patrol: 'Patrol', guard: 'Guard' }[c.role], bot: true });
    Object.assign(b, { team: 'B', cast: c, primary: c.w, weapon: c.w, mags: { [c.w]: WEAPONS[c.w].mag, pistol: WEAPONS.pistol.mag }, skin: c.role === 'commander' ? 'iron' : 'default', hp: c.hp, alive: true, spawnedAt: 0, lastDamage: Infinity, frags: c.role === 'elite' ? 1 : 0, smokes: 0 });
    b.body = makeBody(c.at[0], c.y || 0, c.at[1]); b.yaw = b.ai.aimYaw = c.yaw ?? Math.random() * 6.28;
    Object.assign(b.ai, { mind: CALM, doubt: 0, leg: 0, home: c.at, look: b.yaw, lookAt: 0, still: c.role === 'sniper', miss: this.level.miss, slow: c.role === 'sniper' ? 1.2 : this.level.slow });
    this.players.set(b.id, b); c.body = b; this.rosterDirty = true;
    if (c.rush) { const me = this.human(); if (me) this.fightOn(b, [me.body.x, me.body.z], false); } // help knows where to go
  }
  leave(b) { b.cast.hp = b.hp; b.cast.at = b.cast.way ? b.cast.at : b.ai.home; b.cast.body = null; this.players.delete(b.id); this.rosterDirty = true; }
  // the nearest ones are in the world, up to MOST; nobody appears or goes where the player sees it
  fill(me) {
    const seen = (at, y = 0) => hasLineOfSight(this.map.boxes, me.body.x, me.body.y + 1.6, me.body.z, at[0], y + 1.3, at[1]), d = (c) => far(me.body, c.at);
    for (const p of [...this.players.values()]) if (p.bot && p.ai.mind === CALM && p.cast.role !== 'commander' && far(me.body, [p.body.x, p.body.z]) > GONE && !seen([p.body.x, p.body.z], p.body.y)) this.leave(p);
    const start = now() - this.began < 2;
    const want = this.cast.filter((c) => !c.dead && !c.body && (c.rush || d(c) < NEAR + (c.role === 'sniper' ? 25 : 0)) && (start || c.rush || !seen(c.at, c.y))).sort((a, b) => (b.role === 'commander') - (a.role === 'commander') || !!b.rush - !!a.rush || d(a) - d(b));
    let there = [...this.players.values()].filter((p) => p.bot && p.alive).length;
    for (const c of want) {
      if (there >= MOST) { // room for somebody near: the farthest calm one, out of sight, goes
        const out = [...this.players.values()].filter((p) => p.bot && p.alive && p.ai.mind === CALM && p.cast.role !== 'commander' && far(me.body, [p.body.x, p.body.z]) > (c.rush ? 30 : d(c) + 15) && !seen([p.body.x, p.body.z], p.body.y)).sort((a, b) => far(me.body, [b.body.x, b.body.z]) - far(me.body, [a.body.x, a.body.z]))[0];
        if (!out) break; this.leave(out); there--;
      }
      this.enter(c); there++;
    }
  }
  // help for the enemy: comes from the farthest places the player does not see, and knows where to go
  help(n, me) {
    const at = this.map.places.waves.filter((w) => far(me.body, w) > 30 && !hasLineOfSight(this.map.boxes, me.body.x, me.body.y + 1.6, me.body.z, w[0], 1.3, w[1])).sort((a, b) => far(me.body, a) - far(me.body, b));
    for (let i = 0; i < n && at.length; i++) {
      const w = at[i % Math.min(2, at.length)], spot = this.free(w, i);
      this.cast.push({ role: 'guard', w: i % 2 ? 'smg' : 'ar', at: spot, hp: PLAYER.maxHp, rush: true });
    }
  }
  free([x, z], i) { for (let k = i; k < i + 12; k++) { const p = [x + Math.cos(k * 2.4) * (1 + k * 0.4), z + Math.sin(k * 2.4) * (1 + k * 0.4)]; if (this.nav.isWalkable(...p) && !bodyCollides(this.map.boxes, p[0], 0, p[1], 1.85)) return p; } return [x, z]; }

  // ---------- what they notice ----------
  calm(q) { q.ai.mind = CALM; q.ai.doubt = 0; q.ai.target = null; q.ai.path = null; q.ai.lastSeen = null; }
  wonder(q, at) { if (q.ai.mind === FIGHTS) return; if (q.ai.mind === CALM) q.ai.path = null; q.ai.mind = WONDERS; q.ai.where = at; q.ai.till = now() + 10; }
  fightOn(q, at, call = true) {
    const first = q.ai.mind !== FIGHTS; q.ai.mind = FIGHTS; q.ai.where = at; q.ai.till = now() + GIVE_UP; if (!first) return;
    q.ai.path = null; q.ai.doubt = 1; q.ai.react = now() + 0.4 + q.ai.slow;
    if (call) for (const o of this.players.values()) if (o.bot && o.alive && o !== q && far(o.body, [q.body.x, q.body.z]) < SHARE) this.fightOn(o, at, false);
    if (q.cast.role === 'commander' || (q.cast.role === 'elite' && this.boss())) this.meet();
  }
  // who crouches in the undergrowth is not seen, unless he has just shot out of it (inTheBushes: shared/deadfront.js)
  smokeBlocks(ax, ay, az, bx, by, bz) { return super.smokeBlocks(ax, ay, az, bx, by, bz) || (now() - (this.shotAt ?? -9) > SHOWS && inTheBushes(ax, ay, az, bx, by, bz)); }
  noise(at, range) { for (const q of this.players.values()) if (q.bot && q.alive) { const d = far(q.body, at); if (d < range / 3) this.fightOn(q, at); else if (d < range) this.wonder(q, at); } }
  fire(p, w, origin, dirs, seen) { super.fire(p, w, origin, dirs, seen); if (!p.bot) { this.shotAt = now(); this.noise([p.body.x, p.body.z], HEARD[w.id] ?? 50); } }
  stepNades() { const t = now(), due = this.nades.filter((n) => n.kind !== 'smoke' && t >= n.fuseAt); super.stepNades(); for (const n of due) this.noise([n.x, n.z], 70); }
  damage(q, dmg, attacker, weapon, head) {
    const byBot = attacker?.bot && !q.bot; if (attacker?.bot && q.bot) return;
    super.damage(q, byBot ? Math.max(1, Math.round(dmg * this.level.hurts)) : dmg, attacker, weapon, head);
    if (!q.bot) return;
    q.lastDamage = Infinity; // they do not heal
    if (q.alive && attacker) this.fightOn(q, [attacker.body.x, attacker.body.z]);
    if (q.alive && q.cast.role === 'commander' && !this.fled && q.hp <= this.level.hp / 2) this.flee(q);
  }
  kill(q, attacker, weapon, head) {
    if (!q.alive) return;
    super.kill(q, attacker, weapon, head);
    if (!q.bot) { this.lives--; if (this.lives <= 0) this.end(false, 'lives'); return; }
    q.cast.dead = true; q.respawnAt = Infinity; q.goneAt = now() + 4.5;
    if (q.cast.role === 'commander' && this.state === 'playing') { this.stage = 'out'; this.until = now() + LEAVE; const me = this.human(); if (me) this.help(5, me); }
  }

  // how much of the player this one sees, 0 to 1: near, in front, upright and moving counts most
  sight(q, me) {
    const b = q.body, d = far(b, [me.body.x, me.body.z]), reach = (q.cast.role === 'sniper' ? 85 : 45) * (me.body.crouch ? 0.35 : 1); if (d > reach) return 0;
    const ang = Math.abs(turned(Math.atan2(b.x - me.body.x, b.z - me.body.z), q.yaw)); if (ang > (d < 4 ? 2 : 1.05)) return 0;
    const eye = b.y + eyeHeight(b), y = me.body.y + (me.body.crouch ? 0.9 : 1.35);
    if (!hasLineOfSight(this.map.shots, b.x, eye, b.z, me.body.x, y, me.body.z) || this.smokeBlocks(b.x, eye, b.z, me.body.x, y, me.body.z)) return 0;
    return Math.max(0.06, 1 - d / reach) * (ang < 0.5 ? 1 : 0.5) + (d < 7 ? 1 : 0);
  }
  notice(q, me, t) {
    const ai = q.ai; if (!me || t < (ai.noticeAt || 0)) return; const dt = 0.15; ai.noticeAt = t + dt;
    const s = me?.alive ? this.sight(q, me) : 0, here = me && [me.body.x, me.body.z];
    if (ai.mind === FIGHTS) {
      if (me?.alive && (s || ai.target || (q.cast.rush && far(q.body, ai.where) < 6))) { ai.where = here; ai.till = t + GIVE_UP; } // (help hunts: it always finds the way again)
      else if (t > ai.till && !(q.cast.role === 'commander' && this.fled)) { ai.mind = CALM; this.wonder(q, ai.where); }
      return;
    }
    ai.doubt = s ? Math.min(1, ai.doubt + s * 1.3 * this.level.sees * dt) : Math.max(0, ai.doubt - 0.2 * dt); // near and in front: in half a second; far off: in three or more, enough to run from cover to cover
    if (ai.doubt >= 1) return this.fightOn(q, here);
    if (ai.doubt > 0.35) this.wonder(q, here);
    if (me?.alive && !s) { const v = me.pace || 0, d = far(q.body, here); if (Math.abs(q.body.y - me.body.y) < 3 && d < (me.body.crouch ? 0 : v > 4.5 ? 11 : v > 1 ? 5 : 0)) this.wonder(q, here); } // steps
  }
  // they walk, look about and search; the fight itself is every bot's (room.js)
  botThink(p, t) {
    const me = this.human(), ai = p.ai; this.notice(p, me, t);
    const boss = p.cast.role === 'commander', pad = this.map.places.helipad;
    if (boss && this.fled) { const d = far(p.body, pad); this.landed = d < (this.landed ? 10 : 2); } // at the helipad he turns and fights until the helicopter is there
    const flees = boss && this.fled && !this.landed;
    if (ai.mind === FIGHTS && !flees) {
      if (!ai.path || ai.pathIdx >= ai.path.length) { // not in sight: to where he was, then round about there
        const w = ai.where || ai.home; ai.path = null;
        if (!boss && !ai.still && t >= (ai.again || 0)) { ai.again = t + 1; ai.path = this.nav.findPath(p.body.x, p.body.z, ...(far(p.body, w) < 3 ? this.nav.randomOpenPoint(Math.random, [w[0] - 12, w[1] - 12, w[0] + 12, w[1] + 12]) || w : w)); }
        ai.path ||= [[p.body.x, p.body.z]]; ai.pathIdx = 0; ai.goalAt = t + 25;
      }
      const { x, y, z } = p.body; super.botThink(p, t);
      if (ai.still) Object.assign(p.body, { x, y, z, vx: 0, vy: 0, vz: 0 }); // the sniper never leaves his stand
      return;
    }
    let to = null, fast = 0.45, look = null;
    if (flees) { to = pad; fast = 1; }
    else if (ai.mind === WONDERS) { if (t > ai.till) this.calm(p); else { look = ai.where; if (!ai.still && p.cast.role !== 'commander' && far(p.body, ai.where) > 2.5 && t > ai.till - 9) to = ai.where; fast = 0.6; } }
    else if (p.cast.way) { const w = p.cast.way[ai.leg % p.cast.way.length]; if (far(p.body, w) < 1.5) { ai.leg++; ai.restTill = t + 2 + Math.random() * 3; ai.path = null; } if (t > (ai.restTill || 0)) to = w; }
    else if (far(p.body, ai.home) > 1.5 && !ai.still) to = ai.home;
    let mx = 0, mz = 0;
    if (to && far(p.body, to) > 1.2) {
      if (t >= (ai.again || 0) && (!ai.path || ai.pathIdx >= ai.path.length || !ai.to || Math.hypot(ai.to[0] - to[0], ai.to[1] - to[1]) > 2)) { ai.again = t + 0.7; ai.path = this.nav.findPath(p.body.x, p.body.z, ...to); ai.pathIdx = 0; ai.to = to; }
      const wp = ai.path?.[ai.pathIdx]; if (wp) { const dx = wp[0] - p.body.x, dz = wp[1] - p.body.z, d = Math.hypot(dx, dz); if (d < 0.48) ai.pathIdx++; else { mx = dx / d; mz = dz / d; ai.look = Math.atan2(-dx, -dz); } }
    } else {
      if (look) ai.look = Math.atan2(p.body.x - look[0], p.body.z - look[1]);
      else if (t > ai.lookAt) { ai.lookAt = t + 2.5 + Math.random() * 3; ai.look = p.cast.yaw !== undefined ? p.cast.yaw + (Math.random() - 0.5) * 1.4 : ai.look + (Math.random() - 0.5) * 3; }
      ai.path = null;
    }
    const turn = (flees || ai.mind ? 5 : 2) * DT; ai.aimYaw += Math.max(-turn, Math.min(turn, turned(ai.look, ai.aimYaw))); ai.aimPitch *= 0.9; p.yaw = ai.aimYaw; p.pitch = ai.aimPitch;
    if (p.mags[p.weapon] < WEAPONS[p.weapon].mag * 0.5) this.startReload(p);
    stepBody(p.body, { mx, mz, jump: false, crouch: false, slide: false, speedMult: fast }, DT, this.map.boxes);
  }

  // ---------- the course of the mission ----------
  meet() { if (this.stage === 'radio') this.stage = 'commander'; if (this.alarm && !this.helped) { this.helped = true; const me = this.human(); if (me) { this.help(4, me); this.broadcast({ t: 'toast', text: 'The alarm is up: more of them are coming' }); } } }
  flee(q) { this.fled = true; this.stage = 'commander'; this.until = now() + FLEE; q.ai.path = null; }
  checkWin() {} // (a match's rules)
  tick() { if (this.state === 'playing') this.step(); super.tick(); }
  step() {
    const me = this.human(), t = now(), P = this.map.places; if (!me) return;
    for (const q of [...this.players.values()]) if (q.goneAt < t) { this.players.delete(q.id); this.rosterDirty = true; }
    if (t > this.fillAt) { this.fillAt = t + 0.5; if (me.alive) this.fill(me); }
    if (this.until && t > this.until) return this.end(false, this.stage === 'out' ? 'late' : 'escaped');
    const b = me.body; me.pace = me.was ? Math.hypot(b.x - me.was[0], b.z - me.was[1]) / Math.max(0.01, t - me.was[2]) * 0.3 + (me.pace || 0) * 0.7 : 0; me.was = [b.x, b.z, t];
    let use = null;
    if (me.alive && b.y < 1) { if (this.stage === 'radio' && far(b, P.radio) < REACH) use = 'radio'; else if (this.alarm && !this.helped && far(b, P.alarm) < REACH) use = 'alarm'; }
    this.held = use && me.using && use === this.use ? (this.held || 0) + DT : 0; this.use = use;
    if (use && this.held >= USE[use]) { this.held = 0; if (use === 'radio') { this.stage = 'commander'; this.broadcast({ t: 'toast', text: `The map: the commander is at ${this.spot.name}` }); } else { this.alarm = false; this.broadcast({ t: 'toast', text: 'Alarm cut: nobody will come to help him' }); } }
    if (this.stage === 'out' && me.alive && far(b, P.out) < 3) return this.end(true);
    this.tell(me, t);
  }
  tell(me, t) {
    const P = this.map.places, boss = this.boss(), at = this.stage === 'radio' ? P.radio : this.stage === 'out' ? P.out : boss ? [Math.round(boss.body.x), Math.round(boss.body.z)] : this.spot.at;
    const m = { t: 'mission', stage: this.stage, fled: this.fled, at, alarm: this.alarm && !this.helped ? P.alarm : null, lives: this.lives, use: this.use, held: this.use ? Math.round(this.held / USE[this.use] * 20) / 20 : 0, left: this.until ? Math.ceil(this.until - t) : null, time: Math.floor(t - this.began), siren: this.helped, boss: boss?.alive && boss.ai.mind === FIGHTS ? Math.round(boss.hp / this.level.hp * 100) : null };
    const s = JSON.stringify(m); if (s !== this.told) { this.told = s; this.broadcast(m); }
    const minds = {}; for (const q of this.players.values()) if (q.bot && q.alive && (q.ai.mind || q.ai.doubt > 0.05)) minds[q.id] = q.ai.mind === FIGHTS ? 2 : Math.round(Math.min(0.99, Math.max(q.ai.doubt, q.ai.mind ? 0.5 : 0)) * 10) / 10;
    const k = JSON.stringify(minds); if (k !== this.minded) { this.minded = k; this.broadcast({ t: 'minds', m: minds }); }
  }
  end(won, why = '') {
    if (this.state === 'ended') return;
    this.state = 'ended'; this.restartAt = 0; this.endedAt = now(); const me = this.human(), time = Math.floor(now() - this.began), lost = this.level.lives - this.lives;
    if (me) me.ready = false;
    const stars = won ? [true, time <= 600, lost === 0] : [false, false, false];
    this.broadcast({ t: 'missionEnd', won, why, time, lost, kills: me?.kills || 0, hard: this.hard, stars, ...(won && this.won?.({ stars, hard: this.hard, best: time })) });
  }
}
