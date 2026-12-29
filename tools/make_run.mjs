// Makes public/models/characters/anim_run.glb, the fighters' run straight ahead: node tools/make_run.mjs
// Worked out, not recorded. The recorded one ran in a squat with short steps, so the legs whirled. A foot comes down ahead of the body,
// its ball stays where it is on the ground while the body passes, the heel lifts, and the leg swings through with a bent knee.
// Only hips and legs: back and arms come from the aiming movements (characterModels.js). Metres, on the bones the movements were made for.
import { readFileSync, writeFileSync } from 'node:fs';
import * as T from 'three';

const DIR = new URL('../public/models/characters/', import.meta.url), KEYS = 32;
const STRIDE = 3.2, TIME = 0.52;      // metres and seconds for a pair of steps
const DOWN = 0.27;                    // share of that time a foot is on the ground
const STRIKE = 0.39;                  // how far ahead of the hips the ball of the foot comes down
const WIDE = 0.07;      // feet beside the middle line
const deg = Math.PI / 180, V = (x, y, z) => new T.Vector3(x, y, z), clamp = (x) => Math.min(1, Math.max(0, x)), ease = (x) => (x = clamp(x), x * x * (3 - 2 * x));

const b = readFileSync(new URL('anim_idle.glb', DIR)), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
const bones = j.nodes.map((n) => { const o = new T.Object3D(); o.name = n.name.replace(/^mixamorig\d*:?/, ''); if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); return o; });
j.nodes.forEach((n, i) => (n.children || []).forEach((c) => bones[i].add(bones[c])));
const bone = (n) => bones.find((o) => o.name === n), top = bones.find((o) => !o.parent), hips = bone('Hips'); top.updateMatrixWorld(true);
const at = (o) => o.getWorldPosition(V()), turn = (o) => o.getWorldQuaternion(new T.Quaternion());
const tall = at(hips).y, legs = ['Left', 'Right'].map((side) => {
  const [up, low, foot, toe] = ['UpLeg', 'Leg', 'Foot', 'ToeBase'].map((n) => bone(side + n)), a = at(foot), t = at(toe);
  return { side, up, low, foot, toe, thigh: at(up).distanceTo(at(low)), shin: at(low).distanceTo(a), ankle: a.y, ball: t.y, long: t.z - a.z, footTurn: turn(foot), toeTurn: turn(toe) };
});
const tilt = (angle) => new T.Quaternion().setFromAxisAngle(V(1, 0, 0), angle); // toes down, heel up
// the swing, from leaving the ground (0) to coming down (1): ankle ahead of the hips, its height, tilt of the foot
const smooth = (p, f, i) => { const k = p.findIndex((q) => q[0] >= f) || 1, q = [p[Math.max(0, k - 2)], p[k - 1], p[k], p[Math.min(p.length - 1, k + 1)]], h = q[2][0] - q[1][0], u = (f - q[1][0]) / h;
  const m1 = (q[2][i] - q[0][i]) / (q[2][0] - q[0][0]) * h, m2 = (q[3][i] - q[1][i]) / (q[3][0] - q[1][0]) * h;
  return (2 * u ** 3 - 3 * u * u + 1) * q[1][i] + (u ** 3 - 2 * u * u + u) * m1 + (-2 * u ** 3 + 3 * u * u) * q[2][i] + (u ** 3 - u * u) * m2; };

function ankleAt(leg, f) { // f: moment of the pair of steps, 0 when this foot comes down
  const standing = (s) => { const heel = (s < 0.2 ? -7 * (1 - s / 0.2) : 58 * ease((s - 0.42) / 0.58) ** 1.2) * deg;
    const back = V(0, leg.ankle - leg.ball, -leg.long).applyQuaternion(tilt(heel)), z = STRIKE - STRIDE * DOWN * s;
    return { z: z + back.z, y: leg.ball + back.y, heel, toe: heel > 0 ? heel * 0.25 : heel }; };
  if (f < DOWN) return standing(f / DOWN);
  const s = (f - DOWN) / (1 - DOWN), off = standing(1), on = standing(0);
  const way = [[-0.12, off.z + 0.13, off.y - 0.05, 40 * deg], [0, off.z, off.y, off.heel], [0.2, -0.53, 0.38, 80 * deg], [0.42, -0.2, 0.42, 62 * deg], [0.62, 0.15, 0.36, 28 * deg], [0.82, 0.36, 0.25, 4 * deg], [1, on.z, on.y, on.heel], [1.12, on.z - 0.13, on.y - 0.02, 0]];
  const heel = smooth(way, s, 3); return { z: smooth(way, s, 1), y: smooth(way, s, 2), heel, toe: heel * (0.25 + 0.75 * ease(s / 0.25)) };
}

const times = [], out = new Map(), put = (o, v) => { if (!out.has(o)) out.set(o, []); out.get(o).push(...v); }, way = []; let last = new Map(), most = 0; const table = [];
for (let i = 0; i <= KEYS; i++) {
  const f = (i / KEYS + 0.5) % 1, step = Math.cos((f - DOWN / 2) * 4 * Math.PI), side = Math.cos((f - 0.02) * 2 * Math.PI); times.push(TIME * i / KEYS);
  const y = tall - 0.052 - 0.018 * step;                         // lowest over the standing foot, highest between the steps
  hips.position.set(0.012 * Math.sin((f + 0.11) * 2 * Math.PI), y, 0); way.push(hips.position.x, y, STRIDE * i / KEYS);
  // (half a step on, so the right foot is down at the start as in the other directions: the game mixes them at one moment)
  // the left hip goes ahead with the left leg and drops over the swinging one; all of it leans into the run
  hips.quaternion.setFromEuler(new T.Euler(9 * deg, -8 * deg * side, 3 * deg * Math.sin(f * 2 * Math.PI), 'YXZ')); top.updateMatrixWorld(true);
  const line = [f.toFixed(2)];
  legs.forEach((leg, n) => {
    const p = ankleAt(leg, (f + n * 0.5) % 1), from = at(leg.up), to = V((n ? -1 : 1) * WIDE, p.y, p.z), d = to.clone().sub(from), full = leg.thigh + leg.shin;
    most = Math.max(most, d.length() / full); const l = Math.min(d.length(), full * 0.995); d.normalize();
    const bend = Math.acos((leg.thigh ** 2 + l * l - leg.shin ** 2) / (2 * leg.thigh * l)), ahead = V((n ? -1 : 1) * 0.12, 0, 1); ahead.addScaledVector(d, -ahead.dot(d)).normalize();
    const knee = from.clone().addScaledVector(d, Math.cos(bend) * leg.thigh).addScaledVector(ahead, Math.sin(bend) * leg.thigh), end = from.clone().addScaledVector(d, l);
    const aim = (o, a, c) => { const Y = c.clone().sub(a).normalize(), Z = ahead.clone().addScaledVector(d, 0.0001); Z.addScaledVector(Y, -Z.dot(Y)).normalize(); const X = Y.clone().cross(Z);
      set(o, new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(X, Y, Z))); };
    const set = (o, q) => { o.quaternion.copy(turn(o.parent).invert().multiply(q)); o.updateMatrixWorld(true); };
    aim(leg.up, from, knee); aim(leg.low, knee, end); set(leg.foot, tilt(p.heel).multiply(leg.footTurn)); set(leg.toe, tilt(p.toe).multiply(leg.toeTurn));
    line.push(`${leg.side} knee ${((Math.PI - Math.acos((leg.thigh ** 2 + leg.shin ** 2 - l * l) / (2 * leg.thigh * leg.shin))) / deg).toFixed(0)} ankle ${p.z.toFixed(2)} ${p.y.toFixed(2)}`);
  });
  if (i % 2 === 0) table.push(line.join(' | '));
  for (const o of [hips, ...legs.flatMap((l) => [l.up, l.low, l.foot, l.toe])]) { const q = o.quaternion.clone(); if (last.get(o)?.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w); last.set(o, q); put(o, q.toArray()); }
}
console.log(table.join('\n')); console.log('longest leg', (most * 100).toFixed(0), '% of its length');

const chunks = [], views = [], accessors = []; let size = 0;
const add = (values, type) => { const a = Buffer.from(new Float32Array(values).buffer), n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type]; views.push({ buffer: 0, byteOffset: size, byteLength: a.length }); size += a.length; chunks.push(a);
  accessors.push({ bufferView: views.length - 1, componentType: 5126, count: values.length / n, type, ...(n === 1 && { min: [values[0]], max: [values.at(-1)] }) }); return accessors.length - 1; };
const input = add(times, 'SCALAR'), samplers = [], channels = [], track = (o, path, values, type) => { samplers.push({ input, output: add(values, type), interpolation: 'LINEAR' }); channels.push({ sampler: samplers.length - 1, target: { node: bones.indexOf(o), path } }); };
track(hips, 'translation', way, 'VEC3'); for (const [o, q] of out) track(o, 'rotation', q, 'VEC4');
let text = JSON.stringify({ asset: { version: '2.0', generator: 'tools/make_run.mjs' }, scene: 0, scenes: j.scenes, nodes: j.nodes, animations: [{ name: 'run', samplers, channels }], accessors, bufferViews: views, buffers: [{ byteLength: size }] }); while (Buffer.byteLength(text) % 4) text += ' ';
const json = Buffer.from(text), u = (...n) => { const h = Buffer.alloc(n.length * 4); n.forEach((v, i) => h.writeUInt32LE(v, i * 4)); return h; };
const file = Buffer.concat([u(0x46546c67, 2, 28 + json.length + size, json.length, 0x4e4f534a), json, u(size, 0x004e4942), ...chunks]); writeFileSync(new URL('anim_run.glb', DIR), file); console.log((file.length / 1024) | 0, 'KB');
