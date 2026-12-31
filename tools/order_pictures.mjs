// The two pictures of the mission's order screen (public/js/mission.js: order), into public/images/missions/: the target, taken in the
// game, and the staff's map, drawn from the boxes. Run after a change of Dead Front or of the commander's uniform: node tools/order_pictures.mjs
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '../../Industrial-District/test/node_modules/playwright-core/index.mjs';

const PORT = 39186, OUT = 'public/images/missions'; mkdirSync(OUT, { recursive: true });
const server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, FIRELINE_TEST_MAPS: '1', PORT, FIRELINE_HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const save = (name, url) => writeFileSync(`${OUT}/${name}.webp`, Buffer.from(url.split(',')[1], 'base64'));
try {
  await new Promise((r) => server.stdout.once('data', r));
  const p = await browser.newPage({ viewport: { width: 720, height: 1000 } }); p.on('pageerror', (e) => console.log('page error', e.message));
  await p.addInitScript(() => localStorage.setItem('fl_settings', JSON.stringify({ gfx: 'ultra', fov: 60 })));
  await p.goto(`http://127.0.0.1:${PORT}/?nolock=1&nointro=1&map=deadfront`); await p.waitForFunction(() => window.__warmed && !document.getElementById('btnPlay').disabled, null, { timeout: 120e3 });
  await p.click('#btnPlay'); await p.click('#orGo'); await p.waitForFunction(() => __game.alive, null, { timeout: 30e3 });
  await p.evaluate(async () => {
    const { makePlayer, setPlayerGun, posePlayer } = await import('/js/models.js'); const { rankBoards } = await import('/js/characterModels.js'); document.getElementById('hud').style.visibility = 'hidden'; const at = [76.4, 0, 2.6], eye = [77.2, 1.62, 4.3];
    const m = rankBoards(makePlayer(0xffffff, 'atlas', 'iron')); setPlayerGun(m, 'lmg'); m.position.set(...at); m.rotation.y = Math.atan2(at[0] - eye[0], at[2] - eye[2]) + 0.35; __scene.add(m);
    let n = 0; const go = () => { posePlayer(m, { speed: 0, crouch: false, pitch: 0, dt: 0.016, alive: true }); if (n++ < 300) requestAnimationFrame(go); }; go();
    window.__fly = { x: eye[0], y: eye[1], z: eye[2], yaw: Math.atan2(eye[0] - at[0], eye[2] - at[2]), pitch: -0.13 };
  });
  await p.waitForTimeout(2500); const shot = (await p.screenshot({ type: 'png' })).toString('base64');
  const webp = (b64, w, h) => p.evaluate(async ([b, w, h]) => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode(); const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.filter = 'grayscale(.55) contrast(1.1) brightness(1.15)'; x.drawImage(i, 0, 0, w, h); return c.toDataURL('image/webp', 0.86); }, [b64, w, h]);
  save('iron-target', await webp(shot, 576, 800));
  save('deadfront-map', await p.evaluate(async () => {
    const { MAP_BOXES, HOUSES, PLACES: P } = await import('/shared/deadfront.js'), K = 6, c = document.createElement('canvas'); c.width = 200 * K; c.height = 112 * K; const x = c.getContext('2d'), X = (v) => (v + 100) * K, Z = (v) => (v + 56) * K; await document.fonts.ready;
    x.fillStyle = '#c9bd9c'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#bdb296'; x.fillRect(X(26.5), 0, 999, 999); x.strokeStyle = 'rgba(60,70,70,.22)'; for (let v = -100; v <= 100; v += 20) { x.strokeRect(X(v), 0, 0, 999); x.strokeRect(0, Z(v), 1300, 0); }
    x.fillStyle = '#aca184'; x.fillRect(X(-42), Z(-3.6), 68 * K, 7.2 * K); x.fillStyle = '#9b8e6d'; for (const h of HOUSES) x.fillRect(X(h.box[0]), Z(h.box[1]), (h.box[2] - h.box[0]) * K, (h.box[3] - h.box[1]) * K); x.fillRect(X(40), Z(34), 26 * K, 16.4 * K);
    x.fillStyle = '#4b4334'; for (const [a, y, b, d, , f, t] of MAP_BOXES) if (y < 1 && !/boundary/.test(t)) x.fillRect(X(a), Z(b), Math.max(2, (d - a) * K), Math.max(2, (f - b) * K));
    const word = (s, a, b, col = '#1d1b17', size = 25) => { x.font = `800 ${size}px Archivo, sans-serif`; x.textAlign = 'center'; x.lineWidth = 6; x.strokeStyle = '#d6cbad'; x.lineJoin = 'round'; x.strokeText(s, X(a), Z(b)); x.fillStyle = col; x.fillText(s, X(a), Z(b)); };
    const ring = (a, b, r, col) => { x.strokeStyle = col; x.lineWidth = 5; x.beginPath(); x.arc(X(a), Z(b), r * K, 0.3, 6.8); x.stroke(); };
    const red = '#a3231a', blue = '#1f4a86'; ring(P.start[0], P.start[1], 2.6, blue); word('You', -91, 13, blue); ring(P.radio[0], P.radio[1], 5, blue); word('Radio room', 3, 33, blue); ring(P.alarm[0], P.alarm[1], 4, blue); word('Alarm', 35, -21.5, blue); ring(P.out[0], P.out[1] - 1, 3, blue); word('Way out', 86, 44, blue);
    for (const s of P.commander) { x.font = '900 46px Archivo, sans-serif'; x.textAlign = 'center'; x.fillStyle = red; x.strokeStyle = '#d6cbad'; x.lineWidth = 7; x.strokeText('?', X(s.at[0]), Z(s.at[1]) + 16); x.fillText('?', X(s.at[0]), Z(s.at[1]) + 16); } ring(...P.helipad, 7, red); word('Helipad', P.helipad[0], P.helipad[1] + 14, red); word('Sniper', -52, 32, red);
    return c.toDataURL('image/webp', 0.85);
  }));
} finally { await browser.close(); server.kill(); }
