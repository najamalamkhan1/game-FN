// Every map of the game. Server and page read this list; README, "Adding a map", says what a new one needs.
//
// A map's own file (load) gives MAP_BOXES, MAP_HALF, SPAWNS { A, B, FFA } and PLATFORM, the height nobody can fall below: the
// street, or the floor of what lies under it. BOTS (optional) are hints for the bots, see server/nav.js and server/room.js.
// How it looks is a matter of the page alone: public/js/maps.js.
// shots (optional): the drawn surfaces that stop a shot (surface.js), made by tools/bake_shots.mjs; without them the boxes that stop a player do.
// mission (optional): it is played as this mission only, alone (server/mission.js), and chosen under Missions.
// open: players may choose it. A closed one is for trying out: only a server started with FIRELINE_TEST_MAPS=1 plays it.
import { surface } from './surface.js';
export const MAPS = {
  factory: { name: 'Abandoned Factory', open: true, load: () => import('./map.js'), shots: () => import('./shots/factory.js') },
  port: { name: 'Abandoned Port', open: true, load: () => import('./port.js'), shots: () => import('./shots/port.js') }, // README, "Abandoned Port"
  deadfront: { name: 'Dead Front', open: true, mission: 'iron', load: () => import('./deadfront.js'), shots: () => import('./shots/deadfront.js') }, // played as a mission only (server/mission.js)
  harbor: { name: 'Harbor Yard', open: false, load: () => import('./harbor.js') }, // the first draft of 2026, plain boxes: for tests
};
export const FIRST_MAP = 'factory';
export const isMap = (id) => typeof id === 'string' && Object.hasOwn(MAPS, id);

// boxes that what is drawn does not fill: a shot meets what is drawn instead. sumOf: shots made from other boxes than today's are not used
export const COARSE = (b) => /^(proxy|truck|mound|rubble|gable|wreck|barrier|bin|crate|shelf|fence|fallen|cont_|boundary|drum|furn)/.test(b[6]);
export const sumOf = (boxes) => boxes.reduce((s, b) => { for (let i = 0; i < 6; i++) s = (s * 31 + Math.round(b[i] * 100)) | 0; return s; }, boxes.length);

const loaded = new Map();
export function loadMap(id) {
  if (!loaded.has(id)) loaded.set(id, Promise.all([MAPS[id].load(), MAPS[id].shots?.().catch(() => null)]).then(([m, fine]) => {
    if (!Number.isFinite(m.PLATFORM) || !(m.MAP_HALF > 0) || !m.MAP_BOXES?.length || !['A', 'B', 'FFA'].every((k) => m.SPAWNS?.[k]?.length)) throw new Error(`map ${id}: PLATFORM, MAP_HALF, MAP_BOXES or SPAWNS missing`);
    const boxes = m.MAP_BOXES; let shots = boxes;
    if (fine?.SURFACE && fine.OF === sumOf(boxes)) { shots = boxes.filter((b) => !COARSE(b)); shots.surface = surface(fine.SURFACE); }
    else if (MAPS[id].shots) console.warn(`map ${id}: its boxes have changed, shots use the coarse ones: node tools/bake_shots.mjs ${id}`);
    shots.floor = boxes.floor = m.PLATFORM; // it goes wherever the boxes go: physics.js reads it there
    return { id, name: MAPS[id].name, mission: MAPS[id].mission, boxes, shots, half: m.MAP_HALF, places: m.PLACES, floor: m.PLATFORM, spawns: m.SPAWNS, bots: m.BOTS || {} };
  }));
  return loaded.get(id);
}
