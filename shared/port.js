// Abandoned Port: phase 1, plain boxes only, to try the routes. Boxes: [x0, y0, z0, x1, y1, z1, type], metres, street = 0.
// Team A starts at z < 0, team B at z > 0; everything is laid out for z > 0 and mirrored, so both have the same way.
// Four ways across, west to east: warehouse (x -47..-22), container yard (-22..18), quay (18..30), the wreck's hold (30..39.5).
// East of the fence at x = 40 is the sea.
export const MAP_HALF = 48, PLATFORM = 0;
export const MAP_BOXES = [];
const add = (x0, z0, x1, z1, h, type, y = 0) => MAP_BOXES.push([x0, y, z0, x1, y + h, z1, type]);
const both = (x0, z0, x1, z1, h, type, y) => { add(x0, z0, x1, z1, h, type, y); add(x0, -z1, x1, -z0, h, type, y); };
const at = (x, z, w, d, h, type, y) => both(x - w / 2, z - d / 2, x + w / 2, z + d / 2, h, type, y);   // by its middle, and its mirror image
const cont = (x, z, w, d, color, high = 1) => { for (let i = 0; i < high; i++) at(x, z, w, d, 2.6, color, i * 2.6); };

// ---------- edges ----------
both(-48, 47, 40.2, 48, 5, 'boundary');
add(-48, -47, -47, 47, 5, 'boundary');
add(40, -47, 40.2, 47, 3, 'fence');

// ---------- warehouse: two doors at each end, two to the yard ----------
const wallX = (z0, z1, x0, x1, doors) => { let x = x0; for (const [a, b, top] of [...doors, [x1, x1]]) { if (a > x) both(x, z0, a, z1, 8, 'warehouse'); if (b > a) both(a, z0, b, z1, 8 - top, 'warehouse', top); x = b; } };
wallX(22.6, 23, -47, -22, [[-42, -37, 4], [-28, -25, 2.8]]);
add(-22.4, -7, -22, 7, 8, 'warehouse'); both(-22.4, 11, -22, 22.6, 8, 'warehouse'); both(-22.4, 7, -22, 11, 5, 'warehouse', 3);
add(-48, -23, -47, 23, 3, 'warehouse', 5);   // on top of the edge wall, up to the roof
add(-47, -23, -22, 23, 0.3, 'roof', 8);
for (const x of [-36.6, -28.6]) { both(x, 11.5, x + 1.2, 18.5, 2.6, 'shelf'); both(x, 4, x + 1.2, 8, 2.6, 'shelf'); }
at(-32, 14, 2, 2, 1.75, 'crate'); at(-32, 12.4, 1, 1, 0.9, 'crate');
add(-33.5, -1, -31, 1, 1.75, 'crate'); add(-42.2, -0.6, -37.2, 0.6, 2.6, 'shelf'); // the shelf: no view in at one big door and out at the other
at(-23.3, 4.5, 1.6, 1.6, 1.1, 'crate'); at(-25, 16.5, 1.6, 3, 1.1, 'crate');
// the storage deck along the back wall, up over two crates at either end
add(-47, -9, -43.4, 9, 0.2, 'catwalk', 2.4); for (const z of [0, 8.7]) both(-43.7, z, -43.4, z + 0.3, 2.4, 'pole');
at(-45.2, 10, 1.6, 1.6, 1.75, 'crate'); at(-45.2, 11.4, 1, 1, 0.9, 'crate');

// ---------- container yard ----------
add(-6, -2.6, -0.5, 2.6, 5.5, 'crane');            // the fallen crane: its house,
add(-0.5, -0.9, 13, 0.9, 2.2, 'crane');            // the jib to the east,
add(-15, -0.6, -6, 0.6, 1.1, 'crane');             // a leg to the west, low enough to shoot over
cont(-14.5, 11, 2.5, 12, 'cont_red', 2);
cont(-5, 13.5, 6, 2.5, 'cont_blue');
{ const x = 5.5, z = 11, w = 2.6, d = 9; for (const s of [-1, 1]) at(x + s * (w / 2 - 0.07), z, 0.14, d, 2.6, 'cont_green'); at(x, z, w, d, 0.13, 'roof', 2.6); } // open at both ends
cont(14.5, 13, 2.5, 12, 'cont_orange', 2);
at(-3.6, 11.4, 1.6, 1.6, 1.75, 'crate'); at(-5, 11.7, 1, 1, 0.9, 'crate'); // up onto the blue one
at(-9.5, 5.5, 4, 0.6, 1.12, 'barrier'); at(9.5, 5, 4, 0.6, 1.12, 'barrier'); at(0.5, 7, 1.6, 1.6, 1.1, 'crate');
at(-19.5, 4, 1.6, 1.6, 1.75, 'crate'); at(-19, 19, 2.6, 1.5, 1.45, 'bin'); at(-9.8, 19.5, 4, 0.6, 1.12, 'barrier'); at(1, 20.5, 4, 0.6, 1.12, 'barrier');
for (const [x, z] of [[9.6, 20], [10.3, 20], [9.9, 20.7]]) at(x, z, 0.62, 0.62, 0.9, 'drum');

// ---------- in front of the spawns: nobody shoots from one spawn into the other ----------
cont(-32, 32, 12, 2.5, 'cont_blue'); cont(-13, 29.5, 12, 2.5, 'cont_green', 2); cont(4.5, 30.5, 12, 2.5, 'cont_red', 2); cont(22, 33, 12, 2.5, 'cont_orange', 2);
at(-42.5, 29, 4, 0.6, 1.12, 'barrier'); at(36, 31, 4, 0.6, 1.12, 'barrier'); at(-20, 36.5, 2, 2, 1.75, 'crate'); at(14, 37, 2, 2, 1.75, 'crate');
cont(-16, 44, 2.5, 6, 'cont_red'); cont(-1.5, 37.8, 2.5, 5.6, 'cont_blue'); cont(13, 44, 2.5, 6, 'cont_green'); // nobody sees a whole team along its row

// ---------- quay: the long line, about 55 m, with low cover left and right in turn ----------
add(23, -1.6, 25.6, 1.6, 1.45, 'bin');
at(20.5, 8, 4, 0.6, 1.12, 'barrier'); at(27, 13, 4, 0.6, 1.12, 'barrier'); at(21, 20, 1.6, 1.6, 1.1, 'crate'); at(26.6, 25.5, 4, 0.6, 1.12, 'barrier');

// ---------- the wreck, aground on the quay: broken open at both ends and twice in the side ----------
both(30, 0, 30.4, 6, 3.9, 'hull'); both(30, 9.2, 30.4, 16.2, 3.9, 'hull'); both(30, 16.2, 30.4, 22, 3.2, 'hull'); both(30, 6, 30.4, 9.2, 0.9, 'hull', 3);
add(39.1, -22, 39.5, 22, 7, 'hull');
both(30.4, 21.6, 32, 22, 5, 'hull'); both(35.4, 21.6, 39.1, 22, 5, 'hull'); both(32, 21.6, 35.4, 22, 2, 'hull', 3);
// deck: bulwarks low to the quay, so whoever stands up there can be hit; an open hatch over the middle of the hold
both(30.4, 4, 39.1, 21.6, 0.2, 'deck', 3); add(30.4, -4, 32, 4, 0.2, 'deck', 3); add(37.5, -4, 39.1, 4, 0.2, 'deck', 3);
both(34.4, 14, 39.1, 14.3, 3, 'hull'); both(30.4, 11, 33, 11.3, 3, 'hull');                      // bulkheads: no straight view through the hold
add(33.4, -1, 36, 1, 1.4, 'crate'); at(37.6, 7.5, 1.6, 1.6, 1.1, 'crate'); at(31.6, 17.5, 1.6, 1.6, 1.1, 'crate');
// gangway to the deck, steps of 0.4 m along the hull; there the bulwark is gone
for (let i = 0; i < 8; i++) both(28.6, 21 - i * 0.6, 30, 21.6 - i * 0.6, 0.4 * (i + 1), 'step');

// drums lying on their side: solid since 2026-12-29 (drawn by portWorld.js, their oil by port_decay.js)
for (const [x, z, turned] of [[-16.43, -39.95, 0], [-37.98, -26.91, 1], [-12.86, -1.99, 0], [20.24, -43.62, 0], [-15.55, 39.86, 1], [23.19, 21.48, 1], [37.15, -42.57, 1], [-24.92, 11.04, 1], [-43.91, 18.06, 0], [-43.49, 1.49, 1], [36.44, 10.81, 0]])
  { const w = turned ? 0.54 : 0.9, d = turned ? 0.9 : 0.54; add(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 0.47, 'fallen'); }

const team = (s) => [-34, -27, -20, -12, -5, 2, 9, 17, 24, 31].map((x) => [x, s * 43]);
export const SPAWNS = { A: team(-1), B: team(1), FFA: [...team(-1).filter((p, i) => i % 2), ...team(1).filter((p, i) => i % 2 === 0),
  [-40, -17], [-40, 17], [-25, 0], [-18, -12], [-18, 12], [9.5, -9], [9.5, 9], [20, 0], [27, -18], [22, 16], [35, -4.5], [35, 18]] };
export const BOTS = { side: 20, closed: [[40, -48, 48, 48]] }; // closed: the sea
