# Map v2: realistic rebuild

**Where things stand (2026-12-30).** Two maps are open: Abandoned Factory (this "map v2", now the only factory) and Abandoned Port. The file is a
diary: sections up to "Phase 8" tell how the factory was built, and what they say about `?map=v1` and `?map=v2` no longer works (the old map was
deleted on 2026-12-21). For today's state read "Graphics levels", "What is not drawn", "Loading", "The factory's walls, and smooth edges",
"Adding a map", "Fighters stand upright", "Dark corners on Ultra", "What fell off the buildings" and "Abandoned Port".

Still open:

- Frame rate in the factory: on an Intel UHD 620 about 40 fps on Medium in a match with bots, still short of 45 ("Drawn after the ground"). No single
  thing stands out any more: the ground, the factory's walls and the sun's shadow take 3 to 5 ms each.
- What the rubble at the buildings costs in a match ("What fell off the buildings"): to be measured on mains power.
- Playing over the internet ("Over the internet"): there is no hosting yet, only a tunnel from a developer's computer. The first download is still
  39 MB in the factory (`factory.glb` 5, `ground.glb` 3.5 packed) and 18 MB on the port. Tried through the tunnel alone (it opens, a match runs), not yet with real players far away. `BUNCH` lets a
  changed page fire a few rounds at once or reload 0.2 s sooner: fine among
  friends, to be looked at before a public server.
- Looks: black city windows, the light on the gun in hand on the port (still the factory's sun), flat warehouse
  panes and a hold floor without mud on the port, Atlas's dark face on Ultra.
- About 2 s of pause after Play.
- Where one stops before what is drawn ("Air before the props"): 0.13 to 0.15 m at the factory's walls (grid of 0.16 m now), still 0.2 to 0.5 m beside
  truck cabs and up to 0.8 m at trailers with tankers. Shots are not concerned: they stop at what is drawn ("Shots stop at what is drawn").
- Fighters running back or sideways still use the recorded clips with bent knees ("The run, and boots on the ground").
- A small third map: only an idea so far, `docs/naya-map-idea.md`.

Goal: rebuild the look of the whole map in the style of the test street (`/street.html`, deleted on 2026-12-29; it is in git history).
Gameplay must stay exactly the same: `shared/map.js` (collision boxes, spawns) is not changed.
Every phase only replaces visuals, loads behind `?map=v2`, and is compared with this baseline.

## Checks every phase must pass

| Check | Command | Pass |
|---|---|---|
| Collision unchanged | `node tools/mapv2/fingerprint.mjs` | prints `collision unchanged` |
| Tagged visuals vs collision | `node tools/mapv2/validate.mjs build/mapv2/<phase>_raw.glb --require <types>` | `PASS` |
| Old GLBs vs collision | `node tools/audit-map.mjs` | no new walk-through areas, invisible boxes not above baseline |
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

**Load time** (local server, warm disk cache): map ready (Play unlocks) at 4.1 s, shader warm-up finished at 9.2 s. (The baseline of that day; today: "Loading", 2026-12-23.)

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

## Phase 1: data bridge and validator

How a phase build works:

1. `node tools/mapv2/export_boxes.mjs` writes `build/mapv2/boxes.json` (git-ignored): all 753 boxes with their index, type and bounds, plus 190 groups (each open container's 2 walls, roof and deck are one group; every other box is its own).
2. A Blender script imports `tools/blender/mapv2_lib.py`, places one model per box or group and tags it:
   - `M.tag(obj, indices, fit='exact')` for things whose shape is the box (walls, containers, crates, barriers)
   - `M.tag(obj, indices, fit='inside')` for rounder things (drums, wrecks, trucks): must stay inside the box and fill at least 70% of it
   - `M.decor(obj)` for things with no collision (lamps, cables, signs, decals)
   - `M.export(path)` writes the raw GLB with the tags
3. `node tools/mapv2/validate.mjs <raw.glb> --require <types>` checks the raw export (before gltf-transform, which drops tags). Errors:

| Error | Meaning in the game |
|---|---|
| exact | model is not the same size as its box (more than 5 cm off) |
| ghost | model sticks out of its box: you see cover that bullets pass through |
| air | box much bigger than the model: invisible wall |
| cover | decor with no collision that looks like cover where players stand |
| untagged | a mesh nobody accounted for |
| missing | a box of a required type with no model |

Proof it works: `tools/blender/mapv2_selftest.py` builds stand-ins for all 190 groups. Clean build: PASS, 208 boxes drawn, every non-wall type complete. Build with 6 planted mistakes: the validator reports exactly those 6 (one of each kind above, plus a second drum) and exits 1.

```sh
node tools/mapv2/export_boxes.mjs
blender -b --python tools/blender/mapv2_selftest.py -- build/mapv2/selftest_faults.glb faults
node tools/mapv2/validate.mjs build/mapv2/selftest_faults.glb --require barrier
```

## Phase 2: ground and perimeter wall

Build: `bash tools/mapv2/build.sh ground <kit_dir> paving,boundary` (script: `tools/blender/build_mapv2_ground.py`; kit from `tools/blender/fetch_kit.ps1`). It checks the collision fingerprint, builds, validates and only then writes `public/models/mapv2/ground.glb` (4.0 MB). In the game: `?map=v2` loads it and skips the old paving, boundary boxes, wall posts and ground lines.

- Ground: one surface per paving slab (validator mode `top`). Poly Haven asphalt with cracks; concrete slabs along the wall, round the stairwells, in the hall and over the tunnel. Vertex colours add grime at the wall foot, oil stains where trucks, wrecks and bins stand, and broad colour variation so the tiling does not show.
- Wall: concrete plinth, brick body, brick pilasters every 6 m on the yard side, concrete coping, all inside the 0.6 m collision boxes. A steel sliding gate in the east wall (z -5..5), steel doors in the north (x 20) and south (x -30) walls, 16 floodlights at 4.15 m, razor wire on outward brackets above the coping (outside the yard).
- Markings: spawn lines, parking bays, hatched aprons at both hall ends, yellow edges round the stairwells, zebra to each stairwell, truck lane lines, drain grates.

Checks: validator PASS (paving 5/5, boundary 4/4, 18 decor, no cover problems); fingerprint unchanged; 14 shots in `shots/phase2/` (two wall views, 13 and 14, were added to the shot list and rendered for the baseline too).

Cost against the baseline (headless, world only, shadows included): +17 to +21 draw calls and +62k triangles per view, about 2-3 %. Download +4.0 MB (the old paving textures still load for v1). Real-game FPS: see the table below.

### Phase 2 FPS (real game, browser pane shown, same session, one run each, about ±5 FPS noise)

| Point | v1 | v2 (phase 2) |
|---|---|---|
| 01 spawn A | 21 | 27 |
| 03 yard east | 36 | 39 |
| 05 hall inside | 24 | 31 |
| 06 truck lane | 20 | 29 |
| 07 factory front | 40 | 41 |
| 10 metro steps | 24 | 27 |
| 11 metro platform | 27 | 28 |
| 13 east wall gate | 48 | 50 |
| 14 north wall | 60 | 58 |

## Phase 3: city ring

Build: `RESIZE=512 bash tools/mapv2/build.sh city <kit_dir> "" <variants_dir>` (script `tools/blender/build_mapv2_city.py`, building rows from `tools/blender/kit_city.py`, which takes the assembly rules of the test street). Output `public/models/mapv2/city.glb`, 5.1 MB. With `?map=v2` the canvas backdrop blocks and their ground planes are not built.

- 28 buildings in three rows facing the yard at 59.5 m (north and south 126 m each, east 102 m), 4 to 8 floors, apartment plaster in five tints and factory brick in three, piers between buildings, bands, side walls above lower neighbours, roof plant boxes and AC units.
- Ring road outside the wall on the same three sides: pavements with kerbs, an 8 m road with a dashed centre line, 18 street lamps. Plain ground beyond, never under the yard (the stairwells open below 0).
- West side left to the factory's own sheds, as before.
- 289k triangles, each row joined into one object (3 objects, plus the street). Textures resized to 512 px, normal and AO/roughness maps dropped: the game draws the city with colour-only Lambert materials and no shadow lookups.

Why Lambert: with the kit's PBR materials the buildings, which cover a large part of the screen, cost a lot: yard east fell from 39 to 19 FPS and the truck lane from 29 to 15. With Lambert:

| Point | v1 | v2 phase 2 | v2 phase 3 |
|---|---|---|---|
| 01 spawn A | 21 | 27 | 22 |
| 03 yard east | 36 | 39 | 34 |
| 05 hall inside | 24 | 31 | 30 |
| 06 truck lane | 20 | 29 | 27 |
| 07 factory front | 40 | 41 | 25 / 35 / 30 (three runs) |
| 10 metro steps | 24 | 27 | 24 |
| 11 metro platform | 27 | 28 | 28 |
| 13 east wall gate | 48 | 50 | 48 |
| 14 north wall | 60 | 58 | 50 / 51 / 47 |

The city costs some frames where it fills the view (factory front, north wall: about 10 below v1, still 30 or more); elsewhere v2 is level with or above v1. Phase 8 (performance) will look at it again: lower detail for floors hidden by the wall, and LOD.

Validator: PASS, everything is decor and none of it inside the yard.

## Phase 4: yard props

All behind `?map=v2`, collision unchanged (the fingerprint passes).

- Instancing (`instanceAll` in `public/js/props.js`): after placement, every copy of a prop template that shares geometry and material becomes one `InstancedMesh`. Tinted containers now share one material per tint, so they instance too. Heavy sets (more than 40k triangles over all copies, e.g. the truck cab) keep one object per copy, so off-screen copies are still culled. Headless draw calls: spawn A 830 → 562, overview 1039 → 599.
- Open containers: the six walk-through containers (two `cont_*` side walls under a `roof` slab, found by `hollowContainers()`) are drawn with the container model, doors hidden and the closed end panel removed (`withoutEnds`). Their wall and roof boxes are no longer drawn as textured boxes; the floor (`catwalk`) still is.
- Fuel tankers (the two trailers on the -z side): brushed steel barrel with domed ends, seams, manhole lids, walkway with rails, red stripe, hose lockers, side ladder. Replaces the textured cylinder.
- New shot poses: `15-open-container`, `16-tanker`.

Real FPS (browser pane shown, bots match; second run, the first run after loading compiles shaders and reads low):

| Point | v1 | v2 phase 3 | v2 phase 4 |
|---|---|---|---|
| 01 spawn A | 21 | 22 | 28 |
| 03 yard east | 36 | 34 | 35 |
| 05 hall inside | 24 | 30 | 31 * |
| 06 truck lane | 20 | 27 | 30 |
| 07 factory front | 40 | 25–35 | 36 |
| 10 metro steps | 24 | 24 | 29 * |
| 11 metro platform | 27 | 28 | 38 |
| 13 east wall gate | 48 | 48 | 49 * |
| 14 north wall | 60 | 47–51 | 51 |
| 16 tanker | – | – | 48 * |

\* from the run with instancing only, or the first full run.

Left for later: crates are still textured boxes (the Poly Haven crate models are long and flat, they would need stacking to fill the 1.3–2.4 m crate boxes); wrecks stay the covered car until the rusty car source is decided.

## Phase 5: hall

The hall's interior (machinery, roof trusses, floor) stays `public/models/district/hall.glb`, which the
169 hall proxy boxes were made from. Its shell, the eight `warehouse` boxes, is rebuilt:

Build: `bash tools/mapv2/build.sh hall <kit_dir> warehouse <kitwork_dir>` (script `tools/blender/build_mapv2_hall.py`).
`kitwork_dir` holds `cladding_{diff,nor,arm}.jpg`, the corrugated sheet cut from Poly Haven's
rollershutter_door maps (x 4..690, y 262..630 of the 1k maps, resized to 1024x512). Output
`public/models/mapv2/hall.glb`, 1.2 MB, 14k triangles.

- Each wall is one object exactly on its box (validator: warehouse 8/8, PASS). Painted steel cladding
  (graphite below 2.6 m, light grey above, light grey inside) with grime and rain streaks by vertex colour,
  concrete plinth to 0.6 m, steel columns every 4.25 m and glazing bars standing 4 cm proud,
  a clerestory strip at 5.3–6.5 m on the long walls (lit from inside), fascia, hazard-striped door jambs
  and lintel, shutter housings over both doorways.
- Decor: gutters, eight downpipes, six floodlights (Poly Haven security_light).
- In the game (`?map=v2`): the box-drawn walls and the old steel frame details are not built
  (`world.js` CUSTOM, `district.js`), and the sloped roof soffits of hall.glb (`Material.001`, a cracked rock
  texture) get the cladding texture (`public/models/mapv2/hall_cladding.jpg`).
- Shot poses for the hall: `HALLPOSES=1 node tools/mapv2/shots.mjs <label> map=v2` (h1..h6);
  before and after in `shots/hall-before`, `shots/hall-after`.

Real FPS (second run): hall inside 29, hall centre 39, hall south 33, outside south-west 39, yard east 33,
truck lane 28; level with phase 4.

## Abandoned, fought-over look

- Hall floor: `ground.glb` draws the hall's floor as an old poured slab (Poly Haven concrete_wall_003, dark
  grey) instead of the paving slabs; the paving elsewhere is weathered darker.
- `public/js/decay.js` (v2 only, no collision, all instanced):
  - ground, everywhere inside the perimeter but the metro stairwells and solid boxes: broken-out concrete
    (the hole shows the asphalt photo, lit and shadowed edges), cracks, oil stains and tyre smears, burn marks;
    oil under every other drum, burn and oil round the wrecked tankers
  - walls (perimeter inner faces, the hall's long outer faces): soot rising from fires at the foot (with the
    burn mark on the ground), blast scorch with knocked-out brickwork, bullet impacts, rain and rust streaks,
    grime along every wall foot
  - rubble (brick and concrete chunks) under the blasts, along the perimeter foot and round broken concrete
  - fourteen crushed, rusted drums on their side in oil, 0.47 m tall (under the 0.5 m cover limit)
- Oil, cracks, soot and wall marks are MULTIPLY decals: the shader multiplies the surface under them, so the
  photo texture shows through and they read as part of it. Textures: `node tools/mapv2/make_decals.mjs <kit_dir>`
  (procedural, plus the Poly Haven asphalt_02 photo for the broken concrete), `public/models/mapv2/decals/`.
- Shots: `shots/decay2`, `shots/decay2-hall`; new pose `19-wall-walk` along the north wall.

Real FPS (second run): hall inside 26, hall centre 35, yard east 33, truck lane 29, spawn 27, wall walk 32.

### Abandoned metro, worn road paint, factory overlap (user request)

- Factory overlap: the factory model's base slab ran across the path between its west face and the perimeter
  wall, and its roof slab poked through the wall. `district.js` discards those fragments in the shader
  (x < -45.68 anywhere; x < -43.3 below 0.8 m outside |z| 31). Visual only.
- Road paint: `paintwear.webp` (tileable, procedural) gives the white/yellow markings chips, flaking along
  cracks and ground-in dirt; `district.js` gives the markings world-metre UVs. Ground decals now sit above
  the paint (y 0.009+), so cracks, oil and soot run over the stripes.
- `public/js/metro_decay.js` (v2 only, no collision, nothing standing over 0.5 m):
  - stairwells: steps broken at random places (`brokenStep(s, j)`: the worn nosing is gone, a ragged bite
    out of the tread edge and the riser, the pieces lying lower down), thick cracks (`wallcracks.webp`),
    rust and rain streaks, grime on the treads, spray paint, weeds in the corners, creepers over the top
    and over the tunnel header
  - station: the train rusting through (world-space rust shader over the baked paint), graffiti along the
    train and the platform wall, cracks and stains on the floor and the wall, weeds along the wall and the
    platform edge, creepers off the train and the wall
  - graffiti (random words, tags and colours, faded and flaked), plants and creepers are drawn on canvases
    at load
- Shots: `shots/metro-decay`; new poses `11b-metro-train`, `11c-metro-broken-steps`, `11d-metro-stairs-up`.

Real FPS (second run): metro steps from the top 23, broken steps 25, platform 27, train 37, yard east 29.

## Phase 6: factory exterior (2026-12-20)

Decision: the factory model (`models/district/factory.glb`, a whole block of brick and concrete buildings with
its own interior, 177k triangles, 355 collision proxies fitted to it) is kept, not rebuilt in Blender. It
already has real facades; what it lacked was the fought-over look of the rest of v2, and its concrete was one
stretched blur. `public/js/factory_v2.js` (v2 only, all in the factory's shaders, collision unchanged):

- the earlier clip (through the perimeter wall, the base ledge on the west path) moved here
- its own paving and road (`Paving_*`, `Road_*`) are hidden: the v2 ground and its decay run under the factory
- the plain concrete (`Concrete*`) shows the Poly Haven concrete_wall_003 photo (`mapv2/factory_concrete.jpg`,
  greyed), projected in world metres along the dominant axis at two scales, so the tile never repeats in rows
- every wall (`Building*`, `Brickwork*`, concrete; metal at 80% and without impacts): grime splashed up the
  foot, soot plumes from fires at the foot and burnt-out windows, blast scorch, rain and rust streaks, clusters
  of bullet impacts at body height. Procedural from world position, no textures and no placement
- windows: filthy, about a third burnt out black
- `decay.js`: rubble and burn marks along the foot of the factory's tall proxies (west half)
- Shader hash: `fract(sin(...))` gave near-constant values on real GPUs for these inputs; the factory and
  metro shaders use a sin-free hash
- New poses `08b-factory-south`, `08c-factory-west-path`; `ONLY=<regex>` env in `shots.mjs` renders just those
- Shots: `shots/phase6`. Fingerprint: collision unchanged, 753 boxes, spawns identical

Real FPS (second run): factory front 21, factory street 34, factory south 29, yard west 26, yard east 24,
train 33. The factory front view (factory plus the city behind it) is the weakest spot; phase 8.

## Outskirts and road damage (2026-12-21, user feedback)

- West side was open: the city ring had no row there (the factory's own sheds were meant to fill it, but the
  factory is clipped at the wall). `build_mapv2_city.py` now builds a fourth row of 8 buildings (34 modules) at
  x -59.5 with its ring road, pavements and lamps. `city.glb` 6.2 MB, 376k triangles (was 289k).
- Perimeter wall drawn 2.5 m taller than its 5 m collision (`WALL_EXTRA` in `decay.js`, `raiseWall` in
  `public/js/outskirts_v2.js`): the coping, razor wire and the brick above the gate move up at load, and the
  brick is mapped in world metres so the bricks keep their size. Nobody can get up there; a grenade thrown
  very high can pass over the drawn top.
- City ring fought over (`cityDamage`, shaders): in half the 7 m stretches the top 2 to 9 m has collapsed
  along a ragged, charred break line with the burnt-out inside showing; soot plumes above burnt windows,
  streaks, half the windows black.
- Road holes: grey crushed base course, darker towards the middle (no more green), with slabs of asphalt
  (`decals/asphalt_chunk.jpg`, from Poly Haven asphalt_02) lying round the hole and some propped on its rim.
- Factory: fires at the foot leave thin streaky soot, not a black cloud.
- `shots.mjs`: `POSES='[["name",[x,y,z],[tx,ty,tz]]]'` renders ad-hoc views.
- Shots: `shots/outskirts`. Fingerprint: collision unchanged.

Real FPS (second run): factory front 26, factory street 29, factory south 27, yard west 28, yard east 30,
north wall 42, west wall 37, train 34.

## Abandoned Factory: steps, doors, kerb, factory decay (2026-12-21, user feedback)

The map is now called **Abandoned Factory** (menu and HUD; `MAP_NAME` in `district.js`, `?map=v1` still says
Industrial District).

**Collision changed on purpose** (the user asked for it): a jump lifts the feet about 1.18 m, so nobody could get
onto a crate (1.5-1.85 m) or a container (2.6 m). `shared/map.js` now adds 31 crates as steps: a 0.9 m crate
beside each tall crate, and for containers without one a 1.75 m + 0.9 m pair. The crates beside the open
containers went from 1.6 to 1.75 m so a jump clears the deck at 2.73 m. 784 boxes (was 753); new baseline in
`collision-baseline.json`. Checked with the shared physics (`stepBody`): low crate -> tall crate -> container.

- Slot over the north and south wall doors (the sky and the city showed through): the brick over the door had
  its wall faces only on the east and west walls (`build_mapv2_ground.py`, faces were 'xXy' for every wall).
  Fixed and `ground.glb` rebuilt. Bug from phase 2.
- The raised strip along the factory's foot (its own kerb, no collision): its `Concrete02` between 3.5 and 40
  cm is clipped; floors at ground level stay.
- Factory, abandoned from outside (`factory_v2.js`): in about 60% of 8 m cells the top 2.5 to 8.5 m has
  fallen in, never below 9 m (wall collision ends at 8 m), ragged and charred, the burnt inside showing; broken
  windows with jagged shards left; damp and moss up the walls; big patches of old dirt; more soot plumes.
  `factoryDressing`: graffiti, creepers and weeds (under 0.5 m) on the faces of the factory's tall proxies.
- The narrow gap between the west wall and the factory block (z -25.3..-8.6, 1 to 1.5 m wide) is closed: a
  collision box (785 boxes now) and `factoryGapFill`, a block of the factory's sooted concrete from the wall to
  the building, as tall as the building. The factory's own geometry inside the gap (its floor slab stuck out
  there) is clipped.
- Shots: `shots/abandoned` (`gap-closed*.jpg` for the gap).

Real FPS (second run): factory front 22, factory street 32, factory south 27, yard west 25, yard east 26,
north wall 45, west wall 37, train 33.

## Phase 7: metro entrances, one mood (2026-12-21)

Visual only, no collision change.

- Stairwell entrances (`entranceWear` in `metro_decay.js`, used by `world.js` for the map box types and by
  `district.js` for the batched details): concrete parapets dulled, damp and moss from the ground, rain streaks,
  dirt in big patches; hazard rails faded and flaking to rust; posts and all small steel rusted; the red canopy
  and its boards rusted brown, rain-streaked, sooted on top; the barrier reflector strips faded.
- Crates (map boxes) weathered: sun-bleached grey wood, rain streaks, rotting and damp from the ground.
- Road paint more faded and dirtier.
- One mood for the whole map: dusty, smoky haze (fog 0xb7b3a7, 42 to 150 m), a warmer, slightly weaker sun,
  hemisphere light greyer, the sky a little washed out.
- Shots: `shots/p7`.

Real FPS (second run): factory front 24, factory street 30, factory south 27, yard west 24, yard east 27,
north wall 45, west wall 38, entrance 21 (new view, looking across the yard), train 28.

## Phase 8: performance (2026-12-21)

Measured in the browser by hiding and swapping things at the slowest views (factory front, entrance, train):

| Test at the factory front | FPS |
|---|---|
| as it was | 24 |
| city hidden | 24 (the city costs nothing) |
| all real props hidden (`realProps`, 1.0 M triangles) | 51 |
| only their 77 instanced meshes hidden | 55 |
| container doors, barriers or barrels hidden | 25 to 26 (triangles are not the problem) |
| props' PBR materials swapped for Lambert | 49 |
| the same with their normal maps kept | 45 |

So the cost was the props' PBR shading (environment map, roughness and metalness maps), not their triangles.
`lambertAll` in `props.js` (v2 only) gives every real prop a Lambert material with its colour, normal map, AO and
emission; shared materials stay shared, so instancing still groups them. What the environment map gave them comes
back as a cheap sky and ground fill in the shader (`SKY_FILL`), so containers are not black inside.

Real FPS (second run), before -> after: factory front 24 -> 41, factory street 30 -> 48, factory south 27 -> 43,
yard west 24 -> 38, yard east 27 -> 47, north wall 45 -> 59, west wall 38 -> 51, entrance 21 -> 36, train 28 -> 43.

Not done: the map boxes (`world.js`) are still PBR; making them Lambert measured only 0 to 5 fps more.
Shots: `shots/p8` (props a little darker than in `p7`, everything else identical).

## Follow-up fixes (2026-12-21, user feedback)

- The raised strip across the mouth of the closed west gap: the factory's `Concrete02` kerb there rises to
  0.49 m, above the old 0.4 m clip. The clip now runs from 3.5 to 60 cm (no `Concrete02` inside the map is
  higher than 0.54 m, so no floor is lost).
- The two pedestrian doors in the perimeter wall (south x -30, north x 20) are gone: plain wall there now
  (`CUTS` in `build_mapv2_ground.py`, `ground.glb` rebuilt, validator PASS). The power box on the south one
  stays, on the wall. Collision unchanged (the wall boxes never had a gap).
- City ring (`cityDamage`): windows smashed (dark room, jagged shards), boarded with weathered planks, burnt
  black or filthy; shell holes in 15% of 4.5 x 3.2 m patches above the ground floor (painted as the burnt room:
  the buildings are shells, a cut would show the sky); cracks; charred, spalled rims.
- Factory (`factory_v2.js`): the roller shutters (`GarageDoor`) rusted through, slats dented, a corner torn up
  with the dark room behind; shell craters in the walls below 8 m (painted, the walls stay solid as their
  collision is), with charred rims and cracks.
- Shots: `shots/fixes`, full set `shots/p8b`. FPS not measured again (the browser pane was hidden); the
  changes are shader-only.

### Factory standing on the ground again (2026-12-21, second round)

The user walked all round the factory: it looked lifted, with a pale band and a dark slot under every wall.
Cause: the kerb clip in `factory_v2.js` cut all `Concrete02` between 3.5 and 60 cm, and with the road kerbs
it took the plinth under the walls. Now the clip only cuts outside the factory's footprint (its tall collision
proxies grown 12 cm, baked into a 5 cm mask texture `factMask`), so the plinth under the walls stays and the
kerbs along the roads stay gone. The same cuts run in a custom depth material, so what is cut casts no shadow.
Collision unchanged (785 boxes). Shots: `shots/fixes2`.

To look round the map without bots: menu, Custom room, Bots "No bots" (the default there), Create room.

### Drawn cracks gone, drums rusted (2026-12-21, third round)

- The drawn crack decals (`cracks.webp` on the roads, paving, hall floor and metro floors, `wallcracks.webp` on the
  metro walls) read as painted lines next to the photo ground's own cracks, so they are no longer drawn
  (`decay.js`, `metro_decay.js`; their placement still runs, so every other random placement is unchanged).
- Standing drums (`props.js`, `rustDrums`): paint faded and greyed, rust in patches (most at the foot) and
  pitted all over, rust runs from the rim, grime, dirt caked at the foot.
- Checked for flicker: shot pairs 2 cm apart showed only edges and texture detail, no z-fighting patches; the
  player's view does not move while standing still. Collision unchanged (785 boxes). Shots: `shots/fixes3`.

## Fake-looking props fixed, dirt heaps, broken metro, a failing bulb (2026-12-21)

Visual only; collision unchanged (785 boxes, spawns identical). Shots: `docs/map-v2/shots/fixes4/`.

- Factory (`factory_v2.js`): cones sun-faded orange with a filthy band and mud at the base (the atlas had them
  green); bin bags matt, dusty and dirty at the foot; factory drums faded and rusted; overhead cable spans
  outside the footprint dropped, and new wires (`factory_fallen_wires`) hang off the facades and lie on the ground.
- Trucks: the box truck's cab is rusted (an uncrushed `wreckedCab`) and leans over on flat tyres; trailers have
  rusted rims, perished tyres and flat tyres on one side (`world.js`).
- Barriers: the reflector strips, base slab and caps (v1 detail boxes) are gone in v2; they floated beside the model.
- Pallets: the v1 box stacks are gone; `pallet.glb` is weathered silver-grey, rotten and mossy, knocked askew.
- Covered cars: the cover faded, dusty on top with leaves and bird mess, mud splashed up, settled to one side.
- Rubble (`decay.js`): irregular chunks with the concrete photo in world space instead of flat-coloured
  dodecahedrons; holes have a dirty edge, no pale rim.
- Dirt heaps: 34 low mounds (at most 0.42 m) of brown, gravelly earth with clods, on open ground.
- Metro (`metro_decay.js`): stair walls have broken-off patches and real crack networks (dark core, lit chipped
  edge); the station floor too; the soot blobs on the stairs are gone. One bare bulb hangs over the platform and
  flickers, with its glow and light pool drawn (the station is unlit).
- Footsteps (`audio.js`): a soft heel thud and a quiet grit scuff instead of the clicky noise burst.
- FPS in the real browser at the south spawn: 32.

## Twenty years shut: cones, spools, forklift, a dark metro, the hall deck (2026-12-21, second round)

Shots: `docs/map-v2/shots/fixes5/`.

- Collision (gameplay, asked for): the hall model's storage deck at 2.41..2.51 m (x 19.35..32.65, z -10.78..-3.23)
  had no collision, so a player who climbed the crates and jumped up fell through it. It is now a `proxy` box;
  from the 2 m crate's open edge a jump lands on it (checked with `stepBody`). Fingerprint rewritten: 786 boxes.
- The road blinking by the forklift: `yard.js` laid transparent contact-shadow squares at 0.014 m over every
  ground box; their draw order against the road paint changed as the camera moved. Gone in v2 (real shadows).
- Old-map leftovers in v2: the vertex-coloured cable drums of `yard.js` replaced by old ones (`oldSpools`): split,
  rotten plywood, perished cable with rust showing, a loose end lying in the yard.
- Cones: the factory model's four low-poly green cones are cut out of its props mesh (`takeCones`) and real ones
  stand there (`oldCones`): faded orange, grey peeling sleeves, mud; two knocked over, one crushed.
- Forklifts rusted, chalky and leaning on a flat tyre (`rustWrecks` in `props.js`); crates and their battens grey,
  mouldy and rotten at the foot; trailer rims plain dark rust.
- Dirt heaps rebuilt as polar meshes (smooth outline, no stair steps), steeper, with grit and small stones.
- Paving slabs grey and blotchy, damp and oil patches (`oldSlabs` in `district.js`).
- Metro station dark: every station material is darkened in its shader (`darkStation`), lit only by one hanging
  fluorescent tube with a snapped chain, which stutters on and off (`flickerTube`). Floor: fewer stains, cracks only.
- Metro stairs: over half the steps broken, deeper bites, smashed patches and silt on the treads, most nosing
  strips gone and the rest rusted black, more debris.
- FPS in the real browser at the south-west spawn: 33. No console errors.

## The old map deleted (2026-12-21)

At the user's request the old map is gone: no `?map=v1`, no `MAP_V2` flag. Removed from the client: the old paving
batch and its textures (`district/nor_gl.jpg`, `district/Rough.jpg`), the canvas skyline (`backdrop`), the old
barrier, pallet, wall-pilaster, ground-line and hall detail boxes, the vertex-coloured cable drums and the contact
shadow squares in `yard.js`. The tables below still compare with v1 as it was; the old map is in git history before
this date. Collision is unchanged (786 boxes).

## Real photo surfaces (2026-12-22)

Fourteen Poly Haven CC0 photo sets (1k JPG: colour, normal, ARM or roughness; 42 files, 32.6 MB, checksums
verified) are in `public/models/mapv2/tex/`. `public/js/photo_tex.js` lays them over the models' own materials in
world space (triplanar, no UVs needed): `photoDetail(mat, name, opts)` and `photoSurfaces(root, BUILDING_PHOTOS)`.

- Metro station: grimy tiles and broken screed on the platform, blown plaster on walls and columns, broken
  concrete in the track bed, rust on the cars and furniture. The baked red "horror" light is taken out (grey-brown
  concrete under one white tube).
- Stairwells: broken concrete treads, cracked walls, rusty rails and posts, rusted canopy.
- Hall: corrugated cladding rusted, plinth cracked, steel rusty, floor broken. Yard wall, coping, gate; the
  factory's concrete, walls, metal and shutters; the city's plaster and brick.
- The road paint and the factory puddles have a fixed draw order (they blinked).
- FPS with and without the photos at the same four points (south spawn, hall, yard, metro): within 2 frames.
- Not used yet: `gravel_concrete`, `brown_mud_rocks_01`, `dry_decay_leaves`, `concrete_debris` on the ground;
  `cotton_jersey` and `fabric_leather_02` are for the fighters' camo skins.

## Camo skins for the fighters (2026-12-22)

Not map work, noted here with the photo surfaces it uses. Each fighter has Default and three camos chosen for
how they fight (`shared/skins.js`): Sarge woodland, desert, urban; Dash digital, tiger, night; Atlas woodland,
arctic, desert; Breach urban, night, rust; Whisper forest, snow, desert. Picked in the menu under the fighter
list, kept per fighter (`localStorage fl_skin_<fighter>`), sent to the server (`loadout` and `skin` messages,
validated) and passed to everyone in the roster (`sk`); bots wear a random one.

`public/js/skins.js` draws them: the outfit atlases are scattered, so the camo is worked out from the bind-pose
position on the body (moves with it, no seams), only on cloth (skin and hair keep the model's colour), keeps the
cloth's own folds and straps, and adds the `cotton_jersey` weave photo. The gun (in first and third person) and
the first-person sleeves wear the same camo (`applyGunSkin`): on guns it is a dull, darker painted wrap that
keeps the gun's parts readable; lenses, reticles and rounds keep their own look.

## The yard's ground: real ground photos (2026-12-22)

`groundLayers()` in `public/js/photo_tex.js`, on `v2_asphalt` and `v2_slabs` (the pavement along the wall):
patches of loose gravel (`gravel_concrete`), broken-up concrete (`concrete_debris`) and mud washed into low
spots (`brown_mud_rocks_01`) on the asphalt, and a drift of damp mud and rotted leaves (`dry_decay_leaves`)
along the foot of the yard wall. Height blend: a layer fills the dark, low parts first and its own texture
breaks the border, so there are no faint half-layers. Runs after the pavement's own grime (`color_fragment`).
FPS: see the next section. Shots: `docs/map-v2/shots/ground1/`.

## Frame rate (2026-12-22)

Measured with `tools/mapv2/bench.mjs` (headless Chrome on the real card, Intel UHD 620, 1440x900, map only: no
players, guns or HUD). Unlike the browser pane it is not throttled when hidden. A frame is nearly all pixel shading:
everything flat black takes 11-20 ms, and the noise in the dirt and crack shaders was the largest part.

| View | before -> after, card cool | same, card warm |
|---|---|---|
| south spawn | 20 -> 35 fps | 16 -> 29 |
| yard east | 26 -> 45 | 19 -> 32 |
| yard west | 18 -> 36 | 13 -> 28 |
| factory front | 25 -> 37 | 17 -> 29 |
| wall walk | 30 -> 44 | 22 -> 33 |
| hall | 24 -> 52 | 19 -> 38 |
| metro platform | 13 -> 31 | 8 -> 21 |
| metro stairs, looking up | 20 -> 49 | 12 -> 31 |

The laptop slows down as it heats, so only the two numbers of one pair compare (the versions run in turn). The cool
run was before the last colour fixes, which add no work.

What changed (`public/js/perf.js`, `public/js/noise_tex.js`):
- Noise is read from a small texture made once at load, not worked out per pixel. `noiseLookup()` swaps every noise
  function written in the usual form (`float xx(vec2 p) { vec2 i = floor(p), f = fract(p); ...`); keep that form in new
  shaders and they get it for free.
- PBR materials become Lambert (`lightMaterials`), plus the environment's light from six directions and a sheen fitted
  to pictures of the old look. If `yard.hdr` or `environmentIntensity` changes, those numbers must be redone.
- Photos are laid from one side instead of blended from three; the ground's layers read a photo only where it shows.
- Texture anisotropy 8 -> 2 (ground 4); no shadow lookup on faces turned from the sun; nearest things drawn first.
- Underground, an unseen lid at street level (`streetLid`) hides the yard. It is open over the two stairwells: a new
  opening down to the metro needs a hole in it too.

Tried and dropped: a depth pre-pass (5-10 ms slower). Compare looks with `OLD=<commit> SHOTS=<folder> node
tools/mapv2/bench.mjs`, times without `SHOTS`. Close other tabs with the game first: they share the card, and Chrome
can crash. Mean brightness of the eight views is within about 2.5 of 255 of the old look.

### Graphics levels: Low, Medium, High, Ultra (2026-12-22)

In Settings and in the pause menu; saved with the other settings (`fl_settings.gfx`), takes effect at once (edge
smoothing too, since 2026-12-24: `edges.js`). `LEVELS` in `public/js/perf.js`:

| | Low | Medium | High | Ultra |
|---|---|---|---|---|
| share of the usual resolution | 0.85 | 1 | up to the screen's own | same |
| edge smoothing | in the finished picture (FXAA) | same | 4 samples (MSAA), 2 once the resolution has gone down | same |
| textures sharp at an angle | 2x | 2x | 8x | 16x |
| sun's shadow map | 2048 | 2048 | 4096 | 4096 |
| shots and explosions light up the map | no | no | yes | yes |
| real reflections (PBR) | gun in hand | gun in hand | and fighters | and the map |
| contact shading, glow, lens (`post.js`) | no | no | no | yes |

Nothing that can hide a player differs between levels, and fighters have a shadow on all of them. Medium is the default.
In a bot match at 1440x810 on the Intel UHD 620 (`PARTS=play`, three parts of a run, browser's normal limit of 60):
(2026-12-22; Low has more pixels since 2026-12-29) Low 56/55/55, Medium 47/46/44, High 33/36/34, Ultra 23/27/27 fps. When a level is too slow its resolution steps down,
at the least to 0.66 of its own on Low, 0.84 on Medium, 0.7 on High (0.84 until 2026-12-24, see "Long frames on High") and 0.75 on Ultra.
High against Medium is a small difference by eye (smooth edges, crisper shadows, ground and brick at an angle); Ultra adds
visible contact shadows and crisper surfaces.
Before Ultra, High was only more resolution, capped at the screen's own, so in a small window it equalled Medium.

Resolution alone (High as it was then), fps from `TESTS='^low|^high' node tools/mapv2/bench.mjs` (map only, 1440x900, each against medium in turn):

| View | Medium -> Low | Medium -> High |
|---|---|---|
| south spawn | 32 -> 43 | 28 -> 20 |
| yard east | 38 -> 51 | 41 -> 29 |
| yard west | 29 -> 41 | 30 -> 20 |
| factory front | 30 -> 45 | 32 -> 20 |
| wall walk | 37 -> 49 | 37 -> 27 |
| hall | 40 -> 52 | 43 -> 32 |
| metro platform | 29 -> 39 | 27 -> 20 |
| metro stairs, looking up | 41 -> 58 | 39 -> 27 |

All levels also gained from `smallPieces()`: the 3600 crumbs of rubble and dirt (250 000 triangles) were drawn wherever
one stood, about 11 ms a frame. Now only those a few pixels big are drawn; the shadow map still gets them all.
Resolution alone cannot go much further: with almost no pixels a frame still took 13-20 ms (`CPU=1`, `HEAVY=1`, `INST=1`
in bench.mjs show what is sent). Next in line: fewer draw calls and lighter prop models.

### Shots stop at what is drawn (2026-12-29)

The user saw "a bullet mark in the air above the barrier". That ring was an old tyre standing by the wall 17 m behind it (hidden, the ring was gone):
the three tyres now lie flat (`props.js`). But looking for it showed that marks really did hang in the air: shots stopped at small boxes of 10 to 16 cm, and more than
half of the marks on walls, barriers, crates and shelves were over 5 cm from the surface, at walls up to 20. The old check allowed 25 cm and so never said so.

- `shared/surface.js`: the triangles of what is drawn, baked by `tools/bake_shots.mjs` (corners within 6 cm put together), stop a shot in place of the boxes `COARSE`
  names; now also containers, drums, the outer walls and the metro's walls. The mark lies along the surface, on slopes too. Server, page, blasts and bots' sight use the same.
- `check_shots` now allows 5 cm: of 6000 shots a map 2 in the factory and 3 on the port end in the air, all at high roofs.
- `check_shots` measures against the same drawn triangles the surfaces come from, so holes were looked for apart: rays through something solid with the same thing 7 cm
  to all four sides. That showed the port's lying drums drawn 0.44 m beside their boxes (one could step into one end): now they lie on them (`portWorld.js`). Left: 30 of 14000
  rays on the port, 42 in the factory, at far hulls, pipes, bin bags and high beams.
- Real shots through the server on both maps: every mark within 1 cm of the surface but one (7 cm).
- What a shot hit (metal, wood, brick) is still told by the box there (`surfaceAt` in `effects.js`).
- Cost: a shot or a look of a bot takes 4 to 6 millionths of a second; the baked file is 966 KB packed in the factory, 560 KB on the port; loading it takes under 0.2 s. A match with bots ran at 51 to 58 fps.
- Still flown through: lamp posts, hanging wires, low heaps of dirt, and what stands beyond the port's quay. They have no box, so nothing stops there.

### Boxes for shots, walls, lying drums, slide and jump (2026-12-29)

User request (a gameplay change): shots at the air beside trucks and containers hit something, one walked through lying drums, no jump out of a slide.

- A map has two lists: `boxes` (walking, spawns, the bots' ways) and `shots` (what stops a shot, a blast and a bot's sight; a flying grenade bounces off `boxes`). `shots` is every box
  that `COARSE` in `shared/maps.js` does not name, plus (small boxes that followed the drawn models, until later that day; now the drawn surfaces, see above) what is baked into `shared/shots/<map>.js`.
  **After a change of boxes, props or how props are fitted: `node tools/bake_shots.mjs factory` (or `port`), then `node tools/check_shots.mjs`.**
  The file knows the boxes it was made for; if they changed, game and server warn and use `boxes`.
- 6000 shots a map, "air" = nothing drawn within 25 cm of the hit: trailers 79 to 94 of about 150 before, walls 382 of 1305; now 0.4 % of all shots in the factory (22 of 23 at the outer boundary), none on the port.
- `raycastMap` goes through squares of 4 m along the ray instead of all boxes: 35 to 100 times faster, 0 of 3000 rays different.
- Walls (`shared/walls.js`, made by `tools/walls.mjs`) on a grid of 0.16 m, not 0.32: 1152 boxes for 514; the way through the map is the same.
- Lying drums are boxes of the type `fallen` (14 in the factory, 11 on the port); the drawn drum is laid on its box (`lyingDrums`). Bots step over them.
- Factory: 1439 boxes, fingerprint rewritten, both light maps baked anew.
- Jump out of a slide: `stepBody` in `shared/physics.js`; highest point 1.12 m. `check_bad` tests it.

### Metro light, dark iron, cracks, posture, Low (2026-12-29)

User request: the metro was pitch dark, hits could not be seen on black strips, cracks looked drawn, fighters walked hunched, Low looked like a cartoon.

- Metro: five dim emergency lamps along the ceiling (`emergencyLamps`, `LAMP`), always on, and a stronger rest of light; the tube still stutters. Fighters down
  there are lit by the same function.
- Deep shade 0.5 of the light instead of 0.34 (`daylight.js`), rust on containers half as bright again, the hall's black iron and chains lifted
  (`hall_lifted` in `district.js`), and a brighter torn rim round a bullet hole in metal (`effects.js`).
- Pieces knocked out of brick show the wall's rough core with a soft shadow (`knockedOut`), potholes are no longer black with a black outline, and the craters in the
  factory's concrete lost their thin dark line, which read as a drawn crack.
- Fighters: the clips hold the head pushed forward and down. `TALL` in `characterModels.js` straightens neck and upper back, the arms give it back. The run with
  bent knees came from the clip itself: replaced, see "The run, and boots on the ground". The spare magazine of the assault rifle no longer hangs in the air behind others (`buildTpTemplate`).
- Low and Medium: edges are found in the finished picture and blended (`soft` in `edges.js`). Low starts at 0.85 of the usual resolution, not 0.7; its lowest is as before.
  Factory walk at 1440x900, 9 s each, old/new/new/old: Low 43.9/42.8/42.8/51.0 fps, Medium 32.9/36.4/37.6/35.7.
- The city outside is less orange, with some haze.

### Air before the props (2026-12-29)

User request: a gap between containers and the player. `node tools/check_gaps.mjs [factory|port]` (about 40 s) stands a player against every side
of every collision box and measures how far the drawn surface is. Collision was not changed; the models were fitted to it:

- Containers: the model's sides and doors lie 10 to 21 cm inside its frame, and the frame is what fills the box. `shallowSides()` in `prop_kit.js`
  brings them out to 30 % of that depth: 20 cm of air became 4 to 7 cm. Long ones are two models; one could see through the slit between them, now they overlap a little.
- Dumpsters: the file has them turned by 14 degrees, so they stood askew and too small. A flat lid, two posts and a label of the old plain
  dumpster still hung over them (`district.js`): deleted. The factory's have the port's lighter colour (they were all but black).
- Truck cabs 16 % wider (front wheels moved in), forklifts 1.3 m wide and 2.1 m high.

### Daylight, containers, windows (2026-12-22)

User request: walls and buildings looked dull. Measured causes: container paint gave back 1 to 2 % of the light (its dark
texture times the box's tint), the shade had almost no blue in it, and windows were a flat colour.

- `public/js/daylight.js`, called from `lightMaterials()`: sky light by how much sky a spot sees, bluer in the shade;
  sun thrown back by sunlit ground; a sheen of the sky on walls and metal; the sky and the sun in the city's windows.
  The hall's inside and everything below ground are left out. PBR materials (Ultra) keep their own reflections.
- `public/models/mapv2/daylight.png` holds sky and sunlit ground every 18 cm, worked out from `MAP_BOXES`.
  **After a change of collision run `node tools/mapv2/bake_light.mjs`.**
- Containers: `containerPaint()` puts faded paint, rust and mud over the model, with the texture as a mask. The brown strips
  along their edges are gone.
- Sun 1.7 times its old strength (was .94), sky picture brighter, perimeter brick less orange.
- The burnt truck glowed white on Ultra: flattened triangles without a normal (`wreckedCab`).
- Brightness in the same Ultra pictures, before and after: the house's concrete wall 3.0 times, perimeter wall 2.4 to 2.9,
  city buildings 2.5. The wall in shade is about a quarter of the sky's brightness, the concrete wall half.
- Cost on Medium without bots: 24.8 to 27.6 ms (four runs each). With 9 bots: 24.0 to 24.6 ms, freezes 10 before and 7 after
  (four matches each). Runs differ by more than that, so read the match figures as "about the same".
- The sun's shadow lookup stops after 5 of 17 reads where they agree (`perf.js`): 0.9 ms less (26.3 to 25.5, three runs each).
- Tried and taken back: container, barrier, barrel, car and lamp with 30 to 45 % of their triangles. No gain measured.
- Start until the match, shaders already in Chrome's cache: Medium 16.5 s, before 16.6 s; High 25.3 and 18.0 s, before 18.0 and
  17.9 s. The very first start on High: 72 and 88 s, before 61 and 65 s.

### Relief on the walls (2026-12-22)

User request: bricks and plaster looked flat from close up.

- Factory brick (`Building*`, `Brickwork*`): the model has colour pictures only. `node tools/mapv2/bake_relief.mjs` works normal
  maps out of them (bricks out, pale joints back) into `public/models/mapv2/relief/`, 8 files, 1.9 MB. Strength `RELIEF` in
  `factory_v2.js`: at 1.3 the bricks looked like pillows, now 0.6.
- Factory and house concrete: the bumps of the same Poly Haven photo that gives its cracks (`relief` in `photo_tex.js`), one more
  texture read. From 4 m on they get softer, down to a fifth: at full strength far walls showed the photo repeating.
- Perimeter brick: its own normal map, 1.7 times as strong.
- `daylight.js`: bumps also show in the shade (what looks up sees more sky), only under open sky: metro and hall look as before (compared).
- `broken_wall` is a photo of rough stone, so its bumps are not used on brick.
- Not done: city buildings and the hall's cladding got no new relief. (Black soot patches and dark factory walls: "Soot and shell hits on the walls".)
- Cost on Medium without bots, five close and far views, three runs each in turn: 25.5 to 25.7 ms. With 9 bots, two matches each:
  24.6 before, 24.2 after, which is noise; freezes 1 before and 3 after, too few to tell apart. No late shaders. High and Ultra: no difference beyond
  the spread between runs (two each). Start until the match on Medium: 19.7 and 18.8 s before, 21.0 and 20.0 s after.
- Flicker while turning slowly (three frames a third of a pixel apart): pixels that jump, 1.28 % before and after in the open view.
- The bake tool uses `sharp`, `@gltf-transform/core` and `meshoptimizer`, which come with `@gltf-transform/cli`.

### The road (2026-12-22)

User request: make the road realistic. The asphalt photo itself was fine; what lay on it looked painted.

- Holes (`potholes()` in `decay.js`): the picture gives only the outline. The shader follows the line of sight 5 cm deep per metre
  of width, shows the broken edge, its shadow and a gravel bed. In about a third of the holes outside stands rain water.
- Soot and oil (`intoTheGrain()`): broken up by the asphalt's own photo. Burn marks on the open road: 15 instead of 45.
- `groundLayers()` in `photo_tex.js`: old repairs (dark squares and trenches with tar along the edge), damp spots, a few puddles,
  dirt and crumbs where asphalt meets paving, gravel grey instead of tan. `gWet` tells `daylight.js` where to mirror the sky,
  `gFlat` flattens the asphalt's bumps under mud and water. Puddles mirror a plain sky and a dark band for the walls, not the scene.
- Stones and cracks show in the shade too (`daylight.js`, `GROUND`).
- The factory model's own floor outside its walls, 1 to 2 cm above the road, is cut away (`factory_v2.js`): it lay there as a pale strip.
- Collision unchanged; the draw order of decals and paint too.
- Cost on Medium without bots: 25.7 to 26.6 ms (two runs each in turn). With 9 bots, two matches each: 27.0 to 28.3, freezes
  1 and 2. So about 1 ms. High and Ultra: within the spread between runs. The first version cost 2 ms; `glf(p, least)` leaves out noise that cannot matter.
- Flicker of the ground, turning and walking slowly: as before (open 0.13 to 0.14 % of pixels jump, lane 0.27 to 0.28, yard 0.19).
- One test run ended in "Target crashed" under an 80 s limit; its dumps (20:19) are the ones a killed Chrome leaves, not the driver's. Such a run takes 40 s; why this one took twice as long is not known. Four runs without a limit were clean.

### The cars and trucks (2026-12-22)

User request: make the vehicles realistic. All of it is in `public/js/vehicles_v2.js`; the car covers are `coverWear()` in `district.js`.

- The truck model's own look was never seen: its paint, windows, tyres and rims all wore one rust picture. Now each part has its own
  surface (`LOOK`), and every vertex knows where it sits on its vehicle in metres (`aP`), so rust starts at sills and wheel arches.
- Box truck: left standing. Chalky pale paint, rust in patches with chipped edges, rust water run down, windows blind with dust, a
  cracked screen, flat tyres.
- The two tankers: burned out. Rust from dark brown to orange, grey scale, soot, no glass; the cab's tyres are gone and it stands on
  its rims, the trailer's are flat. The tank is wrapped in the same rust. Two wrecks from one model: the pattern starts from the position.
- Trailers: a real frame (rails, cross members, landing legs, side guards, mudguards, flaps) on two axles with the truck model's
  wheels, instead of a plain box and black cylinders.
- Car covers: four colours of cloth with a weave, dust, rotted leaves, algae and mud. The hard white squares (meant as bird mess) are gone.
- Old bug fixed: the model file stores points as small whole numbers. Pushing the front in moved some past their range, and they came
  out on the other side: spikes in front of the cab and a loose plate over it. `floats()` turns them into ordinary numbers first.
- Removed: `addProps()` in `world.js` (drew only the old frames and the tank) and `tanker_rust.jpg`. Collision unchanged.
- Cost on Medium without bots, seven views, two runs each in turn: 29.2 to 28.1 ms on average, so none; beside a burnt cab 2 ms more.
  With 9 bots: 29.9 to 30.9 ms, and 39.9 to 40.6 in a second pair taken while other programs were using the laptop: too few to tell a
  difference. New shaders during a match 0. (The laptop went to sleep during the first series; the runs it broke were left out.)
- Flicker while turning slowly: as before within 0.1 % of pixels. Low, Medium, High and Ultra looked at, no console errors.

### "Target crashed" in tests, and a restart of the graphics driver (2026-12-22)

- "Target crashed" came from the tests, not the game. Git Bash's `timeout 60 node ...` also ends Chrome's processes, which
  leaves crash dumps (`chrome.dll+0x6444ce0`, Chrome 159). The dumps lie at the time limit; the old, healthy code stopped at
  15 s gives the same. New code hit the limit because its shaders were not in Chrome's cache yet. **Give a first run after a
  shader change more than 90 s.**
- One dump was real: Intel's driver (`igd10um64gen11.DLL`) fell over once, on the first build of the new shaders.
  About nine later first builds were clean, too few to say whether these shaders had a part in it.
- After such a restart the game went on, but without sunlight and with black crates and metro walls. Now
  `LiveShadows.lost()` draws the sun's shadow again, and canvases that become textures are made with `willReadFrequently`, so
  they stay in ordinary memory. **Do the same for a new canvas texture.** The picture stands still while the shaders
  are built again: about 25 s alone, about 45 s with 9 bots. Seen to come back: map, metro, gun and hands, fighters, armbands.
  Not checked: smoke and sparks. Not covered: the wound marks at the screen's edge (`hurt.js`).
- To test it: `(await context.newCDPSession(page)).send('Browser.crashGpuProcess')` in Playwright.

### A match with bots (2026-12-22)

`node tools/mapv2/bench_match.mjs` plays a real room with 9 bots; `OLD=<commit>` measures that commit. The average was
fine; what one felt were freezes. Causes found and removed:
- Shaders built during the match: each camo skin had its own, and a grenade's light made every material pick another.
  15 or so per match, up to 3.2 s of standstill. Now skins of one pattern share a shader, the light is always there or
  never (`LEVELS.light`), and `warmShaders()` draws every fighter, gun, effect and the whole map (metro too) once behind the
  menu. New in-match shaders: 0. A new effect or skin pattern must be added there; the bench prints any it missed.
- Reading a texture back for the camo's brightness (0.45 s): once per picture, in the menu.
- A new material and mesh per puff, spark and bullet hole: now one pooled draw (`particles.js`) and one per kind of hole.
- The adaptive resolution stepping up and down (0.3 s each time): fewer, larger steps.

**The stalls of 0.2 to 0.7 s that were left came from the bench, not the game.** It lifted the browser's limit of 60, so the
page sent far more frames than were shown (593 against 89 in 16 s, `PARTS=trace`) and then waited for the pile at the card.
The bench now keeps the limit (`UNCAP=1` lifts it, for comparing the cost of drawing). Frames over 0.1 s in 24 s, Medium:

| | run 1 | run 2 | others |
|---|---|---|---|
| before this work (9fe54d4) | 7, worst 1048 ms | 7, worst 172 ms | |
| now | 0, worst 91 ms | 3, worst 124 ms | 0 and 0, worst 68 and 80 ms |

High had 3 (worst 146 ms), Ultra 5 (worst 164 ms), Low none. One real cause was found on the way: changing the canvas size
makes the browser wait for the card (about 0.1 s). The size a computer settles on is now kept (`fl_quality` in its storage)
and used from the start next time; choosing a level again starts afresh. What limits the frame rate now is the driver's work
per draw call (the graphics process is about 88% busy), so fewer draw calls is the way to more.

| What | Where |
|---|---|
| Pooled puffs, sparks, flashes, bullets | `public/js/particles.js` |
| Impacts by surface, holes, explosions; the gun's flash, light and brass | `public/js/effects.js` |
| Gun kick (springs, `KICK`), camera tilt | `public/js/main.js` |
| Wound effect | `public/js/hurt.js` |
| Fighters' shadows, drawn into the kept shadow map | `public/js/live_shadows.js` |
| Soft shade under fighters' boots | `public/js/foot_shade.js` |
| Ultra's finishing pass | `public/js/post.js` |

### Armbands (2026-12-22)

Cloth bands on both upper arms, `public/js/armband.js`: blue on the player's own team, red on the enemy's, like the name
tags (so for a player on the Red team, too, friends are blue). None in a free-for-all. Cut out of each outfit's own sleeve
with its bone weights, so a new fighter needs nothing but the usual `LeftArm`/`LeftForeArm` bones. Cost: 0.3 to 0.9 ms with a
fighter close by, two runs. `bench_match.mjs`: `PARTS=bands` checks colours, changing sides and cost (`MODE=ffa` for no teams),
`PARTS=people LOOK=<folder>` pictures the fighters (`WHO=dash` only one).

### The guns (2026-12-23)

`public/js/gun_finish.js`. Two faults made them look like toys:

- **Light.** The gun is drawn in a small scene of its own whose camera never turns, so sky and sun were fixed to the gun and no
  highlight ever moved; a strong even light on top took what shape was left. `GunLight` now turns sky and sun against the player's
  camera, as in the world. In the shade of the map's walls the sun goes out (one ray in four frames), under a roof the sky dims
  (one ray a frame, 16 directions in turn), both eased; in the metro a fifth of the sky's light stays so the gun can be read.
- **Finish.** The packs of the assault rifle, SMG and pistol have a colour picture and no roughness or metal. `tools/mapv2/bake_guns.mjs`
  makes the maps from that picture into `public/models/fps/finish/` (about 1 MB): steel where edges are worn and scratched, smoother
  greasy patches, dust in corners, bumps for the SMG and pistol (the rifle has its own). Values per gun: `FINISH` in that script;
  rerun it after a change. They are files because making them in the browser took 5 s of loading. If one is missing the gun keeps
  the pack's look. Camo is rubbed off the same edges (`CAMO_WEAR` in `skins.js`). The scope's lenses are dark coated glass.
- The shotgun, sniper rifle and machine gun have maps of their own and only got the light. Others see the same finish on fighters' guns.
- Cost, Medium, no bots, the gun hidden and shown in turn on one page (rifle, SMG, pistol; four starts): 0.6 ms on average, the SMG
  up to 2.4. The old guns: about 0, from one usable start. With 9 bots no verdict: Windows' virus scanner and updates took the
  processor during the runs (the old code swung between 33 and 118 ms). The rays, not in the 0.6 ms: 0.06 ms of processor a frame.
  New shaders during a match 0, also in the `night` skin.
- A first start on Ultra with an empty shader cache takes about 2.5 minutes, old code and new alike (four fresh profiles); later ones
  30 to 40 s. One Ultra start reported a shader that would not build and hung; not seen again in six more starts, cause unknown. (Another was cut off by the test's own 100 s limit.)
- Looked at: all six guns on Medium and Ultra, sun, shade, metro, seven skins, aiming (SMG), guns in others' hands (Medium, High).

### The fighters and the player's own arms (2026-12-23)

- **Worn clothes** (`public/js/cloth.js`). The outfits were clean and evenly lit. Now there is shade in folds and
  under pouches, dust from the boots up and on knees and elbows, grime on cuffs, hands and neck, rubbed edges, a
  weave close by, and skin that is not one even pink. Where it goes is worked out beforehand from the model's shape:
  `node tools/mapv2/bake_people.mjs` (12 s) writes `public/models/local/worn_<name>.bin`, four bytes per vertex in
  the order of the .glb, so **rerun it whenever an outfit .glb changes** (a file of the wrong length is ignored). The
  camo skins wear the same dirt over their pattern. All levels, Low too. The outfits'
  metal map swallowed the dust on High and Ultra, so dusty places are not metal there (`DULL`).
- **Both hands on long guns** (`holdFore` in `pistol_hold.js`): the left palm was 1 to 10 cm from the fore-end with
  the fingers stretched; it is on it now, and both hands close. Not while reloading (left) or dead.
- **The player's arms** (`public/js/arms_finish.js`) with the rifle, SMG and pistol: the forearm wears the sleeve of
  the fighter played (default or camo; Breach's are rolled up), skin has pores, hair and dirt, gloves are worn
  leather. The other three guns' arms had sleeves and maps of their own and are unchanged.
- **Armbands** are a little duller, dyed cloth instead of plastic.
- **Cost**, Medium, old and new changed every 12 frames on one page: five fighters at 3 m 32.9 ms plain, 32.6 worn;
  one filling the screen 31.8 and 31.4; arms with the SMG 27.2 and 27.3. The materials cost nothing
  measurable. Bringing the left hand to the gun does cost processor time: posing one fighter 0.13 ms before, 0.21
  after (two runs each, in turn), so about 0.7 ms a frame with nine bots. Bots match:
  old and new alike, new shaders 0.
- `PARTS=hold` of `bench_match.mjs` takes several guns in one go (`GUN=ar,smg,lmg`) and shows the left hand.

### The light in the metro (2026-12-23)

`public/js/station_light.js` holds the one light of everything underground, worked out in the shaders (`stationLight`):
daylight coming in at the two mouths and gone about 10 m further in, the stuttering tube, and a faint rest. It is used by
- the station (`darkStation` in `metro_decay.js`); what was left of its baked red is gone, its black corners are opened a little;
- the two stairwells (`inWell`), darker the deeper one goes, so the mouth is no longer a black hole in a sunlit wall;
- fighters and the guns they hold (`underground`, called in `fitFighter`). They were lit by the yard's sun down there and
  glowed. They get a little more light than the walls, so an enemy is still seen with the tube out; the same on all levels.
  The gun in the player's own hands shares these materials, but its scene has a camera at 0, 0, 0; the patch does nothing there.
- Graffiti, creepers and weeds in the station are instances: they are lit where each stands (before, all as if at the map's origin).

To compare pictures hold the tube still: `window.__tube = 1` (on) or `0` (off) in the console.
Seen on Low, Medium, High and Ultra. Cost, old and new frame about on Medium: the platform about 2 ms dearer (1.7 to 2.8 in
four runs, 32 -> 30 fps), the stairs level. In a match with bots about 40 fps down there, no shader built late.

### Soot and shell hits on the walls (2026-12-23)

- Why they were black: soot, damp, dirt and shell hits were multiplied over each other, down to less than 1 % of the wall. Now the
  sum never goes below about a quarter of it (`FLOOR` in `factory_v2.js`): real soot still gives back light.
- Factory shell hits (`CRATER`) were cut off along straight lines at the edge of their cell and had star-shaped cracks. Now a ragged
  patch of broken concrete with the shadow of its upper lip, clear of the edge; 17 % of the cells instead of 30 %.
- Fewer marks: smoke plumes in 42 % of the factory's 5 m stretches (was 85 %), 36 % of the city's (was 55 %), every other one on the
  perimeter and the hall (filtered after the dice, so nothing else moved).
- Perimeter and hall (`smokeOnWall()` in `decay.js`): smoke broken up by a photo's grain, bricks visible through it. The row of
  black blobs along the foot was the smoke picture squashed; now one strip of splashed mud a wall.
- The factory's plain concrete gives back more light (it was darker than real concrete, worst in the shade); so does the fill by the west wall.
- Judge walls only from where a player can stand: the blackest one in earlier pictures was the inside of a building.
- Cost, Medium, old and new code in turn, last version, two runs: spawn 43.9/44.0 and 35.5/35.4 ms, factory wall 43.4/42.0 and
  44.0/41.4, along the perimeter 29.1/29.6 and 28.1/28.6. The yard
  looking west: five pairs, -0.3 to +1.8 ms, on average about 1 ms dearer. Match with bots: new shaders 0. Collision unchanged.
- Still very black: the burnt-out insides at the collapsed tops, and the city's burnt windows.

### What is not drawn (2026-12-23)

`public/js/unseen.js`, called round the drawing of the scene in `main.js`. The look stays the same; the card gets about half the
triangles in the yard (1.6 M to 0.85 M) and a fifth in the metro (1.65 M to 0.36 M).

- Below the street the yard shows only through the stairwells; the rest of it is not sent.
- Above, what stands wholly behind one of 17 walls of the factory and the warehouse is not sent (`SOLID`: looked at squarely from both
  sides, no pixel lets light through; 26 other tall walls failed that). Containers, trucks and low walls do not
  count as walls: one sees through or under them (tried: pieces vanished).
- Drums, lamps, bins, rubble and dirt are one set each for the whole map: only those in view are drawn, sorted out anew after a turn of
  11 degrees or half a metre. The distance limit for crumbs of rubble (`LEVELS.pieces`) lives here too.
- The city ring's meshes go all the way round: their triangles are kept in compass order and only the stretch in view is drawn.
- Working it out: 0.7 ms (median, walking and turning), 3.5 ms at worst.

A new decoration needs nothing: static meshes are found by themselves after `world.ready`. A mesh that MOVES must have
`frustumCulled = false`, or be added to the scene later (as fighters, guns and effects are), or it vanishes at its old place.
Check: `node tools/mapv2/check_unseen.mjs` (about a minute). It looks for holes in the `SOLID` walls and compares pictures (800x450) with
and without the cut from random places: none differed in over 900, on Medium and Ultra. Run it after a change of collision, factory,
hall or metro stairs. `SOLID`, `OPEN` and `DOOR` belong to this map: another map needs its own. `bench.mjs` and `shots.mjs` draw the same way as the game.

**Ultra on slow cards.** The adaptive resolution may now go down to Medium's (1440x810 on a 1080p screen) and smooths edges with 2
samples there; below 24 fps it goes there in one step. A fast card stays at full size.

Match with 9 bots, Intel UHD 620, before and after (`bench_match.mjs`, one run each at 1440x900, a laptop whose speed varies):

| | yard | yardWest | centre | metro |
|---|---|---|---|---|
| Medium | 34 to 39 fps | 40 to 46 | 40 to 40 | 41 to 59 |
| Ultra | 18 to 28 fps | 20 to 28 | 24 to 30 | 24 to 33 |

**Materials that share a shader must use the same uniform names.** `photoDetail` numbered its textures per material, so of the five
plaster houses, the brick houses, the hall's walls and the metro trains only one got its photo; the others showed whichever was drawn
before them and changed brightness as the player looked round. The names now come from the layer, not from a counter.

### Memory for pictures (2026-12-23)

`public/js/small_tex.js`. The game's pictures lay on the graphics card unpacked (a 1024x1024 one takes 5.3 MB). Now the card packs
each one itself (BC7, a quarter of the size) shortly after three.js has sent it, and the packed one takes its place. The files stay
JPG and PNG, no code that loads a picture has to know, and a new map gets it for nothing.

| Graphics memory of the game (Windows counter, Intel UHD 620, in the lobby, one run each) | before | after |
|---|---|---|
| Medium | 1798 MB | 881 MB |
| Ultra | 2281 MB | 1224 MB |

- The look: 1.3 to 2 of 255 mean difference in most views, not visible in close-ups at twice the size. The frame rate is the same.
- A picture that would lose too much (`LOSS`) stays unpacked: 109 of the 364 MB left on Medium, mostly normal maps.
- Loading takes as long as before: nothing on the page waits for the card (about 0.4 s of work in all). Packing goes on for some
  10 s behind the lobby. It stops while a match is on (it cost up to 20 pauses of 0.1 to 0.2 s in the first 20 s on
  Ultra) and goes on in the pause menu, when a match has ended and in the lobby. Who presses Play at once (within 4 s on the port, 8 s in the factory) has the full size until then.
  Until 2026-12-24 it also went on while the player was dead: the first death of a match then ran at 10 frames a second for some 3 s, on every map.
  Smaller portions during the match were tried (512x512 pixels, 60 ms apart): still a frame of 60 to 90 ms about every second.
- Until a picture is packed it takes its full size, so the peak while loading is not lower.
- Never call a function of `gl` there that asks the card for something (`getTexParameter`, `getParameter(COLOR_WRITEMASK)`, a
  read per picture): each waited 20 to 40 ms, 12 s in all.
- Packed texture formats have to be asked for again after a lost graphics context. A card without BC7 (most phones) keeps the pictures as before.
- The page's own memory: `public/js/picture_files.js`. Every picture of a model stayed on the page unpacked after it was sent to the
  card (713 MB on Medium). Now an `<img>` of its small file takes its place once it is on the card; the browser unpacks that only if
  the card needs it again (driver restarted, another scene). The page's process in the lobby on Medium: 1037 to 439 MB (one run
  each). Pictures a level has not sent yet stay unpacked (92 MB on Medium: those of High and Ultra).
- So nothing may send a picture again without need: `sharpen()` in `perf.js` changes the setting on the card instead of
  `needsUpdate`. A scene with a renderer of its own calls `unpacked(model)` before its first draw (as the lobby does), or the
  page stops while the pictures are unpacked.
- Back to Medium takes 0.2 s (was 4.4 s).
- Paint and creepers of the factory and the station came from one dice sequence, in the order in which the models arrived; each
  now starts at its own number (`dice` in `metro_decay.js`), so every load and every player sees the same walls.

### Loading (2026-12-23)

Why it was slow (Intel UHD 620):
- The lobby drew the unfinished map behind the menu. Each picture made the page wait for the shaders of whatever had just
  arrived, one after the other: 28 of 48 s of a first load.
- The lobby's fighter was asked for last, after the map's 60 MB, and a figure of boxes stood in for it.
- Play unlocked before the fighters, guns and most of the map were on the card, so an early click froze the match.

Now (`later.js`, top of `main.js`, `menuShowcase.js`), one thing at a time on the card:
1. The chosen fighter and gun are asked for first. The stage says "Loading fighter…" until they stand there; no boxes.
2. The map, everybody and every gun: all shaders are asked for together (`compileAsync`, built side by side). Nothing of the
   map is drawn in the lobby until then. Pictures painted in code (smoke, blood) are made meanwhile, with `later()`.
3. Play unlocks (the user's choice: early, for a short pause if it is pressed at once). The button counts in percent.
4. `drawBit` goes on in the lobby: it draws everything once, a few meshes at a time, into one pixel. A match stops it.

Measured on Medium, headless Chrome (about 2 s of it is Chrome's own start), old = `e99d2a3`:

| | old | new |
|---|---|---|
| First load ever: Play | 31 and 54 s | 31 s (one run) |
| First load ever: everything ready | 65 to 103 s | 39 to 40 s when left alone in the lobby (three more runs were cut off before 45 s) |
| First load ever: Play pressed at once | stood still 8.9 s, then 12.7 s | 2.6 s, then 0.6 s |
| Later loads: Play | 12 to 15 s | 11 to 13 s (four runs; a fifth, the first after the change, 30 s) |
| Later loads: everything ready | 18 to 22 s | 15 to 21 s |
| Later loads: Play pressed at once | four pauses, 3.2 to 4.0 s together | one of 1.8 s |
| Later loads: Play pressed 2 s after it unlocks | not measured | 0.2 s |
| Later loads: real fighter in the lobby | about 13 to 19 s (boxes before) | 6 to 8 s |

- The laptop's speed changes a lot between runs: compare old and new in turn, never single runs.
- The fighters' Mixamo bodies were loaded but never seen (the Higgsfield outfits are): `public/models/characters/<fighter>.glb` now
  holds only their bones (`tools/mapv2/bones_only.mjs`), 4.1 MB to 57 KB. The outfits stand the same in 30 poses (0.01 mm). On this
  computer the lobby's fighter does not come measurably sooner (old 10.0, 9.8 s; new 8.6, 11.6 s); a slow line saves the 4 MB.
- Memory: Chrome's graphics process 2.2 GB and the page 1.1 GB; about 370 pictures, 1.2 GB, are on the card. Fewer or
  smaller pictures would be the next step for small computers. The files are 71 MB; `.glb` files shrink by a quarter with gzip.
- In the app's own browser pane, a first load: fighter 6.4 s, shaders built (Play unlocks there now) 28.3 s, all done 37.6 s.
- Another level picked while loading: its shaders are asked for together too (26 s instead of 67 s). An error while
  preparing only gives a warning; Play still unlocks. `breathe()` uses a message, not a timer, so a tab in the back
  loads on (tried with timers slowed to one a second and no frames: Play at 22 s).
- High and Ultra start and play the same way (a first Ultra: all done at 42 s). Found on the way: Ultra's glow (`post.js`) read the
  picture it was drawing into, so half of its blur was dropped, in every frame. It now goes through a second picture.
- `truck.glb` is 5.6 -> 1.7 MB (2026-12-24): its six pictures, all of the wheels, are WebP instead of PNG, same 1024 x 1024
  (`node tools/mapv2/webp_pictures.mjs <file.glb>`; the geometry stays byte for byte). Wheels up close on Ultra look the same. No other
  model the game loads holds more than 0.3 MB of PNG.
- Shaders are kept by the browser: after a shader change or a browser update the next load is a "first" one again.

### Over the internet (2026-12-28)

First download, counted by Chrome until a match runs: factory 62.8 -> 39.3 MB, port 30.7 -> 18.2 MB.
- `server/files.js` sends code and models packed (brotli 5), 13.6 MB less in the factory; the page gets the same bytes. Files are packed beside the matches after the start
  (some seconds; until then they go out as they are) and kept in memory. A changed file is packed anew. What a browser has is not sent again (304), packed or not.
  Cloudflare's tunnel asks for gzip only, whatever the browser can (found 2026-12-28: 51 MB came through it), so every file is packed as gzip too: 1 MB more than brotli.
- Photos and decals are WebP (`node tools/mapv2/webp_photos.mjs <files>`), 10 MB less. Colours 88, bumps 92, decals without loss and with `exact`
  (colours stay where nothing shows, or edges turn dark). Pictures of the same places on High show no difference. Left as they are: the reliefs (WebP blurs them) and `daylight.png`.
- `public/js/again.js`: a file that breaks on the way is asked for again, up to four times; before, one such file kept Play shut for good. If a part of the
  code itself breaks, the page loads again (`index.html`, up to three times).

In a match (`server/room.js`, checked by `node tools/check_line.mjs`: ping 40 to 330 ms, uneven, standing still now and then):
- A shot is judged by what the shooter saw, at most `REWIND` = 0.5 s ago, enough for a ping of 350 ms. The ping is measured from the server's own note, not from what the page sends back.
- An uneven line brings shots in bunches, and 4 of 51 were dropped as too fast. One may now come `BUNCH` = 0.2 s too early; over time nobody shoots faster.
- Positions are left out for a line that has not taken the last ones yet (`BEHIND`).
- A line that broke: the server lets go after 12 to 16 s without an answer (`SILENT`, `server/index.js`), the page after 18 s. The player comes back into the same match and
  team by themselves; kills and deaths start from zero. The same in the lobby. A party's seat waits 45 s (20 before), so whoever comes back into the match is still in the party.

Tried in the real game through a small proxy: 8 Mbit and 150 ms, Play after 56 s on the first visit and 9 s on the second; 16 broken downloads in one load, Play still opened;
line cut for 20 s in a match, back in the same room and team.

### What a page may not do (2026-12-29)

A page can be changed by whoever opens it, so the server believes it only as far as it can be true. Checked by `node tools/check_bad.mjs`.
- A message that makes no sense fails alone. Before, one of three kinds (longer than 16 KB, a shot without a direction, a chat text that is no text) ended the server and all matches.
- Angles are brought within one turn (`around` in `server/room.js`; `angDiff` in `main.js` no longer counts turns). One huge number froze everybody else's page; an endless one in a
  grenade made health "not a number" and players immortal.
- Moving: `PACE` 8.2 m/s with up to `RESERVE` 25 m saved up while a line stood still, 3 s of it (sliding all the time makes 7.8; with 12 m
  honest players on a line standing still 2.8 s were pulled back). The price: a changed page that sent nothing for 3 s can cover those 25 m at once (up to 9 m in its first message, then 1.4 m a message). Not higher than `LEAP` 1.75 m above the last ground, and who hangs
  in the air for over a second is set down. Before, a changed page flew 50 m in 0.8 s at a height of 28 m.
- Honest players used to be put back as well, some 20 times in 2.5 km: whole millimetres counted as standing inside the wall they walked along. Now not once, on both maps, in the metro and on bad lines (simulated players).
- A gun chosen again in the same life has the rounds it was left with. Before, B and the same gun was a reload in half a second.
- Accounts: a damaged `users.json` is set aside (`users.json.damaged-...`), not written over; if it cannot be saved the server goes on and tries again. Through the tunnel the limit
  of 20 tries a minute counts for each visitor (`cf-connecting-ip`, believed only from this computer).
- Passwords are checked on another thread (`crypto.scrypt`): a login no longer stops all matches (longest wait for the server during 15 logins: 243 ms before, 18 now). A host who begins a match anew no longer loses its kills and
  deaths for the accounts. `data/` (password hashes, login tokens) is in `.gitignore`.
- Walls: nobody gets from one side of a wall to the other between two messages (line of sight at chest height, `through` in `onState`), and a shot
  said to start beyond a wall starts at the eye (`onShoot`). Before, 33 of 35 thin walls of the factory and 25 of 25 of the port let a changed page
  through. 4 million steps of honest players at 11 to 60 fps: none taken for a cheat.
- Rules: free for all is won by kills, points only decide a tie (the board is in the same order); changing team in a match is a death, back
  after 4 s; a grenade thrown right at a wall starts at the thrower, not inside the wall.
- Floods: chat 1 line a second (5 at once), lobby messages (Play, rooms, parties) 3 a second (12 at once), 20 open pages per address (close code
  4029, the page says why). This computer itself is not counted, so behind a proxy other than Cloudflare's tunnel that limit does nothing until
  `addressOf` in `server/index.js` is told which header names the visitor.
- To come and go without a kill or a death is no match played (`addStats`). A broken request is answered "Bad request", without the folders of the computer.
- `npm test` runs `metro-test`, `test-district`, `check_map port`, `check_bad`, `check_line` and `check_party`, about 1 minute. `check_map factory` is not
  in it: its demand that both teams walk equally far to the middle is for new maps, the factory never met it (75 and 52 m).
- Deleted, as nothing loaded them (30 MB; in git history before 2026-12-29): the test street with its models and build scripts, 15 old `.jpg` pictures in `mapv2/tex/` (the game loads the
  `.webp` ones), a fence model, the pages `fpslab.html` and `gunlab2.html`, three old test scripts at the top, the package `fbx2gltf`.

### Long frames on High (2026-12-24)

Walking on High gave some 10 frames of 70 to 115 ms in 15 s on the port, 20 in the factory (Intel UHD 620, 1440x900). The page's own work in them is
2 to 4 ms. They come at other places on every round, and go when the picture is made small (0 of 660) or the camera stands still (0 of 655); whether
the pictures were packed by then makes no difference. So nothing hidden runs: the card needs 22 to 37 ms a frame, frames queue up before it, and now
and then the browser stops for the whole queue.

- No frame is begun while the third one back is unfinished (`frameQueue` in `perf.js`, every level). Port, resolution fixed at 1, frames over 65 ms in
  11 s: 5.4 on average without (8 runs), 2.3 with (4 runs), the same frame rate. A limit of two costs 5 to 10 % of the frame rate, of one half.
- On High the resolution may go down to 0.7 (was 0.84) when the card manages less than 34 frames a second. Beside each other hardly to be told apart.
- The game as it is, new against committed code, frames over 65 ms in 14 to 16 s once the resolution has settled: port High 3 and 2 against 3 and 6;
  factory High 9 against 18, then 34 and 21 against 36, 36 and 38 while other programs were busy; port Ultra 10 against 15; Low 0 and 0 against 1 and 1;
  Medium in the factory 20 against 28. The gain is modest and the runs differ a lot. In the factory High stays too much for this card: that level is
  meant for a better one.

### The factory's walls, and smooth edges (2026-12-24)

Where a frame on High goes in the factory (Intel UHD 620, other programs busy, so only shares count): two thirds is shading pixels. Facing
the factory its model alone was half the frame; hardly any of that was shaded twice. Edge smoothing (4 samples) was about a fifth in every view.

- **Dirt from a picture.** Grime, soot, scorch and rain runs (`soiled()`, `runs()` in `factory_v2.js`) hang only on the place along a wall, its
  height and which of four ways it faces. They are drawn once at load into one picture of 2048x2048 (two channels, about 11 MB on the card), and again
  after a restart of the graphics driver (tested: it comes back; one GL error 1282 right after the restart, none later, cause not looked for). Slanting walls and what lies above 15 m are still worked out per pixel. Change the pattern
  there and the picture follows.
- **Uncut walls have a shader without the cutting.** Looking up for every pixel whether the wall is broken off there, and being able to throw it
  away, cost about 16 % facing the factory. `uncut()` finds the triangles nothing is cut from; they get their own mesh (12 more draw calls). It repeats
  the rules of `clip()` and `CUT`: change them together.
- **Smooth edges in a picture of our own** (`edges.js`), not the canvas's. Once High or Ultra has lowered its resolution they use 2 samples, not 4.
  Its texture must be `RGBA8`, or the samples cannot be merged (GL error 1282, black screen).

Same walk with bots, resolution held, old and new in turn (old, new, new, old), fps:

| | old | new |
|---|---|---|
| High, full resolution (4 samples) | 22.6, 26.3 | 23.8, 25.3 |
| High, resolution 0.85 (2 samples) | 26.2, 25.3 | 29.3, 33.7 |
| High, resolution 0.7 (2 samples) | 27.6, 29.7 | 32.7, 37.7 |
| Medium | 26.8, 28.7 | 27.3, 25.8 |
| port, High 0.85 (one run each) | 45.2 | 45.4 |

Map only on Medium (`bench.mjs`): facing the factory 11 and 13 % less time a frame, other views the same. So the gain is on High once it has
stepped down, as it does on this laptop; **Medium did not gain on the walk, and the factory is still well short of 45 fps.** What is left when there are almost no pixels
is 15 to 29 ms, half of it sending some 340 draw calls. The props are the largest part of that: 120 calls and half
of the 1.3 million triangles from the south spawn. (Measured since: making them lighter is not worth it, see below.)

### Drawn after the ground (2026-12-28)

The plan was to make the props lighter. Measured first, at the game's full resolution on Medium: container doors, road barriers and drums left out
altogether save 0 to 1 ms, a tenth of their triangles likewise. Triangles and draw calls are not what this card waits for; pixels are (22 of 35 ms).

What did cost: the concrete of the metro's stairwells, one mesh, 2 to 5 ms in nearly every view of the yard, though next to none of it is seen from there.
It lies below the street, was drawn before the ground, shaded all the way, and then painted over. Now whatever lies mostly below the street is drawn after
the ground (`below()` in `perf.js`), so the card throws it away unshaded. Drawing a frame again over its own finished depth takes as long as the first
time: nothing is shaded in vain any more in the seven places looked at. Only while the eye is above the stairwell's walls (`above`): from inside a
stairwell the ground is what must wait, or it costs 1 to 3 ms.

- One page held still, old and new order in turn, ms saved: south spawn 5.3 of 33, yard east 2.0 of 26, yard west 4.2 of 34, factory front and metro none.
  Beside a stairwell 6 to 10 of 32 to 40; inside one no difference. High the same (4.7, 2.1, 3.6), measured there without edge smoothing.
- The same picture: at some 20 places, 12 of them on High too, no value differs beyond what the metro's flickering light changes by itself, but for one pixel
  at a stairwell's edge.
- Walk with bots, resolution held, old, new, new, old: Medium 31.7, 39.8, 41.5, 32.3 fps; again, new, old, old, new: 44.8, 37.2, 32.7, 40.3. High at 0.7, four runs each: 31 to 41 old, 33 to 45 new, the same on
  average: other programs were using the card, and nothing can be said from it.
  `bench_match.mjs` (`PARTS=play`, Medium, one run of the new code only, 1440x810): 52, 58 and 50 fps, no shader built during the match.
- A mesh that reaches below the street should be a mesh of its own, not joined to one above it, for this to work.

### Adding a map (2026-12-24)

The list of maps is `shared/maps.js`. The server plays each room on one map; a page shows one map for its whole life
(`public/js/maps.js`, address `/?map=<id>`). Another map is another page load, so nothing of the old one stays in memory or on the card.

A new map needs:

1. `shared/<id>.js`: `MAP_BOXES`, `MAP_HALF`, `SPAWNS` { A, B, FFA }, `PLATFORM` (the height nobody falls below; 0 if nothing lies under
   the street), and if useful `BOTS`: `closed` (areas bots keep out of), `side` (where the enemy's end begins), `tunnel` (a way below).
2. `public/js/<id>World.js`: `buildWorld`, `menuView`, `hides`, and `dressFighter` if the map has light of its own. What each must do is
   written at the top of `public/js/maps.js`. Its modules may not import `maps.js` or `effects.js` (they would wait for each other for ever).
3. One line in `MAPS` (`shared/maps.js`) and one in `LOOKS` (`public/js/maps.js`), with `open: false` until it is ready.
4. `public/images/maps/<id>.webp`, 640x230, its picture on the card in the lobby.
5. Surfaces for shots: `node tools/bake_shots.mjs <id>`, a `shots` loader and a line in `COARSE` (`shared/maps.js`). Without them `boxes` stop the shots.

- A closed map is played only by a server started with `FIRELINE_TEST_MAPS=1`. The lobby shows a card for each open map.
- `harbor` (Harbor Yard, the game's first draft in plain boxes, 150 m, no metro) is closed. It is there to try this out: `/?map=harbor`.
- A room code or link of a room on another map takes the page there, and into the room.
- Parties (`server/parties.js`): a member is a seat, which outlives its connection. When the page goes to another map the seat, its name and the
  lead wait 60 s, after a reload, a login or any other closed connection 20 s; the page takes it back with a key it keeps in `sessionStorage`. So who closes the
  game stays in the party ("Loading…") for 20 s, and if it was the leader, nobody can press Play that long.
  The leader chooses the map: friends' pages follow, those in a match once they leave it. If the leader presses Play while a friend's page is still
  on its way, the friend goes into that match, on the same team if there is room, on arriving. Check: `node tools/check_party.mjs` (25 s, no browser).
  Not covered: a line that dies without the server noticing (the seat then counts as taken, and the page starts without a party); a login
  inside a party was not tried; 20 s may be short for a reload over a slow line.
- Still made for the factory alone: the tools in `tools/mapv2/`, and the sun's direction for the gun in hand (`SUN` in `gun_finish.js`).
- The factory came out the same: bots' grid, 300 paths, 2000 shots and 60 walks equal to the last digit; loading takes as long as before.

### The mission Iron Commander (2026-12-31, asked for by the user; real look the same day)

One player goes in alone to kill a commander. Plan: `docs/iron-commander-plan.md`. Open to everybody, under Missions in the menu
(`/?map=deadfront`).

- **Map** `shared/deadfront.js`: 200 x 120 m, its boxes (what is solid); how it looks: below. `PLACES` in it says where everything of the
  mission is (radio room, alarm, the commander's three places with his guards, patrols, posts, sniper, exit). Doors are two grid squares wide for the bots.
- **Rules** `server/mission.js`: `MissionRoom` is a match room (`room.js`) with its own spawning, bots' minds and course (`step`). Message
  `{ t: 'mission', map, hard }` starts one, for one player only. Stages: radio -> commander -> out. `LEVELS` holds what Normal and Hard differ in.
- **At most nine enemies** are in the world (`MOST`), so that no more than ten fighters are ever drawn; 19 exist, 28 with the help that comes. The nearest are there, calm ones
  far away and out of sight are taken out and keep their health and place.
- **What they notice** (`sight`, `noise`): a guard sees 45 m, a crouching player at 16 m; the sniper 85 and 30 m. Seen in full it takes half a second
  close by, some seconds far off, so one can run from cover to cover. `?` he comes to look, `!` he fights and tells those within 22 m.
  A shot is heard 32 m (pistol) to 90 m (sniper rifle) away, running steps 11 m, crouching ones not at all.
- **Page** `public/js/mission.js`: the order (`order()`: target, map, how hard; opened by the lobby's button), what to do, marker, marks over heads, lives, last
  screen; it tells the helicopter when to come (`world.helicopter.call`) and plays the sounds (`startWar`, `warAround` in `audio.js`, all synthesized:
  wind, far guns, the alarm for 24 s, rotor, radio). `main.js` only hands it messages, the key E and each frame.
- **Check** `node tools/check_mission.mjs` (2 s, a clock of its own): places, all stages for all three places, every way to win and lose, what they
  notice. Somebody crouching along the north who never looks out for patrols gets to the map unseen about 10 times of 24, running never.

**Stars, reward, menu**

- What a player has done is `{ iron: { stars, hard, best } }`; each star counts once, whichever run brought it (`addMissions` in `server/accounts.js`). An
  account keeps it in `data/users.json`. A guest's page keeps it (`localStorage fl_proof`), signed with the server's `secret` from the same file: a page cannot
  write itself a win. It is handed over when he makes an account or logs in. If `users.json` is lost, guests' stars are no longer believed.
- Reward skins: `REWARDS` in `shared/skins.js` (skin -> mission). The server asks `validSkin(fighter, skin, missions)` wherever a page names a skin; the page
  shows one not earned yet with a dashed edge, a click leads to Missions.
- `mission: 'iron'` in `shared/maps.js`: the map is no choice under Play, and `quick` and `create` refuse it. The Missions view is `.v-missions` and
  `renderMissions` in `main.js`; from another map's page the button goes to the mission's page and the order opens there by itself (`fl_order`).
- Checks: `check_mission.mjs` (what a win keeps), `check_bad.mjs` (`rewards`: forged proofs, the skin, the account taking over).

**The look of Dead Front** (picture: `docs/iron-commander/look.jpg`). Buildings and machines are built in code onto the boxes. What grows, trees, heaps, sandbags and the sky are made in Blender (2027-01-01, the user: the map looked like a cartoon); nothing downloaded, its photos are the factory's.

- `deadfrontWorld.js`: smoky sky (it moves with the player: the map is longer than the camera sees), light, props. `deadfront_build.js`: houses, church,
  bunker, walls, shed, sandbags, trench, furniture, the bank of earth and what lies beyond. `deadfront_ground.js`: mud, street, slabs, shell holes, heaps,
  grass. `war_machines.js`: tanks, trucks, helicopter. `pieces.js`: building tools shared with the port (`Pieces`, `sower`, `far`).
- **From Blender**: `tools/blender/build_deadfront.py` (Blender 4.5, no texture kit) makes `public/models/deadfront/nature.glb` (bushes, reeds, turf, broken trees, heaps
  of rubble and earth with their own shade in the colours, two sandbags) and pictures that `tools/deadfront_pictures.py` turns into `foliage.webp` (twigs and grass modelled
  leaf by leaf, then photographed) and `overcast.webp` (the sky). `<blender> -b --factory-startup -P tools/blender/build_deadfront.py -- <work_dir>`, then `python -I tools/deadfront_pictures.py <work_dir>`.
  Materials and places: `public/js/deadfront_nature.js`. Heaps are made for one size of box and stretched to each; big lumps stop a shot, single bricks do not.
- **Places to hide**: `BUSHES` in `shared/deadfront.js`, 151 bushes and reeds beside the quiet ways, the patrols and the posts. They are the one thing in the play area that is taller
  than 0.5 m without a box, because they do hide: who crouches in one or behind one is not seen (`inTheBushes`; `smokeBlocks` of `MissionRoom`, so it counts for noticing and for
  fighting). Not from nearer than 3.5 m, not standing, and not for 3 s after a shot (`SHOWS`). They stop neither steps nor bullets, and `bake_shots` leaves them out. They are drawn on
  every graphics level and at every distance; who sits in one looks out, because its twigs thin out round the camera. The page says "Crouch to hide", "Hidden" or "Your shot gave you away".
- `dayMap(..., true)` (`daylight.js`): an overcast sky, so shade and puddles are grey and not blue.
- The lobby's picture `images/lobby/deadfront.webp`: 1920x1080, Ultra, fov 46, from x -63, y 1.6, z 9.5, yaw -1.15, pitch -0.035.
- Frame time of the new look, Medium, old and new one after the other on the same busy computer (middle of three, ms): field 35 old, 31 new; street 26 and 31; base 16 and 18; north
  side 34 and 34. The runs differ by up to 19 ms among themselves, so no difference can be told; the numbers below are from a quiet computer and the old look. Low, High and Ultra were not compared.
- The map tells the look where walls, doors and windows are (`HOUSES`). What is drawn fills its box; nothing without a box stands above 0.5 m, except the bushes.
  The roofs are drawn sloped over stepped boxes (`gable`); for shots the drawn triangles count, as on the other maps.
- The sniper's stand has no ladder and its braces begin above people's heads: nobody climbs it, and what is drawn lower would have to be solid.
- The helicopter is never solid. It flies by the seconds that are left, hovers over the pad and comes down only at the very end; if the commander dies it turns away.
- The commander wears `iron` (`shared/skins.js`), the skin a player earns; his gold shoulder boards are his alone: `rankBoards` in `characterModels.js`, laid
  on the cloth by rays (called in `main.js` for ids that begin with `mc`).
- After a change of the boxes: `node tools/bake_map_light.mjs deadfront`. After a change of boxes or look: `node tools/bake_shots.mjs deadfront`, then
  `node tools/check_shots.mjs deadfront` (both with `FIRELINE_TEST_MAPS=1`): 0.4 % of shots end in the air. The order's pictures: `node tools/order_pictures.mjs`.
- Frame time (Intel UHD 620, 1920x1080 page, five enemies there, no limit of 60, the game's own resolution control on), field / street / base in ms: Low 18 / 15 / 12,
  Medium 16 / 15 / 12, High 15 / 16 / 15, Ultra 19 / 18 / 15; one frame in twenty takes 25 to 58. Loading 34 s with nothing kept by the browser, the port 28 s.

### Abandoned Port, the second map (open since 2026-12-24)

`shared/port.js`, `public/js/portWorld.js`; `/?map=port`. Stages: 1. plain boxes to try the
routes (agreed 2026-12-24); 2. the big things in their real shape (done); 3. wear and damage: mud, weeds, rubble, wreckage (done); 4. frame rate (done); 5. party fix
(see above) and opening it (done).

- 96 m, everything mirrored (z and -z), so both teams have the same way. Four routes, west to east: warehouse, container yard with the
  fallen crane in the middle, quay (the long line), the hold of a wreck aground on the quay. East of the fence is the sea.
- Raised places, for people only (bots stay on the ground): the wreck's deck by a gangway, the warehouse's storage deck and the blue
  containers over crates. All can be shot at from below.
- `node tools/check_map.mjs port` after every change of the boxes: spawns free and connected, no pockets for bots, equal ways, no view from
  spawn to spawn, how much of a team one place can see, nobody gets out, two matches of bots. It takes any map's id.
- Bash syntax above; in PowerShell on another port: `$env:FIRELINE_TEST_MAPS=1; $env:PORT=3177; npm start`.
- The look: `portWorld.js` (sky, light, ground, props on their boxes), `port_build.js` (warehouse, wreck, crane, quay, racks, what stands beyond the
  walls: built in code onto the boxes, no Blender), `port_wear.js` (one shader for old steel, sheet iron and concrete; the sea), `port_shape.js`
  (sheets missing from the warehouse roof). What looks closed is solid, what looks open is open, but for the holes in the warehouse roof: grenades and shots
  still stop there. Trim sticks out of its box by up to 0.25 m (columns, the jib's wheels), mostly by a few cm.
- Wear: `port_decay.js`. `footMap()` is a picture of how near things stand and where rain comes through the roof; `groundLayers({ foot })` lays mud, grit
  and puddles by it. `debris(P)`: fallen roof sheets, boards, torn plates, ropes. `scatter(root)`: holes, oil, rubble, weeds (real blades, no
  picture), tags and creepers. Nothing of it is solid or above 0.5 m; stones and weeds shrink to nothing over the last 12 m before 38 and 42 m and are left out beyond (`far()`).
  Holes and oil come from `ground_marks.js`, shared with the factory's `decay.js`.
- Light: `public/models/port/daylight.png`, made by `node tools/bake_map_light.mjs port`: run it after a change of the boxes or of the roof.
- Shared with the factory: `prop_kit.js` (loading and placing prop models), `dayMap()` in `daylight.js`, `joints: false` in `groundLayers`.
- Pictures used are the factory's (ground photos copied out of `ground.glb` into `public/models/port/`); nothing new was downloaded.
- Frame time (2026-12-24), real page with bots at 1440x900, Intel UHD 620, no limit of 60, average over the places in ms, port / factory: Low 14 / 22,
  Medium 17 / 23, High 24 / 29, Ultra 30 / 33. Single places differ by 10 ms from run to run, so this says that the port is not slower, no more. The work below
  shows on Medium only when each frame is waited for; on High and Ultra no difference to before could be measured.
  No shader is built after Play.
- The long frames of 100 to 500 ms had two causes: pictures packed on the graphics card when the player died ("Memory for pictures"; frames over 60 ms
  at the first death on Medium: port 18 to 22 before, 0 after, two loads; factory 25 and 2, one load each), and the bench itself when it lifts the limit of 60 (see "A match with bots").
  Left with the limit on: Medium 0 or 1 frame over 60 ms in 4 to 5 s, High 4 to 7 (worst 108 ms), Ultra 1 to 4 once its resolution has settled; its first
  5 s after Play were slow (35 frames over 60 ms, one run). On High also while
  the camera only glides: "Long frames on High".
- What a frame goes to on Medium (things switched off in turn, each frame waited for): weeds 8 of 31 ms, ground 5.7, containers 4.3. So weeds share the
  corners of their blades, lie in squares of 16 m, and every other blade shrinks away between 13 and 24 m (`early`, `THIN` in `port_decay.js`): 3.8 ms.
  Heavy props are grouped per 24 m (`finishProps(g, { cell: 24 })`; the factory keeps them single). The map alone, each frame waited for, old and new
  in turn, two loads each, six places: 24.7 to 20.9 ms on average, less at every place; draw calls 243 to 318 before, 214 to 253 after.
- Still simple: the panes of the warehouse windows are flat; the hold's floor has no mud of its own.
- `public/js/plain_map.js`: how plain maps are drawn (harbor): a drawn texture per box type, sky, sun, light on the gun in hand.

### Where players come back (2026-12-24)

`server/spawns.js`, the same for every map (what it weighs is written at its top). Until the first kill of a match everyone starts at home
(`SPAWNS`), and the two teams change ends from match to match; afterwards the place follows the fight, out of sight of every enemy.

- The factory's own faults: its FFA spawn (-11, 23), in a pocket bots could not leave, is now (-1, 23). Its south row has the shorter way
  to most of the ground (52 m on average, the north row 75 m), and `check_map.mjs factory` still calls that BAD: it lies in the walls, which
  were not changed. Changing ends shares it out.
- Bots that had fought in the station stayed in the parked train for the rest of their lives; they now leave by its nearer door
  (`BOTS.tunnel.train`).
- Ten bots, a clock of its own, old and new rules, factory (about 10 matches each; bots, not people):

| | TDM old | TDM new | FFA old | FFA new |
|---|---|---|---|---|
| an enemy sees the newcomer | 7.8 % | 1.2 % | 64.7 % | 4.1 % |
| dead within 3 s | 1.8 % | 1.5 % | 11.1 % | 3.7 % |
| dead within 5 s | 5.6 % | 5.3 % | 24.7 % | 10.8 % |
| first hit given or taken after (median) | 12.9 s | 8.3 s | 2.7 s | 6.6 s |

- One choice costs the server about 3 ms, 9 ms at most in 99 of 100.

### Changing the graphics level (2026-12-24)

`chooseLevel()` in `main.js`, `buildLevel()` in `public/js/next_level.js`. High and Ultra need about 150 shaders of their own. They were built
in the one frame that first showed them. Now they are built three at a time while the match goes on with the old level; the
menu counts in percent, and the level changes once all are there. Another choice meanwhile stops it.

First time in a match, from Medium (Intel UHD 620, headless Chrome, a browser profile that had only seen Medium; one run each):

| | before | after |
|---|---|---|
| High | stood still 81 s, then 13 s | longest frame 0.45 s (at the change), High shown after 63 s |
| Ultra | stood still 102 s, then 4 s and 3 s | longest frame 0.18 s, Ultra shown after 63 s |

- A level seen before (this visit) comes at once, 0.1 to 0.2 s. Low and Medium share their shaders.
- `buildLevel` gives each material on screen its old shader back after building the new one, and counts the lights on a stand-in
  for the scene; otherwise the running match would look up all its shaders again each time.
- Every shader depends on the number of lights in its scene, also those that use none (`post.js` brings its own scene along).
- New things that appear only during a match (a gun, a tag, something thrown) belong in `everybody()` in `main.js`: loading and level
  changes both take their list from there. Forgotten ones cost 0.1 to 1 s when first seen.
- The sun's shadows are drawn anew only if their size changes.

### How other fighters move (2026-12-24)

`public/js/others_motion.js` (where they are), `legs()` and `lean()` in `characterModels.js` (how they stand), `server/room.js`.
- Time: every message carries the server's `ts` (when the tick was due) and each player's own time (`at`), so uneven timers and
  lines no longer show. Others are shown `DELAY` 0.12 s late, on a curve through the points. `INTERP_DELAY` in the server is the same number.
- Shots: the client sends the moment that was on its screen (`seen`), the server judges by it, within what the ping allows.
- Nothing may smooth the shown x and z afterwards: the server would look for them elsewhere.
- Legs: four clips; in between the hips turn up to 60 degrees and the back turns the same back. Steps follow the ground's speed.
- The chest is held on the target while running; looking up and down bends arms, back and head. Standing, the feet step after a turn.
- A new clip in a direction needs its real `Hips.position` way: `stride` is read from it; `GRIP` is the part of it the standing foot
  covers. Measure it with the lowest point of the feet only: low swinging feet (crouch) spoil an average.
- A tick that fails must not stop the room (`next()` in `server/room.js`). Before the game goes online: `seen` and the ping come
  from the player, so the look back in time needs a fixed upper limit.

| | before | after |
|---|---|---|
| Standing foot sliding, run: straight / diagonal (median) | 1.6 to 2.5 / 4.5 to 4.7 m/s | 0.7 to 1.2 / 0.7 to 0.9 m/s |
| The same, crouched | 1.2 / 2.3 m/s | 0.1 to 0.4 / 0.1 to 0.4 m/s |
| A player's shown against judged place (median, 95 %) | not measured | 0.5 / 1.4 cm |
| Gun swaying while running back | 13 degrees each way | 3 |
| Shown against judged place of a running bot (median) | 30 to 36 cm | 0 cm |
| A player at a steady 6.2 m/s over an uneven line (10 to 40 ms), shown as (p5 to p95) | 3.1 to 9.2 m/s | 6.0 to 6.7 m/s |
| Work per frame for nine fighters in view | 1.1 ms | 2.0 to 2.4 ms |

### The run, and boots on the ground (2026-12-29)

- `anim_run.glb` (straight ahead) is now made by `node tools/make_run.mjs`: worked out, not recorded, no Blender needed. The old clip ran in a squat with
  2.39 m per pair of steps; the new one is upright and goes 3.2 m, so the legs turn slower (2.0 pairs a second at 6.2 m/s instead of about 2.9). Change the numbers on
  top of the tool, run it, look. The other directions, crouching and jumping are still the recorded clips.
- The game used to throw away the hips' height with their way. So runners hung 6 to 8 cm above the ground and crouched fighters some 25 cm.
  The height is now kept (`clip.hips` in `characterModels.js`), as a share of each skeleton's own.
- `BOOTS`: how far each fighter is lifted so that its boots stand on the ground (3.5 to 9 cm; about 5 of it is the hips being lower in the standing clip,
  the rest the outfit's own soles). A new outfit needs its number: the lowest corner of the standing fighter must be at 0.
- All directions share one moment of the step (`c.phase`): the right foot is down at the start of every clip. A new clip must do the same, or feet
  swap in the air at each change of direction.
- Measured on Sarge: the standing foot goes back at 6.1 m/s when running at 6.2, 4.0 at 4, 2.7 at 3. Lowest corner of all five: standing 0 to 0.7 cm,
  running -2.4 to -0.7, crouched -2.5 to 1.3. Running backwards still bends the knees more than the run ahead.

### The head where shots hit it (2026-12-29, asked for by the user)

- Shots: a crouched fighter's boxes now end at 1.40 m (`crouchTop` 1.36 in `shared/weapons.js`, plus 0.04), not 1.19. `crouchHeight` 1.15, what one fits below, is as before.
- A crouched player looks and shoots from 1.18 m (`crouchEye`), not 1.0: as far below the top of the head as standing. Of 129 places behind cover 0.98 to 1.15 m
  high on both maps, one now sees an enemy 8 m away over it in 86, before in 2. No place on either map has a ceiling between 1.15 and 1.4 m (it would cut the view).
- Bots look for a crouched player at 0.8 m, and now also at the eye, and then aim at the head (`headOnly` in `server/room.js`): who shoots over cover can be shot at.
- Drawn: the four crouched walks held the head at 1.5 to 1.66 m. `node tools/hips.mjs` lowered their hips by 0.24 m, feet unmoved; now 1.27 to 1.43 m.
- Drawn: behind a rifle the head is right of the middle and ahead of it. `MIDDLE` in `characterModels.js` moves the whole fighter so that the head is in the middle.
- Head box and outfit belong together: after a change of posture, clip or outfit measure again how much of the drawn head is inside.

| Share of the drawn head inside the boxes (five fighters) | before | after |
|---|---|---|
| Crouched, still | 17 to 63 % | 99 to 100 % |
| Crouched, walking | 0 % | 84 to 100 % |
| Standing | 59 to 87 % | 97 to 100 % (firing 96 to 99) |
| Running ahead | 23 to 50 % | 100 % |
| Running back or sideways | not measured | 83 to 100 % |

("After" is as measured on 2026-12-30, with the upright posture below.)

### Fighters stand upright (2026-12-30, asked for by the user)

The straightening of 2026-12-29 (`TALL`) dealt only with neck and upper back, forward and back. Measured in the recorded standing clip: the upper back hung 22
degrees over to the gun's side, the head 35 to 44 degrees, the hips stood beside the feet, the knees were bent (thighs 29 degrees forward).

- `TALL` has two more numbers: how far back and head are turned upright sideways. While firing or reloading half of it, those clips hang over less.
  The arms make up for it (`ARMS`), so the gun points about where it did (up -1 to 5 degrees, before 8 to 9).
- The last two turn the small of the back over the hips, standing only: recorded it leans back 6 to 9 degrees, now 1 to 4 ahead.
- `node tools/hips.mjs` (was `lower_crouch.mjs`) also works on `anim_idle.glb`: hips up to 0.972 m and above the middle of the feet, legs worked out anew.
- `SIZE`: upright, helmets reached 1.98 m, above the shot box's 1.84. Each fighter is a little smaller or bigger (0.94 to 1.02) so that all end at 1.84 or 1.85.
- `MIDDLE` measured again; running back or to a side has its own (`aside`).
- Left as recorded: the lean ahead while running, and the bent knees running back or sideways.

### Dark corners on Ultra (2026-12-30, asked for by the user)

Close to containers, crates and barriers their edges went black, on Ultra only: `post.js` darkens corners (contact shading), and it reached 1.1 m far and all the way to
black. Now 0.6 m, a corner keeps at least half its light, and what lies in full sun is darkened a third less. The other levels never had it.
Also: the floors of the open containers were blue ribbed sheet whatever the container's colour, now rusty steel plate (`catwalk` in `world.js`); the factory's
pallets and planks had blue and purple blotches from the model's picture, now weathered wood (`wood` in `factory_v2.js`).

### What fell off the buildings (2026-12-30, asked for by the user)

`fallen_walls.js`: 33 heaps of broken concrete and dust at the feet of the factory's buildings and the hall, with bricks, lumps, slabs with bent bars and planks on them.
Drawn only: no collision, nothing above 0.46 m. A heap needs tall solid wall behind its whole length and open ground before it, so none lies in a door or on
the metro's stairs. One mesh of heaps and one of pieces for each 32 m of ground, about 124,000 triangles in all.
After a change here: `node tools/bake_shots.mjs factory` (shots meet the pieces too).
Cost: not known yet. Shown and hidden in turn at four places on Medium the frame stayed at 33 or 17 ms, but that is the screen's own beat and hides small costs; the match
with bots could not be compared (laptop on its battery, at half its usual frame rate; the old version's run crashed). To do on mains power: `bench_match.mjs` and `OLD=356e42c`.

### Gloves, and guns in the player's skin (2026-12-22)

The pistol already wore the camo of the player's main gun. Gloves did too, and one patch of camo covers a whole hand: white,
blue or bright green gloves. They now have one dark, dull colour for each skin (`GLOVES` in `public/js/skins.js`), Night's are
black; bare fingers keep their skin colour. The arms and guns in the skins the player has chosen are built and drawn once in the
menu (`readyArms()` in `main.js`; again when a skin is chosen). The menu did build plain ones before, but stored them under a
name the match never looked up, so every gun was built again on first being taken in hand. Check: `SKIN=night PARTS=hands` lists
what is ready, and nothing in it may say "(not drawn)". Longest frame on taking the Night pistol in hand: 106 to 142 ms before
(3 runs), 39 to 79 ms after (3 runs); bots make this figure jump about, runs with the plain pistol ready gave 82 and 110 ms.
`bench_match.mjs`: `PARTS=skins SKINS=night,tiger HOLDS=smg LOOK=<folder>` pictures them, `SKIN=night PARTS=switching` times
taking each gun, `PICK=0 PARTS=hands` chooses a skin and presses Play that many ms later.

### Fighters hold the pistol with both hands (2026-12-22)

The animations are made for rifles. With the pistol the left hand stayed 20 cm off the gun and the barrel pointed 37 to 59 degrees
to the right. `public/js/pistol_hold.js` now turns both arms after the animation: palms on the gun, turned like the hands of its
first-person pack, barrel straight ahead, a small kick on a shot; while reloading the left hand leaves it, and in death it stays
in the right hand. The outfits' hands were one stiff piece; `public/js/fingers.js` gives each two joints across the four fingers.
(The other guns' hands close too since 2026-12-23: "The fighters and the player's own arms".)
Crouched and walking, the head bends to where the gun is, so the gun is held up to 14 cm lower there. A rifle taken after the pistol
is held exactly as before. Cost 0.12 ms for each fighter holding a pistol; match frame rate the same.
`GUN=pistol STATE='{"crouch":true}' PARTS=hold LOOK=<folder>` in `bench_match.mjs` pictures all five in plain light and prints how far the left
palm is from its grip, where the barrel points, and where head and gun are. Look at the pictures: the numbers say nothing about the grip.

## Phases

0. Baseline ✔
1. Data bridge: export `MAP_BOXES` to JSON for Blender, build validator for visual vs collision bounds ✔
2. Ground PBR, roads and markings; perimeter brick wall with pilasters, gate, wire ✔
3. Outer city ring from the modular kit (replaces the canvas backdrop) ✔
4. Yard props: containers, trucks, wrecks, barriers, crates, drums, bins ✔ (crates and wrecks pending, see above)
5. Hall rebuilt (shell; interior kept) ✔
6. Factory exterior: model kept, battle-worn in its shaders (interior and collision unchanged) ✔
7. Metro entrances; unified lighting and materials ✔ (see below)
8. Performance pass, full checks, switch default (`?map=v1` kept for a week). The default was switched early,
   on 2026-12-19, at the user's request: no flag showed v2, `?map=v1` the old map (deleted on 2026-12-21). Performance pass ✔ (see above)

### Phase 4 follow-up: the tankers as battlefield wrecks (user request)

The two fuel tankers and their cabs (`?map=v2` only) now look burnt out instead of new:

(The look was redone later: "The cars and trucks" above. What follows is the shape, which is unchanged except for the wheels.)

- Barrel: rust texture (`public/models/props/tanker_rust.jpg` and `tanker_burnt.jpg`, crops of Poly Haven's Metal Trash Can rust map, CC0), random dents, the front quarter crushed, a jagged hole blown open on the upper side with the metal peeled outward and a charred inside, burn darkening by vertex colour. Front end cap caved in.
- Walkway half gone (the front piece hangs off the side), rails bent, a manhole lid blown off, the red stripe faded and only on the rear half, a locker door torn open, lower ladder rungs missing, rear bumper bent.
- Wheels: tyres flat, or gone with the rim on the ground and rubber scraps beside it. Torn plates on the ground under the nose.
- Cabs (`wreckedCab`, now in `vehicles_v2.js`): paint replaced by rust, lights dead, the front pushed in by up to 0.55 m with the hood sagging.

Everything stays inside the trailer and cab collision boxes. Shots: `16-tanker`, `17-tanker-front`, `18-tanker-top`.

## Real containers, crates and light (2027-01-01)

User request: everything still looked like a cartoon; no yellow; fighters seemed to hang in the air; an interface like the big shooters'.

- **Containers.** The old model's folds were painted on, its rust was large orange blotches and it carried a real firm's sign. Now `container_20.glb` and `container_40.glb`
  (`blender -b --factory-startup -P tools/blender/build_containers.py`): folds 36 mm deep, 22 to six metres, doors with bars, corner castings. `tools/container_wear.py` draws where
  rust broke through (bends, rails, scrapes) and where rain took it down. One box is one container now, not two halves. Solid ones are single-sided: with both sides in the
  shadow map the folds threw moire on themselves. The colour `orange` is a weathered grey. Firms on them do not exist.
- **Crates** board by board (`build_crates.py`, `crate_wood.py`), **heaps** of soil, concrete and brick (`build_spoil.py`) instead of the brown cones.
- **Upside-down signs** of the factory model ("KEEP CLEAR"): `rightWayUp` in `district.js`. **Dashes on the platform**: `softJoints`, the black slab seen between the tiles.
- **Tone**: a film curve for every level, tired colours, cool shade and warm sun, a hazy sky.
- **Fighters in the air**: two causes. The shadow's bias was 10 cm, so every shadow began beside the boots (now 2 cm); and kneeling, the hind foot hung 3 to 9 cm up
  (`SINK`, measured per fighter). Sliding has a pose of its own.
- **Jump out of a slide**: a Space or Shift pressed up to 0.16 s too early still counts (`EARLY` in `main.js`).
- After this, `bake_shots` was run for all three maps, and the lobby's pictures were taken again: factory x 10.5, z 38.6, yaw 1.42; port x -4, z 34, yaw 1.14 (Ultra, y 1.15, fov and pitch as in `lobby`).

## Faces, the long brick wall, no yellow (2027-01-01)

- **Skin** (`liveSkin`, `SKIN_BUMPS`, `SKIN_LIGHT` in `cloth.js`; camo skins use them too): blood in patches, freckles, smeared dirt, pores close by, a little red where it turns from the sun, sweat.
  Only where the picture is skin-coloured, so Sarge's visor and Breach's goggles get some of it.
- **The wall round the factory** (`raiseWall` in `outskirts_v2.js`): the photo is mixed with itself shifted, joints grey instead of white, soot, runs under the coping, damp at the foot.
- **Yellow** (the user does not want it): hazard stripes, road paint and the hall's jambs are worn white and black, the port's crane cab grey-green, the machine gun's box olive (`gun_finish.js`).

## Clouds, smoke and rooms (2027-01-01)

User request: every building right, clouds that move, smoke that comes out of the mission's buildings, everything as real as the big shooters; and a critic who takes every result for a
first draft. The critic is an agent (`.claude/agents/game-critic.md` beside the repo): it looks at a frozen copy with its own pictures and reports the worst that is left. What it found is what was done:

- **Clouds** (`clouds.js`): ray-marched through a block of noise into a picture of the whole sky, one of 96 tiles a frame; the dome fades from the last finished picture to the next. 0.3 to 0.4 ms a frame on an
  RX 5700 XT. Looks: `fair` (factory, port), `front` (Dead Front). `sky.jpg` and `overcast.webp` are no longer loaded.
- **Smoke and flames** (`smoke.js`): one draw call each, every puff knows from the clock where it is. Two houses, the church and a truck burn, and five fires far off. The fire in the house without a roof stands on a heap with a box of its own.
- **Dead Front's rooms**: furniture from Blender, walls between rooms, rubble under the roof's holes, ceilings open where the roof is, the church open to its rafters, the bunker with beams, a duct and lamps that throw
  pools of light (in the shaders). Its boxes changed: 167, then 175 coarse ones.
- **Rust** starts at seams and edges and runs down (`wear`), with the containers' wear picture; sheet iron has folds (`ribs`). The factory hall is folded sheet now, without stone craters.
- **Factory**: broken walls show raw brick from behind and break off in courses; the tower at x -14..-6, z 9..19 is cut at 11.4 m; a plinth at the foot of the brick; lamps and sun shafts in the hall.
- The gables of Dead Front faced inwards: one saw the inner skin in the outer one's shade.

## The black picture at the start of a match (2027-01-01)

On the Intel UHD 620 Dead Front lost its picture some seconds after the start (WebGL "context lost"; in Windows' log LiveKernelEvent 141), in most runs. Timing every draw showed why: `begin()` in `clouds.js`
painted the first sky, 3584 x 1344, in one draw of 3.2 s, and Windows takes the card away after about two. Now the first two skies are 1024 x 384 and painted in 96 tiles each, with a `gl.flush()` between;
the full size comes with the next picture, over the first seconds. Longest draw of that start since: 82 ms, no loss in the runs after it. **Never draw anything in one go that takes a weak card over half a second.**
Still open: one full-size tile takes that card about 75 ms (median of 21, nearest the horizon) on High. That is its frame rate; on an RX 5700 XT it was 0.3 to 0.4 ms.

## Boots on the ground, and guns that sound like guns (2027-01-01)

User request: nobody may hang in the air, and every gun has to sound like the real one.

- **The boots were on the ground** (measured on the drawn corners: 3 to 17 mm over it, Commander, bodyguards and all five kinds). Three things made them look lifted:
  - **Jumps for nothing** (`botThink` in `server/room.js`): who made less than 0.6 m in 1.5 s jumped, also when only stepping to and fro in a fight. Now only after more than 10 ticks against something (`ai.held`).
    Mission, three fights of a minute: 51 jumps before, 7 now. Matches of bots as before: same way walked, same longest time on one spot.
  - **The shadow began beside the boots** (`live_shadows.js`): it was pushed from the sun by the slope, more the wider the map. Now the sides away from the sun are drawn, with no push.
  - **Nothing dark under the boots**: `foot_shade.js`, a soft shade under each foot and the body, one mesh for everybody, up to 45 m; none in a jump. Also in the metro and the rooms, where the sun makes no shadow.
- **Guns** (`playShot` in `audio.js`, `public/audio/guns/`, 400 KB): recordings of real ones from "The Free Firearm Sound Library" (CC0). Carbine AR-15, SMG Carl Gustav M45, pistol Walther PPQ, shotguns Benelli Nova and
  Charles Daly, sniper Tikka T3 (.30-06). The library has no machine gun: the LMG is an AK-47 with more weight. Before, one rifle shot of 0.4 s served the SMG, the carbine and the LMG, and was gone after 50 ms.
  - 2 to 4 shots of each, never the same twice running; from 10 m on more and more of the recording from further off, later by the way the sound has to go; a shot cuts into the tail of the same shooter's last one, so bursts do not pile up.
  - Made by `tools/make_guns.py` (the library is not in the repo). Reloads and the bolt are the older recordings.
