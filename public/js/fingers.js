// The outfits' hands are one stiff piece, fingers stretched. This gives each hand two joints across all four fingers
// (knuckles and middle joints), so that it can close around a gun. Called by dress() while it binds an outfit.
import * as THREE from 'three';

const KNUCKLE = 0.5, MIDDLE = 0.73, SOFT = 0.07; // along the hand, wrist 0, fingertips 1; how wide a joint bends
const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

// `bones` and `inv` are the new skeleton's (extended here), `hands` { Left: index, Right: index } into them
export function addFingers(mesh, bones, inv, hands) {
  const g = mesh.geometry, made = {}, v = new THREE.Vector3(), first = bones.length;
  const { position: pos, skinIndex: si, skinWeight: sw } = g.attributes;
  const done = g.userData.fingers ||= {}; // the outfit's geometry is shared by all who wear it: its weights are split once
  ['Left', 'Right'].forEach((side, n) => {
    const at = hands[side], hand = bones[at], part = (name) => hand?.children.find((b) => b.isBone && b.name.endsWith('Hand' + name));
    const middle = part('Middle1'), index = part('Index1'), pinky = part('Pinky1'); if (!middle || !index || !pinky) return;
    const f = middle.position.clone().normalize(), a = index.position.clone().sub(pinky.position); a.addScaledVector(f, -a.dot(f)).normalize();
    const toHand = inv[at].clone().multiply(mesh.bindMatrix), id = first + n * 2;
    if (!done[side]) {
      const own = []; let far = 0; const mid = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === at && sw.getComponent(i, k) > 0.3) {
        v.fromBufferAttribute(pos, i).applyMatrix4(toHand); const x = v.dot(f); own.push([i, k, x]); far = Math.max(far, x); break;
      }
      if (!own.length) return;
      let count = 0;
      for (const [i, k, x] of own) {
        const t = x / far, one = smooth(KNUCKLE - SOFT, KNUCKLE + SOFT, t), two = smooth(MIDDLE - SOFT, MIDDLE + SOFT, t); if (!one) continue;
        mid.add(v.fromBufferAttribute(pos, i).applyMatrix4(toHand)); count++;
        // the hand's share goes to one or two of: hand, first joint, second joint
        const w = sw.getComponent(i, k), [b0, b1, mix] = two > 0 ? [id, id + 1, two] : [at, id, one];
        let free = k === 0 ? 1 : 0; for (let j = 0; j < 4; j++) if (j !== k && sw.getComponent(i, j) < sw.getComponent(i, free)) free = j;
        const lost = sw.getComponent(i, free);
        si.setComponent(i, k, b0); sw.setComponent(i, k, (w + lost) * (1 - mix)); si.setComponent(i, free, b1); sw.setComponent(i, free, (w + lost) * mix);
      }
      // the same outfit cut off at the wrists, for a fighter who wears the hands that came with his gun
      const t = new Float32Array(pos.count).fill(-1); for (const [i, , x] of own) t[i] = x / far; const I = (g.userData.bare || g).index?.array || Uint32Array.from({ length: pos.count }, (_, i) => i), rest = [];
      for (let k = 0; k < I.length; k += 3) if (!(t[I[k]] > 0.1 && t[I[k + 1]] > 0.1 && t[I[k + 2]] > 0.1)) rest.push(I[k], I[k + 1], I[k + 2]);
      const bare = g.userData.bare || new THREE.BufferGeometry(); for (const a in g.attributes) bare.setAttribute(a, g.attributes[a]); bare.setIndex(rest); bare.boundingSphere = g.boundingSphere; bare.boundingBox = g.boundingBox; g.userData.bare = bare;
      mid.divideScalar(count || 1); mid.addScaledVector(f, -mid.dot(f)); // the joints run through the middle of the fingers
      done[side] = { far, mid }; si.needsUpdate = sw.needsUpdate = true;
    }
    const { far, mid } = done[side], one = new THREE.Bone(), two = new THREE.Bone();
    one.name = `curl${side}1`; two.name = `curl${side}2`;
    one.position.copy(f).multiplyScalar(far * KNUCKLE).add(mid); two.position.copy(f).multiplyScalar(far * (MIDDLE - KNUCKLE));
    hand.add(one); one.add(two);
    const back = new THREE.Matrix4().makeTranslation(-one.position.x, -one.position.y, -one.position.z).multiply(inv[at]);
    bones.push(one, two); inv.push(back, new THREE.Matrix4().makeTranslation(-two.position.x, -two.position.y, -two.position.z).multiply(back));
    made[side] = { one, two, axis: a.multiplyScalar(side === 'Right' ? 1 : -1) }; // turning about it brings the fingers to the palm
  });
  return made;
}

// closes a hand: how far each joint turns (radians)
export function curl(hand, a, b) { if (hand) { hand.one.quaternion.setFromAxisAngle(hand.axis, a); hand.two.quaternion.setFromAxisAngle(hand.axis, b); } }
