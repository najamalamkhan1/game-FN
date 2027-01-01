// The logo's film while the game loads (3.7 s; the map needs longer, so nobody waits for it). On every opening and refresh of the page; not
// when the game itself changes the map, and not on the way into a friend's room: there the still logo until the server answers.
// It starts by itself (the user's own wish: no "click to start"). Browsers let no page make a sound before the player's first
// click, except pages they trust: where it is not allowed the film runs silent. The first click or key then starts it again with its
// sound; if it is over by then, the bullet and the blast are heard with that first click in the lobby. Nobody misses them.
// With sound, a click or a key ends it. `intro` resolves when the lobby may show.
const box = document.getElementById('loading'), film = document.getElementById('introFilm');
const q = new URLSearchParams(location.search);
let hop = false; try { hop = !!sessionStorage.getItem('fl_hop'); sessionStorage.removeItem('fl_hop'); } catch { /* storage off */ }
const skip = hop || q.has('room') || q.has('party') || q.has('nointro') || matchMedia('(prefers-reduced-motion: reduce)').matches;
const either = (f, on) => { for (const t of ['pointerdown', 'keydown']) (on ? addEventListener : removeEventListener)(t, f, true); };
const loud = () => { try { return Math.min(1, JSON.parse(localStorage.getItem('fl_settings'))?.vol ?? .6); } catch { return .6; } };
const heard = () => { either(heard); const a = new Audio('/video/logo.mp4'); a.volume = loud(); a.play().catch(() => {}); }; // the film's sound alone
export const intro = skip ? Promise.resolve() : new Promise((done) => {
  film.poster = '/video/logo.webp'; film.preload = 'auto'; box.classList.add('film');
  const end = () => { clearTimeout(slow); const silent = film.muted; film.pause(); either(touch); if (silent) either(heard, true); done(); };
  const touch = () => { if (!film.muted) return end(); film.muted = false; film.currentTime = 0; film.play().catch(end); };
  let slow = setTimeout(end, 3000); // not here after 3 s: a slow line, on without it
  film.onplaying = () => { clearTimeout(slow); slow = setTimeout(end, 7000); };
  film.onended = film.onerror = end; film.volume = loud();
  for (const [type, src] of [['video/mp4', '/video/logo.mp4'], ['video/webm; codecs="av01.0.08M.10, opus"', '/video/logo.webm']]) film.append(Object.assign(document.createElement('source'), { type, src }));
  film.play().catch(() => { film.muted = true; return film.play(); }).catch(end);
  either(touch, true);
});
// the lobby may show: the film fades, or the still logo goes
export function introAway() {
  if (!box.classList.contains('film')) { box.classList.add('hidden'); return; }
  box.classList.add('away'); setTimeout(() => { box.classList.add('hidden'); box.classList.remove('film', 'away'); film.remove(); }, 380);
}
