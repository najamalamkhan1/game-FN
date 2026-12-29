// How high the hips are in the recorded movements, the legs worked out anew: node tools/hips.mjs   Run again it changes nothing.
// The four crouched walks: lower, so a crouched fighter's head is where the boxes for shots are (recorded: head at 1.6 m).
// Standing: higher, and the feet under the hips; recorded, the knees were bent and the body hung to one side.
import { readFileSync, writeFileSync } from 'node:fs';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const HIPS = { crouchFwd: 0.485, crouchBack: 0.485, crouchLeft: 0.485, crouchRight: 0.485, idle: +(process.argv[2] || 0.972) }; // metres, middle of the step (recorded: crouched 0.72)
const DIR = new URL('../public/models/characters/', import.meta.url), V = () => new T.Vector3();
globalThis.self = globalThis; await MeshoptDecoder.ready;
for (const name of Object.keys(HIPS)) {
  const url = new URL(`anim_${name}.glb`, DIR), b = readFileSync(url), nodes = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))).nodes;
  const { scene, animations: [clip] } = await new Promise((ok, no) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '', ok, no));
  const bones = {}; scene.traverse((o) => { bones[o.name.replace(/^mixamorig\d*:?/, '')] ??= o; });
  const file = nodes.map((n) => bones[(n.name || '').replace(/^mixamorig\d*:?/, '')]), hips = bones.Hips, tracks = new Map(clip.tracks.map((t) => [t.name, t]));
  const times = [...clip.tracks.reduce((a, t) => (t.times.length > a.length ? t.times : a), [])], move = tracks.get(hips.name + '.position');
  const ys = [...move.values].filter((_, i) => i % 3 === 1), down = ys.reduce((a, y) => a + y, 0) / ys.length - HIPS[name];
  if (Math.abs(down) < 0.01) { console.log(name, 'is right already'); continue; }
  const at = (o) => o.getWorldPosition(V()), turn = (o) => o.getWorldQuaternion(new T.Quaternion()), put = (o, q) => { o.quaternion.copy(turn(o.parent).invert().multiply(q)); o.updateMatrixWorld(true); };
  const play = clip.tracks.map((t) => ({ t, o: scene.getObjectByName(t.name.slice(0, t.name.lastIndexOf('.'))), path: t.name.split('.').pop(), f: t.createInterpolant(), out: [] }));
  let bend = 0;
  for (const time of times) {
    for (const p of play) p.o[p.path].fromArray(p.f.evaluate(time));
    scene.updateMatrixWorld(true);
    const legs = ['Left', 'Right'].map((s) => { const [up, low, foot] = ['UpLeg', 'Leg', 'Foot'].map((n) => bones[s + n]); return { up, low, foot, h: at(up), k: at(low), a: at(foot), q: [turn(up), turn(low), turn(foot)] }; });
    if (name === 'idle') { const mid = legs[0].a.clone().add(legs[1].a).sub(at(hips).multiplyScalar(2)).multiplyScalar(-0.5).setY(0); for (const l of legs) l.a.add(mid); }
    hips.position.y -= down; scene.updateMatrixWorld(true);
    for (const l of legs) {
      const from = at(l.up), thigh = l.h.distanceTo(l.k), shin = l.k.distanceTo(l.a), d = l.a.clone().sub(from), far = Math.min(d.length(), (thigh + shin) * 0.995); d.normalize();
      const side = l.k.clone().sub(l.h); side.addScaledVector(d, -side.dot(d)).normalize(); // the knee keeps pointing where it did
      const open = Math.acos((thigh ** 2 + far ** 2 - shin ** 2) / (2 * thigh * far)), knee = from.clone().addScaledVector(d, Math.cos(open) * thigh).addScaledVector(side, Math.sin(open) * thigh), end = from.clone().addScaledVector(d, far);
      const swing = (a, c) => new T.Quaternion().setFromUnitVectors(a.normalize(), c.normalize());
      put(l.up, swing(l.k.clone().sub(l.h), knee.clone().sub(from)).multiply(l.q[0])); put(l.low, swing(l.a.clone().sub(l.k), end.clone().sub(knee)).multiply(l.q[1])); put(l.foot, l.q[2]);
      bend = Math.max(bend, 180 - Math.acos((thigh ** 2 + shin ** 2 - far ** 2) / (2 * thigh * shin)) * 57.3);
    }
    for (const p of play) { const v = p.o[p.path].toArray(), n = v.length === 4 ? p.out.slice(-4) : []; p.out.push(...(n.length && n.reduce((a, x, i) => a + x * v[i], 0) < 0 ? v.map((x) => -x) : v)); }
  }
  // the file again, plain numbers
  const parts = [], views = [], accessors = []; let size = 0;
  const add = (v, type) => { const a = Buffer.from(new Float32Array(v).buffer), n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type]; views.push({ buffer: 0, byteOffset: size, byteLength: a.length }); size += a.length; parts.push(a);
    accessors.push({ bufferView: views.length - 1, componentType: 5126, count: v.length / n, type, ...(n === 1 && { min: [v[0]], max: [v.at(-1)] }) }); return accessors.length - 1; };
  const input = add(times, 'SCALAR'), samplers = play.map((p) => ({ input, output: add(p.out, p.path === 'quaternion' ? 'VEC4' : 'VEC3'), interpolation: 'LINEAR' }));
  const channels = play.map((p, sampler) => ({ sampler, target: { node: file.indexOf(p.o), path: { position: 'translation', quaternion: 'rotation', scale: 'scale' }[p.path] } }));
  if (channels.some((c) => c.target.node < 0)) throw Error('a bone is missing');
  let text = JSON.stringify({ asset: { version: '2.0', generator: 'tools/hips.mjs' }, scene: 0, scenes: [{ nodes: [0] }], nodes, animations: [{ name, samplers, channels }], accessors, bufferViews: views, buffers: [{ byteLength: size }] }); while (Buffer.byteLength(text) % 4) text += ' ';
  const json = Buffer.from(text), u = (...n) => { const h = Buffer.alloc(n.length * 4); n.forEach((v, i) => h.writeUInt32LE(v, i * 4)); return h; };
  const all = Buffer.concat([u(0x46546c67, 2, 28 + json.length + size, json.length, 0x4e4f534a), json, u(size, 0x004e4942), ...parts]); writeFileSync(url, all);
  console.log(name, 'was at', (HIPS[name] + down).toFixed(3), 'down', down.toFixed(3), 'm, knees bend up to', bend.toFixed(0), 'degrees,', (all.length / 1024) | 0, 'KB');
}
