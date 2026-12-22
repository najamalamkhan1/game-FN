// Relief (normal maps) for the factory's walls: the model came with colour pictures only. Bricks stand out, their pale
// joints lie back (told apart by how red they are), and every surface keeps its small bumps from light and dark.
// node tools/mapv2/bake_relief.mjs   writes public/models/mapv2/relief/<material>.jpg; only needed again if factory.glb changes
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const OUT = 'public/models/mapv2/relief'; mkdirSync(OUT, { recursive: true });
await MeshoptDecoder.ready;
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read('public/models/district/factory.glb');
for (const m of doc.getRoot().listMaterials()) {
  if (!/^(Building\d(_[A-D])?_0_|Brickwork)/.test(m.getName()) || !m.getBaseColorTexture()) continue;
  const { data: d, info: { width: w, height: h } } = await sharp(m.getBaseColorTexture().getImage()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const H = Buffer.alloc(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = d[3 * i], g = d[3 * i + 1], b = d[3 * i + 2], red = Math.min(1, Math.max(0, (r - (g + b) / 2) / 45));
    H[i] = Math.round(130 * red + 0.45 * (0.3 * r + 0.59 * g + 0.11 * b) * (1 - 0.35 * red));
  }
  const s = await sharp(H, { raw: { width: w, height: h, channels: 1 } }).blur(0.6).extractChannel(0).raw().toBuffer();
  const at = (x, y) => s[((y + h) % h) * w + (x + w) % w], N = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) / 48, dy = (at(x, y - 1) - at(x, y + 1)) / 48, l = Math.hypot(dx, dy, 1), i = 3 * (y * w + x); // y runs down, as the model's uv does
    N[i] = 127.5 + 127.5 * dx / l; N[i + 1] = 127.5 + 127.5 * dy / l; N[i + 2] = 127.5 + 127.5 / l;
  }
  const f = `${OUT}/${m.getName()}.jpg`, o = await sharp(N, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 82, chromaSubsampling: '4:4:4' }).toFile(f);
  console.log(f, w, Math.round(o.size / 1024), 'KB');
}
