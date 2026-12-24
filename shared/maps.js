// Every map of the game. Server and page read this list; README, "Adding a map", says what a new one needs.
//
// A map's own file (load) gives MAP_BOXES, MAP_HALF, SPAWNS { A, B, FFA } and PLATFORM, the height nobody can fall below: the
// street, or the floor of what lies under it. BOTS (optional) are hints for the bots, see server/nav.js and server/room.js.
// How it looks is a matter of the page alone: public/js/maps.js.
// open: players may choose it. A closed one is for trying out: only a server started with FIRELINE_TEST_MAPS=1 plays it.
export const MAPS = {
  factory: { name: 'Abandoned Factory', open: true, load: () => import('./map.js') },
  port: { name: 'Abandoned Port', open: false, load: () => import('./port.js') }, // being built: README, "Abandoned Port"
  harbor: { name: 'Harbor Yard', open: false, load: () => import('./harbor.js') }, // the first draft of 2026, plain boxes: for tests
};
export const FIRST_MAP = 'factory';
export const isMap = (id) => typeof id === 'string' && Object.hasOwn(MAPS, id);

const loaded = new Map();
export function loadMap(id) {
  if (!loaded.has(id)) loaded.set(id, MAPS[id].load().then((m) => {
    if (!Number.isFinite(m.PLATFORM) || !(m.MAP_HALF > 0) || !m.MAP_BOXES?.length || !['A', 'B', 'FFA'].every((k) => m.SPAWNS?.[k]?.length)) throw new Error(`map ${id}: PLATFORM, MAP_HALF, MAP_BOXES or SPAWNS missing`);
    m.MAP_BOXES.floor = m.PLATFORM; // it goes wherever the boxes go: physics.js reads it there
    return { id, name: MAPS[id].name, boxes: m.MAP_BOXES, half: m.MAP_HALF, floor: m.PLATFORM, spawns: m.SPAWNS, bots: m.BOTS || {} };
  }));
  return loaded.get(id);
}
