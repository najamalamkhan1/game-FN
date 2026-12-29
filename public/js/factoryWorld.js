// How the Abandoned Factory looks, for maps.js. Its own modules (world, district, decay, props, unseen, metro...) read shared/map.js directly.
export { buildWorld } from './world.js';
export { underground as dressFighter } from './station_light.js';
export const menuView = { round: 38, height: 13, at: [-7, 3, -6] };
export const lobby = { fov: 44, pitch: -.05, spots: [[0, 5, .35], [-1.75, 5.9, .55], [1.35, 5.9, -.2]] }; // where /images/lobby/ was taken and who stands where (menuShowcase.js)
export const hides = /^(cont_|warehouse|boundary)/;
