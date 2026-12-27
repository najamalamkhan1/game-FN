// The photos that lie on their own (public/models/mapv2/tex, the decals) as WebP of the same size, a third to a half of the bytes.
//   node tools/mapv2/webp_photos.mjs <file.jpg|png> [more]     writes the .webp beside each; the loaders ask for .webp
// Colour photos at 88, bumps (_nor_arm) at 92, .png without any loss. A .png with alpha keeps its colours where nothing shows.
import sharp from 'sharp';
import { statSync } from 'node:fs';

let was = 0, now = 0;
for (const f of process.argv.slice(2)) {
  const out = f.replace(/\.(jpg|png)$/, '.webp');
  const how = f.endsWith('.png') ? { lossless: true, exact: true } : { quality: /_nor_arm/.test(f) ? 92 : 88, smartSubsample: true };
  const r = await sharp(f).webp({ ...how, effort: 6 }).toFile(out); was += statSync(f).size; now += r.size;
}
console.log(process.argv.length - 2, 'files', (was / 1e6).toFixed(1), '->', (now / 1e6).toFixed(1), 'MB');
