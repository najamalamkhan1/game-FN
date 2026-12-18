import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f);
  const joints = doc.getRoot().listSkins()[0].listJoints().map(j => j.getName());
  console.log(f, joints.filter(n => /hand|wrist|palm|index1|middle1|^R_|^L_/i.test(n)).join(' '));
}
