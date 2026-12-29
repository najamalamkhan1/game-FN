// The logo's film while the game loads (3.7 s; the map needs longer, so nobody waits for it). Once per visit: a page that comes
// back for another map, or somebody on the way into a friend's room, sees the still logo until the server answers.
// It starts by itself (the user's own wish: no "click to start"). Browsers let no page make a sound before the player's first
// click, except pages they trust: where it is not allowed the film runs silent, and the first click or key gives it its sound.
// With sound, a click or a key ends it. `intro` resolves when the lobby may show.
const box = document.getElementById('loading'), film = document.getElementById('introFilm');
const q = new URLSearchParams(location.search);
let seen = true; try { seen = !!sessionStorage.getItem('fl_intro'); sessionStorage.setItem('fl_intro', '1'); } catch { /* storage off: no film */ }
const skip = seen || q.has('room') || q.has('party') || q.has('nointro') || matchMedia('(prefers-reduced-motion: reduce)').matches;
export const intro = skip ? Promise.resolve() : new Promise((done) => {
  film.poster = '/video/logo.webp'; film.preload = 'auto'; box.classList.add('film');
  const either = (f, on) => { for (const t of ['pointerdown', 'keydown']) (on ? addEventListener : removeEventListener)(t, f); };
  const end = () => { clearTimeout(slow); film.pause(); either(touch); done(); };
  const touch = () => { if (film.muted) film.muted = false; else end(); };
  let slow = setTimeout(end, 3000); // not here after 3 s: a slow line, on without it
  film.onplaying = () => { clearTimeout(slow); slow = setTimeout(end, 7000); };
  film.onended = film.onerror = end;
  try { film.volume = Math.min(1, JSON.parse(localStorage.getItem('fl_settings'))?.vol ?? .6); } catch { film.volume = .6; }
  for (const [type, src] of [['video/mp4', '/video/logo.mp4'], ['video/webm; codecs="av01.0.08M.10, opus"', '/video/logo.webm']]) film.append(Object.assign(document.createElement('source'), { type, src }));
  film.play().catch(() => { film.muted = true; return film.play(); }).catch(end);
  either(touch, true);
});
// the lobby may show: the film fades, or the still logo goes
export function introAway() {
  if (!box.classList.contains('film')) { box.classList.add('hidden'); return; }
  box.classList.add('away'); setTimeout(() => { box.classList.add('hidden'); box.classList.remove('film', 'away'); film.remove(); }, 380);
}
