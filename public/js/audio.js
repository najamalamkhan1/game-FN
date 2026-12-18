// Synthesized sound effects with Web Audio (no audio files).
let ctx = null, master = null, noiseBuf = null;
export const audioSettings = { volume: 0.6 };

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain();
  master.gain.value = audioSettings.volume;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp); comp.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function setVolume(v) { audioSettings.volume = v; if (master) master.gain.value = v; }

function out(vol, pan) {
  const g = ctx.createGain(); g.gain.value = vol;
  if (pan && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
    g.connect(p); p.connect(master);
  } else g.connect(master);
  return g;
}
function noise(dest, { dur, freq, q = 1, type = 'lowpass', attack = 0.002, vol = 1, delay = 0 }) {
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(dest);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
}
function tone(dest, { f0, f1, dur, type = 'sine', vol = 1, delay = 0 }) {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest);
  o.start(t); o.stop(t + dur + 0.02);
}

const GUN = {
  smg: { freq: 2600, dur: 0.11, thump: 140, vol: 0.55 },
  ar: { freq: 1900, dur: 0.16, thump: 110, vol: 0.7 },
  lmg: { freq: 1500, dur: 0.18, thump: 95, vol: 0.75 },
  shotgun: { freq: 1100, dur: 0.32, thump: 70, vol: 0.95 },
  sniper: { freq: 1300, dur: 0.5, thump: 60, vol: 1.0 },
  pistol: { freq: 2300, dur: 0.12, thump: 160, vol: 0.55 },
};

// dist in meters (0 = local player), pan -1..1
export function playShot(weapon, dist = 0, pan = 0) {
  if (!ctx) return;
  const s = GUN[weapon] || GUN.ar;
  const att = dist <= 0 ? 1 : Math.max(0.03, 1 / (1 + dist * 0.06));
  const muffle = dist <= 0 ? 1 : Math.max(0.25, 1 - dist / 140);
  const o = out(s.vol * att, pan);
  noise(o, { dur: s.dur, freq: s.freq * muffle, q: 0.7, vol: 1 });
  noise(o, { dur: s.dur * 1.8, freq: 600 * muffle, q: 0.5, vol: 0.5 });
  tone(o, { f0: s.thump * 2, f1: s.thump * 0.6, dur: 0.12, vol: 0.9 });
  if (weapon === 'sniper' && dist <= 0) noise(o, { dur: 0.08, freq: 3000, type: 'highpass', vol: 0.3, delay: 0.45 });
}
export function playHit(head) {
  if (!ctx) return;
  const o = out(0.5);
  tone(o, { f0: head ? 1800 : 1200, f1: head ? 1500 : 900, dur: 0.07, type: 'square', vol: 0.25 });
  if (head) tone(o, { f0: 2400, f1: 2200, dur: 0.12, type: 'sine', vol: 0.3, delay: 0.03 });
}
export function playKill() {
  if (!ctx) return;
  const o = out(0.5);
  tone(o, { f0: 600, f1: 600, dur: 0.12, type: 'triangle', vol: 0.5 });
  tone(o, { f0: 900, f1: 900, dur: 0.18, type: 'triangle', vol: 0.5, delay: 0.08 });
}
export function playHurt() {
  if (!ctx) return;
  const o = out(0.5);
  noise(o, { dur: 0.15, freq: 500, vol: 0.8 });
  tone(o, { f0: 220, f1: 120, dur: 0.15, type: 'sawtooth', vol: 0.15 });
}
export function playExplosion(dist, pan) {
  if (!ctx) return;
  const att = Math.max(0.05, 1 / (1 + dist * 0.05));
  const o = out(1.2 * att, pan);
  noise(o, { dur: 1.2, freq: 900, vol: 1, attack: 0.005 });
  noise(o, { dur: 1.6, freq: 180, vol: 1, attack: 0.01 });
  tone(o, { f0: 90, f1: 30, dur: 0.9, vol: 1 });
}
export function playSmoke(dist, pan) {
  if (!ctx) return;
  const att = Math.max(0.05, 1 / (1 + dist * 0.07));
  noise(out(0.6 * att, pan), { dur: 2.5, freq: 2500, type: 'bandpass', q: 0.4, vol: 0.6, attack: 0.08 });
}
export function playReload() {
  if (!ctx) return;
  const o = out(0.35);
  noise(o, { dur: 0.05, freq: 3000, type: 'highpass', vol: 0.7 });
  noise(o, { dur: 0.06, freq: 2500, type: 'highpass', vol: 0.8, delay: 0.35 });
  noise(o, { dur: 0.05, freq: 2000, type: 'highpass', vol: 0.9, delay: 0.7 });
}
export function playEmpty() {
  if (!ctx) return;
  noise(out(0.3), { dur: 0.03, freq: 4000, type: 'highpass', vol: 0.6 });
}
export function playStep(vol = 0.18) {
  if (!ctx) return;
  noise(out(vol), { dur: 0.08, freq: 350 + Math.random() * 150, vol: 0.8 });
}
export function playThrow() {
  if (!ctx) return;
  noise(out(0.3), { dur: 0.2, freq: 1200, type: 'bandpass', q: 0.8, vol: 0.6, attack: 0.03 });
}
export function playSwitch() {
  if (!ctx) return;
  noise(out(0.25), { dur: 0.06, freq: 2500, type: 'highpass', vol: 0.7 });
}
export function playUi() {
  if (!ctx) return;
  tone(out(0.2), { f0: 700, f1: 900, dur: 0.06, type: 'triangle', vol: 0.4 });
}
