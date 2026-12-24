// Another graphics level needs shaders of its own (lights, reflections, the picture it is drawn into). Built when they are
// first seen, they stopped a match for 40 s. So they are built beforehand, a few at a time, while the match goes on
// with the old level; main.js changes over once all are there. Works for every map.
import { LEVELS, dressed } from './perf.js';

const rest = () => new Promise((r) => setTimeout(r, 12)); // lets a frame or two through
const AT_ONCE = 3, WORK = 6; // shaders the graphics driver works on at a time; ms on the page before the game goes on

// cast: gives the fighters and guns that may still turn up, one after the other, dressed for that level
// target: the picture the level is drawn into (null: the screen). extra: [object, material, target, scene] besides the scene (every shader depends on the number of lights in its scene)
// gone: () => has something else been chosen meanwhile? tell: how far it is, 0 to 1
export async function buildLevel(name, { renderer, scene, camera, effects, target, extra = [], skip, cast }, gone, tell) {
  const L = LEVELS[name], all = () => renderer.info.programs, waiting = () => all().filter((q) => !q.isReady()).length;
  // lights are counted per scene: with a stand-in for it the running match does not notice
  const stage = Object.create(scene), pictures = new Set(), seen = new Set();
  const build = (o, m, to, sc = stage) => {
    const was = o.material, lit = effects.light.visible, into = renderer.getRenderTarget();
    const kept = [].concat(m).map((q) => [q, q.version, renderer.properties.get(q)]).map(([q, v, p]) => [q, v, p, p.currentProgram && { ...p }]);
    o.material = m; effects.useLight(L.light); renderer.setRenderTarget(to);
    try { renderer.compile({ traverse: (f) => f(o), traverseVisible() {} }, camera, sc); } finally {
      o.material = was; effects.useLight(lit); renderer.setRenderTarget(into);
      for (const [q, v, p, old] of kept) if (old) { Object.assign(p, old); q.version = v; } // a material on screen right now goes on with its old shader
    }
    for (const q of [].concat(m)) for (const t of Object.values(q)) if (t?.isTexture && t.image && !t.isRenderTargetTexture && t.version > 0) pictures.add(t);
  };
  const jobs = [...extra];
  const add = (root, dress) => root.traverse((o) => {
    if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.material) return;
    const m = dress ? (Array.isArray(o.material) ? o.material.map(dress) : dress(o.material)) : o.material, a = o.geometry?.attributes || {};
    const key = [[].concat(m).map((q) => q.id), o.isInstancedMesh, !!o.instanceColor, o.isSkinnedMesh, !!a.color, !!a.tangent].join();
    if (!seen.has(key)) { seen.add(key); jobs.push([o, m, target]); }
  });
  const others = new Set(skip()); // fighters in the match: the cast has the same shaders
  for (const top of scene.children) if (!others.has(top)) add(top, (m) => dressed(m, L.pbr === 2));
  const run = async (from, to) => {
    const n = jobs.length;
    for (let i = 0; i < n && !gone();) {
      const t = performance.now(), had = all().length;
      while (i < n && performance.now() - t < WORK && all().length === had) build(...jobs[i++]);
      tell(from + (to - from) * i / n);
      do await rest(); while (waiting() >= AT_ONCE && !gone());
    }
    jobs.length = 0;
  };
  await run(0, 0.7);
  for (const o of cast(L)) { if (gone()) return; add(o); await rest(); }
  await run(0.7, 0.9);
  while (waiting() && !gone()) await rest();
  // three.js asks each shader for its parts when it is first used; all in one picture that took a second
  for (const q of [...all()]) { if (gone()) return; const t = performance.now(); q.getUniforms(); q.getAttributes(); if (performance.now() - t > 1) await rest(); }
  // pictures only this level shows
  let k = 0; for (const t of pictures) { if (gone()) return; tell(0.9 + 0.1 * k++ / pictures.size); if (renderer.properties.get(t).__version !== t.version) { renderer.initTexture(t); await rest(); } }
}
