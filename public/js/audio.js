// Sound effects with Web Audio: the guns are recordings of real ones (public/audio/guns), everything else is synthesized here.
let ctx = null, master = null, noiseBuf = null, verb = null;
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
  // short synthetic room/outdoor tail shared by all gunshots (decaying stereo noise)
  const len = Math.floor(ctx.sampleRate * 1.8), ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const ch = ir.getChannelData(c); for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  verb = ctx.createConvolver(); verb.buffer = ir;
  const wet = ctx.createGain(); wet.gain.value = 0.55;
  verb.connect(wet); wet.connect(master);
  loadSamples();
}

// Recordings (public/audio/guns, made by tools/make_guns.py). Until they are decoded, or if one is missing, the synth below plays.
// Of every gun several shots, so that no two in a row are the same one, and one from further off: mostly its tail, without the crack.
//      how many, how loud, and how much is left of a shot's tail once the same gun has fired again
const SHOTS = { ar: [2, 0.5, 0.3], smg: [3, 0.55, 0.35], lmg: [4, 0.56, 0.3], pistol: [3, 0.6, 0.5], shotgun: [4, 0.8, 0.5], sniper: [2, 0.8, 0.6] };
const SAMPLE_FILES = ['smg_reload', 'ar_reload', 'sniper_bolt', ...Object.entries(SHOTS).flatMap(([w, [n]]) => [...Array(n).keys()].map((k) => `${w}_${k + 1}`).concat(w + '_far'))];
const samples = {};
function loadSamples() {
  for (const n of SAMPLE_FILES) {
    fetch(`/audio/guns/${n}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((b) => ctx.decodeAudioData(b)).then((buf) => { samples[n] = buf; }).catch(() => {});
  }
}
const RELOAD_FOR = { smg: 'smg_reload', pistol: 'smg_reload', ar: 'ar_reload', lmg: 'ar_reload', sniper: 'sniper_bolt' };
function playSample(name, { rate = 1, vol = 1, pan = 0, dist = 0, send = 0.25, delay = 0, vary = 0.04 }) {
  const buf = samples[name]; if (!buf) return false;
  const src = ctx.createBufferSource(); src.buffer = buf;
  src.playbackRate.value = rate * (1 - vary + Math.random() * 2 * vary);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
  lp.frequency.value = dist > 0 ? Math.max(1200, 16000 * (1 - dist / 110)) : 20000;   // far = duller
  const o = out(vol, pan); src.connect(lp); lp.connect(o);
  const sg = ctx.createGain(); sg.gain.value = send; lp.connect(sg); sg.connect(verb);
  src.start(ctx.currentTime + delay);
  return o.gain;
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

// Every gun is three layers: a sharp "crack" (high band, very short), a "body" (mid noise) and a
// "thump" (falling sine), plus a tail sent into the shared reverb. Numbers are per weapon.
const GUN = {
  smg:     { crack: [5200, 0.025], body: [1400, 0.09], thump: [210, 85, 0.07],  tail: 0.35, vol: 0.5,  pitch: 1.12 },
  ar:      { crack: [4200, 0.03],  body: [900, 0.14],  thump: [150, 58, 0.1],   tail: 0.55, vol: 0.68 },
  lmg:     { crack: [3300, 0.035], body: [620, 0.18],  thump: [110, 42, 0.16],  tail: 0.65, vol: 0.78, rattle: true },
  shotgun: { crack: [2600, 0.05],  body: [420, 0.3],   thump: [90, 34, 0.26],   tail: 0.9,  vol: 1.0,  pump: true },
  sniper:  { crack: [7000, 0.05],  body: [520, 0.34],  thump: [80, 28, 0.4],    tail: 1.6,  vol: 1.0,  bolt: true },
  pistol:  { crack: [3600, 0.025], body: [1700, 0.1],  thump: [240, 100, 0.07], tail: 0.4,  vol: 0.55 },
};

// dist in meters (0 = local player), pan -1..1; who: of one shooter's shots only the last one rings out, the next cuts into it
const ringing = new Map(), lastTake = {};
export function playShot(weapon, dist = 0, pan = 0, who = dist > 0 ? weapon : 'me') {
  if (!ctx) return;
  const s = GUN[weapon] || GUN.ar;
  const near = dist <= 0;
  const [takes, loud, left] = SHOTS[weapon] || SHOTS.ar, name = SHOTS[weapon] ? weapon : 'ar';
  const k = 1 + ((lastTake[name] || 0) + Math.floor(Math.random() * (takes - 1))) % takes;
  if (samples[`${name}_${k}`]) {
    lastTake[name] = k;
    const att0 = near ? 1 : Math.max(0.04, 1 / (1 + dist * 0.06)), off = Math.min(1, Math.max(0, (dist - 10) / 45)), delay = dist / 343; // (sound takes its time)
    const vol = loud * att0 * (0.92 + Math.random() * 0.16), send = near ? 0.06 : 0.1 + Math.min(0.3, dist / 200), at = ctx.currentTime + delay, mine = [];
    for (const g of ringing.get(who) || []) { g.gain.cancelScheduledValues(at); g.gain.setTargetAtTime(g.vol * left, at, 0.025); }
    for (const [n, v] of [[`${name}_${k}`, vol * (1 - 0.8 * off)], [name + '_far', vol * 0.9 * off]]) { const gain = v > 0.002 && playSample(n, { vol: v, pan, dist, send, delay, vary: 0.02 }); if (gain) mine.push({ gain, vol: v }); }
    ringing.set(who, mine); if (ringing.size > 40) ringing.delete(ringing.keys().next().value);
    if (near && s.pump) playSample('sniper_bolt', { rate: 1.15, vol: 0.55, delay: 0.5 });
    if (near && s.bolt) playSample('sniper_bolt', { vol: 0.5, delay: 0.62 });
    return;
  }
  const att = near ? 1 : Math.max(0.04, 1 / (1 + dist * 0.06));
  const air = near ? 1 : Math.max(0.18, 1 - dist / 120);          // distance eats the highs first
  const vary = 0.94 + Math.random() * 0.12;                         // no two shots identical
  const o = out(s.vol * att, pan);
  // send to the reverb: far shots are mostly tail
  const send = ctx.createGain(); send.gain.value = Math.min(1, s.tail * (near ? 0.5 : 0.5 + dist / 60));
  o.connect(send); send.connect(verb);
  const p = (s.pitch || 1) * vary;
  noise(o, { dur: s.crack[1], freq: s.crack[0] * air, type: 'highpass', attack: 0.0006, vol: 0.7 * (near ? 1 : 0.8) });
  noise(o, { dur: s.body[1], freq: s.body[0] * air * vary, q: 0.8, attack: 0.001, vol: 0.6 });
  noise(o, { dur: s.body[1] * 2.4, freq: 260 * air, q: 0.5, attack: 0.004, vol: 0.4 });
  tone(o, { f0: s.thump[0] * p, f1: s.thump[1] * p, dur: s.thump[2], vol: 0.8 });
  if (s.rattle) noise(o, { dur: 0.05, freq: 1800 * air, type: 'bandpass', q: 2, vol: 0.35, delay: 0.035 }); // belt-fed clatter
  if (near && s.pump) { // shotgun action
    noise(o, { dur: 0.05, freq: 1800, type: 'bandpass', q: 3, vol: 0.5, delay: 0.42 });
    noise(o, { dur: 0.06, freq: 1300, type: 'bandpass', q: 3, vol: 0.6, delay: 0.55 });
  }
  if (near && s.bolt) { // sniper bolt
    noise(o, { dur: 0.04, freq: 2600, type: 'bandpass', q: 3, vol: 0.45, delay: 0.55 });
    noise(o, { dur: 0.05, freq: 2100, type: 'bandpass', q: 3, vol: 0.55, delay: 0.8 });
  }
}
// a bullet striking near the player: a dull knock on concrete and earth, a ping on metal
let lastKnock = 0;
export function playImpact(surface, dist, pan) {
  if (!ctx || dist > 25 || ctx.currentTime - lastKnock < 0.035) return;
  lastKnock = ctx.currentTime;
  const o = out(0.3 / (1 + dist * 0.22), pan);
  if (surface === 'metal') { const f = 1900 + Math.random() * 1700; tone(o, { f0: f, f1: f * 0.86, dur: 0.16, type: 'triangle', vol: 0.3 }); noise(o, { dur: 0.03, freq: 4200, type: 'highpass', vol: 0.7 }); }
  else { noise(o, { dur: 0.05, freq: surface === 'wood' ? 900 : 1500, type: 'bandpass', q: 1.1, vol: 1 }); noise(o, { dur: 0.16, freq: 3200, type: 'highpass', attack: 0.01, vol: 0.13 }); }
}
// glass: a crack, or the whole pane coming down in splinters that ring on the ground
let lastGlass = 0;
export function playGlass(all, dist = 0) {
  if (!ctx || dist > 60 || ctx.currentTime - lastGlass < 0.04) return; lastGlass = ctx.currentTime;
  const o = out((all ? 0.75 : 0.4) / (1 + dist * 0.12)); noise(o, { dur: all ? 0.12 : 0.05, freq: 3600, type: 'highpass', attack: 0.0006, vol: 1 }); noise(o, { dur: all ? 0.35 : 0.1, freq: 6200, type: 'bandpass', q: 1.4, attack: 0.002, vol: 0.5 });
  for (let i = 0, n = all ? 16 : 3; i < n; i++) { const f = 2400 + Math.random() * 5200; tone(o, { f0: f, f1: f * 0.985, dur: 0.05 + Math.random() * 0.16, type: 'sine', vol: 0.09 + Math.random() * 0.13, delay: all ? 0.02 + Math.random() ** 1.6 * 0.75 : Math.random() * 0.06 }); }
}
let lastSplash = 0;
export function playSplash(dist = 0, big = 1) {
  if (!ctx || dist > 45 || ctx.currentTime - lastSplash < 0.04) return; lastSplash = ctx.currentTime;
  const o = out(0.5 * big / (1 + dist * 0.16)); noise(o, { dur: 0.09, freq: 900, type: 'bandpass', q: 0.8, attack: 0.001, vol: 1 }); noise(o, { dur: 0.3, freq: 2600, type: 'bandpass', q: 0.7, attack: 0.02, vol: 0.45 });
  for (let i = 0; i < 4; i++) { const f = 500 + Math.random() * 700; tone(o, { f0: f, f1: f * 1.7, dur: 0.05, type: 'sine', vol: 0.16, delay: 0.08 + Math.random() * 0.25 }); } // drops falling back
}
// a big fire, as loud as 0..1, for as long as it is called with more than nought: its roar, and crackling over it
let roar = null, nextCrack = 0;
export function playFire(level) {
  if (!ctx || (!roar && level < 0.01)) return;
  if (!roar) { const src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain(); src.buffer = noiseBuf; src.loop = true; src.playbackRate.value = 0.55; lp.type = 'lowpass'; lp.frequency.value = 420; g.gain.value = 0; src.connect(lp); lp.connect(g); g.connect(master); src.start(); roar = { src, g }; }
  const t = ctx.currentTime; roar.g.gain.setTargetAtTime(level * 0.55, t, 0.15);
  if (level > 0.05 && t > nextCrack) { nextCrack = t + 0.03 + Math.random() * 0.16; noise(out(level * 0.3 * (0.3 + Math.random())), { dur: 0.018 + Math.random() * 0.03, freq: 1400 + Math.random() * 3000, type: 'bandpass', q: 1.2, attack: 0.0006, vol: 1 }); }
  if (level < 0.01 && roar.g.gain.value < 0.003) { roar.src.stop(); roar = null; }
}
// a bullet passing close by the head: a sharp crack and its hiss
let lastWhiz = 0;
export function playWhiz(near, pan) {
  if (!ctx || ctx.currentTime - lastWhiz < 0.05) return;
  lastWhiz = ctx.currentTime;
  const o = out(0.42 * near, pan);
  noise(o, { dur: 0.025, freq: 3800, type: 'highpass', attack: 0.0006, vol: 0.9 });
  noise(o, { dur: 0.14, freq: 2300 + Math.random() * 900, type: 'bandpass', q: 3, attack: 0.012, vol: 0.7 });
}
// empty cases landing beside the player
export function playCase(delay) {
  if (!ctx) return;
  const o = out(0.05, 0.35), f = 3600 + Math.random() * 1500;
  for (const [d, v] of [[0, 1], [0.07, 0.5], [0.11, 0.3]]) tone(o, { f0: f, f1: f * 0.97, dur: 0.05, type: 'triangle', vol: v, delay: delay + d });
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
  const o = out(0.55); // a heavy, dull thud of the body
  noise(o, { dur: 0.09, freq: 700, vol: 0.9, attack: 0.001 });
  noise(o, { dur: 0.2, freq: 220, vol: 0.9, attack: 0.004 });
  tone(o, { f0: 130, f1: 48, dur: 0.16, vol: 0.7 });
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
export function playReload(weapon) {
  if (!ctx) return;
  const n = RELOAD_FOR[weapon];
  if (n && playSample(n, { vol: 0.7, send: 0.08 })) return;
  const o = out(0.35);
  noise(o, { dur: 0.05, freq: 3000, type: 'highpass', vol: 0.7 });
  noise(o, { dur: 0.06, freq: 2500, type: 'highpass', vol: 0.8, delay: 0.35 });
  noise(o, { dur: 0.05, freq: 2000, type: 'highpass', vol: 0.9, delay: 0.7 });
}
export function playEmpty() {
  if (!ctx) return;
  noise(out(0.3), { dur: 0.03, freq: 4000, type: 'highpass', vol: 0.6 });
}
// A boot on gritty concrete: a soft, low heel thud (slow attack, no click), then the sole rolling over grit, a
// quiet scuff a moment later. Every step a little different, alternating feet slightly left and right.
let stepSide = 1;
export function playStep(vol = 0.18) {
  if (!ctx) return;
  stepSide = -stepSide;
  const o = out(vol * (0.85 + Math.random() * 0.3), stepSide * 0.12);
  noise(o, { dur: 0.11 + Math.random() * 0.04, freq: 150 + Math.random() * 70, q: 0.7, attack: 0.009, vol: 1.1 });          // heel
  tone(o, { f0: 95 + Math.random() * 20, f1: 55, dur: 0.07, vol: 0.35 });                                                    // weight landing
  noise(o, { dur: 0.09 + Math.random() * 0.05, freq: 1700 + Math.random() * 900, type: 'bandpass', q: 1.4, attack: 0.02, vol: 0.13 + Math.random() * 0.08, delay: 0.025 + Math.random() * 0.02 }); // grit under the sole
}
export function playThrow() {
  if (!ctx) return;
  noise(out(0.3), { dur: 0.2, freq: 1200, type: 'bandpass', q: 0.8, vol: 0.6, attack: 0.03 });
}
export function playSwitch() {
  if (!ctx) return;
  noise(out(0.25), { dur: 0.06, freq: 2500, type: 'highpass', vol: 0.7 });
}
// a match is won: three steps up to a held chord, over one hit
export function playVictory() {
  if (!ctx) return; const o = out(.5), s = ctx.createGain(); s.gain.value = .5; o.connect(s); s.connect(verb);
  noise(o, { dur: .5, freq: 260, vol: .9, attack: .004 }); tone(o, { f0: 95, f1: 42, dur: .6, vol: .9 });
  for (const [at, dur, notes] of [[.10, .24, [196, 293.7]], [.30, .24, [261.6, 392]], [.50, 2.4, [130.8, 261.6, 329.6, 392, 523.3]]]) for (const f of notes) for (const d of [.997, 1.003]) tone(o, { f0: f * d, f1: f * d, dur, type: 'triangle', vol: .20, delay: at });
}
// and lost: two steps down, and the ground under it
export function playDefeat() {
  if (!ctx) return; const o = out(.5), s = ctx.createGain(); s.gain.value = .5; o.connect(s); s.connect(verb);
  noise(o, { dur: 1.6, freq: 150, vol: .9, attack: .01 }); tone(o, { f0: 70, f1: 34, dur: 1.8, vol: .9 });
  for (const [at, dur, notes] of [[.10, .55, [220, 261.6]], [.60, .55, [196, 233.1]], [1.10, 2.2, [82.4, 164.8, 196]]]) for (const f of notes) for (const d of [.996, 1.004]) tone(o, { f0: f * d, f1: f * d * .995, dur, type: 'triangle', vol: .22, delay: at });
}
export function playUi() {
  if (!ctx) return;
  tone(out(0.2), { f0: 700, f1: 900, dur: 0.06, type: 'triangle', vol: 0.4 });
}

// ---------- a mission's war around the player: wind, guns far off, the alarm, the helicopter, the radio in its room ----------
const pannedLoop = () => { const g = ctx.createGain(), p = ctx.createStereoPanner(); g.gain.value = 0; g.connect(p); p.connect(master); return { g, p }; };
const hiss = (dest, type, freq, q, vol) => { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol; s.connect(f); f.connect(g); g.connect(dest); s.start(); return { s, g, f }; };
const swing = (param, hz, depth, type = 'sine') => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = hz; g.gain.value = depth; o.connect(g); g.connect(param); o.start(); return o; };
let war = null;
export function startWar() {
  if (!ctx || war) return; const all = [], wind = pannedLoop(), heli = pannedLoop(), siren = pannedLoop(), radio = pannedLoop();
  const w = hiss(wind.g, 'bandpass', 320, 0.6, 1); all.push(w.s, swing(w.f.frequency, 0.07, 140), swing(w.g.gain, 0.11, 0.4));
  // rotor: every blade that passes is a beat of low air; the turbine whistles over it
  const beat = hiss(heli.g, 'lowpass', 190, 1.2, 1.1), swish = hiss(heli.g, 'bandpass', 900, 0.8, 0.22), whine = ctx.createOscillator(), wg = ctx.createGain(); whine.type = 'triangle'; whine.frequency.value = 1240; wg.gain.value = 0.025; whine.connect(wg); wg.connect(heli.g); whine.start();
  all.push(beat.s, swish.s, whine, swing(beat.g.gain, 11.5, 1.1, 'sawtooth'), swing(swish.g.gain, 11.5, 0.2, 'sawtooth'));
  const horn = ctx.createOscillator(), hf = ctx.createBiquadFilter(); horn.type = 'sawtooth'; horn.frequency.value = 520; hf.type = 'lowpass'; hf.frequency.value = 1500; horn.connect(hf); hf.connect(siren.g); horn.start(); all.push(horn, swing(horn.frequency, 0.22, 170));
  const cr = hiss(radio.g, 'bandpass', 1900, 2.5, 0.5); all.push(cr.s, swing(cr.g.gain, 3.1, 0.3, 'square'), swing(cr.f.frequency, 0.6, 500));
  war = { all, wind, heli, siren, radio, gun: ctx.currentTime + 4, on: null };
}
export function stopWar() { if (!war) return; for (const k of ['wind', 'heli', 'siren', 'radio']) { war[k].g.gain.cancelScheduledValues(0); war[k].g.disconnect(); war[k].p.disconnect(); } for (const s of war.all) s.stop(); war = null; }
// heli, siren, radio: null (silent) or { d: metres, pan }
export function warAround({ heli, siren, radio }) {
  if (!war) return; const t = ctx.currentTime, set = (k, v, pan = 0) => { war[k].g.gain.setTargetAtTime(v, t, 0.25); war[k].p.pan.setTargetAtTime(pan, t, 0.1); };
  set('wind', 0.055); set('heli', heli ? 0.75 / (1 + (heli.d / 22) ** 1.6) : 0, heli?.pan);
  if (siren && !war.on) war.on = t; if (!siren) war.on = null; set('siren', siren && t - war.on < 24 ? 0.1 / (1 + siren.d / 45) : 0, siren?.pan); // it howls for a while, then everybody knows
  set('radio', radio && radio.d < 14 ? 0.07 * (1 - radio.d / 14) ** 2 : 0, radio?.pan);
  if (t > war.gun) { war.gun = t + 5 + Math.random() * 16; const o = out(0.05 + Math.random() * 0.07, Math.random() * 1.4 - 0.7), n = 1 + Math.floor(Math.random() * 3); for (let k = 0; k < n; k++) { const delay = k * (0.35 + Math.random() * 0.5); tone(o, { f0: 62, f1: 26, dur: 1.1, vol: 1, delay }); noise(o, { dur: 1.7, freq: 130, attack: 0.05, vol: 1.2, delay }); } } // artillery behind the hills
}
export function playSnip() { if (!ctx) return; const o = out(0.4); noise(o, { dur: 0.05, freq: 3200, type: 'bandpass', q: 3, vol: 1 }); noise(o, { dur: 0.25, freq: 5200, type: 'highpass', vol: 0.35, delay: 0.05 }); tone(o, { f0: 190, f1: 60, dur: 0.35, type: 'square', vol: 0.14, delay: 0.06 }); }
export function playPaper() { if (!ctx) return; const o = out(0.3); for (const delay of [0, 0.09, 0.2]) noise(o, { dur: 0.11, freq: 2600 + Math.random() * 1500, type: 'bandpass', q: 0.7, attack: 0.02, vol: 0.5, delay }); }
