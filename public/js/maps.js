// The map of this page: ?map=<id>, otherwise the first one (shared/maps.js has the list). One page shows one map for its whole
// life; another map is another page (goToMap), so nothing of the old one stays in memory or on the graphics card.
//
// WORLD is how the map looks, a module with
//   buildWorld(scene, renderer)  at once: the sun (a DirectionalLight with shadows). Returns { ready, update(cameraPosition), unseen };
//                                ready: resolves when everything is in the scene
//   menuView                     the picture behind the lobby: { round, height, at: [x, y, z] }, metres
//   lobby                        optional: the camera of /images/lobby/<id>.webp and where the party stands in it (menuShowcase.js)
//   hides                        which boxes may hide a whole fighter: a RegExp for their type (they stand on the street, 2.5 m or taller)
//   dressFighter(model)          optional: what this map's light does to fighters, once per model
// A map's modules may not import this file, nor effects.js, which does: they would wait for each other for ever.
import { MAPS, FIRST_MAP, isMap, loadMap } from '/shared/maps.js';

const LOOKS = {
  factory: () => import('./factoryWorld.js'),
  port: () => import('./portWorld.js'),
  deadfront: () => import('./deadfrontWorld.js'),
  harbor: () => import('./harborWorld.js'),
};
const asked = new URLSearchParams(location.search).get('map');
const id = isMap(asked) ? asked : FIRST_MAP;
export const [MAP, WORLD] = await Promise.all([loadMap(id), LOOKS[id]()]);

export const MISSION = MAPS[id].mission; // this map is played as a mission (mission.js), not as a match
export const missionMap = (mission) => Object.keys(MAPS).find((k) => MAPS[k].mission === mission);
export const choices = () => Object.keys(MAPS).filter((k) => (MAPS[k].open && !MAPS[k].mission) || k === id).map((k) => ({ id: k, name: MAPS[k].name }));
export const addressOf = (map, room, party) => { const q = new URLSearchParams(); if (map !== FIRST_MAP) q.set('map', map); if (room) q.set('room', room); if (party) q.set('party', party); return '/' + (q.size ? '?' + q : ''); };
// false: there is no such map, or this page was already meant to be it
export function goToMap(map, room) { if (!isMap(map) || map === id) return false; location.href = addressOf(map, room); return true; }
