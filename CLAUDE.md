# FIRELINE: notes for Claude (and every developer)

Browser multiplayer FPS. Server: Node + Express + `ws` (`npm install`, `npm start`, then http://localhost:3000).
Client: Three.js r170 in `public/js`. Shared map, weapons and physics in `shared/`.

## The new map (map v2) is behind a URL flag

The realistic rebuild of the map is in the repo but is NOT the default yet. To see it, open the game with
`?map=v2`:

- http://localhost:3000/?map=v2

Without the flag you get the old map (v1). When a developer pulls and asks "where is the new map", tell them
this first. The flag is read in `public/js/district.js` (`MAP_V2`).

## Rules for map v2 work

- Never change collision or spawns in `shared/map.js` (`MAP_BOXES`, 753 boxes). Map v2 is visual only;
  server and client share that file. Every v2 piece sits on the same boxes.
- Keep v2 code behind `MAP_V2` (`if (MAP_V2) ...`), so `?map=v1` (no flag) still shows the old map.
- Nothing decorative standing in the play area may be taller than 0.5 m (it would look like cover that
  is not there). The validator checks the built pieces.
- Plan, phases, checks, FPS numbers and screenshots: `docs/map-v2/README.md`. Read it before changing
  anything for map v2.

## Where map v2 lives

| What | Where |
|---|---|
| Built models and decal textures (load at runtime) | `public/models/mapv2/` |
| Ground, wall, city and hall loaders; metro and factory tweaks | `public/js/district.js` |
| Battle damage: broken concrete, oil, soot, cracks, rubble, fallen drums | `public/js/decay.js` |
| Abandoned metro: rust, graffiti, broken steps, cracks, weeds, creepers | `public/js/metro_decay.js` |
| Blender build scripts (Blender 4.5, headless) | `tools/blender/build_mapv2_*.py` |
| Build pipeline, validator, decal generator, headless screenshots | `tools/mapv2/` |

The built `.glb` and `.png` files are committed, so playing map v2 needs nothing but `npm install`.
Rebuilding them (`bash tools/mapv2/build.sh ...`) needs Blender 4.5 and the Poly Haven texture kit, which is
NOT in the repo (CC0 textures, downloaded from polyhaven.com); see `docs/map-v2/README.md`.

## Checking a change

- Headless screenshots: `node tools/mapv2/shots.mjs <label> map=v2` writes `docs/map-v2/shots/<label>/`.
- Look at the result in the real game with `?map=v2`, and check the browser console for errors.

## Git

Two developers push to this repo. Commit locally; the human pushes. Never force-push.
