// Shots over good and bad internet lines: does a bullet that was right on the shooter's screen count? node tools/check_line.mjs
// One player walks to and fro 15 m away, another shoots at what their own page would show (others_motion.js), and all messages
// take as long as the line needs, in order. The street is empty here: only the time counts. About 10 s.
import { Room } from '../server/room.js';
import { loadMap } from '../shared/maps.js';

const now = () => performance.now() / 1000, wait = (s) => new Promise((r) => setTimeout(r, s * 1000)), map = await loadMap('factory');
// one direction of a line: half the ping, some unevenness, now and then nothing for `stall` seconds; what was sent first arrives first
function way(ping, uneven, stall, to) {
  let last = 0; const t0 = now(), off = Math.random() * 2;
  return (m) => {
    let at = now() + ping / 2 + Math.random() * uneven; const k = (at - t0 + off) % 2; if (k < stall) at += stall - k;
    last = Math.max(at, last); setTimeout(to, (last - now()) * 1000, m);
  };
}
let n = 0, bad = 0;
async function line(name, ping, uneven, stall, least) {
  const page = await import(`../public/js/others_motion.js?${++n}`), room = new Room({ code: 'LINE' + n, map, mode: 'tdm', isPrivate: true, botCount: 0 }), OWN = 500; // the page's clock is another one
  room.map = { ...map, floor: 0, boxes: Object.assign([], { floor: 0 }) }; room.map.shots = room.map.boxes; // (the street itself: nobody may hang in the air)
  const buf = []; let hits = 0, counted = 0, me, you, fired = 0; const clock = () => now() + OWN;
  const toMe = way(ping, uneven, stall, (s) => {
    const m = JSON.parse(s);
    if (m.t === 'ping') up({ t: 'pong', ts: m.ts });
    if (m.t === 'shot') { counted++; if (m.e[0][3] === 1) hits++; }
    if (m.t === 'snap') { page.heard(clock(), m.ts); const p = m.p.find((q) => q[0] === 'you'); if (p) buf.push({ t: m.ts - p[9] / 1000, x: p[1], y: p[2], z: p[3] }); }
  });
  const up = way(ping, uneven, stall, (m) => room.handle(me, m)), yours = way(0.04, 0.01, 0, (m) => room.handle(you, m));
  me = room.addHuman({ id: 'me', name: 'me', ws: { readyState: 1, bufferedAmount: 0, send: toMe } }, 'A'); you = room.addHuman({ id: 'you', name: 'you', ws: { readyState: 1, bufferedAmount: 0, send() {} } }, 'B');
  for (const p of [me, you]) { p.alive = true; p.history = []; } Object.assign(me.body, { x: 0, y: 0, z: 0 }); Object.assign(you.body, { x: 0, y: 0, z: 15 });
  let gone = false, x = 0, dir = 1; const T = setInterval(() => {
    if (gone) return; x += dir * 0.3; if (Math.abs(x) > 4) dir = -Math.sign(x); you.hp = me.hp = 1e6; me.mags[me.primary] = 30;
    yours({ t: 'state', x, y: 0, z: 15, yaw: 0, pitch: 0, g: 1, at: now() + 90 }); up({ t: 'state', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, g: 1, at: clock() });
  }, 50);
  await wait(2.5); let next = now(); const end = next + 5;
  while (now() < end) {
    await wait(0.005); if (now() < next) continue; next += 0.1;
    const rt = page.seen(clock()), p = page.where(buf, rt, {}); fired++;
    up({ t: 'shoot', weapon: me.primary, o: [0, 1.62, 0], d: [[p.x, 1 - 1.62, 15]], seen: rt });
  }
  await wait(ping + stall + 0.3); gone = true; clearInterval(T); room.destroy();
  const ok = hits / fired >= least; if (!ok) bad++;
  console.log(ok ? 'ok ' : 'BAD', name.padEnd(44), `fired ${fired}, counted ${counted}, hit ${hits}`);
}
await Promise.all([
  line('near: ping 40 ms', 0.04, 0.005, 0, 0.95),
  line('usual: 120 ms, uneven by 30', 0.12, 0.03, 0, 0.95),
  line('far: 250 ms, uneven by 60', 0.25, 0.06, 0, 0.9),
  line('very far: 330 ms, uneven by 40', 0.33, 0.04, 0, 0.9),
  line('poor: 120 ms, stands still 0.3 s in every 2', 0.12, 0.03, 0.3, 0.7),
]);
console.log(bad ? `${bad} wrong` : 'shots count'); process.exit(bad ? 1 : 0);
