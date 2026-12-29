// The logo's film while the game loads (3.7 s; the map needs longer, so nobody waits for it). Once per visit: a page that comes
// back for another map, or somebody on the way into a friend's room, sees the still logo until the server answers.
// A click or a key ends it. `intro` resolves when the lobby may show.
const box = document.getElementById('loading'), film = document.getElementById('introFilm');
const q = new URLSearchParams(location.search);
let seen = true; try { seen = !!sessionStorage.getItem('fl_intro'); sessionStorage.setItem('fl_intro', '1'); } catch { /* storage off: no film */ }
const skip = seen || q.has('room') || q.has('party') || q.has('nointro') || matchMedia('(prefers-reduced-motion: reduce)').matches;
export const intro = skip ? Promise.resolve() : new Promise((done) => {
  box.classList.add('film');
  const end = () => { clearTimeout(slow); film.pause(); removeEventListener('pointerdown', end); removeEventListener('keydown', end); done(); };
  let slow = setTimeout(end, 3000); // not here after 3 s: a slow line, on without it
  film.onplaying = () => { clearTimeout(slow); slow = setTimeout(end, 7000); };
  film.onended = film.onerror = end;
  addEventListener('pointerdown', end); addEventListener('keydown', end);
  try { film.volume = Math.min(1, JSON.parse(localStorage.getItem('fl_settings'))?.vol ?? .6); } catch { film.volume = .6; }
  for (const [type, src] of [['video/mp4', '/video/logo.mp4'], ['video/webm; codecs="av01.0.08M.10, opus"', '/video/logo.webm']]) film.append(Object.assign(document.createElement('source'), { type, src }));
  // with sound where the browser allows it (it does once the player has used the game before), otherwise without
  film.play().catch(() => { film.muted = true; return film.play(); }).catch(end);
});
// the lobby may show: the film fades, or the still logo goes
export function introAway() {
  if (!box.classList.contains('film')) { box.classList.add('hidden'); return; }
  box.classList.add('away'); setTimeout(() => { box.classList.add('hidden'); box.classList.remove('film', 'away'); film.remove(); }, 380);
}
