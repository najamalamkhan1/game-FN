// The lobby comes first. The map's pieces wait with their work (not their download) until its fighter stands there, and
// pictures painted for a match (later) are done after that, piece by piece, before Play unlocks (main.js).
// A page without a lobby (tools/mapv2) waits for nothing.
let gate = null, open = () => {};
export const lobbyComes = () => { gate = new Promise((r) => { open = r; setTimeout(r, 8000); }); }; // (8 s: it could not be loaded)
export const lobbyDone = () => open();
export const lobbyStands = () => gate;
const jobs = [];
export const later = (f) => { if (gate) jobs.push(f); else f(); };
let since = 0; // lets the page draw and answer clicks, after every 40 ms of work
export const breathe = () => (performance.now() - since < 40 ? Promise.resolve() : new Promise((r) => setTimeout(() => { since = performance.now(); r(); })));
export async function doLater() { while (jobs.length) { jobs.shift()(); await breathe(); } }
