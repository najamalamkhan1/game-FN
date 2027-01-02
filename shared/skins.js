import { SECOND } from './weapons.js';

// Camo skins for the fighters, chosen per fighter (so per gun). Server and client share this list: the server
// only passes on ids it knows, the client draws them (public/js/skins.js).
//
// Every fighter has 'default' (the model as made) and three camos picked for the way they fight:
//   Sarge (assault rifle)  all-rounder:      woodland, desert, urban
//   Dash  (SMG)            fast, close in:   digital, tiger, night
//   Atlas (machine gun)    heavy, holds:     woodland, arctic, desert
//   Breach (shotgun)       room clearing:    urban, night, rust
//   Whisper (sniper)       hides far off:    forest, snow, desert
// pattern: blots (woodland-style blobs), digital (pixel blocks), tiger (broken stripes)
// colours: base, then three patches, darkest last (linear-ish sRGB hex)

export const CAMOS = {
  woodland: { name: 'Woodland', pattern: 'blots', colors: [0x767452, 0x3a4626, 0x5c4a36, 0x181814] },
  desert: { name: 'Desert', pattern: 'blots', colors: [0xb8a27a, 0x9a7f58, 0x7c6a4a, 0xcbb894] },
  urban: { name: 'Urban', pattern: 'blots', colors: [0x7e7f7d, 0x5a5c5c, 0xa3a39e, 0x262729] },
  digital: { name: 'Digital', pattern: 'digital', colors: [0x6f7466, 0x4c5446, 0x8c8c7c, 0x2b2e2a] },
  tiger: { name: 'Tiger stripe', pattern: 'tiger', colors: [0x5f6a42, 0x3b4a2a, 0x6e5a36, 0x15160f] },
  night: { name: 'Night', pattern: 'digital', colors: [0x2c3038, 0x1f232a, 0x3c4048, 0x121418] },
  arctic: { name: 'Arctic', pattern: 'blots', colors: [0xc9ccca, 0x9a9e9e, 0xe2e3df, 0x545a5c] },
  rust: { name: 'Rust', pattern: 'blots', colors: [0x6a4a34, 0x4c3324, 0x8a6244, 0x221812] },
  forest: { name: 'Forest', pattern: 'tiger', colors: [0x535a3c, 0x2e3a22, 0x6e6444, 0x141710] },
  snow: { name: 'Snow', pattern: 'blots', colors: [0xd6d8d4, 0xaeb2ae, 0xeceeea, 0x6a706c] },
  iron: { name: 'Iron', pattern: 'blots', colors: [0x26272b, 0x1d1e22, 0x303136, 0x111215] }, // the Iron Commander's own (server/mission.js); a player earns it: REWARDS
};

export const SKINS = {
  sarge: ['default', 'woodland', 'desert', 'urban'],
  dash: ['default', 'digital', 'tiger', 'night'],
  atlas: ['default', 'woodland', 'arctic', 'desert'],
  breach: ['default', 'urban', 'night', 'rust'],
  whisper: ['default', 'forest', 'snow', 'desert'],
  ranger: ['default'],
};

// skins nobody has from the beginning: which mission has to be won for one. Then every fighter may wear it
export const REWARDS = { iron: 'iron' };
// missions: what this player has done (server/accounts.js), { iron: { stars, hard, best } }
export const earned = (skin, missions) => Object.hasOwn(REWARDS, skin) && !!missions?.[REWARDS[skin]];
export const validSkin = (fighter, skin, missions) => (SKINS[fighter] || []).includes(skin) || (!!skin && SECOND[fighter]?.id === skin) || earned(skin, missions) ? skin : 'default';
