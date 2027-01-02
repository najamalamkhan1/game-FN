// The fighters of the menu, on a canvas of their own over a picture, so it never touches the game's scene. Two views:
//   lobby    you and your party stand in the map: the picture is /images/lobby/<map>.webp, taken in the game from the spot
//            WORLD.lobby describes, and this camera is that camera
//   fighters the chosen fighter, large, before a painted wall; drag to turn
import * as THREE from 'three';
import { makePlayer, setPlayerGun, posePlayer, TEAM_COLORS } from './models.js';
import { fighterReady } from './characterModels.js';
import { WORLD } from './maps.js';
import { gunReady } from './fpsArms.js';
import { packPictures } from './small_tex.js';
import { unpacked } from './picture_files.js';
import { fighterFor, camoFor } from '/shared/weapons.js';

// fov (up and down, of a 16:9 picture) and pitch of the picture's camera, 1.15 m above the ground; spots: metres to the
// right, metres away, turn. The first is yours.
const LOBBY = WORLD.lobby || { fov: 44, pitch: -.05, spots: [[0, 5, .35], [-1.75, 5.9, .55], [1.45, 5.9, -.2]] };
const EYE = 1.15;

export function createShowcase(canvas, onPlace = () => {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); packPictures(renderer);
  renderer.toneMapping = THREE.CustomToneMapping; // the map's (daylight.js), so they stand in the picture as in the game
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const sky = new THREE.HemisphereLight(0xcfe0f2, 0x5a5348, 2.1); scene.add(sky);
  const key = new THREE.DirectionalLight(0xfff0da, 3.3); key.position.set(-2.5, 4, 3); scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, .9); fill.position.set(2.5, 1.5, 4); scene.add(fill);
  const back = new THREE.DirectionalLight(0xcfe4ff, 1.4); back.position.set(3, 3, -3); scene.add(back);
  const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 50);
  // where they stand the ground is a little darker
  const spot = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 4, 64, 64, 62); r.addColorStop(0, 'rgba(8,12,16,.72)'); r.addColorStop(.5, 'rgba(8,12,16,.34)'); r.addColorStop(1, 'rgba(8,12,16,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }); })();
  const flat = new THREE.PlaneGeometry(1.7, 1.25);

  let squad = [{ w: 'ar', sk: 'default' }], view = 'lobby', yaw = .45, drag = null, active = true, last = performance.now();
  const stand = []; // per place: { key, model, shade }
  let shown; const first = new Promise((r) => { shown = r; });
  let calm = true; // while the map is being built this draws 15 pictures a second: the card is needed for that
  let turn = 0, settled = false;
  const nameOf = (m) => m.w + ':' + m.sk;
  function leave(i) { const s = stand[i]; if (s) { scene.remove(s.model, s.shade); stand[i] = null; } }
  // The stage stays empty until the real fighter and gun are in (settled: whatever there is, everything has loaded or
  // failed). Their shaders are built beside the page, not in the first picture; who stood there stays meanwhile.
  async function rebuild(all = false) {
    settled ||= all;
    const mine = ++turn;
    for (let i = squad.length; i < stand.length; i++) leave(i);
    for (let i = 0; i < squad.length; i++) {
      const who = squad[i]; if (stand[i]?.key === nameOf(who)) continue;
      if (!settled && !(fighterReady(fighterFor(who.w, who.sk).id) && gunReady(who.w))) { leave(i); continue; }
      const m = makePlayer(TEAM_COLORS.A, fighterFor(who.w, who.sk).id, camoFor(who.w, who.sk));
      setPlayerGun(m, who.w); WORLD.dressFighter?.(m); // (it shares its materials with the match, which adds this: once for all)
      await renderer.compileAsync(m, camera, scene).catch(() => {});
      const packAgain = await unpacked(m);
      if (mine !== turn) { packAgain(); return; } // another one was chosen meanwhile
      leave(i);
      const shade = new THREE.Mesh(flat, spot); shade.rotation.x = -Math.PI / 2; shade.renderOrder = -1;
      stand[i] = { key: nameOf(who), model: m, shade }; scene.add(m, shade); place();
      renderer.render(scene, camera); packAgain(); // (its pictures go to the card now)
      if (i === 0) { window.__fighterShown ||= Math.round(performance.now()); shown(); } // debugging aid
    }
  }
  function place() { // everybody to their place, the camera to the view's
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    camera.aspect = w / h;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize), lobby = view === 'lobby';
    if (lobby) { // as the picture is cut (object-fit: cover)
      camera.fov = 2 * Math.atan(Math.tan(LOBBY.fov * Math.PI / 360) * Math.min(1, 16 / 9 / camera.aspect)) * 180 / Math.PI;
      camera.position.set(0, EYE, 0); camera.rotation.set(LOBBY.pitch, 0, 0);
    } else { // 61.7 rem to the metre
      camera.fov = 2 * Math.atan(h / rem / 61.7 / 2 / 4.6) * 180 / Math.PI;
      camera.position.set((w / 2 - (82 + Math.max(0, w / rem - 192) * .4) * rem) / (61.7 * rem), 1.27, 4.6); camera.rotation.set(0, 0, 0);
    }
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    renderer.toneMappingExposure = lobby ? 1.0 : 1.3;
    stand.forEach((s, i) => {
      if (!s) return; const [x, d, t] = lobby ? LOBBY.spots[i] : [0, 0, yaw];
      s.model.visible = lobby || i === 0; s.shade.visible = lobby;
      s.model.position.set(x, 0, -d); s.model.rotation.y = Math.PI + t; s.shade.position.set(x, .012, -d);
    });
    if (lobby) { const at = (x, y, d) => { const v = new THREE.Vector3(x, y, -d).project(camera); return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]; };
      onPlace(LOBBY.spots.map(([x, d]) => { const [px, top] = at(x, 1.92, d), [, foot] = at(x, 0, d); return { x: px, top, foot }; })); }
  }
  canvas.addEventListener('pointerdown', (e) => { if (view !== 'lobby') { drag = e.clientX; canvas.setPointerCapture(e.pointerId); } });
  canvas.addEventListener('pointermove', (e) => { if (drag !== null) { yaw += (e.clientX - drag) * 0.01; drag = e.clientX; place(); } });
  canvas.addEventListener('pointerup', () => { drag = null; });
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    const r = Math.min(devicePixelRatio, 1.5, Math.sqrt(3.2e6 / (w * h)));
    if (canvas.width !== Math.floor(w * r) || canvas.height !== Math.floor(h * r)) { renderer.setPixelRatio(r); renderer.setSize(w, h, false); place(); }
  }
  function loop() {
    requestAnimationFrame(loop);
    const t = performance.now(); if (calm && t - last < 66) return;
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    if (!active) return;
    resize();
    for (const s of stand) if (s?.model.visible) posePlayer(s.model, { speed: 0, crouch: false, pitch: 0, dt, alive: true, ready: true }); // (the gun lowered: one sees the face)
    renderer.render(scene, camera);
  }
  window.__stage = renderer; // debugging aid
  loop();
  return {
    first, // resolves when your fighter stands on the stage
    set(all) { squad = all.slice(0, LOBBY.spots.length); rebuild(); },
    show(name) { view = name; yaw = .45; place(); },
    refresh: rebuild, // call when models arrive (true: all have)
    setActive(v) { active = v; },
    ready() { calm = false; },
  };
}
