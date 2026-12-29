// The logo's film while the game loads (3.7 s; the map needs longer, so nobody waits for it). Once per visit: a page that comes
// back for another map, or somebody on the way into a friend's room, sees the still logo until the server answers.
// Browsers let no page make a sound before the player's first click. So where the film may not play with sound at once, it stands
// at its first picture and asks for that click (the page goes on loading behind it); once it runs, a click or a key ends it.
// `intro` resolves when the lobby may show.
const box = document.getElementById('loading'), film = document.getElementById('introFilm');
const q = new URLSearchParams(location.search);
let seen = true; try { seen = !!sessionStorage.getItem('fl_intro'); sessionStorage.setItem('fl_intro', '1'); } catch { /* storage off: no film */ }
const skip = seen || q.has('room') || q.has('party') || q.has('nointro') || matchMedia('(prefers-reduced-motion: reduce)').matches;
export const intro = skip ? Promise.resolve() : new Promise((done) => {
  film.poster = '/video/logo.webp'; film.preload = 'auto'; box.classList.add('film');
  const either = (f, on) => { for (const t of ['pointerdown', 'keydown']) (on ? addEventListener : removeEventListener)(t, f); };
  const end = () => { clearTimeout(slow); film.pause(); either(end); either(start); done(); };
  let slow = setTimeout(end, 3000); // not here after 3 s: a slow line, on without it
  const start = (e) => { if (e.type === 'keydown' && (e.repeat || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key))) return;
    either(start); box.classList.remove('ask'); film.muted = false; film.currentTime = 0; film.play().catch(() => { film.muted = true; return film.play(); }).catch(end); };
  film.onplaying = () => { clearTimeout(slow); slow = setTimeout(end, 7000); setTimeout(either, 250, end, true); }; // (not by the click that started it)
  film.onended = film.onerror = end;
  try { film.volume = Math.min(1, JSON.parse(localStorage.getItem('fl_settings'))?.vol ?? .6); } catch { film.volume = .6; }
  for (const [type, src] of [['video/mp4', '/video/logo.mp4'], ['video/webm; codecs="av01.0.08M.10, opus"', '/video/logo.webm']]) film.append(Object.assign(document.createElement('source'), { type, src }));
  film.play().catch((e) => { if (e.name !== 'NotAllowedError') return end(); clearTimeout(slow); box.classList.add('ask'); either(start, true); });
});
// the lobby may show: the film fades, or the still logo goes
export function introAway() {
  if (!box.classList.contains('film')) { box.classList.add('hidden'); return; }
  box.classList.add('away'); setTimeout(() => { box.classList.add('hidden'); box.classList.remove('film', 'ask', 'away'); film.remove(); }, 380);
}
