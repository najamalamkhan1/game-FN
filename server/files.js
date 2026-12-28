// The game's files, packed for the way: models and code go out a third smaller to browsers that can unpack them (all can).
// As brotli, or as gzip for who asks for that only: a Cloudflare tunnel does, whatever the player's browser can.
// Packing happens beside the matches, one file after another after the start; until a file's turn has come it goes out as
// it is. A file changed on the disk is packed anew when it is asked for next. The packed ones are kept in memory only.
import { promises as fs, createReadStream } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const KINDS = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.glb': 'model/gltf-binary', '.hdr': 'image/vnd.radiance', '.bin': 'application/octet-stream', '.svg': 'image/svg+xml' };
const WAYS = ['br', 'gzip']; // the better one first
const C = zlib.constants, LEAST = 1024, WORTH = 0.95; // bytes; how small it must get to be sent packed

// folders: [[address, folder on the disk], ...], the first that fits is taken, as express does
export function packed(folders) {
  const kept = new Map(); // 'way file' -> { tag, body (null: not worth it) }
  const waiting = new Set(); let busy = false;
  const id = (s) => `${s.size.toString(16)}-${s.mtime.getTime().toString(16)}`, tagOf = (s, way) => `"${id(s)}-${way}"`;

  async function pack(key) {
    const way = key.split(' ', 1)[0], file = key.slice(way.length + 1), s = await fs.stat(file), parts = [], tag = tagOf(s, way);
    if (s.size < LEAST) return kept.set(key, { tag, body: null });
    const packer = way === 'br' ? zlib.createBrotliCompress({ params: { [C.BROTLI_PARAM_QUALITY]: 5, [C.BROTLI_PARAM_SIZE_HINT]: s.size } }) : zlib.createGzip();
    await pipeline(createReadStream(file), packer, new Writable({ write(d, _, ok) { parts.push(d); ok(); } }));
    const body = Buffer.concat(parts); kept.set(key, { tag, body: body.length < s.size * WORTH ? body : null });
  }
  async function work() {
    if (busy) return; busy = true;
    for (const key of waiting) { waiting.delete(key); await pack(key).catch(() => kept.delete(key)); }
    busy = false;
  }
  const want = (key) => { waiting.add(key); work(); };

  async function fileOf(url) {
    let p; try { p = decodeURIComponent(url); } catch { return null; }
    if (p.includes('\0')) return null;
    if (p.endsWith('/')) p += 'index.html';
    if (!KINDS[path.extname(p)] || p.split(/[\\/]/).some((x) => x.startsWith('.'))) return null;
    for (const [at, dir] of folders) if (p.startsWith(at)) {
      const file = path.join(dir, p.slice(at.length)); if (!file.startsWith(dir + path.sep)) return null;
      const s = await fs.stat(file).catch(() => null); if (s?.isFile()) return [file, s];
    }
    return null;
  }

  const handler = async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const found = await fileOf(req.path).catch(() => null); if (!found) return next();
    res.vary('Accept-Encoding');
    const way = WAYS.find((w) => req.acceptsEncodings(w) === w); if (req.headers.range || !way) return next();
    const [file, s] = found, key = `${way} ${file}`, have = kept.get(key), tag = tagOf(s, way);
    if (have?.tag !== tag) want(key);
    const has = req.headers['if-none-match'] || ''; // what the browser kept is this very file, packed or not: nothing is sent again
    if (has.includes(id(s))) return res.set({ 'Cache-Control': 'public, max-age=0', ETag: has }).status(304).end();
    if (have?.tag !== tag || !have.body) return next();
    res.set({ 'Content-Type': KINDS[path.extname(file)], 'Cache-Control': 'public, max-age=0', ETag: tag, 'Content-Encoding': way });
    res.set('Content-Length', have.body.length); if (req.method === 'HEAD') return res.end();
    res.end(have.body);
  };
  // everything a page may ask for; `list`: folders or files to pack without being asked
  handler.ahead = async (list) => {
    const all = [];
    for (const at of list) {
      const s = await fs.stat(at).catch(() => null); if (!s) continue;
      const files = s.isFile() ? [at] : (await fs.readdir(at, { recursive: true })).map((f) => path.join(at, f));
      for (const f of files) if (KINDS[path.extname(f)]) all.push(f);
    }
    for (const way of WAYS) for (const f of all) waiting.add(`${way} ${f}`);
    return work();
  };
  return handler;
}
