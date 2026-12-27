// A poor line breaks a download now and then. Every file of the map is needed, so one that broke is asked for again, up to
// four times, before the map says it failed. Import this before anything that loads.
import * as THREE from 'three';

const TIMES = 4, rest = (n) => new Promise((r) => setTimeout(r, 700 * n * n));
const plain = window.fetch;
window.fetch = async function (what, how) {
  const url = new URL(what instanceof Request ? what.url : what, location.href);
  if (url.origin !== location.origin || !url.pathname.startsWith('/models/')) return plain.call(this, what, how);
  for (let n = 1; ; n++) {
    try {
      const r = await plain.call(this, what, how); if (r.status >= 500 && n < TIMES) throw new Error('server busy');
      if (!r.ok) return r;
      return new Response(await r.arrayBuffer(), { status: r.status, headers: { 'Content-Type': r.headers.get('Content-Type') || '' } }); // whole, or it broke on the way
    } catch (e) { if (n >= TIMES || e.name === 'AbortError') throw e; await rest(n); }
  }
};
const load = THREE.ImageLoader.prototype.load;
THREE.ImageLoader.prototype.load = function (url, done, on, failed) {
  let n = 1; const ask = () => load.call(this, url, done, on, (e) => { if (n >= TIMES) failed?.(e); else rest(n++).then(ask); }); return ask();
};
