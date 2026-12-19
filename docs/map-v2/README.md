# Map v2: realistic rebuild

Goal: rebuild the look of the whole map in the style of the test street (`/street.html`).
Gameplay must stay exactly the same: `shared/map.js` (collision boxes, spawns) is not changed.
Every phase only replaces visuals, loads behind `?map=v2`, and is compared with this baseline.

## Checks every phase must pass

| Check | Command | Pass |
|---|---|---|
| Collision unchanged | `node tools/mapv2/fingerprint.mjs` | prints `collision unchanged` |
| Visual vs collision | `node tools/audit-map.mjs` | no new walk-through areas, invisible boxes not above baseline |
| Same 12 camera shots | `node tools/mapv2/shots.mjs <phase> map=v2` | compared side by side with `shots/baseline/` |
| FPS in the real game | in-browser `__fly` run (below) | every point at least as good as baseline |

## Phase 0 baseline (2026-12-19, commit e577bb9)

**Collision:** 753 boxes, hashes in `collision-baseline.json`.

**Audit at waist height (`audit-map.mjs`):** 3 walk-through rays in 2 factory areas (-32,-8 and -16,-12); 37 proxy boxes with no visible geometry. These are existing issues, not caused by v2.

**Download:** about 38 MB encoded on a cold load, 88 files. Largest:

| File | KB |
|---|---|
| models/district/factory.glb | 7787 |
| models/props/truck.glb | 5468 |
| models/district/metro.glb | 3418 |
| models/district/hall.glb | 2672 |
| models/district/yard.hdr | 1585 |
| models/props/container.glb | 810 |

**Load time** (local server, warm disk cache): map ready (Play unlocks) at 4.1 s, shader warm-up finished at 9.2 s.

**FPS in the real game**, built-in browser pane, 704×674 at DPR 1.25, team match with bots, second of two runs (3 s average per point):

| Point | FPS | Draw calls* | Triangles* |
|---|---|---|---|
| 01 spawn A | 21 | 917 | 2.02 M |
| 03 yard east | 44 | 700 | 1.33 M |
| 05 hall inside | 29 | 650 | 1.48 M |
| 06 truck lane | 22 | 1013 | 2.02 M |
| 07 factory front | 40 | 350 | 1.01 M |
| 10 metro steps | 29 | 801 | 2.09 M |
| 11 metro platform | 32 | 745 | 1.97 M |
| 12 overview (debug) | 17 | 1258 | 2.57 M |

\* from the headless shots run (`shots/baseline/metrics.json`), world only, including shadow passes.

**Takeaway:** the current map is already under 30 FPS at spawn A, the truck lane and the hall, with up to 1000 draw calls and 2 M triangles in view. Map v2 must cut draw calls (merge and instance static props, one texture atlas per material family, LOD for the outer city) rather than add to them. Target for v2: no point below the baseline, and 30 FPS or more at every point.

## FPS measuring snippet

Run in the game tab during a match (debug hook `window.__fly` parks the camera):

```js
const p={'01-spawn-a':[0,1.7,-42,0,1.5,0]}; // add the other points from tools/mapv2/shots.mjs
for (const [k,[x,y,z,tx,ty,tz]] of Object.entries(p)) {
  const dx=tx-x,dy=ty-y,dz=tz-z; window.__fly={x,y,z,yaw:Math.atan2(-dx,-dz),pitch:Math.atan2(dy,Math.hypot(dx,dz))};
  await new Promise(r=>setTimeout(r,1200)); let n=0; const t0=performance.now();
  await new Promise(r=>{const f=()=>{n++; performance.now()-t0<3000?requestAnimationFrame(f):r()}; requestAnimationFrame(f)});
  console.log(k, Math.round(n*1000/(performance.now()-t0)));
}
window.__fly=null;
```

## Phases

0. Baseline (this file) ✔
1. Data bridge: export `MAP_BOXES` to JSON for Blender, build validator for visual vs collision bounds
2. Ground PBR, roads and markings; perimeter brick wall with pilasters, gate, wire
3. Outer city ring from the modular kit (replaces the canvas backdrop)
4. Yard props: containers, trucks, wrecks, barriers, crates, drums, bins
5. Hall rebuilt
6. Factory exterior shell (interior and collision unchanged)
7. Metro entrances; unified lighting and materials
8. Performance pass, full checks, switch default (`?map=v1` kept for a week)
