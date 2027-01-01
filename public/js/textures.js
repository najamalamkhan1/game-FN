// Procedural canvas textures (no external image files).
import * as THREE from 'three';

function canvas(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  // here and wherever a canvas becomes a texture: kept in ordinary memory, or it is blank after the graphics driver restarts
  return [c, c.getContext('2d', { willReadFrequently: true })];
}
function noise(ctx, size, amount, alpha = 0.08) {
  for (let i = 0; i < amount; i++) {
    const v = Math.random() < 0.5 ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${Math.random() * alpha})`;
    const s = 1 + Math.random() * 3;
    ctx.fillRect(Math.random() * size, Math.random() * size, s, s);
  }
}
function tex(c, repeat = 1) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function concrete(base = '#9a9890', lines = true) {
  const [c, g] = canvas(256);
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  noise(g, 256, 5000, 0.07);
  if (lines) {
    g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 2;
    g.strokeRect(1, 1, 254, 254);
    g.beginPath(); g.moveTo(0, 128); g.lineTo(256, 128); g.stroke();
  }
  return tex(c);
}

export function asphalt() {
  const [c, g] = canvas(512);
  g.fillStyle = '#4b4d50'; g.fillRect(0, 0, 512, 512);
  noise(g, 512, 30000, 0.1);
  for (let i = 0; i < 6; i++) {
    g.fillStyle = `rgba(0,0,0,${0.04 + Math.random() * 0.05})`;
    g.beginPath(); g.ellipse(Math.random() * 512, Math.random() * 512, 30 + Math.random() * 80, 20 + Math.random() * 50, Math.random() * 3, 0, 7); g.fill();
  }
  return tex(c);
}

export function container(color) {
  const [c, g] = canvas(256);
  g.fillStyle = color; g.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(x, 0, 4, 256);
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x + 6, 0, 3, 256);
  }
  noise(g, 256, 2500, 0.08);
  // rust streaks
  for (let i = 0; i < 10; i++) {
    g.fillStyle = `rgba(120,60,20,${0.05 + Math.random() * 0.1})`;
    g.fillRect(Math.random() * 256, Math.random() * 100, 2 + Math.random() * 4, 40 + Math.random() * 120);
  }
  return tex(c);
}

export function brick(base = '#8a4b3a', mortar = '#c9bfae') {
  const [c, g] = canvas(256);
  g.fillStyle = mortar; g.fillRect(0, 0, 256, 256);
  const bh = 16, bw = 42;
  for (let y = 0, row = 0; y < 256; y += bh, row++) {
    for (let x = (row % 2) * -bw / 2; x < 256; x += bw) {
      const v = Math.random() * 30 - 15;
      g.fillStyle = shade(base, v);
      g.fillRect(x + 2, y + 2, bw - 3, bh - 3);
    }
  }
  noise(g, 256, 3000, 0.06);
  return tex(c);
}

export function metalSheet(base = '#7d8790') {
  const [c, g] = canvas(256);
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 32) {
    g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(x, 0, 2, 256);
    g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(x + 3, 0, 8, 256);
  }
  noise(g, 256, 2500, 0.06);
  return tex(c);
}

export function wood() {
  const [c, g] = canvas(256);
  g.fillStyle = '#a77b47'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    g.fillStyle = shade('#a77b47', Math.random() * 24 - 12);
    g.fillRect(0, y + 2, 256, 28);
    g.fillStyle = 'rgba(60,35,10,0.5)'; g.fillRect(0, y, 256, 2);
    for (let k = 0; k < 6; k++) { g.fillStyle = 'rgba(90,55,20,0.18)'; g.fillRect(0, y + 4 + Math.random() * 24, 256, 1); }
  }
  g.strokeStyle = 'rgba(60,35,10,0.7)'; g.lineWidth = 8; g.strokeRect(4, 4, 248, 248);
  g.beginPath(); g.moveTo(4, 4); g.lineTo(252, 252); g.stroke();
  // Weathered timber fibres, rubbed corners and recessed fasteners.
  for(let j=0;j<3400;j++){
    const x=Math.random()*256,y=Math.random()*256;
    g.fillStyle=Math.random()<.6?'rgba(40,23,12,.14)':'rgba(230,215,175,.12)';
    g.fillRect(x,y,Math.random()*34+.5,.6);
  }
  for(const x of [16,240])for(let y=16;y<256;y+=32){
    g.fillStyle='#45382e';g.beginPath();g.arc(x,y,2,0,7);g.fill();
    g.fillStyle='#988572';g.fillRect(x-1,y-1,2,1);
  }
  noise(g,256,9000,.11);
  return tex(c);
}

export function plaster(base = '#d8cfbd') {
  const [c, g] = canvas(256);
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  noise(g, 256, 6000, 0.05);
  g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(0, 220, 256, 36);
  return tex(c);
}

export function hazard() {
  const [c, g] = canvas(128);
  g.fillStyle = '#aaa698'; g.fillRect(0, 0, 128, 128); // white and black, as the road barriers
  g.fillStyle = '#222';
  for (let i = -128; i < 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 + 128, 128); g.lineTo(i + 128, 128); g.fill(); }
  noise(g, 128, 800, 0.1);
  return tex(c);
}

export function softDot(color = '255,255,255') {
  const [c, g] = canvas(128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, `rgba(${color},1)`);
  grd.addColorStop(0.4, `rgba(${color},0.6)`);
  grd.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function smokePuff() {
  const [c, g] = canvas(128);
  for (let i = 0; i < 18; i++) {
    const x = 34 + Math.random() * 60, y = 34 + Math.random() * 60, r = 18 + Math.random() * 28;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    const v = 200 + Math.floor(Math.random() * 40);
    grd.addColorStop(0, `rgba(${v},${v},${v},0.35)`);
    grd.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function nameTag(text, color) {
  const [c, g] = canvas(256);
  c.height = 64;
  g.font = 'bold 30px Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,0.75)';
  g.strokeText(text, 128, 32);
  g.fillStyle = color; g.fillText(text, 128, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
  const b = Math.max(0, Math.min(255, (n & 255) + amt));
  return `rgb(${r},${g},${b})`;
}

// oil drum side: painted steel with ribs, rust and a stencil band
export function drum(base = '#2f5d7c') {
  const [c, g] = canvas(256);
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  noise(g, 256, 4000, 0.08);
  g.fillStyle = 'rgba(0,0,0,0.25)';
  for (const y of [40, 128, 216]) g.fillRect(0, y - 4, 256, 8);
  g.fillStyle = 'rgba(255,255,255,0.12)';
  for (const y of [36, 124, 212]) g.fillRect(0, y - 4, 256, 2);
  g.fillStyle = 'rgba(240,235,220,0.75)'; g.fillRect(70, 70, 116, 24);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(${110 + Math.random() * 40},${55 + Math.random() * 20},25,${0.15 + Math.random() * 0.3})`;
    const x = Math.random() * 256, y = Math.random() < 0.6 ? 230 + Math.random() * 26 : Math.random() * 256;
    g.fillRect(x, y, 2 + Math.random() * 10, 2 + Math.random() * 18);
  }
  return tex(c);
}

// truck cab paint with panel lines and grime toward the bottom
export function cabPaint(base = '#b8402f') {
  const [c, g] = canvas(256);
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  noise(g, 256, 3000, 0.06);
  const grad = g.createLinearGradient(0, 150, 0, 256);
  grad.addColorStop(0, 'rgba(40,30,20,0)'); grad.addColorStop(1, 'rgba(40,30,20,0.55)');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2;
  g.strokeRect(20, 20, 216, 216); g.beginPath(); g.moveTo(128, 20); g.lineTo(128, 236); g.stroke();
  return tex(c);
}

// sky: vertical gradient for the inside of a dome
export function skyGradient() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 512;
  const g = c.getContext('2d', { willReadFrequently: true });
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#3f78b8'); grad.addColorStop(0.42, '#86b5df'); grad.addColorStop(0.5, '#cfe0ea'); grad.addColorStop(0.56, '#e8e2d2'); grad.addColorStop(1, '#a9a99c');
  g.fillStyle = grad; g.fillRect(0, 0, 4, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// soft cloud puff
export function cloud() {
  const [c, g] = canvas(256);
  for (let i = 0; i < 22; i++) {
    const x = 50 + Math.random() * 156, y = 100 + Math.random() * 60, r = 25 + Math.random() * 45;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, 'rgba(255,255,255,0.55)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// dark blotch for puddles and oil stains
export function stain() {
  const [c, g] = canvas(128);
  for (let i = 0; i < 14; i++) {
    const x = 34 + Math.random() * 60, y = 34 + Math.random() * 60, r = 14 + Math.random() * 26;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, 'rgba(255,255,255,0.9)'); rg.addColorStop(0.7, 'rgba(255,255,255,0.5)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  return new THREE.CanvasTexture(c);
}

// chain-link fence (alpha-tested)
export function fence() {
  const [c, g] = canvas(128);
  g.clearRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(160,166,170,1)'; g.lineWidth = 2;
  for (let i = -128; i < 256; i += 16) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.stroke();
    g.beginPath(); g.moveTo(i + 128, 0); g.lineTo(i, 128); g.stroke();
  }
  const t = tex(c); return t;
}
