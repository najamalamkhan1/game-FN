// A model's PNG pictures as WebP of the same size, inside the same .glb. Everything else in the file stays byte for byte.
//   node tools/mapv2/webp_pictures.mjs public/models/props/truck.glb [more.glb]     (pictures that would not shrink stay as they are)
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

for (const file of process.argv.slice(2)) {
  const b = readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  const of = (v) => bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength);
  const bumps = new Set((j.materials || []).filter((m) => m.normalTexture).map((m) => j.textures[m.normalTexture.index].source)), small = new Map();
  for (const [i, im] of (j.images || []).entries()) {
    if (im.mimeType !== 'image/png') continue;
    const was = of(j.bufferViews[im.bufferView]), now = await sharp(was).webp({ quality: bumps.has(i) ? 92 : 88, smartSubsample: true, effort: 6 }).toBuffer();
    if (now.length > was.length * 0.8) continue;
    small.set(im.bufferView, now); im.mimeType = 'image/webp';
    for (const t of j.textures) if (t.source === i) { delete t.source; t.extensions = { ...t.extensions, EXT_texture_webp: { source: i } }; }
    console.log(`${file} picture ${i}: ${Math.round(was.length / 1024)} -> ${Math.round(now.length / 1024)} KB`);
  }
  if (!small.size) { console.log(file, 'nothing to do'); continue; }
  for (const k of ['extensionsUsed', 'extensionsRequired']) j[k] = [...new Set([...(j[k] || []), 'EXT_texture_webp'])];
  // the pieces of the file, one after the other again (packed geometry says in its extension where it lies)
  const parts = []; let at = 0;
  const put = (d) => { const o = at; parts.push(d, Buffer.alloc(-d.length & 3)); at += d.length + (-d.length & 3); return o; };
  j.bufferViews.forEach((v, i) => {
    const packed = v.extensions?.EXT_meshopt_compression;
    if (packed) { if (packed.buffer === 0) packed.byteOffset = put(of(packed)); } else if (v.buffer === 0) { const d = small.get(i) || of(v); v.byteLength = d.length; v.byteOffset = put(d); }
  });
  j.buffers[0].byteLength = at;
  const s = Buffer.from(JSON.stringify(j)), text = Buffer.concat([s, Buffer.alloc(-s.length & 3, 32)]), head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + at, 8); head.writeUInt32LE(text.length, 12); head.write('JSON', 16);
  mid.writeUInt32LE(at, 0); mid.write('BIN\0', 4);
  writeFileSync(file, Buffer.concat([head, text, mid, ...parts]));
  console.log(file, (b.length / 1e6).toFixed(2), '->', ((28 + text.length + at) / 1e6).toFixed(2), 'MB');
}
