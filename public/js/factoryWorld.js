// How the Abandoned Factory looks, for maps.js. Its own modules (world, district, decay, props, unseen, metro...) read shared/map.js directly.
export { buildWorld } from './world.js';
export { underground as dressFighter } from './station_light.js';
export const menuView = { round: 38, height: 13, at: [-7, 3, -6] };
export const hides = /^(cont_|warehouse|boundary)/;
