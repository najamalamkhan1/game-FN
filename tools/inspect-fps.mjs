import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f);
  const root = doc.getRoot();
  console.log('\n=====', f);
  console.log('anims:', root.listAnimations().map(a => {
    let max = 0; for (const s of a.listSamplers()) { const t = s.getInput(); if (t) max = Math.max(max, t.getMax([0])[0]); }
    return `${a.getName()}(${max.toFixed(2)}s,${a.listChannels().length}ch)`;
  }).join(', '));
  console.log('skins:', root.listSkins().map(s => `${s.getName()}:${s.listJoints().length}j`).join(', '));
  const meshes = [];
  for (const n of root.listNodes()) { const m = n.getMesh(); if (m) { let v = 0; for (const p of m.listPrimitives()) v += p.getAttribute('POSITION').getCount(); meshes.push(`${n.getName()}[${v}v${n.getSkin() ? ',skin' : ''}] mat=${m.listPrimitives().map(p => p.getMaterial()?.getName()).join('/')}`); } }
  console.log('meshes:\n  ' + meshes.join('\n  '));
  const cams = root.listNodes().filter(n => n.getCamera()).map(n => n.getName());
  if (cams.length) console.log('cameras:', cams);
  const bones = root.listNodes().map(n => n.getName()).filter(n => /hand|arm|clav|finger|thumb|index|camera|root|weapon|gun/i.test(n)).slice(0, 30);
  console.log('notable nodes:', bones.join(', '));
}
