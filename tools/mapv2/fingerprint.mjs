// Map v2 safety check: the visual rebuild must never change gameplay collision or spawns.
//   node tools/mapv2/fingerprint.mjs          compare with docs/map-v2/collision-baseline.json (exit 1 on any change)
//   node tools/mapv2/fingerprint.mjs --write  record a new baseline (only when a collision change is intended)
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { MAP_BOXES, SPAWNS, MAP_HALF, PLATFORM } from '../../shared/map.js';

const FILE = new URL('../../docs/map-v2/collision-baseline.json', import.meta.url);
const hash = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const byType = {};
for (const b of MAP_BOXES) byType[b[6]] = (byType[b[6]] || 0) + 1;
const now = {
  boxes: MAP_BOXES.length,
  boxesSha256: hash(MAP_BOXES),
  spawnsSha256: hash(SPAWNS),
  mapHalf: MAP_HALF,
  platform: PLATFORM,
  byType: Object.fromEntries(Object.entries(byType).sort()),
};

if (process.argv.includes('--write')) {
  mkdirSync(new URL('.', FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify(now, null, 2) + '\n');
  console.log('collision baseline written:', now.boxes, 'boxes');
  process.exit(0);
}
const base = JSON.parse(readFileSync(FILE, 'utf8'));
const diffs = Object.keys(now).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(base[k]));
if (diffs.length) {
  console.error('COLLISION CHANGED:', diffs.join(', '));
  for (const t of new Set([...Object.keys(now.byType), ...Object.keys(base.byType)]))
    if (now.byType[t] !== base.byType[t]) console.error(`  ${t}: ${base.byType[t] ?? 0} -> ${now.byType[t] ?? 0}`);
  process.exit(1);
}
console.log(`collision unchanged: ${now.boxes} boxes, spawns identical`);
