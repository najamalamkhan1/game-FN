// How a fighter holds the pistol, as others see it. The animations are made for rifles: hands 30 cm apart, one behind the
// other. A pistol has both hands in one place, so here the arms are turned (after the animation) until both palms are on
// it, the way the hands of its first-person pack hold it, and the barrel points where the fighter faces.
import * as THREE from 'three';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const HOLD = new THREE.Vector3(0.05, 0.0, -0.37); // right palm from the middle of the shoulders: right, up, ahead (m)

// a hand as a turn: fingers along +X, the way from little finger to index +Y (more or less)
const mx = new THREE.Matrix4(), ax = V(), ay = V(), az = V();
export function handFrame(wrist, middle, index, pinky, out = Q()) {
  ax.subVectors(middle, wrist).normalize();
  ay.subVectors(index, pinky); ay.addScaledVector(ax, -ay.dot(ax)).normalize();
  az.crossVectors(ax, ay);
  return out.setFromRotationMatrix(mx.makeBasis(ax, ay, az));
}

function arm(side, find) {
  const [upper, fore, hand, middle, index, pinky] = ['Arm', 'ForeArm', 'Hand', 'HandMiddle1', 'HandIndex1', 'HandPinky1'].map((n) => find(side + n));
  if (!upper || !fore || !hand || !middle || !index || !pinky) return null;
  const at = [middle, index, pinky].map((b) => b.position); // seen from the wrist: these never move
  return { upper, fore, hand, frame: handFrame(V(), ...at).invert(), palm: at[0].clone().multiplyScalar(0.55), was: [upper, fore, hand].map((b) => b.quaternion.clone()) };
}
export function pistolArms(find) {
  const r = arm('Right', find), l = arm('Left', find);
  return r && l && { r, l, head: find('Head'), on: 0, left: 0, kick: 0, posed: false };
}

// before the animation: it does not write what has not changed, so last frame's turns must not stay in the bones
export function restArms(h) {
  if (!h.posed) return;
  for (const a of [h.r, h.l]) { a.upper.quaternion.copy(a.was[0]); a.fore.quaternion.copy(a.was[1]); a.hand.quaternion.copy(a.was[2]); }
  h.posed = false;
}

const pw = Q(), qw = Q(), turn = Q(), s = V(), e = V(), w = V(), t = V(), u = V(), n = V(), d = V(), p1 = V(), sc = V(), goal = Q();
// turns a bone by `r` (in world terms)
function rotate(bone, r) {
  bone.parent.getWorldQuaternion(pw); qw.copy(pw).invert().multiply(r).multiply(pw);
  bone.quaternion.premultiply(qw); bone.updateWorldMatrix(false, true);
}
function pull(a, palmAt, handTurn, weight, elbow, open = 0) { // (`elbow`: which way it points, `open`: how much of that)
  if (weight <= 0) return;
  // the hand as wanted, then the wrist that puts its palm in place
  goal.copy(handTurn).multiply(a.frame);
  a.hand.getWorldScale(sc); a.hand.getWorldQuaternion(turn); goal.copy(turn.slerp(goal, weight));
  a.upper.getWorldPosition(s); a.fore.getWorldPosition(e); a.hand.getWorldPosition(w);
  t.copy(a.palm).multiply(sc).applyQuaternion(goal).negate().add(palmAt).lerpVectors(w, t, weight);
  const A = s.distanceTo(e), B = e.distanceTo(w);
  d.subVectors(t, s); const D = Math.min(d.length(), (A + B) * 0.995); d.normalize();
  u.subVectors(e, s); u.y -= 0.12 * weight; u.addScaledVector(d, -u.dot(d)).normalize(); if (open > 0) { u.lerp(n.copy(elbow).addScaledVector(d, -elbow.dot(d)).normalize(), open).normalize(); } // the elbow stays on its side, a little lower
  const along = (A * A - B * B + D * D) / (2 * D), out = Math.sqrt(Math.max(0, A * A - along * along));
  p1.copy(s).addScaledVector(d, along).addScaledVector(u, out);
  rotate(a.upper, turn.setFromUnitVectors(n.subVectors(e, s).normalize(), u.subVectors(p1, s).normalize()));
  a.fore.getWorldPosition(e); a.hand.getWorldPosition(w);
  t.copy(s).addScaledVector(d, D);
  rotate(a.fore, turn.setFromUnitVectors(n.subVectors(w, e).normalize(), u.subVectors(t, e).normalize()));
  // half of what the hand is twisted about the arm's own length, the forearm takes: all of it in the wrist wrung the sleeve like a towel
  a.hand.getWorldPosition(w); a.fore.getWorldPosition(e); n.subVectors(w, e).normalize(); a.hand.getWorldQuaternion(pw).invert(); turn.copy(goal).multiply(pw); if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
  rotate(a.fore, turn.setFromAxisAngle(n, Math.atan2(turn.x * n.x + turn.y * n.y + turn.z * n.z, turn.w)));
  a.hand.getWorldQuaternion(pw).invert(); rotate(a.hand, turn.copy(goal).multiply(pw));
}

// Reloading: the gun stays at the shoulder, tipped over and a little lower; the left hand does the work. Where it is at each moment, in the gun's own space.
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, from = V(), to = V(), belt = V(), shift = V(), wp = V(), tipQ = Q();
function loads(model, h, gun, { loading, loadFor = 1.7, dt, alive }) { // returns how far the gun is tipped, 0..1
  if (loading && alive) h.rt = (h.rt || 0) + dt; else if (h.rt) { h.rt = 0; }
  const u = loading && alive ? Math.min(1, h.rt / loadFor) : -1; h.u = u; return u < 0 ? 0 : ss(0, 0.1, u) * (1 - ss(0.84, 1, u));
}
const WAY = [[0, 'f'], [0.1, 'm'], [0.15, 'm'], [0.3, 'b'], [0.41, 'b'], [0.56, 'u'], [0.63, 'm'], [0.7, 'm'], [0.87, 'f'], [1, 'f']];
function leftAt(model, h, gun, home, dt) { // the left palm in the gun's space, and the parts it moves
  const { mag, tip } = gun.userData, u = h.u ?? -1; to.copy(home);
  if (u >= 0 && (mag || tip)) {
    (h.hips ||= model.userData.char?.hips); if (h.hips) { h.hips.getWorldPosition(belt); model.getWorldQuaternion(tipQ); belt.add(wp.set(-0.21, 0.04, -0.13).applyQuaternion(tipQ)); gun.worldToLocal(belt); }
    const spot = (k, out) => (k === 'f' || (tip && k === 'm' && u < 0.35) ? out.copy(home) : k === 'b' ? out.copy(belt) : tip ? out.copy(tip.hinge).add(wp.set(-0.01, k === 'u' ? 0.13 : 0.075, k === 'u' ? 0.13 : 0.085)) : out.copy(mag.at).add(wp.set(0, k === 'u' ? -0.12 : 0, 0)));
    let i = 1; while (i < WAY.length - 1 && u > WAY[i][0]) i++; const k = ss(WAY[i - 1][0], WAY[i][0], u); spot(WAY[i - 1][1], from); spot(WAY[i][1], to); to.lerpVectors(from, to, k);
  }
  h.lp ||= home.clone(); h.lp.lerp(to, u < 0 && h.lp.distanceTo(home) < 0.01 ? 1 : 1 - Math.exp(-dt * 24));
  if (mag) { const held = u > 0.13 && u < 0.64; shift.copy(held ? h.lp : mag.at).sub(mag.at); for (const m of gun.children) if (mag.re.test(m.name)) { m.position.copy(shift); m.visible = !(u > 0.3 && u < 0.4); } }
  if (tip) { const open = u < 0 ? 0 : 0.55 * ss(0.06, 0.16, u) * (1 - ss(0.72, 0.8, u)); tipQ.setFromAxisAngle(X, -open); for (const m of gun.children) if (tip.re.test(m.name)) { m.quaternion.copy(tipQ); m.position.copy(tip.hinge).sub(wp.copy(tip.hinge).applyQuaternion(tipQ)); if (/^slug/.test(m.name)) { m.visible = !(u > 0.16 && u < 0.38); if (u >= 0.38 && u < 0.63) { m.quaternion.identity(); m.position.copy(h.lp).sub(tip.shells).add(wp.set(0.02, -0.01, -0.07)); } } } const f = u > 0.1 && u < 0.76; if (h.fist?.length) { for (const m of h.fist) m.visible = f; for (const m of h.flat) m.visible = !f; } }
  return h.lp;
}

// Long guns: the animation brings the left hand near the fore-end, this brings its palm there (4 to 10 cm). It keeps
// its own turn. Returns how far the hand is on (0..1): the fingers close with it.
export function holdFore(model, h, gun, { alive, reloading, dt }) {
  h.fore = (h.fore || 0) + ((alive && !reloading ? 1 : 0) - (h.fore || 0)) * (1 - Math.exp(-dt * 12));
  if (h.fore < 0.01) return h.fore;
  gun.updateWorldMatrix(true, false);
  h.l.was[0].copy(h.l.upper.quaternion); h.l.was[1].copy(h.l.fore.quaternion); h.l.was[2].copy(h.l.hand.quaternion);
  h.r.was[0].copy(h.r.upper.quaternion); h.r.was[1].copy(h.r.fore.quaternion); h.r.was[2].copy(h.r.hand.quaternion); h.posed = true;
  h.l.hand.getWorldQuaternion(hq).multiply(aim.copy(h.l.frame).invert());
  pull(h.l, gun.localToWorld(palmL.copy(gun.userData.leftGrip)), hq, h.fore);
  return h.fore;
}

// The same with the hands that came with the gun: both are turned as they lie on it, the arms follow. While reloading the left one goes its own way.
// The gun points where he looks, its stock in the hollow of his right shoulder; running he carries it lower, the muzzle down and to the left.
const SEAT = new THREE.Vector3(-0.035, 0.035, -0.075), Y = new THREE.Vector3(0, 1, 0), aQ = Q(), bP = V(), bQ = Q();
// Carried (waiting in the lobby, running) the gun lies across the chest as a soldier's does on patrol: the stock at his right side, the muzzle to the left and
// down, both elbows out, so the shoulders stay broad. The right palm from the middle of the shoulders (right, up, ahead, metres), then the gun's turn to the left, down, and its roll.
const CARRY = [0.15, -0.285, -0.25, 1.2, 0.3, 0], cP = V(), cQ = Q(), eR = V(), eL = V();
const LEVEL = { shotgun: -0.07 }; // (its rib climbs towards the muzzle)
export function holdLong(model, h, gun, state) {
  const { alive, reloading, dt, firing, look = 0, run = 0, fresh } = state, open = loads(model, h, gun, state), short = gun.userData.butt?.z < 0.3;
  { const k = fresh ? 1 : 1 - Math.exp(-dt * 10), b = gun.userData.butt; h.aim = (h.aim ?? 1) + ((alive && !reloading ? 1 : 0) - (h.aim ?? 1)) * k; h.carry = (h.carry || 0) + ((firing || open ? 0 : run) - (h.carry || 0)) * (fresh ? 1 : 1 - Math.exp(-dt * (firing ? 30 : 10))); h.kick += ((firing ? 1 : 0) - h.kick) * (1 - Math.exp(-dt * (firing ? 40 : 9)));
    if (h.aim > 0.01 && b) { model.getWorldQuaternion(face); aQ.copy(face).multiply(qw.setFromAxisAngle(X, look + 0.02 * h.kick + (LEVEL[gun.userData.id] || 0) + 0.16 * open)); if (open) aQ.multiply(qw.setFromAxisAngle(AHEAD, 0.45 * open)); 
      h.r.upper.getWorldPosition(bP); if (state.dropped) bP.add(state.dropped); bP.add(palmR.copy(SEAT).applyQuaternion(face)); palmR.set(short ? 0.025 : 0, (short ? -0.045 - Math.max(0, b.y) * 0.3 : -b.y) - 0.045 * open, -(short ? 0.37 : b.z) + 0.015 * h.kick - 0.03 * open).applyQuaternion(aQ); bP.add(palmR); // (a sawn-off has no stock: held out as if it had)
      if (h.carry > 0.01) { // carried: across the chest, in front of the middle of the shoulders
        const [x, y, z, turn_, down, roll] = CARRY, k = h.carry * h.carry * (3 - 2 * h.carry); h.l.upper.getWorldPosition(cP); h.r.upper.getWorldPosition(palmL); cP.lerp(palmL, 0.5).add(palmL.set(x, y, z).applyQuaternion(face));
        cQ.copy(face).multiply(qw.setFromAxisAngle(Y, turn_)).multiply(qw.setFromAxisAngle(X, -down)).multiply(qw.setFromAxisAngle(AHEAD, roll)); bP.lerp(cP, k); aQ.slerp(cQ, k); }
      bQ.copy(face).invert().multiply(aQ); gun.quaternion.slerp(bQ, h.aim); gun.position.lerp(model.worldToLocal(bP), h.aim); gun.updateMatrixWorld(true); } }
  const k = 1 - Math.exp(-dt * 12), { right, left } = gun.userData.hold; h.fore = (h.fore || 0) + ((alive && !reloading ? 1 : 0) - (h.fore || 0)) * k; h.main = (h.main ?? 1) + ((alive ? 1 : 0) - (h.main ?? 1)) * k;
  gun.updateWorldMatrix(true, false); [h.r, h.l].forEach((a) => { a.was[0].copy(a.upper.quaternion); a.was[1].copy(a.fore.quaternion); a.was[2].copy(a.hand.quaternion); }); h.posed = true;
  gun.getWorldQuaternion(up); model.getWorldQuaternion(face); eR.set(0.8, -0.55, 0.25).applyQuaternion(face); eL.set(-0.8, -0.6, 0.15).applyQuaternion(face); const wide = h.carry * (alive ? 1 : 0); pull(h.r, gun.getWorldPosition(palmR), hq.copy(up).multiply(right), h.main, eR, wide); gun.updateMatrixWorld(true); pull(h.l, gun.localToWorld(palmL.copy(leftAt(model, h, gun, gun.userData.leftGrip, dt))), hq.copy(up).multiply(tipQ.setFromAxisAngle(X, gun.userData.tip && h.u > 0 ? 2.5 * ss(0.3, 0.44, h.u) * (1 - ss(0.68, 0.84, h.u)) : 0)).multiply(left), h.fore, eL, wide); // (palm down over the open barrels)
  return h.fore;
}

const palmR = V(), palmL = V(), up = Q(), face = Q(), aim = Q(), hq = Q(), mid = V(), X = new THREE.Vector3(1, 0, 0), AHEAD = new THREE.Vector3(0, 0, 1);
// `grip`: the pack's hands in the gun's own space { right, left (turns), leftAt }. `two`: the left hand too (not while reloading)
export function holdPistol(model, h, grip, gun, state) {
  const { alive, look = 0, two, firing, dt } = state, open = loads(model, h, gun, state);
  const k = 1 - Math.exp(-dt * 14);
  h.on += ((alive ? 1 : 0) - h.on) * k; h.left += ((alive && two ? 1 : 0) - h.left) * k;
  h.kick += ((firing ? 1 : 0) - h.kick) * (1 - Math.exp(-dt * (firing ? 40 : 9)));
  model.updateMatrixWorld(true);
  [h.r, h.l].forEach((a) => { a.was[0].copy(a.upper.quaternion); a.was[1].copy(a.fore.quaternion); a.was[2].copy(a.hand.quaternion); }); h.posed = true;
  model.getWorldQuaternion(face);
  h.r.upper.getWorldPosition(mid); h.l.upper.getWorldPosition(palmL); mid.lerp(palmL, 0.5);
  const ahead = up.copy(face).multiply(qw.setFromAxisAngle(X, look)); // up or down, where they look
  aim.copy(ahead).multiply(qw.setFromAxisAngle(X, 0.09 * h.kick + 0.3 * open)).multiply(qw.setFromAxisAngle(AHEAD, 0.35 * open)); // a shot lifts it and pushes it back
  palmR.copy(HOLD); palmR.z += 0.025 * h.kick + 0.1 * open; palmR.y -= 0.03 * open;
  if (h.head) { // bent forward (crouched and walking) the head comes to where the gun is: hold it lower, under the face
    const above = h.head.getWorldPosition(n).y - mid.y; // standing 11 cm, crouched 8, crouched and walking 4
    palmR.y -= 0.14 * Math.min(1, Math.max(0, (0.085 - above) / 0.03)) * h.on;
  }
  palmR.applyQuaternion(ahead).add(mid);
  pull(h.r, palmR, hq.copy(aim).multiply(grip.right), h.on);
  // the gun is in the right hand, wherever that is now (also when the fighter falls)
  h.r.hand.getWorldQuaternion(aim).multiply(hq.copy(h.r.frame).invert()).multiply(hq.copy(grip.right).invert());
  h.r.hand.localToWorld(palmR.copy(h.r.palm));
  gun.quaternion.copy(face).invert().multiply(aim); gun.position.copy(model.worldToLocal(palmR)); gun.scale.setScalar(1); gun.updateMatrixWorld(true); hq.copy(aim).multiply(grip.left);
  pull(h.l, gun.localToWorld(palmL.copy(leftAt(model, h, gun, gun.userData.leftGrip, dt))), hq, h.left);
}
