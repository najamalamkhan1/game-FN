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
function pull(a, palmAt, handTurn, weight) {
  if (weight <= 0) return;
  // the hand as wanted, then the wrist that puts its palm in place
  goal.copy(handTurn).multiply(a.frame);
  a.hand.getWorldScale(sc); a.hand.getWorldQuaternion(turn); goal.copy(turn.slerp(goal, weight));
  a.upper.getWorldPosition(s); a.fore.getWorldPosition(e); a.hand.getWorldPosition(w);
  t.copy(a.palm).multiply(sc).applyQuaternion(goal).negate().add(palmAt).lerpVectors(w, t, weight);
  const A = s.distanceTo(e), B = e.distanceTo(w);
  d.subVectors(t, s); const D = Math.min(d.length(), (A + B) * 0.995); d.normalize();
  u.subVectors(e, s); u.y -= 0.12 * weight; u.addScaledVector(d, -u.dot(d)).normalize(); // the elbow stays on its side, a little lower
  const along = (A * A - B * B + D * D) / (2 * D), out = Math.sqrt(Math.max(0, A * A - along * along));
  p1.copy(s).addScaledVector(d, along).addScaledVector(u, out);
  rotate(a.upper, turn.setFromUnitVectors(n.subVectors(e, s).normalize(), u.subVectors(p1, s).normalize()));
  a.fore.getWorldPosition(e); a.hand.getWorldPosition(w);
  t.copy(s).addScaledVector(d, D);
  rotate(a.fore, turn.setFromUnitVectors(n.subVectors(w, e).normalize(), u.subVectors(t, e).normalize()));
  a.hand.getWorldQuaternion(pw).invert(); rotate(a.hand, turn.copy(goal).multiply(pw));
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
export function holdLong(model, h, gun, { alive, reloading, dt, firing, look = 0, run = 0, fresh }) {
  { const k = fresh ? 1 : 1 - Math.exp(-dt * 10), b = gun.userData.butt; h.aim = (h.aim ?? 1) + ((alive && !reloading ? 1 : 0) - (h.aim ?? 1)) * k; h.carry = (h.carry || 0) + ((firing ? 0 : run) - (h.carry || 0)) * k; h.kick += ((firing ? 1 : 0) - h.kick) * (1 - Math.exp(-dt * (firing ? 40 : 9)));
    if (h.aim > 0.01 && b) { model.getWorldQuaternion(face); aQ.copy(face).multiply(qw.setFromAxisAngle(X, look + 0.02 * h.kick)); aQ.multiply(qw.setFromAxisAngle(Y, 0.5 * h.carry)).multiply(qw.setFromAxisAngle(X, -0.42 * h.carry));
      h.r.upper.getWorldPosition(bP); bP.add(palmR.copy(SEAT).add(palmL.set(-0.02, -0.1, -0.03).multiplyScalar(h.carry)).applyQuaternion(face)); palmR.set(0, -b.y, -Math.max(b.z, 0.25) + 0.015 * h.kick).applyQuaternion(aQ); bP.add(palmR); // (a sawn-off has no stock: held out as if it had)
      bQ.copy(face).invert().multiply(aQ); gun.quaternion.slerp(bQ, h.aim); gun.position.lerp(model.worldToLocal(bP), h.aim); gun.updateMatrixWorld(true); } }
  const k = 1 - Math.exp(-dt * 12), { right, left } = gun.userData.hold; h.fore = (h.fore || 0) + ((alive && !reloading ? 1 : 0) - (h.fore || 0)) * k; h.main = (h.main ?? 1) + ((alive ? 1 : 0) - (h.main ?? 1)) * k;
  gun.updateWorldMatrix(true, false); [h.r, h.l].forEach((a) => { a.was[0].copy(a.upper.quaternion); a.was[1].copy(a.fore.quaternion); a.was[2].copy(a.hand.quaternion); }); h.posed = true;
  gun.getWorldQuaternion(up); pull(h.r, gun.getWorldPosition(palmR), hq.copy(up).multiply(right), h.main); pull(h.l, gun.localToWorld(palmL.copy(gun.userData.leftGrip)), hq.copy(up).multiply(left), h.fore);
  return h.fore;
}

const palmR = V(), palmL = V(), up = Q(), face = Q(), aim = Q(), hq = Q(), mid = V(), X = new THREE.Vector3(1, 0, 0);
// `grip`: the pack's hands in the gun's own space { right, left (turns), leftAt }. `two`: the left hand too (not while reloading)
export function holdPistol(model, h, grip, gun, { alive, look = 0, two, firing, dt }) {
  const k = 1 - Math.exp(-dt * 14);
  h.on += ((alive ? 1 : 0) - h.on) * k; h.left += ((alive && two ? 1 : 0) - h.left) * k;
  h.kick += ((firing ? 1 : 0) - h.kick) * (1 - Math.exp(-dt * (firing ? 40 : 9)));
  model.updateMatrixWorld(true);
  [h.r, h.l].forEach((a) => { a.was[0].copy(a.upper.quaternion); a.was[1].copy(a.fore.quaternion); a.was[2].copy(a.hand.quaternion); }); h.posed = true;
  model.getWorldQuaternion(face);
  h.r.upper.getWorldPosition(mid); h.l.upper.getWorldPosition(palmL); mid.lerp(palmL, 0.5);
  const ahead = up.copy(face).multiply(qw.setFromAxisAngle(X, look)); // up or down, where they look
  aim.copy(ahead).multiply(qw.setFromAxisAngle(X, 0.09 * h.kick)); // a shot lifts it and pushes it back
  palmR.copy(HOLD); palmR.z += 0.025 * h.kick;
  if (h.head) { // bent forward (crouched and walking) the head comes to where the gun is: hold it lower, under the face
    const above = h.head.getWorldPosition(n).y - mid.y; // standing 11 cm, crouched 8, crouched and walking 4
    palmR.y -= 0.14 * Math.min(1, Math.max(0, (0.085 - above) / 0.03)) * h.on;
  }
  palmR.applyQuaternion(ahead).add(mid);
  pull(h.r, palmR, hq.copy(aim).multiply(grip.right), h.on);
  // the gun is in the right hand, wherever that is now (also when the fighter falls)
  h.r.hand.getWorldQuaternion(aim).multiply(hq.copy(h.r.frame).invert()).multiply(hq.copy(grip.right).invert());
  h.r.hand.localToWorld(palmR.copy(h.r.palm));
  palmL.copy(grip.leftAt).applyQuaternion(aim).add(palmR);
  pull(h.l, palmL, hq.copy(aim).multiply(grip.left), h.left);
  gun.quaternion.copy(face).invert().multiply(aim);
  gun.position.copy(model.worldToLocal(palmR));
  gun.scale.setScalar(1);
}
