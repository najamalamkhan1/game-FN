// The sights on the guns (models: tools/blender/build_optics.py). Each sits on its gun's rail, held by the part it is screwed to, and one looks through it:
// the mark is not painted on the glass but hangs far away in the gun's own direction, as in a real one. So it stays on the target when the gun moves
// a little, and is gone when one does not look through the glass. The sniper rifle keeps the telescope it came with.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// at: the rail under the sight, metres from the gun's own sight (right, up, back); eye: how far the glass is from the eye when aiming;
// on: the part that carries it (or the one that carries the muzzle); off: iron sights that come off, [lowest y, from z, to z]
export const OPTICS = {
  ar: { kind: 'holo', up: 0.041, at: [0, -0.041, -0.06], eye: 0.135, off: [[-0.0402, -0.014, 0.066], [-0.062, -0.415, -0.365]] },
  smg: { kind: 'dot', up: 0.038, at: [0, -0.052, -0.04], eye: 0.125, off: [[-0.047, -0.1, -0.04], [-0.047, -0.38, -0.35]] },
  lmg: { kind: 'prism', up: 0.042, at: [0, -0.029, -0.1], eye: 0.155, on: /^lid_LMG/, hide: /^handle_LMG/, off: [[-0.03, 0.005, 0.115]] },
  pistol: { kind: 'mini', up: 0.0185, at: [0, 0.0005, 0.014], eye: 0.21, off: [] },
  shotgun: { kind: 'mini', up: 0.0185, at: [0, 0.03, 0.13], eye: 0.17, off: [] },
};
const MARK = { holo: 1, dot: 2, prism: 3, mini: 4 }, TUBE = { 2: new THREE.Vector2(0.038, 0.0125), 3: new THREE.Vector2(0.042, 0.0153) }; // how high the tube's middle is, how wide its glass

const glass = (mark, coat) => { const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, uniforms: { mark: { value: mark }, coat: { value: coat ? 1 : 0 }, tube: { value: TUBE[mark] || new THREE.Vector2() } },
  vertexShader: `varying vec3 vD; varying vec3 vL;
void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); mat3 r = mat3(normalize(modelViewMatrix[0].xyz), normalize(modelViewMatrix[1].xyz), normalize(modelViewMatrix[2].xyz)); vD = transpose(r) * mv.xyz; vL = position; gl_Position = projectionMatrix * mv; }`, // the way one looks, as the sight sees it
  fragmentShader: `uniform float mark, coat; uniform vec2 tube; varying vec3 vD, vL;
float line(float d, float w) { float a = fwidth(d) + 1e-5; return 1.0 - smoothstep(w - a, w + a, abs(d)); }
void main() {
  vec3 d = normalize(vD); bool behind = d.z < 0.0; vec2 p = d.xy / max(-d.z, 0.05); float r = length(p), lit = 0.0, ink = 0.0;
  if (behind && coat < 0.5) {
    float px = fwidth(r) + 1e-5;
    if (mark < 1.5) { lit = max(1.0 - smoothstep(0.0021, 0.0021 + px, r), line(r - 0.031, 0.0014)); float t = min(abs(p.x), abs(p.y)); lit = max(lit, line(t, 0.0014) * step(0.031, r) * (1.0 - step(0.0385, r))); }            // a ring with four strokes
    else if (mark < 2.5) lit = 1.0 - smoothstep(0.003, 0.003 + px, r);
    else if (mark < 3.5) { float e = abs(p.x) * 1.15 + p.y; lit = line(e, 0.0016) * step(abs(p.x), 0.0085) * step(p.y, 0.0016);                                          // a lit chevron; its point is the aim. Etched: the posts and drop marks
      ink = max(line(p.y, 0.0007) * step(0.022, abs(p.x)), line(p.x, 0.0007) * step(p.y, -0.013)); ink = max(ink, line(p.y, 0.0016) * step(0.04, abs(p.x))); for (int i = 1; i < 5; i++) { float y = -0.013 - float(i) * 0.0085; ink = max(ink, line(p.y - y, 0.0006) * step(abs(p.x), 0.0075 - float(i) * 0.0011)); } }
    else lit = 1.0 - smoothstep(0.0034, 0.0034 + px, r);
  }
  float halo = behind && coat < 0.5 ? exp(-r * r / 0.00009) * 0.16 : 0.0, graze = pow(1.0 - abs(d.z), 3.0);
  vec3 tint = behind ? vec3(0.35, 0.5, 0.52) : mix(vec3(0.3, 0.05, 0.1), vec3(0.35, 0.45, 0.6), 0.35 + 0.65 * graze); float a = behind ? (coat > 0.5 ? 0.0 : 0.05 + 0.2 * graze) : (coat > 0.5 ? 0.6 : 0.12 + 0.3 * graze);
  vec3 c = tint; c = mix(c, vec3(0.01), ink * 0.9); a = max(a, ink * 0.88); c = mix(c, vec3(1.0, 0.075, 0.045), max(lit, halo)); a = max(a, max(lit, halo));
  if (behind && coat < 0.5 && tube.y > 0.0) { float e = smoothstep(0.74, 1.0, length(vec2(vL.x, vL.y - tube.x)) / tube.y); e *= e; c = mix(c, vec3(0.0), min(1.0, e * 9.0)); a = max(a, e * 0.97); } // the edge of what one sees
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}` }); m.name = coat ? 'optic_coat' : 'optic_glass'; return m; };

const parts = new Map(), M = {}; let loading = null;
export function loadOptics() {
  return loading ||= new GLTFLoader().loadAsync('/models/fps/optics.glb').then(({ scene }) => {
    const std = (name, o) => (M[name] = Object.assign(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), { name: 'optic_' + name }));
    std('body', { color: 0x2a2b2d, roughness: 0.52, metalness: 0.35 }); std('rubber', { color: 0x141414, roughness: 0.95 }); std('dark', { color: 0x060606, roughness: 1, envMapIntensity: 0.25, side: THREE.DoubleSide }); std('steel', { color: 0x8d8f92, roughness: 0.38, metalness: 0.9 }); std('fiber', { color: 0xff3a1c, emissive: 0x7a1205, roughness: 0.3 });
    scene.traverse((o) => { if (!o.isMesh) return; const [kind, mat] = o.name.split('_'); if (!parts.has(kind)) parts.set(kind, []); parts.get(kind).push([mat, o.geometry]); });
    for (const k of parts.keys()) { M['glass' + k] = glass(MARK[k], false); } M.coat = glass(0, true); M.clear = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }); M.clear.name = 'optic_clear';
  });
}
function sightOf(kind) {
  const g = new THREE.Group(); g.name = 'optic'; for (const [mat, geo] of parts.get(kind) || []) { const m = new THREE.Mesh(geo, mat === 'glass' ? M['glass' + kind] : M[mat]); m.frustumCulled = false; if (/glass|coat/.test(mat)) m.renderOrder = mat === 'coat' ? 2 : 3; g.add(m);
    if (mat === 'glass' && TUBE[MARK[kind]]) { const k = new THREE.Mesh(geo, M.clear); k.position.z = -0.0006; k.renderOrder = -1; k.frustumCulled = false; k.visible = false; g.add(k); g.userData.clear = k; } } return g; // (clear: aiming, the eye sees only the picture in the glass, nothing of the tube behind it)
}
// Puts the sight on. `zero`: the gun's own sight in `holder`'s space; returns it; middleOf() tells where one looks through it
export function fitOptic(id, { model, holder, barrel, zero }, first) {
  const fit = OPTICS[id]; if (!fit || !parts.has(fit.kind)) return null;
  const inv = holder.matrixWorld.clone().invert(), v = new THREE.Vector3();
  if (first) model.traverse((o) => { // (the shape is shared by all who have this gun: done once)
    const m = [].concat(o.material)[0]; if (!o.isMesh || /arm|hand|glove|^optic/i.test(m?.name || '') || !fit.off.length) return;
    const P = o.geometry.attributes.position, high = new Int8Array(P.count); let any = false;
    for (let i = 0; i < P.count; i++) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld).applyMatrix4(inv).sub(zero); if (Math.abs(v.x) < 0.045) fit.off.forEach(([y, a, b], k) => { if (v.y > y && v.z > a && v.z < b) { high[i] = k + 1; any = true; } }); }
    if (!any) return; const I = o.geometry.index ? o.geometry.index.array : Uint32Array.from({ length: P.count }, (_, i) => i), keep = []; for (let t = 0; t < I.length; t += 3) if (!(high[I[t]] && high[I[t]] === high[I[t + 1]] && high[I[t]] === high[I[t + 2]])) keep.push(I[t], I[t + 1], I[t + 2]);
    o.geometry.setIndex(keep);
  });
  if (fit.hide) model.traverse((o) => { if (fit.hide.test(o.name)) o.visible = false; }); // (the carrying handle stood in the picture)
  let on = barrel; if (fit.on) model.traverse((o) => { if (fit.on.test(o.name)) on = o; });
  const g = sightOf(fit.kind); g.position.copy(zero).add(v.fromArray(fit.at)); holder.add(g); holder.updateMatrixWorld(true); on.attach(g);
  g.userData.up = fit.up; return g;
}
// the middle of the glass and how the sight is turned, in `holder`'s space
export function middleOf(g, holder) { const inv = holder.matrixWorld.clone().invert().multiply(g.matrixWorld), at = new THREE.Vector3(0, g.userData.up, 0).applyMatrix4(inv), q = new THREE.Quaternion(); inv.decompose(new THREE.Vector3(), q, new THREE.Vector3()); return { at, q }; }
