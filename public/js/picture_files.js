// The models' pictures are held as the small files they came in, not unpacked: 700 MB less on the page. A model's picture
// is unpacked beside the page (ImageBitmap) and sent to the graphics card; after that nobody looks at it again, unless
// the card has to be given everything anew (its driver restarted) or another scene shows it. So once it is on the card
// an <img> of the same file takes its place, which the browser unpacks when it is needed. Works for every map.
import * as THREE from 'three';

const files = new WeakMap(), waiting = new Set(), light = new WeakMap(); // picture -> its file; sources to look at; source -> its file
const make = window.createImageBitmap;
if (make) window.createImageBitmap = async function (blob, ...how) {
  const picture = await make.call(this, blob, ...how); if (blob instanceof Blob) files.set(picture, [blob, ...how.map((o) => (typeof o === 'object' ? { ...o } : o))]); return picture;
};
// (three.js tells no one about a new picture; every loader does say needsUpdate)
const told = Object.getOwnPropertyDescriptor(THREE.Texture.prototype, 'needsUpdate');
Object.defineProperty(THREE.Texture.prototype, 'needsUpdate', { ...told, set(v) { told.set.call(this, v); if (files.has(this.image) && !this.source.noted) { this.source.noted = true; waiting.add(new WeakRef(this.source)); } } });

const imageOf = (blob) => new Promise((ok, no) => { const i = new Image(), url = URL.createObjectURL(blob); i.onload = () => { URL.revokeObjectURL(url); ok(i); }; i.onerror = () => { URL.revokeObjectURL(url); no(new Error('picture')); }; i.src = url; });
const rest = (ms) => new Promise((r) => setTimeout(r, ms));

// from now on: what this renderer has sent to the card is let go, except while playing() (a fight is on)
export async function letGo(renderer, playing) {
  for (;; await rest(1000)) for (const ref of [...waiting]) {
    if (playing()) break; const s = ref.deref(), picture = s?.data, file = picture && files.get(picture); if (!file) { waiting.delete(ref); continue; }
    if (renderer.properties.get(s).__version !== s.version) continue; // not on the card yet
    waiting.delete(ref); const img = await imageOf(file[0]).catch(() => null); if (!img || s.data !== picture) continue; // (it stays as it is)
    s.data = img; light.set(s, file); picture.close();
  }
}

// For another scene that is about to send this model's pictures: unpacks them beside the page first, or the page would
// stop for it. Returns what puts the files back.
export async function unpacked(root) {
  const S = new Set(); root.traverse((o) => { for (const m of [].concat(o.material || [])) for (const t of Object.values(m)) if (t?.isTexture && light.has(t.source)) S.add(t.source); });
  const back = await Promise.all([...S].map(async (s) => { const img = s.data, picture = img instanceof Image && await make(...light.get(s)).catch(() => null); if (!picture || s.data !== img) { picture && picture.close(); return () => {}; } s.data = picture; return () => { if (s.data === picture) s.data = img; picture.close(); }; }));
  return () => back.forEach((f) => f());
}
