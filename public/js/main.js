import { MiniMap } from './minimap.js';
import * as THREE from 'three';
import './again.js'; // before whatever loads something
import { MAP, WORLD, MISSION, addressOf, choices, goToMap, missionMap } from './maps.js';
import { WEAPONS, PRIMARIES, PLAYER, FIGHTERS, SECOND, fighterFor, camoFor } from '/shared/weapons.js';
import { CAMOS, SKINS, REWARDS, earned, validSkin } from '/shared/skins.js';
import { applyGunSkin } from './skins.js';
import { wearSleeve } from './arms_finish.js';
import { GunLight } from './gun_finish.js';
import { makeBody, stepBody, eyeHeight, raycastMap, dirFromAngles } from '/shared/physics.js';
import { LEVELS, graphics, dressFor, sharpen, frameQueue } from './perf.js';
import { buildLevel } from './next_level.js';
import { Post } from './post.js';
import { Edges } from './edges.js';
import { packPictures } from './small_tex.js';
import { letGo } from './picture_files.js';
import { heard, seen as seenAt, where } from './others_motion.js';
import { LiveShadows } from './live_shadows.js';
import { FootShade } from './foot_shade.js';
import { createHurt } from './hurt.js';
import { makeGun, makePlayer, setPlayerGun, posePlayer, makeNameSprite, playerColor, OUTFITS, TEAM_COLORS } from './models.js';
import { Effects, GunFx, blastSize } from './effects.js';
import { loadWeaponModels, weaponModelsReady, weaponModel } from './weaponModels.js';
import { loadCharacters, makeCharacter, poseCharacter, rankBoards } from './characterModels.js';
import { setBand } from './armband.js';
import { loadFpsArms, fpsArmsReady, makeFpsViewmodel, makeTpGun, playFps, updateFps } from './fpsArms.js';
import { createMission, starsOf } from './mission.js';
import { createShowcase } from './menuShowcase.js';
import * as A from './audio.js';
import { intro, introAway } from './intro.js';
import { Breakables } from './breakables.js';
import { middleOf } from './optics.js';
import { puddleScene } from './puddles.js';
import { lightMaterials } from './perf.js';
import { doLater, breathe, lobbyComes, lobbyStands, lobbyDone } from './later.js';

const $ = (id) => document.getElementById(id);
const nowS = () => performance.now() / 1000;
// The lobby's own fighter and gun are asked for first, before the map's 60 MB get in line.
const LOBBY = PRIMARIES.includes(localStorage.getItem('fl_primary')) ? localStorage.getItem('fl_primary') : 'ar';
lobbyComes();
const people = loadCharacters(ownFighter(LOBBY).id, () => showcase.refresh()), arms = loadFpsArms(LOBBY, () => showcase.refresh()), grenade = loadWeaponModels();
const GAME_NAME = 'FIRELINE';

// ---------------- settings ----------------
const settings = Object.assign({ sens: 1, adsSens: 0.8, fov: 85, vol: 0.6, toggleAds: false, mode: 'tdm', gfx: 'medium' }, safeJSON(localStorage.getItem('fl_settings')));
function safeJSON(s) { try { return JSON.parse(s) || {}; } catch { return {}; } }
function saveSettings() { localStorage.setItem('fl_settings', JSON.stringify(settings)); }
A.setVolume(settings.vol);
if (!Object.hasOwn(LEVELS, settings.gfx)) settings.gfx = 'medium';
graphics.level = settings.gfx; // Low, Medium, High or Ultra (perf.js)

// ---------------- renderer / scenes ----------------
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const fighting = () => G.inGame && G.alive && $('pause').classList.contains('hidden');
const inMatch = () => G.inGame && !G.matchEnded && $('pause').classList.contains('hidden'); // dead or alive
const pictures = packPictures(renderer, inMatch); // before the first picture is sent (small_tex.js)
let quality=1;
// the adaptive resolution only moves after several steady seconds, and not while a match is still loading,
// so the canvas is not rebuilt (flicker) every second
let qualityHoldUntil=0, lowStreak=0, highStreak=0, wentUp=false, stayDown=false; // stayDown: full resolution was tried again and was too slow
const baseRatio=()=>Math.min(devicePixelRatio,LEVELS[graphics.level].scale*Math.min(devicePixelRatio,1.25,1440/innerWidth,900/innerHeight));
renderer.setPixelRatio(baseRatio());
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.CustomToneMapping; // daylight.js
renderer.toneMappingExposure = 1.0;
renderer.autoClear = false;
renderer.localClippingEnabled = true; // first-person arms are cut by a clipping plane

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(settings.fov, 1, 0.14, 510);
camera.rotation.order = 'YXZ';
const world = WORLD.buildWorld(scene, renderer);
const matchButtons=['btnCreate','btnJoin'].map($);
matchButtons.forEach(el=>el.disabled=true);
// the Play button: a big word and what it means; `share` of the map's loading runs along its upper edge
const playSays=(big,sub,off)=>{const b=$('btnPlay');b.disabled=!!off;$('playBig').textContent=big;$('playHint').textContent=sub;b.classList.toggle('long',big.length>5);b.style.setProperty('--loaded',Math.round(share*100)+'%');};
// In the lobby nothing of the map is drawn until its shaders are built. Drawing what had arrived so far made the page
// wait for every shader, one after the other (28 of the 48 seconds of loading); compileAsync has them built side by side.
// One thing at a time on the card: the lobby's fighter, the sky's light, then everything a match needs together. Whatever
// comes while the card still has a queue waits for all of it.
let breaks=null; // glass, fire, water (breakables.js)
let mapShown=false, share=0, mapLost=false;
playSays('0%','Loading the map',true);
const cast=[]; // the fighters and guns of wholeCast, while they are in the scene
const progress=(x)=>{if(x>share+.005){share=x;if(!G.mapReady&&!mapLost)playSays(Math.round(share*100)+'%','Loading the map',true);}};
THREE.DefaultLoadingManager.onProgress=(url,n,all)=>progress(all>80?.5*n/all:0); // (the list of files grows at first)
let unlock; const playable=new Promise((r)=>{unlock=r;}); // Play unlocks once the shaders are built; the rest goes on in the lobby
const mapReady=(async()=>{
  const mark=(n)=>performance.mark(n),temp=cast;
  await lobbyStands();mark('lobby stands');await world.ready;mark('map in');
  try{puddleScene(scene);breaks=new Breakables(scene,effects);if(scene.userData.panes)lightMaterials(scene.userData.panes);}catch(e){console.warn('glass and fire',e);} // (after world.ready: unseen.js leaves alone what comes later)
  try{ // whatever goes wrong from here on only costs a pause in the match
  await Promise.allSettled([arms,people,grenade]);mark('fighters in');applyLevel();
  const one=new THREE.Scene();one.environment=scene.environment;one.add(new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshStandardMaterial()));
  await renderer.compileAsync(one,camera);one.children[0].geometry.dispose();one.children[0].material.dispose();
  const count=setInterval(()=>{const all=renderer.info.programs;progress(.5+.5*all.filter((q)=>q.isReady()).length/all.length);},250);
  try{
    try{await wholeCast(temp);}catch(e){console.warn('shader warm-up skipped',e);}
    // (one thing after another, so the page stays alive; what holds a lamp of its own is left to drawBit)
    let asked=[];const ask=(o)=>{
      if(post)renderer.setRenderTarget(post.main); // the shaders of a picture that is finished later differ from those for the screen
      asked.push(renderer.compileAsync(o,camera,scene));renderer.setRenderTarget(null);
    };
    const lamp=(o)=>{let y=false;o.traverse((q)=>{y||=q.isLight;});return y;};
    for(let level;level!==graphics.level;){ // (again if the player picks another level meanwhile: it has shaders of its own)
      level=graphics.level;asked=[];
      for(const top of scene.children.filter((o)=>!o.isLight))for(const o of top.children.length>1&&top.isGroup?[...top.children]:[top])if(!lamp(o)){ask(o);await breathe();}
      const built=Promise.all(asked),hands=readyArms(built).catch((e)=>console.warn('arms',e));
      mark('asked for');await doLater();mark('pictures painted');await built;await hands;mark('built');
    }
    clearInterval(count);unlock();
    await drawBit(scene,camera,post?.main||null); // (stops when a match begins: what is missing then comes as it is seen)
    if(!G.inGame)shadows.frame(temp.filter((o)=>o.userData.fighter||o.userData.tp));
  }finally{
    clearInterval(count);for(const o of temp)scene.remove(o);
    cast.length=0;
    for(const h of Object.values(effects.holes))h.count=Math.min(h.count,h.userData.next);
    renderer.shadowMap.needsUpdate=true;
  }
  }catch(e){console.warn('warm-up cut short',e);}
  unlock();mapShown=true;showcase.ready();letGo(renderer,fighting);window.__warmed=Math.round(performance.now());
})();
mapReady.catch(()=>{ mapLost=true; playSays('Reload','The map did not load. Try again'); });
playable.then(()=>{
  matchButtons.forEach(el=>el.disabled=false);
  built.add(kindOf(graphics.level)); G.mapReady=true; renderParty(); if(wantOrder&&!G.inGame)openOrder();
  window.__mapReady=Math.round(performance.now()); // debugging aid: when the Play button unlocked
});
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
const effects = new Effects(scene);

const vmScene = new THREE.Scene();
const vmCamera = new THREE.PerspectiveCamera(62, 1, 0.01, 10);
const gunLight = new GunLight(vmScene, MAP.boxes);
const vmRoot = new THREE.Group(); vmScene.add(vmRoot);
let vm = null; // { group, muzzle, id }
const vmMuzzle = new THREE.Object3D(); // sits at the muzzle of the gun in hand
const gunFx = new GunFx(vmScene);
const hurt = createHurt($('hurt'));

// ---------------- graphics level ----------------
const shadows = new LiveShadows(renderer, scene), footShade = new FootShade(scene);
canvas.addEventListener('webglcontextrestored', () => { shadows.lost(); built.clear(); built.add(kindOf(graphics.level)); });
let post = null, edges = null;
const fitFighter = (m, L = LEVELS[graphics.level]) => { dressFor(m, L.pbr > 0); WORLD.dressFighter?.(m); shadows.adopt(m); };
// levels whose shaders are there; Low and Medium share theirs
const built = new Set(), kindOf = (name) => { const L = LEVELS[name]; return [L.light, L.pbr, L.post].join(); };
let choice = 0, gettingReady = null; // share of the next level that is built, null: nothing is
async function chooseLevel(name) {
  const mine = ++choice, gone = () => mine !== choice; let made = null; gettingReady = null;
  if (G.mapReady && !built.has(kindOf(name))) { // the match goes on with the old level meanwhile (next_level.js)
    const tell = (x) => { const was = gettingReady; gettingReady = Math.floor(x * 100); if (was !== gettingReady) showGraphics(); };
    tell(0);
    try {
      if (LEVELS[name].post) made = new Post();
      await buildLevel(name, { renderer, scene, camera, effects, target: made?.main || null, extra: made?.parts(),
        skip: () => [...G.remotes.values()].map((r) => r.model).concat(cast), cast: (L) => everybody(L) }, gone, tell);
    } catch (e) { console.warn('level built as it is seen', e); }
    if (gone()) { made?.dispose(); return; }
    gettingReady = null; built.add(kindOf(name));
  }
  graphics.level = name; applyLevel(made);
  quality = 1; wentUp = stayDown = false; lowStreak = highStreak = 0; qualityHoldUntil = performance.now() + 4000; resize(); keepQuality(); // start again from this level's full resolution
  showGraphics();
}
function applyLevel(made) { // everything a level changes besides the resolution; before the map is in there is little to change
  const L = LEVELS[graphics.level];
  dressFor(scene, L.pbr === 2);
  for (const r of G.remotes.values()) fitFighter(r.model);
  sharpen(scene, L.sharp, renderer);
  effects.useLight(L.light);
  if (!G.mapReady || shadows.light.shadow.mapSize.x !== L.shadow) shadows.redraw(L.shadow);
  if (edges && edges.soft !== (L.smooth === 'soft')) { edges.dispose(); edges = null; }
  edges ||= new Edges(L.smooth === 'soft');
  if (L.post && !post) post = made || new Post(); else if (!L.post && post) { post.dispose(); post = null; }
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  graphics.reduced = quality < .9; // edges are smoothed with fewer samples (edges.js, post.js)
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
  body: makeBody(0, 0, 4 - MAP.half), yaw: 0, pitch: 0, camEye: PLAYER.eye,
  hp: 100, primary: 'ar', weapon: 'ar', mags: {}, reloadEnd: 0, switchUntil: 0, nextFire: 0,
  adsHeld: false, adsToggled: false, adsT: 0, frags: 2, smokes: 2, nextNade: 0,
  recoil: 0, recoilYaw: 0, kick: 0, throwAnim: 0,
  firing: false, triggerReleased: true,
  roster: [], rosterById: new Map(), host: null,
  remotes: new Map(),
  deadAt: 0, respawnAt: 0, killerId: null,
  lastSend: 0, stepDist: 0, lastSnap: null, matchEnded: false,
  slideAt: -9, jumpAt: -9, // when Shift and Space were pressed: a press a moment too early still counts (EARLY)
};
let myId = null, myName = null, myAccount = false, missions = {}; // missions: what you have done, as the server says (server/accounts.js)
const keys = {};

// ---------------- networking ----------------
let ws = null, quiet = 0, backTo = null; // when the server was last heard; the match a broken line threw the player out of
function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  ws.onopen = () => send({ t: 'hello', map: MAP.id, token: localStorage.getItem('fl_token'), proof: localStorage.getItem('fl_proof'), seat: sessionStorage.getItem('fl_seat') });
  quiet = 0; ws.onmessage = (e) => { quiet = 0; let m; try { m = JSON.parse(e.data); } catch { return; } onMsg(m); };
  ws.onclose = (e) => {
    if (G.inGame) backTo = { code: G.room.code, team: G.team, until: performance.now() + 40e3 };
    G.party = null; G.joining = false; // the server tells anew
    if (G.inGame) exitGame();
    $('loading').classList.remove('hidden', 'film', 'away');
    $('loading').querySelector('.hint').textContent = e?.code === 4029 ? 'Too many pages of the game are open on your network. Close some.' : 'Connection lost, reconnecting';
    setTimeout(connect, 1500);
  };
}

// The server is heard 20 times a second in a match, every 4 s in the lobby. A line that broke does not say so: after a while of
// silence a new one is made. (Seconds are counted here, not read from a clock: a page that stood still itself has not lost the line.)
setInterval(() => {
  if (ws.readyState !== 1) return;
  if (++quiet > 18) { const old = ws, lost = ws.onclose; old.onclose = old.onmessage = null; old.close(); lost(); } // (the server has let the old one go by then: server/index.js, SILENT)
  else if (quiet > 2 && G.inGame) toast('Connection is not answering', 1500);
}, 1000);

// Another map is another page. The place in the party waits for it (server/parties.js; 4001: it is on its way).
function changeMap(map, room) {
  try { sessionStorage.setItem('fl_hop', '1'); } catch { /* storage off */ } // no film on the way (intro.js)
  if (!goToMap(map, room)) { try { sessionStorage.removeItem('fl_hop'); } catch { /* */ } return false; }
  ws.onclose = null; ws.close(4001); return true;
}
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); }); // back to a page whose connection has ended
// the party plays the map its leader has; not out of a match, but after it (joining: on the way into a room by its code)
function followLeader() { const p = G.party; if (p?.map && p.leaderId !== myId && !G.inGame && !G.joining) changeMap(p.map); }

function onMsg(m) {
  switch (m.t) {
    case 'welcome': {
      myId = m.id; myName = m.name; myAccount = m.account; const wore = skinFor(menuPrimary()); missions = m.missions || {}; renderMissions(); renderFighterList(); if (window.__warmed && skinFor(menuPrimary()) !== wore) readyArms().catch((e) => console.warn('arms not readied', e));
      if (introAway.done) $('loading').classList.add('hidden'); else intro.then(() => { introAway.done = true; introAway(); });
      updateUserBox();
      sendLook(); renderParty();
      const qs = new URLSearchParams(location.search);
      const code = qs.get('room'), party = qs.get('party');
      if ((code || party) && !G.inGame) history.replaceState(null, '', addressOf(MAP.id));
      if (party && !G.inGame) send({ t: 'partyJoin', code: party });
      else if (code && !G.inGame) { G.joining = true; send({ t: 'joinCode', map: MAP.id, code }); }
      else if (backTo && !G.inGame && performance.now() < backTo.until) { G.joining = true; send({ t: 'joinCode', map: MAP.id, code: backTo.code, team: backTo.team }); }
      backTo = null;
      break;
    }
    case 'party':
      G.party = m.code ? m : null; if (m.code) sessionStorage.setItem('fl_seat', m.seat); else sessionStorage.removeItem('fl_seat');
      renderParty(); followLeader(); break;
    case 'joined': G.joining = false; enterGame(m.room, m.you); break;
    case 'otherMap': if (!changeMap(m.map, m.code)) $('menuError').textContent = 'That room plays a map this page does not have. Refresh the page.'; break;
    case 'left': exitGame(); $('menuError').textContent = m.why || ''; break;
    case 'ready': showReady(m); break;
    case 'error': $('menuError').textContent = m.text; G.joining = false; followLeader(); break;
    case 'roomInfo': G.room = m.room; updatePauseMenu(); updateRoomBadge(); break;
    case 'snap': onSnap(m); break;
    case 'roster': onRoster(m); break;
    case 'spawn': onSpawn(m); break;
    case 'shot': onShot(m); break;
    case 'hit': onHit(m); break;
    case 'assist': showKill('Assist', '+50', 'assist'); break;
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
    case 'mission': case 'minds': if (G.inGame) mission.on(m); break;
    case 'missionEnd': mission.ended(m); stopPlaying(); if (m.missions) { missions = m.missions; if (m.proof) localStorage.setItem('fl_proof', m.proof); renderMissions(); } decide(m.won ? 'win' : 'loss', '', mission.why(m), () => showEnd(mission.results(m, myAccount))); break;
    case 'matchStart': breaks?.reset(); G.room = m.room; G.matchEnded = false; showReady.last = null; outcomeOver(); updateRoomBadge(); $('matchEnd').classList.add('hidden'); G.score = null; if (m.room.state !== 'waiting' && !m.room.mission) toast(locked() ? 'The match has started' : 'The match has started, click to play', 4000); break;
    case 'ping': send({ t: 'pong', ts: m.ts }); break;
  }
}

const mission = createMission({ $, send, camera, G, world, panFor });

// ---------------- entering / leaving ----------------
function enterGame(room, you) {
  G.inGame = true; G.room = room; G.team = you.team; G.matchEnded = false; showReady.last = null; outcomeOver();
  qualityHoldUntil = performance.now() + 5000; lowStreak = highStreak = 0;
  $('menu').classList.add('hidden'); $('hud').classList.remove('hidden');
  $('menuError').textContent = '';
  closeModals(); showcase.setActive(false); document.body.classList.remove('in-menu');
  $('matchEnd').classList.add('hidden');
  $('modeLabel').textContent = `${room.mission ? 'Mission' : room.mode === 'tdm' ? 'Team 5 v 5' : 'Free for all'}, ${MAP.name}`;
  $('pauseSet').append($('settingsPanel')); document.body.classList.remove('dead');
  setTimeout(readyPictures, 20e3);
  updateRoomBadge(); updatePauseMenu();
  buildViewmodel();
  const saved = localStorage.getItem('fl_primary');
  if (saved && saved !== G.primary && PRIMARIES.includes(saved)) chooseLoadout(saved);
  else send({ t: 'skin', skin: lookFor(G.primary) });
  lockPointer();
  if (room.isPrivate) toast(`Room ${room.code} is ready, press Esc to copy the invite link`, 5000);
}
function exitGame() {
  G.inGame = false; G.alive = false; mission.clear(); outcomeOver(); clearInterval(showReady.iv);
  for (const r of G.remotes.values()) scene.remove(r.model);
  G.remotes.clear();
  effects.syncSmokes([]); effects.syncNades([]); hurt.clear();
  $('hud').classList.add('hidden'); $('menu').classList.remove('hidden');
  document.querySelector('#settingsModal .close').after($('settingsPanel')); document.body.classList.remove('dead');
  showcase.setActive(true); renderFighterList(); renderParty(); document.body.classList.add('in-menu');
  ['pause', 'loadout', 'death', 'board', 'matchEnd', 'scope'].forEach((id) => $(id).classList.add('hidden'));
  if (document.pointerLockElement) document.exitPointerLock();
  fetchMe(); followLeader();
}
function updateRoomBadge() {
  if (!G.room) return;
  const wait = G.room.state === 'waiting', ffa = G.room.mode === 'ffa'; $('hud').classList.toggle('waiting', wait); $('waitBox').classList.toggle('hidden', !wait);
  if (wait) { $('waitFor').textContent = ffa ? 'Looking for another player' : 'Looking for another team'; $('waitTip').textContent = ffa ? 'The match starts as soon as somebody joins.' : 'With friends you only meet real players. To play each other, choose Free for all.'; }
  $('roomBadge').innerHTML = G.room.isPrivate ? `Room <b>${esc(G.room.code)}</b>` + (G.room.openToPublic ? ', open to everyone' : '') : '';
}

// ---------------- snapshots / remote players ----------------
function onSnap(m) {
  G.lastSnap = m;
  heard(nowS(), m.ts);
  const seen = new Set();
  for (const e of m.p) {
    const [id, x, y, z, yaw, pitch, flags, hp, weapon, age] = e;
    seen.add(id);
    if (id === myId) {
      if (G.alive) G.hp = hp;
      continue;
    }
    let r = G.remotes.get(id);
    if (!r) r = createRemote(id);
    const t = m.ts - (age || 0) / 1000; if (r.buf.length && r.buf.at(-1).t >= t) r.buf.pop(); // (nothing new from them: the same moment again)
    r.buf.push({ t, x, y, z, yaw, pitch, air: !!(flags & 16), alive: !!(flags & 1), crouch: !!(flags & 2), ads: !!(flags & 4), reload: !!(flags & 8), weapon, hp });
    if (r.buf.length > 30) r.buf.shift();
  }
  for (const [id, r] of G.remotes) if (!seen.has(id)) { scene.remove(r.model); G.remotes.delete(id); }
  effects.syncNades(m.n);
  effects.syncSmokes(m.s);
  if (G.room?.mission) return;
  // top bar
  $('timer').textContent = fmtTime(m.time);
  if (G.room && G.room.mode === 'tdm') showScore(G.team === 'B' ? m.score.B : m.score.A, G.team === 'B' ? m.score.A : m.score.B);
}

const bodyFor = (id, team, fighter, skin) => { const m = makePlayer(playerColor(team, id), fighter, skin); return id.startsWith('mc') ? rankBoards(m) : m; }; // mc: the commander (server/mission.js)
function createRemote(id) {
  const info = G.rosterById.get(id);
  const team = info ? info.team : 'F';
  const fighter = fighterFor(info?.w, info?.sk).id, skin = camoFor(info?.w, info?.sk);
  const model = bodyFor(id, team, fighter, skin);
  setBand(model, sideOf(team)); fitFighter(model); scene.add(model);
  const r = { id, model, buf: [], team, fighter, skin, name: null, tag: null, speed: 0, fresh: true };
  G.remotes.set(id, r);
  refreshRemoteTag(r);
  return r;
}
function sideOf(team) { return G.room?.mode === 'ffa' || team === 'F' ? null : isEnemy(team) ? 'enemy' : 'friend'; }
function isEnemy(team) { return !G.room || G.room.mode === 'ffa' || team !== G.team; }
function refreshRemoteTag(r) {
  const info = G.rosterById.get(r.id);
  if (!info) return;
  const fighter = fighterFor(info.w, info.sk).id;
  const skin = camoFor(info.w, info.sk);
  if (info.team !== r.team || fighter !== r.fighter || skin !== r.skin) { // team, fighter or skin changed: rebuild the model
    scene.remove(r.model);
    r.model = bodyFor(r.id, info.team, fighter, skin); setBand(r.model, sideOf(info.team)); fitFighter(r.model); scene.add(r.model);
    r.team = info.team; r.fighter = fighter; r.skin = skin; r.name = null; r.tag = null;
  }
  if (r.name === info.name && r.tag) return;
  if (r.tag) r.model.remove(r.tag);
  const enemy = isEnemy(info.team);
  r.tag = makeNameSprite(info.name + (info.bot && !G.room?.mission ? ' [BOT]' : ''), enemy ? '#ff6b63' : '#8fb8ff');
  if (!enemy) { r.tag.material.depthTest = false; }
  r.model.add(r.tag);
  r.name = info.name;
}

// Only reject a fighter when a single solid occluder covers the entire
// projected character envelope. Keep the safety margin for arms and motion.
const occluders=MAP.boxes.filter(b=>b[1]===0&&b[4]>=2.5&&WORLD.hides.test(b[6]));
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
const spot={};
function updateRemotes(dt) {
  camera.updateMatrixWorld();
  viewVolume.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const rt = G.seen = seenAt(G.frameAt); // (the moment of the picture: a shot is judged by it)
  for (const r of G.remotes.values()) {
    const b = r.buf;
    if (!b.length) continue;
    const { a, c, k, x, y, z, vx, vz } = where(b, rt, spot);
    const yaw = a.yaw + angDiff(c.yaw, a.yaw) * k;
    const m = r.model;
    const kk = 1 - Math.exp(-dt * 14);
    r.vx = (r.vx || 0) + (vx - (r.vx || 0)) * kk;
    r.vz = (r.vz || 0) + (vz - (r.vz || 0)) * kk;
    r.speed = Math.hypot(r.vx, r.vz);
    const snap=m.position.distanceToSquared(tmpV.set(x,y,z))>9;
    r.airFor = c.air ? (r.airFor || 0) + dt : 0; // (a stair is a moment in the air, not a jump)
    // exactly where the server will look for them; only the height of a stair is softened
    m.position.set(x, snap || r.airFor > .1 || Math.abs(y - m.position.y) > .6 ? y : m.position.y + (y - m.position.y) * (1 - Math.exp(-dt * 18)), z);
    m.rotation.y += angDiff(yaw,m.rotation.y)*(snap?1:1-Math.exp(-dt*30));
    actorBounds.center.set(x,y+.95,z);
    const separated=(camera.position.y<-.8&&Math.abs(camera.position.z)<20&&y>=0)||
       (camera.position.y>.5&&y<-3.5&&Math.abs(z)<20&&Math.abs(camera.position.x-6)>5);
    if(separated||!viewVolume.intersectsSphere(actorBounds)||occluded(x,y,z)){
      m.visible=false;
      if(c.alive)r.deadAt=0;
      else r.deadAt ||= nowS();
      r.fresh=true;
      continue;
    }
    if (m.userData.gunId !== c.weapon) { setPlayerGun(m, c.weapon); fitFighter(m); }
    // velocity in the player's own frame: forward is -Z rotated by yaw
    const vf = -(r.vx * Math.sin(yaw) + r.vz * Math.cos(yaw));
    const vr = r.vx * Math.cos(yaw) - r.vz * Math.sin(yaw);
    r.slide = c.crouch && !c.air && r.speed > (r.slide ? 3.6 : 4.6); // (crouched one walks 3.2 m a second at most)
    posePlayer(m, {
      slide: r.slide, speed: r.speed, vf, vr, yaw: m.rotation.y, fresh: r.fresh || snap, crouch: c.crouch, pitch: a.pitch + (c.pitch - a.pitch) * k, dt, alive: c.alive,
      air: r.airFor > .1, reloading: c.reload, firing: nowS() - (r.lastShot || 0) < 0.3,
    });
    r.fresh = false;
    m.visible = c.alive || (nowS() - (r.deadAt || 0) < 3);
    if (!c.alive && !r.deadAt) r.deadAt = nowS();
    if (c.alive) r.deadAt = 0;
    if (r.tag) {
      r.tag.visible = c.alive;
      // name tags keep roughly the same on-screen size up close instead of filling the view
      const k = Math.min(1, Math.max(0.22, camera.position.distanceTo(m.position) / 14));
      r.tag.scale.set(1.6 * k, 0.4 * k, 1);
    }
  }
}

function onRoster(m) {
  G.roster = m.list; G.host = m.host;
  G.rosterById = new Map(m.list.map((p) => [p.id, p]));
  const me = G.rosterById.get(myId);
  if (me && me.team !== G.team) {
    G.team = me.team;
    for (const r of G.remotes.values()) { r.name = null; refreshRemoteTag(r); setBand(r.model, sideOf(r.team)); fitFighter(r.model); } // friends became enemies
  }
  for (const r of G.remotes.values()) refreshRemoteTag(r);
  if (G.room && G.room.mode === 'ffa') {
    showScore(me ? me.k : 0, Math.max(0, ...m.list.filter((p) => p.id !== myId).map((p) => p.k))); // you and the best of the others
  }
  if (!$('board').classList.contains('hidden')) renderBoard($('board'));
  updatePauseMenu();
}

// where the front stands: a share of the line from 0 to 1, even at the start, slower to move while there are few kills
const frontAt = (us, them) => Math.max(.06, Math.min(.94, (us + 4) / (us + them + 8)));
let lastScore = '';
function showScore(us, them) {
  if (lastScore === (lastScore = us + '-' + them)) return;
  $('scoreA').textContent = us; $('scoreB').textContent = them; G.score = [us, them];
  const at = frontAt(us, them); $('frontUs').style.transform = `scaleX(${at})`; $('frontMark').style.transform = `translateX(${at * 100}%)`;
}

// ---------------- spawning / death ----------------
function onSpawn(m) {
  G.alive = true;
  G.body = makeBody(m.x, m.y, m.z);
  G.yaw = m.yaw; G.pitch = 0; G.hp = 100;
  G.primary = m.primary; G.weapon = m.primary;
  G.mags = { ...m.mags }; G.reloadEnd = 0; G.switchUntil = nowS() + 0.3;
  G.frags = m.frags; G.smokes = m.smokes;
  G.deadAt=null;G.camEye=PLAYER.eye;G.kick=0;hurt.clear();for(const k in K)if(k!=='w')K[k]=0;G.adsToggled = false; G.recoil = 0; G.recoilYaw = 0;
  $('death').classList.add('hidden'); document.body.classList.remove('dead'); dealt.clear();
  buildViewmodel();
}
function onDied(m) {
  G.fallStart=camera.position.y; G.fallPitch=camera.rotation.x; G.fallSign=Math.random()<.5?-1:1; G.alive = false; G.deadAt = nowS(); G.respawnAt = nowS() + m.respawnIn; G.killerId = m.killer;
  G.adsToggled = false; G.firing = false;
  const kw = m.killerWeapon && WEAPONS[m.killerWeapon], by = $('deathBy'), did = Math.round(dealt.get(m.killer) || 0);
  $('deathTitle').textContent = m.switched ? 'You changed to the other side' : 'You were taken down by';
  by.textContent = m.switched ? 'New team' : m.killerName || 'yourself'; by.style.fontSize = by.textContent.length > 9 ? `${Math.max(9, 20 * 9 / by.textContent.length)}rem` : '';
  const gun = kw ? kw.name : m.killerWeapon === 'frag' ? 'Grenade' : '';
  $('deathFacts').innerHTML = m.killerName ? `<div><b class="num">${m.killerHp}</b>health they have left</div><div><b class="num">${did}</b>damage you did to them</div><div><b>${m.head ? 'Headshot' : gun}</b>${m.head ? 'with the ' + gun.toLowerCase() : 'was the weapon'}</div>` : '';
  if (kw) $('deathGun').src = `/images/guns/s_${m.killerWeapon}.webp`; else $('deathGun').removeAttribute('src');
  renderGuns($('deathGuns')); document.body.classList.add('dead');
  G.respawnTotal = m.respawnIn;
  $('death').classList.remove('hidden');
  $('crosshair').style.opacity = 0; $('reddot').style.opacity = 0;
  $('scope').classList.add('hidden');
}

// ---------------- shots / hits ----------------
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), shotDir = new THREE.Vector3();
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
    const first = m.e[0]; r && (r.shots = (r.shots | 0) + 1);
    if (first) shotDir.set(first[0], first[1], first[2]).sub(from).normalize();
    m.e.forEach((e, i) => effects.bullet(from, tmpV.set(e[0], e[1], e[2]), m.e.length > 1 ? i % 3 === 0 : !r || r.shots % 3 === 1 || m.w === 'sniper'));
    if (!r || r.model.visible) effects.muzzle(from, shotDir, blastSize(m.w));
    const d = o.distanceTo(camera.position);
    A.playShot(m.w, Math.max(1, d), panFor(o), m.id);
    if (G.alive && r && isEnemy(r.team)) for (const e of m.e) { // it went past the player's head
      tmpV.set(e[0], e[1], e[2]).sub(o); const len = tmpV.length() || 1, t = tmpV2.copy(camera.position).sub(o).dot(tmpV) / len;
      if (t < 4 || t > len) continue;
      const near = tmpV2.addScaledVector(tmpV, -t / len).length();
      if (near < 2.6) { A.playWhiz(1 - near / 3.2, panFor(tmpV2.copy(o).addScaledVector(tmpV, t / len))); break; }
    }
  }
  for (const e of m.e) if (!breaks?.shot(m.o, e) && e[3] !== 2) {
    const on = effects.impact(e, e[4], e[3]);
    if (on) { tmpV.set(e[0], e[1], e[2]); A.playImpact(on, tmpV.distanceTo(camera.position), panFor(tmpV)); }
  }
}
const dealt = new Map(); // damage you did to each of them since you came back: the death screen tells it
function onHit(m) {
  dealt.set(m.target, m.killed ? 0 : (dealt.get(m.target) || 0) + m.dmg);
  const hm = $('hitmarker');
  hm.className = 'show' + (m.head ? ' head' : '') + (m.killed ? ' kill' : '');
  clearTimeout(onHit.t); onHit.t = setTimeout(() => { hm.className = ''; }, 120);
  A.playHit(m.head);
  if (m.killed) {
    const info = G.rosterById.get(m.target);
    showKill(info ? info.name : 'Enemy', m.head ? 'Headshot +125' : 'Killed +100', m.head ? 'head' : '');
    A.playKill();
  }
}
function onDamaged(m) {
  const lost = Math.max(4, G.hp - m.hp);
  G.hp = m.hp;
  A.playHurt();
  hurt.hit(lost, m.from);
  // the head is knocked away from the shot: only a tilt and a shove of the gun, the aim stays where it is
  const side = m.from ? Math.sign(Math.sin(G.yaw + Math.PI - Math.atan2(m.from[0] - G.body.x, m.from[1] - G.body.z))) || 1 : 1;
  const k = Math.min(1, lost / 45); K.vtilt += side * (.35 + k * .75); K.vp += .5 * k; K.vz += .25 * k;
}
function onBoom(m) {
  const p = new THREE.Vector3(m.x, m.y, m.z);
  const d = p.distanceTo(camera.position);
  if (m.kind === 'frag') {
    effects.explosion(m.x, m.y, m.z); breaks?.blast(m.x, m.y, m.z);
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
  const gun = WEAPONS[m.w] ? `<img src="/images/guns/s_${m.w}.webp" alt="${esc(WEAPONS[m.w].name)}">` : '';
  el.innerHTML = (k ? name(k) : '') + gun + (m.head ? '<small>headshot</small>' : gun ? '' : `<small>${m.w === 'frag' ? 'grenade' : m.w === 'switch' ? 'changed team' : 'fell'}</small>`) + name(v);
  const kf = $('killfeed');
  kf.prepend(el);
  while (kf.children.length > 6) kf.lastChild.remove();
  setTimeout(() => el.remove(), 6000);
}
function fighterOf(w) { return ownFighter(w).id; } // the one this player has chosen for a gun
// which of the two fighters with a gun (SECOND in shared/weapons.js); what the others are told: his id, or the camo
function ownFighter(w) { const f = FIGHTERS[w] || FIGHTERS.ar; return fighterFor(w, localStorage.getItem('fl_fighter_' + f.id)); }
function lookFor(w) { const f = ownFighter(w); return f === FIGHTERS[w] ? skinFor(w) : f.id; }
function teamClass(p) { return p ? sideClass(p.team) : ''; }
function sideClass(team) { const side = sideOf(team); return side === 'enemy' ? 'c-them' : side === 'friend' ? 'c-us' : 'c-f'; } // friends are blue and enemies red, as their armbands

// ---------------- local weapon logic ----------------
function weaponNow() { return WEAPONS[G.weapon]; }
function adsActive() { return G.alive && (settings.toggleAds ? G.adsToggled : G.adsHeld) && G.reloadEnd === 0 && nowS() > G.switchUntil; }

// the cone a shot can land in right now; the crosshair draws the same number
function currentSpread(w) {
  const moving = Math.hypot(G.body.vx, G.body.vz) > 1.5;
  let s = w.spreadHip + (w.spreadAds - w.spreadHip) * G.adsT;
  if (moving) s *= G.adsT > 0.5 ? 1.6 : 1.35;
  else if (G.body.crouch) s *= 0.75;
  if (!G.body.onGround) s = s * 2 + 0.03;
  if (w.scope && G.adsT < 0.95) return w.spreadHip;
  return s + (G.bloom || 0) * (1 - 0.6 * G.adsT);
}
// The gun on its springs: a shot shoves it back into the shoulder and throws the muzzle up and a little aside; it
// swings back, overshoots a touch and settles. Only the look: where bullets go is G.recoil alone.
// back (m), up (rad), aside (rad), stiffness (rad/s: a light gun is quicker)
const KICK = { smg: [.013, .014, .01, 30], ar: [.02, .021, .012, 26], lmg: [.024, .019, .016, 23], shotgun: [.075, .17, .04, 13], sniper: [.085, .12, .03, 12], pistol: [.028, .1, .022, 22] };
const K = { z: 0, vz: 0, p: 0, vp: 0, y: 0, vy: 0, r: 0, vr: 0, tilt: 0, vtilt: 0, w: 24 };
const gunAt = new THREE.Vector3(), gunDir = new THREE.Vector3(), gunPort = new THREE.Vector3();
function kickGun(id) {
  const [z, p, a, w] = KICK[id] || KICK.ar, hit = 2.2 * w * (.85 + Math.random() * .3), side = Math.random() * 2 - 1; // 2.2: an impulse of v reaches v / (2.2 w)
  K.w = w; K.vz += z * hit; K.vp += p * hit; K.vy += a * side * hit; K.vr += a * 1.6 * (Math.random() - .35) * hit; K.vtilt += (Math.random() - .5) * p * 2.4;
}
function settleGun(dt) {
  for (let left = Math.min(dt, .1); left > 0; left -= .006) {
    const h = Math.min(left, .006), w = K.w, d = 2 * .62 * w;
    for (const [x, v, k, c] of [['z', 'vz', w * w, d], ['p', 'vp', w * w, d], ['y', 'vy', w * w, d], ['r', 'vr', w * w, d], ['tilt', 'vtilt', 196, 14]]) { K[v] += (-k * K[x] - c * K[v]) * h; K[x] += K[v] * h; }
  }
}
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
  const spread = currentSpread(w);
  // each shot opens the cone a little; it closes again within a moment of letting go
  G.bloom = Math.min(w.spreadHip * 1.1, (G.bloom || 0) + w.spreadHip * 0.16);
  const yaw = G.yaw + G.recoilYaw, pitch = G.pitch + G.recoil;
  const dirs = [];
  for (let i = 0; i < w.pellets; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
    dirs.push(dirFromAngles(yaw + Math.cos(a) * r, pitch + Math.sin(a) * r).map((v) => Math.round(v * 10000) / 10000));
  }
  const o = camera.position;
  send({ t: 'shoot', weapon: G.weapon, o: [o.x, o.y, o.z], d: dirs, seen: +(G.seen || 0).toFixed(3) });
  // local feedback: bullets leave from where the muzzle is seen on the screen (the gun is drawn by a camera of its own)
  const scoped = w.scope && G.adsT > 0.9, big = blastSize(w.id);
  if (vm && vm.barrel) { vm.holder.updateMatrixWorld(true); vm.barrel.localToWorld(gunAt.copy(vm.tip)); gunDir.copy(gunAt).sub(vm.barrel.localToWorld(gunPort.copy(vm.back))).normalize(); }
  else { vmMuzzle.getWorldPosition(gunAt); gunDir.set(0, 0, -1); }
  shotDir.set(gunAt.x, gunAt.y, gunAt.z).project(vmCamera); shotDir.z = .5;
  const muzzleWorld = shotDir.unproject(camera).sub(o).normalize().multiplyScalar(1.1).add(o).clone();
  if (scoped || !vm) muzzleWorld.copy(o).addScaledVector(tmpV.set(...dirs[0]), 1.2).y -= .06;
  G.shotN = (G.shotN | 0) + 1;
  dirs.forEach((d, i) => {
    const hit = raycastMap(MAP.shots, o.x, o.y, o.z, d[0], d[1], d[2], w.range);
    const dist = hit ? hit.t : w.range;
    effects.bullet(muzzleWorld, tmpV.set(o.x + d[0] * dist, o.y + d[1] * dist, o.z + d[2] * dist), w.pellets > 1 ? i % 3 === 0 : G.shotN % 3 === 0 || w.scope);
  });
  A.playShot(G.weapon, 0);
  const rec = w.recoil * (G.adsT > 0.5 ? 0.65 : 1);
  G.recoil += rec;
  G.recoilYaw += (Math.random() - 0.5) * rec * 0.6;
  if (vm && !scoped) {
    gunPort.set(.022, -.035, .01); if (vm.fps) vm.holder.localToWorld(gunPort); else gunPort.copy(gunAt).addScaledVector(gunDir, -.35);
    gunFx.shot(w.id, gunAt, gunDir, gunPort, G.adsT);
    if (w.id !== 'shotgun') A.playCase((w.id === 'sniper' ? 1.1 : .5) + Math.random() * .15);
    tmpV.set(...dirs[0]); effects.gunSmoke(muzzleWorld, tmpV, big); if (big > 1.3) effects.gunSmoke(muzzleWorld, tmpV, big * 1.4);
  }
  kickGun(w.id);
  if (!(vm && vm.fps)) G.kick += w.id === 'sniper' || w.id === 'shotgun' ? 0.09 : 0.03;
  if (vm && vm.fps) playFps(vm, 'fire', w.id === 'sniper' ? w.fireDelay : 0);
  if (G.mags[G.weapon] <= 0) setTimeout(() => { if (G.alive && G.mags[G.weapon] <= 0) startReload(); }, 250);
}

function startReload() {
  const w = weaponNow();
  if (!G.alive || G.reloadEnd || (G.mags[G.weapon] | 0) >= w.mag) return;
  G.reloadEnd = nowS() + w.reload;
  if (vm && vm.fps) playFps(vm, 'reload', w.reload);
  send({ t: 'reload' });
  A.playReload(G.weapon);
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
  G.mags[primary] ??= WEAPONS[primary].mag; // as the server: a gun had before in this life comes back as it was left
  send({ t: 'loadout', primary, skin: lookFor(primary) });
  if (G.alive) { G.weapon = primary; G.reloadEnd = 0; G.switchUntil = nowS() + 0.5; buildViewmodel(); A.playSwitch(); }
  localStorage.setItem('fl_primary', primary); sendLook();
  if (!$('death').classList.contains('hidden')) renderGuns($('deathGuns'));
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
const fpsCache = new Map(); // `${weapon}:${skin}` -> first-person arms + gun (kept between switches)
function armsFor(weapon, skin) {
  const key = weapon + ':' + skin;
  if (!fpsCache.has(key)) { const fv = makeFpsViewmodel(weapon); if (!fv) return null; if (skin !== 'default') applyGunSkin(fv.model, skin); fpsCache.set(key, fv); }
  return fpsCache.get(key);
}
function buildViewmodel() {
  vmRoot.clear();
  // first-person arms packs: hands animated around the real gun. Always preferred once
  // loaded: the hands are authored around each gun, so the grip and the sights line up.
  if (fpsArmsReady()) {
    const fv = armsFor(G.weapon, skinFor(G.primary)); // the gun in the fighter's camo
    if (fv) {
      wearSleeve(fv.model, fighterOf(G.primary), skinFor(G.primary)); // the fighter's own sleeves
      fv.holder.visible = true; vmRoot.add(fv.holder);
      fv.holder.add(vmMuzzle);
      vmMuzzle.position.copy(fv.muzzle);
      vm = fv; vm.real = true;
      playFps(vm, 'draw', Math.max(0.3, G.switchUntil - nowS()));
      return;
    }
  }
  // Deadshot-style hands: the player's own rigged fighter, cut by a clipping plane so only
  // what is in front of the camera (arms, gloves, gun) is drawn.
  const rig = weaponModelsReady() ? makeCharacter(fighterOf(G.primary), skinFor(G.primary)) : null;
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
    gun.add(vmMuzzle);
    vmMuzzle.position.copy(gun.userData.muzzle);
    vmRoot.add(rig);
    vm = { char: true, rig, gun, group: rig, real: true, id: G.weapon, align: 1, sightY: gun.userData.sightY || 0.05, sightX: gun.userData.sightX || 0 };
    return;
  }
  const { group, muzzle, real } = makeGun(G.weapon);
  if (real) {
    // real model: no block arms (they clash with it); hands come with the real character models
    group.scale.setScalar(0.62);
    group.rotation.order = 'YXZ';
    group.add(vmMuzzle);
    vmMuzzle.position.copy(muzzle);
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
  group.add(vmMuzzle);
  vmMuzzle.position.copy(muzzle);
  vmRoot.add(group);
  vm = { group, muzzle, id: G.weapon };
}

// ---------------- input ----------------
// ?nolock=1 lets the game run without pointer lock (for testing in embedded browsers)
let NOLOCK = new URLSearchParams(location.search).has('nolock') || navigator.webdriver === true; // (a browser driven by a test)
// some embedded browsers (like an app's preview pane) never grant pointer lock: play without it there
function noLockFallback() {
  if (NOLOCK) return;
  NOLOCK = true; lockRetry = false;
  $('pause').classList.add('hidden'); A.initAudio();
  toast('This browser cannot lock the mouse. Aim works while the cursor stays in the game. For the best aim, open the game in Chrome.', 7000);
}
function lockPointer() {
  if (!G.inGame) return;
  // Never in test mode: a hidden test browser that locks its mouse fences in the real one of whoever sits at the computer (on Windows), again with
  // every test. Nor from a page nobody looks at.
  if (NOLOCK) { $('pause').classList.add('hidden'); A.initAudio(); return; }
  if (document.hidden || !document.hasFocus()) return showPause();
  if (document.pointerLockElement === canvas || lockPending) return; // one request at a time: a second one makes Chrome drop the lock
  lockPending = true;
  const done = () => { lockPending = false; };
  const fail = (e) => {
    done();
    if (NOLOCK || !G.inGame) return;
    if (e && e.name === 'WrongDocumentError') return noLockFallback(); // this page can never be locked
    // Chrome refuses a new lock for about a second after Esc: wait it out and retry once
    if (!lockRetry) { lockRetry = true; setTimeout(() => { if (G.inGame && document.pointerLockElement !== canvas && $('pause').classList.contains('hidden')) lockPointer(); }, 1100); }
    else { lockRetry = false; showPause(); }
  };
  const plain = () => { const q = canvas.requestPointerLock(); if (q && q.then) q.then(() => { done(); lockRetry = false; }, fail); else done(); };
  // raw input first (no Windows acceleration); a plain lock if this browser refuses raw input
  if (rawUnsupported) return plain();
  const p = canvas.requestPointerLock?.({ unadjustedMovement: true });
  if (p && p.then) p.then(() => { done(); lockRetry = false; }, (e) => { if (e && e.name === 'SecurityError') return fail(e); rawUnsupported = true; plain(); }); // this browser refuses raw input: plain lock from now on
  else done();
}
let lockPending = false, lockRetry = false, rawUnsupported = false;
function locked() { return document.pointerLockElement === canvas || (NOLOCK && !document.pointerLockElement && G.inGame && $('pause').classList.contains('hidden') && $('loadout').classList.contains('hidden')); }
document.addEventListener('pointerlockchange', () => {
  if (locked()) { $('pause').classList.add('hidden'); A.initAudio(); }
  else if (G.inGame && !G.matchEnded && document.activeElement !== $('chatInput') && $('loadout').classList.contains('hidden')) showPause();
});
canvas.addEventListener('click', () => { if (G.inGame && !locked()) lockPointer(); });
// without pointer lock the cursor stops at the window edge: keep turning while it rests near an edge
let cursorX = -1, cursorY = -1;
document.addEventListener('mousemove', (e) => { cursorX = e.clientX; cursorY = e.clientY; });
document.documentElement.addEventListener('mouseleave', () => { cursorX = cursorY = -1; });
function edgeLook(dt) {
  if (!NOLOCK || !G.inGame || !G.alive || !locked() || cursorX < 0) return;
  const zx = innerWidth * 0.14, zy = innerHeight * 0.12;
  const ex = cursorX < zx ? -(1 - cursorX / zx) : cursorX > innerWidth - zx ? (cursorX - (innerWidth - zx)) / zx : 0;
  const ey = cursorY < zy ? -(1 - cursorY / zy) : cursorY > innerHeight - zy ? (cursorY - (innerHeight - zy)) / zy : 0;
  const k = settings.sens * (adsActive() ? 0.45 : 1);
  G.yaw -= ex * Math.abs(ex) * 3.2 * k * dt;
  G.pitch = Math.max(-1.53, Math.min(1.53, G.pitch - ey * Math.abs(ey) * 1.6 * k * dt));
}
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
  if (NOLOCK && e.key === 'Escape' && !G.matchEnded) { if ($('pause').classList.contains('hidden')) showPause(); else $('pause').classList.add('hidden'); return; }
  if (e.code === 'Tab') { e.preventDefault(); if (G.room?.mission) return; renderBoard($('board')); $('board').classList.remove('hidden'); return; }
  if (e.code === 'Enter') { openChat(); e.preventDefault(); return; }
  if (G.matchEnded) return;
  if (e.code === 'KeyB') { if ($('loadout').classList.contains('hidden')) openLoadout(); else closeLoadout(); return; }
  if (!$('loadout').classList.contains('hidden') && /^Digit[1-5]$/.test(e.code)) { chooseLoadout(PRIMARIES[+e.code.slice(5) - 1]); return; }
  if (!G.alive && !G.matchEnded && /^Digit[1-5]$/.test(e.code)) { chooseLoadout(PRIMARIES[+e.code.slice(5) - 1]); return; }
  if (!locked()) return;
  if (!keys[e.code] && (e.code === 'ShiftLeft' || e.code === 'ShiftRight')) G.slideAt = nowS();
  if (!keys.Space && e.code === 'Space') G.jumpAt = nowS();
  keys[e.code] = true;
  if (e.code === 'KeyR') startReload();
  if (e.code === 'KeyE' && G.room?.mission) mission.key(true);
  if (e.code === 'KeyQ') switchTo(G.weapon === 'pistol' ? G.primary : 'pistol');
  if (e.code === 'Digit1') switchTo(G.primary);
  if (e.code === 'Digit2') switchTo('pistol');
  if (e.code === 'KeyG') throwNade('frag');
  if (e.code === 'KeyT') throwNade('smoke');
  if (e.code === 'Space' || e.code.startsWith('Control')) e.preventDefault();
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'KeyE' && G.room?.mission) mission.key(false);
  if (e.code === 'Tab') $('board').classList.add('hidden');
});
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; G.firing = false; G.adsHeld = false; });

function openChat() { const c = $('chatInput'); c.classList.remove('hidden'); c.value = ''; c.focus(); for (const k in keys) keys[k] = false; }
function closeChat() { const c = $('chatInput'); c.blur(); c.classList.add('hidden'); if (G.inGame && !locked()) lockPointer(); }

// ---------------- main loop ----------------
const meter=document.createElement('output');
meter.id='meter';$('hud').append(meter);
let frames=0,since=performance.now();
let last = performance.now();
const queue = frameQueue(renderer.getContext());
function frame(due) {
  requestAnimationFrame(frame);
  if (G.inGame && queue.full()) return; // the card is behind: this refresh of the screen is left out
  const tNow = performance.now(); G.frameAt = (due || tNow) / 1000; // (the browser's even beat, not when this line happens to run)
  const dt = Math.min(0.09, (tNow - last) / 1000);
  last = tNow;
  frames++;
  if(tNow-since>=1000){
    meter.textContent=Math.round(1000*frames/(tNow-since))+' FPS';
    const fps=1000*frames/(tNow-since);
    if(G.inGame&&!document.hidden){
      if(tNow<qualityHoldUntil){lowStreak=highStreak=0;} // shader and model loading right after Play is not a real FPS reading
      else{
        lowStreak=fps<34?lowStreak+1:0;
        highStreak=fps>54?highStreak+1:0;
        let next=quality;
        // every change of size makes the card set up its buffers afresh, a freeze of its own: so one step down or two (very slow: at once all the way), and
        // back up only after a long good stretch
        const floor=LEVELS[graphics.level].floor;
        if(lowStreak>=3){next=quality>floor+.16&&fps>24?quality-.15:floor;if(wentUp)stayDown=true;}
        else if(highStreak>=20&&!stayDown&&quality<1){next=1;wentUp=true;}
        if(next!==quality){quality=next;resize();keepQuality();lowStreak=highStreak=0;qualityHoldUntil=tNow+4000;}
      }
    }
    frames=0;since=tNow;
  }
  edgeLook(dt);
  document.body.classList.toggle('hide-cursor', G.inGame && locked()); // the crosshair is the only pointer in play
  if (G.inGame) updateGame(dt); else menuCamera(tNow / 1000);
  if (!G.inGame) return; // the lobby has a picture of its own (menuShowcase.js): the card rests
  if (!mapShown) for (const o of cast) o.visible = false; // the party's leader started while this page was still loading
  effects.update(dt);
  world.update(camera.position); breaks?.update(dt, camera.position);
  gunFx.update(dt);
  shadows.frame(G.inGame ? [...G.remotes.values()].map((r) => r.model) : []);
  footShade.frame(G.inGame ? [...G.remotes.values()].map((r) => ({ model: r.model, up: r.airFor > .1 || r.deadAt > 0 })) : [], camera.position);
  const cut = world.unseen; cut && cut.hide(camera, renderer.shadowMap.needsUpdate);
  const to = edges && edges.begin(renderer);
  if (post) post.render(renderer, scene, camera, to);
  else { renderer.setRenderTarget(to); renderer.clear(); renderer.render(scene, camera); }
  cut && cut.show();
  if (G.inGame && G.alive && vm && !window.__fly && !(weaponNow().scope && G.adsT > 0.9)) {
    renderer.clearDepth();
    vmScene.environment = scene.environment; gunLight.update(camera, dt); renderer.render(vmScene, vmCamera);
  }
  if (to) edges.show(renderer);
  if (G.inGame) queue.sent();
}

function menuCamera(t) {
  const a = .28 + Math.sin(t * .07) * .38;
  const v = WORLD.menuView;
  camera.position.set(Math.sin(a) * v.round, v.height, Math.cos(a) * v.round);
  camera.lookAt(...v.at);
  camera.fov = 70; camera.updateProjectionMatrix();
}

let small = null; // the map at the top left
const EARLY = 0.16; // seconds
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
      mx, mz, jump: !!keys.Space || t - G.jumpAt < EARLY, crouch: !!(keys.ControlLeft || keys.ControlRight || keys.KeyC),
      slide: t - G.slideAt < EARLY, speedMult: w.moveMult * (ads ? 0.62 : 1),
    };
    const wasGround = G.body.onGround;
    let rem = dt;
    while (rem > 0) { const s = Math.min(rem, 1 / 60); stepBody(G.body, input, s, MAP.boxes); rem -= s;
      if (G.body.slideT > 0) { input.slide = false; G.slideAt = -9; } if (G.body.vy > 0) { input.jump = false; G.jumpAt = -9; } }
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
      send({ t: 'state', x: +b.x.toFixed(3), y: +b.y.toFixed(3), z: +b.z.toFixed(3), yaw: +G.yaw.toFixed(3), pitch: +G.pitch.toFixed(3), c: b.crouch || b.slideT > 0 ? 1 : 0, ads: ads ? 1 : 0, g: b.onGround ? 1 : 0, at: +G.frameAt.toFixed(3) });
    }
    // camera
    const eye = eyeHeight(G.body);
    G.camEye += (eye - G.camEye) * Math.min(1, dt * 14);
    const goalY=G.body.y+G.camEye;
    const blendY=G.body.onGround&&Math.abs(goalY-camera.position.y)<.65 ? 1-Math.exp(-dt*20):1;
    camera.position.set(G.body.x,THREE.MathUtils.lerp(camera.position.y,goalY,blendY),G.body.z);
    camera.rotation.set(G.pitch + G.recoil, G.yaw + G.recoilYaw, (G.body.slideT > 0 ? 0.04 : 0) + K.tilt * .5);
    const fovTarget = settings.fov + (w.adsFov * (settings.fov / 85) - settings.fov) * G.adsT + (G.body.slideT > 0 ? 6 : 0);
    camera.fov += (fovTarget - camera.fov) * Math.min(1, dt * 16);
    camera.updateProjectionMatrix();
    updateViewmodel(dt, sp);
    $('scope').classList.toggle('hidden', !(w.scope && G.adsT > 0.9));
    G.bloom = Math.max(0, (G.bloom || 0) - dt * w.spreadHip * 2.5);
    // crosshair arms sit where the spread cone meets the screen, so they open while moving, jumping and spraying
    const coneR = Math.tan(currentSpread(w)) / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * innerHeight / 2;
    G.chGap = THREE.MathUtils.lerp(G.chGap ?? 6, Math.max(3, Math.min(70, coneR)), Math.min(1, dt * 18));
    const ch = $('crosshair'); ch.style.setProperty('--gap', G.chGap.toFixed(1) + 'px');
    ch.style.opacity = G.adsT > 0.5 ? 0 : 1;
    // aimed iron sights get a small red aim point, so you can see exactly where the shot goes
    $('reddot').style.opacity = !w.scope && !vm?.optic && w.id !== 'shotgun' && G.adsT > 0.85 ? 1 : 0; // (a sight on the gun has its own)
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
    $('deathTimer').textContent = left.toFixed(1);
    $('deathBar').style.width = (100 * (1 - left / (G.respawnTotal || 1))).toFixed(1) + '%';
  }
  // debug only: window.__fly = {x,y,z,yaw,pitch} parks the camera for level checks
  if (window.__fly) { const f = window.__fly; camera.position.set(f.x, f.y, f.z); camera.rotation.set(f.pitch || 0, f.yaw || 0, 0); }
  updateRemotes(dt);
  $('miniMap').classList.toggle('hidden', !!G.room?.mission);
  if (!G.room?.mission && !document.body.classList.contains('dead')) {
    small ||= new MiniMap($('miniMap'), MAP); const near = [], ffa = G.room?.mode === 'ffa';
    for (const r of G.remotes.values()) { const q = r.buf[r.buf.length - 1]; if (q?.alive) near.push({ x: r.model.position.x, z: r.model.position.z, yaw: q.yaw, us: !ffa && r.team === G.team, shot: r.lastShot ?? -9 }); }
    small.draw(nowS(), { x: G.body.x, y: G.body.y, z: G.body.z, yaw: G.yaw }, near);
  }
  hurt.update(dt, G.alive ? G.hp : 100, camera.position.x, camera.position.z, G.yaw);
  // smoke veil if camera inside smoke
  $('smokeVeil').style.opacity = (effects.smokeAt(camera.position) * 0.85).toFixed(2);
  updateHud(); mission.update();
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
  settleGun(dt);
  const soft = 1 - ads * .72; // aimed, the stock is in the shoulder and the sight stays on the target
  p.z += K.z * (1 - ads * .35); p.y += K.p * .11 * soft; p.x += K.y * .1 * soft; // it turns about the shoulder, not about the sight
  if (G.body.crouch && ads < 0.5) { p.x -= 0.01; p.y += 0.006; }
  if (G.throwAnim > 0) { G.throwAnim = Math.max(0, G.throwAnim - dt * 3); p.y -= Math.sin(G.throwAnim * Math.PI) * 0.18; }
  // sway: the gun trails the mouse and settles back (smaller while aiming)
  G.swayX = (G.swayX || 0) * Math.exp(-dt * 9); G.swayY = (G.swayY || 0) * Math.exp(-dt * 9);
  p.x += G.swayX * 0.6 * (1 - ads * 0.85); p.y += G.swayY * 0.6 * (1 - ads * 0.85);
  if (vm.optic && ads > 0.02) { // the packs' breathing moves some guns by a centimetre: aimed, the glass stays before the eye
    if (!vm.oneShot) { vm.holder.updateMatrixWorld(true); (vm.drift ||= new THREE.Vector3()).copy(middleOf(vm.optic, vm.holder).at); } if (vm.drift) p.addScaledVector(vm.drift, -ads); }
  vm.holder.position.copy(p);
  vm.holder.rotation.set(vm.hipRot.x + (vm.adsRot.x - vm.hipRot.x) * ads + K.p * soft, vm.hipRot.y + (vm.adsRot.y - vm.hipRot.y) * ads + K.y * soft, vm.hipRot.z * (1 - ads) + K.r * soft);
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
}

// ---------------- HUD ----------------
let lastHud = '';
function updateReloadBar() {
  const w = weaponNow(), el = $('reloadFill');
  if (!el) return;
  el.style.width = G.reloadEnd ? (100 * Math.min(1, 1 - (G.reloadEnd - nowS()) / w.reload)).toFixed(1) + '%' : '0%';
}
// the gun of the chosen fighter, on one scale for all five
function renderWeaponStats(id) {
  const prim = PRIMARIES.map((k) => WEAPONS[k]), w = WEAPONS[id];
  const rows = [
    ['Damage', (g) => g.damage * g.pellets, (v) => v + (w.pellets > 1 ? ' at most' : '')],
    ['Shots', (g) => 1 / g.fireDelay, (v) => (v < 2 ? v.toFixed(1) : Math.round(v)) + ' a second'],
    ['Range', (g) => g.range, (v) => v + ' m'],
    ['Magazine', (g) => g.mag, (v) => v + ' rounds'],
  ];
  $('weaponStats').innerHTML = rows.map(([name, f, say]) => `<div class="stat"><span>${name}</span><i><u style="width:${Math.max(4, 100 * f(w) / Math.max(...prim.map(f))).toFixed(0)}%"></u></i><span class="num">${say(f(w))}</span></div>`).join('');
}
function updateHud() {
  updateReloadBar();
  const w = weaponNow();
  const mag = G.mags[G.weapon] ?? w.mag;
  const s = [G.hp, G.weapon, mag, G.frags, G.smokes, !!G.reloadEnd].join('|');
  if (s === lastHud) return;
  lastHud = s;
  $('hpNum').textContent = Math.max(0, Math.round(G.hp));
  $('hpFill').style.width = Math.max(0, G.hp) + '%';
  $('hpBox').classList.toggle('low', G.hp <= 35);
  $('weaponName').textContent = w.name; $('weaponPic').src = `/images/guns/s_${G.weapon}.webp`;
  $('ammoNum').textContent = mag; $('ammoMax').textContent = w.mag;
  const ammo = $('ammoNum').parentElement.classList, rounds = $('rounds');
  ammo.toggle('empty', mag <= 0); ammo.toggle('low', mag > 0 && mag <= Math.max(1, Math.floor(w.mag * 0.25)));
  rounds.style.setProperty('--n', w.mag); rounds.style.setProperty('--gap', w.mag > 60 ? '.14rem' : '.4rem'); rounds.firstElementChild.style.width = 100 * mag / w.mag + '%';
  $('fragNum').textContent = G.frags; $('smokeNum').textContent = G.smokes;
  $('fragNum').parentElement.classList.toggle('none', !G.frags); $('smokeNum').parentElement.classList.toggle('none', !G.smokes);
  $('reloadHint').classList.toggle('hidden', !G.reloadEnd);
}

// the best first: free for all is played for kills (as checkWin in server/room.js), in teams the points count
function ranked(roster) { const ffa = G.room?.mode === 'ffa'; return [...roster].sort((a, b) => (ffa && b.k - a.k) || b.s - a.s); }
function renderBoard(el, roster = G.roster) {
  const ffa = G.room?.mode === 'ffa', all = ranked(roster);
  const row = (p) => `<tr class="${p.id === myId ? 'me' : ''}"><td><b>${p.id === myId ? 'You' : esc(p.name)}</b><span>${fighterFor(p.w, p.sk).name}${p.bot ? ', bot' : ''}</span></td><td>${p.k}</td><td>${p.d}</td><td>${p.a}</td><td>${p.s.toLocaleString('en')}</td><td>${p.bot ? '' : p.ping}</td></tr>`;
  const table = (list) => `<table><tr><th>Player</th><th>Kills</th><th>Deaths</th><th>Assists</th><th>Points</th><th>Ping</th></tr>${list.map(row).join('')}</table>`;
  const [us, them] = G.score || [0, 0];
  const side = (name, cls, n, list) => `<div class="board-side"><div class="board-head"><h2>${name}</h2><b class="${cls} num">${n}</b></div>${table(list)}</div>`;
  el.innerHTML = `<div class="board-top"><span>${ffa ? 'Free for all, first to 30 kills' : 'Team 5 v 5, first to 60 kills'}, ${esc(MAP.name)}</span><b class="num">${$('timer').textContent}</b></div>`
    + (ffa ? `<div class="board-sides one">${table(all)}</div>`
      : `<div class="board-sides">${side('Your team', 'us', us, all.filter((p) => p.team === G.team))}<div class="board-mid" style="--p:${frontAt(us, them) * 100}%"></div>${side('Enemy', 'them', them, all.filter((p) => p.team !== G.team))}</div>`);
}
// the fighters of the last screen are fetched while the match goes on
const fighterPicture = (w, sk) => `/images/fighters/${fighterFor(w, sk).id}.webp`;
function readyPictures() { if (G.inGame) for (const p of G.roster) new Image().src = fighterPicture(p.w, p.sk); }

// The match is decided: first the moment itself, for OUTCOME seconds, in the match that has stopped; then the results.
const OUTCOME = 5.5;
const stopPlaying = () => { G.matchEnded = true; G.firing = G.adsHeld = G.adsToggled = false; for (const k in keys) keys[k] = false; };
function onMatchEnd(m) {
  stopPlaying();
  const tdm = G.room.mode === 'tdm', mine = m.teamScore[G.team], theirs = m.teamScore[G.team === 'A' ? 'B' : 'A'];
  const how = m.winner === 'draw' ? 'draw' : m.winner === (tdm ? G.team : myId) ? 'win' : 'loss', by = m.roster.find((p) => p.id === m.winner);
  if (tdm) showScore(mine, theirs);
  decide(how, tdm ? `<span class="us">${mine}</span><i></i><span class="them">${theirs}</span>` : '', m.why === 'left' ? 'The other side has left the match' : !tdm && how === 'loss' ? `${by ? by.name : 'Nobody'} wins with ${by ? by.k : 0} kills`
    : m.why === 'time' ? (how === 'draw' ? 'Time is up, nobody is ahead' : 'Time is up') : how === 'win' ? `You reached ${tdm ? 60 : 30} kills first` : 'They reached 60 kills first', () => showResults(m, how));
}
function decide(how, score, why, then) {
  const el = $('outcome'), word = $('ocWord'), [us, them] = G.score || [1, 1];
  el.className = how; el.style.setProperty('--from', frontAt(us, them)); el.style.setProperty('--to', { win: 1, loss: 0, draw: .5 }[how]);
  word.textContent = how === 'draw' ? 'Draw' : how === 'win' ? 'Victory' : 'Defeat';
  $('ocScore').innerHTML = score; $('ocWhy').textContent = why;
  document.body.classList.add('over'); document.body.classList.remove('dead'); $('loadout').classList.add('hidden'); $('death').classList.add('hidden'); $('pause').classList.add('hidden');
  if (how === 'win') A.playVictory(); else A.playDefeat();
  clearTimeout(onMatchEnd.t); onMatchEnd.t = setTimeout(() => { then(); el.classList.add('gone'); onMatchEnd.t = setTimeout(outcomeOver, 280); }, OUTCOME * 1000);
}
function outcomeOver() { clearTimeout(onMatchEnd.t); $('outcome').className = 'hidden'; document.body.classList.remove('over'); }
function showResults(m, how) {
  const el = $('matchEnd'), tdm = G.room.mode === 'tdm', all = ranked(m.roster);
  const me = m.roster.find((p) => p.id === myId) || { k: 0, d: 0, a: 0, s: 0 }, best = all[0], won = how === 'win', draw = how === 'draw';
  // who stands where: rem from the middle of their half, height, how far below its edge the feet are. The winners are three
  const THREE = [[-21, 94, 33], [-49, 80, 25], [12, 82, 26]], TWO = [[-37, 76, 22], [0, 73, 21]];
  const varied = (list) => { const had = new Set(); return [...list.filter((p) => !had.has(p.w) && had.add(p.w)), ...list.filter((p) => { const one = had.delete(p.w); return !one; })]; }; // the best, and different fighters as far as there are
  const praise = `<div class="best"${tdm ? '' : ' style="margin-left:22rem"'}><b>${best?.id === myId ? 'You were the best player' : `${esc(best?.name || '')} was the best player`}</b>${best?.k} kills, ${best?.s.toLocaleString('en')} points</div>`;
  const half = (side, list, spots, lost) => `<div class="half ${side}${lost ? ' lost' : ''}"><div class="wall"></div><div>${varied(list).slice(0, spots.length).map((p, i) => `<img src="${fighterPicture(p.w, p.sk)}" alt="" style="left:${spots[i][0]}rem;height:${spots[i][1]}rem;bottom:-${spots[i][2]}rem">`).reverse().join('')}</div>${best?.s > 0 && list.includes(best) ? praise : ''}</div>`;
  let title = draw ? 'Draw' : won ? 'Victory' : 'Defeat', field, score = '';
  if (tdm) {
    el.style.setProperty('--at', draw ? '50%' : won ? '57%' : '43%');
    field = half('ours', all.filter((p) => p.team === G.team), won ? THREE : TWO, how === 'loss') + half('theirs', all.filter((p) => p.team !== G.team), how === 'loss' ? THREE : TWO, won) + '<div class="end-front"></div>';
    score = `<div class="end-score num"><b>${m.teamScore[G.team]}</b><i></i><span>${m.teamScore[G.team === 'A' ? 'B' : 'A']}</span></div>`;
  } else {
    const w = m.roster.find((p) => p.id === m.winner), place = all.findIndex((p) => p.id === myId) + 1;
    title = won ? 'You win' : `${w ? esc(w.name) : 'Nobody'} wins`; el.style.setProperty('--at', '100%');
    field = half('ours', [w, ...all.filter((p) => p !== w)].filter(Boolean), [[2, 88, 28], [-34, 74, 21], [40, 74, 21]]);
    if (place > 1) title += `<small style="display:block;margin-top:2rem;font-size:5rem;letter-spacing:0;line-height:1">You came ${place}${['th', 'st', 'nd', 'rd'][place] || 'th'} of ${all.length}</small>`;
  }
  showEnd(`${field}<h1 class="${how === 'loss' && tdm ? 'lost' : ''}">${title}</h1>${score}
    <div class="rail"><div class="end-me num"><div><b>${me.k}</b>kills</div><div><b>${me.d}</b>deaths</div><div><b>${me.a}</b>assists</div><div><b>${me.s.toLocaleString('en')}</b>points</div></div>`, '<span class="hint"><kbd>Tab</kbd> Scoreboard</span>');
}
// the last screen: what it shows, then the way back to the lobby and the button to play on
function showEnd(html, more = '') {
  const el = $('matchEnd');
  el.innerHTML = `${html}
      <div class="end-more">${more}<button id="endLeave" class="btn">Back to lobby</button></div></div>
    <button id="endStay" class="play go"><b>Play again</b><span id="endSays" class="num">Starts when you are ready</span></button>`;
  $('endLeave').onclick = () => send({ t: 'leave' });
  $('endStay').onclick = () => { $('endStay').firstElementChild.textContent = 'Ready'; send({ t: 'again' }); lockPointer(); }; // (the mouse is caught again by this click)
  el.classList.remove('hidden');
  if (document.pointerLockElement) document.exitPointerLock();
  if (showReady.last) showReady(showReady.last);
}
// who of the others is ready, and how long the rest has
function showReady(m) {
  if (!G.matchEnded) return; let left = m.left; showReady.last = m;
  const say = () => { const t = $('endSays'); if (t && m.n) t.textContent = `${m.n} of ${m.of} ready, starts in ${Math.max(0, left)} s at the latest`; };
  say(); clearInterval(showReady.iv); showReady.iv = setInterval(() => { left--; say(); if (left <= 0 || !G.matchEnded) clearInterval(showReady.iv); }, 1000);
}

// whom you killed: their name, large, on the right. Several in a row stand under one another, the newest on top
function showKill(name, what, kind) {
  const el = document.createElement('div'), list = $('kills'); el.className = 'kill ' + kind;
  el.innerHTML = `<b>${esc(name)}</b><span>${esc(what)}</span>`; el.style.setProperty('--fit', Math.min(1, 13 / Math.max(1, [...name].length)).toFixed(2));
  list.prepend(el); while (list.children.length > 3) list.lastChild.remove(); setTimeout(() => el.remove(), 3200);
}
function toast(text, ms = 2500) {
  const el = $('toast'); el.textContent = text;
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.textContent = ''; }, ms);
}
function addChat(from, text, team) {
  const el = document.createElement('div');
  el.innerHTML = from ? `<b class="${team ? sideClass(team) : 'c-f'}">${esc(from)}</b> ${esc(text)}` : esc(text);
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
  $('pTeam').classList.toggle('hidden', G.room.mode !== 'tdm' || !!G.room.mission);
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

function renderGuns(list) {
  const pick = !G.alive || !G.mags[G.primary] ? localStorage.getItem('fl_primary') || G.primary : G.primary;
  list.innerHTML = PRIMARIES.map((id, i) => `<button class="wcard ${pick === id ? 'on' : ''}" data-id="${id}"><img src="/images/guns/s_${id}.webp" alt=""><div><span>${WEAPONS[id].name}<small>${ownFighter(id).name}</small></span><kbd>${i + 1}</kbd></div></button>`).join('');
  list.querySelectorAll('.wcard').forEach((el) => { el.onclick = () => chooseLoadout(el.dataset.id); });
}
function openLoadout() {
  if (G.matchEnded) return;
  renderGuns($('loadoutList'));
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
    $('userStats').textContent = r.name ? `${r.kills} kills, ${r.deaths} deaths, ${r.matches} matches` : '';
    const s = await fetch('/api/status').then((x) => x.json());
    $('onlineCount').textContent = s.online === 1 ? 'You are the only one online' : `${s.online} players online`;
  } catch { /* offline */ }
}
const order = { hard: false, pick() {} }; // a mission is played alone: how hard, instead of which mode
if (MISSION) { const [a, b] = document.querySelectorAll('#modeSeg button'); a.textContent = 'Normal, 3 lives'; b.textContent = 'Hard, 1 life'; const pick = order.pick = (h) => { order.hard = h; a.classList.toggle('on', !h); b.classList.toggle('on', h); }; a.onclick = () => pick(false); b.onclick = () => pick(true); pick(false); }
else document.querySelectorAll('#modeSeg button').forEach((b) => {
  b.classList.toggle('on', b.dataset.mode === settings.mode);
  b.onclick = () => { settings.mode = b.dataset.mode; saveSettings(); document.querySelectorAll('#modeSeg button').forEach((x) => x.classList.toggle('on', x === b)); A.initAudio(); A.playUi(); renderParty(); };
});
$('btnPlay').onclick = () => { if (mapLost) return location.reload(); A.initAudio(); if (MISSION) return openOrder(); send({ t: 'quick', map: MAP.id, mode: settings.mode }); };
// ---- missions: what there is to do, and what you have done ----
// The order opens on the mission's own page, as soon as its map is in; from another map's page this goes there first.
let wantOrder = !!MISSION && !!sessionStorage.getItem('fl_order'); sessionStorage.removeItem('fl_order');
function openOrder() { wantOrder = false; showView('lobby'); mission.order(order, () => { A.initAudio(); send({ t: 'mission', map: MAP.id, hard: order.hard }); }); }
$('btnMission').onclick = () => {
  A.initAudio(); if (!MISSION) { sessionStorage.setItem('fl_order', '1'); changeMap(missionMap('iron')); } else if (mapLost) location.reload(); else if (G.mapReady) openOrder(); else { wantOrder = true; showView('lobby'); }
};
function renderMissions() {
  const r = missions.iron, team = G.party?.members.length > 1; $('miStars').innerHTML = starsOf(r?.stars);
  $('miFacts').innerHTML = `<div><b>${r ? fmtTime(r.best) : 'None yet'}</b>best time</div><div><b>${r?.hard ? 'Done' : 'Not yet'}</b>on Hard, with one life</div><div class="mi-prize"><i style="${skinSwatch('iron')}"></i><div><b>Iron skin</b>${r ? 'yours, for every fighter' : 'for finishing the mission'}</div></div>`;
  $('btnMission').disabled = !!team; $('miHint').textContent = team ? 'This mission is for one. Leave your party first' : 'Normal or Hard, about 10 minutes';
}
if (MISSION) { $('btnCustom').classList.add('hidden'); $('partyHint').textContent = ''; }
$('btnCreate').onclick = () => { A.initAudio(); send({ t: 'create', map: MAP.id, mode: settings.mode, bots: +$('botCount').value }); };
$('btnJoin').onclick = () => { A.initAudio(); const c = $('codeInput').value.trim(); if (c.length < 4) { $('menuError').textContent = 'Room codes have 5 letters'; return; } send({ t: 'joinCode', map: MAP.id, code: c }); };
$('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnJoin').click(); });

// ---- modals: settings and custom room ----
function closeModals() { mission.closeOrder(); ['settingsModal', 'customModal'].forEach((id) => $(id).classList.add('hidden')); }
$('btnSettings').onclick = () => { A.initAudio(); A.playUi(); $('settingsModal').classList.remove('hidden'); };
$('btnCustom').onclick = () => { A.initAudio(); A.playUi(); $('customModal').classList.remove('hidden'); };
document.querySelectorAll('#settingsModal, #customModal').forEach((m) => {
  m.addEventListener('click', (e) => { if (e.target === m || e.target.hasAttribute('data-close')) m.classList.add('hidden'); });
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !G.inGame) closeModals(); });

// ---- fighter roster + 3D stage ----
let places = []; // where the party stands on the page (menuShowcase.js)
$('lobbyBg').onerror = () => $('lobbyBg').classList.add('hidden'); if (WORLD.lobby) $('lobbyBg').src = `/images/lobby/${MAP.id}.webp`; else $('lobbyBg').classList.add('hidden');
function showView(name) {
  $('menu').dataset.view = name; showcase.setActive(name !== 'missions'); showcase.show(name); fitName();
  document.querySelectorAll('.m-top nav button').forEach((b) => { b.classList.toggle('on', b.dataset.view === name); b.setAttribute('aria-current', b.dataset.view === name ? 'page' : 'false'); });
  if (name === 'fighters') { $('gunBig').src = `/images/guns/g_${menuPrimary()}.webp`; for (const w of PRIMARIES) new Image().src = `/images/guns/g_${w}.webp`; }
}
document.querySelectorAll('.m-top nav button').forEach((b) => { b.onclick = () => { A.initAudio(); A.playUi(); showView(b.dataset.view); }; });
$('btnUse').onclick = () => { A.initAudio(); A.playUi(); showView('lobby'); };
// the name on the wall is as large as it can be
function fitName() { const n = $('fighterName'); n.style.fontSize = '10rem'; const rem = parseFloat(getComputedStyle(document.documentElement).fontSize), w = n.scrollWidth / rem; if (w) n.style.fontSize = Math.min(37.2, 10 * (innerWidth / rem - 48) / w) + 'rem'; }
addEventListener('resize', fitName); document.fonts.ready.then(fitName);
const PAINT = { smg: '#e0a07c', ar: '#8fb0c4', lmg: '#a9b8a8', shotgun: '#d3988a', sniper: '#cdbf9c' }; // each fighter's wall
// the party sees which fighter you are (server/parties.js)
function sendLook() { const w = menuPrimary(); send({ t: 'look', w, sk: lookFor(w) }); }
const showcase = createShowcase($('fighterView'), (spots) => { places = spots; placeParty(); }); showcase.first.then(() => intro).then(lobbyDone); // (the map is built after the logo's film, or the bullet would stumble)
// camo skins (shared/skins.js): one choice kept per fighter
function skinFor(primary) { const f = fighterOf(primary); return validSkin(f, localStorage.getItem('fl_skin_' + f) || 'default', missions); }
function skinSwatch(id) {
  if (id === 'default') return 'background: linear-gradient(135deg, #5a5d55, #2c2e2b)';
  const c = CAMOS[id].colors.map((h) => '#' + h.toString(16).padStart(6, '0'));
  return `background: radial-gradient(circle at 30% 35%, ${c[1]} 0 22%, transparent 23%), radial-gradient(circle at 70% 60%, ${c[2]} 0 20%, transparent 21%), radial-gradient(circle at 45% 80%, ${c[3]} 0 14%, transparent 15%), ${c[0]}`;
}
function renderSkinList(cur) {
  const f = fighterOf(cur), mine = skinFor(cur);
  $('skinList').innerHTML = [...SKINS[f], ...(SKINS[f].length > 1 ? Object.keys(REWARDS) : [])].map((id) => { const shut = Object.hasOwn(REWARDS, id) && !earned(id, missions), name = id === 'default' ? 'Default' : shut ? `${CAMOS[id].name}: finish the mission Iron Commander to get it` : CAMOS[id].name; return `<button class="skin ${id === mine ? 'on' : ''}${shut ? ' shut' : ''}" data-skin="${id}" role="radio" aria-checked="${id === mine}" aria-label="${name}" title="${name}" style="${skinSwatch(id)}"></button>`; }).join('');
  $('skinList').querySelectorAll('.skin').forEach((el) => {
    const pick = () => { if (el.classList.contains('shut')) { A.initAudio(); A.playUi(); return showView('missions'); } localStorage.setItem('fl_skin_' + f, el.dataset.skin); A.initAudio(); A.playUi(); renderFighterList(); sendLook(); if (G.inGame) send({ t: 'skin', skin: lookFor(cur) }); if (window.__warmed) readyArms().catch((e) => console.warn('arms not readied', e)); };
    el.onclick = pick;
  });
}
function menuPrimary() { const p = localStorage.getItem('fl_primary'); return PRIMARIES.includes(p) ? p : 'ar'; }
function renderFighterList() {
  const cur = menuPrimary(), who = ownFighter(cur);
  $('fighterList').innerHTML = PRIMARIES.flatMap((id) => [FIGHTERS[id], SECOND[FIGHTERS[id].id]].filter(Boolean).map((f) => `<button class="fcard ${f === who ? 'on' : ''}" data-id="${id}" data-who="${f.id}" aria-pressed="${f === who}"><b>${f.name}</b><span>${WEAPONS[id].name}</span></button>`)).join('');
  $('fighterList').querySelectorAll('.fcard').forEach((el) => {
    el.onclick = () => {
      const was = ownFighter(el.dataset.id).id; localStorage.setItem('fl_primary', el.dataset.id); localStorage.setItem('fl_fighter_' + FIGHTERS[el.dataset.id].id, el.dataset.who); A.initAudio(); A.playUi(); renderFighterList(); sendLook();
      if (was !== el.dataset.who && window.__warmed) readyArms().catch((e) => console.warn('arms not readied', e)); // (the gun changes its camo with him)
    };
  });
  renderSkinList(cur);
  $('fighterName').textContent = who.name; $('fighterWall').style.setProperty('--c', PAINT[cur]);
  $('gunName').textContent = WEAPONS[cur].name; $('btnUse').textContent = 'Play as ' + who.name;
  if ($('menu').dataset.view === 'fighters') { $('gunBig').src = `/images/guns/g_${cur}.webp`; fitName(); }
  renderWeaponStats(cur); renderParty();
}
document.body.classList.add('in-menu');

// ---- party: you + 2 friends, the leader starts and everyone goes in together ----
function partyLink() { return G.party ? location.origin + addressOf(MAP.id, null, G.party.code) : ''; }
async function copyPartyLink() {
  const link = partyLink();
  try { await navigator.clipboard.writeText(link); tellParty('Invite link copied. Send it to your friends.'); }
  catch { tellParty('Send this link to your friends', true); }
}
// the line beside the modes; with the link itself if the browser would not copy it
function tellParty(text, link) {
  $('partyHint').textContent = text; $('partyLink').classList.toggle('hidden', !link);
  clearTimeout(tellParty.t); if (!link) tellParty.t = setTimeout(() => { $('partyHint').textContent = MISSION ? '' : 'Make a private room or enter a code'; }, 6000);
}
// the maps to choose from; in a party the leader chooses
function renderMaps(locked) {
  const all = choices();
  $('mapList').replaceChildren(...all.map((m) => { const b = document.createElement('button'); b.className = 'map-card' + (m.id === MAP.id ? ' on' : ''); b.dataset.map = m.id; b.setAttribute('aria-pressed', m.id === MAP.id);
    b.style.backgroundImage = `url(/images/maps/${m.id}.webp)`; b.append(Object.assign(document.createElement('span'), { textContent: m.name })); b.disabled = !!locked && m.id !== MAP.id;
    b.onclick = () => { A.initAudio(); A.playUi(); changeMap(m.id); }; return b; }));
  $('mapList').title = locked ? 'Your party leader chooses the map' : '';
}
const waitingFor = (p, iLead) => p && !iLead;
function placeParty() {
  document.querySelectorAll('#partySlots > *').forEach((el) => { const s = places[+el.dataset.at]; if (!s) return;
    el.style.left = s.x + 'px'; if (el.hasAttribute('data-invite')) { el.style.top = s.top + 'px'; el.style.height = s.foot - s.top + 'px'; } else el.style.top = `calc(${s.top}px - 2.6rem)`; });
}
function renderParty() {
  const p = G.party;
  const members = p ? p.members : [{ id: myId, name: myName || 'You' }];
  const leader = p ? p.leaderId : myId;
  const iLead = leader === myId;
  // you stand in the middle, then the others in the order they came
  const line = [...members.filter((m) => m.id === myId), ...members.filter((m) => m.id !== myId)], mine = menuPrimary();
  const looks = line.map((m) => (m.id === myId ? { w: mine, sk: lookFor(mine) } : { w: PRIMARIES.includes(m.w) ? m.w : 'ar', sk: m.sk || 'default' }));
  showcase.set(looks);
  $('partySlots').innerHTML = [0, 1, 2].map((i) => {
    const m = line[i]; if (!m) return waitingFor(p, iLead) || MISSION ? '' : `<button class="slot" data-invite data-at="${i}"><div class="plus"></div><b>Invite a friend</b><span>Copies your link</span></button>`;
    const me = m.id === myId;
    return `<div class="tagn ${me ? 'you' : ''}" data-at="${i}"><b>${esc(m.name)}</b><span>${m.away ? 'On the way' : fighterFor(looks[i].w, looks[i].sk).name}${p && members.length > 1 && m.id === leader ? ', leader' : ''}</span>${iLead && !me ? `<button class="btn link kick" data-kick="${esc(m.id)}">Remove</button>` : ''}</div>`;
  }).join('');
  placeParty(); renderMissions();
  $('partySlots').querySelectorAll('[data-invite]').forEach((el) => {
    el.onclick = () => { A.initAudio(); A.playUi(); if (G.party) copyPartyLink(); else { G.wantCopy = true; send({ t: 'partyCreate' }); } };
  });
  $('partySlots').querySelectorAll('[data-kick]').forEach((el) => { el.onclick = () => send({ t: 'partyKick', id: el.dataset.kick }); });
  if (!p) $('partyLink').classList.add('hidden');
  $('partyUrl').textContent = partyLink().replace(/^https?:\/\//, '');
  $('btnLeaveParty').classList.toggle('hidden', !p || members.length < 2);
  const waiting = p && !iLead;
  renderMaps(waiting);
  const n = members.length, friends = n > 1 ? `You and ${n - 1} friend${n > 2 ? 's' : ''} against other players` : settings.mode === 'ffa' ? 'Everyone for themselves' : 'Two teams, first to 60 kills';
  if (mapLost) { /* the button says Reload */ } else if (!G.mapReady) playSays(Math.round(share * 100) + '%', 'Loading the map', true);
  else if (waiting) playSays('Wait', 'Your party leader starts the match', true);
  else if (MISSION) playSays('Play mission', 'Kill the Iron Commander. You go alone');
  else playSays('Play', settings.mode === 'ffa' && n > 1 ? `You and ${n - 1} friend${n > 2 ? 's' : ''}, everyone for themselves` : friends);
  if (G.wantCopy && p) { G.wantCopy = false; copyPartyLink(); }
}
$('btnCopyParty').onclick = copyPartyLink;
$('btnLeaveParty').onclick = () => send({ t: 'partyLeave' });
renderFighterList(); showView('lobby');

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
// graphics level: in Settings and in the pause menu; takes effect at once, or as soon as its shaders are built (chooseLevel)
const GFX_NOTE = { low: 'Softer picture, best frame rate. For laptops.', medium: 'Balanced.', high: 'Full resolution, smooth edges, sharper ground, finer shadows. For a good graphics card.', ultra: 'High plus reflections, contact shadows and glow. For a strong gaming card.' };
const gfxNote = () => gettingReady !== null ? `Getting ${settings.gfx[0].toUpperCase() + settings.gfx.slice(1)} ready… ${gettingReady}%. You can keep playing, it switches by itself.` : GFX_NOTE[settings.gfx];
function showGraphics() {
  document.querySelectorAll('[data-gfx]').forEach((b) => { const on = b.dataset.gfx === settings.gfx; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  document.querySelectorAll('.gfx-note').forEach((n) => { n.textContent = gfxNote(); });
}
// The resolution this computer settled on is kept, and the next visit starts with it: changing the canvas in the middle of
// a match makes the browser wait for the card (about 0.1 s). Choosing a level again starts afresh; each visit may try full resolution once more (the laptop was perhaps only hot).
function keepQuality() { try { localStorage.setItem('fl_quality', JSON.stringify({ level: graphics.level, quality })); } catch { /* storage off: it is found again each time */ } }
try {
  const kept = JSON.parse(localStorage.getItem('fl_quality'));
  if (kept?.level === graphics.level && kept.quality >= LEVELS[graphics.level].floor && kept.quality < 1) { quality = kept.quality; resize(); }
} catch { /* nothing kept, or not readable */ }
document.querySelectorAll('[data-gfx]').forEach((b) => { b.onclick = () => {
  settings.gfx = b.dataset.gfx; saveSettings(); chooseLevel(settings.gfx);
  showGraphics(); A.initAudio(); A.playUi();
}; });
showGraphics();
$('toggleAds').checked = settings.toggleAds;
$('toggleAds').onchange = (e) => { settings.toggleAds = e.target.checked; saveSettings(); };

// auth modal
// what the server answers; without one an error to show, like any it sends
async function ask(url, body) {
  try { return await fetch(url, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json()); }
  catch { return { error: 'The server is not answering. Try again.' }; }
}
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
    const r = await ask('/api/check-name?name=' + encodeURIComponent(name));
    $('nameCheck').textContent = r.ok ? 'Available' : r.error;
    $('nameCheck').style.color = r.ok ? 'var(--positive)' : 'var(--negative)';
  }, 300);
};
$('authPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('authSubmit').click(); });
$('authSubmit').onclick = async () => {
  const body = { name: $('authName').value.trim(), password: $('authPass').value, proof: localStorage.getItem('fl_proof') };
  const r = await ask('/api/' + (authTab === 'register' ? 'register' : 'login'), body);
  if (r.error) { $('authError').textContent = r.error; return; }
  localStorage.setItem('fl_token', r.token); localStorage.removeItem('fl_proof'); // (the account has it now)
  $('auth').classList.add('hidden'); $('authPass').value = '';
  ws.close(); // reconnect with the new identity
};
$('btnLogout').onclick = async () => {
  const token = localStorage.getItem('fl_token');
  await ask('/api/logout', { token });
  localStorage.removeItem('fl_token');
  ws.close();
};

// ---------------- helpers ----------------
function fmtTime(s) { return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function angDiff(a, b) { const d = a - b; return Math.atan2(Math.sin(d), Math.cos(d)); }
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function dirFromYaw(yaw) { return new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)); }
function panFor(p) {
  const right = new THREE.Vector3(Math.cos(G.yaw), 0, -Math.sin(G.yaw));
  const d = p.clone().sub(camera.position); d.y = 0;
  const len = d.length(); if (len < 0.5) return 0;
  return right.dot(d.divideScalar(len)) * 0.8;
}

// Everybody and everything that can turn up in a match, stood before the lobby's camera while the shaders are built and
// drawn once (never seen). Otherwise the first frame after Play builds them all at once and freezes.
// every fighter with every gun a bot can carry, as seen in third person, and each of those guns, dressed for a level
function* everybody(L) {
  // in every kind of camo (bots wear them; skins of one pattern share a shader)
  for (const w of PRIMARIES) {
    const first = FIGHTERS[w].id, second = SECOND[first]?.id, kinds = new Map([...SKINS[first], ...Object.keys(REWARDS)].map((k) => [CAMOS[k]?.pattern || 'none', k]));
    for (const [who, skin] of [...[...kinds.values()].map((k) => [first, k]), ...(second ? [[second, 'default']] : [])]) { const m = makePlayer(playerColor('A', 'warm'), who, skin); if (MISSION && w === 'lmg' && skin === 'iron') rankBoards(m); setBand(m, skin === 'default' ? 'friend' : 'enemy'); setPlayerGun(m, w); /* and the hands on it */ fitFighter(m, L); yield m; }
  }
  // each third-person gun on its own (a character only holds one gun at a time)
  for (const g of Object.keys(WEAPONS)) for (const skin of ['default', 'woodland', 'digital', 'tiger']) {
    const gun = makeTpGun(g) || makeGun(g).group; if (skin !== 'default') applyGunSkin(gun, skin);
    fitFighter(gun, L); yield gun;
  }
  // a name over a head; grenades in flight (one is dressed like the map if the level changes just then)
  yield makeNameSprite('warm', '#ffffff');
  for (const o of [...Object.values(effects.nadeMats).map((mat) => new THREE.Mesh(effects.nadeGeo, mat)), weaponModel('grenade')]) if (o) yield o;
  const flying = weaponModel('grenade'); if (flying) { dressFor(flying, L.pbr === 2); yield flying; }
}
async function wholeCast(temp) {
  if (G.inGame) return; // a match already started: nothing to gain
  const ahead = camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(6).add(camera.position);
  const at = (o) => { o.position.copy(ahead); scene.add(o); temp.push(o); };
  for (const o of everybody(LEVELS[graphics.level])) { at(o); await breathe(); }
  // one bullet, hole and burst of everything, so their pictures are on the card too
  for (const h of Object.values(effects.holes)) { h.setMatrixAt(0, new THREE.Matrix4().makeTranslation(ahead)); h.count = 1; h.instanceMatrix.needsUpdate = true; }
  effects.muzzle(ahead, new THREE.Vector3(0, 0, -1)); effects.fx.update(.001);
}
// first-person arms and gun for every weapon, so neither Play nor taking a gun in hand has to build them:
// each in the skin the player has chosen for it; the pistol goes with every one of those
async function readyArms(after) { // after: something to wait for before they are drawn
  if (!fpsArmsReady() || G.inGame) return; // (never touch the viewmodel of a match that is already running)
  vmScene.environment = scene.environment;
  const wanted = new Map(PRIMARIES.flatMap((g) => [[g, skinFor(g)], ['pistol', skinFor(g)]]).map((w) => [w.join(':'), w]));
  const holders = [];
  for (const [g, skin] of wanted.values()) { const fv = armsFor(g, skin); if (fv && !fv.drawn) { fv.holder.visible = false; vmScene.add(fv.holder); holders.push(fv); } } // hidden: a match may begin while they compile
  if (!holders.length) return;
  try {
    await renderer.compileAsync(vmScene, vmCamera); await after;
    if (!G.inGame) {
      gunFx.brass.visible = true; gunFx.fx.add(0, 0, -1, { cell: 0, size: .01, life: .01 }); gunFx.fx.update(0);
      for (const fv of holders) { fv.holder.visible = true; vmScene.add(fv.holder); }
      drawOnce(vmScene, vmCamera, null); for (const fv of holders) fv.drawn = true;
    }
  } finally { for (const fv of holders) { fv.holder.visible = true; if (fv.holder.parent === vmScene) vmScene.remove(fv.holder); } } // (a match that began meanwhile may hold one)
}
// Everything there is (or: only), also what is hidden, behind the camera or down in the metro, a few meshes at a time: the
// card gets every picture and finishes every shader now, not when the player first turns towards it, and the lobby stays alive.
async function drawBit(sc, cam, target, only = sc.children) {
  const all = []; sc.traverse((o) => { if (!o.isLight && !o.isBone) all.push(o); });
  const mine = []; for (const top of only) top.traverse((o) => { if (o.isMesh || o.isSprite || o.isPoints || o.isLine) mine.push(o); });
  for (let i = 0, n = 12; i < mine.length && !G.inGame;) {
    const t = performance.now(), now = new Set(mine.slice(i, i + n)); for (const o of [...now]) for (let q = o.parent; q; q = q.parent) now.add(q);
    const back = all.map((o) => [o, o.visible, o.frustumCulled]);
    for (const o of all) { o.visible = now.has(o); o.frustumCulled = false; }
    renderer.shadowMap.needsUpdate = true; drawOnce(sc, cam, target);
    for (const [o, v, f] of back) { o.visible = v; o.frustumCulled = f; }
    i += n; n = Math.min(120, Math.max(8, Math.round(n * Math.min(3, 120 / (performance.now() - t))))); // about 120 ms at a time
    await breathe();
  }
}
// draws one pixel of the screen (the next frame paints over it): puts textures and geometry on the card
function drawOnce(sc, cam, target) {
  renderer.setRenderTarget(target); renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(true);
  renderer.render(sc, cam);
  renderer.setScissorTest(false); renderer.setRenderTarget(null);
}
// swap in the real weapon models and rigged characters once they arrive
arms.then(() => {
  if (G.inGame && G.alive) buildViewmodel();
  for (const r of G.remotes.values()) r.model.userData.gunId = null; // characters take the same guns
});
Promise.all([grenade, people]).then(() => {
  for (const r of G.remotes.values()) { r.fighter = null; r.name = null; refreshRemoteTag(r); }
  if (G.inGame && G.alive) buildViewmodel(); // switch to the character's own arms
});
Promise.allSettled([arms, people]).then(() => showcase.refresh(true)); // the other fighters can be chosen now
document.title = GAME_NAME;
window.__game = G; // debugging aid (read-only use)
window.__vm = () => vm;
window.__programs = () => renderer.info.programs; window.__scene = scene; // debugging aid (level checks)
window.__hurt = hurt; // debugging aids (tools/mapv2/bench_match.mjs)
window.__gun = chooseLoadout; window.__pistol = () => switchTo('pistol'); window.__hands = () => ({ weapon: G.weapon, skin: skinFor(G.primary), held: vmRoot.children.map((o) => o.visible), loose: vmScene.children.filter((o) => o !== vmRoot && [...fpsCache.values()].some((v) => v.holder === o)).length, ready: [...fpsCache].map(([k, v]) => k + (v.drawn ? '' : ' (not drawn)')) }); window.__shoot = tryFire;
window.__effects = effects; window.__breaks = () => breaks; // debugging aid (effects checks)
connect();
frame();

