// Map v2: outside the yard. Visual only; collision is unchanged.
//  - raiseWall: the perimeter wall is drawn WALL_EXTRA taller than its 5 m collision. Its top (coping, razor
//    wire, the brick above the gate) moves up; the brick is mapped in world metres so the bricks keep their size.
//  - cityDamage: the city ring has been fought over too: whole sections of the upper floors collapsed (ragged
//    break line, charred edge, the burnt-out inside showing), soot plumes from burnt windows, rain and soot
//    streaks, about half the windows burnt out black.
import * as THREE from 'three';

const HASH = /* glsl */ `
float ch(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ch(i), ch(i + vec2(1, 0)), f.x), mix(ch(i + vec2(0, 1)), ch(i + vec2(1, 1)), f.x), f.y); }
`;

const onPerimeter = (v) => Math.abs(v.x) > 45.2 || Math.abs(v.z) > 45.2;

export function raiseWall(ground, extra) {
  const v = new THREE.Vector3(), inv = new THREE.Matrix4();
  const bricks = new Set();
  ground.updateWorldMatrix(true, true);
  ground.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const name = o.material.name || '';
    if (!/^(v2_brick|v2_wall_concrete|v2_coping|v2_steel|v2_gate)/.test(name)) return;
    const src = o.geometry.attributes.position, pos = new Float32Array(src.count * 3);
    inv.copy(o.matrixWorld).invert();
    let moved = 0;
    for (let i = 0; i < src.count; i++) {
      v.fromBufferAttribute(src, i).applyMatrix4(o.matrixWorld);
      if (v.y > 4.6 && onPerimeter(v)) { v.y += extra; moved++; }
      v.applyMatrix4(inv); pos[3 * i] = v.x; pos[3 * i + 1] = v.y; pos[3 * i + 2] = v.z;
    }
    if (!moved) return;
    o.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); // dequantised: positions moved in world metres
    o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere();
    if (name.startsWith('v2_brick')) bricks.add(o.material);
  });
  // the brick body is now taller: map it in world metres (2.8 m a tile, as built) instead of stretching it
  for (const m of bricks) {
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
  {
    vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz, wn = abs(normalize(mat3(modelMatrix) * normal));
    if (wn.y < 0.5 && (abs(wp.x) > 45.2 || abs(wp.z) > 45.2)) {
      vec2 w = vec2(wn.x > wn.z ? wp.z : wp.x, wp.y) / 2.8;
      #ifdef USE_MAP
      vMapUv = (mapTransform * vec3(w, 1.0)).xy;
      #endif
      #ifdef USE_NORMALMAP
      vNormalMapUv = (normalMapTransform * vec3(w, 1.0)).xy;
      #endif
      #ifdef USE_ROUGHNESSMAP
      vRoughnessMapUv = (roughnessMapTransform * vec3(w, 1.0)).xy;
      #endif
      #ifdef USE_METALNESSMAP
      vMetalnessMapUv = (metalnessMapTransform * vec3(w, 1.0)).xy;
      #endif
      #ifdef USE_AOMAP
      vAoMapUv = (aoMapTransform * vec3(w, 1.0)).xy;
      #endif
    }
    vBW = vec3(wn.x > wn.z ? wp.z : wp.x, wp.y, wn.x > wn.z ? sign(wp.x) * 40.0 : sign(wp.z) * 90.0);
  }`).replace('void main() {', 'varying vec3 vBW;\nvoid main() {');
      // one photo over 360 m of wall was seen to repeat, every brick bright and every joint white: it is mixed with itself shifted, sooty, and stained from above and below
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vBW;
float bwh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float bwn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(bwh(i), bwh(i + vec2(1, 0)), f.x), mix(bwh(i + vec2(0, 1)), bwh(i + vec2(1, 1)), f.x), f.y); }
float bwf(vec2 p) { return 0.55 * bwn(p) + 0.3 * bwn(p * 2.3 + 5.0) + 0.15 * bwn(p * 5.1 + 2.0); }
void main() {`).replace('#include <map_fragment>', `#include <map_fragment>
  { vec2 q = vec2(vBW.x + vBW.z, vBW.y); float big = bwf(q * vec2(0.11, 0.23)), mid = bwf(q * vec2(0.5, 0.8) + 7.0);
    #ifdef USE_MAP
    vec3 two = texture2D(map, vMapUv + vec2(0.5, 0.25)).rgb * diffuse; diffuseColor.rgb = mix(diffuseColor.rgb, two, smoothstep(0.46, 0.5, bwf(q * 0.3 + 31.0)));
    #endif
    vec3 c = diffuseColor.rgb; float l = dot(c, vec3(0.3, 0.59, 0.11));
    c = mix(vec3(l), c, 0.72); c *= mix(1.0, 0.5, smoothstep(0.22, 0.45, l));                        // joints: old grey mortar, not white
    c *= mix(vec3(0.5, 0.49, 0.5), vec3(0.98, 0.93, 0.88), smoothstep(0.28, 0.68, big)) * (0.78 + 0.36 * mid);  // soot in clouds, some parts washed cleaner
    float one = bwn(floor(q / vec2(0.235, 0.076)) * 1.7); c *= 0.84 + 0.3 * one;                                // no two bricks burnt alike
    float run = smoothstep(0.5, 0.82, bwf(vec2(q.x * 2.1, q.y * 0.1) + 3.0)) * smoothstep(0.5, 5.5, vBW.y); c *= 1.0 - 0.5 * run; // what ran down from the coping
    float salt = smoothstep(0.62, 0.8, bwf(q * vec2(0.45, 0.9) + 19.0)) * (1.0 - smoothstep(1.0, 3.2, vBW.y)); c = mix(c, vec3(0.3, 0.29, 0.27), salt * 0.3);
    float damp = 1.0 - smoothstep(0.2, 1.5, vBW.y + (mid - 0.5) * 1.5); c *= mix(vec3(1.0), vec3(0.5, 0.52, 0.45), damp * 0.8);
    diffuseColor.rgb = c; }`);
    };
    m.customProgramCacheKey = () => 'v2_brick_world2';
    m.needsUpdate = true;
  }
}

export function cityDamage(city) {
  // per vertex: the top of its building (highest point within 1 m along the row) and the along-row coordinate
  const meshes = [], v = new THREE.Vector3(), tops = new Map();
  const key = (p) => { const ns = Math.abs(p.z) > Math.abs(p.x); return `${ns ? (p.z > 0 ? 'n' : 's') : (p.x > 0 ? 'e' : 'w')}${Math.floor(ns ? p.x : p.z)}`; };
  city.updateWorldMatrix(true, true);
  city.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || /^(ring_street|lamp)/.test(o.name)) return;
    const mats = [].concat(o.material);
    if (!mats.some((m) => /modular|aircon|city_(interior|hull|roof)/.test(m.name))) return;
    meshes.push(o);
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      const k = key(v); if (!(tops.get(k) >= v.y)) tops.set(k, v.y);
    }
  });
  for (const o of meshes) {
    const p = o.geometry.attributes.position, top = new Float32Array(p.count), al = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      top[i] = tops.get(key(v));
      al[i] = (Math.abs(v.z) > Math.abs(v.x) ? v.x : v.z) + (Math.abs(v.z) > Math.abs(v.x) ? (v.z > 0 ? 300 : 600) : (v.x > 0 ? 900 : 1200));
    }
    o.geometry.setAttribute('aTop', new THREE.BufferAttribute(top, 1));
    o.geometry.setAttribute('aAlong', new THREE.BufferAttribute(al, 1));
  }
  const done = new Map();
  for (const o of meshes) {
    o.material = [].concat(o.material).map((m) => {
      if (done.has(m)) return done.get(m);
      const glass = /glass/i.test(m.name);
      const c = m.clone();
      c.side = THREE.DoubleSide; // where the top has fallen in, the inside shows (dark, burnt)
      c.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute float aTop;\nattribute float aAlong;\nvarying vec3 vCW;\nvarying vec3 vCN;\nvarying float vTop;\nvarying float vAl;\nvoid main() {')
          .replace('#include <project_vertex>', '#include <project_vertex>\n  vCW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vCN = normalize(mat3(modelMatrix) * normal);\n  vTop = aTop;\n  vAl = aAlong;');
        sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vCW;\nvarying vec3 vCN;\nvarying float vTop;\nvarying float vAl;\n${HASH}\nvoid main() {
  // collapsed sections: in half the 7 m stretches the top 2 to 9 m is gone, along a ragged break line
  float bc = floor(vAl / 7.0), cut = 1e5;
  if (ch(vec2(bc, 3.7)) < 0.5) {
    float e = abs(fract(vAl / 7.0) - 0.5) * 2.0;
    float dep = (2.0 + 7.0 * ch(vec2(bc, 8.1))) * (0.45 + 0.55 * cn(vec2(vAl * 0.5, bc))) * (1.0 - smoothstep(0.55, 1.0, e) * 0.8);
    cut = vTop - dep - (cn(vec2(vAl * 4.0, 1.0)) - 0.5) * 0.7;
  }
  if (vCW.y > cut) discard;
  // shell holes blown through the walls (15% of 4.5 x 3.2 m patches above the ground floor): the burnt inside shows
  float hole = 9.0;
  {
    vec2 hc = floor(vec2(vAl / 4.5, vCW.y / 3.2)), hf = fract(vec2(vAl / 4.5, vCW.y / 3.2)) - 0.5;
    if (hc.y >= 1.0 && ch(hc + 41.0) < 0.15) {
      vec2 q = (hf - (vec2(ch(hc + 3.0), ch(hc + 5.0)) - 0.5) * 0.3) * vec2(4.5, 3.2);
      hole = length(q / vec2(1.0 + ch(hc + 9.0), 0.8 + 0.6 * ch(hc + 11.0))) + (cn(q * 2.2 + hc) - 0.5) * 0.7;
      // (the shells have no inside walls: the hole is painted as the burnt room, not cut, so no sky shows through)
    }
  }`)
          .replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec3 n = normalize(vCN);
    float u = vAl, y = vCW.y, d = 0.0;
    ${glass ? `vec2 pc = vec2(u / 1.6, y / 3.0), pf = fract(pc); float pane = ch(floor(pc) + 17.0);
    float edge = min(min(pf.x, 1.0 - pf.x), min(pf.y, 1.0 - pf.y));
    if (pane < 0.4) {                                   // smashed: jagged shards round the frame, the dark room behind
      diffuseColor.rgb *= edge * 6.0 - cn(pc * 7.0 + pane * 23.0) * 1.2 > 0.1 ? 0.025 : 0.3; // the room dark, shards grey
    } else if (pane < 0.58) {                           // boarded up: weathered planks
      float pl = fract(pf.y * 5.0 + cn(pc * 3.0) * 0.15);
      diffuseColor.rgb = vec3(0.3, 0.24, 0.17) * (0.55 + 0.45 * cn(vec2(pf.x * 9.0, floor(pf.y * 5.0) + pane * 50.0))) * (pl < 0.08 ? 0.35 : 1.0);
    } else diffuseColor.rgb *= pane < 0.75 ? 0.05 : mix(0.25, 0.5, pane); // burnt black, or filthy` : ''}
    // soot plume above a burnt-out window
    float c = floor(u / 6.0), h = ch(vec2(c, 7.3));
    if (h < 0.36) {
      float cx = (c + 0.3 + 0.4 * ch(vec2(c, 2.1))) * 6.0, y0 = 7.0 + floor(ch(vec2(c, 5.5)) * 5.0) * 3.0, yy = y - y0;
      float w = 0.9 + max(yy, 0.0) * 0.4, dd = abs(u - cx + (cn(vec2(yy * 0.5, c)) - 0.5) * 1.4) / w;
      d = (1.0 - smoothstep(0.25, 1.0, dd)) * smoothstep(-0.4, 0.4, yy) * (1.0 - smoothstep(4.0, 11.0, yy)) * 0.72 * (0.55 + 0.6 * cn(vec2(u * 2.3, y * 0.4)));
    }
    // streaks of rain and soot down the facade
    d = max(d, smoothstep(0.5, 0.75, cn(vec2(u * 3.0, 0.5)) * cn(vec2(u * 0.9, y * 0.1))) * 0.5);
    d *= 1.0 - smoothstep(0.6, 0.9, abs(n.y)); // walls only, not roofs
    // cracks running up from the ground and from the holes
    d = max(d, (1.0 - smoothstep(0.0, 0.035, abs(cn(vec2(u * 0.7, y * 0.35)) - 0.5) * 0.4)) * smoothstep(0.55, 0.7, cn(vec2(u * 0.13, y * 0.08) + 4.0)) * 0.7);
    // charred and spalled round the shell holes
    d = max(d, (1.0 - smoothstep(1.0, 1.9, hole)) * 0.72);
    // charred along the break
    if (cut < 1e4) d = max(d, (1.0 - smoothstep(0.0, 3.0, cut - y)) * (0.45 + 0.4 * cn(vec2(u * 1.3, y * 0.7))));
    diffuseColor.rgb *= 1.0 - d;
    if (hole < 1.0) diffuseColor.rgb = vec3(0.04, 0.035, 0.03) * (0.7 + 0.6 * cn(vec2(u, y) * 1.7)); // the burnt room through the hole
    if (!gl_FrontFacing) diffuseColor.rgb = vec3(0.045, 0.04, 0.037); // the burnt-out inside
  }`);
      };
      c.customProgramCacheKey = () => `city_damage3_${glass ? 'g' : 'w'}`;
      done.set(m, c);
      return c;
    });
    if (o.material.length === 1) o.material = o.material[0];
  }
}
