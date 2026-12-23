// The lobby comes first. The map's pieces wait with their work (not their download) until its fighter stands there, and
// pictures painted for a match (later) are done after that, piece by piece, before Play unlocks (main.js).
// A page without a lobby (tools/mapv2) waits for nothing.
let gate = null, open = () => {};
export const lobbyComes = () => { gate = new Promise((r) => { open = r; setTimeout(r, 8000); }); }; // (8 s: it could not be loaded)
export const lobbyDone = () => open();
export const lobbyStands = () => gate;
const jobs = [];
export const later = (f) => { if (gate) jobs.push(f); else f(); };
// lets the page draw and answer clicks, after every 40 ms of work (a message, not a timer: in a tab that is not in front
// timers run once a second)
let since = 0; const door = new MessageChannel(), waiting = [];
door.port1.onmessage = () => { since = performance.now(); waiting.shift()(); };
export const breathe = () => (performance.now() - since < 40 ? Promise.resolve() : new Promise((r) => { waiting.push(r); door.port2.postMessage(0); }));
export async function doLater() { while (jobs.length) { jobs.shift()(); await breathe(); } }
