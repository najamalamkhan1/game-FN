// Frame time of the map on the REAL graphics card, at fixed views. Independent of the browser pane being visible:
// every frame is waited for with a pixel read, so the numbers are milliseconds of work, not a throttled frame rate.
//   node tools/mapv2/bench.mjs            -> ms per view at 1440x900
//   TESTS=. node tools/mapv2/bench.mjs    -> also what-if tests per view (TESTS=regex picks some), each paired with the untouched map
//   OLD=<commit> node tools/mapv2/bench.mjs -> that commit's code against the working copy, frame about
//   OLD=<commit> SHOTS=<folder> ... -> pictures of both, to compare the look
//   HEAVY=1 lists the meshes with the most triangles in each view
//   ONLY=regex limits the views
import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { chromium } from '../../../Industrial-District/test/node_modules/playwright-core/index.mjs';

const POSES = [
  ['spawnS', [0, 1.7, 42], [0, 1.5, 0]],
  ['yardEast', [2, 1.7, -2], [20, 1.5, -2]],
  ['yardWest', [12, 1.7, 8], [-10, 2, 8]],
  ['factoryWall', [-17.6, 1.7, -28.3], [-17.6, 2, -20]],
  ['factoryFront', [-4, 1.7, 22], [-25, 4, 10]],
  ['wallWalk', [-30, 1.7, -40], [10, 1.2, -43]],
  ['hall', [26, 1.7, -12], [26, 1.8, 10]],
  ['metroPlatform', [5.5, -3.4, 19], [5.5, -3.5, 0]],
  ['metroStairsUp', [6.5, -3.6, 23.5], [6.2, -1.5, 29]],
].filter(([n]) => !process.env.ONLY || new RegExp(process.env.ONLY).test(n));

process.env.FIRELINE_HOST = '127.0.0.1';
process.env.PORT = '39177';
await import('../../server/index.js');
let browser;
const t0 = Date.now(), late = () => Date.now() - t0 > (+process.env.SECONDS || 60) * 1000; // stop starting new tests after about a minute
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--disable-gpu-vsync'] });
  const open = async (old) => {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.on('pageerror', (e) => console.log('page error', e.message));
  p.on('console', (m) => { if (m.type() === 'error') console.log('console error', m.text().slice(0, 600)); });
  if (old) await p.route(/\/(js|shared)\/[^?]*\.js/, (route) => { // that commit's code, today's models
    const f = new URL(route.request().url()).pathname, r = spawnSync('git', ['show', `${old}:${f.startsWith('/shared') ? '' : 'public'}${f}`.replace(':/', ':')], { encoding: 'utf8', maxBuffer: 1e8 });
    return r.status ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ contentType: 'application/javascript', body: r.stdout });
  });
  if (old) await p.route(/\/models\/[^?]*\.(jpg|png)/, (route) => { // pictures that have another name by now (.webp since 2026-12-28)
    const f = new URL(route.request().url()).pathname, r = existsSync(`public${f}`) ? null : spawnSync('git', ['show', `${old}:public${f}`], { maxBuffer: 1e8 });
    return !r || r.status ? route.continue() : route.fulfill({ contentType: f.endsWith('png') ? 'image/png' : 'image/jpeg', body: r.stdout });
  });
  await p.route('**/js/main.js', (route) => route.fulfill({ contentType: 'application/javascript', body: `
import * as THREE from 'three';
import {buildWorld} from './world.js';
const scene=new THREE.Scene(),renderer=new THREE.WebGLRenderer({antialias:false,powerPreference:'high-performance'}),camera=new THREE.PerspectiveCamera(78,1.6,.14,510);
const packer=await import('./small_tex.js').catch(()=>null),pics=packer&&packer.packPictures(renderer);window.packed=async()=>{for(let i=0;pics&&i<400&&(i<5||!pics.idle());i++)await new Promise(r=>setTimeout(r,100));};
renderer.setPixelRatio(1);renderer.setSize(1440,900);renderer.toneMapping=THREE.NeutralToneMapping;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;
renderer.localClippingEnabled=true;
document.body.replaceChildren(renderer.domElement);
const so=renderer.setOpaqueSort.bind(renderer);renderer.setOpaqueSort=f=>{if(f&&!renderer.__near)renderer.__near=f;so(f);};
const world=buildWorld(scene,renderer),gl=renderer.getContext(),px=new Uint8Array(4);
const wait=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
let pre=null;const draw=()=>{const u=world.unseen;u&&u.hide(camera,renderer.shadowMap.needsUpdate);if(pre)pre();renderer.render(scene,camera);if(pre)renderer.autoClear=true;u&&u.show();wait();};
const time=(n)=>{draw();draw();const t=[];for(let i=0;i<n;i++){const a=performance.now();draw();t.push(performance.now()-a);}t.sort((a,b)=>a-b);return t[n>>1];};
window.gpu=()=>{const e=gl.getExtension('WEBGL_debug_renderer_info');return gl.getParameter(e.UNMASKED_RENDERER_WEBGL);};
window.look=async(a,b)=>{await world.ready;camera.position.set(...a);camera.lookAt(...b);world.update(camera.position);renderer.shadowMap.needsUpdate=true;draw();await new Promise(r=>setTimeout(r,300));await window.packed();draw();};
window.pic=()=>{draw();draw();return renderer.domElement.toDataURL('image/jpeg',.88);};
window.bench=(n)=>{const ms=time(n),r=renderer.info.render;return {ms:+ms.toFixed(1),calls:r.calls,tris:r.triangles};};
const meshes=(f)=>{const r=[];scene.traverse(o=>{if(o.isMesh&&f(o))r.push(o);});return r;};
const mats=(o)=>[].concat(o.material);
const swap=(os,f)=>{const old=os.map(o=>o.material);return {on(){os.forEach((o,i)=>{o.material=Array.isArray(old[i])?old[i].map(f):f(old[i]);});},off(){os.forEach((o,i)=>{o.material=old[i];});}};};
const hide=(os)=>{const was=os.map(o=>o.visible);return {on(){os.forEach(o=>{o.visible=false;});},off(){os.forEach((o,i)=>{o.visible=was[i];});}};};
const black=new THREE.MeshBasicMaterial({color:0}),lam=new Map();
const lambert=m=>{if(!m.isMeshStandardMaterial)return m;if(!lam.has(m)){const l=new THREE.MeshLambertMaterial({color:m.color,map:m.map,normalMap:m.normalMap,transparent:m.transparent,opacity:m.opacity,alphaTest:m.alphaTest,side:m.side,depthWrite:m.depthWrite});l.onBeforeCompile=m.onBeforeCompile;l.customProgramCacheKey=m.customProgramCacheKey;lam.set(m,l);}return lam.get(m);};
const opaque=o=>mats(o).every(m=>!m.transparent);
const box=o=>{o.geometry.boundingBox||o.geometry.computeBoundingBox();return new THREE.Box3().copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);};
const nearSort=(a,b)=>a.groupOrder-b.groupOrder||a.renderOrder-b.renderOrder||a.z-b.z||a.id-b.id;
let P=null;import('./perf.js').then(m=>{P=m;}).catch(()=>{});
const level=(l,r)=>{const set=(l,r)=>{P.graphics.level=l;renderer.setPixelRatio(r);world.update(camera.position);};return {on(){set(l,r);},off(){set('medium',1);}};};
const TESTS={
 flatBlack:()=>swap(meshes(opaque),()=>black),
 nearFirst:()=>({on(){renderer.setOpaqueSort(nearSort);},off(){renderer.setOpaqueSort(null);}}),
 allLambert:()=>swap(meshes(()=>true),lambert),
 asphaltLambert:()=>swap(meshes(o=>mats(o).some(m=>/^v2_(asphalt|slabs)$/.test(m.name))),lambert),
 asphaltBlack:()=>swap(meshes(o=>mats(o).some(m=>/^v2_(asphalt|slabs)$/.test(m.name))),()=>black),
 hideTransparent:()=>hide(meshes(o=>mats(o).every(m=>m.transparent))),
 hideBelow:()=>hide(meshes(o=>!o.isInstancedMesh&&box(o).max.y<.02&&box(o).min.y<-1)),
 hideAbove:()=>hide(meshes(o=>o.isInstancedMesh?true:box(o).min.y>-.5)),
 noShadow:()=>({on(){scene.traverse(o=>{if(o.isDirectionalLight){o.userData.cs=o.castShadow;o.castShadow=false;}});},off(){scene.traverse(o=>{if(o.isDirectionalLight)o.castShadow=o.userData.cs;});}}),
 noPatches:()=>{const c=new Map(),plain=THREE.Material.prototype.onBeforeCompile;return swap(meshes(()=>true),m=>{if(m.onBeforeCompile===plain)return m;if(!c.has(m)){const l=m.clone();l.onBeforeCompile=plain;l.customProgramCacheKey=()=>'bare';c.set(m,l);}return c.get(m);});},
 prepass:()=>{const d=new THREE.MeshBasicMaterial({colorWrite:false,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:2}),h=hide(meshes(o=>mats(o).some(m=>m.transparent||m.alphaTest||!m.depthWrite)));
  return {on(){pre=()=>{h.on();scene.overrideMaterial=d;renderer.render(scene,camera);scene.overrideMaterial=null;h.off();renderer.autoClear=false;};},off(){pre=null;}};},
 lid:()=>{const g=[[-60,-60,60,-32.5],[-60,32.5,60,60],[-60,-32.5,4,32.5],[8,-32.5,60,32.5],[4,-21,8,21]].map(([x,z,X,Z])=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(X-x,Z-z).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({colorWrite:false,side:THREE.DoubleSide}));m.position.set((x+X)/2,-.06,(z+Z)/2);m.renderOrder=-10;return m;});return {on(){scene.add(...g);},off(){scene.remove(...g);}};},
 ...Object.fromEntries([1,2,4].map(n=>['aniso'+n,()=>{const e=gl.getExtension('EXT_texture_filter_anisotropic'),ts=new Set();
  const add=t=>{if(t?.isTexture&&t.anisotropy>n&&renderer.properties.get(t).__webglTexture)ts.add(t);};
  for(const o of meshes(()=>true))for(const m of mats(o)){Object.values(m).forEach(add);const u=renderer.properties.get(m).uniforms;if(u)Object.values(u).forEach(x=>add(x?.value));}
  const set=(f)=>{for(const t of ts){gl.activeTexture(gl.TEXTURE0+15);gl.bindTexture(gl.TEXTURE_2D,renderer.properties.get(t).__webglTexture);gl.texParameterf(gl.TEXTURE_2D,e.TEXTURE_MAX_ANISOTROPY_EXT,f(t));}renderer.resetState();};
  return {on(){set(()=>n);},off(){set(t=>t.anisotropy);}};}])),
 low:()=>level('low',.7),lowest:()=>level('low',.56),high:()=>level('high',1.34), // the Settings screen's graphics levels, against medium (lowest: adaptive resolution at its floor)
 res84:()=>({on(){renderer.setPixelRatio(.84);},off(){renderer.setPixelRatio(1);}}),
 res70:()=>({on(){renderer.setPixelRatio(.7);},off(){renderer.setPixelRatio(1);}}),
 res60:()=>({on(){renderer.setPixelRatio(.6);},off(){renderer.setPixelRatio(1);}}),
 res05:()=>({on(){renderer.setPixelRatio(.05);},off(){renderer.setPixelRatio(1);}}), // what is left without pixels: triangles and draw calls
 sortDefault:()=>({on(){renderer.setOpaqueSort(null);},off(){renderer.setOpaqueSort(renderer.__near);}}),
 sortNear:()=>({on(){renderer.setOpaqueSort(nearSort);},off(){renderer.setOpaqueSort(renderer.__near);}}),
 black05:()=>{renderer.setPixelRatio(.05);return swap(meshes(opaque),()=>black);},
 noInst05:()=>{renderer.setPixelRatio(.05);return hide(meshes(o=>o.isInstancedMesh));},
 noCity05:()=>{renderer.setPixelRatio(.05);const c=[];scene.traverse(o=>{if(/^city/.test(o.name))c.push(o);});return hide(c);},
 noTransp05:()=>{renderer.setPixelRatio(.05);return hide(meshes(o=>mats(o).every(m=>m.transparent)));},
 res133:()=>({on(){renderer.setPixelRatio(1.33);},off(){renderer.setPixelRatio(1);}}),
 cheapShadow:()=>{const c=new Map(),t=renderer.shadowMap.type,r=swap(meshes(o=>o.receiveShadow&&opaque(o)),m=>{if(!c.has(m)){const l=m.clone();l.onBeforeCompile=m.onBeforeCompile;l.customProgramCacheKey=m.customProgramCacheKey;c.set(m,l);}return c.get(m);});
  const set=(k)=>{renderer.shadowMap.type=k;renderer.shadowMap.needsUpdate=true;};return {on(){set(THREE.BasicShadowMap);r.on();},off(){set(t);r.off();}};},
};
// each test against the untouched map in turn (A B A B ...): the card's clock drifts as it warms up, so only pairs compare
window.testNames=Object.keys(TESTS);
window.test=(name,pairs)=>{const t=TESTS[name](),A=[],B=[];const one=()=>{draw();const a=performance.now();draw();draw();return (performance.now()-a)/2;};
 t.on();draw();t.off();draw();
 for(let i=0;i<pairs;i++){A.push(one());t.on();B.push(one());t.off();}
 const mid=v=>v.sort((a,b)=>a-b)[v.length>>1];return {base:mid(A),with:mid(B)};};
window.families=()=>{const f=new Map(),fr=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)),plain=THREE.Material.prototype.onBeforeCompile;
 for(const o of meshes(o=>opaque(o)&&fr.intersectsObject(o))){let v=o,ok=true;while(v){ok&&=v.visible;v=v.parent;}if(!ok)continue;
  for(const m of mats(o)){const k=m.type.replace('Mesh','').replace('Material','')+' '+(m.onBeforeCompile===plain?'plain':m.customProgramCacheKey().slice(0,90));(f.get(k)||f.set(k,new Set()).get(k)).add(m);}}
 window.fam=[...f];return window.fam.map(([k])=>k);};
window.family=(i)=>{const ms=window.fam[i][1],os=meshes(o=>mats(o).some(m=>ms.has(m)));TESTS.tmp=()=>swap(os,m=>ms.has(m)?black:m);const r=window.test('tmp',2);return +(r.base-r.with).toFixed(1);};
window.inst=()=>meshes(o=>o.isInstancedMesh).map(o=>{const g=o.geometry;g.boundingSphere||g.computeBoundingSphere();const m=new THREE.Matrix4();let lo=1e9,hi=0;for(let i=0;i<o.count;i++){o.getMatrixAt(i,m);const r=g.boundingSphere.radius*m.getMaxScaleOnAxis();lo=Math.min(lo,r);hi=Math.max(hi,r);}return [o.count*(g.index?g.index.count:g.attributes.position.count)/3|0,o.count,o.name||mats(o)[0].name,lo.toFixed(2),hi.toFixed(2),o.castShadow?'shadow':'',mats(o)[0].transparent?'transparent':''].join(' ');}).sort((a,b)=>parseInt(b)-parseInt(a)).slice(0,45);
window.cpu=()=>{const t=[];renderer.setPixelRatio(.05);for(let i=0;i<8;i++){wait();const u=world.unseen;const a=performance.now();u&&u.hide(camera);renderer.render(scene,camera);u&&u.show();const b=performance.now();wait();t.push([b-a,performance.now()-b]);}renderer.setPixelRatio(1);return t.slice(3).map(x=>x.map(v=>+v.toFixed(1)));};
window.heavy=()=>{const fr=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)),r=[];
 for(const o of meshes(()=>true)){let v=o,ok=true;while(v){ok&&=v.visible;v=v.parent;}if(!ok||o.frustumCulled&&!fr.intersectsObject(o))continue;const g=o.geometry,n=Math.min(g.drawRange.count,g.index?g.index.count:g.attributes.position.count)/3*(o.isInstancedMesh?o.count:1);let q=o.parent;while(q&&!q.name&&q.parent)q=q.parent;r.push([Math.round(n),(o.isInstancedMesh?'inst x'+o.count+' ':'')+(o.name||'-')+' / '+mats(o)[0].name+' / '+(q?.name||'-')]);}
 return r.sort((a,b)=>b[0]-a[0]).slice(0,25);};
window.scene=scene;window.THREE=THREE;window.booted=1;
` }));
  await p.goto('http://127.0.0.1:39177/');
  await p.waitForFunction(() => window.booted);
  return p; };
  const p = await open();
  console.log('GPU:', await p.evaluate(() => window.gpu()));
  const go = (p, a, b) => p.evaluate(([a, b]) => window.look(a, b), [a, b]);
  if (process.env.OLD) { // the two versions in turn, so both see the same warm or cool card
    const q = await open(process.env.OLD), mid = (v) => v.sort((a, b) => a - b)[v.length >> 1];
    for (const [name, a, b] of POSES) {
      await go(q, a, b); await go(p, a, b);
      if (process.env.SHOTS) { // SHOTS=folder: both versions' pictures instead of times
        for (const [v, page] of [['old', q], ['new', p]]) writeFileSync(`${process.env.SHOTS}/${name}-${v}.jpg`, Buffer.from((await page.evaluate(() => window.pic())).split(',')[1], 'base64'));
        continue;
      }
      const A = [], B = []; let ra, rb;
      for (let i = 0; i < 5; i++) { ra = await q.evaluate(() => window.bench(3)); A.push(ra.ms); rb = await p.evaluate(() => window.bench(3)); B.push(rb.ms); }
      const x = mid(A), y = mid(B);
      console.log(name.padEnd(15), `${x.toFixed(1)} -> ${y.toFixed(1)} ms`.padEnd(20), `${Math.round(1000 / x)} -> ${Math.round(1000 / y)} fps`, ` calls ${ra.calls} -> ${rb.calls}`);
    }
  } else for (const [name, a, b] of POSES) {
    await go(p, a, b);
    if (process.env.PBR) { console.log(await p.evaluate(() => { const r = {}; window.scene.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.isMeshStandardMaterial) { const k = [m.name, '#' + m.color.getHexString(), m.transparent ? 'see-through' : '', 'metal ' + m.metalness, m.map?.image?.src?.split('/').pop() || ''].join('|'); (r[k] ||= new Set()).add(o.name || o.parent?.name); } }); return Object.entries(r).map(([k, v]) => k + ' <- ' + [...v].slice(0, 3).join(',')).join('\n'); })); process.exit(0); } // PBR=1: which PBR materials are left
    const r = await p.evaluate(() => window.bench(9));
    console.log(name.padEnd(15), String(r.ms).padStart(6), 'ms', String(Math.round(1000 / r.ms)).padStart(4), 'fps', r.calls, 'calls', r.tris, 'tris');
    if (process.env.INST) console.log((await p.evaluate(() => window.inst())).join('\n'));
    if (process.env.CPU) console.log('    [sending, waiting for the card] ms, almost no pixels:', JSON.stringify(await p.evaluate(() => window.cpu())));
    if (process.env.HEAVY) for (const [n, k] of await p.evaluate(() => window.heavy())) console.log('   ', String(n).padStart(8), 'tris', k);
    if (process.env.FAMILIES) { // which shaders cost: each family in view drawn flat black
      const names = await p.evaluate(() => window.families()), out = [];
      for (let i = 0; i < names.length && !late(); i++) out.push([await p.evaluate((i) => window.family(i), i), names[i]]);
      console.log(`    ${out.length} of ${names.length} shader families measured`);
      for (const [ms, k] of out.sort((a, b) => b[0] - a[0]).slice(0, 12)) console.log('   ', String(ms).padStart(5), 'ms', k.replace(/\s+/g, ' '));
    }
    if (process.env.TESTS) for (const t of await p.evaluate(() => window.testNames)) {
      if (!new RegExp(process.env.TESTS).test(t)) continue;
      const q = await p.evaluate(([t]) => window.test(t, 5), [t]);
      console.log('   ', t.padEnd(16), q.base.toFixed(1), '->', q.with.toFixed(1), 'ms');
    }
  }
  await browser.close(); process.exit(0);
} catch (e) { console.error(e); await browser?.close(); process.exit(1); }
