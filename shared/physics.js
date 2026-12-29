// Movement, collision and raycasting shared by client prediction, server bots and server hit checks.
// `boxes` is a map's MAP_BOXES; boxes.floor is the height nobody falls below (loadMap in maps.js).
import { PLAYER } from './weapons.js';

const STEP = 0.5;
const EPS = 0.001;

export function makeBody(x, y, z) {
  return { x, y, z, vx: 0, vy: 0, vz: 0, onGround: true, crouch: false, slideT: 0, slideCD: 0, slideDX: 0, slideDZ: 0 };
}

export function bodyHeight(b) {
  return (b.crouch || b.slideT > 0) ? PLAYER.crouchHeight : PLAYER.height;
}
export function eyeHeight(b) {
  return (b.crouch || b.slideT > 0) ? PLAYER.crouchEye : PLAYER.eye;
}

// Only visit nearby obstacles for body sweeps. Map boxes are static.
// (squares of 4 m, each with the boxes up to 1 m beyond it)
const grids=new WeakMap(), NONE=[];
function gridOf(boxes){
  let grid=grids.get(boxes);
  if(!grid){
    grid=new Map();grids.set(boxes,grid);
    for(const b of boxes){
      for(let i=Math.floor((b[0]-1)/4);i<=Math.floor((b[3]+1)/4);i++)
        for(let j=Math.floor((b[2]-1)/4);j<=Math.floor((b[5]+1)/4);j++){
          const id=i*1024+j;
          if(!grid.has(id))grid.set(id,[]);
          grid.get(id).push(b);
        }
    }
  }
  return grid;
}
function localBoxes(boxes,x0,z0,x1,z1){
  if(boxes.length<100)return boxes;
  return gridOf(boxes).get(Math.floor((x0+x1)/8)*1024+Math.floor((z0+z1)/8))||NONE;
}
function overlapsAny(boxes, x0, y0, z0, x1, y1, z1) {
  boxes=localBoxes(boxes,x0,z0,x1,z1);
  let hit = null;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (x1 > b[0] + EPS && x0 < b[3] - EPS && y1 > b[1] + EPS && y0 < b[4] - EPS && z1 > b[2] + EPS && z0 < b[5] - EPS) {
      if (!hit || b[4] > hit[4]) hit = b; // keep the highest one (useful for step-up)
    }
  }
  return hit;
}

export function bodyCollides(boxes, x, y, z, h, r = PLAYER.radius) {
  return overlapsAny(boxes, x - r, y, z - r, x + r, y + h, z + r);
}

// The height of what somebody at this place stands on, or would fall onto.
export function groundUnder(boxes, x, y, z) {
  const r = PLAYER.radius + 0.01; let top = boxes.floor;
  for (const b of localBoxes(boxes, x, z, x, z)) if (b[4] > top && b[4] <= y + 0.02 && x + r > b[0] && x - r < b[3] && z + r > b[2] && z - r < b[5]) top = b[4];
  return top;
}

// input: { mx, mz (world-space wish dir, length <= 1), jump, crouch, slide, speedMult }
export function stepBody(b, input, dt, boxes) {
  b.slideCD = Math.max(0, b.slideCD - dt);

  // slide start
  if (input.slide && b.onGround && b.slideT <= 0 && b.slideCD <= 0 && (input.mx || input.mz)) {
    const len = Math.hypot(input.mx, input.mz) || 1;
    b.slideT = PLAYER.slideTime;
    b.slideCD = PLAYER.slideCooldown;
    b.slideDX = input.mx / len; b.slideDZ = input.mz / len;
  }
  // crouch (cannot stand up under a ceiling)
  const wantCrouch = !!input.crouch;
  if (!wantCrouch && b.crouch) {
    if (!bodyCollides(boxes, b.x, b.y, b.z, PLAYER.height)) b.crouch = false;
  } else if (wantCrouch) b.crouch = true;

  let targetVX, targetVZ;
  if (b.slideT > 0) {
    b.slideT -= dt;
    const k = Math.max(0, b.slideT / PLAYER.slideTime);
    const sp = PLAYER.crouchSpeed + (PLAYER.slideSpeed - PLAYER.crouchSpeed) * k;
    targetVX = b.slideDX * sp; targetVZ = b.slideDZ * sp;
    if (b.slideT <= 0 && !bodyCollides(boxes, b.x, b.y, b.z, PLAYER.height) && !wantCrouch) b.crouch = false;
    else if (b.slideT <= 0) b.crouch = true;
  } else {
    const sp = (b.crouch ? PLAYER.crouchSpeed : PLAYER.speed) * (input.speedMult || 1);
    targetVX = input.mx * sp; targetVZ = input.mz * sp;
  }

  const accel = b.onGround ? 14 : 3.5;
  const t = Math.min(1, accel * dt);
  b.vx += (targetVX - b.vx) * t;
  b.vz += (targetVZ - b.vz) * t;

  // Let a jump interrupt the slide after applying its horizontal impulse.
  // Keep the cooldown and never expand into the underside of cover.
  const jumpHeight = wantCrouch ? PLAYER.crouchHeight : PLAYER.height;
  if (input.jump && b.onGround && (b.slideT <= 0 ||
      !bodyCollides(boxes, b.x, b.y, b.z, jumpHeight + EPS * 2))) {
    b.slideT = 0;
    b.vy = PLAYER.jumpVel;
    b.onGround = false;
  }
  b.vy -= PLAYER.gravity * dt;
  if (b.vy < -40) b.vy = -40;

  const h = bodyHeight(b);
  // X axis
  moveAxis(b, 'x', b.vx * dt, h, boxes);
  moveAxis(b, 'z', b.vz * dt, h, boxes);

  // Y axis
  const ny = b.y + b.vy * dt;
  const r = PLAYER.radius;
  if (b.vy <= 0) {
    // reach a hair below the feet, so a body resting exactly on a floor stays grounded every frame
    const hit = overlapsAny(boxes, b.x - r, Math.min(ny, b.y - 0.002), b.z - r, b.x + r, b.y + 0.01, b.z + r);
    if (hit && hit[4] <= b.y + 0.01) {
      b.y = hit[4]; b.vy = 0; b.onGround = true;
    } else if (ny <= boxes.floor) {
      b.y = boxes.floor; b.vy = 0; b.onGround = true;
    } else {
      b.y = ny; b.onGround = false;
    }
  } else {
    const hit = overlapsAny(boxes, b.x - r, b.y + h, b.z - r, b.x + r, ny + h, b.z + r);
    if (hit) { b.y = hit[1] - h - EPS; b.vy = 0; }
    else b.y = ny;
    b.onGround = false;
  }
  // ground check when walking off edges
  if (b.onGround && b.vy === 0) {
    const below = overlapsAny(boxes, b.x - r, b.y - 0.06, b.z - r, b.x + r, b.y - 0.001, b.z + r);
    if (!below && b.y > boxes.floor + EPS) b.onGround = false;
  }
}

function moveAxis(b, axis, d, h, boxes) {
  if (!d) return;
  const r = PLAYER.radius;
  const nx = axis === 'x' ? b.x + d : b.x;
  const nz = axis === 'z' ? b.z + d : b.z;
  const hit = overlapsAny(boxes, nx - r, b.y, nz - r, nx + r, b.y + h, nz + r);
  if (!hit) { b.x = nx; b.z = nz; return; }
  // try to step up onto low obstacles
  const rise = hit[4] - b.y;
  if (rise > 0 && rise <= STEP && (b.onGround || b.vy <= 0)) {
    const ny = hit[4] + EPS;
    if (!overlapsAny(boxes, nx - r, ny, nz - r, nx + r, ny + h, nz + r)) {
      b.x = nx; b.z = nz; b.y = ny; return;
    }
  }
  if (axis === 'x') b.vx = 0; else b.vz = 0;
}

// Ray vs axis-aligned box. Returns distance or -1.
export function rayBox(ox, oy, oz, dx, dy, dz, b, maxT) {
  let tmin = 0, tmax = maxT;
  const o = [ox, oy, oz], d = [dx, dy, dz];
  for (let i = 0; i < 3; i++) {
    const lo = b[i], hi = b[i + 3];
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < lo || o[i] > hi) return -1;
    } else {
      let t1 = (lo - o[i]) / d[i], t2 = (hi - o[i]) / d[i];
      if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
}

// the same as rayBox for many boxes and one ray: nothing is made anew for each box
function quick(o, inv, b, maxT) {
  let near = 0, far = maxT;
  for (let i = 0; i < 3; i++) {
    if (inv[i] > 1e9 || inv[i] < -1e9) { if (o[i] < b[i] || o[i] > b[i + 3]) return -1; continue; }
    const p = (b[i] - o[i]) * inv[i], q = (b[i + 3] - o[i]) * inv[i];
    if (p < q) { if (p > near) near = p; if (q < far) far = q; } else { if (q > near) near = q; if (p < far) far = p; }
    if (near > far) return -1;
  }
  return near;
}

const SEEN = [0, 0, 0, 0, 0, 0, 'surface'];
// Nearest map hit. Returns { t, box, normal } or null.
export function raycastMap(boxes, ox, oy, oz, dx, dy, dz, maxT) {
  const seen = boxes.surface?.ray(ox, oy, oz, dx, dy, dz, maxT); // (only a map's `shots` have one: surface.js)
  let best = seen ? seen.t : maxT, bestBox = null;
  // square by square along the ray (thousands of small boxes stop a shot), until a hit lies in the square just done
  const o = [ox, oy, oz], inv = [1 / dx, 1 / dy, 1 / dz];
  let i = Math.floor(ox / 4), j = Math.floor(oz / 4), from = 0;
  while (from <= best) {
    for (const b of gridOf(boxes).get(i * 1024 + j) || NONE) {
      const t = quick(o, inv, b, best);
      if (t >= 0 && t < best) { best = t; bestBox = b; }
    }
    const tx = dx > 0 ? ((i + 1) * 4 - ox) / dx : dx < 0 ? (i * 4 - ox) / dx : Infinity, tz = dz > 0 ? ((j + 1) * 4 - oz) / dz : dz < 0 ? (j * 4 - oz) / dz : Infinity;
    if (tx < tz) { from = tx; i += dx > 0 ? 1 : -1; } else { from = tz; j += dz > 0 ? 1 : -1; }
    if (from === Infinity || Math.abs(i) > 64 || Math.abs(j) > 64) break;
  }
  // ground plane
  if (dy < 0) {
    const tg = (boxes.floor - oy) / dy;
    if (tg >= 0 && tg < best) return { t: tg, box: null, normal: [0, 1, 0] };
  }
  if (!bestBox) return seen ? { t: best, box: SEEN, normal: seen.normal } : null;
  const px = ox + dx * best, py = oy + dy * best, pz = oz + dz * best;
  const e = 0.01;
  let normal = [0, 1, 0];
  if (Math.abs(px - bestBox[0]) < e) normal = [-1, 0, 0];
  else if (Math.abs(px - bestBox[3]) < e) normal = [1, 0, 0];
  else if (Math.abs(pz - bestBox[2]) < e) normal = [0, 0, -1];
  else if (Math.abs(pz - bestBox[5]) < e) normal = [0, 0, 1];
  else if (Math.abs(py - bestBox[1]) < e) normal = [0, -1, 0];
  return { t: best, box: bestBox, normal };
}

export function hasLineOfSight(boxes, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.01) return true;
  const hit = raycastMap(boxes, ax, ay, az, dx / len, dy / len, dz / len, len);
  return !hit;
}

// Hitboxes for a player state {x,y,z,crouch}
export function hitboxes(p) {
  const h = p.crouch ? PLAYER.crouchTop : PLAYER.height;
  const headBottom = h - 0.38;
  return {
    head: [p.x - 0.2, p.y + headBottom, p.z - 0.2, p.x + 0.2, p.y + h + 0.04, p.z + 0.2],
    body: [p.x - 0.32, p.y, p.z - 0.32, p.x + 0.32, p.y + headBottom, p.z + 0.32],
  };
}

export function dirFromAngles(yaw, pitch) {
  const cp = Math.cos(pitch);
  return [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
}
