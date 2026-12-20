// Renders the map from 12 fixed camera points, so every Map v2 phase can be compared with the baseline.
//   node tools/mapv2/shots.mjs <label> [query]
//   e.g. node tools/mapv2/shots.mjs mylabel         -> docs/map-v2/shots/mylabel/*.jpg + metrics.json (map v2, the default)
//        node tools/mapv2/shots.mjs old map=v1      -> same points on the old map (?map=v1)
// Renders headless (software GL), so it is for pictures and draw-call/triangle counts, not for FPS.
import { chromium } from '../../../Industrial-District/test/node_modules/playwright-core/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const label = process.argv[2] || 'baseline';
const query = process.argv[3] ? '?' + process.argv[3] : '';
const out = new URL(`../../docs/map-v2/shots/${label}/`, import.meta.url);
mkdirSync(out, { recursive: true });

export const POSES = process.env.POSES ? JSON.parse(process.env.POSES) : process.env.HALLPOSES ? [ // POSES='[["name",[x,y,z],[tx,ty,tz]],...]': ad-hoc views
  ['h1-out-west', [11, 1.7, 1], [26, 4, 1]],
  ['h2-out-sw', [13, 2, -25], [26, 3, -10]],
  ['h3-in-centre', [26, 1.7, 0], [26, 2.2, 14]],
  ['h4-in-roof', [26, 1.7, -2], [26, 8, 5]],
  ['h5-in-south', [26, 1.7, 14], [26, 2, -12]],
  ['h6-out-east', [43, 2, 14], [30, 4, 0]],
] : [
  ['01-spawn-a', [0, 1.7, -42], [0, 1.5, 0]],
  ['02-spawn-b', [0, 1.7, 42], [0, 1.5, 0]],
  ['03-yard-east', [2, 1.7, -2], [20, 1.5, -2]],
  ['04-yard-west', [12, 1.7, 8], [-10, 2, 8]],
  ['05-hall-inside', [26, 1.7, -12], [26, 1.8, 10]],
  ['06-truck-lane', [38, 1.7, -38], [36, 1.5, 0]],
  ['07-factory-front', [-4, 1.7, 22], [-25, 4, 10]],
  ['08-factory-street', [-13, 1.6, 3], [-32, 3, 1]],
  ['08b-factory-south', [-6, 1.7, -30], [-26, 4, -26]],
  ['08c-factory-west-path', [-44, 1.7, -42], [-44.3, 1.5, -20]],
  ['09-wreck-car', [-10, 1.5, 7], [-14, 0.7, 5]],
  ['10-metro-steps', [6, 1.6, 33], [6, -4, 22]],
  ['11-metro-platform', [5.5, -3.4, 19], [5.5, -3.5, 0]],
  ['11b-metro-train', [7.5, -3.4, 6], [4, -3.8, 1]],
  ['11c-metro-broken-steps', [6, -1.2, 28.6], [6, -2.6, 26.2]],
  ['11d-metro-stairs-up', [6.5, -3.6, 23.5], [6.2, -1.5, 29]],
  ['12-overview', [0, 95, 0.01], [0, 0, 0]],
  ['13-east-wall-gate', [34, 1.7, 9], [46, 2.2, -2]],
  ['14-north-wall', [12, 1.7, 33], [24, 2.6, 46]],
  ['15-open-container', [1, 1.6, 5], [1, 1.3, 20]],
  ['16-tanker', [27, 1.7, -17], [33, 2, -26]],
  ['17-tanker-front', [29, 1.7, -40.5], [33, 1.4, -31]],
  ['18-tanker-top', [37, 4.8, -26], [33, 2.8, -29.5]],
  ['19-wall-walk', [-38, 1.7, 43.6], [0, 1.4, 45.4]],
];

process.env.FIRELINE_HOST = '127.0.0.1';
process.env.PORT = '39176';
await import('../../server/index.js');
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 250)); });
  // Only the world: no menu, bots or HUD, so pictures are identical run to run.
  await p.route('**/js/main.js', (route) => route.fulfill({ contentType: 'application/javascript', body: `
import * as THREE from 'three';
import {buildWorld} from './world.js';
const scene=new THREE.Scene(),renderer=new THREE.WebGLRenderer({antialias:true}),camera=new THREE.PerspectiveCamera(78,16/9,.05,700);
renderer.setSize(1280,720);renderer.toneMapping=THREE.NeutralToneMapping;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;
document.body.replaceChildren(renderer.domElement);
const world=buildWorld(scene,renderer);
let settled=false;
window.shot=async(a,b)=>{await world.ready;if(!settled){await new Promise(r=>setTimeout(r,3000));settled=true;}
 camera.position.set(...a);camera.lookAt(...b);world.update(camera.position);renderer.shadowMap.needsUpdate=true;renderer.render(scene,camera);
 const r=renderer.info.render;return {calls:r.calls,triangles:r.triangles}};
` }));
  await p.goto(`http://127.0.0.1:39176/${query}`);
  const metrics = {};
  for (const [name, a, b] of POSES.filter(([n]) => !process.env.ONLY || new RegExp(process.env.ONLY).test(n))) { // ONLY=regex: just those poses
    metrics[name] = await p.evaluate(([a, b]) => window.shot(a, b), [a, b]);
    await p.screenshot({ path: new URL(name + '.jpg', out).pathname.slice(1), type: 'jpeg', quality: 80 });
    console.log(name, JSON.stringify(metrics[name]));
  }
  writeFileSync(new URL('metrics.json', out), JSON.stringify({ label, query, metrics, errors }, null, 2) + '\n');
  if (errors.length) console.log('page errors:', errors.length, errors.slice(0, 3));
  await browser.close(); process.exit(0);
} catch (e) { console.error(e); await browser?.close(); process.exit(1); }
