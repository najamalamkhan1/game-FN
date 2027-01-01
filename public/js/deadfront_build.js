// The buildings of Dead Front, built onto its collision boxes (shared/deadfront.js says what is solid; here is only what one sees):
// village houses, church, guard room and bunker, the walls, the shed, sandbags, the trench and what lies beyond the bank.
// World metres, no model files. Nothing sticks out of its box by more than 0.25 m below 2.2 m, and nothing solid is drawn see-through.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clock, flames, smoke } from './smoke.js';
import * as THREE from 'three';
import { FURNITURE, PARTITIONS, HOUSES, MAP_BOXES, WIDE, PLACES, ridgeAlongX, roofRise } from '/shared/deadfront.js';
import * as T from './textures.js';
import { Pieces, sower } from './pieces.js';
import { barkMat, bushes } from './deadfront_nature.js';
import { photo, photoDetail } from './photo_tex.js';
import { wear } from './port_wear.js';

let seed = 23;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, range = (a, b) => a + (b - a) * rnd();
const of = (re) => MAP_BOXES.filter((b) => re.test(b[6]));
const NOISE = `float wh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), f.x), f.y); }`;
const PLACE = 'vec3 wP = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz, nG = inverseTransformDirection(normalize(vNormal), viewMatrix), an = abs(nG); float u = an.x > an.z ? wP.z : wP.x; vec2 q = an.y > 0.7 ? wP.xz : vec2(u, wP.y);';
export function paint(mat, key, body, last = false) { // a few lines of GLSL over the material's colour (c), at the place q on the wall. last: over the rust of wear() too
  const before = mat.onBeforeCompile, was = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => { before.call(mat, sh, r); if (!sh.fragmentShader.includes('float wh(')) sh.fragmentShader = sh.fragmentShader.replace('void main() {', NOISE + '\nvoid main() {'); sh.fragmentShader = sh.fragmentShader.replace(`#include <${last ? 'color' : 'map'}_fragment>`, `#include <${last ? 'color' : 'map'}_fragment>\n  { ${PLACE} vec3 c = diffuseColor.rgb; ${body} diffuseColor.rgb = c; }`); };
  mat.customProgramCacheKey = () => was + '_' + key; return mat;
}
// a wall in a war: soot, rain, mud thrown up at its foot, and bursts of bullets that knocked the plaster off
const SCARS = (soot) => `
    float big = 0.55 * wn(q * 0.45 + 3.0) + 0.3 * wn(q * 1.3) + 0.15 * wn(q * 4.1), foot = 1.0 - smoothstep(0.0, 0.9, wP.y);
    c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))) * vec3(1.05, 1.0, 0.93), c, 0.6) * (0.6 + 0.6 * big); c = mix(c, c * vec3(0.36, 0.34, 0.32), smoothstep(0.55, 0.78, big + ${soot.toFixed(2)}) * 0.8);
    c = mix(c, c * vec3(0.5, 0.47, 0.42), smoothstep(0.5, 0.85, wn(vec2(u * 5.0, wP.y * 0.25))) * 0.55 * (1.0 - step(0.7, an.y)));
    c = mix(c, vec3(0.105, 0.085, 0.062), foot * 0.75 * smoothstep(0.2, 0.7, big + foot * 0.5));
    float near = 1.0 - smoothstep(14.0, 34.0, length(vViewPosition)); if (an.y < 0.7 && near > 0.0 && wn(q * 0.5 + 40.0) > 0.76) { vec3 plain = c; vec2 g = q * 4.6, i = floor(g); float h = wh(i + 5.0); if (h > 0.45) { vec2 d = g - i - 0.3 - 0.4 * vec2(wh(i + 9.0), wh(i + 17.0)); float r = length(d) + 0.09 * (wn(g * 5.0) - 0.5), R = 0.09 + 0.15 * wh(i + 3.0) * wh(i + 3.0) + 0.05 * wn(g * 9.0);
      c = mix(c, c * 0.62 + vec3(0.03, 0.026, 0.02), 1.0 - smoothstep(R - 0.03, R, r)); c = mix(c, vec3(0.035), (1.0 - smoothstep(R * 0.35, R * 0.5, r)) * 0.9); c *= 1.0 - 0.45 * (1.0 - smoothstep(R * 0.4, R, r)) * smoothstep(-0.02, 0.1, d.y); } c = mix(plain, c, near); }`;

function tiles() { // clay roof tiles: 8 x 6 on two metres, each a little different, moss and gaps
  const W = 512, c = document.createElement('canvas'); c.width = c.height = W; const x = c.getContext('2d'); x.fillStyle = '#1d1512'; x.fillRect(0, 0, W, W);
  const w = W / 8, h = W / 6; let s = 9; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let j = 0; j < 6; j++) for (let i = -1; i < 9; i++) { if (i === -1) s = 9 + j * 977; const X = i * w + (j % 2) * w / 2, Y = j * h, k = 0.62 + 0.5 * r(), m = r();
    const g = x.createLinearGradient(X, 0, X + w, 0), col = (q) => `rgb(${(118 + 26 * m) * k * q | 0},${(70 + 16 * m) * k * q | 0},${(52 + 12 * m) * k * q | 0})`; g.addColorStop(0, col(0.5)); g.addColorStop(0.3, col(1.12)); g.addColorStop(0.75, col(0.86)); g.addColorStop(1, col(0.42));
    x.fillStyle = g; x.beginPath(); x.moveTo(X + 1, Y); x.lineTo(X + w - 1, Y); x.lineTo(X + w - 1, Y + h * 0.86); x.quadraticCurveTo(X + w / 2, Y + h * (1 + 0.05 * r()), X + 1, Y + h * 0.86); x.fill();
    for (let k2 = 0; k2 < 26; k2++) { x.fillStyle = r() < 0.4 ? `rgba(92,98,58,${0.4 * r()})` : `rgba(20,14,10,${0.35 * r()})`; x.fillRect(X + r() * w, Y + r() * h * 0.85, 1 + r() * 6, 1 + r() * 4); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
let boards; // sawn boards 15 cm wide that lie along v, as the ones of the crates (tools/crate_wood.py)
function planksOf() {
  if (boards) return boards; const t = boards = new THREE.TextureLoader().load('/models/props/crate_wood.webp'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.matrixAutoUpdate = false; t.matrix.set(0, 1 / 2.4, 0, 1 / 1.2, 0, 0, 0, 0, 1); return t;
}
// lamps under the bunker's ceiling throw pools of light: on walls, floor and furniture, in their shaders (no lamp of three.js)
const LAMPS = [[53, -17, 3.45], [53, -8, 3.45], [53, 1, 3.45], [53, 7, 3.45], [64.5, -17, 3.45], [64.5, -10, 3.45], [64.5, 0, 3.45], [64.5, 6, 3.45], [32, -12.5, 2.85]];
const lampLit = (m) => { const before = m.onBeforeCompile, was = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => { before.call(m, sh, r); sh.uniforms.fireT = clock; sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float fireT;\nvoid main() {'); sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
  { vec3 wL = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz; bool big = wL.x > 48.2 && wL.x < 71.8 && wL.z > -21.8 && wL.z < 9.8, small = wL.x > 29.2 && wL.x < 34.8 && wL.z > -15.8 && wL.z < -9.2;
    if ((big || small) && wL.y < 3.58) { vec3 nL = (vec4(normal, 0.0) * viewMatrix).xyz; float g = 0.0; bool east = wL.x > 58.17, back = wL.z < -5.2; vec3 L[9]; ${LAMPS.map(([x, z, y], i) => `L[${i}] = vec3(${x.toFixed(1)}, ${y.toFixed(2)}, ${z.toFixed(1)});`).join(' ')}
      for (int i = 0; i < 9; i++) { if (small != (i == 8) || (big && ((i > 3) != east || (east && (i < 6) != back)))) continue; vec3 d = L[i] - wL; float q = dot(d, d), k = inversesqrt(q); g += max(0.0, dot(nL, d) * k * 0.8 + 0.2) * smoothstep(-0.1, 0.35, d.y * k) / (0.5 + q * q * 0.055); }
      reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * 0.62 + diffuseColor.rgb * vec3(12.5, 10.2, 7.3) * g; }
    else if (wL.x < 21.0 && wL.y < 11.5) { reflectedLight.indirectDiffuse *= vec3(2.0, 1.88, 1.7); if (wL.x > -14.2 && wL.x < 2.2 && wL.z > 33.8 && wL.z < 47.2) { vec3 d = vec3(-7.5, 1.3, 41.0) - wL; float q = dot(d, d); reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(7.5, 2.5, 0.55) * (0.35 + 0.65 * max(0.0, dot((vec4(normal, 0.0) * viewMatrix).xyz, d * inversesqrt(q)))) * (0.8 + 0.12 * sin(fireT * 9.1) + 0.1 * sin(fireT * 14.3 + 1.0)) / (1.0 + q * 0.22); } } }`); }; // (the houses: what comes in at doors, windows and roof goes round the room)
  m.customProgramCacheKey = () => was + '_lamps'; return m; };

let kept;
export function materials() {
  if (kept) return kept;
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.92, ...o }), fileUV = (u) => { const t = new THREE.TextureLoader().load(u); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }, file = (u) => { const t = new THREE.TextureLoader().load(u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const wall = (name, tile, color, key, soot, relief = 1.2) => photoDetail(paint(std({ map: photo(name).map, color }), key, SCARS(soot)), name, { scale: 1 / tile, amount: 0, relief });
  const wood = planksOf(), dark = wood;
  const M = kept = {
    house_a: wall('damaged_plaster', 3.4, 0xf2e6d4, 'scar_a', 0), house_b: wall('cracked_concrete_wall', 3, 0xe6d3c2, 'scar_b', -0.05), stone: wall('broken_wall', 2.6, 0xd8d0c2, 'scar_s', 0.02),
    inner: lampLit(paint(wall('cracked_concrete_wall', 2.4, 0xd2c6bc, 'scar_i', 0.02, 0.8), 'pale2', 'float ph = (mod(floor((wP.x + 41.5) / 18.5) + 3.0 * floor((wP.z + 53.0) / 26.0), 4.0) + 0.5) / 4.0; vec3 tone = ph < 0.25 ? vec3(0.52, 0.76, 0.9) : ph < 0.5 ? vec3(0.95, 0.58, 0.47) : ph < 0.75 ? vec3(0.6, 0.8, 0.5) : vec3(0.92, 0.87, 0.76); float old = smoothstep(0.2, 0.36, wn(q * 0.7 + 9.0) * 0.6 + wn(q * 2.9) * 0.4); c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))) * vec3(1.05, 1.0, 0.92), 0.6); if (an.y < 0.6) { vec3 p2 = c * tone * 0.86; if (ph > 0.4) p2 *= 0.9 + 0.16 * step(0.5, fract(u / 0.16)) * smoothstep(0.0, 0.1, fract(u / 0.16)); p2 = mix(p2, p2 * 0.66, step(wP.y, 0.95) * step(ph, 0.5)); c = mix(c, p2, old); }')),
    nave: lampLit(wall('broken_wall', 2.6, 0xe6dfd2, 'scar_n', -0.08)),
    dressed: wear(std({ color: 0xa3967f }), { stone: true, run: 0.7 }),
    concrete: wear(std({ color: 0x938a78 }), { stone: true, run: 0.85 }),
    bunker: paint(wear(std({ color: 0x7e8074 }), { stone: true, run: 0.8 }), 'boards', 'if (an.y < 0.7) { float b = wP.y / 0.2, f = fract(b); c *= 0.9 + 0.2 * wh(vec2(floor(b), floor(u / 2.4 + 0.37 * floor(b)))); c *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.07, min(f, 1.0 - f))); }'), // the marks of its shuttering
    bunker_in: lampLit(paint(wear(std({ color: 0xa9a797 }), { stone: true, run: 0.45 }), 'dado', 'if (an.y < 0.7) { float e = wP.y - 1.25 + (wn(q * 9.0) - 0.5) * 0.006; c = mix(mix(c, dot(c, vec3(0.33)) * vec3(0.5, 0.54, 0.46), 0.8 * smoothstep(0.2, 0.36, wn(q * 2.3) + 0.16)), c, step(0.0, e)); c *= 1.0 - 0.45 * (1.0 - smoothstep(0.012, 0.018, abs(e))); }')), // oil paint to the height of a chest
    timber: paint(std({ map: wood, color: 0xd0c7b8 }), 'timber', 'c *= 0.6 + 0.7 * wn(q * 1.1 + 7.0); c = mix(c, vec3(0.08, 0.065, 0.045), (1.0 - smoothstep(0.0, 0.6, wP.y)) * 0.6 * wn(q * 3.0));'), ceiling: lampLit(paint(std({ map: wood, color: 0xe2d6c4 }), 'ceil', 'c *= 0.65 + 0.6 * wn(q * 1.1 + 7.0);')),
    beam: std({ map: dark, color: 0x857a6c }), charred: std({ map: dark, color: 0x544c45 }),
    roof_tile: paint(std({ map: tiles(), side: THREE.DoubleSide }), 'roof', 'c *= 0.55 + 0.75 * wn(q * 0.5 + 11.0); c = mix(c, vec3(0.12, 0.13, 0.07), smoothstep(0.55, 0.8, wn(q * 0.9 + 50.0)) * 0.6);'),
    floor_tile: lampLit(paint(std({ map: photo('concrete_floor_damaged_01').map, color: 0xffffff }), 'floor', 'vec2 tq = wP.xz / 0.2, ti = floor(tq), tf = abs(fract(tq) - 0.5); float th = wh(ti), gone = step(0.86, wh(ti + 31.0) * 0.55 + 0.6 * wn(ti * 0.23)); c = vec3(dot(c, vec3(0.3, 0.59, 0.11))) * mix(vec3(2.0, 1.72, 1.45), vec3(1.15, 0.72, 0.56), step(0.5, fract((ti.x + ti.y) * 0.5))) * (0.72 + 0.4 * th); c *= 1.0 - 0.6 * smoothstep(0.465, 0.49, max(tf.x, tf.y)); c = mix(c, vec3(0.13, 0.12, 0.105) * (0.6 + 0.8 * wn(q * 9.0)), gone); c = mix(c * (0.6 + 0.6 * wn(q * 0.8)), vec3(0.12, 0.105, 0.085), smoothstep(0.35, 0.85, wn(q * 1.4 + 3.0) * 0.7 + 0.3 * wn(q * 6.0)) * 0.8);')), // dust and plaster over it
    floor_wood: lampLit(paint(std({ map: wood, color: 0xb59f88 }), 'floorw', 'c = mix(c * (0.6 + 0.6 * wn(q * 0.8)), vec3(0.105, 0.092, 0.075), smoothstep(0.35, 0.9, wn(q * 1.2 + 3.0) * 0.7 + 0.3 * wn(q * 6.0)) * 0.75);')),
    floor_stone: lampLit(paint(std({ map: photo('concrete_floor_damaged_01').map, color: 0xd6dade }), 'floors', 'c = vec3(dot(c, vec3(0.3, 0.59, 0.11))) * vec3(1.1, 1.0, 0.88); vec2 sq = wP.xz / vec2(1.2, 0.8); sq.x += 0.5 * mod(floor(sq.y), 2.0); vec2 se = (0.5 - abs(fract(sq) - 0.5)) * vec2(1.2, 0.8); c *= (0.82 + 0.3 * wh(floor(sq))) * (1.0 - 0.6 * (1.0 - smoothstep(0.006, 0.016, min(se.x, se.y)))); c = mix(c * 1.5 * (0.6 + 0.6 * wn(q * 0.6)), vec3(0.12, 0.108, 0.09), smoothstep(0.45, 0.95, wn(q * 1.1 + 3.0) * 0.7 + 0.3 * wn(q * 6.0)) * 0.7);')),
    sheet: photoDetail(wear(std({ map: file('/models/district/worn_corrugated_iron.webp'), color: 0x9fa596, side: THREE.DoubleSide }), { rust: 0.6, run: 0.8 }), 'rusty_corrugated_iron', { scale: 0.4, amount: 0.25, tint: 0.2, relief: 0.9 }),
    steel: wear(std({ color: 0x4d5250 }), { rust: 0.75, run: 0.5 }), door_iron: wear(std({ color: 0x4a5445 }), { rust: 0.45, run: 0.8, plates: [0.9, 1.1] }),
    paper: paper(), wire: std({ color: 0x4a3c32, roughness: 0.8 }), dark: std({ color: 0x0e0d0b, roughness: 1, side: THREE.DoubleSide }), old_window: std({ color: 0x0f1010, roughness: 0.55 }), lamp: new THREE.MeshBasicMaterial({ color: 0xffe2ab }),
    red_iron: wear(std({ color: 0x8e2a1e }), { rust: 0.35, run: 0.4 }), earth: std({ map: photo('brown_mud_rocks_01').map, color: 0xa89a80 }),
  };
  // furniture: old boards, painted iron, striped ticking gone grey, tin and glass
  Object.assign(M, { f_wood: lampLit(paint(std({ map: fileUV('/models/props/crate_wood.webp'), color: 0xa08b74, vertexColors: true }), 'fw', 'c *= 0.75 + 0.4 * wn(wP.xz * 3.0 + wP.y * 2.0);')), f_iron: lampLit(wear(std({ color: 0x6d7168, vertexColors: true }), { rust: 0.42, run: 0.5 })),
    f_tin0: lampLit(wear(std({ color: 0x7d827e }), { rust: 0.3, run: 0.4 })), stencil: new THREE.MeshLambertMaterial({ map: stencils(), color: 0x23241f, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    window_pane: new THREE.MeshStandardMaterial({ color: 0x6e746f, transparent: true, opacity: 0.5, roughness: 0.25, depthWrite: false, side: THREE.DoubleSide }),
    f_cloth: lampLit(photoDetail(paint(std({ color: 0x8f897a, vertexColors: true }), 'fc', 'c *= 0.55 + 0.7 * wn(q * 2.6); c = mix(c, vec3(0.13, 0.1, 0.07), smoothstep(0.55, 0.8, wn(q * 1.7 + 5.0)) * 0.7);'), 'cotton_jersey', { scale: 2.2, amount: 0.5, tint: 0, relief: 0.7 })), f_tin: lampLit(wear(std({ color: 0x7c7f7c, vertexColors: true }), { rust: 0.3, run: 0.3 })) });
  for (const [k, m] of Object.entries(M)) m.name = k;
  for (const k of ['house_a', 'house_b', 'stone', 'concrete', 'bunker', 'sheet', 'bunker_in', 'inner', 'nave']) M[k].shadowSide = THREE.DoubleSide;
  return M;
}

// ---------- flat pieces with the photo laid as on the boxes beside them
export function flat(P, mat, pts, tile = 3, at, uvOf, like) { // a convex polygon, seen from the side it runs anticlockwise on
  const g = new THREE.BufferGeometry(), a = new THREE.Vector3(...pts[0]), n = new THREE.Vector3(...pts[1]).sub(a).cross(new THREE.Vector3(...pts[2]).sub(a)).normalize(); if (like) n.set(...like).normalize(); const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z), idx = [];
  const uv = uvOf || ((p) => (ay > Math.max(ax, az) ? [p[0], p[2]] : ax > az ? [p[2], p[1]] : [p[0], p[1]]));
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pts.flatMap(() => [n.x, n.y, n.z]), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(pts.flatMap((p) => uv(p).map((v) => v / tile)), 2));
  for (let k = 1; k < pts.length - 1; k++) idx.push(0, k, k + 1); g.setIndex(idx); P.put(mat, g, (at || pts[0])[0], (at || pts[0])[2]);
}
const TILE = { house_a: 3.4, house_b: 3, stone: 2.6, nave: 2.6, inner: 2.4, timber: 1, beam: 1, charred: 1, roof_tile: 2, sheet: 2.4, floor_tile: 2, floor_wood: 1, floor_stone: 3, earth: 2.4 };
const box = (P, mat, ...b) => P.box(mat, ...b, TILE[mat] || 2.5);
const upright = (P, mat, x0, y0, z0, x1, y1, z1) => { // boards that stand (the picture's boards run along v)
  P.box(mat, x0, y0, z0, x1, y1, z1, 1); };
// boards that lie: along x or z
function lying(P, mat, x0, y0, z0, x1, y1, z1, alongX) { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const l = alongX ? p.getX(i) : p.getZ(i), w = Math.abs(n.getY(i)) > 0.5 ? (alongX ? p.getZ(i) : p.getX(i)) : p.getY(i); uv.setXY(i, w, l); } P.put(mat, g, (x0 + x1) / 2, (z0 + z1) / 2); }

// ---------- a room: outside and inside of its walls are two things
function walls(P, h, out, inn) {
  const [x0, z0, x1, z1] = h.box, t = 0.35, e = 0.01, T1 = TILE[out] || 2.5, T2 = TILE[inn] || 2.5;
  for (const b of MAP_BOXES) { if (b[6] !== h.type || b[0] < x0 - e || b[3] > x1 + e || b[2] < z0 - e || b[5] > z1 + e || b[1] >= h.h) continue;
    const [a, y, c, d, Y, f] = b, inside = (v, w) => Math.abs(v - w) < e;
    flat(P, inside(a, x1 - t) ? inn : out, [[a, y, c], [a, y, f], [a, Y, f], [a, Y, c]], inside(a, x1 - t) ? T2 : T1); flat(P, inside(d, x0 + t) ? inn : out, [[d, y, f], [d, y, c], [d, Y, c], [d, Y, f]], inside(d, x0 + t) ? T2 : T1);
    flat(P, inside(c, z1 - t) ? inn : out, [[d, y, c], [a, y, c], [a, Y, c], [d, Y, c]], inside(c, z1 - t) ? T2 : T1); flat(P, inside(f, z0 + t) ? inn : out, [[a, y, f], [d, y, f], [d, Y, f], [a, Y, f]], inside(f, z0 + t) ? T2 : T1);
    if (y > 0.05) flat(P, out, [[a, y, c], [d, y, c], [d, y, f], [a, y, f]], T1); flat(P, out, [[a, Y, f], [d, Y, f], [d, Y, c], [a, Y, c]], T1); }
}
// along a side of a room: fn gets put(mat, from, y0, to, y1, d0, d1): metres along the side, height, and how far out of the wall's outer face (inwards: negative)
function side(P, h, s) {
  const [x0, z0, x1, z1] = h.box, sg = s === 's' || s === 'e' ? 1 : -1, at = { n: z0, s: z1, w: x0, e: x1 }[s], alongX = s === 'n' || s === 's';
  return (mat, a, y0, b, y1, d0, d1, how = box) => { const p = at + sg * d0, q = at + sg * d1, lo = Math.min(p, q), hi = Math.max(p, q); if (alongX) how(P, mat, a, y0, lo, b, y1, hi, true); else how(P, mat, lo, y0, a, hi, y1, b, false); };
}
function openings(P, h, { shutters = true, trim = 'beam' } = {}) {
  for (const [s, p, w0, t] of h.doors) { const w = w0 < 2.9 ? 2 : w0, a = w0 < 2.9 ? Math.round(p) - 0.5 : p, put = side(P, h, s), b = a + w;
    put(trim, a - 0.16, t, b + 0.16, t + 0.2, -0.37, 0.05, lying); for (const x of [a, b - 0.07]) put(trim, x, 0, x + 0.07, t, -0.3, -0.05, upright);
    put('dressed', a - 0.1, 0, b + 0.1, 0.06, -0.4, 0.22);
    if (shutters && w < 2.9 && rnd() < 0.7) { const l = rnd() < 0.5 ? a - 1.02 : b + 0.04; put('timber', l, 0.08, l + 0.96, t - 0.05, 0.01, 0.06, upright); for (const y of [0.4, 1.7]) put('beam', l + 0.05, y, l + 0.91, y + 0.12, 0.06, 0.085, lying); } } // the door leaf, thrown open
  for (const [s, p, w] of h.windows) { const put = side(P, h, s), b = p + w;
    put('dressed', p - 0.1, 0.98, b + 0.1, 1.06, -0.38, 0.09); put(trim, p - 0.14, 2.2, b + 0.14, 2.36, -0.37, 0.03, lying);
    for (const [q, r, y, Y] of [[p, p + 0.06, 1.06, 2.2], [b - 0.06, b, 1.06, 2.2], [p, b, 2.14, 2.2], [p, b, 1.06, 1.11]]) put('beam', q, y, r, Y, -0.22, -0.15);
    put('beam', (p + b) / 2 - 0.03, 1.1, (p + b) / 2 + 0.03, rnd() < 0.75 ? 2.15 : range(1.4, 1.9), -0.215, -0.16); // what is left of the sashes, and of the glass in them
    for (let i = 0; i < 4; i++) { const q = p + 0.06 + (b - p - 0.12) * i / 4, r = p + 0.06 + (b - p - 0.12) * (i + 1) / 4, kept = rnd(), Y = 1.62; if (i % 2) put('beam', q - 0.012, 1.1, q + 0.012, kept < 0.7 ? 2.14 : Y, -0.2, -0.175); if (kept < 0.75) put('beam', q, Y - 0.015, r, Y + 0.015, -0.2, -0.175);
      for (const [lo, hi] of [[1.11, Y - 0.015], [Y + 0.015, 2.14]]) { const g = rnd(); if (g < 0.16) put('window_pane', q + 0.01, lo, r - 0.01, hi, -0.19, -0.186); else if (g < 0.6) for (let k = 0; k < 2; k++) { const u = rnd() < 0.5 ? q + 0.01 : r - 0.01 - 0.12 * rnd(), v = rnd() < 0.5; const a0 = range(0.05, 0.16), c0 = range(0.06, 0.2); put('window_pane', u, v ? lo : hi - c0, u + a0, v ? lo + c0 : hi, -0.19, -0.186); } } }
    if (shutters) for (const l of [p - w / 2 - 0.03, b + 0.03]) if (rnd() < 0.75) { put('timber', l, 1.02, l + w / 2, 2.22, 0.01, 0.05, upright); for (const y of [1.2, 1.95]) put('beam', l + 0.04, y, l + w / 2 - 0.04, y + 0.08, 0.05, 0.07, lying); } }
}
// tiles in courses over rafters and laths; whole courses and large holes are gone. wreck: how much of it
function roof(P, h, wall, wreck) {
  const [x0, z0, x1, z1] = h.box, alongX = ridgeAlongX(...h.box), y0 = h.h + 0.3, H = roofRise(...h.box), half = (alongX ? z1 - z0 : x1 - x0) / 2, a0 = alongX ? x0 : z0, a1 = alongX ? x1 : z1, mid = alongX ? (z0 + z1) / 2 : (x0 + x1) / 2;
  const at = (a, d, y) => (alongX ? [a, y, mid + d] : [mid + d, y, a]), over = 0.32, slope = Math.hypot(half, H), n = Math.round((slope + over) / 0.36), id = x0 * 3.1 + z0;
  const hits = h.hits = Array.from({ length: Math.round(wreck * 6) }, () => [range(a0, a1), range(0.15, 1), rnd() < 0.5 ? -1 : 1, range(0.9, 2.3)]);
  const lump = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233 + id) * 43758.5453; return s - Math.floor(s); };
  const gone = (a, k, s) => { const t = (k + 0.5) / n * slope; return hits.some(([A, q, S, r]) => S === s && Math.hypot(A - a, q * slope - t) < r * (0.8 + 0.4 * lump(Math.floor(a * 2), k))) || lump(Math.floor(a * 1.6), k * 3.7) < 0.03 + wreck * 0.06; };
  for (const s of [-1, 1]) {
    const p = (a, t, up = 0) => { const q = t / slope; return at(a, s * half * (1 - q), y0 + H * q + 0.1 + up); };
    for (let k = 0; k < n; k++) { const t0 = -over + k * (slope + over) / n, t1 = t0 + (slope + over) / n + 0.04; let from = null;
      for (let a = a0 - 0.25; a <= a1 + 0.26; a += 0.5) { const out = a > a1 + 0.01 || gone(a, k, s); if (!out && from === null) from = a; if ((out || a + 0.5 > a1 + 0.26) && from !== null) { const b = out ? a : a1 + 0.25, lift = 0.035;
        const q = [p(from, t0, lift), p(b, t0, lift), p(b, t1), p(from, t1)], uv = (v) => [(alongX ? v[0] : v[2]), Math.round((v[1] - y0) / H * slope / 0.36) * 0.36 * 0.93 + k * 0.02]; flat(P, 'roof_tile', (s > 0) === alongX ? q : [q[1], q[0], q[3], q[2]], 2, null, uv);
        const lip = [p(from, t0, -0.01), p(b, t0, -0.01), p(b, t0, lift), p(from, t0, lift)]; flat(P, 'roof_tile', (s > 0) === alongX ? lip : [lip[1], lip[0], lip[3], lip[2]], 2, null, null, alongX ? [0, half, s * H] : [s * H, half, 0]); from = null; } } }
    for (let a = a0 + 0.2; a < a1; a += (a1 - a0 - 0.4) / Math.round((a1 - a0) / 1.1)) P.beam('charred', p(a, -over * 0.8, -0.13), p(a, slope, -0.13), 0.09, 0.15);
    for (let t = 0.2; t < slope; t += 0.72) P.beam('charred', p(a0 + 0.1, t, -0.035), p(a1 - 0.1, t, -0.035), 0.05, 0.03);
  }
  P.beam('charred', at(a0, 0, y0 + H - 0.05), at(a1, 0, y0 + H - 0.05), 0.12, 0.2);
  for (const [a, d] of [[a0, -1], [a1, 1]]) { const tri = (q) => [at(q, -half, y0), at(q, half, y0), at(q, 0, y0 + H)], A = tri(a), B = tri(a - d * 0.3), turn = (d > 0) === !alongX; // the gable's wall
    flat(P, wall, turn ? A : [A[1], A[0], A[2]], TILE[wall]); flat(P, wall, turn ? [B[1], B[0], B[2]] : B, TILE[wall]); // (the outer one looked inwards: one saw the inner, in its shade, a hand deeper than the wall below)
    if (H > 2.6) { const w = 0.45, y = y0 + 0.5, o = d * 0.012, win = [at(a + o, -w, y), at(a + o, w, y), at(a + o, w, y + 1), at(a + o, -w, y + 1)]; flat(P, 'dark', turn ? win : [win[1], win[0], win[3], win[2]]); P.beam('beam', at(a + o * 2, -w - 0.06, y), at(a + o * 2, w + 0.06, y), 0.08); P.beam('beam', at(a + o * 2, -w - 0.06, y + 1), at(a + o * 2, w + 0.06, y + 1), 0.1); P.beam('beam', at(a + o * 2, 0, y), at(a + o * 2, 0, y + 1), 0.05); } }
  for (const a of [a0 - 0.06, a1 + 0.06]) for (const q of [-1, 1]) P.beam('beam', at(a, q * (half + 0.28), y0 - 0.28 * H / half + 0.06), at(a, 0, y0 + H + 0.06), 0.09, 0.24); // boards along the gable's edge: no tile ends in the air
  // chimney
  if (h.h < 5) { const a = a0 + (a1 - a0) * range(0.25, 0.75), d = half * 0.3, c = at(a, d, 0), top = y0 + H + range(0.2, 0.9); box(P, 'house_a', c[0] - 0.3, y0 + H * 0.5, c[2] - 0.3, c[0] + 0.3, top, c[2] + 0.3); if (rnd() < 0.6) box(P, 'dressed', c[0] - 0.36, top, c[2] - 0.36, c[0] + 0.36, top + 0.1, c[2] + 0.36); }
}
function crest(P, h, mat) { // where a roof is gone the walls end in broken masonry, over the height of their boxes
  const [x0, z0, x1, z1] = h.box, t = 0.35;
  for (const [a, b, f] of [[x0, x1, (p, q, y) => box(P, mat, p, h.h, z0, q, y, z0 + t)], [x0, x1, (p, q, y) => box(P, mat, p, h.h, z1 - t, q, y, z1)], [z0 + t, z1 - t, (p, q, y) => box(P, mat, x0, h.h, p, x0 + t, y, q)], [z0 + t, z1 - t, (p, q, y) => box(P, mat, x1 - t, h.h, p, x1, y, q)]]) {
    let y = h.h; for (let p = a; p < b - 0.05;) { const q = Math.min(b, p + range(0.25, 0.7)); y = Math.max(h.h, Math.min(h.h + 1.3, y + range(-0.45, 0.5))); if (y > h.h + 0.06) f(p, q, y); p = q; } }
}
function village(P) {
  for (const h of HOUSES) { if (!/^house/.test(h.type)) continue; const [x0, z0, x1, z1] = h.box, church = h.h > 5, mat = church ? 'stone' : h.type;
    walls(P, h, mat, church ? 'nave' : 'inner'); openings(P, h, { shutters: !church, trim: church ? 'dressed' : 'beam' });
    P.box(church ? 'floor_stone' : h.type === 'house_a' ? 'floor_tile' : 'floor_wood', x0 + 0.2, -0.05, z0 + 0.2, x1 - 0.2, 0.012, z1 - 0.2, church ? 3 : h.type === 'house_a' ? 2 : 1);
    for (const s of 'nswe') { const put = side(P, h, s), a = 'ns'.includes(s) ? x0 : z0, b = 'ns'.includes(s) ? x1 : z1, d = h.doors.filter((q) => q[0] === s).map((q) => [q[2] < 2.9 ? Math.round(q[1]) - 0.5 : q[1], q[2] < 2.9 ? 2 : q[2]]).sort((p, q) => p[0] - q[0]); let from = a - 0.05; // a plinth of stone, open at the doors
      for (const [p, w] of [...d, [b + 0.05, 0]]) { if (p - from > 0.1) put('stone', from, 0, p, 0.38, 0.005, 0.055); from = p + w; }
      if (h.roof) put(mat, a, h.h, b, h.h + 0.3, 0, -0.01); if (!church) for (const c of [a, b - 0.28]) for (let y = 0.4, k = 0; y < h.h - 0.2; y += 0.34, k++) put('dressed', c, y, c + (k % 2 ? 0.28 : 0.2), y + 0.31, 0.004, 0.028); }
    if (h.roof && church) { roof(P, h, mat, 1); for (let z = z0 + 2.4; z < z1 - 1; z += 3.5) { const mid = (x0 + x1) / 2, H = roofRise(...h.box), Y = h.h + 0.1; P.beam('beam', [x0 + 0.3, Y, z], [x1 - 0.3, Y, z], 0.24, 0.3); P.beam('beam', [mid, Y, z], [mid, Y + H - 0.1, z], 0.2, 0.2); for (const s of [-1, 1]) { P.beam('beam', [mid + s * 0.1, Y + 0.3, z], [mid + s * (x1 - x0) * 0.25, Y + H * 0.5, z], 0.14, 0.16); P.beam('beam', [x0 + (s > 0 ? x1 - x0 - 0.3 : 0.3), Y - 1.3, z], [x0 + (s > 0 ? x1 - x0 - 1.5 : 1.5), Y - 0.1, z], 0.14, 0.16); } } } // its roof seen from inside: trusses, and the sky through the holes
    else if (h.roof) { const alongX = !ridgeAlongX(...h.box); 
      const [a, b] = alongX ? [z0, z1] : [x0, x1]; for (let p = a + 0.8; p < b - 0.5; p += 1.25) if (alongX) lying(P, 'charred', x0 + 0.3, h.h - 0.17, p, x1 - 0.3, h.h, p + 0.12, true); else lying(P, 'charred', p, h.h - 0.17, z0 + 0.3, p + 0.12, h.h, z1 - 0.3, false);
      roof(P, h, mat, church ? 1 : range(0.25, 0.9));
      const half = (alongX ? x1 - x0 : z1 - z0) / 2, mid = alongX ? (x0 + x1) / 2 : (z0 + z1) / 2, holes = h.hits.map(([a, q, s, r]) => (alongX ? [mid + s * half * (1 - q), a, r] : [a, mid + s * half * (1 - q), r])); // the ceiling: boards on joists, gone under the holes of the roof
      const [l0, l1, w0, w1] = alongX ? [x0, x1, z0, z1] : [z0, z1, x0, x1]; for (let w = w0; w < w1 - 0.01; w += 0.3) { let from = null; for (let l = l0; l <= l1 + 0.24; l += 0.25) { const X = alongX ? l : w + 0.15, Z = alongX ? w + 0.15 : l, out = l > l1 - 0.01 || (Math.min(l - l0, l1 - l, w - w0, w1 - w - 0.3) > 0.5 && holes.some(([a, b, r]) => Math.hypot(a - X, b - Z) < r * (0.72 + 0.5 * rnd())));
        if (!out && from === null) from = l; if (out && from !== null) { if (alongX) lying(P, 'ceiling', from, h.h - 0.002, w, Math.min(l, x1), h.h + 0.02, w + 0.295, true); else lying(P, 'ceiling', w, h.h - 0.002, from, w + 0.295, h.h + 0.02, Math.min(l, z1), false); from = null; } } } } else crest(P, h, mat); }
  for (const b of MAP_BOXES) if (b[6] === 'house_a' && b[0] < -42) { // the farm's wall in the field
    box(P, 'stone', ...b.slice(0, 6)); let y = b[4]; for (let x = b[0]; x < b[3] - 0.05;) { const q = Math.min(b[3], x + range(0.3, 0.8)); y = Math.max(b[4], Math.min(b[4] + 0.6, y + range(-0.3, 0.32))); if (y > b[4] + 0.05) box(P, 'stone', x, b[4], b[2], q, y, b[5]); x = q; } }
}

function church(P) {
  const h = HOUSES.find((q) => q.h > 5), [x0, z0, x1, z1] = h.box;
  const arch = (s, m, y, w, H) => { const put = side(P, h, s), n = 6; put('dressed', m - w - 0.14, y - 0.16, m + w + 0.14, y, 0.002, 0.14); for (const k of [-1, 1]) put('dressed', m + k * (w + 0.07) - 0.07, y, m + k * (w + 0.07) + 0.07, y + H, 0.002, 0.08); // a pointed window, its glass black with soot
    put('old_window', m - w, y, m + w, y + H, 0.002, 0.012); for (let i = 0; i < n; i++) { const q = i / n, c = w * Math.sqrt(1 - q * q), Y = y + H + q * w * 1.5, dY = w * 1.5 / n; put('old_window', m - c, Y, m + c, Y + dY, 0.002, 0.012); for (const k of [-1, 1]) put('dressed', m + k * (c + 0.07) - 0.09, Y - 0.02, m + k * (c + 0.07) + 0.09, Y + dY, 0.002, 0.08); }
    put('dressed', m - 0.035, y, m + 0.035, y + H + w, 0.01, 0.05); for (const Y of [0.33, 0.66]) put('dressed', m - w, y + H * Y, m + w, y + H * Y + 0.04, 0.01, 0.04); };
  for (const z of [-49.2, -42.4, -39, -33.2]) for (const s of ['w', 'e']) arch(s, z, 3.4, 0.55, 1.9);
  for (const x of [-21, -9]) for (const s of ['n', 's']) arch(s, x, 3.4, 0.6, 1.9); arch('n', -15, 2.6, 1, 2.6);
  for (const z of [z0 + 0.4, -47.6, -40.8, -34.6, z1 - 1]) for (const s of ['w', 'e']) { if (h.doors.concat(h.windows).some((d) => d[0] === s && z + 0.7 > d[1] - 0.8 && z < d[1] + d[2] + 0.8)) continue; const put = side(P, h, s); put('stone', z, 0, z + 0.62, 4.6, 0, 0.24); put('stone', z, 4.6, z + 0.62, 5.6, 0, 0.14); put('dressed', z - 0.04, 4.55, z + 0.66, 4.66, 0, 0.27); } // buttresses
  { const put = side(P, h, 's'); for (const x of [-16.5, -13.5]) put('dressed', x - 0.16, 0, x + 0.16, 3.3, 0, 0.12); for (let i = 0; i < 9; i++) { const a = Math.PI * i / 8, b = Math.PI * (i + 1) / 8; if (i < 8) P.beam('dressed', [-15 - 1.62 * Math.cos(a), 3.25 + 1.5 * Math.sin(a), z1 + 0.05], [-15 - 1.62 * Math.cos(b), 3.25 + 1.5 * Math.sin(b), z1 + 0.05], 0.16, 0.26); }
    P.put('old_window', new THREE.CylinderGeometry(0.95, 0.95, 0.02, 24).rotateX(Math.PI / 2).translate(-15, 5.9, z1 + 0.01), -15, z1); P.put('dressed', new THREE.TorusGeometry(1.02, 0.12, 6, 24).translate(-15, 5.9, z1 + 0.03), -15, z1); for (let k = 0; k < 4; k++) P.beam('dressed', [-15 - Math.cos(k * Math.PI / 4) * 0.95, 5.9 - Math.sin(k * Math.PI / 4) * 0.95, z1 + 0.03], [-15 + Math.cos(k * Math.PI / 4) * 0.95, 5.9 + Math.sin(k * Math.PI / 4) * 0.95, z1 + 0.03], 0.06); }
  // the tower
  const [a, , c, b, , d] = MAP_BOXES.find((q) => q[4] === 11), mx = (a + b) / 2, mz = (c + d) / 2; box(P, 'stone', a, 0, c, b, 11, d); for (const y of [3.6, 7.2, 10.7]) box(P, 'dressed', a - 0.1, y, c - 0.1, b + 0.1, y + 0.18, d + 0.1);
  for (const [X, Z] of [[a, c], [b, c], [a, d], [b, d]]) for (let y = 0.05, k = 0; y < 10.6; y += 0.42, k++) { const w = k % 2 ? 0.5 : 0.34, v = k % 2 ? 0.34 : 0.5, sx = X === a ? 1 : -1, sz = Z === c ? 1 : -1, p = [X - sx * 0.03, X + sx * w].sort((q, r) => q - r), r = [Z - sz * 0.03, Z + sz * v].sort((q, s) => q - s); box(P, 'dressed', p[0], y, r[0], p[1], y + 0.38, r[1]); }
  for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const o = 1.51, bar = (mat, u0, y0, u1, y1, t) => { const p = nx ? [[mx + nx * o, y0, mz + u0], [mx + nx * (o + t), y1, mz + u1]] : [[mx + u0, y0, mz + nz * o], [mx + u1, y1, mz + nz * (o + t)]]; box(P, mat, ...[0, 1, 2].map((i) => Math.min(p[0][i], p[1][i])), ...[0, 1, 2].map((i) => Math.max(p[0][i], p[1][i]))); };
    bar('dark', -0.55, 8, 0.55, 10.2, 0.012); for (let y = 8.05; y < 10.1; y += 0.24) if (rnd() < 0.8) bar('timber', -0.55, y, 0.55, y + 0.1, 0.07); for (const k of [-1, 1]) bar('dressed', k * 0.63 - 0.08, 7.9, k * 0.63 + 0.08, 10.35, 0.09); bar('dressed', -0.7, 10.25, 0.7, 10.45, 0.09);
    const g = new THREE.CylinderGeometry(0.62, 0.62, 0.05, 28).rotateX(Math.PI / 2); if (nx) g.rotateY(Math.PI / 2); P.put('dressed', g.translate(mx + nx * (o + 0.02), 5.6, mz + nz * (o + 0.02)), mx, mz); const f = nx ? (u, y) => [mx + nx * (o + 0.06), 5.6 + y, mz + u] : (u, y) => [mx + u, 5.6 + y, mz + nz * (o + 0.06)]; P.beam('dark', f(0, 0), f(-0.2, 0.28), 0.05, 0.03); P.beam('dark', f(0, 0), f(0.42, 0.2), 0.035, 0.03); } // it stopped at ten past ten
  const tip = [mx + 0.25, 16.4, mz], E = 1.75, base = [[mx - E, 11.1, mz - E], [mx + E, 11.1, mz - E], [mx + E, 11.1, mz + E], [mx - E, 11.1, mz + E]], lerp = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t);
  base.forEach((p, i) => { const q = base[(i + 1) % 4]; P.beam('charred', p, tip, 0.14); for (let k = 0; k < 13; k++) { const t0 = k / 13, t1 = (k + 1) / 13; for (let j = 0; j < 3; j++) { if (rnd() < (i === 2 ? 0.75 : 0.12) + 0.3 * t0) continue; const m = (t, f) => lerp(lerp(p, q, f), tip, t); flat(P, 'roof_tile', [m(t0, (j + 1) / 3), m(t0, j / 3), m(t1, j / 3), m(t1, (j + 1) / 3)], 2, null, (v) => [v[0] + v[2], v[1]]); } P.beam('charred', lerp(p, tip, t0), lerp(q, tip, t0), 0.05); } });
  P.beam('steel', tip, [mx + 0.5, 17.5, mz + 0.05], 0.06); P.beam('steel', [mx + 0.13, 17.12, mz], [mx + 0.72, 17, mz + 0.05], 0.05);
  // inside: pews and the altar
  for (const [p, , r, s, , t] of of(/^planks$/).filter((q) => q[4] === 0.9)) { lying(P, 'timber', p, 0.05, t - 0.07, s, 0.9, t, true); lying(P, 'timber', p, 0.4, r + 0.02, s, 0.46, t - 0.05, true); lying(P, 'timber', p + 0.05, 0, r + 0.3, s - 0.05, 0.4, r + 0.35, true); for (const X of [p, s - 0.07]) { upright(P, 'beam', X, 0, r, X + 0.07, 0.62, t); upright(P, 'beam', X, 0.62, t - 0.12, X + 0.07, 0.96, t); } }
  box(P, 'dressed', -16.4, 0, -49.2, -13.6, 1, -48); box(P, 'dressed', -16.5, 1, -49.3, -13.5, 1.12, -47.9); box(P, 'dressed', -18.5, 0, -51.6, -11.5, 0.14, -47.2);
  P.beam('beam', [-15, 1.9, z0 + 0.42], [-15, 4.9, z0 + 0.42], 0.16); P.beam('beam', [-16, 3.95, z0 + 0.42], [-14, 3.95, z0 + 0.42], 0.16);
}

function bunker(P) {
  for (const h of HOUSES.filter((q) => q.type === 'bunker')) { const [x0, z0, x1, z1] = h.box, big = x1 - x0 > 10; walls(P, h, 'bunker', 'bunker_in');
    P.box('floor_stone', x0 + 0.2, -0.05, z0 + 0.2, x1 - 0.2, 0.012, z1 - 0.2, 3); box(P, 'bunker', x0 - 0.22, h.h, z0 - 0.22, x1 + 0.22, h.h + 0.42, z1 + 0.22); if (big) box(P, 'bunker', x0 + 1.2, h.h + 0.42, z0 + 1.2, x1 - 1.2, h.h + 0.8, z1 - 1.2);
    for (const [s, p, w0, t] of h.doors) { const w = w0 < 2.9 ? 2 : w0, a = w0 < 2.9 ? Math.round(p) - 0.5 : p, put = side(P, h, s), b = a + w; // a steel frame, the leaf swung open, stripes over it
      for (const x of [a, b - 0.06]) put('steel', x, 0, x + 0.06, t, -0.37, 0.04); put('steel', a, t - 0.06, b, t + 0.04, -0.37, 0.04); const l = a - 1.12 > (('ns'.includes(s)) ? x0 : z0) ? a - 1.1 : b + 0.06; put('door_iron', l, 0.06, l + 1.04, t - 0.02, 0.03, 0.11); for (const y of [0.45, t - 0.5]) put('steel', l + 0.08, y, l + 0.96, y + 0.09, 0.11, 0.15); put('steel', l + 0.46, t / 2 - 0.16, l + 0.58, t / 2 + 0.16, 0.11, 0.18);
      put('steel', (a + b) / 2 - 0.16, t + 0.3, (a + b) / 2 + 0.16, t + 0.42, 0, 0.2); put('lamp', (a + b) / 2 - 0.1, t + 0.25, (a + b) / 2 + 0.1, t + 0.3, 0.04, 0.17); }
    for (const [s, p, w] of h.windows) { const put = side(P, h, s); put('bunker', p - 0.25, 0.86, p + w + 0.25, 1.05, 0, 0.14); put('bunker', p - 0.25, 2.2, p + w + 0.25, 2.42, 0, 0.2); put('steel', p, 2.12, p + w, 2.2, -0.22, -0.14); }
    if (big) for (const [x, z] of [[51, -19], [55.5, 7], [69, -18.5], [69, 6.5]]) { P.tube('steel', x, h.h + 0.8, h.h + 1.5, z, 0.16); P.tube('steel', x, h.h + 1.5, h.h + 1.62, z, 0.27, 12, 0.2); } }
  for (const b of of(/^bunker$/)) if (b[0] > 57 && b[3] < 71.8 && b[1] === 0 && b[4] === 3.6 && (b[3] - b[0] < 0.4 || b[5] - b[2] < 0.45) && !(b[2] < -21.7) && b[0] < 71) if (b[0] === 58 || b[2] === -5.4) box(P, 'bunker_in', ...b.slice(0, 6)); // the walls between its rooms
  // lamps in cages under the ceiling, the cable to them, a pipe along the wall
  const lamp = (x, z, y, l) => { box(P, 'steel', x - l, y - 0.06, z - 0.09, x + l, y, z + 0.09); box(P, 'lamp', x - l + 0.06, y - 0.11, z - 0.05, x + l - 0.06, y - 0.06, z + 0.05); for (let k = -l + 0.1; k <= l; k += 0.22) box(P, 'steel', x + k - 0.008, y - 0.14, z - 0.075, x + k + 0.008, y - 0.03, z + 0.075); };
  for (const [x, z] of [[53, -17], [53, -8], [53, 1], [53, 7], [64.5, -17], [64.5, -10], [64.5, 0], [64.5, 6]]) lamp(x, z, 3.6, 0.6); lamp(32, -12.5, 3, 0.5);
  for (const x of [53, 64.5]) P.beam('dark', [x, 3.58, -21.6], [x, 3.58, 9.6], 0.03); P.beam('steel', [57.86, 3.1, -21.6], [57.86, 3.1, -0.1], 0.12); P.beam('steel', [57.86, 2.9, -21.6], [57.86, 2.9, -0.1], 0.07); P.beam('steel', [71.5, 3.2, -4.9], [71.5, 3.2, 9.6], 0.14);
  // the table with the maps in the middle of the commander's room; the alarm on the guard room's wall
  box(P, 'timber', 62.3, 0, -14.8, 65.7, 1.02, -13.2); box(P, 'beam', 62.25, 1.02, -14.85, 65.75, 1.1, -13.15);
  const [ax] = PLACES.alarm; box(P, 'red_iron', ax - 0.28, 1.15, -15.66, ax + 0.28, 1.85, -15.46); box(P, 'steel', ax - 0.2, 1.24, -15.46, ax + 0.2, 1.6, -15.43); P.beam('dark', [ax, 1.85, -15.6], [ax, 3, -15.6], 0.04); P.put('red_iron', new THREE.SphereGeometry(0.12, 12, 8).translate(ax, 2.1, -15.52), ax, -15); P.beam('steel', [ax + 0.08, 1.42, -15.43], [ax + 0.08, 1.6, -15.3], 0.05);
}

const coil = (P, a, b, y, r = 0.32) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(L / 0.42), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, pts = []; // barbed wire rolled out along the top of a wall
  for (let i = 0; i <= n * 6; i++) { const t = i / (n * 6), q = i / 6 * 6.283, s = r * (0.9 + 0.15 * Math.sin(i * 0.37)); pts.push([a[0] + dx * L * t - dz * Math.cos(q) * s, y + r + Math.sin(q) * s, a[1] + dz * L * t + dx * Math.cos(q) * s]); }
  for (let k = 0; k < pts.length - 1; k += 60) { const part = pts.slice(k, k + 61); if (part.length > 2) P.put('wire', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(part.map((p) => new THREE.Vector3(...p))), part.length - 1, 0.011, 3), part[0][0], part[0][2]); } };
function baseWalls(P) {
  for (const b of of(/^concrete$/)) { const [x0, y0, z0, x1, y1, z1] = b; box(P, 'concrete', x0, y0, z0, x1, y1, z1); box(P, 'concrete', x0 - 0.09, 0, z0, x1 + 0.09, 0.4, z1); box(P, 'concrete', x0 - 0.08, y1 - 0.02, z0, x1 + 0.08, y1 + 0.12, z1);
    const n = Math.max(1, Math.round((z1 - z0) / 4)); for (let k = 0; k <= n; k++) { const z = z0 + (z1 - z0 - 0.3) * k / n; box(P, 'concrete', x0 - 0.07, 0.4, z, x1 + 0.07, y1, z + 0.3); P.beam('steel', [26.5, y1 + 0.1, z + 0.15], [26.5, y1 + 0.85, z + 0.15], 0.05); } coil(P, [26.5, z0], [26.5, z1], y1 + 0.12); }
  for (const [z, d] of [[-44, -1], [-40, 1]]) for (let k = 0; k < 7; k++) { const y = 0.4 + k * 0.5, l = range(0.05, 0.24); P.beam('steel', [26.2 + rnd() * 0.6, y, z], [26.3 + rnd() * 0.5, y - range(0, 0.2), z - d * (l + 0.2)], 0.022); box(P, 'concrete', 26.05 + rnd() * 0.3, y - 0.2, z - (d > 0 ? l : 0), 26.95 - rnd() * 0.3, y + range(0, 0.25), z + (d > 0 ? 0 : l)); } // the breach
  for (const z of [-4.5, 4.5]) { const s = Math.sign(z); box(P, 'concrete', 25.75, 0, Math.min(z, z + s * 0.9), 27.25, 4.7, Math.max(z, z + s * 0.9)); for (const X of [26.5]) { P.beam('steel', [X, 4.7, z + s * 0.45], [X, 5.6, z + s * 0.45], 0.08); box(P, 'steel', X - 0.4, 5.5, z + s * 0.45 - 0.16, X + 0.1, 5.78, z + s * 0.45 + 0.16); box(P, 'lamp', X - 0.42, 5.53, z + s * 0.45 - 0.13, X - 0.4, 5.75, z + s * 0.45 + 0.13); } // the gate: leaves folded back against the wall
    box(P, 'door_iron', 27.1, 0.1, Math.min(z + s, z + s * 5), 27.2, 3.2, Math.max(z + s, z + s * 5)); }
  for (const b of of(/^boundary$/)) { const [x0, , z0, x1, , z1] = b, alongX = x1 - x0 > z1 - z0; box(P, 'concrete', x0, 0, z0, x1, 6, z1); const L = alongX ? x1 - x0 : z1 - z0, n = Math.round(L / 4), o = alongX ? (z0 < 0 ? z1 : z0) : x0, d = alongX ? (z0 < 0 ? 1 : -1) : -1;
    for (let k = 0; k <= n; k++) { const a = (alongX ? x0 : z0) + (L - 0.4) * k / n, p = Math.min(o, o + d * 0.14), q = Math.max(o, o + d * 0.14); if (alongX) box(P, 'concrete', a, 0, p, a + 0.4, 6.1, q); else box(P, 'concrete', p, 0, a, q, 6.1, a + 0.4); }
    if (alongX) { box(P, 'concrete', x0, 0, Math.min(o, o + d * 0.2), x1, 0.45, Math.max(o, o + d * 0.2)); coil(P, [x0, (z0 + z1) / 2], [x1, (z0 + z1) / 2], 6.1); } else { box(P, 'concrete', o - 0.2, 0, z0, o, 0.45, z1); coil(P, [(x0 + x1) / 2, z0], [(x0 + x1) / 2, z1], 6.1); } }
}
function shed(P) { // the open shed of the vehicle yard
  for (const b of of(/^warehouse$/)) { const [x0, y0, z0, x1, y1, z1] = b; box(P, 'sheet', x0, 0.5, z0, x1, y1, z1); box(P, 'concrete', x0 - 0.03, 0, z0 - 0.03, x1 + 0.03, 0.52, z1 + 0.03); }
  const [x0, , z0, x1, , z1] = of(/^roof$/)[0]; box(P, 'sheet', x0 - 0.3, 4.52, z0 - 0.4, x1 + 0.3, 4.6, z1 + 0.2);
  for (let x = x0 + 0.2; x < x1; x += 4.27) { box(P, 'steel', x - 0.08, 4.18, z0, x + 0.08, 4.52, z1); box(P, 'steel', x - 0.07, 0, z1 - 0.62, x + 0.07, 4.3, z1 - 0.42); P.beam('steel', [x, 3.4, z1 - 0.5], [x, 4.3, z1 - 1.6], 0.08); } for (let z = z0 + 0.3; z < z1; z += 2.2) box(P, 'steel', x0, 4.42, z, x1, 4.52, z + 0.1);
  for (const b of of(/^pole$/)) { if (b[4] !== 4.4) continue; const [a, , c, d, Y, f] = b; box(P, 'steel', a, 0, c, d, Y, f); box(P, 'concrete', a - 0.12, 0, c - 0.12, d + 0.12, 0.3, f + 0.12); }
  box(P, 'steel', x0, 4.1, z0 + 0.1, x1, 4.4, z0 + 0.3);
}
function stand(P) { // the sniper's: poles, a floor of boards, a low wall of boards; braces only above people's heads (nothing drawn there is solid)
  for (const b of of(/^pole$/)) if (b[4] === 5.4) upright(P, 'beam', ...b.slice(0, 6)); for (const b of of(/^planks$/)) if (b[1] > 5 && b[1] < 6.5) lying(P, 'timber', ...b.slice(0, 6), b[3] - b[0] > 1);
  const X = [-42.2, -39.8], Z = [24.8, 27.2]; for (const z of Z) { P.beam('beam', [X[1], 2.7, z], [X[0], 5.2, z], 0.1); } for (const x of X) { P.beam('beam', [x, 2.6, Z[0]], [x, 5.2, Z[1]], 0.1); P.beam('beam', [x, 2.65, Z[0]], [x, 2.65, Z[1]], 0.12); }
  for (const [x, z] of [[-42.3, 24.7], [-39.7, 24.7], [-42.3, 27.3], [-39.7, 27.3]]) P.beam('beam', [x, 5.6, z], [x, 7.9, z], 0.1); flat(P, 'sheet', [[-42.7, 7.8, 27.7], [-39.3, 7.95, 27.7], [-39.3, 7.95, 24.3], [-42.7, 7.8, 24.3]], 2.4);
}
function trench(P) {
  const hut = HOUSES.find((h) => h.type === 'planks'), [x0, z0, x1, z1] = hut.box; walls(P, hut, 'timber', 'timber'); openings(P, hut, { shutters: false }); P.box('floor_wood', x0, -0.05, z0, x1, 0.012, z1, 1);
  lying(P, 'timber', x0 - 0.2, 2.7, z0 - 0.2, x1 + 0.2, 2.86, z1 + 0.2, true); for (let x = x0 + 0.5; x < x1; x += 1) lying(P, 'beam', x, 2.52, z0 + 0.3, x + 0.14, 2.7, z1 - 0.3, false); box(P, 'earth', x0, 2.86, z0, x1, 3.1, z1);
  for (const x of [x0, x1 - 0.14]) for (const z of [z0 - 0.05, -3, z1 - 0.1]) if (!(x > -93 && z === -3)) upright(P, 'beam', x - 0.02, 0, z, x + 0.16, 2.7, z + 0.15);
  for (const [a, , c, b, h, d] of of(/^sand$/)) if (h > 2) { lying(P, 'timber', a + 0.03, 0, c, b - 0.03, h - 0.78, d, false); for (let z = c; z < d; z += 1.95) for (const x of [a, b - 0.12]) P.tube('beam', x + 0.06, 0, h - 0.66 + rnd() * 0.12, Math.min(z + 0.1, d - 0.1), 0.075, 7); } // boards and stakes hold the earth, sandbags on top
  for (let z = -40; z < 41; z += 1.9) { const x = -90.4 + 0.25 * Math.sin(z * 0.2), t = 0.05 * Math.sin(z * 3); for (let k = 0; k < 7; k++) P.put('timber', new THREE.BoxGeometry(0.8, 0.035, 0.16).rotateY(t + range(-0.05, 0.05)).translate(x, 0.075, z + k * 0.25), x, z); for (const s of [-0.3, 0.3]) P.beam('beam', [x + s, 0.03, z - 0.1], [x + s, 0.03, z + 1.62], 0.06); } // duckboards
}
function paper() { // the staff's map of the ground, and a typed sheet: two halves of one picture
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d'); x.fillStyle = '#b9ab86'; x.fillRect(0, 0, 768, 512); x.lineWidth = 1.2; for (let k = 0; k < 26; k++) { x.strokeStyle = 'rgba(110,78,44,.5)'; x.beginPath(); const a = range(0, 768), b = range(0, 512), r = range(20, 120); for (let i = 0; i <= 40; i++) { const t = i / 40 * 6.283, q = r * (1 + 0.25 * Math.sin(t * 3 + k) + 0.1 * Math.sin(t * 5)); x.lineTo(a + Math.cos(t) * q * 1.5, b + Math.sin(t) * q); } x.stroke(); }
  x.strokeStyle = 'rgba(40,50,60,.25)'; for (let k = 0; k < 768; k += 64) { x.strokeRect(k, 0, 0, 512); x.strokeRect(0, k, 768, 0); } const at = (X, Z) => [(X + 100) / 200 * 768, (Z + 60) / 120 * 512]; x.fillStyle = '#3b332a'; for (const { box: [a, b, d, e] } of HOUSES) { const [p, q] = at(a, b), [r, s] = at(d, e); x.fillRect(p, q, r - p, s - q); }
  x.strokeStyle = '#a02318'; x.lineWidth = 5; x.beginPath(); x.arc(...at(...PLACES.helipad), 26, 0, 7); x.stroke(); x.beginPath(); x.moveTo(...at(-60, -40)); x.quadraticCurveTo(...at(-48, 0), ...at(-62, 44)); x.stroke(); x.strokeStyle = '#1f3e74'; x.beginPath(); x.moveTo(...at(-20, 0)); x.lineTo(...at(24, 0)); x.stroke();
  x.fillStyle = 'rgba(60,42,20,.13)'; for (let k = 1; k < 4; k++) x.fillRect(k * 192 - 2, 0, 4, 512); x.fillRect(0, 254, 768, 4); x.fillStyle = '#c3bba6'; x.fillRect(768, 0, 256, 512); x.fillStyle = '#34302a'; for (let y = 50; y < 460; y += 17) if (rnd() < 0.86) for (let X = 796; X < 985;) { const w = range(8, 34); if (X + w < 1000) x.fillRect(X, y, w, 5); X += w + 6; }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const m = new THREE.MeshStandardMaterial({ map: t, roughness: 1 }); m.name = 'paper'; return m;
}
const sheetOf = (P, x, z, w, d, a, y, map) => { const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setX(i, map ? uv.getX(i) * 0.75 : 0.75 + uv.getX(i) * 0.25); P.put('paper', g.rotateY(a).translate(x + w / 2, y, z + d / 2), x, z); };
function furniture(P) { // the radio room's table: the set, the map, a lamp; what is left in the houses lies on the floor
  const [x0, , z0, x1, , z1] = of(/^table$/)[0]; lying(P, 'timber', x0, 0.74, z0, x1, 0.8, z1, true); lying(P, 'timber', x0 + 0.05, 0, z1 - 0.12, x1 - 0.05, 0.74, z1 - 0.08, true); for (const x of [x0 + 0.04, x1 - 0.1]) { upright(P, 'beam', x, 0, z0 + 0.04, x + 0.06, 0.74, z1); } lying(P, 'timber', x0 + 0.06, 0.1, z0 + 0.1, x1 - 0.06, 0.74, z1 - 0.12, true);
  box(P, 'door_iron', x1 - 0.85, 0.8, z1 - 0.42, x1 - 0.1, 1.22, z1 - 0.06); box(P, 'dark', x1 - 0.8, 0.86, z1 - 0.435, x1 - 0.42, 1.16, z1 - 0.42); for (let k = 0; k < 6; k++) P.put('steel', new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10).rotateX(Math.PI / 2).translate(x1 - 0.34 + (k % 3) * 0.09, 0.93 + (k > 2 ? 0.14 : 0), z1 - 0.43), x1, z1); box(P, 'lamp', x1 - 0.76, 1.04, z1 - 0.44, x1 - 0.46, 1.1, z1 - 0.434);
  P.beam('steel', [x1 - 0.2, 1.22, z1 - 0.2], [x1 - 0.18, 2.6, z1 - 0.16], 0.012); P.beam('dark', [x1 - 0.3, 0.81, z1 - 0.55], [x1 - 0.12, 0.83, z1 - 0.6], 0.05); sheetOf(P, x0 + 0.12, z0 + 0.1, 1.05, 0.68, 0.06, 0.804, 1); sheetOf(P, x0 + 1.22, z0 + 0.12, 0.21, 0.3, -0.25, 0.803, 0); sheetOf(P, x0 + 1.3, z0 + 0.3, 0.21, 0.3, 0.2, 0.806, 0); sheetOf(P, 62.7, -14.6, 2.1, 1.2, 0.03, 1.104, 1); sheetOf(P, 65, -14.4, 0.21, 0.3, 0.3, 1.104, 0); sheetOf(P, 65.2, -13.9, 0.21, 0.3, -0.2, 1.104, 0);
  for (const h of HOUSES.filter((q) => /^house/.test(q.type))) { const [a, c, b, d] = h.box; for (let k = 0; k < 9; k++) { const x = range(a + 1, b - 1), z = range(c + 1, d - 1), l = range(0.5, 1.7), t = rnd() * 3.14; P.beam(rnd() < 0.5 ? 'charred' : 'beam', [x - Math.cos(t) * l / 2, 0.05, z - Math.sin(t) * l / 2], [x + Math.cos(t) * l / 2, 0.05 + 0.12 * rnd(), z + Math.sin(t) * l / 2], range(0.05, 0.13), 0.05); } }
}

// ---------- sandbags: [x, y, z, [turns], [sizes], colour], sown by the hundred
export function sandbags(root, N) {
  const m = photoDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 'fabric_leather_02', { scale: 1.6, amount: 0.75, tint: 0, relief: 0.8 }); paint(m, 'sack', 'c *= 0.6 + 0.65 * wn(q * 2.6 + 4.0); c = mix(c, vec3(0.075, 0.062, 0.045), smoothstep(0.45, 0.8, wn(q * 0.8) + 0.3 * (1.0 - smoothstep(0.0, 0.5, wP.y))) * 0.6);'); m.name = 'sacking';
  const tones = [0x645c4c, 0x595244, 0x6b6251, 0x4e4a3f, 0x5e5546].map((c) => new THREE.Color(c)), bags = [], H = 0.162;
  const row = (y, a0, a1, d, alongX, shift) => { const n = Math.max(1, Math.round((a1 - a0) / 0.52)), w = (a1 - a0) / n; for (let k = 0; k < n; k++) { const a = Math.min(a1 - w * 0.42, Math.max(a0 + w * 0.42, a0 + (k + 0.5 + shift) * w)); bags.push([alongX ? a : d, y + range(-0.008, 0.008), alongX ? d : a, [range(-0.04, 0.04), (alongX ? 0 : Math.PI / 2) + range(-0.09, 0.09), range(-0.04, 0.04)], [w * range(1.02, 1.12), H * 1.28, 0.34 * range(0.95, 1.08)], tones[Math.floor(rnd() * 5)]]); } };
  const P = new Pieces();
  for (const [x0, , z0, x1, h, z1] of of(/^sand$/)) { const alongX = x1 - x0 > z1 - z0, from = h > 2 ? h - 0.81 : 0, n = Math.round((h - from) / H), [a0, a1, d0, d1] = alongX ? [x0, x1, z0, z1] : [z0, z1, x0, x1], mid = (d0 + d1) / 2;
    box(P, 'earth', x0 + 0.12, from, z0 + 0.12, x1 - 0.12, h - 0.1, z1 - 0.12); for (let k = 0; k < n; k++) { const y = from + (k + 0.5) * H, s = k % 2 ? 0.25 : -0.25; row(y, a0, a1, d0 + 0.16, alongX, s); row(y, a0, a1, d1 - 0.16, alongX, -s); if (k === n - 1) row(y, a0 + 0.1, a1 - 0.1, mid, alongX, s); else if (h < 2) for (const a of [a0 + 0.16, a1 - 0.16]) row(y, mid - 0.2, mid + 0.2, a, !alongX, 0); } }
  { const [x0, z0, x1, z1] = HOUSES.find((h) => h.type === 'planks').box; for (const z of [z0 + 0.1, z1 - 0.1]) for (const k of [0, 1]) row(3 + k * H, x0, x1, z, true, k / 2); for (const x of [x0 + 0.1, x1 - 0.1]) for (const k of [0, 1]) row(3 + k * H, z0, z1, x, false, k / 2); } // on the dugout's roof
  { const [x0, z0, x1, z1] = [47.6, -22.3, 72.3, 10.3], y = 4.02; for (const k of [0, 1, 2]) { row(y + (k + 0.5) * H, z0, z0 + 7, x0 + 0.35, false, k / 2); row(y + (k + 0.5) * H, -5, 3, x0 + 0.35, false, k / 2); row(y + (k + 0.5) * H, x1 - 6, x1, z1 - 0.35, true, k / 2); } }
  const group = new THREE.Group(); group.name = 'sandbags'; for (const v of [0, 1]) sower(group, 24)('sandbags', N.shape[`sack${v}_sack`], m, bags.filter((_, i) => (i * 7 % 5 < 2) === !v), { seen: 300 }); for (const o of group.children) { o.castShadow = true; } P.add(group, materials()); root.add(group);
}

// ---------- beyond: the bank of earth round the field, dead trees on it, hills in the haze
export function beyond(root, earth, N) {
  const group = new THREE.Group(); group.name = 'beyond'; root.add(group); const n2 = (a, b) => { const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); }, i = Math.floor(a), j = Math.floor(b), u = (a - i) ** 2 * (3 - 2 * (a - i)), v = (b - j) ** 2 * (3 - 2 * (b - j)); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
  const profile = [[-0.2, -0.05], [0, 0.3], [0.06, 0.75], [0.1, 1.2], [0.14, 1.7], [0.2, 2.2], [0.26, 2.75], [0.32, 3.3], [0.4, 3.9], [0.5, 4.5], [0.66, 5.1], [0.95, 5.65], [1.6, 6.05], [4, 6.4], [10, 6.8], [24, 7.6], [60, 9.5]], face = 12;
  // the way round it: from the base in the north, west, and back in the south; each point with the direction outwards
  const way = []; for (let x = 26.4; x > -99; x -= 0.6) way.push([x, -WIDE, 0, -1]); for (let k = 1; k < 5; k++) { const a = k / 5 * Math.PI / 2; way.push([-99, -WIDE, -Math.sin(a), -Math.cos(a)]); } for (let z = -WIDE; z < WIDE; z += 0.6) way.push([-99, z, -1, 0]); for (let k = 1; k < 5; k++) { const a = k / 5 * Math.PI / 2; way.push([-99, WIDE, -Math.cos(a), Math.sin(a)]); } for (let x = -99; x < 27; x += 0.6) way.push([Math.min(x, 26.4), WIDE, 0, 1]);
  const pos = [], uv = [], idx = [], K = profile.length; way.forEach(([x, z, nx, nz], i) => profile.forEach(([d, y], k) => { const s = x + z * 1.7 + 200, up = Math.min(1, k / 6), gully = Math.max(0, 1 - Math.abs(n2(s * 0.5 + 0.5 * n2(s, y), 3) - 0.5) * 9), w = k > 0 && k <= face ? up * ((n2(s * 0.24, y * 0.3) - 0.45) * 1.1 + 0.55 * gully) + (n2(s * 0.8, y * 1.3) - 0.5) * 0.32 + (n2(s * 2.3, y * 3.1) - 0.5) * 0.16 : 0, D = Math.max(-0.22, d + w), Y = y + (k > 7 ? (n2(s * 0.3, k > face ? k : 1) - 0.5) * (k > face + 1 ? 2.4 : 1.1) * Math.min(1, (k - 7) / 4) : 0), X = x + nx * D, Z = z + nz * D; pos.push(X, Y, Z); uv.push((X + 0.8 * Y) / 2.4, (Z + 0.6 * Y) / 2.4); if (i && k) { const a = (i - 1) * K + k - 1, b = i * K + k - 1; idx.push(a, a + 1, b, b, a + 1, b + 1); } }));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const bank = new THREE.Mesh(g, earth); bank.name = 'bank'; bank.receiveShadow = true; group.add(bank);
  // trees shot to pieces
  const sow = sower(group, 60); for (let v = 0; v < 5; v++) { const list = []; for (let k = 0; k < 13; k++) { const [x, z, nx, nz] = way[Math.floor(rnd() * way.length)], d = range(1.8, 9) + rnd() ** 2 * 45; list.push([x + nx * d + nz * range(-2, 2), 5.9 + d * 0.05, z + nz * d + nx * range(-2, 2), [range(-0.1, 0.1), rnd() * 6.3, range(-0.1, 0.1)], Array(3).fill(range(0.7, 1.25))]); }
    for (let k = 0; k < 4; k++) list.push([range(30, 130), -0.2, (rnd() < 0.5 ? -1 : 1) * range(66, 120), [0, rnd() * 6.3, 0], Array(3).fill(range(0.9, 1.5))], [range(108, 170), -0.2, range(-80, 80), [0, rnd() * 6.3, 0], Array(3).fill(range(0.9, 1.5))]); sow('dead_trees', N.shape[`tree${v}_bark`], barkMat(), list, { seen: 500 }); }
  const scrub = []; for (let k = 0; k < 95; k++) { const [x, z, nx, nz] = way[Math.floor(rnd() * way.length)], d = range(1.4, 7); scrub.push([x + nx * d + nz * range(-1, 1), 5.95 + d * 0.05, z + nz * d + nx * range(-1, 1), range(0.7, 1.25)]); } const twigs = bushes(root, N, scrub);
  const hill = (R, H, color, s) => { const q = [], ix = []; for (let i = 0; i <= 96; i++) { const a = i / 96 * 6.2832, h = H * (0.5 + 0.4 * n2(Math.cos(a) * 5 + s + 9, Math.sin(a) * 5 + 9) + 0.14 * n2(Math.cos(a) * 19 + 30, Math.sin(a) * 19 + 30)); q.push(Math.cos(a) * R, -2, Math.sin(a) * R, Math.cos(a) * R, h, Math.sin(a) * R); if (i) { const b = i * 2; ix.push(b - 2, b, b - 1, b - 1, b, b + 1); } } const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); e.setIndex(ix); const m = new THREE.Mesh(e, new THREE.MeshBasicMaterial({ color, fog: false, side: THREE.DoubleSide })); m.name = 'hills'; group.add(m); };
  hill(400, 30, 0x97958e, 1); hill(330, 20, 0x84827a, 5);
  // smoke: two houses and the church still burn under their roofs, a truck in the yard; and fires far behind the front
  group.add(flames([[-7.5, 0.72, 41, 2.3, 2.1, 20], [-50, 1.15, 7.2, 1.2, 1.5, 10], [-50, 1.3, 10.6, 1.9, 1.5, 12]]));
  group.add(smoke([[-7.5, 1.9, 41, 1.0, 36, 0.95, 60, 16, 1], [-14, 9.2, -43, 1.3, 38, 0.85, 50, 17, 0.5], [4.5, 5, 16.5, 0.8, 22, 0.6, 34, 13, 0.35], [-33, 5, -13, 0.6, 16, 0.45, 26, 12, 0.2], [-50, 2, 9.4, 0.8, 20, 0.95, 36, 12, 0.9],
    [250, 0, -130, 7, 120, 0.9, 34, 42, 0], [215, 0, 150, 5, 90, 0.8, 30, 38, 0], [110, 0, -270, 6, 110, 0.85, 32, 42, 0], [-230, 0, -175, 5, 95, 0.85, 30, 38, 0], [-150, 0, 270, 4, 80, 0.75, 26, 36, 0]]));
  return twigs;
}

// what stands in the rooms, from Blender
export async function furnish(root) {
  const { scene } = await new GLTFLoader().loadAsync('/models/deadfront/furniture.glb'), shape = {}, P = new Pieces(), m4 = new THREE.Matrix4(); scene.traverse((o) => { if (o.isMesh) shape[o.name] = o.geometry; });
  FURNITURE.forEach(([kind, x, z, b], i) => { const t = { n: Math.PI, w: -Math.PI / 2, s: 0, e: Math.PI / 2 }[b], d = 0.03, down = kind === 'chair' && i % 3 === 0;
    m4.makeRotationY(t + (kind === 'chair' ? 0.5 * Math.sin(i * 7) : 0)).setPosition(x + { w: d, e: -d }[b] || x, 0, 0); m4.setPosition(x + (b === 'w' ? d : b === 'e' ? -d : 0), down ? 0.24 : 0, z + (b === 'n' ? d : b === 's' ? -d : 0)); if (down) m4.multiply(new THREE.Matrix4().makeRotationZ(1.5)).multiply(new THREE.Matrix4().makeTranslation(0, -0.25, 0)); // some chairs have fallen over
    for (const k of ['wood', 'iron', 'cloth', 'tin']) { const g = shape[`${kind}_${k}`]; if (g) P.put('f_' + k, g.clone().applyMatrix4(m4), x, z); } });
  // what came down with the roofs lies under their holes, knee-high at most: plaster, laths, tiles (the factory's heaps, tools/blender/build_spoil.py)
  const M = materials(), heap = {}; (await new GLTFLoader().loadAsync('/models/props/spoil.glb')).scene.traverse((o) => { if (o.isMesh) heap[o.name] = o.geometry; });
  for (const [k, name, color] of [['earth', 'concrete_debris', 0x9c968e], ['stone', 'concrete_debris', 0xd6cfc2], ['brick', 'concrete_debris', 0xa8553f]]) { const m = M['spoil_' + k] ||= lampLit(new THREE.MeshStandardMaterial({ map: photo(name).map, color, roughness: 1, vertexColors: true })); m.name = 'spoil_' + k; }
  for (const h of HOUSES) if (h.hits && /^house/.test(h.type)) { const [x0, z0, x1, z1] = h.box, al = ridgeAlongX(...h.box), half = (al ? z1 - z0 : x1 - x0) / 2, mid = al ? (z0 + z1) / 2 : (x0 + x1) / 2;
    h.hits.forEach(([a, q, s, r], i) => { const d = mid + s * half * (1 - q), x = Math.max(x0 + 1.4, Math.min(x1 - 1.4, al ? a : d)), z = Math.max(z0 + 1.4, Math.min(z1 - 1.4, al ? d : a)); if (MAP_BOXES.some((b) => b[1] < 0.5 && b[4] > 0.3 && x > b[0] - 0.6 && x < b[3] + 0.6 && z > b[2] - 0.6 && z < b[5] + 0.6)) return;
      const R = 0.75 + r * 0.28; m4.makeRotationY(i * 2.1 + x).setPosition(x, 0.01, z).multiply(new THREE.Matrix4().makeScale(R, 0.85, R)); for (const k of ['earth', 'stone', 'brick']) { const g = heap[`heap${i % 3}_${k}`]; if (g) P.put('spoil_' + k, g.clone().applyMatrix4(m4), x, z); }
      for (let k = 0; k < 6; k++) { const t = k * 1.1 + i, l = 0.5 + 0.5 * Math.abs(Math.sin(k * 5 + i)); P.beam(k % 2 ? 'charred' : 'beam', [x + Math.cos(t) * 0.3 * R, 0.3, z + Math.sin(t) * 0.3 * R], [x + Math.cos(t + 0.5) * (0.5 + l) * R, 0.06, z + Math.sin(t + 0.5) * (0.5 + l) * R], 0.05, 0.03); } }); }
  const g = new THREE.Group(); g.name = 'furniture'; root.add(g); P.add(g, M);
}

function rooms(P) {
  for (const [a, b, c, d] of PARTITIONS) { const alongX = c - a > d - b, l0 = alongX ? a : b, l1 = alongX ? c : d, far = alongX ? (HOUSES.some((h) => Math.abs(h.box[0] + 0.35 - a) < 0.05) ? 1 : -1) : (HOUSES.some((h) => Math.abs(h.box[1] + 0.35 - b) < 0.05) ? 1 : -1);
    for (let l = l0; l < l1 - 0.01;) { const e = Math.min(l1, l + range(0.22, 0.5)), t = far > 0 ? (e - l0) / (l1 - l0) : (l1 - l) / (l1 - l0), y = Math.max(0.7, 3.2 - Math.max(0, t - 0.35) * range(1.6, 3.9)); if (alongX) box(P, 'inner', l, 0, b, e, y, d); else box(P, 'inner', a, 0, l, c, y, e); l = e; } }
  for (let z = -18.5; z < 9; z += 3.9) { box(P, 'bunker_in', 48.3, 3.28, z - 0.17, 58.02, 3.62, z + 0.17); if (Math.abs(z + 5.2) > 0.6) box(P, 'bunker_in', 58.33, 3.28, z - 0.17, 71.7, 3.62, z + 0.17); for (const x of [48.34, 57.72]) box(P, 'bunker_in', x, 0, z - 0.17, x + 0.28, 3.3, z + 0.17); }
  P.put('f_tin0', new THREE.CylinderGeometry(0.21, 0.21, 29, 14).rotateX(Math.PI / 2).translate(49.3, 3.05, -6), 49, -6); for (let z = -20; z < 9; z += 1.95) P.put('steel', new THREE.CylinderGeometry(0.225, 0.225, 0.05, 14).rotateX(Math.PI / 2).translate(49.3, 3.05, z), 49, z);
  P.put('f_tin0', new THREE.CylinderGeometry(0.17, 0.17, 12.6, 14).rotateZ(Math.PI / 2).translate(65, 3.0, -20.9), 65, -21); for (const [x, y, z, k, turn] of [[57.985, 2.25, -12.65, 0, -1], [58.37, 2.2, -8.75, 1, 1], [63.5, 2.2, -21.63, 2, 0], [48.37, 2.2, -12.65, 3, 1], [57.985, 2.2, -0.95, 4, -1]]) { const g = new THREE.PlaneGeometry(1.5, 0.5), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setY(i, 1 - (k + 1 - uv.getY(i)) / 5); if (turn) g.rotateY(turn * Math.PI / 2); P.put('stencil', g.translate(x, y, z), x, z); }
}
function stencils() { const c = document.createElement('canvas'); c.width = 384; c.height = 640; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; ['MAP ROOM \u2192', 'COMMAND', 'NO SMOKING', 'SECTION 2', '\u2190 QUARTERS'].forEach((t, i) => { x.font = '800 58px Archivo, Arial, sans-serif'; x.fillText(t, 192, i * 128 + 64, 360); });
  x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 2600; i++) { x.globalAlpha = Math.random() * 0.8; x.fillRect(Math.random() * 384, Math.random() * 640, 1 + Math.random() * 5, 1 + Math.random() * 3); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

export function buildBase(root) {
  const P = new Pieces(), M = materials(); village(P); rooms(P); church(P); bunker(P); baseWalls(P); shed(P); stand(P); trench(P); furniture(P);
  const g = new THREE.Group(); g.name = 'deadfront_build'; root.add(g); P.add(g, M); for (const o of g.children) if (o.material === M.lamp || o.material === M.wire) o.castShadow = false;
}
