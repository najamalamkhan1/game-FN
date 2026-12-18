import * as THREE from 'three';
import { MAP_BOXES } from '/shared/map.js';
import { WEAPONS, PRIMARIES, PLAYER, FIGHTERS } from '/shared/weapons.js';
import { makeBody, stepBody, eyeHeight, raycastMap, dirFromAngles } from '/shared/physics.js';
import { buildWorld } from './world.js';
import { makeGun, makePlayer, setPlayerGun, posePlayer, makeNameSprite, playerColor, OUTFITS, TEAM_COLORS } from './models.js';
import { Effects } from './effects.js';
import { loadWeaponModels, weaponModelsReady } from './weaponModels.js';
import { loadCharacters, makeCharacter, poseCharacter } from './characterModels.js';
import { loadFpsArms, fpsArmsReady, makeFpsViewmodel, playFps, updateFps } from './fpsArms.js';
import * as A from './audio.js';

const $ = (id) => document.getElementById(id);
const nowS = () => performance.now() / 1000;
const GAME_NAME = 'FIRELINE';

// ---------------- settings ----------------
const settings = Object.assign({ sens: 1, adsSens: 0.8, fov: 85, vol: 0.6, toggleAds: false, mode: 'tdm' }, safeJSON(localStorage.getItem('fl_settings')));
function safeJSON(s) { try { return JSON.parse(s) || {}; } catch { return {}; } }
function saveSettings() { localStorage.setItem('fl_settings', JSON.stringify(settings)); }
A.setVolume(settings.vol);

// ---------------- renderer / scenes ----------------
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
let quality=1;
const baseRatio=()=>Math.min(devicePixelRatio,1.25,1440/innerWidth,900/innerHeight);
renderer.setPixelRatio(baseRatio());
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.autoClear = false;
renderer.localClippingEnabled = true; // first-person arms are cut by a clipping plane

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(settings.fov, 1, 0.14, 510);
camera.rotation.order = 'YXZ';
const world = buildWorld(scene, renderer);
const matchButtons=['btnPlay','btnCreate','btnJoin'].map($);
const playText=$('btnPlay').textContent;
matchButtons.forEach(el=>el.disabled=true);
$('btnPlay').textContent='Loading Industrial District…';
world.ready.then(()=>{
  matchButtons.forEach(el=>el.disabled=false);
  $('btnPlay').textContent=playText;
}).catch(()=>{ $('btnPlay').textContent='Map failed to load · Refresh'; });
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
const effects = new Effects(scene);

const vmScene = new THREE.Scene();
const vmCamera = new THREE.PerspectiveCamera(62, 1, 0.01, 10);
vmScene.add(new THREE.HemisphereLight(0xdfe9f5, 0x9a907d, 2.3));
const vmSun = new THREE.DirectionalLight(0xfff1dc, 1.6); vmSun.position.set(1, 2, 1); vmScene.add(vmSun);
const vmRoot = new THREE.Group(); vmScene.add(vmRoot);
let vm = null; // { group, muzzle, id }
const flashTex = effects.flashTex;
const vmFlash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
vmFlash.scale.setScalar(.16);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(baseRatio()*quality);
  renderer.setSize(w, h, false);
  camera.aspect = vmCamera.aspect = w / h;
  camera.updateProjectionMatrix(); vmCamera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------------- game state ----------------
const G = {
  inGame: false, room: null, team: null, alive: false,
  body: makeBody(0, 0, -42), yaw: 0, pitch: 0, camEye: PLAYER.eye,
  hp: 100, primary: 'ar', weapon: 'ar', mags: {}, reloadEnd: 0, switchUntil: 0, nextFire: 0,
  adsHeld: false, adsToggled: false, adsT: 0, frags: 2, smokes: 2, nextNade: 0,
  recoil: 0, recoilYaw: 0, kick: 0, throwAnim: 0,
  firing: false, triggerReleased: true,
  roster: [], rosterById: new Map(), host: null,
  remotes: new Map(),
  deadAt: 0, respawnAt: 0, killerId: null,
  lastSend: 0, stepDist: 0, lastSnap: null, matchEnded: false,
  slideQueued: false,
};
let myId = null, myName = null, myAccount = false;
const keys = {};

// ---------------- networking ----------------
let ws = null;
function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  ws.onopen = () => send({ t: 'hello', token: localStorage.getItem('fl_token') });
  ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } onMsg(m); };
  ws.onclose = () => {
    if (G.inGame) exitGame();
    $('loading').classList.remove('hidden');
    $('loading').querySelector('.hint').textContent = 'Connection lost, reconnecting';
    setTimeout(connect, 1500);
  };
}

function onMsg(m) {
  switch (m.t) {
    case 'welcome': {
      myId = m.id; myName = m.name; myAccount = m.account;
      $('loading').classList.add('hidden');
      updateUserBox();
      const code = new URLSearchParams(location.search).get('room');
      if (code && !G.inGame) { history.replaceState(null, '', '/'); send({ t: 'joinCode', code }); }
      break;
    }
    case 'joined': enterGame(m.room, m.you); break;
    case 'left': exitGame(); break;
    case 'error': $('menuError').textContent = m.text; break;
    case 'roomInfo': G.room = m.room; updatePauseMenu(); updateRoomBadge(); break;
    case 'snap': onSnap(m); break;
    case 'roster': onRoster(m); break;
    case 'spawn': onSpawn(m); break;
    case 'shot': onShot(m); break;
    case 'hit': onHit(m); break;
    case 'assist': showBanner('Assist', '+50'); break;
    case 'dmg': onDamaged(m); break;
    case 'hp': if (G.alive) G.hp = m.hp; break;
    case 'kill': onKillFeed(m); break;
    case 'died': onDied(m); break;
    case 'ammo':
      G.mags[m.weapon] = m.mag;
      if (m.weapon === G.weapon && m.mag > 0) G.reloadEnd = 0; // a full magazine ends the reload
      break;
    case 'loadout': G.primary = m.primary; G.mags[m.primary] = m.mag; break;
    case 'nades': G.frags = m.frags; G.smokes = m.smokes; break;
    case 'correct': G.body.x = m.x; G.body.y = m.y; G.body.z = m.z; G.body.vx = G.body.vz = 0; break;
    case 'boom': onBoom(m); break;
    case 'chat': addChat(m.from, m.text, m.team); break;
    case 'toast': toast(m.text); break;
    case 'matchEnd': onMatchEnd(m); break;
    case 'matchStart': G.room = m.room; G.matchEnded = false; $('matchEnd').classList.add('hidden'); toast('New match started'); break;
    case 'ping': send({ t: 'pong', ts: m.ts }); break;
  }
}

// ---------------- entering / leaving ----------------
function enterGame(room, you) {
  G.inGame = true; G.room = room; G.team = you.team; G.matchEnded = false;
  $('menu').classList.add('hidden'); $('hud').classList.remove('hidden');
  $('menuError').textContent = '';
  $('matchEnd').classList.add('hidden');
  $('modeLabel').textContent = room.mode === 'tdm' ? 'Team deathmatch' : 'Free for all';
  updateRoomBadge(); updatePauseMenu();
  buildViewmodel();
  const saved = localStorage.getItem('fl_primary');
  if (saved && saved !== G.primary && PRIMARIES.includes(saved)) chooseLoadout(saved);
  lockPointer();
  if (room.isPrivate) toast(`Room ${room.code} is ready, press Esc to copy the invite link`, 5000);
}
function exitGame() {
  G.inGame = false; G.alive = false;
  for (const r of G.remotes.values()) scene.remove(r.model);
  G.remotes.clear();
  effects.syncSmokes([]); effects.syncNades([]);
  $('hud').classList.add('hidden'); $('menu').classList.remove('hidden');
  ['pause', 'loadout', 'death', 'board', 'matchEnd', 'scope'].forEach((id) => $(id).classList.add('hidden'));
  if (document.pointerLockElement) document.exitPointerLock();
  fetchMe();
}
function updateRoomBadge() {
  if (!G.room) return;
  $('roomBadge').innerHTML = G.room.isPrivate ? `Private room <span class="plate">${esc(G.room.code)}</span>` + (G.room.openToPublic ? ' · open to public' : '') : 'Public match';
}

// ---------------- snapshots / remote players ----------------
function onSnap(m) {
  G.lastSnap = m;
  const t = nowS();
  const seen = new Set();
  for (const e of m.p) {
    const [id, x, y, z, yaw, pitch, flags, hp, weapon] = e;
    seen.add(id);
    if (id === myId) {
      if (G.alive) G.hp = hp;
      continue;
    }
    let r = G.remotes.get(id);
    if (!r) r = createRemote(id);
    r.buf.push({ t, x, y, z, yaw, pitch, alive: !!(flags & 1), crouch: !!(flags & 2), ads: !!(flags & 4), reload: !!(flags & 8), weapon, hp });
    if (r.buf.length > 30) r.buf.shift();
  }
  for (const [id, r] of G.remotes) if (!seen.has(id)) { scene.remove(r.model); G.remotes.delete(id); }
  effects.syncNades(m.n);
  effects.syncSmokes(m.s);
  // top bar
  $('timer').textContent = fmtTime(m.time);
  if (G.room && G.room.mode === 'tdm') { $('scoreA').textContent = m.score.A; $('scoreB').textContent = m.score.B; }
}

function createRemote(id) {
  const info = G.rosterById.get(id);
  const team = info ? info.team : 'F';
  const fighter = fighterOf(info ? info.w : 'ar');
  const model = makePlayer(playerColor(team, id), fighter);
  scene.add(model);
  const r = { id, model, buf: [], team, fighter, name: null, tag: null, lastPos: new THREE.Vector3(), speed: 0 };
  G.remotes.set(id, r);
  refreshRemoteTag(r);
  return r;
}
function isEnemy(team) { return !G.room || G.room.mode === 'ffa' || team !== G.team; }
function refreshRemoteTag(r) {
  const info = G.rosterById.get(r.id);
  if (!info) return;
  const fighter = fighterOf(info.w);
  if (info.team !== r.team || fighter !== r.fighter) { // team or fighter changed: rebuild the model
    scene.remove(r.model);
    r.model = makePlayer(playerColor(info.team, r.id), fighter); scene.add(r.model);
    r.team = info.team; r.fighter = fighter; r.name = null; r.tag = null;
  }
  if (r.name === info.name && r.tag) return;
  if (r.tag) r.model.remove(r.tag);
  const enemy = isEnemy(info.team);
  r.tag = makeNameSprite(info.name + (info.bot ? ' [BOT]' : ''), enemy ? '#ff6b63' : '#8fb8ff');
  if (!enemy) { r.tag.material.depthTest = false; }
  r.model.add(r.tag);
  r.name = info.name;
}

// Only reject a fighter when a single solid occluder covers the entire
// projected character envelope. Keep the safety margin for arms and motion.
const occluders=MAP_BOXES.filter(b=>b[1]===0&&b[4]>=2.5&&/^(cont_|warehouse|boundary)/.test(b[6]));
function occluded(x,y,z){
  const a=camera.position;
  if(a.y<0||y<0)return false;
  for(const b of occluders){
    const axis=b[3]-b[0]>b[5]-b[2]?2:0;
    const dx=axis===2?z-a.z:x-a.x;
    if(Math.abs(dx)<4)continue;
    const u=((b[axis]+b[axis+3])*.5-(axis===2?a.z:a.x))/dx;
    if(u<=0||u>=1-1.5/Math.abs(dx))continue;
    const across=axis===2?a.x+(x-a.x)*u:a.z+(z-a.z)*u;
    if(across-1.2*u<b[2-axis]||across+1.2*u>b[5-axis])continue;
    if(a.y+(y-a.y)*u>=0 && a.y+(y+2.18-a.y)*u<=b[4])return true;
  }
  return false;
}
const viewVolume=new THREE.Frustum(), viewMatrix=new THREE.Matrix4(),actorBounds=new THREE.Sphere(new THREE.Vector3(),1.8);
function updateRemotes(dt) {
  camera.updateMatrixWorld();
  viewVolume.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const rt = nowS() - 0.1;
  for (const r of G.remotes.values()) {
    const b = r.buf;
    if (!b.length) continue;
    let a = b[0], c = b[b.length - 1];
    for (let i = b.length - 1; i > 0; i--) { if (b[i - 1].t <= rt) { a = b[i - 1]; c = b[i]; break; } }
    const k = c.t > a.t ? Math.max(0, Math.min(1, (rt - a.t) / (c.t - a.t))) : 1;
    const x = a.x + (c.x - a.x) * k, y = a.y + (c.y - a.y) * k, z = a.z + (c.z - a.z) * k;
    const yaw = a.yaw + angDiff(c.yaw, a.yaw) * k;
    const m = r.model;
    const idt = Math.max(dt, 1e-3);
    const jumped=r.lastPos.distanceToSquared(tmpV.set(x,y,z))>9;
    const vx=jumped?0:(x-r.lastPos.x)/idt, vz=jumped?0:(z-r.lastPos.z)/idt, vy=jumped?0:(y-r.lastPos.y)/idt;
    const kk = Math.min(1, dt * 10);
    r.vx = (r.vx || 0) + (vx - (r.vx || 0)) * kk;
    r.vz = (r.vz || 0) + (vz - (r.vz || 0)) * kk;
    r.vy = (r.vy || 0) + (vy - (r.vy || 0)) * kk;
    r.speed = Math.hypot(r.vx, r.vz);
    r.lastPos.set(x, y, z);
    const snap=m.position.distanceToSquared(tmpV.set(x,y,z))>9;
    m.position.lerp(tmpV,snap?1:1-Math.exp(-dt*25));
    m.rotation.y += angDiff(yaw,m.rotation.y)*(snap?1:1-Math.exp(-dt*18));
    actorBounds.center.set(x,y+.95,z);
    const separated=(camera.position.y<-.8&&Math.abs(camera.position.z)<20&&y>=0)||
       (camera.position.y>.5&&y<-3.5&&Math.abs(z)<20&&Math.abs(camera.position.x-6)>5);
    if(separated||!viewVolume.intersectsSphere(actorBounds)||occluded(x,y,z)){
      m.visible=false;
      if(c.alive)r.deadAt=0;
      else r.deadAt ||= nowS();
      continue;
    }
    setPlayerGun(m, c.weapon);
    // velocity in the player's own frame: forward is -Z rotated by yaw
    const vf = -(r.vx * Math.sin(yaw) + r.vz * Math.cos(yaw));
    const vr = r.vx * Math.cos(yaw) - r.vz * Math.sin(yaw);
    posePlayer(m, {
      speed: r.speed, vf, vr, crouch: c.crouch, pitch: c.pitch, dt, alive: c.alive,
      air: Math.abs(r.vy) > 2.2, reloading: c.reload, firing: nowS() - (r.lastShot || 0) < 0.3,
    });
    m.visible = c.alive || (nowS() - (r.deadAt || 0) < 3);
    if (!c.alive && !r.deadAt) r.deadAt = nowS();
    if (c.alive) r.deadAt = 0;
    if (r.tag) r.tag.visible = c.alive;
  }
}

function onRoster(m) {
  G.roster = m.list; G.host = m.host;
  G.rosterById = new Map(m.list.map((p) => [p.id, p]));
  const me = G.rosterById.get(myId);
  if (me && me.team !== G.team) {
    G.team = me.team;
    for (const r of G.remotes.values()) { r.name = null; refreshRemoteTag(r); }
  }
  for (const r of G.remotes.values()) refreshRemoteTag(r);
  if (G.room && G.room.mode === 'ffa') {
    const top = Math.max(0, ...m.list.map((p) => p.k));
    $('scoreA').textContent = me ? me.k : 0; $('scoreB').textContent = top;
  }
  if (!$('board').classList.contains('hidden')) renderBoard($('board'));
  updatePauseMenu();
}

// ---------------- spawning / death ----------------
function onSpawn(m) {
  G.alive = true;
  G.body = makeBody(m.x, m.y, m.z);
  G.yaw = m.yaw; G.pitch = 0; G.hp = 100;
  G.primary = m.primary; G.weapon = m.primary;
  G.mags = { ...m.mags }; G.reloadEnd = 0; G.switchUntil = nowS() + 0.3;
  G.frags = m.frags; G.smokes = m.smokes;
  G.deadAt=null;G.camEye=PLAYER.eye;G.kick=0;G.adsToggled = false; G.recoil = 0; G.recoilYaw = 0;
  $('death').classList.add('hidden');
  buildViewmodel();
}
function onDied(m) {
  G.fallStart=camera.position.y; G.fallPitch=camera.rotation.x; G.fallSign=Math.random()<.5?-1:1; G.alive = false; G.deadAt = nowS(); G.respawnAt = nowS() + m.respawnIn; G.killerId = m.killer;
  G.adsToggled = false; G.firing = false;
  $('deathBy').textContent = m.killerName || 'yourself';
  $('deathHp').textContent = m.killerName ? `${m.killerName} had ${m.killerHp} HP left` : '';
  $('death').classList.remove('hidden');
  $('scope').classList.add('hidden');
}

// ---------------- shots / hits ----------------
const tmpV = new THREE.Vector3();
function onShot(m) {
  const o = new THREE.Vector3(m.o[0], m.o[1], m.o[2]);
  const mine = m.id === myId;
  if (!mine) {
    const r = G.remotes.get(m.id);
    if (r) r.lastShot = nowS();
    const gun = r && r.model.userData.gun;
    const from = gun && gun.userData.muzzle
      ? gun.localToWorld(gun.userData.muzzle.clone())
      : r ? r.model.position.clone().add(new THREE.Vector3(0, 1.45, 0)).addScaledVector(dirFromYaw(r.model.rotation.y), 0.7) : o;
    for (const e of m.e) effects.tracer(from, tmpV.set(e[0], e[1], e[2]).clone());
    effects.muzzle(from);
    const d = o.distanceTo(camera.position);
    A.playShot(m.w, Math.max(1, d), panFor(o));
  }
  for (const e of m.e) if (e[3] !== 2) effects.impact(e, e[4], e[3]);
}
function onHit(m) {
  const hm = $('hitmarker');
  hm.className = 'show' + (m.head ? ' head' : '') + (m.killed ? ' kill' : '');
  clearTimeout(onHit.t); onHit.t = setTimeout(() => { hm.className = ''; }, 120);
  A.playHit(m.head);
  if (m.killed) {
    const info = G.rosterById.get(m.target);
    showBanner(`Eliminated ${info ? info.name : ''}`, m.head ? '+125 Headshot' : '+100');
    A.playKill();
  }
}
function onDamaged(m) {
  G.hp = m.hp;
  A.playHurt();
  const v = $('vignette');
  v.style.transition = 'none'; v.style.boxShadow = 'inset 0 0 160px 50px rgba(200,0,0,.55)';
  requestAnimationFrame(() => { v.style.transition = 'box-shadow .8s'; v.style.boxShadow = ''; });
  if (m.from) {
    const ang = Math.atan2(m.from[0] - G.body.x, m.from[1] - G.body.z);
    const rel = -(ang - (G.yaw + Math.PI));
    const el = document.createElement('div');
    el.className = 'dmg-dir';
    el.style.transform = `rotate(${rel}rad)`;
    $('dmgDirs').appendChild(el);
    setTimeout(() => { el.style.opacity = 0; }, 400);
    setTimeout(() => el.remove(), 1400);
  }
}
function onBoom(m) {
  const p = new THREE.Vector3(m.x, m.y, m.z);
  const d = p.distanceTo(camera.position);
  if (m.kind === 'frag') {
    effects.explosion(m.x, m.y, m.z);
    A.playExplosion(d, panFor(p));
    if (d < 15) G.kick += (15 - d) * 0.01;
  } else A.playSmoke(d, panFor(p));
}
function onKillFeed(m) {
  const k = m.killer ? G.rosterById.get(m.killer) : null;
  const v = G.rosterById.get(m.victim);
  const el = document.createElement('div');
  el.className = 'kf' + (m.killer === myId || m.victim === myId ? ' me' : '');
  const name = (p) => `<span class="${teamClass(p)}">${esc(p ? p.name : '?')}</span>`;
  const wname = m.w === 'frag' ? 'Grenade' : m.w === 'fall' ? 'Fell' : (WEAPONS[m.w] ? WEAPONS[m.w].name : m.w);
  el.innerHTML = (k ? name(k) : '') + `<span class="w">[${wname}${m.head ? ' • HS' : ''}]</span>` + name(v);
  const kf = $('killfeed');
  kf.prepend(el);
  while (kf.children.length > 6) kf.lastChild.remove();
  setTimeout(() => el.remove(), 6000);
}
function fighterOf(w) { return (FIGHTERS[w] || FIGHTERS.ar).id; }
function teamClass(p) { if (!p) return ''; return p.team === 'A' ? 'c-a' : p.team === 'B' ? 'c-b' : 'c-f'; }

// ---------------- local weapon logic ----------------
function weaponNow() { return WEAPONS[G.weapon]; }
function adsActive() { return G.alive && (settings.toggleAds ? G.adsToggled : G.adsHeld) && G.reloadEnd === 0 && nowS() > G.switchUntil; }

function tryFire() {
  const t = nowS();
  const w = weaponNow();
  if (!G.alive || G.matchEnded || t < G.nextFire || t < G.switchUntil || G.reloadEnd) return;
  if (!w.auto && !G.triggerReleased) return;
  G.triggerReleased = false;
  if ((G.mags[G.weapon] | 0) <= 0) { A.playEmpty(); startReload(); G.nextFire = t + 0.25; return; }
  G.nextFire = t + w.fireDelay;
  G.lastShotT = t;
  G.mags[G.weapon]--;
  const moving = Math.hypot(G.body.vx, G.body.vz) > 1.5;
  let spread = w.spreadHip + (w.spreadAds - w.spreadHip) * G.adsT;
  if (moving) spread *= G.adsT > 0.5 ? 1.6 : 1.35;
  if (!G.body.onGround) spread = spread * 2 + 0.03;
  if (w.scope && G.adsT < 0.95) spread = w.spreadHip;
  const yaw = G.yaw + G.recoilYaw, pitch = G.pitch + G.recoil;
  const dirs = [];
  for (let i = 0; i < w.pellets; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
    dirs.push(dirFromAngles(yaw + Math.cos(a) * r, pitch + Math.sin(a) * r).map((v) => Math.round(v * 10000) / 10000));
  }
  const o = camera.position;
  send({ t: 'shoot', weapon: G.weapon, o: [o.x, o.y, o.z], d: dirs });
  // local feedback
  const muzzleWorld = camera.localToWorld(new THREE.Vector3(0.18 * (1 - G.adsT), -0.15 * (1 - G.adsT) - 0.05, -0.8));
  for (const d of dirs) {
    const hit = raycastMap(MAP_BOXES, o.x, o.y, o.z, d[0], d[1], d[2], w.range);
    const dist = hit ? hit.t : w.range;
    effects.tracer(muzzleWorld, new THREE.Vector3(o.x + d[0] * dist, o.y + d[1] * dist, o.z + d[2] * dist));
  }
  A.playShot(G.weapon, 0);
  const rec = w.recoil * (G.adsT > 0.5 ? 0.65 : 1);
  G.recoil += rec;
  G.recoilYaw += (Math.random() - 0.5) * rec * 0.6;
  G.kick += w.id === 'sniper' || w.id === 'shotgun' ? 0.09 : 0.03;
  vmFlash.scale.setScalar((.13+Math.random()*.105)*(G.weapon==='pistol'?.65:1));
  vmFlash.material.opacity=.86;
  effects.smokeShot(muzzleWorld);
  if (vm && vm.fps) playFps(vm, 'fire', w.id === 'sniper' ? w.fireDelay : 0);
  if (G.mags[G.weapon] <= 0) setTimeout(() => { if (G.alive && G.mags[G.weapon] <= 0) startReload(); }, 250);
}

function startReload() {
  const w = weaponNow();
  if (!G.alive || G.reloadEnd || (G.mags[G.weapon] | 0) >= w.mag) return;
  G.reloadEnd = nowS() + w.reload;
  if (vm && vm.fps) playFps(vm, 'reload', w.reload);
  send({ t: 'reload' });
  A.playReload();
}
function switchTo(wid) {
  if (!G.alive || wid === G.weapon) return;
  G.weapon = wid; G.reloadEnd = 0; G.switchUntil = nowS() + 0.35; G.adsToggled = false;
  if (G.mags[wid] === undefined) G.mags[wid] = WEAPONS[wid].mag;
  send({ t: 'switch', weapon: wid });
  A.playSwitch();
  buildViewmodel();
}
function chooseLoadout(primary) {
  G.primary = primary;
  G.mags[primary] = WEAPONS[primary].mag;
  send({ t: 'loadout', primary });
  if (G.alive) { G.weapon = primary; G.reloadEnd = 0; G.switchUntil = nowS() + 0.5; buildViewmodel(); A.playSwitch(); }
  localStorage.setItem('fl_primary', primary);
  closeLoadout();
}
function throwNade(kind) {
  const t = nowS();
  if (!G.alive || t < G.nextNade || G.matchEnded) return;
  if (kind === 'frag' ? G.frags <= 0 : G.smokes <= 0) { toast(kind === 'frag' ? 'No grenades left' : 'No smokes left', 1200); return; }
  G.nextNade = t + 0.8;
  if (kind === 'frag') G.frags--; else G.smokes--;
  send({ t: 'nade', kind, yaw: G.yaw, pitch: G.pitch });
  A.playThrow();
  G.throwAnim = 1;
}

// ---------------- viewmodel ----------------
const fpsCache = new Map(); // weapon id -> first-person arms + gun (kept between switches)
function buildViewmodel() {
  vmRoot.clear();
  // first-person arms packs: hands animated around the real gun
  if (!weaponModelsReady() && fpsArmsReady()) {
    let fv = fpsCache.get(G.weapon);
    if (!fv) { fv = makeFpsViewmodel(G.weapon); if (fv) fpsCache.set(G.weapon, fv); }
    if (fv) {
      vmRoot.add(fv.holder);
      fv.holder.add(vmFlash);
      vmFlash.position.copy(fv.muzzle);
      vm = fv; vm.real = true;
      playFps(vm, 'draw', Math.max(0.3, G.switchUntil - nowS()));
      return;
    }
  }
  // Deadshot-style hands: the player's own rigged fighter, cut by a clipping plane so only
  // what is in front of the camera (arms, gloves, gun) is drawn.
  const rig = weaponModelsReady() ? makeCharacter(fighterOf(G.primary),true) : null;
  if (rig) {
    const clipMats = (root, armsOnly) => root.traverse((o) => {
      if (!o.isMesh) return;
      const clip = (m) => { const c = m.clone(); c.clippingPlanes = [VM_CLIP]; return c; };
      o.material = Array.isArray(o.material) ? o.material.map(clip) : clip(o.material);
      o.castShadow = false;
      if (armsOnly && o.isSkinnedMesh) keepArmsOnly(o);
    });
    clipMats(rig, true); // the fighter: arms only (before the gun is attached)
    setPlayerGun(rig, G.weapon);
    const gun = rig.userData.gun;
    clipMats(gun, false); // the gun: whole model, cut only where it passes the camera
    gun.add(vmFlash);
    vmFlash.position.copy(gun.userData.muzzle);
    vmRoot.add(rig);
    vm = { char: true, rig, gun, group: rig, real: true, id: G.weapon, align: 1, sightY: gun.userData.sightY || 0.05, sightX: gun.userData.sightX || 0 };
    return;
  }
  const { group, muzzle, real } = makeGun(G.weapon);
  if (real) {
    // real model: no block arms (they clash with it); hands come with the real character models
    group.scale.setScalar(0.62);
    group.rotation.order = 'YXZ';
    group.add(vmFlash);
    vmFlash.position.copy(muzzle);
    vmRoot.add(group);
    vm = { group, muzzle, id: G.weapon, real: true, sightY: group.userData.sightY || 0.05, sightX: group.userData.sightX || 0 };
    return;
  }
  const arms = new THREE.Group();
  const outfit = OUTFITS[fighterOf(G.primary)];
  const sleeve = new THREE.MeshStandardMaterial({ color: outfit.sleeve, roughness: 0.85 });
  const skin = new THREE.MeshStandardMaterial({ color: fighterOf(G.primary) === 'breach' || fighterOf(G.primary) === 'atlas' ? 0x1c1d1f : outfit.skin, roughness: 0.8 });
  const band = new THREE.MeshStandardMaterial({ color: G.team === 'B' ? TEAM_COLORS.B : G.team === 'A' ? TEAM_COLORS.A : 0xc9a227, roughness: 0.8 });
  const r = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.22), sleeve); r.position.set(0.03, -0.1, 0.15); r.rotation.x = 0.3;
  const rh = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.09), skin); rh.position.set(0.0, -0.07, 0.04);
  const l = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.24), sleeve); l.position.set(-0.09, -0.11, -0.12); l.rotation.set(0.25, 0.5, 0);
  const lh = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.09), skin); lh.position.set(-0.03, -0.05, G.weapon === 'pistol' ? 0.0 : -0.28);
  const rb = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), band); rb.position.set(0.03, -0.12, 0.22); rb.rotation.x = 0.3;
  arms.add(r, rh, l, lh, rb);
  group.add(arms);
  group.scale.setScalar(0.55);
  group.add(vmFlash);
  vmFlash.position.copy(muzzle);
  vmRoot.add(group);
  vm = { group, muzzle, id: G.weapon };
}

// ---------------- input ----------------
// ?nolock=1 lets the game run without pointer lock (for testing in embedded browsers)
const NOLOCK = new URLSearchParams(location.search).has('nolock');
function lockPointer() {
  if (!G.inGame) return;
  if (NOLOCK) { $('pause').classList.add('hidden'); A.initAudio(); }
  // always lock the mouse on a real click (even in test mode), so it never leaves the window;
  // raw input first (no Windows acceleration), plain lock if the browser refuses it
  const p = canvas.requestPointerLock?.({ unadjustedMovement: true });
  if (p && p.catch) p.catch(() => { const q = canvas.requestPointerLock(); if (q && q.catch) q.catch(() => { if (!NOLOCK) showPause(); }); });
}
function locked() { return document.pointerLockElement === canvas || (NOLOCK && !document.pointerLockElement && G.inGame && $('pause').classList.contains('hidden') && $('loadout').classList.contains('hidden')); }
document.addEventListener('pointerlockchange', () => {
  if (locked()) { $('pause').classList.add('hidden'); A.initAudio(); }
  else if (G.inGame && document.activeElement !== $('chatInput') && $('loadout').classList.contains('hidden')) showPause();
});
canvas.addEventListener('click', () => { if (G.inGame && !locked()) lockPointer(); });
document.addEventListener('mousemove', (e) => {
  if (!locked() || !G.inGame) return;
  const w = weaponNow();
  const zoom = adsActive() ? (w.adsFov / settings.fov) * settings.adsSens : 1;
  const k = 0.0022 * settings.sens * zoom;
  let mx = e.movementX, my = e.movementY;
  // some browsers report a huge jump right after locking or on focus changes: drop those
  if (Math.abs(mx) > 400 || Math.abs(my) > 400) return;
  if (G.alive) {
    G.yaw -= mx * k;
    G.pitch = Math.max(-1.53, Math.min(1.53, G.pitch - my * k));
    // the gun lags a little behind the view, like in most shooters
    G.swayX = Math.max(-0.035, Math.min(0.035, (G.swayX || 0) - mx * k * 0.25));
    G.swayY = Math.max(-0.03, Math.min(0.03, (G.swayY || 0) + my * k * 0.25));
  }
});
document.addEventListener('mousedown', (e) => {
  if (!locked() || !G.inGame) return;
  if (e.button === 0) { G.firing = true; tryFire(); }
  if (e.button === 2) { G.adsHeld = true; G.adsToggled = !G.adsToggled; }
});
document.addEventListener('mouseup', (e) => {
  if (e.button === 0) { G.firing = false; G.triggerReleased = true; }
  if (e.button === 2) G.adsHeld = false;
});
document.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  if (document.activeElement && ['INPUT', 'SELECT'].includes(document.activeElement.tagName)) {
    if (document.activeElement === $('chatInput')) {
      if (e.key === 'Enter') { const txt = $('chatInput').value.trim(); if (txt) send({ t: 'chat', text: txt }); closeChat(); }
      if (e.key === 'Escape') closeChat();
    }
    return;
  }
  if (!G.inGame) return;
  if (e.code === 'Tab') { e.preventDefault(); renderBoard($('board')); $('board').classList.remove('hidden'); return; }
  if (e.code === 'Enter') { openChat(); e.preventDefault(); return; }
  if (e.code === 'KeyB') { if ($('loadout').classList.contains('hidden')) openLoadout(); else closeLoadout(); return; }
  if (!$('loadout').classList.contains('hidden') && /^Digit[1-5]$/.test(e.code)) { chooseLoadout(PRIMARIES[+e.code.slice(5) - 1]); return; }
  if (!locked()) return;
  if (!keys[e.code] && (e.code === 'ShiftLeft' || e.code === 'ShiftRight')) G.slideQueued = true;
  keys[e.code] = true;
  if (e.code === 'KeyR') startReload();
  if (e.code === 'KeyQ') switchTo(G.weapon === 'pistol' ? G.primary : 'pistol');
  if (e.code === 'Digit1') switchTo(G.primary);
  if (e.code === 'Digit2') switchTo('pistol');
  if (e.code === 'KeyG') throwNade('frag');
  if (e.code === 'KeyT') throwNade('smoke');
  if (e.code === 'Space' || e.code.startsWith('Control')) e.preventDefault();
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'Tab') $('board').classList.add('hidden');
});
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; G.firing = false; G.adsHeld = false; });

function openChat() { const c = $('chatInput'); c.classList.remove('hidden'); c.value = ''; c.focus(); for (const k in keys) keys[k] = false; }
function closeChat() { const c = $('chatInput'); c.blur(); c.classList.add('hidden'); if (G.inGame && !locked()) lockPointer(); }

// ---------------- main loop ----------------
const meter=document.createElement('output');
meter.style.cssText='position:fixed;bottom:8px;right:12px;z-index:99;color:white;background:#10151bbb;padding:3px 7px;font:12px monospace;pointer-events:none';
document.body.append(meter);
let frames=0,since=performance.now();
let last = performance.now();
function frame() {
  requestAnimationFrame(frame);
  const tNow = performance.now();
  const dt = Math.min(0.09, (tNow - last) / 1000);
  last = tNow;
  frames++;
  if(tNow-since>=1000){
    meter.textContent=Math.round(1000*frames/(tNow-since))+' FPS';
    const fps=1000*frames/(tNow-since);
    if(G.inGame&&!document.hidden){
      const next=Math.min(1,Math.max(.84,quality+(fps<34?-.095:fps>54?.035:0)));
      if(next!==quality){quality=next;resize();}
    }
    frames=0;since=tNow;
  }
  if (G.inGame) updateGame(dt); else menuCamera(tNow / 1000);
  effects.update(dt);
  world.update(camera.position);
  renderer.clear();
  renderer.render(scene, camera);
  if (G.inGame && G.alive && vm && !(weaponNow().scope && G.adsT > 0.9)) {
    renderer.clearDepth();
    vmScene.environment=scene.environment;renderer.render(vmScene, vmCamera);
  }
}

function menuCamera(t) {
  const a = .28 + Math.sin(t * .07) * .38;
  camera.position.set(Math.sin(a) * 38, 13, Math.cos(a) * 38);
  camera.lookAt(-7, 3, -6);
  camera.fov = 70; camera.updateProjectionMatrix();
}

function updateGame(dt) {
  const t = nowS();
  const w = weaponNow();
  if (G.alive) {
    // movement
    const fwd = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
    const right = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    let mx = -Math.sin(G.yaw) * fwd + Math.cos(G.yaw) * right;
    let mz = -Math.cos(G.yaw) * fwd - Math.sin(G.yaw) * right;
    const len = Math.hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }
    const ads = adsActive();
    const input = {
      mx, mz, jump: !!keys.Space, crouch: !!(keys.ControlLeft || keys.ControlRight || keys.KeyC),
      slide: G.slideQueued, speedMult: w.moveMult * (ads ? 0.62 : 1),
    };
    G.slideQueued = false;
    const wasGround = G.body.onGround;
    let rem = dt;
    while (rem > 0) { const s = Math.min(rem, 1 / 60); stepBody(G.body, input, s, MAP_BOXES); input.slide = false; rem -= s; }
    if (!wasGround && G.body.onGround) { A.playStep(0.3); G.kick += 0.02; }
    const sp = Math.hypot(G.body.vx, G.body.vz);
    if (G.body.onGround && sp > 2 && G.body.slideT <= 0) {
      G.stepDist += sp * dt;
      if (G.stepDist > 2.3) { G.stepDist = 0; A.playStep(G.body.crouch ? 0.08 : 0.16); }
    }
    // weapon
    // the reload ends when the server confirms the full magazine ('ammo' message), so no shot is
    // fired while the server is still reloading; finish locally only if that message never comes
    if (G.reloadEnd && t >= G.reloadEnd + 1.5) { G.reloadEnd = 0; G.mags[G.weapon] = w.mag; }
    if (G.firing && w.auto) tryFire();
    G.adsT += ((ads ? 1 : 0) - G.adsT) * Math.min(1, dt * (w.scope ? 10 : 14));
    G.recoil *= Math.exp(-dt * 7); G.recoilYaw *= Math.exp(-dt * 7);
    // send state at 30 Hz
    if (t - G.lastSend > 1 / 30) {
      G.lastSend = t;
      const b = G.body;
      send({ t: 'state', x: +b.x.toFixed(3), y: +b.y.toFixed(3), z: +b.z.toFixed(3), yaw: +G.yaw.toFixed(3), pitch: +G.pitch.toFixed(3), c: b.crouch || b.slideT > 0 ? 1 : 0, ads: ads ? 1 : 0 });
    }
    // camera
    const eye = eyeHeight(G.body);
    G.camEye += (eye - G.camEye) * Math.min(1, dt * 14);
    const goalY=G.body.y+G.camEye;
    const blendY=G.body.onGround&&Math.abs(goalY-camera.position.y)<.65 ? 1-Math.exp(-dt*20):1;
    camera.position.set(G.body.x,THREE.MathUtils.lerp(camera.position.y,goalY,blendY),G.body.z);
    camera.rotation.set(G.pitch + G.recoil, G.yaw + G.recoilYaw, G.body.slideT > 0 ? 0.04 : 0);
    const fovTarget = settings.fov + (w.adsFov * (settings.fov / 85) - settings.fov) * G.adsT + (G.body.slideT > 0 ? 6 : 0);
    camera.fov += (fovTarget - camera.fov) * Math.min(1, dt * 16);
    camera.updateProjectionMatrix();
    updateViewmodel(dt, sp);
    $('scope').classList.toggle('hidden', !(w.scope && G.adsT > 0.9));
    $('crosshair').style.opacity = G.adsT > 0.5 ? 0 : 1;
    $('reddot').style.opacity = vm && vm.real && !vm.fps && !w.scope && G.adsT > 0.85 ? 1 : 0;
  } else {
    // death camera: look toward killer
    const k = G.killerId ? G.remotes.get(G.killerId) : null;
    if (k) {
      const tx = k.model.position.x - camera.position.x, tz = k.model.position.z - camera.position.z;
      const want = Math.atan2(-tx, -tz);
      G.yaw += angDiff(want, G.yaw) * Math.min(1, dt * 3);
      camera.rotation.set(-0.1, G.yaw, 0);
    }
    const u=Math.min(1,(t-(G.deadAt??t))/.64),drop=u*u*(3-2*u);
    const elapsed=Math.max(0,t-(G.deadAt??t)-.52);
    camera.position.y=THREE.MathUtils.lerp(G.fallStart??G.body.y+1.55,G.body.y+.24,drop)+.09*Math.sin(elapsed*20)*Math.exp(-elapsed*9);
    camera.rotation.set(THREE.MathUtils.lerp(G.fallPitch||0,.08,drop)-.19*Math.sin(u*Math.PI),G.yaw,(G.fallSign||1)*drop*.76);
    camera.fov += (settings.fov - camera.fov) * Math.min(1, dt * 8); camera.updateProjectionMatrix();
    const left = Math.max(0, G.respawnAt - t);
    $('deathTimer').textContent = left > 0 ? `Respawning in ${left.toFixed(1)}s` : 'Respawning';
  }
  updateRemotes(dt);
  // smoke veil if camera inside smoke
  $('smokeVeil').style.opacity = (effects.smokeAt(camera.position) * 0.85).toFixed(2);
  updateHud();
}

let bobT = 0;
const VM_CLIP = new THREE.Plane(new THREE.Vector3(0, 0, -1), -0.12); // keep only z < -0.12 (in front of the eye)

// First-person arms: keep only the triangles whose vertices are driven mostly by arm, hand and
// finger bones, so the head, torso and legs of the fighter disappear and sleeves + gloves stay.
const ARM_BONE = /(ForeArm|Hand|Thumb|Index|Middle|Ring|Pinky)\d*$/; // forearms down: no upper arms or shoulder gear
function keepArmsOnly(mesh) {
  const bones = mesh.skeleton.bones.map((b) => ARM_BONE.test(b.name.replace(/^mixamorig\d*:?/, '')));
  const g = mesh.geometry.clone();
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const n = g.attributes.position.count;
  const isArm = new Uint8Array(n);
  for (let v = 0; v < n; v++) {
    let best = 0, bw = -1;
    for (let k = 0; k < 4; k++) { const w = sw.getComponent(v, k); if (w > bw) { bw = w; best = si.getComponent(v, k); } }
    isArm[v] = bones[best] ? 1 : 0;
  }
  const idx = g.index ? g.index.array : null;
  const tris = idx ? idx.length / 3 : n / 3;
  const keep = [];
  for (let t = 0; t < tris; t++) {
    const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
    if (isArm[a] && isArm[b] && isArm[c]) keep.push(a, b, c);
  }
  g.setIndex(keep);
  mesh.geometry = g;
}
const _q = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _d = new THREE.Vector3(), _fwd = new THREE.Vector3(0, 0, -1);

// first person with the character's own arms: pose the upper body, turn the rig so the barrel
// points straight ahead, then move it so the sight sits at the hip spot or the screen center
function updateCharViewmodel(dt, speed) {
  const t = nowS();
  const rig = vm.rig, gun = vm.gun;
  rig.position.set(0, 0, 0); rig.quaternion.identity(); rig.updateMatrixWorld(true);
  const reloading = !!G.reloadEnd;
  poseCharacter(rig, { speed: 0, vf: 0, vr: 0, crouch: false, alive: true, air: false, reloading, firing: t - (G.lastShotT || 0) < 0.15, dt }, gun);
  vm.align += ((reloading || t < G.switchUntil ? 0.35 : 1) - vm.align) * Math.min(1, dt * 8);
  rig.updateMatrixWorld(true);
  _d.set(0, 0, -1).applyQuaternion(gun.getWorldQuaternion(_qa)).normalize();
  _q.setFromUnitVectors(_d, _fwd);
  rig.quaternion.identity().slerp(_q, vm.align);
  rig.updateMatrixWorld(true);
  const sight = gun.localToWorld(new THREE.Vector3(vm.sightX, vm.sightY, -0.04));
  const ads = G.adsT;
  const pistol = G.weapon === 'pistol';
  const target = new THREE.Vector3(0.15, pistol ? -0.13 : -0.16, pistol ? -0.48 : -0.4)
    .lerp(new THREE.Vector3(0, -0.014, pistol ? -0.5 : -0.24), ads);
  bobT += dt * (G.body.onGround ? Math.min(speed, 8) : 0) * 1.4;
  const bobAmt = (1 - ads * 0.85) * Math.min(1, speed / 6);
  target.x += Math.sin(bobT) * 0.012 * bobAmt;
  target.y += Math.abs(Math.cos(bobT)) * 0.012 * bobAmt;
  G.kick *= Math.exp(-dt * 14);
  target.z += G.kick * 0.5; target.y += G.kick * 0.08;
  if (t < G.switchUntil) target.y -= ((G.switchUntil - t) / 0.35) * 0.25;
  if (G.throwAnim > 0) { G.throwAnim = Math.max(0, G.throwAnim - dt * 3); target.y -= Math.sin(G.throwAnim * Math.PI) * 0.18; }
  rig.position.add(target.sub(sight));
  if(nowS()-G.lastShotT>.025)vmFlash.material.opacity *= Math.exp(-dt * 52);
  vmFlash.material.rotation = Math.random() * 6;
}

// first-person arms pack: animations from the pack, plus hip/aim position, bob, kick and sway
const _vp = new THREE.Vector3();
function updateFpsViewmodel(dt, speed) {
  const t = nowS(), ads = G.adsT;
  updateFps(vm, dt, ads);
  const p = _vp.copy(vm.hip).lerp(vm.ads, ads);
  bobT += dt * (G.body.onGround ? Math.min(speed, 8) : 0) * 1.4;
  const bobAmt = (1 - ads * 0.9) * Math.min(1, speed / 6);
  p.x += Math.sin(bobT) * 0.01 * bobAmt;
  p.y += (Math.abs(Math.cos(bobT)) * 0.012 - 0.006) * bobAmt;
  p.y += Math.sin(t * 1.6) * 0.0015 * (1 - ads); // breathing
  G.kick *= Math.exp(-dt * 14);
  p.z += G.kick * (0.35 - ads * 0.2);
  if (G.body.crouch && ads < 0.5) { p.x -= 0.01; p.y += 0.006; }
  if (G.throwAnim > 0) { G.throwAnim = Math.max(0, G.throwAnim - dt * 3); p.y -= Math.sin(G.throwAnim * Math.PI) * 0.18; }
  // sway: the gun trails the mouse and settles back (smaller while aiming)
  G.swayX = (G.swayX || 0) * Math.exp(-dt * 9); G.swayY = (G.swayY || 0) * Math.exp(-dt * 9);
  p.x += G.swayX * 0.6 * (1 - ads * 0.85); p.y += G.swayY * 0.6 * (1 - ads * 0.85);
  vm.holder.position.copy(p);
  vm.holder.rotation.set(vm.hipRot.x + (vm.adsRot.x - vm.hipRot.x) * ads, vm.hipRot.y + (vm.adsRot.y - vm.hipRot.y) * ads, vm.hipRot.z * (1 - ads));
  if(nowS()-G.lastShotT>.025)vmFlash.material.opacity *= Math.exp(-dt * 52);
  vmFlash.material.rotation = Math.random() * 6;
}

function updateViewmodel(dt, speed) {
  if (!vm) return;
  if (vm.fps) { updateFpsViewmodel(dt, speed); return; }
  if (vm.char) { updateCharViewmodel(dt, speed); return; }
  const t = nowS();
  const ads = G.adsT;
  const hip = new THREE.Vector3(0.17, -0.16, -0.36), aim = new THREE.Vector3(0, G.weapon === 'pistol' ? -0.045 : -0.062, -0.27);
  if (G.weapon === 'sniper') aim.set(0, -0.08, -0.25);
  if (vm.real) {
    // hip: further out to the right. Aim: the top of the sight sits exactly on the screen center
    // and the gun is pulled close so the stock goes behind the camera (like looking through the sight).
    hip.set(0.2, -0.2, -0.42);
    const s = vm.group.scale.x;
    aim.set(-vm.sightX * s, -vm.sightY * s - 0.008, G.weapon === 'pistol' ? -0.3 : -0.22);
  }
  const pos = hip.lerp(aim, ads);
  bobT += dt * (G.body.onGround ? Math.min(speed, 8) : 0) * 1.4;
  const bobAmt = (1 - ads * 0.85) * Math.min(1, speed / 6);
  pos.x += Math.sin(bobT) * 0.012 * bobAmt;
  pos.y += Math.abs(Math.cos(bobT)) * 0.012 * bobAmt;
  G.kick *= Math.exp(-dt * 14);
  pos.z += G.kick * 0.9;
  pos.y += G.kick * 0.12;
  let rotX = G.kick * 0.8, rotZ = 0;
  if (G.reloadEnd) {
    const w = weaponNow();
    const p = 1 - (G.reloadEnd - t) / w.reload;
    const s = Math.sin(Math.min(1, Math.max(0, p)) * Math.PI);
    pos.y -= s * 0.12; rotX -= s * 0.5; rotZ = s * 0.4;
  }
  if (t < G.switchUntil) { const s = (G.switchUntil - t) / 0.35; pos.y -= s * 0.25; rotX -= s * 0.6; }
  if (G.throwAnim > 0) { G.throwAnim = Math.max(0, G.throwAnim - dt * 3); pos.y -= Math.sin(G.throwAnim * Math.PI) * 0.18; }
  if (G.body.slideT > 0) { rotZ += 0.2; }
  vm.group.position.copy(pos);
  vm.group.rotation.set(rotX, 0, rotZ);
  if(nowS()-G.lastShotT>.025)vmFlash.material.opacity *= Math.exp(-dt * 52);
  vmFlash.material.rotation = Math.random() * 6;
}

// ---------------- HUD ----------------
let lastHud = '';
function updateHud() {
  const w = weaponNow();
  const mag = G.mags[G.weapon] ?? w.mag;
  const s = [G.hp, G.weapon, mag, G.frags, G.smokes, !!G.reloadEnd].join('|');
  if (s === lastHud) return;
  lastHud = s;
  $('hpNum').textContent = Math.max(0, Math.round(G.hp));
  $('hpFill').style.width = Math.max(0, G.hp) + '%';
  $('hpBox').classList.toggle('low', G.hp <= 35);
  $('weaponName').innerHTML = esc(w.name) + (w.slot === 'primary' ? `<small>${FIGHTERS[w.id].name}</small>` : '');
  $('ammoNum').textContent = mag;
  $('ammoMax').textContent = w.mag;
  $('ammoNum').parentElement.classList.toggle('empty', mag <= 0);
  $('fragNum').textContent = G.frags; $('smokeNum').textContent = G.smokes;
  $('reloadHint').classList.toggle('hidden', !G.reloadEnd);
}

function renderBoard(el, roster = G.roster) {
  const sorted = [...roster].sort((a, b) => b.s - a.s);
  const row = (p, i) => `<tr class="${p.id === myId ? 'me' : ''}"><td>${i + 1}</td><td class="${teamClass(p)}">${esc(p.name)}${p.bot ? '<span class="bot-tag">bot</span>' : ''}${p.acct ? '<span class="acct-tag">saved</span>' : ''}</td><td>${p.s}</td><td>${p.k}</td><td>${p.d}</td><td>${p.a}</td><td>${FIGHTERS[p.w] ? FIGHTERS[p.w].name + ' · ' + WEAPONS[p.w].name : ''}</td><td>${p.bot ? '–' : p.ping}</td></tr>`;
  const head = '<tr><th>#</th><th>Name</th><th>Score</th><th>K</th><th>D</th><th>A</th><th>Fighter</th><th>Ping</th></tr>';
  if (G.room && G.room.mode === 'tdm') {
    const t = (team, label) => `<div class="board-team ${team === 'A' ? 'c-a' : 'c-b'}">${label}</div><table>${head}${sorted.filter((p) => p.team === team).map(row).join('')}</table>`;
    el.innerHTML = t('A', 'Blue team') + t('B', 'Red team');
  } else el.innerHTML = `<table>${head}${sorted.map(row).join('')}</table>`;
}

function onMatchEnd(m) {
  G.matchEnded = true;
  const el = $('matchEnd');
  let title, sub, win = false;
  if (G.room.mode === 'tdm') {
    title = m.winner === 'draw' ? 'Draw' : (m.winner === G.team ? 'Victory' : 'Defeat');
    win = m.winner === G.team;
    sub = `Blue <b>${m.teamScore.A}</b> – <b>${m.teamScore.B}</b> Red`;
  } else {
    const w = m.roster.find((p) => p.id === m.winner);
    title = m.winner === myId ? 'You win' : `${w ? esc(w.name) : 'Nobody'} wins`;
    win = m.winner === myId;
    sub = 'Free for all';
  }
  el.innerHTML = `<div class="result${win ? ' win' : ''}">${title}</div><div class="sub">${sub} · next match in <b id="nextIn">${m.restartIn}</b>s</div><div class="tbl" id="endBoard"></div>`;
  renderBoard($('endBoard'), m.roster);
  el.classList.remove('hidden');
  let n = m.restartIn;
  const iv = setInterval(() => { n--; const s = $('nextIn'); if (s) s.textContent = Math.max(0, n); if (n <= 0) clearInterval(iv); }, 1000);
}

function showBanner(text, pts) {
  const b = $('banner');
  b.innerHTML = `${esc(text)}<span class="pts">${esc(pts || '')}</span>`;
  clearTimeout(showBanner.t); showBanner.t = setTimeout(() => { b.innerHTML = ''; }, 1800);
}
function toast(text, ms = 2500) {
  const el = $('toast'); el.textContent = text;
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.textContent = ''; }, ms);
}
function addChat(from, text, team) {
  const el = document.createElement('div');
  el.innerHTML = from ? `<b class="${team === 'A' ? 'c-a' : team === 'B' ? 'c-b' : 'c-f'}">${esc(from)}</b> ${esc(text)}` : esc(text);
  if (!from) el.className = 'sys';
  const log = $('chatLog'); log.appendChild(el);
  while (log.children.length > 7) log.firstChild.remove();
  setTimeout(() => el.remove(), 12000);
}

// ---------------- pause / loadout ----------------
function showPause() { if (!G.inGame) return; $('pause').classList.remove('hidden'); updatePauseMenu(); }
function updatePauseMenu() {
  if (!G.room) return;
  const isHost = G.room.isPrivate && G.host === myId;
  $('hostControls').classList.toggle('hidden', !isHost);
  $('inviteBox').classList.toggle('hidden', !G.room.isPrivate);
  $('pTeam').classList.toggle('hidden', G.room.mode !== 'tdm');
  $('roomCode').textContent = G.room.code;
  $('botNum').textContent = G.room.targetBots;
  $('openPublic').checked = !!G.room.openToPublic;
}
$('pResume').onclick = () => { $('pause').classList.add('hidden'); lockPointer(); };
$('pLoadout').onclick = () => { $('pause').classList.add('hidden'); openLoadout(); };
$('pTeam').onclick = () => { send({ t: 'team' }); $('pause').classList.add('hidden'); lockPointer(); };
$('pLeave').onclick = () => { send({ t: 'leave' }); };
$('pRestart').onclick = () => send({ t: 'restart' });
$('botMinus').onclick = () => send({ t: 'bots', count: (G.room.targetBots | 0) - 1 });
$('botPlus').onclick = () => send({ t: 'bots', count: (G.room.targetBots | 0) + 1 });
$('openPublic').onchange = (e) => send({ t: 'open', value: e.target.checked });
$('pCopy').onclick = async () => {
  const link = `${location.origin}/?room=${G.room.code}`;
  try { await navigator.clipboard.writeText(link); $('pCopy').textContent = 'Link copied'; }
  catch { $('pCopy').textContent = link; }
  setTimeout(() => { $('pCopy').textContent = 'Copy invite link'; }, 2500);
};
$('deathLoadout').onclick = () => openLoadout();

function openLoadout() {
  const list = $('loadoutList');
  list.innerHTML = PRIMARIES.map((id, i) => {
    const w = WEAPONS[id];
    const f = FIGHTERS[id];
    return `<div class="wcard ${G.primary === id ? 'on' : ''}" data-id="${id}"><span class="who">${f.name}</span><b>${w.name}</b><div>${f.role}</div><div>Damage ${w.damage}${w.pellets > 1 ? ' × ' + w.pellets : ''} · Ammo ${w.mag}</div><kbd>${i + 1}</kbd></div>`;
  }).join('');
  list.querySelectorAll('.wcard').forEach((el) => { el.onclick = () => chooseLoadout(el.dataset.id); });
  $('loadout').classList.remove('hidden');
  if (locked()) document.exitPointerLock();
}
function closeLoadout() {
  $('loadout').classList.add('hidden');
  if (G.inGame) lockPointer();
}

// ---------------- menu ----------------
function updateUserBox() {
  $('userName').textContent = myName || '...';
  $('userTag').textContent = myAccount ? '' : 'guest';
  $('btnLogin').classList.toggle('hidden', myAccount);
  $('btnRegister').classList.toggle('hidden', myAccount);
  $('btnLogout').classList.toggle('hidden', !myAccount);
  fetchMe();
}
async function fetchMe() {
  try {
    const r = await fetch('/api/me', { headers: { 'x-token': localStorage.getItem('fl_token') || '' } }).then((x) => x.json());
    $('userStats').textContent = r.name ? `${r.kills} kills · ${r.deaths} deaths · ${r.matches} matches` : 'Save a name to keep it and track your stats';
    const s = await fetch('/api/status').then((x) => x.json());
    $('onlineCount').textContent = `${s.online} online`;
  } catch { /* offline */ }
}
document.querySelectorAll('#modeSeg button').forEach((b) => {
  b.classList.toggle('on', b.dataset.mode === settings.mode);
  b.onclick = () => { settings.mode = b.dataset.mode; saveSettings(); document.querySelectorAll('#modeSeg button').forEach((x) => x.classList.toggle('on', x === b)); A.initAudio(); A.playUi(); };
});
$('btnPlay').onclick = () => { A.initAudio(); send({ t: 'quick', mode: settings.mode }); };
$('btnCreate').onclick = () => { A.initAudio(); send({ t: 'create', mode: settings.mode, bots: +$('botCount').value }); };
$('btnJoin').onclick = () => { A.initAudio(); const c = $('codeInput').value.trim(); if (c.length < 4) { $('menuError').textContent = 'Room codes have 5 letters'; return; } send({ t: 'joinCode', code: c }); };
$('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnJoin').click(); });

// settings sliders
function bindRange(id, key, fmt, apply) {
  const el = $(id), out = $(id + 'Val');
  el.value = settings[key]; out.textContent = fmt(settings[key]);
  el.oninput = () => { settings[key] = +el.value; out.textContent = fmt(settings[key]); if (apply) apply(settings[key]); saveSettings(); };
}
bindRange('sens', 'sens', (v) => v.toFixed(2));
bindRange('adsSens', 'adsSens', (v) => v.toFixed(2));
bindRange('fov', 'fov', (v) => v + '°');
bindRange('vol', 'vol', (v) => Math.round(v * 100) + '%', (v) => A.setVolume(v));
$('toggleAds').checked = settings.toggleAds;
$('toggleAds').onchange = (e) => { settings.toggleAds = e.target.checked; saveSettings(); };

// auth modal
let authTab = 'register';
function openAuth(tab) {
  authTab = tab;
  document.querySelectorAll('#authSeg button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  $('authSubmit').textContent = tab === 'register' ? 'Create account' : 'Log in';
  $('authHelp').textContent = tab === 'register' ? 'Pick a name nobody else has. Optional: without it you play as Player_####.' : 'Log in to play under your saved name';
  $('authError').textContent = ''; $('nameCheck').textContent = '';
  $('auth').classList.remove('hidden');
  $('authName').focus();
}
$('btnLogin').onclick = () => openAuth('login');
$('btnRegister').onclick = () => openAuth('register');
document.querySelectorAll('#authSeg button').forEach((b) => { b.onclick = () => openAuth(b.dataset.tab); });
$('authCancel').onclick = () => $('auth').classList.add('hidden');
let nameCheckT = null;
$('authName').oninput = () => {
  if (authTab !== 'register') return;
  clearTimeout(nameCheckT);
  const name = $('authName').value.trim();
  if (!name) { $('nameCheck').textContent = ''; return; }
  nameCheckT = setTimeout(async () => {
    const r = await fetch('/api/check-name?name=' + encodeURIComponent(name)).then((x) => x.json());
    $('nameCheck').textContent = r.ok ? 'Available' : r.error;
    $('nameCheck').style.color = r.ok ? 'var(--positive)' : 'var(--negative)';
  }, 300);
};
$('authPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('authSubmit').click(); });
$('authSubmit').onclick = async () => {
  const body = { name: $('authName').value.trim(), password: $('authPass').value };
  const r = await fetch('/api/' + (authTab === 'register' ? 'register' : 'login'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json());
  if (r.error) { $('authError').textContent = r.error; return; }
  localStorage.setItem('fl_token', r.token);
  $('auth').classList.add('hidden'); $('authPass').value = '';
  ws.close(); // reconnect with the new identity
};
$('btnLogout').onclick = async () => {
  const token = localStorage.getItem('fl_token');
  await fetch('/api/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
  localStorage.removeItem('fl_token');
  ws.close();
};

// ---------------- helpers ----------------
function fmtTime(s) { return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function dirFromYaw(yaw) { return new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)); }
function panFor(p) {
  const right = new THREE.Vector3(Math.cos(G.yaw), 0, -Math.sin(G.yaw));
  const d = p.clone().sub(camera.position); d.y = 0;
  const len = d.length(); if (len < 0.5) return 0;
  return right.dot(d.divideScalar(len)) * 0.8;
}

// swap in the real weapon models and rigged characters once they arrive
loadFpsArms().then(() => {
  if (G.inGame && G.alive) buildViewmodel();
  for (const r of G.remotes.values()) r.model.userData.gunId = null; // characters take the same guns
});
loadWeaponModels().then(() => {
  if (G.inGame && G.alive) buildViewmodel();
  for (const r of G.remotes.values()) r.model.userData.gunId = null;
}).then(() => loadCharacters()).then(() => {
  for (const r of G.remotes.values()) { r.fighter = null; r.name = null; refreshRemoteTag(r); }
  if (G.inGame && G.alive) buildViewmodel(); // switch to the character's own arms
});
document.title = GAME_NAME;
window.__game = G; // debugging aid (read-only use)
window.__vm = () => vm;
connect();
frame();

