// Map v2: the metro, abandoned. Visual only: nothing here has collision, and nothing standing is taller than
// 0.5 m, so it never looks like cover that isn't there.
//  - the two stairwells: steps broken out here and there (the nosing gone, the edge knocked off, the pieces
//    lying a step lower), thick cracks and rust/rain streaks down the walls, spray paint, weeds in the
//    corners and creepers hanging over the top
//  - the station (metro.glb, unlit baked lighting): the train rusting through, sprayed all along its side,
//    the platform wall tagged and cracked, the floor cracked and stained, weeds along the wall and the edge,
//    creepers hanging off the train and the wall
// Graffiti, plants and creepers are drawn on canvases here: random words, colours and styles every time.
import { noiseLookup } from './noise_tex.js';
import * as THREE from 'three';
import { photoDetail } from './photo_tex.js';
import { stationUni, STATION_GLSL, inWell, LAMP } from './station_light.js';

let seed = 91;
// Station and factory are dressed when their models arrive, in either order: each starts its dice at a number of its own,
// or the paint on the walls would differ from one load to the next.
export const dice = (n) => { seed = n; };
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const range = (a, b) => a + (b - a) * rnd();
const pickOne = (a) => a[Math.floor(rnd() * a.length)];

// steps j = 0 (bottom, |z| 22..22.5) .. 19 (top, |z| 31.5..32) of the stairwell on side s; tread top -4.75 + .25 j
export const brokenStep = (s, j) => j > 0 && j < 19 && ((j * 7 + (s > 0 ? 3 : 11)) % 6 === 0 || (j * 13 + (s > 0 ? 5 : 2)) % 9 === 0 || (j * 5 + (s > 0 ? 1 : 4)) % 4 === 0 || (j * 11 + (s > 0 ? 2 : 7)) % 7 === 0); // over half of them, after twenty years
const tread = (j) => -4.75 + 0.25 * j;
const floorAt = (az) => tread(Math.max(0, Math.min(19, Math.floor((az - 22) / 0.5)))); // stair floor under |z| = az

const multiply = (map, layer) => new THREE.MeshBasicMaterial({
  map, transparent: true, depthWrite: false, toneMapped: false, fog: false,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
  polygonOffset: true, polygonOffsetFactor: -2 - layer, polygonOffsetUnits: -4 - 2 * layer,
});
const cellUV = (g, v, cols, rows) => { // map a quad onto one cell of a cols x rows atlas
  const uv = g.attributes.uv, u0 = (v % cols) / cols, v0 = 1 - (Math.floor(v / cols) + 1) / rows;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) / cols, v0 + uv.getY(i) / rows);
  return g;
};

// ---------------------------------------------------------------- canvases
function noiseGrid(w, h) { // cheap smooth noise: a coarse random grid, sampled bilinearly
  const g = new Float32Array((w + 1) * (h + 1)).map(() => rnd());
  return (x, y) => {
    const ix = Math.min(w - 1, Math.floor(x)), iy = Math.min(h - 1, Math.floor(y)), fx = x - ix, fy = y - iy;
    const a = g[iy * (w + 1) + ix], b = g[iy * (w + 1) + ix + 1], c = g[(iy + 1) * (w + 1) + ix], d = g[(iy + 1) * (w + 1) + ix + 1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}
const WORDS = ['RIOT', 'NO EXIT', 'ZONE 9', 'KRAK', 'DEAD END', 'RUN', 'GHOST', 'LOST', 'DMZ', 'NOMAD', 'TOXIC', 'REKT', 'HOPE',
  'OUT', 'RATS', 'VANDAL', 'WAKE UP', 'KAOS', 'ZERO', 'LINE 9', 'NO TRAINS', 'STAY OUT', 'BURN', 'SKULL', 'VEX', 'DUSK', 'K9',
  'ECHO', 'GONE', 'FREE', 'REVOLT', 'DANGER', 'TUNNEL', 'OMEN', 'WASTED', 'ASH'];
const tagName = () => { const c = 'ABCDEFGHKLMNPRSTVWXYZ'; let s = ''; for (let i = 0, n = 3 + Math.floor(rnd() * 3); i < n; i++) s += c[Math.floor(rnd() * c.length)]; return rnd() < 0.4 ? s + Math.floor(rnd() * 99) : s; };
const PAINT = ['#c8322a', '#e6e0cc', '#161616', '#2a62c4', '#e2ae1c', '#2c9a4a', '#b8389a', '#ee6a1a', '#66c8dc', '#f2f2f2', '#8a1a1a'];

export function graffitiAtlas(cols = 4, rows = 2, C = 512) {
  const cv = document.createElement('canvas'); cv.width = cols * C; cv.height = rows * C;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.lineJoin = 'round'; g.lineCap = 'round';
  for (let i = 0; i < cols * rows; i++) {
    const ox = (i % cols) * C, oy = Math.floor(i / cols) * C, style = i % 4;
    const fill = pickOne(PAINT); let line = pickOne(PAINT); while (line === fill) line = pickOne(PAINT);
    g.save(); g.beginPath(); g.rect(ox, oy, C, C); g.clip();
    g.translate(ox + C / 2, oy + C / 2); g.rotate(range(-0.16, 0.12));
    g.shadowColor = fill; g.shadowBlur = 5; // overspray
    const drips = (x0, x1, y, col, n) => { g.strokeStyle = col; for (let k = 0; k < n; k++) { const x = range(x0, x1), l = range(15, 110); g.lineWidth = range(3, 7); g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + range(-2, 2), y + l); g.stroke(); g.beginPath(); g.arc(x, y + l + 2, g.lineWidth * 0.8, 0, 7); g.fillStyle = col; g.fill(); } };
    if (style === 0 || style === 2) { // throw-up: fat letters, an outline, drips
      const word = style === 0 ? tagName() : pickOne(WORDS);
      g.font = `900 140px Impact, "Arial Black", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const w = g.measureText(word).width, k = Math.min(1.6, 440 / w); g.scale(k, k * range(1, 1.5));
      g.lineWidth = 20; g.strokeStyle = line; g.strokeText(word, 0, 0);
      g.fillStyle = fill; g.fillText(word, 0, 0);
      if (rnd() < 0.6) { g.lineWidth = 3; g.strokeStyle = '#f4f4f0'; g.shadowBlur = 0; g.strokeText(word, -3, -3); }
      g.setTransform(1, 0, 0, 1, 0, 0); g.translate(ox + C / 2, oy + C / 2);
      drips(-200, 200, 60, fill, 4 + Math.floor(rnd() * 6));
    } else if (style === 1) { // tag: thin handstyle, a swoosh
      const word = tagName().toLowerCase();
      g.font = `italic 700 150px "Segoe Script", "Brush Script MT", "Comic Sans MS", cursive`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const w = g.measureText(word).width, k = Math.min(1.4, 450 / w); g.scale(k, k);
      g.lineWidth = 7; g.strokeStyle = fill; g.strokeText(word, 0, 0);
      g.beginPath(); g.moveTo(-200, 70); g.bezierCurveTo(-60, 120, 80, 40, 220, 90); g.stroke();
      g.setTransform(1, 0, 0, 1, 0, 0); g.translate(ox + C / 2, oy + C / 2);
      drips(-160, 160, 40, fill, 2 + Math.floor(rnd() * 4));
    } else { // slogan: two lines, plain spray, an arrow or an X
      const a = pickOne(WORDS), b = pickOne(WORDS);
      g.font = `bold 92px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fill;
      const k = Math.min(1, 470 / Math.max(g.measureText(a).width, g.measureText(b).width)); g.scale(k, k);
      g.fillText(a, 0, -60); if (rnd() < 0.7) g.fillText(b, 0, 50);
      g.setTransform(1, 0, 0, 1, 0, 0); g.translate(ox + C / 2, oy + C / 2);
      g.strokeStyle = line; g.lineWidth = 12;
      if (rnd() < 0.5) { g.beginPath(); g.moveTo(-150, 150); g.lineTo(150, 150); g.lineTo(115, 120); g.moveTo(150, 150); g.lineTo(115, 180); g.stroke(); }
      else { g.beginPath(); g.moveTo(-210, -190); g.lineTo(210, 190); g.moveTo(210, -190); g.lineTo(-210, 190); g.stroke(); }
      drips(-180, 180, 90, fill, 3);
    }
    g.restore();
  }
  // weathered: faded in patches, flaked, scrubbed
  const img = g.getImageData(0, 0, cv.width, cv.height), d = img.data, n = noiseGrid(cols * 10, rows * 10), f = noiseGrid(cols * 64, rows * 64);
  for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) {
    const i = (y * cv.width + x) * 4; if (!d[i + 3]) continue;
    const fade = Math.min(1, Math.max(0, 0.35 + 0.9 * n(x / C * 10 / 1, y / C * 10 / 1))), flake = f(x / 8, y / 8) > 0.82 ? 0.15 : 1;
    d[i + 3] *= fade * flake * (0.85 + 0.15 * Math.random());
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function plantAtlas(C = 256) { // 2x2: grass tuft, leafy weed, dry grass, fern; alpha
  const cv = document.createElement('canvas'); cv.width = cv.height = 2 * C;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.lineCap = 'round';
  const greens = ['#3d5a22', '#52702a', '#2f4a1c', '#6a7a30', '#44602a'], dry = ['#8a7a4a', '#9a8656', '#6e6038', '#a89462'];
  for (let v = 0; v < 4; v++) {
    const ox = (v % 2) * C + C / 2, oy = Math.floor(v / 2) * C + C - 4;
    const pal = v === 2 ? dry : greens;
    if (v === 1) { // stems with leaves
      for (let k = 0; k < 7; k++) {
        let x = ox + range(-30, 30), y = oy; const lean = range(-0.6, 0.6), h = range(90, 200);
        g.strokeStyle = pickOne(pal); g.lineWidth = 3; g.beginPath(); g.moveTo(x, y);
        for (let t = 0; t < h; t += 20) {
          x += lean * 8 + range(-3, 3); y -= 20; g.lineTo(x, y);
          g.save(); g.fillStyle = pickOne(pal); g.translate(x, y); g.rotate(range(-1.4, 1.4)); g.beginPath(); g.ellipse(14, 0, 16, 6, 0, 0, 7); g.fill(); g.restore();
        }
        g.stroke();
      }
    } else if (v === 3) { // fern fronds
      for (let k = 0; k < 6; k++) {
        const a = range(-1.1, 1.1) - Math.PI / 2, len = range(110, 200); g.strokeStyle = pickOne(pal); g.fillStyle = g.strokeStyle; g.lineWidth = 3;
        for (let t = 0; t < len; t += 9) {
          const bend = a + (t / len) * 0.6 * Math.sign(a + Math.PI / 2 || 1), x = ox + Math.cos(bend) * t, y = oy + Math.sin(bend) * t * 0.95, l = 22 * (1 - t / len) + 4;
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(bend - 1.2) * l, y + Math.sin(bend - 1.2) * l); g.moveTo(x, y); g.lineTo(x + Math.cos(bend + 1.2) * l, y + Math.sin(bend + 1.2) * l); g.stroke();
        }
      }
    } else { // blades fanning up from a clump
      for (let k = 0; k < 70; k++) {
        const x0 = ox + range(-24, 24), h = range(60, C - 20), a = range(-0.7, 0.7);
        g.strokeStyle = pickOne(pal); g.lineWidth = range(1.5, 4);
        g.beginPath(); g.moveTo(x0, oy); g.quadraticCurveTo(x0 + a * h * 0.3, oy - h * 0.6, x0 + a * h * 0.8 + range(-10, 10), oy - h); g.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function vineTexture(W = 512, H = 1024) { // creepers hanging from the top edge; alpha
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.lineCap = 'round';
  const pal = ['#2e4a1c', '#3f5e22', '#24391a', '#56692c', '#6a5a30'];
  for (let k = 0; k < 16; k++) {
    let x = range(20, W - 20), y = 0; const len = range(H * 0.3, H * 0.98), sway = range(-0.5, 0.5);
    g.strokeStyle = '#3a3320'; g.lineWidth = range(2, 4); g.beginPath(); g.moveTo(x, y);
    const pts = [];
    while (y < len) { x += sway * 6 + range(-5, 5); y += 14; g.lineTo(x, y); pts.push([x, y]); }
    g.stroke();
    for (const [px, py] of pts) for (let l = 0; l < 2; l++) {
      if (rnd() < 0.25) continue;
      g.save(); g.fillStyle = pickOne(pal); g.translate(px, py); g.rotate(range(-2.6, 2.6)); g.beginPath(); g.ellipse(10, 0, range(9, 16), range(5, 8), 0, 0, 7); g.fill(); g.restore();
    }
  }
  // a mat of growth along the top
  for (let k = 0; k < 500; k++) { g.save(); g.fillStyle = pickOne(pal); g.translate(range(0, W), range(0, 70) * rnd()); g.rotate(range(0, 6.3)); g.beginPath(); g.ellipse(0, 0, range(8, 15), range(4, 8), 0, 0, 7); g.fill(); g.restore(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// ---------------------------------------------------------------- placement helpers
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v3 = new THREE.Vector3(), sc = new THREE.Vector3();
// items: [x, y, z, yaw, w, h, variant]; planes face +z before the yaw
export function planes(parent, items, mat, cols, rows, name, order) {
  for (let v = 0; v < cols * rows; v++) {
    const list = items.filter((it) => it[6] === v); if (!list.length) continue;
    const mesh = new THREE.InstancedMesh(cellUV(new THREE.PlaneGeometry(1, 1), v, cols, rows), mat, list.length);
    list.forEach(([x, y, z, yaw, w, h], i) => mesh.setMatrixAt(i, m4.compose(v3.set(x, y, z), q.setFromEuler(e.set(0, yaw, 0)), sc.set(w, h, 1))));
    mesh.renderOrder = order; mesh.name = `${name}_${v}`; mesh.computeBoundingSphere();
    parent.add(mesh);
  }
}
// items: [x, y, z, size, variant]; a ground decal lying flat
function flats(parent, items, mat, name, order) {
  for (let v = 0; v < 4; v++) {
    const list = items.filter((it) => it[4] === v); if (!list.length) continue;
    const mesh = new THREE.InstancedMesh(cellUV(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), v, 2, 2), mat, list.length);
    list.forEach(([x, y, z, s, , d], i) => mesh.setMatrixAt(i, m4.compose(v3.set(x, y, z), q.setFromEuler(e.set(0, d ? (rnd() < 0.5 ? 0 : Math.PI) : rnd() * 6.3, 0)), sc.set(s, 1, d || s))));
    mesh.renderOrder = order; mesh.name = `${name}_${v}`; mesh.computeBoundingSphere();
    parent.add(mesh);
  }
}
// plants: crossed quads standing on the ground; [x, y, z, size, variant]
export function tufts(parent, items, mat, name) {
  for (let v = 0; v < 4; v++) {
    const list = items.filter((it) => it[4] === v); if (!list.length) continue;
    const a = cellUV(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), v, 2, 2), b = a.clone().rotateY(Math.PI / 2);
    const geo = mergeTwo(a, b);
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([x, y, z, s], i) => mesh.setMatrixAt(i, m4.compose(v3.set(x, y, z), q.setFromEuler(e.set(0, rnd() * 6.3, 0)), sc.set(s * range(0.8, 1.3), s, s))));
    mesh.name = `${name}_${v}`; mesh.computeBoundingSphere();
    parent.add(mesh);
  }
}
function mergeTwo(a, b) {
  const g = new THREE.BufferGeometry(), n = a.attributes.position.count;
  for (const k of ['position', 'normal', 'uv']) {
    const A = a.attributes[k], B = b.attributes[k], arr = new Float32Array((A.count + B.count) * A.itemSize);
    arr.set(A.array); arr.set(B.array, A.array.length); g.setAttribute(k, new THREE.BufferAttribute(arr, A.itemSize));
  }
  const ia = a.index.array, idx = new Uint16Array(ia.length * 2); idx.set(ia); for (let i = 0; i < ia.length; i++) idx[ia.length + i] = ia[i] + n;
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// rust eating through paint: world-space noise picks where, the rust photo gives the colour, the baked light stays
function rusty(mat, rustMap, amount) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.rustMap = { value: rustMap };
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vRW;\nvoid main() {')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vRW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vRW;
uniform sampler2D rustMap;
float rh(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } // no sin(): exact on every GPU
float rn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rh(i), rh(i + vec2(1, 0)), f.x), mix(rh(i + vec2(0, 1)), rh(i + vec2(1, 1)), f.x), f.y); }
void main() {`).replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec2 p = vec2(vRW.z + vRW.x, vRW.y), pv = p * vec2(1.0, 0.45);   // patches drawn out downwards
    float n = rn(pv * 1.3) * 0.5 + rn(pv * 3.1) * 0.3 + rn(p * 9.0) * 0.2;
    float low = smoothstep(-3.6, -5.6, vRW.y);                    // worst along the bottom
    float run = rn(vec2(p.x * 6.0, p.y * 0.4)) * smoothstep(-2.0, -4.5, vRW.y); // streaks running down
    float e = n * ${amount.toFixed(2)} + low * 0.35 + run * 0.2 + (rn(p * 23.0) - 0.5) * 0.08; // ragged edge
    float m = smoothstep(0.66, 0.7, e);
    float d = dot(texture2D(rustMap, p * 0.45).rgb, vec3(0.333));    // the photo gives the grain
    vec3 rc = mix(vec3(0.018, 0.005, 0.002), vec3(0.11, 0.024, 0.006), rn(p * 4.7)) * (0.6 + 1.1 * d); // linear: dark brown to rust orange
    float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    vec3 dull = mix(diffuseColor.rgb, vec3(l), 0.4) * 0.78;          // the paint itself faded and filthy
    dull *= 1.0 - 0.35 * smoothstep(0.6, 0.66, e);                    // a dark tide line round the rust
    diffuseColor.rgb = mix(dull, rc * (0.5 + 1.2 * l), m);
  }`);
  };
  mat.customProgramCacheKey = () => `rusty${amount}`;
}

// ---------------------------------------------------------------- the stairwells (lit, always shown)
export function stairDecay(scene) {
  const loader = new THREE.TextureLoader();
  const atlas = (name) => { const t = loader.load(`/models/mapv2/decals/${name}.webp`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const cracks = [], streaks = [], graf = [], vines = [], spall = [], plants = [], floorMarks = [], chunks = [], grime = [], notches = [];
  for (const s of [-1, 1]) {
    // the side walls: x = 4 faces +x, x = 8 faces -x
    for (const [wx, yaw] of [[4.012, Math.PI / 2], [7.988, -Math.PI / 2]]) {
      for (let az = 22.6 + range(0, 1); az < 31.8; az += range(1.6, 2.6)) {
        const f = floorAt(az), top = 1; // visible from the treads up to the top of the wall
        const h = Math.min(range(2.2, 3.4), top - f), w = range(0.9, 1.6);
        cracks.push([wx, f + h / 2 + range(0, top - f - h), s * az, yaw, w, h, Math.floor(rnd() * 3)]);
      }
      for (let az = 22.3 + range(0, 1.2); az < 31.5; az += range(1.2, 2.4)) {
        const f = floorAt(az), h = Math.min(range(1.4, 3), 1 - f);
        streaks.push([wx, 1 - h / 2, s * az, yaw, range(1.2, 2.2), h, 0]);
      }
      for (let az = 22.4 + range(0, 1.4); az < 31.2; az += range(2.2, 3.6)) {
        const f = floorAt(az), w = range(1.4, 2.4), h = w * range(0.55, 0.8);
        graf.push([wx, Math.min(f + range(0.9, 1.7), 1 - h / 2 - 0.05), s * az, yaw, w, h, Math.floor(rnd() * 8)]);
      }
      for (let az = 22.5 + range(0, 2); az < 31.5; az += range(1.8, 3.4)) {
        const h = range(1.2, 2.6); vines.push([wx, 1 - h / 2 + 0.02, s * az, yaw, range(0.9, 1.6), h, 0]);
      }
      // weeds where the tread meets the wall
      for (let j = 0; j < 20; j++) if (rnd() < 0.35) plants.push([wx + (yaw > 0 ? 0.12 : -0.12), tread(j), s * (22.25 + 0.5 * j), range(0.2, 0.45), Math.floor(rnd() * 4)]);
    }
    // the header over the tunnel mouth, seen coming down
    graf.push([6, range(-0.9, -0.4), s * 22.142, s > 0 ? 0 : Math.PI, range(2.2, 3), 1.3, Math.floor(rnd() * 8)]);
    cracks.push([range(4.8, 7.2), -0.4, s * 22.145, s > 0 ? 0 : Math.PI, 1.2, 2.2, 3]);
    // broken steps: the edge knocked off, the riser holed, the pieces a step or two lower
    for (let j = 1; j < 19; j++) {
      const x = range(4.6, 7.4), az = 22 + 0.5 * j;
      if (brokenStep(s, j)) {
        spall.push(['flat', x, tread(j) + 0.004, s * (az + 0.2), range(1, 1.7), Math.floor(rnd() * 4), 0.46]);
        notches.push([s, j, x, range(0.5, 1.1)]);
        spall.push(['riser', x + range(-0.1, 0.1), tread(j) - 0.125, s * (az - 0.006), range(0.8, 1.4), Math.floor(rnd() * 4), 0.27]);
        for (let k = 0, n = 6 + Math.floor(rnd() * 8); k < n; k++) {
          const jj = Math.max(0, j - 1 - Math.floor(rnd() * 2)); chunks.push([x + range(-0.5, 0.5), tread(jj), s * (22.1 + 0.5 * jj + range(0, 0.35)), range(0.03, 0.09)]);
        }
        if (rnd() < 0.7) chunks.push([x + range(-0.3, 0.3), tread(j - 1), s * (22.15 + 0.5 * (j - 1) + range(0.1, 0.25)), -range(0.18, 0.3)]); // a slab of the nosing
        plants.push([x + range(-0.3, 0.3), tread(j), s * (az + 0.3), range(0.25, 0.4), Math.floor(rnd() * 4)]);
      } else if (rnd() < 0.5) floorMarks.push([range(4.4, 7.6), tread(j) + 0.003, s * (az + 0.25), range(1.2, 2.4), Math.floor(rnd() * 4), 0.48]);
      if (rnd() < 0.9) grime.push([range(4.3, 7.7), tread(j) + 0.0035, s * (az + 0.25), range(0.9, 2), Math.floor(rnd() * 4), 0.48]);
    }
    // creepers hanging over the header (seen coming down)
    for (let x = 4.3; x < 7.8; x += range(0.8, 1.4)) { const h = range(0.8, 1.8); vines.push([x, 0.9 - h / 2, s * 22.16, s > 0 ? 0 : Math.PI, range(0.8, 1.3), h, 0]); }
  }
  // (2026-12-21) the drawn wall and floor cracks are no longer drawn: they read as paint, not cracks
  const g = new THREE.Group(); g.name = 'metro_stair_decay'; scene.add(g);
  planes(g, streaks, multiply(atlas('walls'), 1), 2, 2, 'mstair_streak', 3);
  const gm = new THREE.MeshLambertMaterial({ map: graffitiAtlas(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  planes(g, graf, gm, 4, 2, 'mstair_graffiti', 5);
  const vm = new THREE.MeshLambertMaterial({ map: vineTexture(), alphaTest: 0.45, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  planes(g, vines, vm, 1, 1, 'mstair_vines', 6);
  // spall on the tread edge (flat) and the riser (upright)
  const sm = new THREE.MeshLambertMaterial({ map: atlas('spall'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  flats(g, spall.filter((p) => p[0] === 'flat').map((p) => p.slice(1)), sm, 'mstair_spall', 2);
  planes(g, spall.filter((p) => p[0] === 'riser').map(([, x, y, z, w, v, h]) => [x, y, z, z > 0 ? Math.PI : 0, w, h, v]), sm, 2, 2, 'mstair_rspall', 2);
  const pm = new THREE.MeshLambertMaterial({ map: plantAtlas(), alphaTest: 0.4, side: THREE.DoubleSide });
  tufts(g, plants, pm, 'mstair_weeds');
  // concrete chunks: [x, y, z, size] (negative size: a broken-off piece of the step's edge, long and flat)
  const rockGeo = (() => { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, seen = new Map(), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = v.toArray().map((a) => a.toFixed(3)).join(); if (!seen.has(k)) seen.set(k, 0.65 + 0.55 * rnd()); v.multiplyScalar(seen.get(k)); p.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals(); return g; })(); // every broken piece a different lump
  const mesh = new THREE.InstancedMesh(rockGeo, new THREE.MeshLambertMaterial(), chunks.length);
  const col = new THREE.Color();
  chunks.forEach(([x, y, z, s], i) => {
    const slab = s < 0, a = Math.abs(s);
    const scale = slab ? sc.set(a * 1.6, 0.05, 0.09) : sc.set(a * range(1, 1.6), a * range(0.35, 0.6), a * range(0.8, 1.3));
    mesh.setMatrixAt(i, m4.compose(v3.set(x, y + scale.y * 0.6, z), q.setFromEuler(e.set(range(-0.2, 0.2), rnd() * 6.3, range(-0.2, 0.2))), scale));
    const k = range(0.45, 0.75); mesh.setColorAt(i, col.setRGB(0.5 * k, 0.48 * k, 0.44 * k)); // dirty broken concrete
  });
  mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'mstair_chunks'; mesh.computeBoundingSphere();
  g.add(mesh);
  for (const m of [gm, vm, sm, pm, mesh.material]) inWell(m);
  // the knocked-off edge itself: a ragged dark bite out of the tread's front and the riser under it
  const pos = [], idx = [], cols = [], dark = new THREE.Color(0x34322e), deep = new THREE.Color(0x1d1c1a);
  const fan = (pts, c) => { const b = pos.length / 3; for (const p of pts) { pos.push(...p); cols.push(c.r, c.g, c.b); } for (let i = 1; i < pts.length - 1; i++) idx.push(b, b + i, b + i + 1); };
  for (const [s, j, x, w] of notches) {
    const az = 22 + 0.5 * j, y = tread(j) + 0.005, n = 9, top = [], face = [];
    for (let k = 0; k <= n; k++) { // bite depth into the tread, deepest in the middle
      const t = k / n, xx = x - w / 2 + w * t, dep = (Math.sin(t * Math.PI) * range(0.16, 0.34) + range(0, 0.07)) * (k && k < n ? 1 : 0);
      top.push([xx, y, s * (az + dep)]);
      const drop = (k && k < n ? Math.sin(t * Math.PI) * range(0.1, 0.2) + 0.03 : 0);
      face.push([xx, y - drop, s * (az - 0.005)]);
    }
    fan([[x, y, s * (az + 0.002)], ...top], dark);                              // on the tread
    fan([[x, y - 0.002, s * (az - 0.005)], ...face], deep);                      // down the riser
  }
  if (notches.length) {
    const ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ng.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    ng.setIndex(idx); ng.computeVertexNormals();
    const nm = new THREE.Mesh(ng, inWell(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 })));
    nm.name = 'mstair_notches'; nm.receiveShadow = true; g.add(nm);
  }
}

// ---------------------------------------------------------------- the station (unlit, shown only near it)
export function stationDecay(station) {
  dice(495297425);
  station.updateMatrixWorld(true);
  const loader = new THREE.TextureLoader();
  const atlas = (name) => { const t = loader.load(`/models/mapv2/decals/${name}.webp`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const rust = loader.load('/models/props/tanker_burnt.jpg'); rust.colorSpace = THREE.SRGBColorSpace; rust.wrapS = rust.wrapT = THREE.RepeatWrapping;
  const cars = [], structure = [];
  station.traverse((m) => {
    if (!m.isMesh) return;
    const n = m.material.name || '';
    if (n.startsWith('Metro_car')) { rusty(m.material, rust, 1.0); cars.push(m); }
    else if (n.startsWith('Platform_structure')) { rusty(m.material, rust, 0.3); structure.push(m); }
    else if (n.startsWith('Station_furniture') || n.startsWith('Track_and_tunnel')) rusty(m.material, rust, 0.7);
    else if (n.startsWith('Platform_floor')) brokenFloor(m.material);
    else if (n.startsWith('Smoked')) { m.material.color.multiplyScalar(0.55); m.material.opacity = Math.min(1, (m.material.opacity || 1) * 1.25); }
    stationPhotos(m.material, n);
  });
  // find the train's side and the platform wall: a handful of rays across the platform
  const ray = new THREE.Raycaster(), hitX = (meshes, dir) => {
    const xs = [];
    for (const z of [-17, -9, -2, 5, 13]) for (const y of [-4.4, -3.4]) {
      ray.set(new THREE.Vector3(6.5, y, z), new THREE.Vector3(dir, 0, 0)); ray.far = 6;
      const h = ray.intersectObjects(meshes, false)[0]; if (h) xs.push(h.point.x);
    }
    xs.sort((a, b) => a - b); return xs.length ? xs[Math.floor(xs.length / 2)] : null;
  };
  const trainX = hitX(cars, -1) ?? 4.02, wallX = hitX(structure, 1) ?? 9.45;
  const g = new THREE.Group(); g.name = 'metro_station_decay';
  g.matrixAutoUpdate = false; g.matrix.copy(station.matrixWorld).invert(); // children placed in world coordinates
  station.add(g);
  const graf = [], cracks = [], streaks = [], vines = [], floor = [], oil = [], plants = [];
  for (let z = -21 + range(0, 2); z < 21; z += range(2, 4.2)) { // the train's side, below and over the windows
    const w = range(1.6, 3); graf.push([trainX + 0.015, range(-4.6, -3.4), z, Math.PI / 2, w, w * range(0.45, 0.7), Math.floor(rnd() * 8)]);
  }
  for (let z = -21 + range(0, 2); z < 21; z += range(1.6, 3)) vines.push([trainX + 0.03, -2.25 - 0.6, z, Math.PI / 2, range(0.9, 1.6), range(0.8, 1.6), 0]);
  for (let z = -21 + range(0, 1.5); z < 21; z += range(1.5, 3.2)) { // the platform wall
    const w = range(1.6, 2.8); graf.push([wallX - 0.015, range(-4.1, -3.1), z, -Math.PI / 2, w, w * range(0.5, 0.75), Math.floor(rnd() * 8)]);
    if (rnd() < 0.6) cracks.push([wallX - 0.012, range(-3.9, -3.1), z + range(-1, 1), -Math.PI / 2, range(1, 1.6), range(1.8, 2.8), Math.floor(rnd() * 4)]);
    if (rnd() < 0.5) streaks.push([wallX - 0.01, -2.9, z + range(-1, 1), -Math.PI / 2, range(1.2, 2), range(1.6, 2.4), 0]);
    if (rnd() < 0.45) vines.push([wallX - 0.03, -2.6, z + range(-1, 1), -Math.PI / 2, range(1, 1.6), range(1.2, 2.2), 0]);
  }
  for (let k = 0; k < 40; k++) floor.push([range(4.6, wallX - 0.4), -4.994, range(-21, 21), range(1.5, 3.2), Math.floor(rnd() * 4)]);
  for (let k = 0; k < 16; k++) { const o = [range(4.6, wallX - 0.6), -4.992, range(-21, 21), range(0.7, 1.4), Math.floor(rnd() * 4)]; if (k % 3 === 0) oil.push(o); } // a few old stains, not a rash of blobs
  for (let z = -21.5; z < 21.5; z += range(0.4, 1.4)) { // weeds along the wall and the platform edge
    if (rnd() < 0.7) plants.push([wallX - range(0.1, 0.25), -5, z, range(0.25, 0.5), Math.floor(rnd() * 4)]);
    if (rnd() < 0.4) plants.push([4.25 + range(0, 0.2), -5, z, range(0.2, 0.4), Math.floor(rnd() * 4)]);
  }
  // the station is unlit (baked red light): unlit paint and plants, dimmed to sit in it
  const tint = 0x7a5048;
  planes(g, streaks, multiply(atlas('walls'), 1), 2, 2, 'mstation_streak', 3);
  flats(g, oil, multiply(atlas('oil'), 2), 'mstation_oil', 4);
  planes(g, graf, new THREE.MeshBasicMaterial({ map: graffitiAtlas(), color: tint, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), 4, 2, 'mstation_graffiti', 5);
  planes(g, vines, new THREE.MeshBasicMaterial({ map: vineTexture(), color: tint, alphaTest: 0.45, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), 1, 1, 'mstation_vines', 6);
  tufts(g, plants, new THREE.MeshBasicMaterial({ map: plantAtlas(), color: tint, alphaTest: 0.4, side: THREE.DoubleSide }), 'mstation_weeds');
  emergencyLamps(g);
  const light = flickerTube(g, (trainX + wallX) / 2 + 0.4, -6.5);
  station.traverse((m) => { if (m.isMesh) for (const mat of [].concat(m.material)) if (!mat.userData.lit && mat.blending === THREE.NormalBlending) darkStation(mat, light); }); // multiply decals darken what is under them already
}

// Real photo surfaces over the baked station (photo_tex.js): grimy tiles and broken screed underfoot, the walls'
// plaster blown and stained, the track bed full of broken concrete, rust on everything made of steel.
function stationPhotos(mat, n) {
  if (mat.userData.photos) return; mat.userData.photos = true;
  if (n.startsWith('Platform_floor')) { photoDetail(mat, 'dirty_tiles', { scale: 0.7, amount: 1.0, tint: 0.5 }); photoDetail(mat, 'concrete_floor_damaged_01', { scale: 0.3, amount: 0.55, tint: 0.2 }); }
  else if (n.startsWith('Platform_structure')) { photoDetail(mat, 'damaged_plaster', { scale: 0.55, amount: 1.0, tint: 0.5 }); photoDetail(mat, 'cracked_concrete_wall', { scale: 0.22, amount: 0.45, tint: 0.1 }); }
  else if (n.startsWith('Track_and_tunnel')) { photoDetail(mat, 'concrete_debris', { scale: 0.5, amount: 0.8, tint: 0.3, only: 'up' }); photoDetail(mat, 'rust_coarse_01', { scale: 0.7, amount: 0.6, tint: 0.4 }); }
  else if (n.startsWith('Metro_car') || n.startsWith('Station_furniture')) photoDetail(mat, 'rust_coarse_01', { scale: 0.6, amount: 0.7, tint: 0.45 });
}

// the platform's tiles cracked, smashed out in patches down to the screed
function brokenFloor(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vEW;\nvarying vec3 vEN;\nvoid main() {')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vEW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vEN = vec3(0.0, 1.0, 0.0);');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `${WEAR_GLSL}\nvoid main() {`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  diffuseColor.rgb = floorCracks(diffuseColor.rgb, vEW.zx + vec2(3.1, 0.0));
  if (vEW.y < -4.9995) diffuseColor.rgb *= mix(0.3, 0.85, smoothstep(1.5, 9.0, distance(vEW, cameraPosition))); // the joints (softJoints, district.js)`);
    noiseLookup(sh);
  };
  mat.customProgramCacheKey = () => 'station_floor_broken';
}

// The power is long gone but for the emergency lamps and one circuit: one fluorescent tube over the platform still stutters on and off,
// hanging askew where one of its chains has snapped. Everything else is dark. The station is drawn unlit from its
// baked texture, so the darkness and the tube's light are worked out in its shaders (darkStation): a faint
// ambient, and the tube's light falling off with distance from the tube.
// the emergency lamps: a grimy glass in a steel tray under the ceiling, five along the platform
function emergencyLamps(g) {
  const part = (w, h, l, y, color) => { const mat = new THREE.MeshBasicMaterial({ color }); mat.userData.lit = true;
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, l), mat, 5), at = new THREE.Matrix4(); for (let i = 0; i < 5; i++) m.setMatrixAt(i, at.makeTranslation(LAMP.x, y, (i - 2) * LAMP.step)); m.frustumCulled = false; g.add(m); };
  part(0.17, 0.07, 0.62, LAMP.y + 0.08, 0x1c1a17); part(0.11, 0.06, 0.52, LAMP.y + 0.03, 0xffdf9e);
}

function flickerTube(g, x, z) {
  const ceil = -1.9, a = new THREE.Vector3(x - 0.08, -2.3, z - 0.6), b = new THREE.Vector3(x + 0.08, -2.95, z + 0.6); // one end dropped
  const uni = stationUni; uni.tubeA.value.copy(a); uni.tubeB.value.copy(b); uni.tubeI.value = 1;
  const dark = new THREE.MeshBasicMaterial({ color: 0x0b0a09 }); dark.userData.lit = true;
  const chain = (p, len) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, len, 4), dark); m.position.set(p.x, p.y + len / 2, p.z); g.add(m); };
  chain(a, ceil - a.y);
  const snapped = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.35, 4), dark);
  snapped.position.set(b.x + 0.05, ceil - 0.175, b.z); snapped.rotation.z = 0.15; g.add(snapped);  // the broken chain still hanging from the ceiling
  const dir = b.clone().sub(a), len = dir.length(), mid = a.clone().add(b).multiplyScalar(0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.09, len + 0.06, 0.07), dark);
  housing.position.copy(mid).add(new THREE.Vector3(0, 0.05, 0)); housing.quaternion.copy(quat); g.add(housing);
  const tubeMat = new THREE.MeshBasicMaterial({ color: 0xe8f0ff, toneMapped: false }); tubeMat.userData.lit = true;
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, len, 10), tubeMat);
  tube.position.copy(mid); tube.quaternion.copy(quat); g.add(tube);
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x2 = c.getContext('2d', { willReadFrequently: true });
    const gr = x2.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(225,235,255,0.9)'); gr.addColorStop(0.25, 'rgba(200,215,240,0.3)'); gr.addColorStop(1, 'rgba(180,200,230,0)');
    x2.fillStyle = gr; x2.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const haloMat = new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }); haloMat.userData.lit = true;
  const halos = [-0.3, 0, 0.3].map((t) => { const h = new THREE.Sprite(haloMat); h.scale.set(0.9, 0.9, 1); h.position.copy(mid).addScaledVector(dir, t); g.add(h); return h; });
  // a failing starter: long dead spells, stuttering strikes, a few seconds lit with a hum, then out again
  let last = 0, state = 1, until = 0, strikes = 0;
  const tick = () => {
    const t = performance.now() / 1000; if (t - last < 0.025) return; last = t;
    if (t > until) {
      if (state === 1) { state = 0; until = t + 0.6 + Math.random() * 2.6; }                      // out
      else if (state === 0) { state = 2; strikes = 2 + Math.floor(Math.random() * 5); until = t + 0.07; }
      else if (strikes-- > 0) { until = t + 0.04 + Math.random() * 0.1; }                       // stuttering strikes
      else { state = 1; until = t + 1.5 + Math.random() * 4; }                                     // lit
    }
    let k = state === 1 ? 0.92 + 0.08 * Math.sin(t * 100) : state === 2 ? (Math.random() < 0.5 ? 0.85 : 0.05) : 0.0;
    if (state === 1 && Math.random() < 0.02) k = 0.3;                                              // a dip now and then
    if (window.__tube !== undefined) k = window.__tube; // debugging aid: held on (1) or off (0), to compare pictures
    uni.tubeI.value = k;
    tubeMat.color.setRGB(0.12 + 0.88 * k, 0.12 + 0.9 * k, 0.13 + 0.95 * k);
    haloMat.opacity = k;
  };
  for (const o of [tube, housing, ...halos]) o.onBeforeRender = tick;
  return uni;
}

// the station in the dark: what its baked texture shows, in the light that gets there (station_light.js)
const PLACE = `{ mat4 at = modelMatrix;
#ifdef USE_INSTANCING
  at = at * instanceMatrix;  // weeds and creepers: each where it stands
#endif
  vDarkW = (at * vec4(transformed, 1.0)).xyz; vDarkN = mat3(at) * normal; }`;
function darkStation(mat, uni) {
  mat.userData.lit = true;
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(mat, sh, r);
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vDarkW;\nvarying vec3 vDarkN;\nvoid main() {')
      .replace('#include <fog_vertex>', `#include <fog_vertex>\n  ${PLACE}`);
    if (!/vDarkW = /.test(sh.vertexShader)) sh.vertexShader = sh.vertexShader.replace(/}\s*$/, `  ${PLACE}\n}`);
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vDarkW;
varying vec3 vDarkN;
${STATION_GLSL}void main() {`).replace('#include <opaque_fragment>', `{ float lum = dot(outgoingLight, vec3(0.55, 0.35, 0.1)); // baked under a red lamp: the red channel is the one that shows how light a thing is
    lum = 0.5 * lum + 0.24 * sqrt(max(lum, 0.0));   // (and its black corners opened a little)
    outgoingLight = mix(vec3(lum) * vec3(1.13, 0.98, 0.8), outgoingLight, 0.06) * 1.25; // the baked red horror light gone: old grey-brown concrete and tile
    outgoingLight *= stationLight(vDarkW, normalize(vDarkN)); }
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => prevKey + '_dark2';
  mat.needsUpdate = true;
}

// ---------------------------------------------------------------- the stairwell entrances above ground (phase 7)
// The parapets, hazard rails, posts and the red canopy are plain map boxes (world.js); years of neglect go on
// in their shader, in world space: concrete dulled, damp and moss from the ground, rain streaks, dirt in big
// patches; the hazard paint faded and flaking to rust; posts rusted; the canopy rusted brown, rain-streaked,
// sooted on top. Visual only.
const WEAR_GLSL = /* glsl */ `
varying vec3 vEW;
varying vec3 vEN;
float eh(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float en(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(eh(i), eh(i + vec2(1, 0)), f.x), mix(eh(i + vec2(0, 1)), eh(i + vec2(1, 1)), f.x), f.y); }
float ef(vec2 p) { return 0.6 * en(p) + 0.3 * en(p * 2.13 + 7.1) + 0.1 * en(p * 4.7 + 3.3); }
vec2 eh2(vec2 p) { return vec2(eh(p), eh(p + 17.31)); }
float vor(vec2 p) { // distance to the nearest cell border: a crack network like real concrete
  vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), o = 0.15 + 0.7 * texelFetch(nzMap, ivec2(i + g) & 255, 0).gb; // eh2(i + g)
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
  return d2 - d1; }
// a broken-off patch of the face: field > 0 inside, ragged edge
float spallF(vec2 p) {
  vec2 c = floor(p / 1.4), f = p - c * 1.4; float best = -1.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec4 k = texelFetch(nzCell, ivec2(c + vec2(x, y)) & 255, 0); if (k.r == 0.0) continue; // no patch in this cell (noise_tex.js)
    vec2 q = f - (vec2(x, y) + 0.2 + 0.6 * k.gb) * 1.4; float len = length(q * vec2(1.0, 1.25));
    if (k.r * 1.25 - len <= best) continue;                     // too far to matter, whatever its ragged edge does
    best = max(best, k.r * (0.75 + 0.35 * en(vec2(atan(q.y, q.x) * 2.0, k.a * 9.0)) + 0.15 * en(p * 9.0)) - len);
  }
  return best; }
// cracks only (the platform floor): broken runs across the tiles, dark core, chipped lit edge
vec3 floorCracks(vec3 c, vec2 p) {
  float vis = smoothstep(0.5, 0.62, ef(p * 0.33 + 3.0)) * smoothstep(0.35, 0.55, en(p * 1.9 + 5.0));
  if (vis > 0.0) {                                                 // (no cracks elsewhere: skip the work)
  float w = 0.006 + 0.01 * en(p * 6.0), v0 = vor(p * 1.3), v1 = vor((p + vec2(0.0, 0.02)) * 1.3);
  float core = (1.0 - smoothstep(w * 0.5, w, v0)) * vis, lip = (1.0 - smoothstep(w * 0.6, w * 1.4, v1)) * (1.0 - core) * vis;
  c = mix(c, c * 0.15, core); c *= 1.0 + 0.2 * lip; c *= 1.0 - 0.3 * (1.0 - smoothstep(w, w * 5.0, v0)) * vis;
  }
  c *= 0.85 + 0.25 * en(p * 0.8);                                  // grime worked into the tiles unevenly
  return c; }
// cracked and broken blocks on a wall (u: along the wall, y: height); depth faked with a shadow under the top
// edge of each broken patch and a lit lip below it, and a dark core with a pale chipped edge along each crack
vec3 brokenWall(vec3 c, vec2 p) {
  float f = spallF(p);
  if (f > 0.0) {
    float l = dot(c, vec3(0.3, 0.59, 0.11));
    c = mix(vec3(l), c, 0.6) * 0.52 * (0.55 + 0.7 * en(p * 38.0)) * (0.75 + 0.4 * en(p * 9.0)); // the rough aggregate behind, darker
    if (spallF(p + vec2(0.0, 0.045)) <= 0.0) c *= 0.45;         // in the shadow of the broken top edge
  } else if (f > -0.12 && spallF(p - vec2(0.0, 0.03)) > 0.0) c *= 1.18; // the lit lip under it (only near an edge)
  else c *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.08, -f));     // dust and chips round it
  float vis = smoothstep(0.52, 0.64, ef(p * 0.33 + 3.0)) + (1.0 - smoothstep(0.0, 0.5, -f)) * 0.9; // a few cracked areas, and out of every break
  vis *= smoothstep(0.5, 0.62, en(p * 1.3 + 5.0)) * smoothstep(0.38, 0.58, en(p * 3.7 + 1.0)); // broken runs, never a closed net
  if (vis > 0.0) {                                              // (no cracks elsewhere: skip the work)
  float w = 0.008 + 0.016 * en(p * 6.0);
  float v0 = vor(p * 1.6), v1 = vor((p + vec2(0.0, 0.025)) * 1.6);
  float core = (1.0 - smoothstep(w * 0.5, w, v0)) * clamp(vis, 0.0, 1.0);
  float lip = (1.0 - smoothstep(w * 0.6, w * 1.4, v1)) * (1.0 - core) * clamp(vis, 0.0, 1.0);
  c = mix(c, c * 0.18, core);                                   // the open crack
  c *= 1.0 + 0.22 * lip;                                        // its chipped, lit edge
  c *= 1.0 - 0.25 * (1.0 - smoothstep(w, w * 4.0, v0)) * clamp(vis, 0.0, 1.0); // dirt washed into it
  }
  return c; }`;
const WEAR = {
  concrete: `
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), 0.5) * vec3(0.78, 0.75, 0.69);
  diffuseColor.rgb *= 0.68 + 0.32 * ef(vec2(u * 0.35, vEW.y * 0.4) + vEW.xz * 0.05);              // old dirt, big patches
  diffuseColor.rgb *= 1.0 - 0.4 * smoothstep(0.55, 0.85, ef(vec2(u * 2.6, vEW.y * 0.18))) * side; // rain streaks
  float g = (1.0 - smoothstep(0.0, 1.1, vEW.y + (ef(vEW.xz * 0.9 + u) - 0.5) * 0.7)) * step(-0.7, vEW.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.52, 0.4), g * 0.85);       // damp from the ground
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.25, 0.12), smoothstep(0.58, 0.8, ef(vec2(u, vEW.y) * 1.3 + 4.0)) * (g * 0.8 + 0.25 * up));
  diffuseColor.rgb *= 1.0 - 0.35 * up * ef(vEW.xz * 1.7);                                          // grime on the tops
  if (side > 0.7) diffuseColor.rgb = brokenWall(diffuseColor.rgb, vec2(u, vEW.y));                 // blocks cracked and broken
  else if (up > 0.7 && vEW.y < -0.1) {                                                              // the treads down to the metro
    diffuseColor.rgb = brokenWall(diffuseColor.rgb, vEW.xz * 1.4 + 11.0);                           // smashed patches and cracks
    diffuseColor.rgb *= (0.5 + 0.35 * ef(vEW.xz * 3.0)) * vec3(0.95, 0.92, 0.86);                  // twenty years of dirt trodden and washed in
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.14, 0.1), smoothstep(0.62, 0.85, ef(vEW.xz * 1.1 + 7.0)) * 0.6); // silt washed down
  }`,
  rail: `
  diffuseColor.rgb *= vec3(0.72, 0.64, 0.5);                                                       // faded paint
  float r = smoothstep(0.42, 0.66, ef(vec2(u * 1.6, vEW.y * 3.0) + vEW.xz * 0.3));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.15, 0.07) * (0.6 + 0.7 * en(vec2(u, vEW.y) * 11.0)), r);`,
  pole: `
  diffuseColor.rgb = mix(diffuseColor.rgb * 0.8, vec3(0.32, 0.17, 0.08) * (0.6 + 0.7 * en(vec2(u, vEW.y) * 7.0)), 0.35 + 0.55 * smoothstep(0.3, 0.7, ef(vec2(u * 3.0, vEW.y * 1.5))));`,
  crate: `
  { float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    diffuseColor.rgb = mix(vec3(l), diffuseColor.rgb, 0.18) * vec3(0.66, 0.63, 0.58);             // twenty years of sun: silver-grey timber
    diffuseColor.rgb *= 0.62 + 0.45 * ef(vec2(u * 0.8, vEW.y * 0.9) + vEW.xz * 0.2);              // weathered unevenly
    diffuseColor.rgb *= 0.8 + 0.35 * en(vec2(u * 2.0, vEW.y * 60.0) + vEW.xz * 3.0);              // the grain opened up
    float streak = smoothstep(0.5, 0.82, ef(vec2(u * 5.0, vEW.y * 0.25))) * side;
    diffuseColor.rgb *= 1.0 - 0.5 * streak;                                                       // rain run-off from the lid
    float mould = smoothstep(0.6, 0.78, ef(vec2(u, vEW.y) * 2.6 + vEW.xz * 0.7 + 5.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.06, 0.05), mould * 0.75);                // black mould
    float g = 1.0 - smoothstep(0.0, 0.7, vEW.y + (ef(vEW.xz * 2.0 + u) - 0.5) * 0.4);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.1, 0.07), g * 0.85);                     // rotten and wet from the ground
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.14, 0.08), g * smoothstep(0.55, 0.8, ef(vec2(u * 3.0, vEW.y * 4.0))) * 0.35); // a little algae
    diffuseColor.rgb *= 1.0 - 0.45 * up * ef(vEW.xz * 2.3);                                       // dirt and leaves on the lids
  }`,
  cont_red: `
  diffuseColor.rgb *= vec3(0.62, 0.5, 0.44);                                                       // the red long gone dull
  float r = smoothstep(0.38, 0.7, ef(vec2(u * 0.9, vEW.y * 2.0) + vEW.xz * 0.4));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.14, 0.07) * (0.6 + 0.6 * en(vEW.xz * 6.0 + vEW.y)), r * 0.85);
  diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(0.5, 0.85, ef(vec2(u * 3.0, vEW.y))) * side;         // rust run-off
  diffuseColor.rgb *= 1.0 - 0.55 * up * smoothstep(0.35, 0.75, ef(vEW.xz * 0.45 + 2.0));          // soot and rotten leaves on top`,
};
export function entranceWear(mat, type) {
  const body = WEAR[type]; if (!body) return;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vEW;\nvarying vec3 vEN;\nvoid main() {')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vEW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vEN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `${WEAR_GLSL}\nvoid main() {`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
  vec3 nW = normalize(vEN);
  float up = max(nW.y, 0.0), side = 1.0 - abs(nW.y), u = abs(nW.x) > abs(nW.z) ? vEW.z : vEW.x;
  ${body}
  }`);
    noiseLookup(sh);
  };
  mat.customProgramCacheKey = () => 'entrance_wear_' + type;
  if (type === 'concrete') inWell(mat);
  if (type === 'cont_red' || type === 'rail' || type === 'pole') { mat.metalness = 0.05; mat.roughness = 0.95; }
  // real photo surfaces under the wear: broken, stained concrete; coarse rust on the steel
  if (type === 'concrete') { photoDetail(mat, 'concrete_floor_damaged_01', { scale: 0.55, amount: 0.95, tint: 0.35, only: 'up' }); photoDetail(mat, 'cracked_concrete_wall', { scale: 0.45, amount: 0.9, tint: 0.3, only: 'side' }); }
  else if (type === 'rail' || type === 'pole') photoDetail(mat, 'rust_coarse_01', { scale: 0.9, amount: 0.75, tint: 0.4 });
  else if (type === 'cont_red') photoDetail(mat, 'rusty_corrugated_iron', { scale: 0.5, amount: 0.8, tint: 0.35 });
}
