// The ground of Dead Front and what lies on it: churned mud, the village's broken street, the base's slabs, shell holes, heaps of
// earth and rubble on their boxes, dead grass, bricks, wire. The ground is flat for everybody (shared/deadfront.js): nothing
// that is only drawn stands higher than 0.5 m.
import * as THREE from 'three';
import { HOUSES, MAP_BOXES, PLACES, WIDE } from '/shared/deadfront.js';
import { groundLayers, photo, photoDetail } from './photo_tex.js';
import { intoTheGrain, multiply, potholes } from './ground_marks.js';
import { growing, Pieces, quarter, sink, sower } from './pieces.js';
import { wear } from './port_wear.js';
import { materials } from './deadfront_build.js';

const SPAN = 200;
let seed = 41;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, range = (a, b) => a + (b - a) * rnd();
const h2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const lumps = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = (x - i) ** 2 * (3 - 2 * (x - i)), v = (y - j) ** 2 * (3 - 2 * (y - j)); return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v; };
const SOLID = MAP_BOXES.filter((b) => b[1] < 0.4 && b[4] > 0.15);
const blocked = (x, z, r) => SOLID.some((b) => x > b[0] - r && x < b[3] + r && z > b[2] - r && z < b[5] + r);
const indoors = (x, z, m = 0) => HOUSES.some(({ box: b, roof }) => roof && x > b[0] - m && x < b[2] + m && z > b[1] - m && z < b[3] + m) || (x > 40 && x < 66 && z > 34 && z < 50.4);
const inside = (x, z) => x > -98.8 && x < 98.8 && Math.abs(z) < WIDE - 0.2, STREET = [-42, -3.6, 26, 3.6];
const street = (x, z, m = 0) => x > STREET[0] - m && x < STREET[2] + m && z > STREET[1] - m && z < STREET[3] + m, base = (x) => x > 26.5;

// shell holes: [x, z, radius], none where something stands. In the field many, some in the village
const HOLES = []; for (let k = 0; k < 900 && HOLES.length < 62; k++) { const far = HOLES.length > 46, x = far ? range(-40, 22) : range(-86, -43), z = range(-57, 57), r = range(1, 2.7) * (far ? 0.75 : 1); if (!blocked(x, z, r * 1.25) && !indoors(x, z, r + 0.4) && !street(x, z, r) && !HOLES.some(([X, Z, R]) => Math.hypot(X - x, Z - z) < (R + r) * 0.95)) HOLES.push([x, z, r]); }

function footMap() { // red: how near something stands, there the mud is drifted up; green: water stands in the shell holes and ruts
  const N = 512, c = SPAN / N, R = 1.9, near = new Float32Array(N * N), wet = new Float32Array(N * N), at = (v) => (v + 0.5) * c - SPAN / 2, cell = (v) => Math.max(0, Math.min(N - 1, Math.floor((v + SPAN / 2) / c)));
  const round = (x0, z0, x1, z1, r, f) => { for (let j = cell(z0 - r); j <= cell(z1 + r); j++) for (let i = cell(x0 - r); i <= cell(x1 + r); i++) { const x = at(i), z = at(j), d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)); if (d < r) f(j * N + i, 1 - d / r); } };
  for (const b of SOLID) if (b[3] - b[0] > 1 || b[5] - b[2] > 1) round(b[0], b[2], b[3], b[5], R, (k, v) => { near[k] = 1 - (1 - near[k]) * (1 - v * (b[4] > 2 ? 1 : 0.8)); });
  for (const s of [STREET[1], STREET[3]]) round(STREET[0], s, STREET[2], s, 1.5, (k, v) => { near[k] = Math.max(near[k], v * 0.95); }); round(26.5, -4, 30, 4, 3, (k, v) => { near[k] = Math.max(near[k], v * 0.9); });
  HOLES.forEach(([x, z, r], i) => { if (i % 5 < 3) round(x, z, x, z, r * 0.72, (k, v) => { wet[k] = Math.max(wet[k], Math.min(1, v * 1.7)); }); });
  const d = new Uint8Array(N * N * 4); for (let k = 0; k < N * N; k++) { d[k * 4] = near[k] * 255; d[k * 4 + 1] = wet[k] * 255; d[k * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, N, N); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return { map: t, span: SPAN };
}

// mud: the photo at two sizes, so it is not seen to repeat; darker where it is wet, yellow-grey where last year's grass lies on it
function mud(mat, key, level) {
  const p = photo('brown_mud_rocks_01'), leaves = photo('dry_decay_leaves'), before = mat.onBeforeCompile, was = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => { before.call(mat, sh, r); sh.uniforms.mdMean = p.mean; sh.uniforms.mdLeaf = { value: leaves.map }; sh.uniforms.mdLeafM = leaves.mean;
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform vec3 mdMean, mdLeafM; uniform sampler2D mdLeaf;
float wh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), f.x), f.y); }
void main() {`).replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 wP = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz; vec2 q = wP.xz;
    vec3 two = texture2D(map, vMapUv * 0.27 + 0.37).rgb / max(mdMean, vec3(0.02)); float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), big = 0.6 * wn(q * 0.09 + 5.0) + 0.28 * wn(q * 0.31) + 0.12 * wn(q * 1.1);
    float lm = max(dot(mdMean, vec3(0.3, 0.59, 0.11)), 0.02), soft = 0.35 + 0.65 * smoothstep(0.35, 0.75, wn(q * 0.23 + 21.0)); // here stones, there smooth mud
    vec3 c = mix(vec3(l), diffuseColor.rgb, 0.7) * pow(max(l, 0.01) / lm, -0.62 * soft) * mix(vec3(1.0), clamp(two, 0.4, 1.5), 0.45) * (0.5 + 0.72 * big);
    vec3 dry = texture2D(mdLeaf, q * 0.45).rgb / max(mdLeafM, vec3(0.02)); float g = smoothstep(0.5, 0.66, big + 0.22 * (l * 6.0 - 0.5) * 0.5${level ? '' : ' + 0.1 * smoothstep(6.0, 6.6, wP.y)'});
    c = mix(c, vec3(0.135, 0.12, 0.072) * mix(vec3(1.0), dry, 0.6) * (0.7 + 0.6 * wn(q * 2.3)), g * 0.8);
    ${level ? '' : 'c *= 0.62 + 0.38 * smoothstep(0.0, 0.5, wP.y);'}
    diffuseColor.rgb = c; }`); };
  mat.customProgramCacheKey = () => was + '_mud_' + key; return mat;
}
let earthMat;
export function earth() { // the same mud on what stands: heaps, the bank
  if (earthMat) return earthMat; const p = photo('brown_mud_rocks_01').map; earthMat = new THREE.MeshStandardMaterial({ map: p, color: 0xd8c6a6, roughness: 1 }); earthMat.name = 'heap_earth'; earthMat.shadowSide = THREE.DoubleSide;
  return photoDetail(mud(earthMat, 'heap', false), 'brown_mud_rocks_01', { scale: 1 / 2.4, amount: 0, relief: 1.5 });
}

export function ground(root) {
  const foot = footMap(), files = new THREE.TextureLoader(), port = (n, colour) => { const t = files.load(`/models/port/${n}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (colour) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const sheet = (x0, z0, x1, z1, tile, mat, y = 0) => { const nx = Math.ceil((x1 - x0) / 34), nz = Math.ceil((z1 - z0) / 34); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const a = x0 + (x1 - x0) * i / nx, b = x0 + (x1 - x0) * (i + 1) / nx, c = z0 + (z1 - z0) * j / nz, d = z0 + (z1 - z0) * (j + 1) / nz;
    const g = new THREE.PlaneGeometry(b - a, d - c).rotateX(-Math.PI / 2).translate((a + b) / 2, y, (c + d) / 2), p = g.attributes.position, uv = g.attributes.uv; for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) / tile, p.getZ(k) / tile); const m = new THREE.Mesh(g, mat); m.name = mat.name; m.receiveShadow = true; root.add(m); } };
  const field = new THREE.MeshStandardMaterial({ map: photo('brown_mud_rocks_01').map, color: 0xd8c6a6, roughness: 1 }); field.name = 'v2_asphalt'; mud(field, 'field', true); photoDetail(field, 'brown_mud_rocks_01', { scale: 1 / 2.4, amount: 0, relief: 1.5 }); groundLayers(field, { edge: 400, patches: false, joints: false, foot });
  const slabs = new THREE.MeshStandardMaterial({ map: port('slabs', true), normalMap: port('slabs_nor'), color: 0x9a9a94, roughness: 0.95 }); slabs.name = 'v2_slabs'; groundLayers(slabs, { edge: 99, joints: false, foot });
  const road = new THREE.MeshStandardMaterial({ map: port('asphalt', true), normalMap: port('asphalt_nor'), color: 0xc9c2b4, roughness: 0.95 }); road.name = 'v2_asphalt'; groundLayers(road, { edge: 400, joints: false, foot });
  { const before = road.onBeforeCompile, was = road.customProgramCacheKey(); road.onBeforeCompile = (sh, r) => { before.call(road, sh, r); sh.fragmentShader = sh.fragmentShader.replace('    diffuseColor.rgb = c; }', `    { float e = ${STREET[3].toFixed(2)} - abs(p.y) - 1.15 * gln(p * .42 + 9.) - .3 * gln(p * 2.3) - .08 * gln(p * 9.); e = min(e, min(p.x + 42., 26.2 - p.x) - 2.4 * gln(p * .5)); if (e < 0. || gln(p * .23 + 60.) + .25 * gln(p * 1.9) > .93) discard; c *= .55 + .45 * smoothstep(0., .22, e); } // eaten away at its edges, whole pieces gone
    diffuseColor.rgb = c; }`); }; road.customProgramCacheKey = () => was + '_road'; }
  const outside = new THREE.MeshStandardMaterial({ color: 0x57503f, roughness: 1 }); outside.name = 'exterior_ground';
  sheet(-99.2, -WIDE, 26.5, WIDE, 2.4, field); sheet(26.5, -WIDE, 99, WIDE, 4, slabs); sheet(...STREET, 3.5, road, 0.014);
  const o = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2).translate(0, -0.06, 0), outside); root.add(o);
  // the helipad: white paint, worn by wheels and weather
  const paint = new THREE.MeshLambertMaterial({ color: 0xc9c5b8, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); paint.name = 'pad_paint';
  paint.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec2 vPd;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\n  vPd = (modelMatrix * vec4(transformed, 1.0)).xz;'); sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec2 vPd;
float wh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), f.x), f.y); }
void main() {`).replace('#include <map_fragment>', 'diffuseColor.a = smoothstep(0.34, 0.6, 0.5 * wn(vPd * 1.3) + 0.3 * wn(vPd * 6.0) + 0.3 * wn(vPd * 23.0)) * 0.85;'); }; paint.customProgramCacheKey = () => 'pad_paint';
  const [hx, hz] = PLACES.helipad, put = (g, x, z) => { const m = new THREE.Mesh(g.rotateX(-Math.PI / 2).translate(x, 0.012, z), paint); m.receiveShadow = true; m.renderOrder = 2; root.add(m); }; put(new THREE.RingGeometry(6.3, 6.95, 64), hx, hz); for (const x of [-1.6, 1.6]) put(new THREE.PlaneGeometry(0.75, 5.2), hx + x, hz); put(new THREE.PlaneGeometry(2.45, 0.75), hx, hz);
}

// a heap on its box: as high as the box inside it, falling away over half a metre round it
function heapOf([x0, , z0, x1, h, z1], rough, tile, skirt = 0.6) {
  const W = x1 - x0, D = z1 - z0, step = 0.3, nx = Math.ceil((W + 2 * skirt) / step), nz = Math.ceil((D + 2 * skirt) / step), pos = [], uv = [], idx = [], cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 - skirt + (W + 2 * skirt) * i / nx, z = z0 - skirt + (D + 2 * skirt) * j / nz, ex = Math.abs(x - cx) - W / 2, ez = Math.abs(z - cz) - D / 2, c = 0.35, d = Math.max(ex, ez) > -c ? Math.hypot(Math.max(0, ex + c), Math.max(0, ez + c)) - c : Math.max(ex, ez); // how far outside the box
    const t = Math.min(1, Math.max(0, (skirt - d) / (skirt + 0.32))), n = lumps(x * 1.3 + 7, z * 1.3) - 0.45, m = lumps(x * 4 + 3, z * 4) - 0.5; let y = (h + 0.05) * t * t * (3 - 2 * t) + (n * 0.3 + m * 0.16) * rough * t; if (i === 0 || j === 0 || i === nx || j === nz) y = -0.05; pos.push(x, y, z); uv.push(x / tile, z / tile); if (i && j) { const a = (j - 1) * (nx + 1) + i - 1, b = a + nx + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const heightOn = (g, x, z) => { const p = g.attributes.position; let best = 0, d = 1e9; for (let i = 0; i < p.count; i++) { const q = (p.getX(i) - x) ** 2 + (p.getZ(i) - z) ** 2; if (q < d) { d = q; best = p.getY(i); } } return best; };

export function lying(root) { // heaps, shell holes and everything small. Returns what far() (pieces.js) looks after
  const G = new THREE.Group(); G.name = 'deadfront_small'; root.add(G); const sow = sower(G, 32), { blades, rock } = growing(rnd), P = new Pieces(), M = { ...materials(), heap_earth: earth() }, C = (r, g, b) => new THREE.Color(r, g, b), files = new THREE.TextureLoader();
  M.debris = wear(new THREE.MeshStandardMaterial({ map: photo('concrete_debris').map, color: 0xa89c8e, roughness: 1 }), { stone: true, run: 0 }); M.debris.name = 'debris'; M.debris.shadowSide = THREE.DoubleSide;
  const stones = [], bricks = [], slabs = [], grass = [], tuft = (x, z, s, y = 0) => { if (inside(x, z) && !street(x, z, -0.6) && !base(x) && (y || !blocked(x, z, 0.02)) && !indoors(x, z, 0.05)) grass.push([x, y, z, s]); };
  const strew = (x, z, r, n, big, y = 0) => { for (let k = 0; k < n; k++) { const a = rnd() * 6.3, d = r * Math.sqrt(rnd()), X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; if (inside(X, Z) && !blocked(X, Z, 0.02)) (rnd() < 0.5 ? stones : bricks).push([X, y, Z, range(0.04, big)]); } };

  // ---------- heaps
  for (const b of MAP_BOXES) if (/^(mound|rubble)$/.test(b[6])) { const soil = b[6] === 'mound', g = heapOf(b, soil ? 0.75 : 1.1, soil ? 2.4 : 1.6), W = b[3] - b[0], D = b[5] - b[2]; P.put(soil ? 'heap_earth' : 'debris', g, (b[0] + b[3]) / 2, (b[2] + b[5]) / 2);
    const on = () => { const x = range(b[0] - 0.35, b[3] + 0.35), z = range(b[2] - 0.35, b[5] + 0.35); return [x, heightOn(g, x, z), z]; };
    if (soil) { for (let k = 0; k < W * D * 3; k++) { const [x, y, z] = on(); if (lumps(x * 0.8, z * 0.8) > 0.42) tuft(x, z, range(0.5, 0.95), y - 0.02); } for (let k = 0; k < W * D * 1.5; k++) { const [x, y, z] = on(); stones.push([x, y, z, range(0.04, 0.11)]); } }
    else { for (let k = 0; k < W * D * 26; k++) { const [x, y, z] = on(); (rnd() < 0.72 ? bricks : stones).push([x, y, z, range(0.09, 0.2), 1]); } for (let k = 0; k < 4; k++) { const [x, y, z] = on(); slabs.push([x, y + 0.02, z, range(0.35, 0.6)]); } for (let k = 0; k < 4; k++) { const [x, y, z] = on(), a = rnd() * 6.3, l = range(0.5, 1.1); P.beam(rnd() < 0.6 ? 'charred' : 'beam', [x - Math.cos(a) * l, y - 0.12, z - Math.sin(a) * l], [x + Math.cos(a) * l * 0.6, y + range(0.02, 0.14), z + Math.sin(a) * l * 0.6], 0.09, 0.07); }
      strew((b[0] + b[3]) / 2, (b[2] + b[5]) / 2, Math.max(W, D) * 0.8 + 0.6, 34, 0.13); } }

  // ---------- shell holes: a low wall of thrown-up earth round dark wet ground
  { const n = 30, prof = [[0.3, 0.004], [0.62, 0.012], [0.78, 0.11], [0.9, 0.2], [1.02, 0.17], [1.2, 0.07], [1.5, -0.03]]; for (const [x, z, r] of HOLES) { const pos = [], uv = [], idx = [], s = rnd() * 50, low = Math.min(1, r / 2.2); for (let i = 0; i <= n; i++) { const a = i / n * 6.2832, c = Math.cos(a), q = Math.sin(a), w = 0.82 + 0.36 * lumps(c * 1.7 + s, q * 1.7 + s), hh = 0.35 + 1.1 * lumps(c * 2.3 + s, q * 2.3); prof.forEach(([d, y], k) => { const D = r * d * w, X = x + c * D, Z = z + q * D; pos.push(X, y > 0.05 ? y * hh * low + 0.05 * (lumps(X * 3, Z * 3) - 0.5) : y, Z); uv.push(X / 2.4, Z / 2.4); if (i && k) { const K = prof.length, A = (i - 1) * K + k - 1, B = i * K + k - 1; idx.push(A, B, A + 1, A + 1, B, B + 1); } }); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); idx.reverse(); g.setIndex(idx); g.computeVertexNormals(); P.put('heap_earth', g, x, z); for (let k = 0; k < 9 * r; k++) { const a = rnd() * 6.3, d = r * range(0.6, 1.9); strew(x + Math.cos(a) * d, z + Math.sin(a) * d, 0.2, 1, 0.12); } } }
  { const decal = (nm) => { const t = files.load(`/models/mapv2/decals/${nm}.webp`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }, marks = { soot: [], oil: [], spall: [] }, add = (k, x, z, s) => marks[k].push([x, z, s, Math.floor(rnd() * 4)]);
    for (const [x, z, r] of HOLES) add('soot', x, z, r * 3.1); for (const b of MAP_BOXES) if ((b[6] === 'wreck' && b[1] === 0) || b[6] === 'truck') { const x = (b[0] + b[3]) / 2, z = (b[2] + b[5]) / 2; if (!base(x)) add('soot', x, z, 9); add('oil', x + range(-1.6, 1.6), z + range(-1.6, 1.6), 3.4); }
    for (const [x, z, s] of [[88, -6, 7], [52, 42, 4], [46, 30, 3], [60, 30, 3.4], [38, 12, 3], [80, 20, 3], [76, 40, 3.6], [40, -8, 2.6]]) add('oil', x, z, s); for (let k = 0; k < 11; k++) { const x = range(-40, 25), z = range(-3, 3); add('spall', x, z, range(1.2, 2.6)); strew(x, z, 0.8, 7, 0.07); } for (let k = 0; k < 40; k++) { const x = range(28, 97), z = range(-57, 57); if (!blocked(x, z, 1.1) && !indoors(x, z, 1.2)) { add('spall', x, z, range(1, 2.6)); strew(x, z, 0.9, 8, 0.08); } }
    for (const [kind, order] of [['spall', 1], ['oil', 2], ['soot', 3]]) { const map = decal(kind), mat = kind === 'spall' ? new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }) : multiply(map, order); mat.name = 'decal_' + kind; if (kind === 'spall') potholes(mat, 'false'); else intoTheGrain(mat, kind);
      for (let v = 0; v < 4; v++) { const list = marks[kind].filter((i) => i[3] === v).map(([x, z, s]) => [x, 0.016 + order * 0.002, z, [0, rnd() * 6.3, 0], [s, 1, s]]); if (list.length) sow('df_' + kind, quarter(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), v), mat, list, { order }); } } }

  // ---------- at the foot of the houses, along the walls, over the field
  for (const { box: [x0, z0, x1, z1], type, h } of HOUSES) if (/^house/.test(type)) for (let k = 0; k < (x1 - x0 + z1 - z0) * 0.8; k++) { const s = Math.floor(rnd() * 4), a = rnd(), o = range(0.1, 0.8), x = s < 2 ? x0 + (x1 - x0) * a : s === 2 ? x0 - o : x1 + o, z = s >= 2 ? z0 + (z1 - z0) * a : s === 0 ? z0 - o : z1 + o; if (lumps(x * 0.5, z * 0.5) > 0.42) strew(x, z, 0.8, h > 5 ? 9 : 7, 0.15); }
  for (const { box: [x0, z0, x1, z1], type, roof } of HOUSES) if (/^house/.test(type)) for (let k = 0; k < (roof ? 8 : 30); k++) strew(range(x0 + 1, x1 - 1), range(z0 + 1, z1 - 1), 0.7, 5, roof ? 0.08 : 0.15);
  for (const z of [-44.8, -39.2]) strew(26.5, z, 1.8, 40, 0.18);
  const field = (n, f) => { for (let k = 0; k < n; k++) { const x = range(-98.5, 26), z = range(-WIDE + 0.4, WIDE - 0.4); if (!HOLES.some(([X, Z, r]) => Math.hypot(X - x, Z - z) < r * 1.1)) f(x, z); } };
  field(5200, (x, z) => { const q = lumps(x * 0.16 + 5, z * 0.16) * 0.7 + 0.3 * lumps(x * 0.7, z * 0.7); if (q > 0.5) for (let k = 0; k < (q > 0.62 ? 3 : 1); k++) tuft(x + range(-0.4, 0.4), z + range(-0.4, 0.4), range(0.6, 1.1) * Math.min(1, q * 1.5)); }); field(1500, (x, z) => { if (!blocked(x, z, 0.1)) stones.push([x, 0, z, range(0.03, 0.1)]); });
  for (const b of SOLID) if (!base(b[0]) && !/^planks|table/.test(b[6])) for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const [a0, a1] = nx ? [b[2], b[5]] : [b[0], b[3]]; for (let a = a0; a < a1; a += 0.34) { const d = range(0.06, 0.4), x = nx ? (nx > 0 ? b[3] : b[0]) + nx * d : a, z = nx ? a : (nz > 0 ? b[5] : b[2]) + nz * d; if (lumps(x * 0.4 + 5, z * 0.4) > 0.5) tuft(x, z, range(0.6, 1.05)); } }
  // wire: stakes knee-high, strands sagging between them
  for (const [x, z0, z1] of [[-85.6, -40, -16], [-85.2, 17, 40], [-61, -26, -18], [-44, 34, 52]]) { let last = null; for (let z = z0; z <= z1; z += 2.1) { const X = x + range(-0.4, 0.4); if (blocked(X, z, 0.3)) { last = null; continue; } P.beam('steel', [X, 0, z], [X + range(-0.08, 0.08), 0.46, z + range(-0.08, 0.08)], 0.028); if (last) for (const [y, w] of [[0.42, 0.1], [0.26, -0.18], [0.36, 0.25]]) if (rnd() < 0.8) P.rope('wire', [[last[0], y, last[1]], [(last[0] + X) / 2 + w, y - range(0.08, 0.22), (last[1] + z) / 2], [X, y, z]], 0.007); last = [X, z]; } }

  const stone = wear(new THREE.MeshStandardMaterial({ color: 0xa8a49a, roughness: 1 }), { stone: true, run: 0 }); stone.name = 'rubble'; { const worn = stone.onBeforeCompile, key = stone.customProgramCacheKey(); stone.onBeforeCompile = (sh, r) => { worn.call(stone, sh, r); sink(sh, 46); }; stone.customProgramCacheKey = () => key + '_sink46'; }
  const S = (list, g, tint, flat) => sow('rubble', g, stone, list.map(([x, y, z, s, up]) => { const k = range(0.6, 1); return [x, y + s * 0.22, z, [range(-0.5, 0.5) * (up ? 1 : 0.4), rnd() * 6.3, range(-0.5, 0.5) * (up ? 1 : 0.4)], [s * range(0.9, 1.3), s * flat * range(0.8, 1.2), s * range(0.8, 1.2)], tint(k)]; }), { seen: 46, cell: 24 });
  S(stones, rock(new THREE.IcosahedronGeometry(1, 0), 0.28), (k) => C(k * 0.9, k * 0.86, k * 0.78), 0.6); S(bricks, rock(new THREE.BoxGeometry(1.25, 0.62, 0.62), 0.1), (k) => (rnd() < 0.72 ? C(0.86 * k, 0.45 * k, 0.33 * k) : C(k * 0.95, k * 0.9, k * 0.82)), 1); S(slabs, rock(new THREE.BoxGeometry(1.5, 0.3, 1.1), 0.12), (k) => C(k, k * 0.97, k * 0.9), 1);
  const leaf = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); leaf.name = 'weeds'; leaf.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = nonPerturbedNormal = normalize(vNormal);'); sink(sh, 42, true); }; leaf.customProgramCacheKey = () => 'port_weeds';
  const tones = [0x8b7b50, 0x9a8a60, 0x766844, 0x857750, 0x5f6038, 0x6e6a40].map((c) => new THREE.Color(c)); [blades(13, 0.12, 0.4, 0.022, 0.24), blades(15, 0.17, 0.27, 0.021, 0.2)].forEach((g, v) => sow('weeds', g, leaf, grass.filter((_, i) => i % 2 === v).map(([x, y, z, s]) => [x, y, z, [range(-0.15, 0.15), rnd() * 6.3, range(-0.15, 0.15)], [s, s, s], tones[Math.floor(rnd() * 6)]]), { seen: 42, cell: 16 }));
  P.add(G, M); G.userData.far = G.children.filter((m) => m.userData.seen); return G;
}
