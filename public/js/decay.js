// Map v2: the abandoned, fought-over look. Visual only: nothing here has collision, and nothing standing is
// taller than 0.5 m, so it never looks like cover that isn't there.
//  - ground: broken-out concrete (shows the base course), cracks, oil and burn marks; everywhere inside the
//    perimeter but the metro stairwells and anything solid
//  - walls (perimeter and the hall's long walls): soot rising from fires, blast scorch, bullet impacts,
//    rain and rust streaks
//  - rubble at the foot of the walls and round the broken concrete; crushed, rusted drums lying in oil
// Oil, cracks, soot and wall marks are MULTIPLY decals (public/models/mapv2/decals, made by
// tools/mapv2/make_decals.mjs): they darken the real texture under them instead of covering it.
import * as THREE from 'three';
import { photo } from './photo_tex.js';
import { MAP_BOXES } from '/shared/map.js';

// the perimeter wall is drawn this much taller than its 5 m collision (district.js); nothing can get up there
export const WALL_EXTRA = 2.5;

let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const range = (a, b) => a + (b - a) * rnd();

// footprints of everything solid near the ground (ignores paving, the boundary, roofs and the hall walls)
const SOLID = MAP_BOXES.filter((b) => !['paving', 'boundary', 'roof', 'warehouse', 'catwalk'].includes(b[6]) && b[1] < 1.2 && b[4] > 0.05);
const blocked = (x, z, r) => SOLID.some(([x0, , z0, x1, , z1]) => x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r);
const inHall = (x, z) => x > 19.6 && x < 32.4 && Math.abs(z) < 16.7;
const stairwell = (x, z) => x > 2.3 && x < 9.7 && Math.abs(z) > 19.7 && Math.abs(z) < 37.3;
const inMap = (x, z) => Math.abs(x) < 45.3 && Math.abs(z) < 45.3 && !stairwell(x, z);
const outside = (x, z) => inMap(x, z) && !inHall(x, z);
const apron = (x, z) => inMap(x, z) && (Math.abs(x) > 42.6 || Math.abs(z) > 42.6);

function pick(zone, n, r, tries = 80) {
  const out = [];
  for (let k = 0; k < n; k++) for (let t = 0; t < tries; t++) {
    const x = range(-45.5, 45.5), z = range(-45.5, 45.5);
    if (zone(x, z) && !blocked(x, z, r)) { out.push([x, z]); break; }
  }
  return out;
}

const multiply = (map, layer) => new THREE.MeshBasicMaterial({
  map, transparent: true, depthWrite: false, toneMapped: false, fog: false,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
  polygonOffset: true, polygonOffsetFactor: -2 - layer, polygonOffsetUnits: -4 - 2 * layer,
});

// A hole in the road with real depth: the picture gives only its outline. The line of sight is followed down to the
// bottom, 5 cm deep a metre of width; where it leaves the outline first one sees the broken edge. The edge throws its
// shadow, and in every third hole outside last night's rain still stands. Sun as in daylight.js.
function potholes(mat) {
  const stones = photo('concrete_debris');
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.hoMap = { value: stones.map }; sh.uniforms.hoMean = stones.mean;
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vHoEye, vHoSun, vHoW;\nvarying float vHoRain;\nvoid main() {')
      .replace('#include <project_vertex>', `#include <project_vertex>
  { vec4 w = modelMatrix * instanceMatrix * vec4(transformed, 1.0); vHoW = w.xyz; mat3 im = mat3(instanceMatrix); float ss = dot(im[0], im[0]), dp = 0.05 * sqrt(ss);
    vec3 e = transpose(im) * (cameraPosition - w.xyz), l = transpose(im) * vec3(0.531, 0.761, 0.372);
    vHoEye = vec3(vec2(e.x, -e.z) * (0.5 * dp / ss), e.y); vHoSun = vec3(vec2(l.x, -l.z) * (0.5 * dp / ss), l.y);  // steps in the picture for the hole's whole depth
    vec2 o = instanceMatrix[3].xz; vHoRain = fract(sin(dot(o, vec2(12.9898, 78.233))) * 43758.5453) < 0.36 && !(o.x > 18.5 && o.x < 33.5 && abs(o.y) < 17.5) ? 1.0 : 0.0; }`);
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D hoMap; uniform vec3 hoMean; varying vec3 vHoEye, vHoSun, vHoW; varying float vHoRain; float hoWater = 0.0;
float hoIn(vec2 uv, vec2 c) { return texture2D(map, clamp(uv, c + 0.004, c + 0.496)).a; }
void main() {`).replace('#include <map_fragment>', `
  { vec2 c = floor(vMapUv * 2.0) * 0.5, s = -vHoEye.xy / max(vHoEye.z, 0.05), l = vHoSun.xy / vHoSun.z;
    s *= min(1.0, 0.12 / max(length(s), 0.001));
    float a = hoIn(vMapUv, c), mid = hoIn(vMapUv + s * 0.4, c), low = hoIn(vMapUv + s, c);
    float wall = 1.0 - smoothstep(0.4, 0.6, low), top = 1.0 - smoothstep(0.4, 0.6, mid);                      // the edge; its upper part is asphalt
    vec2 at = vMapUv + s * (1.0 - 0.6 * wall);
    float shade = 1.0 - smoothstep(0.35, 0.65, hoIn(at + l * (1.0 - 0.5 * wall), c));
    vec3 ph = texture2D(hoMap, vHoW.xz * 1.7 + s * 6.0).rgb / max(dot(hoMean, vec3(0.3, 0.59, 0.11)), 0.02); float g = dot(ph, vec3(0.3, 0.59, 0.11));
    vec3 bed = mix(vec3(g), ph, 0.15) * (0.25 + 0.75 * g) * vec3(0.092, 0.09, 0.08);
    bed = mix(bed, mix(vec3(0.1, 0.095, 0.088), vec3(0.045), top) * (0.6 + 0.4 * g), wall);
    bed *= 1.0 - 0.6 * shade;
    hoWater = vHoRain * smoothstep(0.55, 0.8, low) * smoothstep(0.75, 0.95, a);
    bed *= 1.0 - 0.62 * hoWater;
    diffuseColor.rgb = mix(vec3(0.05), bed, smoothstep(0.3, 0.55, a));                                       // a crumbled dark lip
    diffuseColor.a = smoothstep(0.22, 0.42, a); }`)
      .replace('#include <opaque_fragment>', `if (hoWater > 0.0) { vec3 e = normalize(cameraPosition - vHoW); float f = 1.0 - e.y; f *= f * f * f;           // still water: the sky, or near the horizon the walls
    outgoingLight = mix(outgoingLight, mix(vec3(0.12, 0.1, 0.09), vec3(0.42, 0.5, 0.6), smoothstep(0.1, 0.35, e.y)), hoWater * (0.06 + 0.8 * f)); }
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'decay_pothole';
}
// Soot and oil lie between the stones, not over them like spray paint: the asphalt's own photo breaks them up.
let grain;
function intoTheGrain(mat, kind) {
  if (!grain) { const t = new THREE.TextureLoader().load('/models/mapv2/decals/asphalt_chunk.jpg'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 2; grain = { value: t }; }
  const soot = kind === 'soot';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.grMap = grain;
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec2 vGrW;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\n  vGrW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform sampler2D grMap; varying vec2 vGrW;\nvoid main() {').replace('#include <map_fragment>', `#include <map_fragment>
  { vec2 g = vec2(vGrW.x, -vGrW.y) / 3.5;                                      // as the asphalt photo lies on the ground
    float a = 1.0 - dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), h = texture2D(grMap, g).g / max(texture2D(grMap, g, 5.0).g, 0.02);
    float n = texture2D(grMap, g * 0.23 + 0.4, 2.0).g / max(texture2D(grMap, g * 0.23 + 0.4, 6.0).g, 0.02);
    a = smoothstep(0.12, ${soot ? '1.05' : '0.8'}, a * 1.15 + (1.0 - clamp(h, 0.4, 2.2)) * 0.3 + (1.0 - n) * 0.9) * step(0.004, a) * smoothstep(0.0, 0.2, a);
    diffuseColor.rgb = mix(vec3(1.0), ${soot ? 'vec3(0.3, 0.29, 0.28)' : 'vec3(0.42, 0.4, 0.37)'}, a); }`);
  };
  mat.customProgramCacheKey = () => 'decay_grain_' + kind;
}
// On the walls the same: smoke settles unevenly on rough brick, rain washes it off again, and even thick soot leaves the
// bricks to be seen (it gives back a quarter to a third of what the wall did, not nothing). `foot`: the mud and damp
// splashed up along the whole wall, one strip a wall.
function smokeOnWall(mat, foot) { // MEAN: the photo's own (read as it is stored, not as light)
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.grMap = grain;
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec2 vWaW;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\n  { vec3 w = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz; vWaW = vec2(w.x + w.z, w.y); }');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform sampler2D grMap; varying vec2 vWaW;\n#define MEAN 0.351\nvoid main() {').replace('#include <map_fragment>', `${foot ? '' : '#include <map_fragment>'}
  { float h = texture2D(grMap, vWaW / 1.9).g / MEAN;
    float n = texture2D(grMap, vWaW * vec2(0.11, 0.05) + 0.4, 2.0).g / MEAN; // big, drawn out upwards
    ${foot ? `float top = 0.45 + 1.1 * clamp(n - 0.55, 0.0, 0.8), a = (1.0 - smoothstep(0.05, top, vWaW.y)) * clamp(1.35 - 0.5 * h, 0.35, 1.0);
    diffuseColor.rgb = mix(vec3(1.0), vec3(0.4, 0.36, 0.3), a);`
    : `float a = 1.0 - dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), run = texture2D(grMap, vWaW * vec2(0.5, 0.03), 1.0).g / MEAN;
    a = smoothstep(0.1, 1.15, a * 1.25 + (1.0 - clamp(h, 0.4, 2.0)) * 0.3 + (1.0 - n) * 0.8 + (1.0 - clamp(run, 0.5, 1.6)) * 0.4) * smoothstep(0.0, 0.3, a);
    diffuseColor.rgb = mix(vec3(1.0), vec3(0.2, 0.235, 0.265), a);`} }`);
  };
  mat.customProgramCacheKey = () => 'decay_wall_' + (foot ? 'foot' : 'smoke');
  return mat;
}

export function addDecay(scene, gltfCache, propRoot = scene) {
  const loader = new THREE.TextureLoader();
  const atlas = (name) => {
    const t = loader.load(`/models/mapv2/decals/${name}.png`);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  };
  const ground = { spall: [], cracks: [], oil: [], soot: [] }; // [x, z, size, rotation, variant]
  const add = (kind, x, z, size, variant = Math.floor(rnd() * 4)) => ground[kind].push([x, z, size, rnd() * Math.PI * 2, variant]);
  const rubble = []; // [x, z, spread, count, brick?]
  const slabs = []; // [x, z, spread, count]: pieces of the road surface broken out of a hole

  // hall floor: forklifts, leaks, frost, and the fighting
  for (const [x, z] of pick(inHall, 14, 0.5)) { add('spall', x, z, range(1.4, 2.8)); rubble.push([x, z, 1.3, 6, false]); }
  for (const [x, z] of pick(inHall, 18, 0.2)) add('cracks', x, z, range(3, 5.5));
  for (const [x, z] of pick(inHall, 12, 0.1)) add('oil', x, z, range(1.6, 3.6));
  for (const [x, z] of pick(inHall, 5, 0.3)) add('soot', x, z, range(2.5, 4.5));
  // everywhere outside: roads, yard, the paving and the apron along the walls
  for (const [x, z] of pick(outside, 110, 0.6)) { const s = range(0.9, 2.4); add('spall', x, z, s); slabs.push([x, z, s * 0.55, Math.round(range(3, 6))]); rubble.push([x, z, s * 0.6, 5, false]); }
  for (const [x, z] of pick(outside, 230, 0.2)) add('cracks', x, z, range(3, 6.5));
  for (const [x, z] of pick(outside, 120, 0.1)) add('oil', x, z, range(1.4, 4));
  const fires = ground.soot.length;
  for (const [x, z] of pick(outside, 45, 0.3)) add('soot', x, z, range(2.5, 6));
  ground.soot = ground.soot.filter((_, i) => i < fires || i % 3 === 0); // open road: a burn mark now and then, not everywhere (all are drawn from the dice first, so nothing else moves)
  for (const [x, z] of pick(apron, 60, 0.1)) add(rnd() < 0.5 ? 'oil' : 'cracks', x, z, range(1.5, 3.5));
  // the wrecked tankers burned where they stand
  for (const [x, z] of pick((x, z) => x > 29 && x < 41 && z < -20 && z > -42, 6, 0)) add(rnd() < 0.5 ? 'soot' : 'oil', x, z, range(3, 6));
  // under every other drum: it has been leaking
  let d = 0;
  for (const [x0, , z0, x1, , z1, type] of MAP_BOXES) if (type === 'drum' && d++ % 2 === 0)
    add('oil', (x0 + x1) / 2 + range(-0.4, 0.4), (z0 + z1) / 2 + range(-0.4, 0.4), range(1.4, 2.4));
  // crushed drums lying in their own oil
  const fallen = [...pick(inHall, 5, 0.55), ...pick(outside, 9, 0.55)];
  for (const [x, z] of fallen) add('oil', x + range(-0.5, 0.5), z + range(-0.5, 0.5), range(1.8, 2.8), Math.floor(rnd() * 3));

  // ---------------------------------------------------------------- ground decals
  const cell = (g, variant) => { // map the quad's UVs onto one cell of the 2x2 atlas
    const uv = g.attributes.uv, u0 = (variant % 2) / 2, v0 = 0.5 - Math.floor(variant / 2) / 2;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) / 2, v0 + uv.getY(i) / 2);
    return g;
  };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v3 = new THREE.Vector3();
  // ---------------------------------------------------------------- wall decals
  // faces: [axis, plane, inward sign, from, to] ; the perimeter's inner faces and the hall's long outer faces
  const faces = [['x', -45.69, 1, -45, 45], ['x', 45.69, -1, -45, 45], ['z', -45.69, 1, -45, 45], ['z', 45.69, -1, -45, 45],
    ['x', 18.84, -1, -16.5, 16.5], ['x', 33.16, 1, -16.5, 16.5]];
  const wallItems = [[], [], [], []], wallSpall = []; // wallSpall: [axis, plane, sign, along, y, size] chunks knocked out // per variant: [axis, plane, sign, along, yCentre, w, h]
  for (const [axis, plane, sgn, a0, a1] of faces) {
    const hall = Math.abs(plane) < 40;
    for (let a = a0 + range(0.5, 2); a < a1 - 1; a += range(1.6, 3.8)) {
      const v = Math.floor(rnd() * 4);
      if (v === 0) { const h = range(1.5, hall ? 3 : 3.5), w = range(2, 4); wallItems[0].push([axis, plane, sgn, a, (hall ? 7.4 : 5 + WALL_EXTRA) - h / 2, w, h]); }
      else if (v === 1) {
        const h = range(3, hall ? 6 : 4.8), w = range(2.6, 4.6); wallItems[1].push([axis, plane, sgn, a, h / 2, w, h]);
        const gx = axis === 'x' ? plane + sgn * 0.8 : a, gz = axis === 'x' ? a : plane + sgn * 0.8;
        if (inMap(gx, gz) && !blocked(gx, gz, 0)) add('soot', gx, gz, range(2, 3.2)); // the fire that made it
      } else if (v === 2) { const s = range(3, 4.6); wallItems[2].push([axis, plane, sgn, a, range(1.5, 2.6), s, s * 1.2]);
        wallSpall.push([axis, plane, sgn, a + range(-0.6, 0.6), range(1, 2.6), range(0.7, 1.4)]);
        const gx = axis === 'x' ? plane + sgn * 0.9 : a, gz = axis === 'x' ? a : plane + sgn * 0.9;
        rubble.push([gx, gz, 1.6, 26, !hall]);
        if (inMap(gx, gz)) add('soot', gx, gz, range(2.5, 3.5));
      } else { const s = range(1.3, 2.2); wallItems[3].push([axis, plane, sgn, a, range(0.8, 2.2), s, s]);
        if (rnd() < 0.6) wallSpall.push([axis, plane, sgn, a + range(-0.5, 0.5), range(0.6, 2.4), range(0.35, 0.8)]); }
    }
  }
  // at the foot of the factory's buildings (west half, tall proxies): what the fighting knocked off them
  for (const [x0, y0, z0, x1, y1, z1, t] of MAP_BOXES) if (t === 'proxy' && y1 >= 5 && y0 < 0.5 && x1 < 3)
    for (const [axis, plane, sgn, a0, a1] of [['x', x0, -1, z0, z1], ['x', x1, 1, z0, z1], ['z', z0, -1, x0, x1], ['z', z1, 1, x0, x1]])
      for (let a = a0 + 1; a < a1 - 1; a += range(3, 6)) {
        const gx = axis === 'x' ? plane + sgn * 0.6 : a, gz = axis === 'x' ? a : plane + sgn * 0.6;
        if (!outside(gx, gz) || blocked(gx, gz, 0.1) || rnd() > 0.5) continue;
        rubble.push([gx, gz, 0.9, 8, rnd() < 0.5]);
        if (rnd() < 0.35) add('soot', gx, gz, range(1.5, 2.6));
      }
  // ground decals (after the walls: fires at the foot of the walls add soot)
  ['spall', 'cracks', 'oil', 'soot'].forEach((kind, layer) => {
    if (kind === 'cracks') return; // the drawn crack lines read as paint: the photo ground's own cracks are the real ones
    const mat = kind === 'spall'
      ? new THREE.MeshLambertMaterial({ map: atlas(kind), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })
      : multiply(atlas(kind), layer);
    (kind === 'spall' ? potholes : intoTheGrain)(mat, kind);
    for (let v = 0; v < 4; v++) {
      const items = ground[kind].filter((e) => e[4] === v);
      if (!items.length) continue;
      const mesh = new THREE.InstancedMesh(cell(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), v), mat, items.length);
      items.forEach(([x, z, s, r], i) => {
        q.setFromAxisAngle(up, r);
        mesh.setMatrixAt(i, m4.compose(v3.set(x, 0.009 + layer * 0.002, z), q, new THREE.Vector3(s, 1, s)));
      });
      mesh.receiveShadow = kind === 'spall'; mesh.renderOrder = 1 + layer; mesh.name = `decay_${kind}_${v}`;
      mesh.computeBoundingSphere();
      scene.add(mesh);
    }
  });

  // every other fire and shell hit only: a mark is something that happened there, not a pattern (filtered after the dice, so nothing else moves)
  wallItems[1] = wallItems[1].filter((_, i) => i % 2 === 0); wallItems[2] = wallItems[2].filter((_, i) => i % 2 === 0);
  // grime splashed up the foot of every wall: nothing at ground level stays clean
  for (const [, , , a0, a1] of faces) for (let a = a0 + 1; a < a1 - 1; a += range(1.4, 2.4)) { rnd(); rnd(); } // (the dice of the old blobs, kept for the same reason)
  wallItems.push(faces.map(([axis, plane, sgn, a0, a1]) => [axis, plane, sgn, (a0 + a1) / 2, 0.7, a1 - a0, 1.4]));
  const wallMap = atlas('walls'), wallMat = multiply(wallMap, 3), smoke = smokeOnWall(multiply(wallMap, 3)), foot = smokeOnWall(multiply(wallMap, 3), true);
  wallItems.forEach((items, v) => {
    if (!items.length) return;
    const mesh = new THREE.InstancedMesh(cell(new THREE.PlaneGeometry(1, 1), v % 4), v === 4 ? foot : v === 1 || v === 2 ? smoke : wallMat, items.length);
    items.forEach(([axis, plane, sgn, a, y, w, h], i) => {
      // PlaneGeometry faces +z; turn it to face into the map (or away from the hall)
      const yaw = axis === 'x' ? (sgn > 0 ? Math.PI / 2 : -Math.PI / 2) : (sgn > 0 ? 0 : Math.PI);
      q.setFromAxisAngle(up, yaw);
      const p = axis === 'x' ? v3.set(plane + sgn * 0.012, y, a) : v3.set(a, y, plane + sgn * 0.012);
      mesh.setMatrixAt(i, m4.compose(p, q, new THREE.Vector3(w, h, 1)));
    });
    mesh.renderOrder = 4; mesh.name = `decay_wall_${v}`;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  });

  if (wallSpall.length) { // knocked-out brickwork: the hole shows the rough core (spall atlas, alpha)
    const mat = new THREE.MeshLambertMaterial({ map: atlas('spall'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    for (let v = 0; v < 4; v++) {
      const items = wallSpall.filter((_, i) => i % 4 === v); if (!items.length) continue;
      const mesh = new THREE.InstancedMesh(cell(new THREE.PlaneGeometry(1, 1), v), mat, items.length);
      items.forEach(([axis, plane, sgn, a, y, s], i) => {
        const yaw = axis === 'x' ? (sgn > 0 ? Math.PI / 2 : -Math.PI / 2) : (sgn > 0 ? 0 : Math.PI);
        q.setFromAxisAngle(up, yaw);
        const p = axis === 'x' ? v3.set(plane + sgn * 0.01, y, a) : v3.set(a, y, plane + sgn * 0.01);
        mesh.setMatrixAt(i, m4.compose(p, q, new THREE.Vector3(s, s, 1)));
      });
      mesh.receiveShadow = true; mesh.renderOrder = 3; mesh.name = `decay_wallspall_${v}`;
      mesh.computeBoundingSphere();
      scene.add(mesh);
    }
  }
  // ---------------------------------------------------------------- rubble: broken brick and concrete chunks
  for (const [axis, plane, sgn, a0, a1] of faces.slice(0, 4)) // and a little all along the perimeter's foot
    for (let a = a0 + 2; a < a1 - 2; a += range(3, 7)) {
      const gx = axis === 'x' ? plane + sgn * 0.5 : a, gz = axis === 'x' ? a : plane + sgn * 0.5;
      rubble.push([gx, gz, 1.0, 12, true]);
    }
  // irregular broken pieces, textured with the factory's concrete photo in world space (no flat plastic colour)
  let rs = 321; const rr = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 4294967296; };
  const rock = (g, amt) => { // pushed in and out per vertex: every piece broken differently
    g = g.toNonIndexed(); const p = g.attributes.position, v = new THREE.Vector3(), seen = new Map();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); const key = v.toArray().map((a) => a.toFixed(3)).join();
      if (!seen.has(key)) seen.set(key, 1 + (rr() - 0.5) * 2 * amt);
      v.multiplyScalar(seen.get(key)); p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals(); return g;
  };
  const chunkGeos = { conc: rock(new THREE.IcosahedronGeometry(1, 1), 0.28), brick: rock(new THREE.BoxGeometry(1.6, 0.9, 1, 2, 1, 2), 0.12) };
  const ctex = loader.load('/models/mapv2/factory_concrete.jpg');
  ctex.colorSpace = THREE.SRGBColorSpace; ctex.wrapS = ctex.wrapT = THREE.RepeatWrapping; ctex.anisotropy = 4;
  const chunkMat = (key) => {
    const m = new THREE.MeshLambertMaterial({ map: ctex });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
  { mat4 mi = modelMatrix * instanceMatrix; vec3 wp = (mi * vec4(position, 1.0)).xyz, an = abs(normalize(mat3(mi) * normal));
    vMapUv = (an.y > max(an.x, an.z) ? wp.xz : an.x > an.z ? wp.zy : wp.xy) * ${key === 'brick' ? '1.6' : '0.9'}; }`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.2) * 1.5;`);
    };
    m.customProgramCacheKey = () => 'decay_rubble_tex_' + key;
    return m;
  };
  const brick = chunkMat('brick'), conc = chunkMat('conc');
  const chunks = { brick: [], conc: [] };
  for (const [cx, cz, spread, n, isBrick] of rubble) for (let k = 0; k < n; k++) {
    const r = spread * Math.sqrt(rnd()), t = rnd() * Math.PI * 2, x = cx + Math.cos(t) * r, z = cz + Math.sin(t) * r;
    if (!inMap(x, z) || blocked(x, z, 0)) continue;
    const s = range(0.035, 0.13) * (1 - 0.5 * r / spread); // broken pieces, not boulders
    (isBrick && rnd() < 0.7 ? chunks.brick : chunks.conc).push([x, z, s]);
  }
  for (const [key, mat] of [['brick', brick], ['conc', conc]]) {
    const list = chunks[key]; if (!list.length) continue;
    const mesh = new THREE.InstancedMesh(chunkGeos[key], mat, list.length);
    const e = new THREE.Euler(), col = new THREE.Color();
    list.forEach(([x, z, s], i) => {
      q.setFromEuler(e.set(rnd() * 3, rnd() * 3, rnd() * 3));
      const h = range(0.3, 0.55);
      q.setFromEuler(e.set(range(-0.3, 0.3), rnd() * 6.3, range(-0.3, 0.3))); // lying flat-ish, not balanced on a point
      mesh.setMatrixAt(i, m4.compose(v3.set(x, s * h * 0.6, z), q, new THREE.Vector3(s * range(1, 1.9), s * h, s * range(0.8, 1.5))));
      const k = range(0.55, 1); // dusty, sooted, never clean
      mesh.setColorAt(i, key === 'brick' ? col.setRGB(0.5 * k, 0.27 * k, 0.19 * k) : col.setRGB(0.36 * k, 0.35 * k, 0.33 * k)); // dusty brick, grey concrete
    });
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = `decay_rubble_${key}`;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }

  // ---------------------------------------------------------------- broken road: slabs of asphalt lifted out of the holes
  // Thin irregular plates, asphalt on top and the grey base course on the broken edges, lying tilted round the hole
  // and some propped against its rim. All under 0.3 m.
  if (slabs.length) {
    const tex = loader.load('/models/mapv2/decals/asphalt_chunk.jpg');
    tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8; tex.repeat.set(0.35, 0.35);
    const top = new THREE.MeshLambertMaterial({ map: tex, color: 0xffffff });
    const edge = new THREE.MeshLambertMaterial({ color: 0x57544f, flatShading: true }); // the broken edge: dirty grey base course
    const shapes = [];
    for (let v = 0; v < 4; v++) { // four broken outlines, 1 m across before scaling
      const sh = new THREE.Shape(), n = 5 + v, pts = [];
      for (let k = 0; k < n; k++) { const t = (k + range(-0.3, 0.3)) / n * Math.PI * 2, r = range(0.32, 0.5); pts.push([Math.cos(t) * r, Math.sin(t) * r]); }
      pts.forEach(([x, y], k) => (k ? sh.lineTo(x, y) : sh.moveTo(x, y)));
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false }).rotateX(-Math.PI / 2); // lies flat, top at y 0.07
      shapes.push(g);
    }
    const lists = [[], [], [], []];
    for (const [cx, cz, spread, n] of slabs) for (let k = 0; k < n; k++) {
      const t = rnd() * Math.PI * 2, r = spread * (0.75 + 0.55 * rnd()), x = cx + Math.cos(t) * r, z = cz + Math.sin(t) * r;
      if (!inMap(x, z) || blocked(x, z, 0)) continue;
      lists[Math.floor(rnd() * 4)].push([x, z, t, range(0.22, 0.6), rnd() < 0.3]);
    }
    const e = new THREE.Euler();
    lists.forEach((list, v) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(shapes[v], [top, edge], list.length);
      list.forEach(([x, z, t, s, propped], i) => {
        // propped: one edge on the rim, tilted up to 35 degrees, facing the hole; otherwise lying nearly flat
        const tilt = propped ? range(0.35, 0.6) : range(0, 0.12);
        q.setFromEuler(e.set(range(-0.06, 0.06), -t + range(-0.4, 0.4), tilt, 'YXZ'));
        const lift = propped ? Math.sin(tilt) * s * 0.45 : 0;
        mesh.setMatrixAt(i, m4.compose(v3.set(x, lift, z), q, new THREE.Vector3(s, range(0.7, 1.2), s * range(0.7, 1))));
      });
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = `decay_slabs_${v}`;
      mesh.computeBoundingSphere();
      scene.add(mesh);
    });
  }

  // ---------------------------------------------------------------- crushed drums on their side, rusted through
  const dirt = new Map(), rust = loader.load('/models/props/tanker_burnt.jpg');
  rust.colorSpace = THREE.SRGBColorSpace; rust.wrapS = rust.wrapT = THREE.RepeatWrapping; rust.repeat.set(2, 1);
  const grimy = (m) => {
    if (!dirt.has(m)) {
      const c = m.clone(); // the paint is gone: rust all over, like the wrecked cabs
      c.map = rust; c.color.set(0xa08878); c.roughness = 0.9; c.metalness = 0.25;
      c.roughnessMap = null; c.metalnessMap = null;
      dirt.set(m, c);
    }
    return dirt.get(m);
  };
  const drum = gltfCache?.Barrel_01;
  if (drum) {
    const box = drum.box, size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const len = 0.88, dia = 0.47; // squashed: a 0.58 m drum flattened to 0.47
    for (const [x, z] of fallen) {
      const o = drum.scene.clone(true);
      o.position.set(-c.x, -c.y, -c.z);
      const tip = new THREE.Group(); tip.add(o);
      tip.scale.set(dia / size.x, len / size.y, (dia / size.z) * 1.12);
      tip.rotation.z = Math.PI / 2; // on its side
      tip.position.y = dia / 2;
      const holder = new THREE.Group(); holder.add(tip);
      holder.rotation.y = rnd() * Math.PI * 2;
      holder.position.set(x, 0, z);
      holder.traverse((m) => {
        if (!m.isMesh) return;
        m.castShadow = true; m.receiveShadow = true;
        m.material = grimy(m.material);
      });
      propRoot.add(holder);
    }
  }
  dirtPiles(scene, loader);
}

// ---------------------------------------------------------------- heaps of earth and spoil, dumped and washed flat
// Low mounds (0.15..0.42 m, under the 0.5 m rule), a ragged outline that sinks into the ground, gravelly brown
// earth with damp dark at the foot and a few stones; on open ground, in corners and along the walls.
function dirtPiles(scene, loader) {
  let ds = 2024; const dr = () => { ds = (ds * 1664525 + 1013904223) >>> 0; return ds / 4294967296; };
  const dg = (a, b) => a + (b - a) * dr();
  const spots = [];
  for (let k = 0; k < 400 && spots.length < 34; k++) {
    const x = dg(-44.5, 44.5), z = dg(-44.5, 44.5), R = dg(0.5, 0.9);
    if (!outside(x, z) || blocked(x, z, R * 0.9) || spots.some(([a, b, r]) => Math.hypot(a - x, b - z) < r + R + 2)) continue;
    spots.push([x, z, R, dg(0.3, 0.38)]); // the shape peaks at about 1.2 H: under 0.46 m
  }
  const geos = [];
  for (let v = 0; v < 3; v++) { // three heap shapes, 1 m radius before scaling: a polar mesh, so the outline is smooth
    const o = [dg(0, 9), dg(0, 9)], RINGS = 18, SEG = 64, pos = [], idx = [];
    const n2 = (x, z) => Math.sin(x * 2.1 + o[0]) * Math.cos(z * 1.7 + o[1]) * 0.5 + Math.sin(x * 4.3 - z * 3.1 + o[0]) * 0.3 + Math.sin(x * 9.1 + z * 7.7 + o[1]) * 0.18 + Math.sin(x * 17.3 - z * 13.1) * 0.08;
    for (let i = 0; i <= RINGS; i++) for (let j = 0; j < SEG; j++) {
      const th = j / SEG * Math.PI * 2, edge = 0.85 + 0.14 * Math.sin(th * 3 + o[0]) + 0.07 * Math.sin(th * 7 + o[1]) + 0.03 * Math.sin(th * 13);
      const t = i / RINGS, r = t * 1.12, x = Math.cos(th) * r * edge, z = Math.sin(th) * r * edge;
      const h = r < 1 ? Math.pow(1 - r * r, 0.75) * (0.9 + 0.28 * n2(x, z)) + 0.08 * n2(x * 3.3, z * 3.3) * (1 - r) : -0.05 * (r - 1) / 0.12; // the foot sinks into the ground
      pos.push(x, h, z);
      if (i < RINGS) { const a = i * SEG + j, b = i * SEG + (j + 1) % SEG; idx.push(a, b, a + SEG, b, b + SEG, a + SEG); }
    }
    const seg = new THREE.BufferGeometry(); seg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); seg.setIndex(idx);
    seg.computeVertexNormals(); geos.push(seg);
  }
  const tex = loader.load('/models/mapv2/decals/asphalt_chunk.jpg');
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8;
  const mat = new THREE.MeshLambertMaterial({ map: tex });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vDW;\nvarying vec3 vDN;\nvoid main() {')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n  vDW = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz; vMapUv = vDW.xz * 2.6 + vDW.y * 1.7;\n  vDN = normalize(mat3(modelMatrix * instanceMatrix) * normal);');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vDW;
varying vec3 vDN;
float dh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float dn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(dh(i), dh(i + vec2(1, 0)), f.x), mix(dh(i + vec2(0, 1)), dh(i + vec2(1, 1)), f.x), f.y); }
void main() {`).replace('#include <map_fragment>', `#include <map_fragment>
  { float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    vec3 earth = mix(vec3(0.2, 0.16, 0.12), vec3(0.3, 0.25, 0.19), dn(vDW.xz * 1.3)) * (0.15 + 2.1 * l); // gravelly brown earth: the asphalt photo's grit, strong
    earth *= 0.75 + 0.45 * dn(vDW.xz * 7.0) * dn(vDW.xz * 19.0 + 3.0);
    earth = mix(earth, vec3(0.2, 0.17, 0.13), (1.0 - smoothstep(0.0, 0.12, vDW.y)) * 0.6);           // damp at the foot
    earth = mix(earth, earth * vec3(0.85, 0.92, 0.7), smoothstep(0.7, 0.9, dn(vDW.xz * 2.0 + 7.0)) * 0.35); // a little green
    for (int k = 0; k < 2; k++) { // round pebbles of two sizes, each cell maybe holding one
      float sc = k == 0 ? 26.0 : 48.0; vec2 q = vDW.xz * sc + vDW.y * 3.0 + float(k) * 7.3, ci = floor(q), f = fract(q);
      float hsh = dh(ci + 1.7), r = 0.18 + 0.22 * dh(ci + 9.1);
      vec2 cc = vec2(0.3 + 0.4 * dh(ci), 0.3 + 0.4 * dh(ci + 3.3));
      float d = length((f - cc) * vec2(1.0, 1.3));
      float stone = (1.0 - smoothstep(r * 0.7, r, d)) * step(0.55, hsh);
      vec3 sc3 = mix(vec3(0.36, 0.34, 0.3), vec3(0.2, 0.17, 0.14), dh(ci + 5.0)) * (0.8 + 0.5 * (cc.y - f.y + 0.5)); // lit from above
      earth = mix(earth, sc3, stone * 0.45);
      earth *= 1.0 - 0.35 * (1.0 - smoothstep(r, r * 1.35, d)) * smoothstep(r * 0.9, r, d) * step(0.55, hsh); // its shadow ring
    }
    earth *= 0.8 + 0.35 * dn(vDW.xz * 60.0);                                                     // fine grain
    vec3 nn = normalize(vDN);
    earth *= mix(0.55, 1.08, smoothstep(0.3, 0.95, nn.y)) * (0.9 + 0.2 * smoothstep(-0.5, 0.8, nn.x * 0.6 + nn.z * 0.4)); // the slopes darker: reads as a heap in the shade too
    diffuseColor.rgb = earth;
  }`);
  };
  mat.customProgramCacheKey = () => 'decay_dirt';
  const lists = [[], [], []];
  spots.forEach((sp) => lists[Math.floor(dr() * 3)].push(sp));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  lists.forEach((list, v) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geos[v], mat, list.length);
    list.forEach(([x, z, R, H], i) => mesh.setMatrixAt(i, m4.compose(new THREE.Vector3(x, 0.005, z), q.setFromAxisAngle(up, dr() * 6.3), new THREE.Vector3(R * dg(0.8, 1.2), H, R))));
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = `decay_dirt_${v}`;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  });
  // clods and stones on the heaps and round their foot
  const clodGeo = (() => { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, seen = new Map(), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = v.toArray().map((a) => a.toFixed(3)).join(); if (!seen.has(k)) seen.set(k, 0.7 + 0.5 * dr()); v.multiplyScalar(seen.get(k)); p.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals(); return g; })(), clods = [];
  for (const [x, z, R, H] of spots) for (let k = 0; k < 40; k++) {
    const t = dr() * 6.3, r = R * Math.sqrt(dr()) * 1.15, rr = Math.min(1, r / (R * 0.85));
    clods.push([x + Math.cos(t) * r, Math.max(0, Math.pow(Math.max(0, 1 - rr * rr), 0.75) * H * 0.85), z + Math.sin(t) * r, dg(0.012, 0.05)]);
  }
  const cm = new THREE.InstancedMesh(clodGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), clods.length);
  const e = new THREE.Euler(), col = new THREE.Color();
  clods.forEach(([x, y, z, s], i) => {
    cm.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(dr() * 3, dr() * 3, dr() * 3)), new THREE.Vector3(s, s * 0.7, s * dg(0.8, 1.3))));
    const k = dg(0.6, 1); cm.setColorAt(i, dr() < 0.6 ? col.setRGB(0.24 * k, 0.19 * k, 0.14 * k) : col.setRGB(0.33 * k, 0.32 * k, 0.3 * k));
  });
  cm.castShadow = true; cm.receiveShadow = true; cm.name = 'decay_dirt_clods'; cm.computeBoundingSphere();
  scene.add(cm);
}
