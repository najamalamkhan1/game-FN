// The small map at the top left: the map from above, drawn from the boxes that stop a player, turned so that ahead is up.
// Shown are one's own team, and an enemy for a moment after a shot: a shot is heard. Free for all: only who shoots.
const PX = 6, LEVELS = [[-0.8, 99], [-99, -0.8]]; // pixels to the metre; the street, and what lies under it
const SHOWN = 26, HEARD = 1.6; // metres from the middle to the edge; seconds
export class MiniMap {
  constructor(canvas, map) { this.c = canvas; this.g = canvas.getContext('2d'); this.map = map; this.plans = []; this.last = 0; }
  plan(level) { // drawn once, when first needed
    if (this.plans[level]) return this.plans[level];
    const [low, high] = LEVELS[level], H = this.map.half, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = H * 2 * PX;
    const floor = level ? this.map.floor : 0;
    const at = (b, grow = 0) => g.fillRect((b[0] + H) * PX - grow, (b[2] + H) * PX - grow, (b[3] - b[0]) * PX + 2 * grow, (b[5] - b[2]) * PX + 2 * grow);
    g.fillStyle = 'rgba(196,204,207,.17)'; if (!level) g.fillRect(0, 0, c.width, c.height);
    const here = this.map.boxes.filter((b) => b[1] >= low && b[1] < high), tall = here.filter((b) => b[4] - floor > 0.5 && b[1] - floor < 1.6);
    if (level) { for (const b of here) if (b[4] - floor < 0.5) at(b); }
    g.fillStyle = 'rgba(240,244,244,.5)'; for (const b of tall) at(b, 1.5);
    g.fillStyle = 'rgba(70,79,85,.96)'; for (const b of tall) at(b);
    g.fillStyle = 'rgba(112,123,129,.96)'; for (const b of tall) if (b[4] - floor < 1.5) at(b); // what one can look over
    return this.plans[level] = c;
  }
  draw(t, me, others) { // me: { x, y, z, yaw }; others: [{ x, z, yaw, us, shot }]
    if (t - this.last < 0.033) return; this.last = t;
    const size = Math.round(this.c.clientWidth * Math.min(2, devicePixelRatio || 1)); if (!size) return; if (this.c.width !== size) this.c.width = this.c.height = size;
    const g = this.g, R = size / 2, k = R / SHOWN, H = this.map.half, p = this.plan(me.y < -0.8 && this.map.floor < -0.8 ? 1 : 0);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, size, size); g.translate(R, R); g.rotate(me.yaw); g.scale(k, k); g.translate(-me.x, -me.z); g.drawImage(p, -H, -H, H * 2, H * 2);
    const cos = Math.cos(me.yaw), sin = Math.sin(me.yaw), s = size / 34, edge = R - s * 1.6;
    for (const o of others) {
      const age = o.us ? 0 : t - o.shot; if (age > HEARD) continue;
      let x = (o.x - me.x) * k, z = (o.z - me.z) * k; [x, z] = [x * cos - z * sin, x * sin + z * cos];
      const far = Math.max(Math.abs(x), Math.abs(z)); if (far > edge) { if (!o.us && far > edge * 1.6) continue; x *= edge / far; z *= edge / far; }
      g.setTransform(1, 0, 0, 1, R + x, R + z); g.globalAlpha = o.us ? 1 : 1 - Math.max(0, age - HEARD * 0.5) / (HEARD * 0.5); g.fillStyle = o.us ? '#5cbcf5' : '#ff4a3d'; g.strokeStyle = 'rgba(8,11,13,.85)'; g.lineWidth = size / 170;
      if (o.us) { g.rotate(me.yaw - o.yaw); arrow(g, s); } else { g.beginPath(); g.arc(0, 0, s * 0.95, 0, 7); g.fill(); g.stroke(); }
    }
    g.globalAlpha = 1; g.setTransform(1, 0, 0, 1, R, R); const see = g.createLinearGradient(0, 0, 0, -R * 0.8); see.addColorStop(0, 'rgba(255,255,255,.26)'); see.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = see; g.beginPath(); g.moveTo(0, 0); g.lineTo(-R * 0.62, -R * 0.8); g.lineTo(R * 0.62, -R * 0.8); g.fill();
    g.fillStyle = '#fff'; g.strokeStyle = 'rgba(8,11,13,.9)'; g.lineWidth = size / 150; arrow(g, s * 1.15);
  }
}
function arrow(g, s) { g.beginPath(); g.moveTo(0, -s * 1.35); g.lineTo(s * 0.95, s); g.lineTo(0, s * 0.5); g.lineTo(-s * 0.95, s); g.closePath(); g.fill(); g.stroke(); }
