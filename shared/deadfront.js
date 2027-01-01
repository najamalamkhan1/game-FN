// Dead Front, the map of the mission "Iron Commander" (docs/iron-commander-plan.md): what is solid. How it looks: public/js/deadfrontWorld.js.
// Boxes: [x0, y0, z0, x1, y1, z1, type], metres, street = 0. The strip is 200 x 120 m; the player comes from the west (x = -95):
// open field (-88..-42), village (-42..24), wall with three ways through (x = 26), base with the bunker (28..76), helipad (78..97).
// The places the mission uses are in PLACES, below. Bots walk at street level: every place but the sniper's stand is there.
export const MAP_HALF = 100, PLATFORM = 0, WIDE = 60; // WIDE: half the strip's width (z)
export const MAP_BOXES = [];
const add = (x0, z0, x1, z1, h, type, y = 0) => MAP_BOXES.push([x0, y, z0, x1, y + h, z1, type]);
const at = (x, z, w, d, h, type, y) => add(x - w / 2, z - d / 2, x + w / 2, z + d / 2, h, type, y); // by its middle
// a pitched roof in four steps, over the ceiling, where nobody comes: for shots until the drawn roof takes their place (surface.js), and for who sees whom.
// Its ridge runs along the longer side; roofRise: how high it stands over the ceiling
export const roofRise = (x0, z0, x1, z1) => Math.min(4.6, Math.min(x1 - x0, z1 - z0) * 0.32), ridgeAlongX = (x0, z0, x1, z1) => x1 - x0 > z1 - z0;
function gable(x0, z0, x1, z1, h) {
  const H = roofRise(x0, z0, x1, z1) / 4, alongX = ridgeAlongX(x0, z0, x1, z1), half = (alongX ? z1 - z0 : x1 - x0) / 2;
  return [0, 1, 2, 3].map((k) => { const d = half * (k + 0.5) / 4, s = alongX ? [x0, z0 + d, x1, z1 - d, H] : [x0 + d, z0, x1 - d, z1, H]; s.y = h + 0.3 + k * H; return s; });
}
export const HOUSES = []; // every room as it was asked for, for what is drawn: { box, h, type, doors, windows, roof }
// walls around a room; doors: [side n|s|w|e, where it begins, its width, its height] with a lintel above; windows the same with a sill of 1.05 m
function house(x0, z0, x1, z1, h, type, doors = [], windows = [], roof = type === 'bunker' ? 'bunker' : 'planks') {
  const T = 0.35;
  doors = doors.map(([s, p, w, t]) => (w < 2.9 ? [s, Math.round(p) - 0.5, 2, t] : [s, p, w, t])); // bots walk on a grid of 1 m: two metres from a half on let them through
  HOUSES.push({ box: [x0, z0, x1, z1], h, type, doors, windows, roof });
  for (const side of 'nswe') {
    const along = side === 'n' || side === 's', a = along ? x0 : z0 + T, b = along ? x1 : z1 - T;
    const wall = (p, q, y0, y1) => { if (q - p < 0.01 || y1 - y0 < 0.01) return; if (along) { const z = side === 'n' ? z0 : z1 - T; add(p, z, q, z + T, y1 - y0, type, y0); } else { const x = side === 'w' ? x0 : x1 - T; add(x, p, x + T, q, y1 - y0, type, y0); } };
    const holes = [...doors.map((d) => [...d, 0]), ...windows.map(([s, p, w]) => [s, p, w, 2.2, 1.05])].filter((d) => d[0] === side).sort((p, q) => p[1] - q[1]);
    let from = a;
    for (const [, p, w, top, sill] of holes) { wall(from, p, 0, h); wall(p, p + w, 0, sill); wall(p, p + w, top, h); from = p + w; }
    wall(from, b, 0, h);
  }
  if (roof) add(x0, z0, x1, z1, 0.3, roof, h);
  if (roof && /^house/.test(type)) for (const s of gable(x0, z0, x1, z1, h)) add(...s, 'gable', s.y);
}
const sand = (x, z, w, d, h = 1.12) => at(x, z, w, d, h, 'sand'), mound = (x, z, w, d, h = 1.1) => at(x, z, w, d, h, 'mound');
const tank = (x, z, turned) => { const [w, d] = turned ? [3.4, 6.6] : [6.6, 3.4]; at(x, z, w, d, 1.5, 'wreck'); at(x + (turned ? 0 : -0.5), z + (turned ? -0.5 : 0), 2.8, 2.6, 0.9, 'wreck', 1.5); };
const truck = (x, z, turned) => { const [w, d] = turned ? [2.5, 6.5] : [6.5, 2.5]; at(x, z, w, d, 2.7, 'truck'); };

// ---------- edges ----------
// a bank of earth round field and village, a wall round the base
for (const [a, b, t] of [[-100, 26.5, 'boundary_earth'], [26.5, 100, 'boundary']]) { add(a, -WIDE - 1, b, -WIDE, 6, t); add(a, WIDE, b, WIDE + 1, 6, t); }
add(-100, -WIDE, -99, WIDE, 6, 'boundary_earth'); add(99, -WIDE, 100, WIDE, 6, 'boundary');

// ---------- the start: the last own trench, sandbags with three ways out, high enough that the sniper does not see in ----------
for (const [z, d] of [[-9, 14], [9, 14], [-32, 20], [32, 20]]) sand(-88, z, 1, d, 2.3);
house(-97, -6, -91, 0, 2.7, 'planks', [['e', -4, 1.8, 2.2]]); at(-94, 9, 1.6, 1.6, 1.1, 'crate'); at(-95.6, 9.4, 1, 1, 0.9, 'crate');

// ---------- open field: cover every 8 to 12 m, more of it towards the edges (the quiet ways) than in the middle ----------
tank(-72, 3, 0); tank(-56, -14, 1); tank(-60, 30, 0); truck(-50, 9, 1); truck(-78, 45, 0);
for (const [x, z, w, d] of [[-80, -20, 5, 2.4], [-80, 20, 5, 2.4], [-69, -13, 4, 2.6], [-64, 14, 4, 2.4], [-52, 24, 2.6, 5], [-48, -3, 2.4, 4.5], [-73, 34, 5, 2.4], [-66, 50, 2.6, 5], [-52, 46, 5, 2.4],
  [-78, -44, 2.6, 5], [-70, -34, 5, 2.4], [-64, -50, 2.6, 5], [-58, -38, 5, 2.4], [-50, -52, 5, 2.4], [-49, -30, 2.4, 5]]) mound(x, z, w, d);
for (const [x, z] of [[-83, 4], [-64, -3], [-54, 2], [-45, 16], [-45, -18]]) sand(x, z, 0.9, 4);
for (const [a, b] of [[-84, -77], [-74, -66], [-63, -56], [-53, -45]]) add(a, -29, b, -28.5, 2.6, 'house_a'); // what is left of a farm's wall: north of it the sniper sees little

// ---------- village: seven houses one can walk into, a main street (z -4..4) and two lanes ----------
house(-40, -20, -29, -8, 3.2, 'house_a', [['w', -16, 1.6, 2.3], ['s', -34, 1.6, 2.3]], [['s', -38.6, 1.6], ['e', -15, 1.8]]);
house(-40, 8, -28, 19, 3.2, 'house_b', [['n', -36, 1.6, 2.3], ['e', 14, 1.6, 2.3]], [['w', 12, 1.8], ['n', -32, 1.8]]);
house(-23, 10, -11, 24, 3.2, 'house_a', [['n', -18, 1.6, 2.3], ['s', -15, 1.6, 2.3]], [['w', 15, 1.8], ['e', 14, 1.8]]);
house(-4, 9, 10, 21, 3.2, 'house_b', [['n', 1, 1.6, 2.3], ['s', 5, 1.6, 2.3]], [['n', 6, 1.8], ['e', 14, 1.8]]); at(1, 20.15, 2.2, 0.9, 0.8, 'table'); // the radio room: the map lies here; a guard in front, a back door
house(-38, 32, -24, 46, 3.2, 'house_b', [['e', 37, 1.6, 2.3], ['n', -34, 1.6, 2.3]], [['w', 38, 1.8], ['s', -32, 1.8]]);
house(-14, 34, 2, 47, 3.2, 'house_a', [['w', 39, 1.6, 2.3], ['n', -4, 1.6, 2.3]], [['e', 39, 1.8], ['n', -11, 1.8]], '');  // its roof is gone
house(-2, -21, 11, -9, 3.2, 'house_a', [['s', 3, 1.6, 2.3], ['w', -17, 1.6, 2.3]], [['s', 7.4, 1.8], ['e', -16, 1.8]]);
house(-25, -52, -5, -30, 7, 'house_b', [['s', -16.5, 3, 3.2], ['w', -36, 1.6, 2.3], ['e', -46, 1.6, 2.3]], [['w', -46, 1.8], ['e', -39, 1.8]]);  // the church
at(-15, -48.6, 3, 1.4, 1.1, 'crate'); for (const z of [-44, -40.5, -37]) for (const x of [-19.5, -10.5]) at(x, z, 5, 0.6, 0.9, 'planks');
at(-22, -27, 3, 3, 11, 'house_b');                              // its tower, beside it
at(-7, -26.5, 4, 1.2, 1.1, 'rubble'); at(-26, -2, 1.2, 3.4, 1.1, 'rubble'); at(-9, 2.8, 3.6, 1.2, 1.1, 'rubble'); at(6, -3, 1.2, 3, 1.1, 'rubble');
truck(-17, -13, 0); truck(15, 30, 1); at(-20, 29, 4, 1.2, 1.1, 'rubble'); at(8, 27, 1.2, 4, 1.1, 'rubble'); at(6, 52, 5, 1.2, 1.1, 'rubble');
house(8, -52, 20, -38, 3.2, 'house_b', [['w', -46, 1.6, 2.3], ['s', 13, 1.6, 2.3]], [['n', 13, 1.8], ['e', -46, 1.8]]);
at(2, -34, 4, 1.2, 1.1, 'rubble'); at(-32, -36, 1.2, 5, 1.1, 'rubble');

// ---------- what people left in the rooms: [kind, x, z, back to the n(orth) w(est) s(outh) e(ast)]; x, z: the middle of its back, at the wall.
// Clear of doors, windows, guards and the ways between them. Drawn by public/js/deadfront_build.js from furniture.glb (tools/blender/build_furniture.py)
export const SIZES = { table: [1.5, 0.8, 0.8], chair: [0.46, 0.5, 0.9], bed: [1.96, 0.9, 0.62], stove: [0.62, 0.6, 0.95], cupboard: [1.16, 0.5, 1.99], shelf: [1.2, 0.34, 1.8], dresser: [1.16, 0.5, 0.95], locker: [1.05, 0.5, 1.85], bunk: [2, 0.9, 1.7], radio: [1.24, 0.6, 1.66], desk: [1.6, 0.8, 0.9], filing: [0.5, 0.64, 1.35] };
export const FURNITURE = [
  ['bed', -38, -19.6, 'n'], ['cupboard', -35.4, -19.6, 'n'], ['stove', -30, -19.6, 'n'], ['table', -39.6, -10.4, 'w'], ['chair', -38.2, -10.1, 'e'], ['shelf', -29.4, -10.2, 'e'],
  ['bed', -38, 18.6, 's'], ['dresser', -35.2, 18.6, 's'], ['stove', -28.9, 18.6, 's'], ['table', -39.6, 15.6, 'w'], ['chair', -38.3, 15.3, 'e'], ['cupboard', -39.6, 9.4, 'w'],
  ['bed', -22.6, 21.6, 'w'], ['cupboard', -22.6, 18.8, 'w'], ['table', -11.4, 19.6, 'e'], ['chair', -12.8, 19.9, 'w'], ['stove', -11.4, 23, 'e'], ['dresser', -12.6, 10.4, 'n'],
  ['bunk', -3.6, 12, 'w'], ['bunk', -3.6, 14.6, 'w'], ['locker', -3.6, 17.4, 'w'], ['filing', 3.1, 20.6, 's'], ['radio', 9.6, 18.4, 'e'], ['desk', 9.6, 11.2, 'e'], ['chair', 8.2, 11.4, 'w'],
  ['bed', -36.4, 45.6, 's'], ['bed', -27.9, 45.6, 's'], ['cupboard', -25, 45.6, 's'], ['stove', -24.9, 32.4, 'n'], ['dresser', -28, 32.4, 'n'], ['table', -37.6, 42.4, 'w'], ['chair', -36.3, 42.1, 'e'], ['shelf', -37.6, 34.6, 'w'],
  ['bed', -11.6, 46.6, 's'], ['stove', 1, 46.6, 's'],
  ['bed', 0, -20.6, 'n'], ['cupboard', 3, -20.6, 'n'], ['bed', 6, -20.6, 'n'], ['stove', 10.2, -20.6, 'n'], ['table', 10.6, -11.6, 'e'], ['chair', 9.2, -11.3, 'w'], ['shelf', -1.6, -11.2, 'w'],
  ['cupboard', 9.5, -51.6, 'n'], ['bed', 16.9, -51.6, 'n'], ['stove', 19.2, -51.6, 'n'], ['table', 19.6, -40.6, 'e'], ['chair', 18.2, -40.9, 'w'], ['dresser', 8.4, -40.4, 'w'],
  ['table', -33.4, -13.8, 'n'], ['chair', -32.2, -13.2, 'e'], ['chair', -33.8, -12.2, 's'], ['table', -36.6, 12.4, 'n'], ['chair', -35.2, 12.8, 'e'], ['table', -15.8, 15, 'n'], ['chair', -14.4, 15.6, 'e'], ['chair', -16.4, 16.8, 's'],
  ['table', -30.4, 39.2, 'n'], ['chair', -29, 39.8, 'e'], ['chair', -31, 41, 's'], ['table', 1.4, -14.4, 'n'], ['chair', 2.8, -14, 'e'], ['table', 13.6, -47.6, 'n'], ['chair', 15, -47, 'e'], ['chair', 13, -45.8, 's'],
  ['table', 52.4, -14.4, 'n'], ['chair', 51.2, -13.8, 'w'], ['chair', 52.8, -12.6, 's'], ['chair', 53.8, -14, 'e'], ['chair', 61.4, -13.4, 'w'], ['chair', 63.4, -15.8, 'n'], ['chair', 65, -12.2, 's'],
  ['desk', 34.6, -11.2, 'e'], ['locker', 34.6, -14, 'e'], ['filing', 29.8, -15.6, 'n'],
  ['locker', 58, -19.4, 'e'], ['locker', 58, -18.3, 'e'], ['radio', 58, -4, 'e'], ['desk', 58, -10.4, 'e'], ['bunk', 49.6, 9.6, 's'], ['bunk', 52.3, 9.6, 's'], ['bunk', 55, 9.6, 's'], ['filing', 48.6, -21.6, 'n'],
  ['filing', 58.4, -20.6, 'w'], ['filing', 58.4, -20, 'w'], ['locker', 71.6, -20, 'e'], ['desk', 71.6, -8, 'e'], ['radio', 67.6, -21.6, 'n'], ['bed', 60.6, -5.5, 's'],
  ['bunk', 71.6, 6.4, 'e'], ['bunk', 71.6, 3, 'e'], ['table', 60.4, -4.9, 'n'], ['chair', 60.6, -3.4, 's'], ['shelf', 61, 9.6, 's'],
];
// walls between the rooms of the houses, half broken down: [x0, z0, x1, z1]
export const PARTITIONS = [[-39.65, -13.35, -36.2, -13.2], [-32.55, 15.4, -32.4, 18.65], [-22.65, 17.55, -19.2, 17.7], [-3.65, 16.2, -0.6, 16.35], [-33.5, 42.2, -33.35, 45.65], [4.2, -20.65, 4.35, -17.6], [16.4, -43, 19.65, -42.85]];
for (const [a, b, c, d] of PARTITIONS) add(a, b, c, d, 3.2, 'inner_wall');
at(-7.5, 41, 3.2, 1.5, 1, 'rubble'); // the fire in the house without a roof burns on this
for (const [kind, x, z, b] of FURNITURE) { const [w, d, h] = SIZES[kind], s = b === 'n' || b === 'w' ? 1 : -1, iron = /locker|bunk|radio|desk|filing|stove/.test(kind); if (kind === 'chair') continue; // (a chair one steps over)
  if (b === 'n' || b === 's') at(x, z + s * d / 2, w, d, h, iron ? 'furn_iron' : 'furn_wood'); else at(x + s * d / 2, z, d, w, h, iron ? 'furn_iron' : 'furn_wood'); }

// ---------- the sniper's stand at the edge of the village ----------
for (const [x, z] of [[-42.2, 24.8], [-39.8, 24.8], [-42.2, 27.2], [-39.8, 27.2]]) at(x, z, 0.3, 0.3, 5.4, 'pole');
at(-41, 26, 3, 3, 0.25, 'planks', 5.4); add(-42.5, 24.5, -42.35, 27.5, 0.75, 'planks', 5.65); add(-42.5, 24.5, -39.5, 24.65, 0.75, 'planks', 5.65); add(-42.5, 27.35, -39.5, 27.5, 0.75, 'planks', 5.65);

// ---------- the wall of the base: main gate, a breach in the north, a small gate in the south ----------
add(26, -WIDE, 27, -44, 4, 'concrete'); add(26, -40, 27, -4.5, 4, 'concrete'); add(26, 4.5, 27, 38, 4, 'concrete'); add(26, 41, 27, WIDE, 4, 'concrete');
sand(21, -6, 1, 4); sand(21, 6, 1, 4); at(17, 0, 0.6, 3.6, 1.12, 'barrier');
at(24.4, -38.6, 1.4, 2, 0.9, 'rubble'); at(28.6, -45, 1.6, 2, 0.9, 'rubble');

// ---------- the base ----------
house(29, -16, 35, -9, 3, 'bunker', [['s', 31, 1.6, 2.3]], [['w', -13.5, 1.8]]);                                            // the guard room: the alarm
// the bunker: three ways in, a hall, two rooms
house(48, -22, 72, 10, 3.6, 'bunker', [['w', -9, 3, 2.5], ['s', 64, 1.8, 2.3], ['n', 52, 1.8, 2.3], ['e', -14, 1.8, 2.3]], [['w', -16, 2], ['w', 3, 2]]);
add(58, -21.65, 58.35, -15, 3.6, 'bunker'); add(58, -12.5, 58.35, 0, 3.6, 'bunker'); add(58, 2.6, 58.35, 9.65, 3.6, 'bunker'); add(58.35, -5.4, 66, -5, 3.6, 'bunker'); add(68.6, -5.4, 71.65, -5, 3.6, 'bunker');
at(64, -14, 3.4, 1.6, 1.1, 'crate'); at(53, -3, 1.6, 1.6, 1.1, 'crate'); at(53, 5, 1, 1, 0.9, 'crate'); at(65, 3, 1.6, 1.6, 1.1, 'crate');
sand(44, -12, 1, 5); sand(44, 0, 1, 5); sand(52, -26, 5, 1); sand(64, 14, 5, 1); sand(76, -8, 1, 5);
tank(38, 4, 1); at(40, -26, 2.5, 6, 2.6, 'cont_green'); at(36, -36, 6, 2.5, 2.6, 'cont_blue'); at(56, -40, 6, 2.5, 2.6, 'cont_green'); at(68, -34, 2.5, 6, 2.6, 'cont_red'); at(50, -52, 1.6, 1.6, 1.1, 'crate'); at(76, -46, 4, 0.6, 1.12, 'barrier'); at(62, -50, 4, 0.6, 1.12, 'barrier');
// the vehicle yard in the south: an open shed and what stands around
add(40, 50, 66, 50.4, 4.4, 'warehouse'); add(40, 34, 40.4, 50, 4.4, 'warehouse'); add(65.6, 40, 66, 50, 4.4, 'warehouse'); add(40, 34, 66, 50.4, 0.3, 'roof', 4.4); for (const x of [48.6, 57.2]) at(x, 34.2, 0.4, 0.4, 4.4, 'pole');
truck(45, 43, 1); truck(61, 45, 1); at(53, 47.5, 3.4, 1.4, 1.1, 'crate'); truck(34, 26, 0); at(46, 24, 4, 0.6, 1.12, 'barrier'); at(58, 27, 2.5, 6, 2.6, 'cont_red'); at(34, 50, 1.6, 1.6, 1.1, 'crate'); at(72, 30, 4, 0.6, 1.12, 'barrier'); at(71, 45, 1.6, 1.6, 1.1, 'crate');

// ---------- helipad and the way out in the south-east ----------
sand(80, -18, 5, 1); sand(80, 6, 5, 1); at(94, -20, 2.5, 6, 2.6, 'cont_green'); at(82, 20, 4, 0.6, 1.12, 'barrier'); at(90, 30, 1.6, 1.6, 1.1, 'crate'); mound(84, 42, 5, 2.4); at(86, -40, 5, 1.2, 1.1, 'rubble');

// ---------- undergrowth: hides who crouches in it or behind it, stops neither steps nor bullets ----------
// [x, z, radius, kind]: bush (green or dry) or reeds. Along the quiet ways, beside the patrols' paths and near the guards; none on
// the street. Drawn by public/js/deadfront_nature.js; the only thing in the play area that is taller than 0.5 m and in no box.
const clump = (kind, x, z, ...more) => [[x, z, 1.35], ...more.map(([a, b, r = 1.25]) => [x + a, z + b, r])].map((b) => [...b, kind]);
export const BUSHES = [
  // the field: north, along the bank and the farm's wall
  ...clump('bush', -84, -34, [1.9, 1.1], [0.4, -2.1]), ...clump('reeds', -81.5, -50, [2, 0.6], [0.6, 2.1], [2.7, 2.6]), ...clump('bush', -73.5, -51, [1.8, -1.2]), ...clump('dry', -73, -39, [1.7, 1.4], [-1.6, 1.6]),
  ...clump('reeds', -65.5, -42.5, [2, 0.8], [0.2, 2.2]), ...clump('bush', -60, -46, [1.6, 1.8]), ...clump('dry', -53.5, -42, [-1.5, -1.7], [1.7, -0.9]), ...clump('bush', -56.5, -33, [2, 0.4]), ...clump('dry', -79, -26.8, [2.1, 0.3]), ...clump('bush', -66.5, -26.6, [2, -0.2]), ...clump('bush', -50, -26.5),
  // its middle and the south
  ...clump('dry', -83, -12, [1.4, 1.8]), ...clump('bush', -72.5, -7.5), ...clump('dry', -60.5, -7.5, [1.7, 1]), ...clump('bush', -66.5, 8.5, [1.8, -1]), ...clump('dry', -55.5, 14, [-1.2, 1.8]), ...clump('bush', -84, 12, [1.7, 1.3]),
  ...clump('reeds', -83.5, 30, [1.9, 1], [0.1, 2.2]), ...clump('bush', -73.5, 26, [1.9, 0.7]), ...clump('dry', -67.5, 38, [1.6, 1.4]), ...clump('bush', -72, 51.5, [-1.8, 0.8], [0.2, 2.1]), ...clump('reeds', -61, 54, [2, 0.2], [-0.4, -2.1]), ...clump('bush', -55.5, 38.5, [1.7, 1.2]), ...clump('dry', -50, 52, [1.9, 0.6]), ...clump('bush', -50, 32, [-1.5, -1.5]),
  // the village: gardens, behind the houses, the church yard
  ...clump('bush', -43, -29, [0.4, -2]), ...clump('dry', -43.2, -13, [-0.2, -2]), ...clump('bush', -43, 9, [0.2, 2]), ...clump('dry', -36, 22.5, [2.1, 0.5]), ...clump('bush', -41, 38, [-0.3, 2.1], [0.2, 4.2]), ...clump('reeds', -36, 52, [2, 0.8], [4, 0.2]), ...clump('bush', -20, 50, [1.9, 1]),
  ...clump('bush', -26, -15.5, [-0.6, -2]), ...clump('bush', -28.5, -26, [-1.8, 0.8]), ...clump('dry', -29.5, -45, [-0.8, 2.2], [0.4, -2.2]), ...clump('bush', -15, -55.2, [2.1, 0.3], [-2.1, 0.4]), ...clump('dry', -2, -45, [0.6, 2], [-0.4, -2.2]), ...clump('bush', -1.5, -28.5), ...clump('bush', -7.5, 13, [-0.2, 2.2]), ...clump('dry', -8, 27, [2, 0.7]), ...clump('bush', 12.6, 12, [0.3, 2.1]), ...clump('bush', 5.5, 38, [0.6, 2], [2.2, 1]), ...clump('dry', 14, 45, [1.6, 1.5]), ...clump('bush', 22, 34, [0.8, 2.1]),
  ...clump('bush', 14, -17, [0.4, 2]), ...clump('dry', 22.5, -15, [0.6, -2]), ...clump('bush', 22, -30, [0.8, -2.1]), ...clump('bush', 22.8, -54.6, [-2, 0.5]), ...clump('dry', 22.5, 17, [0.6, 2]),
  // the base: what has come up through the slabs, along its walls and behind what stands about
  ...clump('dry', 29.6, -36, [0.4, 2]), ...clump('bush', 31, -52, [2, 0.6], [0.2, -2]), ...clump('bush', 43, -46.5, [2, 0.3]), ...clump('dry', 44.6, -32), ...clump('bush', 58.5, -45.5, [2, -0.6]), ...clump('dry', 70, -53, [-2, 0.6]), ...clump('bush', 75.5, -39), ...clump('dry', 29.4, 13, [0.3, 2.1]), ...clump('bush', 30, 36, [0.2, 2.2]), ...clump('dry', 40, 22), ...clump('bush', 56, 20, [2, 0.8]), ...clump('bush', 68.6, 36, [0.8, 2]), ...clump('bush', 45, 55, [2, 0.8], [4.1, 0]), ...clump('dry', 62, 55.5, [2, -0.4]),
  ...clump('dry', 75, 17, [1.7, 1.2]), ...clump('bush', 79, 49, [2, 0.8], [0.4, 2.2]), ...clump('reeds', 89, 41, [1.9, 1], [0, 2.2]), ...clump('bush', 96, 36, [0.2, 2.1]), ...clump('dry', 96.5, 14, [-0.3, 2]), ...clump('bush', 83, -33, [2, 0.5]),
];
export const inBush = (x, z) => BUSHES.some((b) => (b[0] - x) ** 2 + (b[1] - z) ** 2 < (b[2] * 0.95) ** 2);
export const SHOWS = 3; // seconds a shot out of it gives its place away
export const BUSH_HIDES = 1.19; // metres: over the eyes of who crouches, under the shoulders of who stands
// does undergrowth stand between an eye (a) and a place on somebody (b)? From less than `near` one sees in
export function inTheBushes(ax, ay, az, bx, by, bz, near = 3.5) {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz; if (L < near * near) return false;
  return BUSHES.some(([x, z, r]) => { const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)), X = ax + dx * t - x, Z = az + dz * t - z, d = X * X + Z * Z; if (d > r * r) return false;
    const half = Math.sqrt((r * r - d) / L), y = (q) => ay + (by - ay) * Math.min(1, Math.max(0, q)); return Math.min(y(t - half), y(t + half)) < BUSH_HIDES; });
}

// [x, z] unless said otherwise. commander: where he may be, with his four guards; posts: who stands where at the beginning, and looks where (1.57: west, 0: north)
export const PLACES = {
  start: [-95, 4], radio: [1, 18.6], alarm: [32, -14.6], helipad: [88, -6], out: [93, 52],
  back: { field: [-95, 4], village: [-44, -45], base: [23, -50] },       // where a life begins, by how far the player had come
  sniper: [-41, 5.65, 26],
  commander: [
    { name: 'the bunker', at: [68, -12], guards: [[62, -18], [54, -10], [70, -2], [62, 6]] },
    { name: 'the church', at: [-15, -46.4], guards: [[-22.5, -34], [-7.5, -34], [-15, -28], [-28, -32]] },
    { name: 'the vehicle yard', at: [53, 44.5], guards: [[49, 38], [57, 38], [36, 40], [70, 38]] },
  ],
  patrols: [[[-45.5, -48], [-46, -24], [-74, -24], [-46, -24]], [[-46, 34], [-46, 4], [-62, 8], [-58, 40]], [[-24, 0], [13, 0], [14, 24], [-26, 26]], [[14.5, -24], [14.5, -34], [3, -31], [3, -25]]],
  posts: [[-26, 5, 1.57], [3, 6.4, 0], [23.5, -2, 1.57], [20, 26, 1.57], [31, -6, 1.57]],
  base: [[44, -5], [44, 18], [44, -30], [74, 4]],
  waves: [[95, -50], [95, 20], [40, -55], [30, 55], [-10, 55], [-95, -50]], // where help comes from: whichever is far and out of sight
};
const row = (x) => [-40, -30, -20, -12, -8, 5, 12, 20, 30, 40].map((z) => [x, z]);
export const SPAWNS = { A: row(-93), B: row(78).map(([x, z]) => [x, z === -20 ? -23 : z === 5 ? 9 : z]), FFA: [...row(-93).slice(0, 5), ...row(78).slice(5)] };
export const BOTS = { closed: [[-100, -100, 100, -WIDE], [-100, WIDE, 100, 100]] };
