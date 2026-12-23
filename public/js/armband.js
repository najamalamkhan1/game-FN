// Cloth armbands on both upper arms, so friend and enemy are told apart under any camo: blue on the player's own
// team, red on the enemy's (the colours of the name tags). None in a match without teams.
// Each band is cut out of the outfit's own sleeve and lifted off it a little, with the sleeve's own bone weights:
// it fits every fighter, bends with the arm and never sinks into it. One draw per fighter.
import * as THREE from 'three';

const FROM = 0.34, TO = 0.72, LIFT = 0.028; // along the upper arm (0 shoulder, 1 elbow); thickness as a share of its length
const cache = new Map(); // outfit geometry -> band geometry (null: no arms found)

function cut(mesh) {
  const g = mesh.geometry, { position, normal, skinIndex, skinWeight } = g.attributes, bones = mesh.skeleton.bones, index = g.index;
  const unbind = mesh.bindMatrix.clone().invert(), at = (name) => { const i = bones.findIndex((b) => b.name === name);
    return i < 0 ? null : new THREE.Vector3().applyMatrix4(mesh.skeleton.boneInverses[i].clone().invert()).applyMatrix4(unbind); };
  const P = [], N = [], U = [], I = [], W = [];
  for (const side of ['Left', 'Right']) {
    const a = at(side + 'Arm'), b = at(side + 'ForeArm'); if (!a || !b) return null;
    const axis = b.clone().sub(a), len = axis.length(); axis.divideScalar(len);
    const u = new THREE.Vector3(0, 0, 1).cross(axis).normalize(), v = axis.clone().cross(u);
    const mine = new Set(bones.flatMap((q, i) => (new RegExp(`^${side}(Arm|ForeArm)$`).test(q.name) ? [i] : [])));
    const seen = new Map();
    const vert = (i) => { // a corner of the sleeve: place, normal, how far down the arm, whose bones
      if (seen.has(i)) return seen.get(i);
      let w = 0; for (let k = 0; k < 4; k++) if (mine.has(skinIndex.getComponent(i, k))) w += skinWeight.getComponent(i, k);
      const p = new THREE.Vector3().fromBufferAttribute(position, i), o = w < 0.6 ? null : { p, n: new THREE.Vector3().fromBufferAttribute(normal, i).normalize(), t: p.clone().sub(a).dot(axis) / len, i };
      seen.set(i, o); return o;
    };
    const mix = (x, y, t) => { const k = (t - x.t) / (y.t - x.t); return { p: x.p.clone().lerp(y.p, k), n: x.n.clone().lerp(y.n, k).normalize(), t, i: k < 0.5 ? x.i : y.i }; };
    const clip = (poly, t, keep) => { const out = []; poly.forEach((x, j) => { const y = poly[(j + 1) % poly.length], xi = keep(x.t), yi = keep(y.t); if (xi) out.push(x); if (xi !== yi) out.push(mix(x, y, t)); }); return out; };
    const put = (x, lift, turn, n = x.n) => {
      const p = x.p.clone().addScaledVector(x.n, lift * len); P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); U.push(turn, (x.t - FROM) / (TO - FROM));
      for (let k = 0; k < 4; k++) { I.push(skinIndex.getComponent(x.i, k)); W.push(skinWeight.getComponent(x.i, k)); }
    };
    for (let f = 0; f < index.count; f += 3) {
      const tri = [0, 1, 2].map((k) => vert(index.getX(f + k))); if (tri.includes(null)) continue;
      let poly = clip(tri, FROM, (t) => t >= FROM); poly = clip(poly, TO, (t) => t <= TO); if (poly.length < 3) continue;
      const turn = poly.map((x) => { const d = x.p.clone().sub(a); return Math.atan2(d.dot(v), d.dot(u)) / (2 * Math.PI); });
      if (Math.max(...turn) - Math.min(...turn) > 0.5) turn.forEach((q, k) => { if (q < 0) turn[k] += 1; }); // across the seam
      for (let k = 1; k + 1 < poly.length; k++) for (const j of [0, k, k + 1]) put(poly[j], LIFT, turn[j]);
      poly.forEach((x, j) => { // the hem: closes the gap between band and sleeve
        const m = (j + 1) % poly.length, y = poly[m]; for (const [t, s] of [[FROM, -1], [TO, 1]]) if (Math.abs(x.t - t) < 1e-6 && Math.abs(y.t - t) < 1e-6) {
          const n = axis.clone().multiplyScalar(s); put(x, LIFT, turn[j], n); put(x, -LIFT, turn[j], n); put(y, -LIFT, turn[m], n); put(x, LIFT, turn[j], n); put(y, -LIFT, turn[m], n); put(y, LIFT, turn[m], n); }
      });
    }
  }
  if (!P.length) return null;
  const out = new THREE.BufferGeometry(), f = (l, n) => new THREE.Float32BufferAttribute(l, n);
  out.setAttribute('position', f(P, 3)); out.setAttribute('normal', f(N, 3)); out.setAttribute('uv', f(U, 2)); out.setAttribute('skinWeight', f(W, 4));
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(I, 4));
  return out;
}

// woven cotton, two seams along each hem, a little faded and dirty: painted once, the colour comes from the material
let cloth = null;
function weave() {
  if (cloth) return cloth;
  const w = 256, h = 64, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }), d = x.createImageData(w, h);
  const soft = (i, j) => Math.sin(i * 0.049 + Math.sin(j * 0.11) * 1.7) * Math.sin(j * 0.13 + i * 0.0245 * 2) * 0.5 + 0.5;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let l = 208 + ((i >> 1) + (j >> 1)) % 2 * 14 + Math.random() * 16 - 95 * soft(i, j) * soft(i * 2 + 40, j + 9) - 26 * Math.max(0, Math.sin(i * 0.21 + Math.sin(j * 0.16) * 1.4)); // dirt, creases
    if (j < 2 || j >= h - 2) l *= 0.62; else if ((j === 7 || j === h - 8) && i % 6 < 4) l *= 0.66; else if (j < 8 || j >= h - 8) l *= 0.9; // hem and stitches
    d.data.set([l, l, l, 255], (j * w + i) * 4);
  }
  x.putImageData(d, 0, 0);
  cloth = new THREE.CanvasTexture(c); cloth.wrapS = THREE.RepeatWrapping; cloth.colorSpace = THREE.SRGBColorSpace; cloth.anisotropy = 2;
  return cloth;
}
const mats = {};
const COLORS = { friend: 0x2c5cb4, enemy: 0xb02a20 };
function bandMaterial(side) { // a trace of its own light, so the colour is still read in the shade
  return (mats[side] ??= new THREE.MeshStandardMaterial({ name: 'armband', color: COLORS[side], map: weave(), roughness: 0.9, metalness: 0, emissive: COLORS[side], emissiveIntensity: 0.12, emissiveMap: weave() }));
}

// The bands of one fighter, hidden until setBand gives them a side. `outfit`: the model as loaded (its own skeleton
// still tells where the arms are), `worn`: the copy that hangs on the animated bones.
export function addBands(outfit, worn) {
  const from = [], to = []; outfit.traverse((o) => { if (o.isSkinnedMesh) from.push(o); }); worn.traverse((o) => { if (o.isSkinnedMesh) to.push(o); });
  const bands = [];
  to.forEach((m, i) => {
    if (!cache.has(m.geometry)) cache.set(m.geometry, cut(from[i]));
    const g = cache.get(m.geometry); if (!g) return;
    const b = new THREE.SkinnedMesh(g, bandMaterial('friend')); b.name = 'armband'; b.position.copy(m.position); b.quaternion.copy(m.quaternion); b.scale.copy(m.scale);
    b.bind(m.skeleton, m.bindMatrix); b.frustumCulled = false; b.visible = false; m.parent.add(b); bands.push(b);
  });
  return bands;
}
// side: 'friend', 'enemy' or null (no teams). Call before the graphics level dresses the model (fitFighter).
export function setBand(model, side) {
  for (const b of model.userData.char?.bands || []) { b.visible = !!side; if (side) b.material = bandMaterial(side); }
}
