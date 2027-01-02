# FIRELINE: notes for Claude (and every developer)

Browser multiplayer FPS. Two maps: Abandoned Factory and Abandoned Port, and a mission for one on Dead Front. Server: Node + Express + `ws` (`npm install`, `npm start`, then http://localhost:3000).
Client: Three.js r170 in `public/js`. Shared maps, weapons and physics in `shared/`.

## Maps

List of maps: `shared/maps.js`; how to add one: README, "Adding a map". Players choose between the Abandoned Factory (map v2, `/`) and the
Abandoned Port (`/?map=port`; README, "Abandoned Port"; after a change of its boxes `node tools/check_map.mjs port`,
`node tools/bake_map_light.mjs port` and `node tools/bake_shots.mjs port`). `harbor` is a closed test map (`FIRELINE_TEST_MAPS=1 npm start`, then `/?map=harbor`), plain boxes on purpose.
The mission "Iron Commander" (one player against bots; under Missions in the menu, `/?map=deadfront`): map `shared/deadfront.js`,
rules and enemies `server/mission.js`, page `public/js/mission.js`; after a change of any of them: `node tools/check_mission.mjs` (2 s).
Its look: `deadfrontWorld.js`, `deadfront_build.js`, `deadfront_ground.js`, `deadfront_nature.js`, `war_machines.js` in `public/js/`, shapes and leaves from Blender (`tools/blender/build_deadfront.py`, no kit needed); after a change of boxes or look, with `FIRELINE_TEST_MAPS=1`:
`node tools/bake_map_light.mjs deadfront` (boxes only), `node tools/bake_shots.mjs deadfront`, `node tools/check_shots.mjs deadfront`, `node tools/order_pictures.mjs`. README, "The mission Iron Commander"; plan: `docs/iron-commander-plan.md`.
Parties across maps and reloads: `server/parties.js`; after a change there or in `server/index.js`: `node tools/check_party.mjs`.
Prop models for any map: `public/js/prop_kit.js`; the port's mud, weeds and rubble: `public/js/port_decay.js`; tools for building in code: `public/js/pieces.js`.
Code every map shares (physics, rooms, bots, `main.js`, `effects.js`) never imports `shared/map.js`: that file is the factory's own.
The factory's old look (`?map=v1`, the `MAP_V2` flag) was deleted on 2026-12-21 at the user's request; it is in git history
before that date. When a developer pulls and asks where the old map went, tell them that.

## Rules for map v2 work

- Visual work never changes collision or spawns in `shared/map.js` (`MAP_BOXES`, 1439 boxes); server and client
  share that file. Change collision only when the user asks for a gameplay change (as for the climbing crates on
  2026-12-21, walls and lying drums on 2026-12-29), then record it: `node tools/mapv2/fingerprint.mjs --write`, and restart the server.
- Shots stop at the drawn surfaces, baked in `shared/shots/<map>.js`, read by `shared/surface.js` (README, "Shots stop at what is drawn"). After a change of collision, props or their fitting, on any map:
  `node tools/bake_shots.mjs factory|port`, then `node tools/check_shots.mjs factory|port`.
- Nothing decorative standing in the play area may be taller than 0.5 m (it would look like cover that
  is not there). The validator checks the built pieces. The one exception, asked for by the user: the bushes of Dead Front (`BUSHES` in `shared/deadfront.js`),
  which really hide who crouches in them from the mission's enemies.
- Plan, phases, checks, FPS numbers and screenshots: `docs/map-v2/README.md`. Read it before changing
  anything for map v2.

## Where map v2 lives

| What | Where |
|---|---|
| List of maps; which one this page shows; what the factory gives the game (README, "Adding a map") | `shared/maps.js`, `public/js/maps.js`, `public/js/factoryWorld.js` |
| Built models and decal textures (load at runtime) | `public/models/mapv2/` |
| Ground, wall, city and hall loaders; metro and factory tweaks | `public/js/district.js` |
| Battle damage: broken concrete, oil, soot, cracks, rubble, fallen drums | `public/js/decay.js`, `ground_marks.js` (holes, oil; the port's too) |
| Rubble at the feet of the buildings: heaps, bricks, slabs, planks (README, "What fell off the buildings") | `public/js/fallen_walls.js` |
| Abandoned metro: rust, graffiti, broken steps, cracks, weeds, creepers | `public/js/metro_decay.js` |
| Light in the metro: daylight from the mouths, emergency lamps, the tube, fighters down there | `public/js/station_light.js` |
| Factory outside: clip, concrete photo, soot, scorch, impacts, burnt windows (shaders) | `public/js/factory_v2.js` |
| Taller perimeter wall (drawn only), city ring damage: collapsed tops, soot, burnt windows | `public/js/outskirts_v2.js` |
| Frame rate: cheap materials, noise from a texture, draw order, metro lid, graphics levels (Low/Medium/High/Ultra) | `public/js/perf.js`, `public/js/noise_tex.js` |
| Smooth edges on every level (README, "The factory's walls, and smooth edges") | `public/js/edges.js` |
| Changing the graphics level in a match: its shaders are built beforehand (README, "Changing the graphics level") | `public/js/next_level.js`, `chooseLevel` in `main.js` |
| What is not sent to the card because it cannot be seen (a mesh that moves: README, "What is not drawn") | `public/js/unseen.js` |
| Pictures packed on the graphics card, a quarter of the memory (README, "Memory for pictures") | `public/js/small_tex.js` |
| The page keeps the models' pictures as small files, not unpacked (same README section) | `public/js/picture_files.js` |
| How others move: time and place, legs, looking up and down, upright posture (`TALL`, `SIZE`, and `node tools/hips.mjs` for the standing legs) (README, "How other fighters move", "Fighters stand upright") | `others_motion.js`, `characterModels.js` in `public/js/`, `server/room.js` |
| The run straight ahead (made by `node tools/make_run.mjs`), boots on the ground (`BOOTS`) (README, "The run, and boots on the ground") | `public/models/characters/anim_run.glb`, `characterModels.js` |
| Head drawn where shots hit it: `MIDDLE`, crouched walks (`node tools/hips.mjs`), `crouchTop`, `crouchEye` (README, "The head where shots hit it") | `characterModels.js`, `shared/weapons.js`, `hitboxes` in `shared/physics.js` |
| Fighters: seen is the outfit `hf_*.glb`; `models/characters/` holds only bones for the movements (`tools/mapv2/bones_only.mjs`) | `characterModels.js`, `retarget.js` in `public/js/` |
| Carrying a long gun (lobby, running): across the chest, elbows out, chest and eyes ahead (`CARRY`, `holdLong`; `square`); both shoulders level in every pose (`shoulders`). Firing brings it back up within 0.1 s | `pistol_hold.js`, `characterModels.js` in `public/js/` |
| The second fighter with a gun: Ranger, assault rifle like Sarge (`SECOND`, `fighterFor`, `camoFor`). On the line his id stands where a camo's would (`sk`), he has no camos, his outfit no `worn_*.bin` (leave him out of `bake_people.mjs`); his bones are Dash's with the lengths of his own body (`models/characters/ranger.glb`) | `shared/weapons.js`, `shared/skins.js`, `ownFighter` and `lookFor` in `main.js`, `LESS`, `RISE` in `characterModels.js` |
| Where players and bots come back into a match, every map (README, "Where players come back") | `server/spawns.js` |
| Loading: what waits for the lobby's fighter, what is painted before Play unlocks (order: `mapReady` in `main.js`; README, "Loading") | `public/js/later.js` |
| What the page downloads: files sent packed, a broken download asked for again, photos as WebP (README, "Over the internet") | `server/files.js`, `public/js/again.js`, `tools/mapv2/webp_photos.mjs` |
| Interface (new on 2026-12-29): one stylesheet in `rem` (1rem = a 108th of the window's height), colours at its top (near-black and white since 2027-01-01). On the left always *our* team in blue, on the right the enemy in red, as the armbands; the line between them is the front (`showScore`) | `public/index.html`, `public/style.css`, menu/HUD/end in `main.js` |
| The lobby: the party stands in a picture taken in the game (`images/lobby/<map>.webp`), its camera and places are `lobby` in the map's World file. Retake the picture when that corner of the map changes | `public/js/menuShowcase.js`, `factoryWorld.js`, `portWorld.js` |
| The logo's film while the page loads, once per visit (`?nointro=1` leaves it out) | `public/js/intro.js`, `public/video/` |
| Which fighter friends see in the lobby (`look`) | `server/parties.js` |
| Stars of missions, kept for accounts and (signed) for guests; reward skins (README, "The mission Iron Commander"); after a change: `node tools/check_bad.mjs` | `server/accounts.js`, `REWARDS` in `shared/skins.js`, `renderMissions` in `main.js` |
| Containers, timber crates, spoil heaps: made in Blender, no downloads (README, "Real containers, crates and light") | `tools/blender/build_containers.py`, `build_crates.py`, `build_spoil.py`, `tools/container_wear.py`, `crate_wood.py`; put on by `prop_kit.js`, `containerPaint` in `daylight.js`, `dirtPiles` in `decay.js` |
| The picture's tone (film curve, hazy sky): `CustomToneMapping` and `hazySky` at the top of the file | `public/js/daylight.js` |
| The sky of every map: clouds with a body that drift (README, "Clouds, smoke and rooms"); never painted in one go, a weak card loses the picture ("The black picture at the start of a match") | `public/js/clouds.js` |
| Smoke and flames of fires, worked out on the graphics card | `public/js/smoke.js`, placed in `beyond()` of `deadfront_build.js` |
| Rust, folded sheet iron, old paint for any map: `wear`, `ribs`, `painted` | `public/js/port_wear.js` |
| The factory hall inside: lamps, sun shafts, floor; lamps of a room for everything in it: `roomLight` in `daylight.js` | `public/js/hall_inside.js` |
| Rooms of Dead Front: furniture and walls between rooms (boxes too: `FURNITURE`, `PARTITIONS` in `shared/deadfront.js`), then `check_mission` and `bake_shots deadfront` | `tools/blender/build_furniture.py`, `furnish`, `rooms`, `lampLit` in `deadfront_build.js` |
| The small map at the top left | `public/js/minimap.js` |
| Kneeling and sliding fighters' legs (`kneel`, `SINK`) | `public/js/characterModels.js` |
| Shots, impacts, explosions, wound effect, fighters' shadows, Ultra's finishing | `particles.js`, `effects.js`, `hurt.js`, `live_shadows.js`, `foot_shade.js` (soft shade under the boots), `post.js` in `public/js/` |
| Daylight on walls and ground, container paint, window reflections; its light map (rerun `tools/mapv2/bake_light.mjs` after a collision change) | `public/js/daylight.js`, `public/models/mapv2/daylight.png` |
| Relief of the factory's bricks (made by `tools/mapv2/bake_relief.mjs`); of concrete: `relief` in `photo_tex.js` | `public/models/mapv2/relief/` |
| The factory's tankers, truck, saloon cars, forklifts; the lacquer, chrome and glass of everything on wheels (Dead Front's trucks and tanks too) | `public/js/vehicles_v2.js`, `public/js/enamel.js`; the car: `tools/blender/build_car.py`; then `bake_shots factory` |
| What a shot does besides its mark: glass that breaks, a tanker that burns, splashes (each page works it out from the server's shots, nobody is hurt by it) | `public/js/breakables.js`, where water stands: `public/js/puddles.js` |
| The logo's film and its sound: browsers allow none before the first click, which then starts it (again) with sound | `public/js/intro.js` |
| The sights on the guns and their marks (not the sniper's telescope) | `tools/blender/build_optics.py`, `public/js/optics.js` (where each sits, how close the eye comes) |
| How fighters hold their guns: hands baked from the first-person packs (`bakeHand` in `fpsArms.js`), worn by `wearHands`, arms turned to them by `holdLong` (`pistol_hold.js`); how bodies lean, breathe, run (`lean`) | `public/js/characterModels.js`; afterwards the heads must still be in the box for shots (`hitboxes` in `shared/physics.js`) |
| Guns: worn steel, dust (maps made by `tools/mapv2/bake_guns.mjs`), the light on the gun in hand | `public/js/gun_finish.js`, `public/models/fps/finish/` |
| Sounds: guns are recordings of real ones, several shots each and one from afar (README, "Boots on the ground, and guns that sound like guns") | `public/js/audio.js`, `public/audio/guns/`, made by `tools/make_guns.py` |
| Armbands: blue on friends, red on enemies | `public/js/armband.js` |
| Fighters' clothes: dust, grime, folds, skin (rerun `tools/mapv2/bake_people.mjs` after an outfit .glb changes); the player's own sleeves and gloves | `cloth.js`, `arms_finish.js` in `public/js/`, `public/models/local/worn_*.bin` |
| How others see guns held (pistol, and the left hand on long guns); finger joints of the outfits' hands | `pistol_hold.js`, `fingers.js` in `public/js/` |
| Blender build scripts (Blender 4.5, headless) | `tools/blender/build_mapv2_*.py` |
| Build pipeline, validator, decal generator, headless screenshots | `tools/mapv2/` |

The built `.glb` and `.png` files are committed, so playing map v2 needs nothing but `npm install`.
Rebuilding them (`bash tools/mapv2/build.sh ...`) needs Blender 4.5 and the Poly Haven texture kit, which is
NOT in the repo (CC0 textures, downloaded from polyhaven.com); see `docs/map-v2/README.md`.

## Checking a change

- Headless screenshots: `node tools/mapv2/shots.mjs <label>` writes `docs/map-v2/shots/<label>/`.
- Frame time and old/new pictures: `OLD=<commit> node tools/mapv2/bench.mjs` (README, "Frame rate").
- Match with bots, freezes, shaders built too late: `node tools/mapv2/bench_match.mjs` (README, "A match with bots").
- After a change of shots, ping or messages (`server/room.js`): `node tools/check_line.mjs` (shots over good and bad lines, 10 s).
- After a change of what players may do or send (`server/`, `shared/physics.js`, `shared/weapons.js`): `node tools/check_bad.mjs` (broken messages, cheats, floods, match rules, accounts; honest players must not be put back; 30 s).
- After a change of collision, factory, hall or metro stairs: `node tools/mapv2/check_unseen.mjs` (nothing visible may be left out).
- After a change of bots, the course of a match or who meets whom (`server/room.js`, `server/index.js`): `node tools/check_match.mjs` (45 s). The rules, the user's own: alone you play with bots; friends who come as a team never meet bots (the match waits for another team); the next match begins only when the players press Play again. A match that is decided shows Victory or Defeat for 5.5 s (`OUTCOME` in `main.js`) before the results.
- `npm test` runs `check_match`, `check_bad`, `check_line`, `check_party`, `check_mission`, `check_map port`, and `metro-test` and `test-district` (ways through the factory's metro and streets), one after the other (2 min).
- After a change of props or of how they are fitted to their boxes: `node tools/check_gaps.mjs factory` and `port` (air between a player and what is drawn; prints a table, no pass or fail).
- Look at the result in the real game, and check the browser console for errors.

## Git

Two developers push to this repo. Commit locally; the human pushes. Never force-push.
