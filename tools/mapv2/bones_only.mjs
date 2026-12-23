// The fighters' movements (Mixamo) need the bones of the Mixamo bodies; what one sees is the outfit (models/local/hf_*.glb).
// Leaves only the bones in public/models/characters/<fighter>.glb: node tools/mapv2/bones_only.mjs
// (The whole bodies: git show 2bbfa1b:public/models/characters/sarge.glb)
import { readFileSync, writeFileSync } from 'node:fs';
for (const f of ['atlas', 'breach', 'dash', 'sarge', 'whisper']) {
  const path = `public/models/characters/${f}.glb`, b = readFileSync(path), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
  if (!j.meshes) { console.log(f, 'has only bones already'); continue; }
  const joints = [...new Set(j.skins.flatMap((s) => s.joints))].sort((a, c) => a - c);
  const nodes = j.nodes.map(({ mesh, skin, ...n }) => n); // (the order stays: children and joints are numbers)
  let text = JSON.stringify({ asset: j.asset, scene: j.scene ?? 0, scenes: j.scenes, nodes, skins: [{ joints }] }); while (Buffer.byteLength(text) % 4) text += ' ';
  const body = Buffer.from(text), head = Buffer.alloc(20); [0x46546c67, 2, 20 + body.length, body.length, 0x4e4f534a].forEach((n, i) => head.writeUInt32LE(n, i * 4));
  writeFileSync(path, Buffer.concat([head, body])); console.log(f, joints.length, 'bones,', (b.length / 1024) | 0, 'to', ((20 + body.length) / 1024) | 0, 'KB');
}
