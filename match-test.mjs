import {chromium} from '../Industrial-District/test/node_modules/playwright-core/index.mjs';
process.env.FIRELINE_HOST='127.0.0.1';
process.env.PORT='39176';
await import('./server/index.js');
let browser;
try{
 browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
 const p=await browser.newPage({viewport:{width:960,height:540}});
 const errors=[];p.on('response',r=>{if(r.status()>=400)console.log(r.status(),r.url())});
 p.on('pageerror',e=>{console.log(e.stack?.slice(0,350));errors.push(e.message)});
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,160),m.location().url)});
 await p.goto('http://127.0.0.1:39176/?nolock=1',{waitUntil:'domcontentloaded'});
 await p.waitForSelector('#btnPlay:enabled',{timeout:90000});
 await p.locator('#btnPlay').click({timeout:30000});
 await p.waitForSelector('#hud:not(.hidden)');
 await p.waitForFunction(()=>window.__vm()?.char,{},{timeout:60000});
 await p.keyboard.down('w');
 await p.mouse.down();
 await p.evaluate(()=>new Promise(r=>{let n=0;function tick(){if(++n===8)r();else requestAnimationFrame(tick)}tick()}));
 await p.mouse.up();await p.keyboard.up('w');
 console.log(await p.evaluate(async()=>{
  const gl=document.querySelector('#game').getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
  const gpu=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown';
  const frame=()=>new Promise(r=>requestAnimationFrame(r)),start=await frame();let times=[],last=start;
  do{const t=await frame();times.push(t-last);last=t;}while(last-start<10000||times.length<12);
  return {gpu,internal:[gl.drawingBufferWidth,gl.drawingBufferHeight],frames:times.length,ms:last-start,fps:1000*times.length/(last-start),p95:times.sort((a,b)=>a-b)[Math.floor(times.length*.95)],actors:window.__game.remotes.size};
 }));
 console.log('match',await p.locator('#hud').innerText(),errors);
 await p.screenshot({path:'../Industrial-District/match.jpg'});
 await browser.close();process.exit(errors.length?1:0)
}catch(e){console.error(e);await browser?.close();process.exit(1)}

