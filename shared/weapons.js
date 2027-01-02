// Weapon stats shared by server (authoritative damage) and client (feel, HUD).
// fireDelay in seconds between shots. spread = radians of random cone (hip / aimed).
export const WEAPONS = {
  smg: {
    id: 'smg', name: 'SMG', slot: 'primary', auto: true,
    damage: 17, headMult: 1.6, fireDelay: 0.068, mag: 40, reload: 1.5,
    spreadHip: 0.028, spreadAds: 0.012, pellets: 1, range: 60, falloffStart: 18, minDamageMult: 0.55,
    recoil: 0.010, adsFov: 60, moveMult: 1.0,
  },
  ar: {
    id: 'ar', name: 'Assault rifle', slot: 'primary', auto: true,
    damage: 25, headMult: 1.7, fireDelay: 0.1, mag: 30, reload: 1.7,
    spreadHip: 0.03, spreadAds: 0.005, pellets: 1, range: 120, falloffStart: 40, minDamageMult: 0.7,
    recoil: 0.016, adsFov: 52, moveMult: 0.96,
  },
  lmg: {
    id: 'lmg', name: 'Machine gun', slot: 'primary', auto: true,
    damage: 23, headMult: 1.6, fireDelay: 0.085, mag: 100, reload: 3.6,
    spreadHip: 0.045, spreadAds: 0.01, pellets: 1, range: 110, falloffStart: 35, minDamageMult: 0.7,
    recoil: 0.014, adsFov: 32, moveMult: 0.85, // (a sight that magnifies)
  },
  shotgun: {
    id: 'shotgun', name: 'Shotgun', slot: 'primary', auto: false,
    damage: 13, headMult: 1.4, fireDelay: 0.8, mag: 6, reload: 2.2,
    spreadHip: 0.085, spreadAds: 0.065, pellets: 9, range: 35, falloffStart: 8, minDamageMult: 0.25,
    recoil: 0.06, adsFov: 62, moveMult: 0.98,
  },
  sniper: {
    id: 'sniper', name: 'Sniper rifle', slot: 'primary', auto: false,
    damage: 105, headMult: 2.0, fireDelay: 1.25, mag: 5, reload: 2.4,
    spreadHip: 0.12, spreadAds: 0.0, pellets: 1, range: 300, falloffStart: 300, minDamageMult: 1,
    recoil: 0.07, adsFov: 20, moveMult: 0.9, scope: true,
  },
  pistol: {
    id: 'pistol', name: 'Pistol', slot: 'secondary', auto: false,
    damage: 28, headMult: 1.8, fireDelay: 0.16, mag: 12, reload: 1.3,
    spreadHip: 0.02, spreadAds: 0.007, pellets: 1, range: 60, falloffStart: 20, minDamageMult: 0.6,
    recoil: 0.025, adsFov: 62, moveMult: 1.05,
  },
};

export const PRIMARIES = ['smg', 'ar', 'lmg', 'shotgun', 'sniper'];

// Each main weapon belongs to one fighter. Picking a weapon picks the fighter.
export const FIGHTERS = {
  smg: { id: 'dash', name: 'Dash', role: 'Fast runner' },
  ar: { id: 'sarge', name: 'Sarge', role: 'All-round trooper' },
  lmg: { id: 'atlas', name: 'Atlas', role: 'Heavy gunner' },
  shotgun: { id: 'breach', name: 'Breach', role: 'Close-quarters breacher' },
  sniper: { id: 'whisper', name: 'Whisper', role: 'Long-range marksman' },
};
// A second fighter with the same gun, by the first one's id. On the line he goes where a camo goes (`sk` is his id),
// so a gun still means one set of rules; he has no camos himself.
export const SECOND = { sarge: { id: 'ranger', name: 'Ranger', role: 'Infantry rifleman' } };
export function fighterFor(w, sk) { const f = FIGHTERS[w] || FIGHTERS.ar, s = SECOND[f.id]; return s && s.id === sk ? s : f; }
export const camoFor = (w, sk) => (!sk || fighterFor(w, sk).id === sk ? 'default' : sk);

export const GRENADES = {
  frag: { id: 'frag', fuse: 2.2, radius: 7, damage: 110, perLife: 2 },
  smoke: { id: 'smoke', fuse: 1.4, radius: 6, duration: 14, perLife: 2 },
};

export const PLAYER = {
  maxHp: 100,
  regenDelay: 5,     // seconds without damage before regen
  regenRate: 25,     // hp per second
  respawnTime: 4,
  speed: 6.2,
  crouchSpeed: 3.2,
  jumpVel: 7.2,
  gravity: 22,
  slideSpeed: 12,
  slideTime: 0.75,
  slideCooldown: 1.1,
  height: 1.8,
  crouchHeight: 1.15, // what fits below something
  crouchTop: 1.36,    // what a shot hits: as high as a crouched fighter is drawn
  eye: 1.62,
  crouchEye: 1.18,    // as far below the top of the head as standing
  radius: 0.32,
};

export function damageAtDistance(w, dist) {
  if (dist <= w.falloffStart) return w.damage;
  const t = Math.min(1, (dist - w.falloffStart) / Math.max(1, w.range - w.falloffStart));
  return w.damage * (1 - t * (1 - w.minDamageMult));
}
