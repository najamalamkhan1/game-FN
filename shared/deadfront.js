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
