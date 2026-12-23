// What cannot be seen from where the camera stands is not sent to the graphics card. three.js leaves out what lies beside
// or behind the camera; this leaves out what stands behind something solid. It is worked out, not guessed, so nothing
// pops in: a piece is left out only if its whole bounding box is hidden.
//  - From below street level the yard shows only through the two stairwells, from the platform only through their doorways.
//  - Above it, whatever lies wholly behind one solid block (COVER) is hidden: a sight line to every corner of its box
//    goes through that block, and so does every line between them.
import * as THREE from 'three';
import { MAP_BOXES } from '/shared/map.js';
import { LEVELS, graphics } from './perf.js';
import { breathe } from './later.js';

const OPEN = [-1, 1].map((s) => ({ s, x: [3.6, 8.4], z: s < 0 ? [-32.9, -20.6] : [20.6, 32.9] })); // the stairwells at street level (4..8, 21..32.5), a little wider
const DOOR = { x: [3.6, 8.4], y: [-5.4, -1.5], z: 21.8 }; // from the platform into a stairwell, under the beam

const eye = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
// the planes through the eye and the four edges of an opening, facing in
function funnel(corners, middle) {
  return corners.map((c, i) => { a.subVectors(c, eye); b.subVectors(corners[(i + 1) % 4], eye); n.crossVectors(a, b); if (n.dot(b.subVectors(middle, eye)) < 0) n.negate(); return n.clone(); });
}
const outside = (k, planes) => planes.some((p) => p.x * ((p.x > 0 ? k[3] : k[0]) - eye.x) + p.y * ((p.y > 0 ? k[4] : k[1]) - eye.y) + p.z * ((p.z > 0 ? k[5] : k[2]) - eye.z) < 0);

// does the line from the eye to (x, y, z) go through the block?
function through(c, x, y, z) {
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 3; i++) {
    const o = i === 0 ? eye.x : i === 1 ? eye.y : eye.z, d = (i === 0 ? x : i === 1 ? y : z) - o;
    if (Math.abs(d) < 1e-6) { if (o < c[i] || o > c[i + 3]) return false; continue; }
    let p = (c[i] - o) / d, q = (c[i + 3] - o) / d; if (p > q) { const s = p; p = q; q = s; }
    if (p > t0) t0 = p; if (q < t1) t1 = q; if (t0 >= t1) return false;
  }
  return true;
}
// (a piece that reaches into the wall may show on this side of it: not hidden)
const hides = (c, k) => { if (k[0] < c[3] && k[3] > c[0] && k[2] < c[5] && k[5] > c[2]) return false; for (let i = 0; i < 8; i++) if (!through(c, k[i & 1 ? 3 : 0], k[i & 2 ? 4 : 1], k[i & 4 ? 5 : 2])) return false; return true; };

// Drums, lamps, bins and rubble are drawn as one set each for the whole map (few draw calls), so one of them in view used
// to send them all. Now each set starts with those in view (in their old order: overlapping dirt keeps its layers), and
// only that many are drawn. Worked out again when the camera has turned 11 degrees or moved half a metre; the margins
// cover what lies between. A crumb of rubble is left out further off than LEVELS.pieces times its own radius.
const TURN = .2, STEP = .5;
function instances(o) {
  const n = o.count, mat = o.instanceMatrix.array.slice(), col = o.instanceColor?.array.slice(), at = new Float32Array(n * 4), m = new THREE.Matrix4();
  o.geometry.computeBoundingSphere(); const { center, radius } = o.geometry.boundingSphere, c = new THREE.Vector3();
  for (let i = 0; i < n; i++) { m.fromArray(mat, i * 16).premultiply(o.matrixWorld); c.copy(center).applyMatrix4(m); at.set([c.x, c.y, c.z, radius * m.getMaxScaleOnAxis() + .05], i * 4); }
  o.computeBoundingSphere(); o.computeBoundingBox(); // of the whole set, before any is left out
  let near = n; o.onBeforeShadow = () => { near = o.count; o.count = n; }; o.onAfterShadow = () => { o.count = near; };
  return { o, n, mat, col, at, crumbs: /^decay_(rubble_|dirt_clods)/.test(o.name), was: new Uint8Array(n).fill(1), now: new Uint8Array(n) };
}
function sortOut(q, dir, half, ways, pieces) {
  const { o, n, at, now, was } = q, k = [0, 0, 0, 0, 0, 0], step = ways ? 0 : STEP; let same = true, seen = 0;
  for (let i = 0; i < n; i++) {
    const j = i * 4, x = at[j] - eye.x, y = at[j + 1] - eye.y, z = at[j + 2] - eye.z, r = at[j + 3], d = Math.hypot(x, y, z), R = r + step;
    let v = d < R * 1.05 || Math.acos(Math.max(-1, Math.min(1, (x * dir.x + y * dir.y + z * dir.z) / d))) < half + Math.asin(Math.min(1, R / d));
    if (v && q.crumbs && d > (r - .05) * pieces + 1) v = false;
    if (v && ways && at[j + 1] + r > -.6) { for (let a = 0; a < 3; a++) { k[a] = at[j + a] - r; k[a + 3] = at[j + a] + r; } if (k[1] > -.6) v = !ways.every((w) => outside(k, w)); }
    now[i] = v ? 1 : 0; seen += now[i]; if (now[i] !== was[i]) same = false;
  }
  if (same) return;
  let a = 0, b = seen; const M = o.instanceMatrix.array, C = o.instanceColor?.array;
  for (let i = 0; i < n; i++) { const t = now[i] ? a++ : b++; for (let e = 0; e < 16; e++) M[t * 16 + e] = q.mat[i * 16 + e]; if (q.col) for (let e = 0; e < 3; e++) C[t * 3 + e] = q.col[i * 3 + e]; }
  o.count = seen; o.instanceMatrix.needsUpdate = true; if (q.col) o.instanceColor.needsUpdate = true; was.set(now);
}

// The city round the yard is one mesh for each material, all the way round. Its triangles are put in order round the
// compass, twice over, so whatever part of the circle is in view is one stretch of them. Some house fronts lie exactly on
// each other and the last one drawn is seen, so their order must never change: the circle is cut where no wall crosses
// the cut (a street), and a gap of less than 45 degrees is drawn along with the rest.
const PARTS = 32;
function round(o) {
  const g = o.geometry, I = g.index.array, N = I.length / 3, P = g.attributes.position, v = new THREE.Vector3(), part = new Uint8Array(N), size = new Uint32Array(PARTS), W = new Float32Array(P.count * 3), at = new Uint8Array(P.count);
  const slice = (x, z) => Math.min(PARTS - 1, Math.floor((Math.atan2(z, x) / (2 * Math.PI) + .5) * PARTS)), crossed = new Array(PARTS).fill(0);
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).toArray(W, i * 3); at[i] = slice(v.x, v.z); }
  const edge = (p, q) => { let w = (q - p + PARTS) % PARTS, u = p; if (w > PARTS / 2) { w = PARTS - w; u = q; } for (let k = 1; k <= w; k++) crossed[(u + k) % PARTS]++; };
  for (let t = 0; t < N; t++) {
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2], A = at[a], B = at[b], C = at[c];
    if (A === B && B === C) { part[t] = A; continue; }
    part[t] = slice(W[a * 3] + W[b * 3] + W[c * 3], W[a * 3 + 2] + W[b * 3 + 2] + W[c * 3 + 2]); edge(A, B); edge(B, C); edge(C, A);
  }
  const cut = crossed.indexOf(Math.min(...crossed)), K = new Float64Array(PARTS * 6).map((_, i) => (i % 6 < 3 ? Infinity : -Infinity));
  for (let t = 0; t < N; t++) {
    const s = part[t] = (part[t] - cut + PARTS) % PARTS; size[s]++;
    for (let e = 0; e < 9; e++) { const x = W[I[t * 3 + (e / 3 | 0)] * 3 + e % 3], k = s * 6 + e % 3; if (x < K[k]) K[k] = x; if (x > K[k + 3]) K[k + 3] = x; }
  }
  const keys = Array.from({ length: PARTS }, (_, s) => [...K.subarray(s * 6, s * 6 + 6)].map((x, i) => x + (i < 3 ? -.05 : .05)));
  const from = [0]; for (let s = 0; s < PARTS * 2; s++) from.push(from[s] + size[s % PARTS] * 3);
  const put = from.slice(0, PARTS), out = new I.constructor(N * 6);
  for (let t = 0; t < N; t++) for (let e = 0; e < 3; e++) { const to = put[part[t]]++; out[to] = out[to + N * 3] = I[t * 3 + e]; }
  g.setIndex(new THREE.BufferAttribute(out, 1)); g.setDrawRange(0, N * 3);
  return { o, g, from, crossed: crossed[cut], all: N * 3, keys, boxes: keys.map((k) => (k[0] > k[3] ? null : new THREE.Box3(new THREE.Vector3(k[0], k[1], k[2]), new THREE.Vector3(k[3], k[4], k[5])))) };
}
function stretch(q, frustum, ways) { // false: none of it can be seen
  const on = q.boxes.map((b, s) => !!b && frustum.intersectsBox(b) && !(ways && q.keys[s][1] > -.6 && ways.every((w) => outside(q.keys[s], w))));
  if (!on.includes(true)) return false;
  let gap = 0, end = 0, run = 0; for (let s = 0; s < PARTS * 2; s++) { run = on[s % PARTS] ? 0 : run + 1; if (run > gap && run <= PARTS) { gap = run; end = s; } }
  if (gap < 4) gap = 0;
  let a = gap ? (end + 1) % PARTS : 0; if (q.crossed && a + PARTS - gap > PARTS) a = gap = 0; // (walls over the cut: never across it)
  q.g.setDrawRange(q.from[a], q.from[a + PARTS - gap] - q.from[a]); return true;
}

export async function unseen(scene, cover = COVER) {
  const list = [], sets = [], rings = [], box = new THREE.Box3(), used = new Map(), size = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => { if (o.isMesh) used.set(o.geometry, (used.get(o.geometry) || 0) + 1); });
  const all = []; scene.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && o.frustumCulled && !o.children.length && o.geometry.attributes.position) all.push(o); });
  for (const o of all) {
    await breathe(); // about a second of work in all: in small bites
    if (o.isInstancedMesh && o.count > 1) { sets.push(instances(o)); continue; }
    o.geometry.computeBoundingBox(); box.copy(o.geometry.boundingBox);
    if (o.isInstancedMesh) { const m = new THREE.Matrix4(); o.getMatrixAt(0, m); box.applyMatrix4(m); }
    box.applyMatrix4(o.matrixWorld).expandByScalar(.05); // (leaves and cloth move a little)
    const k = [...box.min.toArray(), ...box.max.toArray()]; if (!k.every(Number.isFinite)) continue;
    box.getSize(size);
    if (!o.isInstancedMesh && !Array.isArray(o.material) && !o.material.transparent && o.geometry.index?.count > 1500 && size.x > 60 && size.z > 60 && size.x < 300 && used.get(o.geometry) === 1) rings.push(round(o));
    else list.push({ o, k, hidden: false });
  }
  const last = new THREE.Vector3(1e9, 0, 0), from = new THREE.Vector3(1e9, 0, 0), was = new THREE.Vector3(), dir = new THREE.Vector3(), off = [], frustum = new THREE.Frustum(), pv = new THREE.Matrix4();
  let ways = null, half = 0, level = null;
  function look() {
    ways = null;
    if (eye.y < -.1) { // below the street
      ways = OPEN.map(({ s, x, z }) => {
        const P = (X, Y, Z) => new THREE.Vector3(X, Y, Z), y = -.06;
        const planes = funnel([P(x[0], y, z[0]), P(x[1], y, z[0]), P(x[1], y, z[1]), P(x[0], y, z[1])], P(6, y, (z[0] + z[1]) / 2));
        if (eye.z * s < DOOR.z - .3) { const Z = DOOR.z * s, [X0, X1] = DOOR.x, [Y0, Y1] = DOOR.y; planes.push(...funnel([P(X0, Y0, Z), P(X1, Y0, Z), P(X1, Y1, Z), P(X0, Y1, Z)], P(6, (Y0 + Y1) / 2, Z))); }
        return planes;
      });
      for (const q of list) q.hidden = q.k[1] > -.6 && ways.every((w) => outside(q.k, w));
      return;
    }
    // the blocks that take up most of the view
    const near = cover.map((c) => {
      const d = Math.hypot(Math.max(c[0] - eye.x, 0, eye.x - c[3]), Math.max(c[1] - eye.y, 0, eye.y - c[4]), Math.max(c[2] - eye.z, 0, eye.z - c[5]));
      return [Math.max(c[3] - c[0], c[5] - c[2]) * (c[4] - c[1]) / (d * d + .01), c, d];
    }).filter((q) => q[2] > .02).sort((p, q) => q[0] - p[0]).slice(0, 16).map((q) => q[1]);
    for (const q of list) q.hidden = near.some((c) => hides(c, q.k));
  }
  const drop = (o) => { if (o.visible) { o.visible = false; off.push(o); } };
  return {
    list, sets, rings,
    // before the picture is drawn, and after it (everything else, such as the sun's shadows, needs the pieces back);
    // shadows: the sun's shadow map is drawn anew with this picture, which takes every piece
    hide(camera, shadows) {
      camera.updateMatrixWorld(); eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(dir);
      const moved = last.distanceToSquared(eye) > 1e-6; if (moved) { last.copy(eye); look(); }
      const t = Math.tan(camera.fov * Math.PI / 360) / camera.zoom, h = Math.atan(t * Math.hypot(1, camera.aspect));
      if ((ways && moved) || from.distanceToSquared(eye) > STEP * STEP || dir.dot(was) < Math.cos(TURN) || h > half || level !== graphics.level) {
        from.copy(eye); was.copy(dir); half = h + .03; level = graphics.level;
        for (const q of sets) sortOut(q, dir, half + TURN + .03, ways, LEVELS[level].pieces);
      }
      if (shadows) return;
      frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const q of list) if (q.hidden) drop(q.o);
      for (const q of sets) if (!q.o.count) drop(q.o);
      for (const q of rings) if (!stretch(q, frustum, ways)) drop(q.o);
    },
    show() { for (const o of off) o.visible = true; off.length = 0; for (const q of rings) q.g.setDrawRange(0, q.all); },
  };
}

// Only walls that are solid as drawn, not just as collision, without their broken upper edge and their ends. Each was looked
// at squarely from both sides: not one pixel lets light through (the factory's other walls have windows or cracks,
// containers are open at both ends, one sees under trucks). Middle of each, x and z:
const SOLID = [[-31, -24.8], [-30.2, -24.5], [-17.9, -20.2], [-14.9, -24.5], [-12.3, -20.5], [-7.2, -18.7], [-12, -13.1], [-2.7, -13.1], [-6.2, 14.2], [-15.5, 14.4], [-11, 19.4], [19.1, 0], [21, -16.9], [31, -16.9], [32.9, 0], [31, 16.9], [21, 16.9]];
export const COVER = MAP_BOXES.filter((c) => c[4] - c[1] > 6 && c[1] > -.1 && SOLID.some(([x, z]) => Math.abs((c[0] + c[3]) / 2 - x) < .1 && Math.abs((c[2] + c[5]) / 2 - z) < .1))
  .map((c) => { const s = (i) => (c[i + 3] - c[i] > 2 ? .6 : (c[i + 3] - c[i]) / 4); return [c[0] + s(0), c[1], c[2] + s(2), c[3] - s(0), c[4] - 1.6, c[5] - s(2), c[6]]; });
