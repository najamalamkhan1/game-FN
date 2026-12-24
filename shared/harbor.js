// Map "Harbor Yard" - original layout built from axis-aligned boxes.
// Box format: [minX, minY, minZ, maxX, maxY, maxZ, type]
// Ground is the plane y = 0. Arena is 150 x 150 m.

export const MAP_HALF = 75, PLATFORM = 0;
const boxes = [];

function add(x0, y0, z0, x1, y1, z1, t) {
  boxes.push([Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), t]);
}
// centered box on the ground (or at y0)
function block(cx, cz, w, d, h, t, y0 = 0) {
  add(cx - w / 2, y0, cz - d / 2, cx + w / 2, y0 + h, cz + d / 2, t);
}
// Wall along X at z. openings: [[a, b, sill, top]] (sill 0 = door). Thickness th.
function wallX(x0, x1, z, h, th, openings, t) {
  const ops = (openings || []).slice().sort((a, b) => a[0] - b[0]);
  let cur = x0;
  for (const [a, b, sill = 0, top = 2.4] of ops) {
    if (a > cur) add(cur, 0, z - th / 2, a, h, z + th / 2, t);
    if (sill > 0) add(a, 0, z - th / 2, b, sill, z + th / 2, t);
    if (top < h) add(a, top, z - th / 2, b, h, z + th / 2, t);
    cur = b;
  }
  if (cur < x1) add(cur, 0, z - th / 2, x1, h, z + th / 2, t);
}
function wallZ(z0, z1, x, h, th, openings, t) {
  const ops = (openings || []).slice().sort((a, b) => a[0] - b[0]);
  let cur = z0;
  for (const [a, b, sill = 0, top = 2.4] of ops) {
    if (a > cur) add(x - th / 2, 0, cur, x + th / 2, h, a, t);
    if (sill > 0) add(x - th / 2, 0, a, x + th / 2, sill, b, t);
    if (top < h) add(x - th / 2, top, a, x + th / 2, h, b, t);
    cur = b;
  }
  if (cur < z1) add(x - th / 2, 0, cur, x + th / 2, h, z1, t);
}
// Shipping container along X (12 x 2.6 x 2.5). level 0 or 1 (stacked)
function containerX(cx, cz, t, level = 0) {
  add(cx - 6, level * 2.6, cz - 1.25, cx + 6, level * 2.6 + 2.6, cz + 1.25, t);
}
function containerZ(cx, cz, t, level = 0) {
  add(cx - 1.25, level * 2.6, cz - 6, cx + 1.25, level * 2.6 + 2.6, cz + 6, t);
}
// Stairs climbing toward +X from x0, at z range, each step `rise` high and `run` deep.
function stairsX(x0, z0, z1, steps, rise, run, dir, t) {
  for (let i = 0; i < steps; i++) {
    const top = (i + 1) * rise;
    const len = (steps - i) * run;
    if (dir > 0) add(x0 + (steps * run) - len, 0, z0, x0 + steps * run, top, z1, t);
    else add(x0 - steps * run, 0, z0, x0 - steps * run + len, top, z1, t);
  }
}
function stairsZ(z0, x0, x1, steps, rise, run, dir, t) {
  for (let i = 0; i < steps; i++) {
    const top = (i + 1) * rise;
    const len = (steps - i) * run;
    if (dir > 0) add(x0, 0, z0 + (steps * run) - len, x1, top, z0 + steps * run, t);
    else add(x0, 0, z0 - steps * run, x1, top, z0 - steps * run + len, t);
  }
}
function house(cx, cz, w, d, h, doorSide, t) {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, th = 0.35;
  const door = (a, b) => [[(a + b) / 2 - 0.9, (a + b) / 2 + 0.9, 0, 2.3]];
  const win = (a, b) => [[a + 1.5, a + 3.2, 1.0, 2.1], [b - 3.2, b - 1.5, 1.0, 2.1]];
  wallX(x0, x1, z0, h, th, doorSide === 'south' ? door(x0, x1).concat([[x0 + 1, x0 + 2.6, 1.0, 2.1]]) : win(x0, x1), t);
  wallX(x0, x1, z1, h, th, doorSide === 'north' ? door(x0, x1).concat([[x1 - 2.6, x1 - 1, 1.0, 2.1]]) : win(x0, x1), t);
  wallZ(z0 + th / 2, z1 - th / 2, x0, h, th, doorSide === 'west' ? door(z0, z1) : [[cz - 0.9, cz + 0.9, 1.0, 2.1]], t);
  wallZ(z0 + th / 2, z1 - th / 2, x1, h, th, doorSide === 'east' ? door(z0, z1) : [[cz - 0.9, cz + 0.9, 1.0, 2.1]], t);
  add(x0 - 0.3, h, z0 - 0.3, x1 + 0.3, h + 0.3, z1 + 0.3, 'roof');
}

// ---------- Boundary ----------
const H = MAP_HALF;
add(-H - 1, 0, -H - 1, H + 1, 10, -H, 'boundary');
add(-H - 1, 0, H, H + 1, 10, H + 1, 'boundary');
add(-H - 1, 0, -H, -H, 10, H, 'boundary');
add(H, 0, -H, H + 1, 10, H, 'boundary');

// ---------- Spawn zones cover (A = south / -z, B = north / +z) ----------
for (const s of [-1, 1]) {
  const z = s * 58;
  block(-18, z, 4, 1, 1.1, 'barrier');
  block(-6, z, 4, 1, 1.1, 'barrier');
  block(6, z, 4, 1, 1.1, 'barrier');
  block(18, z, 4, 1, 1.1, 'barrier');
  block(-30, s * 64, 2, 2, 2, 'crate');
  block(30, s * 64, 2, 2, 2, 'crate');
  block(30, s * 64 + s * -2, 1.4, 1.4, 1.4, 'crate', 2);
}

// ---------- Container yard (center) ----------
containerX(-14, -18, 'cont_red'); containerX(-14, -18, 'cont_blue', 1);
containerX(8, -18, 'cont_green');
containerX(-4, -9, 'cont_orange');
containerX(15, -9, 'cont_blue');
containerX(-17, 0, 'cont_green');
containerX(3, 0, 'cont_red'); containerX(3, 0, 'cont_orange', 1);
containerX(-6, 9, 'cont_blue');
containerX(14, 9, 'cont_red');
containerX(-12, 18, 'cont_orange'); containerX(-12, 18, 'cont_green', 1);
containerX(9, 18, 'cont_blue');
containerZ(-27, -6, 'cont_red');
containerZ(26, 6, 'cont_green');
// stairs up onto the orange container at (-4,-9): climb toward -z from z = -5.5 side? -> climb from the north side
// highest step touches the container's north face (z = -7.75), lower steps extend toward +z
stairsZ(-4.45, -7, -5, 6, 0.434, 0.55, -1, 'concrete');

// Hollow container: a hiding spot open on the west end
(function hollow(cx, cz) {
  const x0 = cx - 6, x1 = cx + 6, z0 = cz - 1.25, z1 = cz + 1.25, t = 'cont_hollow';
  add(x0, 0, z0, x1, 2.6, z0 + 0.15, t);
  add(x0, 0, z1 - 0.15, x1, 2.6, z1, t);
  add(x1 - 0.15, 0, z0, x1, 2.6, z1, t);
  add(x0, 2.45, z0, x1, 2.6, z1, t);
})(34, -14);
(function hollow2(cx, cz) {
  const x0 = cx - 6, x1 = cx + 6, z0 = cz - 1.25, z1 = cz + 1.25, t = 'cont_hollow';
  add(x0, 0, z0, x1, 2.6, z0 + 0.15, t);
  add(x0, 0, z1 - 0.15, x1, 2.6, z1, t);
  add(x0, 0, z0, x0 + 0.15, 2.6, z1, t);
  add(x0, 2.45, z0, x1, 2.6, z1, t);
})(-34, 30);

// ---------- Warehouse (west) ----------
(function warehouse() {
  const x0 = -64, x1 = -34, z0 = -16, z1 = 16, h = 8, th = 0.5, t = 'warehouse';
  wallX(x0, x1, z0, h, th, [[-42, -38, 0, 3.2], [-58, -54, 1.2, 2.6]], t);
  wallX(x0, x1, z1, h, th, [[-50, -46, 0, 3.2], [-40, -37, 1.2, 2.6]], t);
  wallZ(z0 + th / 2, z1 - th / 2, x1, h, th, [[-3, 3, 0, 3.4], [8, 11, 1.2, 2.6], [-11, -8, 1.2, 2.6]], t);
  wallZ(z0 + th / 2, z1 - th / 2, x0, h, th, [[5, 7, 0, 2.3]], t); // small back door
  add(x0 - 0.5, h, z0 - 0.5, x1 + 0.5, h + 0.4, z1 + 0.5, 'roof');
  // catwalk along west side
  add(x0 + th / 2, 3.3, z0 + th / 2, -57, 3.6, z1 - th / 2, 'catwalk');
  add(-57.15, 3.6, -11.5, -56.85, 4.6, z1 - th / 2, 'rail');
  // highest step touches the catwalk edge (x = -57), lower steps extend toward +x
  stairsX(-57 + 9 * 0.62, -15.6, -13.2, 9, 0.4, 0.62, -1, 'concrete');
  // crates inside
  block(-44, -6, 2, 2, 2, 'crate'); block(-44, -6, 1.6, 1.6, 1.6, 'crate', 2);
  block(-48, 7, 2, 2, 2, 'crate'); block(-46, 7, 2, 2, 2, 'crate');
  block(-52, -2, 3, 1.2, 1.2, 'crate');
  block(-40, 10, 2, 2, 2, 'crate');
  block(-60, 10, 2, 2, 2, 'crate');
  // shelving rows
  block(-50, -10, 6, 1, 3, 'shelf');
  block(-41, 2, 1, 6, 3, 'shelf');
})();

// ---------- Houses (east) ----------
house(50, -32, 11, 9, 4, 'west', 'house_a');
house(56, 0, 12, 9, 4, 'west', 'house_b');
house(50, 32, 11, 9, 4, 'west', 'house_a');
block(52, -32, 1.4, 1.4, 1.4, 'crate');
block(59, 2, 2, 1, 1, 'crate');
block(47, 33, 1.2, 1.2, 1.2, 'crate');
block(38, -30, 0.6, 4, 1.1, 'barrier');
block(40, 0, 0.6, 4, 1.1, 'barrier');
block(38, 30, 0.6, 4, 1.1, 'barrier');

// ---------- Hidden bunkers (corners) ----------
(function bunker(cx, cz, open) {
  const w = 7, d = 6, h = 3, th = 0.5, t = 'bunker';
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  wallX(x0, x1, z0, h, th, open === 's' ? [[cx - 0.5, cx + 0.5, 0, 2.2]] : [[cx - 1.5, cx + 1.5, 1.4, 1.8]], t);
  wallX(x0, x1, z1, h, th, open === 'n' ? [[cx - 0.5, cx + 0.5, 0, 2.2]] : [[cx - 1.5, cx + 1.5, 1.4, 1.8]], t);
  wallZ(z0, z1, x0, h, th, [], t);
  wallZ(z0, z1, x1, h, th, [], t);
  add(x0 - 0.3, h, z0 - 0.3, x1 + 0.3, h + 0.5, z1 + 0.3, 'bunker');
})(-62, -40, 'n');
(function bunker2(cx, cz) {
  const w = 7, d = 6, h = 3, th = 0.5, t = 'bunker';
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  wallX(x0, x1, z0, h, th, [[cx - 0.5, cx + 0.5, 0, 2.2]], t);
  wallX(x0, x1, z1, h, th, [[cx - 1.5, cx + 1.5, 1.4, 1.8]], t);
  wallZ(z0, z1, x0, h, th, [], t);
  wallZ(z0, z1, x1, h, th, [], t);
  add(x0 - 0.3, h, z0 - 0.3, x1 + 0.3, h + 0.5, z1 + 0.3, 'bunker');
})(62, 46);

// ---------- Mid-field cover ----------
const cover = [
  [-30, -35, 4, 1, 1.1, 'barrier'], [-10, -36, 1, 4, 1.1, 'barrier'], [12, -38, 4, 1, 1.1, 'barrier'],
  [28, -40, 2, 2, 2, 'crate'], [-40, -40, 2, 2, 2, 'crate'], [0, -30, 2, 2, 1.2, 'crate'],
  [-30, 38, 4, 1, 1.1, 'barrier'], [10, 36, 1, 4, 1.1, 'barrier'], [-12, 38, 4, 1, 1.1, 'barrier'],
  [28, 40, 2, 2, 2, 'crate'], [-40, 42, 2, 2, 2, 'crate'], [0, 30, 2, 2, 1.2, 'crate'],
  [-24, 26, 2, 2, 2, 'crate'], [24, -26, 2, 2, 2, 'crate'],
  [-60, 30, 4, 1, 1.1, 'barrier'], [-60, -30, 4, 1, 1.1, 'barrier'],
  [64, -16, 1, 4, 1.1, 'barrier'], [64, 18, 1, 4, 1.1, 'barrier'],
];
for (const c of cover) block(c[0], c[1], c[2], c[3], c[4], c[5]);
// low walls dividing lanes
wallX(-70, -66, -48, 2.2, 0.5, [], 'concrete');
wallX(66, 70, 48, 2.2, 0.5, [], 'concrete');
wallZ(-50, -38, 22, 2.2, 0.5, [[-45, -43.5, 0.9, 1.6]], 'concrete');
wallZ(38, 50, -22, 2.2, 0.5, [[43.5, 45, 0.9, 1.6]], 'concrete');

// ---------- Light poles (thin, mostly decorative cover) ----------
for (const [x, z] of [[-40, -60], [40, -60], [-40, 60], [40, 60], [0, -45], [0, 45]]) {
  add(x - 0.2, 0, z - 0.2, x + 0.2, 9, z + 0.2, 'pole');
}

// ---------- Parked trucks (cab + container trailer, along z) ----------
// collision: trailer down to the ground (no crawling under it) and the cab in front
function truck(cx, z0, dir) {
  add(cx - 1.25, 0, z0, cx + 1.25, 3.7, z0 + dir * 12, 'truck_trailer');
  add(cx - 1.2, 0, z0 + dir * 12.4, cx + 1.2, 3.0, z0 + dir * 15.2, 'truck_cab');
}
truck(20, 22, 1);
truck(-20, -22, -1);

// ---------- Oil drum clusters (each drum is a 0.62 m box for collision, drawn round) ----------
for (const [cx, cz] of [[-30, -7], [20, -31], [-18, 31], [44, -11], [-56, -24], [60, 26], [-8, 50], [8, -50]]) {
  for (const [dx, dz] of [[-0.34, 0], [0.34, 0], [0, 0.6]]) block(cx + dx, cz + dz, 0.62, 0.62, 0.9, 'drum');
}

export const MAP_BOXES = boxes;

export const SPAWNS = {
  A: [[-24, -68], [-12, -68], [0, -68], [12, -68], [24, -68], [-18, -64], [-6, -64], [6, -64], [18, -64], [0, -71]],
  B: [[-24, 68], [-12, 68], [0, 68], [12, 68], [24, 68], [-18, 64], [-6, 64], [6, 64], [18, 64], [0, 71]],
  FFA: [[-24, -68], [24, -68], [-24, 68], [24, 68], [-48, -2], [-40, 12], [44, -20], [44, 20], [0, -26], [0, 26],
    [-66, -60], [66, 60], [66, -60], [-66, 60], [-20, -4.5], [20, 4.5], [56, -10], [-60, 20]],
};

export const SKY_COLOR = 0x9fc6e6;
