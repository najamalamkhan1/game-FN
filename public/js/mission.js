// The page's side of a mission (server/mission.js): what to do now and where, how long, who suspects something, and how it ended.
import * as THREE from 'three';
import * as A from './audio.js';

const REASONS = { lives: 'You have no lives left', escaped: 'The commander got away by helicopter', late: 'You did not get out in time' };
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const star = (on, text) => `<div class="mi-star${on ? ' on' : ''}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3 7 7.5.6-5.7 5 1.8 7.4L12 18l-6.6 4 1.800-7.400-5.700-5L9 9z"/></svg><b>${text}</b></div>`;
const GOALS = ['Commander dead, and out', 'Within 10 minutes', 'No life lost'];
export const starsOf = (stars = []) => GOALS.map((text, i) => star(stars[i], text)).join('');
export function createMission({ $, send, camera, G, world, panFor }) {
  const box = document.createElement('div'); box.id = 'mission'; box.className = 'hidden';
  box.innerHTML = '<div class="mi-top"><b></b><span></span></div><div class="mi-boss hidden"><span>Iron Commander</span><i><u></u></i></div><div class="mi-use hidden"><kbd>E</kbd><span></span><i><u></u></i></div><div class="mi-hid hidden"></div><div class="mi-at"><i></i><b class="num"></b></div>';
  $('hud').prepend(box);
  const q = (s) => box.querySelector(s), marks = new Map(), v = new THREE.Vector3();
  let now = null, minds = {}, using = false, drawn = '', cover = null, till = 0, over = null; const from = (x, z) => { v.set(x, 1.5, z); return { d: v.distanceTo(camera.position), pan: panFor(v) }; };
  const task = (m) => (m.stage === 'radio' ? ['Find out where the commander is', 'The map is in the radio room, in the village. Crouch: they see and hear you less']
    : m.stage === 'out' ? ['He is dead. Get out', 'More of them are coming'] : m.fled ? ['He is running for the helicopter', 'Stop him before it takes off'] : ['Kill the Iron Commander', m.alarm ? 'You can cut the alarm first: then nobody comes to help him' : 'His guards are close to him']);
  // from the world to the page; off the picture: at its edge, on the side to turn to
  const place = (el, x, y, z, edge) => {
    v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse); const behind = v.z > -0.1; if (behind && !edge) return el.style.display = 'none';
    v.applyMatrix4(camera.projectionMatrix); let px = behind ? -v.x : v.x, py = behind ? -v.y : v.y;
    if (edge) { const k = Math.max(Math.abs(px) / 0.9, Math.abs(py) / 0.72, behind ? 1e-3 : 0); if (behind || k > 1) { px /= k; py /= k; } } else if (Math.abs(px) > 1.05 || Math.abs(py) > 1.05) return el.style.display = 'none';
    el.style.display = ''; el.style.transform = `translate(${((px + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - py) / 2 * innerHeight).toFixed(1)}px)`;
  };
  const clear = () => { over = null; world.helicopter?.call(null); A.stopWar(); for (const el of marks.values()) el.remove(); marks.clear(); minds = {}; now = null; drawn = ''; using = false; box.classList.add('hidden'); document.body.classList.remove('mission'); };
  return {
    clear,
    on(m) { if (m.t === 'mission') { if (!now || over) { now = over = null; // (nothing comes after the end: this is the next round)
       world.helicopter?.call(null); A.startWar(); } if (now && now.use !== m.use) { if (now.use === 'radio' && m.stage !== 'radio') A.playPaper(); if (now.use === 'alarm' && !m.alarm && !m.siren) A.playSnip(); }
      const end = performance.now() / 1000 + (m.left ?? 0); if (m.left === null || !now || now.left === null || Math.abs(end - till) > 1.2) till = end; now = m; // (the countdown comes in whole seconds; the helicopter flies by the smooth one)
      box.classList.remove('hidden'); document.body.classList.add('mission'); } else minds = m.m; },
    key(down) { if (using !== down) send({ t: 'use', on: using = down }); },
    ended(m) { over = { at: performance.now(), how: m.why === 'escaped' ? 'escaped' : 'away' }; now &&= { ...now, siren: false }; },
    update() {
      if (!now) return;
      const h = world.helicopter; if (h) h.call(over ? { over: over.how } : now.fled && now.stage === 'commander' ? { left: Math.max(0, till - performance.now() / 1000) } : now.fled ? { over: 'away' } : null);
      if (over?.how === 'escaped' && performance.now() - over.at > 700) for (const [id, r] of G.remotes) if (id.startsWith('mc')) r.model.visible = false; // he is on board
      A.warAround({ heli: h?.here ? { d: h.at.distanceTo(camera.position), pan: panFor(h.at) } : null, siren: now.siren ? from(...world.places.alarm) : null, radio: from(...world.places.radio) });
      const [head, tip] = task(now), at = now.use === 'alarm' ? now.alarm : now.at;
      const s = JSON.stringify([now, G.alive]); if (s !== drawn) {
        drawn = s; q('.mi-top b').textContent = head; q('.mi-top span').textContent = tip;
        $('timer').textContent = now.left === null ? clock(now.time) : clock(now.left); $('timer').classList.toggle('hurry', now.left !== null);
        $('roomBadge').textContent = `${now.lives} ${now.lives === 1 ? 'life' : 'lives'} left`;
        q('.mi-boss').classList.toggle('hidden', now.boss === null); if (now.boss !== null) q('.mi-boss u').style.width = now.boss + '%';
        q('.mi-use').classList.toggle('hidden', !now.use || !G.alive); if (now.use) { q('.mi-use span').textContent = now.use === 'radio' ? 'Hold to take the map' : 'Hold to cut the alarm'; q('.mi-use u').style.width = now.held * 100 + '%'; }
      }
      // in a bush: does it hide him?
      const b = G.body, low = b.crouch || b.slideT > 0, c = !G.alive || !world.bush?.in(b.x, b.z) ? '' : !low ? 'Crouch to hide' : performance.now() / 1000 - (G.lastShotT || -9) < world.bush.shows ? 'Your shot gave you away' : 'Hidden';
      if (c !== cover) { cover = c; const el = q('.mi-hid'); el.textContent = c; el.className = 'mi-hid' + (c ? c === 'Hidden' ? ' on' : '' : ' hidden'); }
      place(q('.mi-at'), at[0], now.stage === 'commander' && at !== now.alarm ? 3.2 : 1.7, at[1], true); const far = Math.round(Math.hypot(at[0] - camera.position.x, at[1] - camera.position.z)); q('.mi-at b').textContent = far < 15 ? '' : far + ' m';
      // ? he wonders, ! he fights; a sniper who takes aim gives a glint
      for (const [id, el] of marks) if (!(id in minds) || !G.remotes.get(id)?.model.visible) { el.remove(); marks.delete(id); }
      for (const [id, mind] of Object.entries(minds)) {
        const r = G.remotes.get(id); if (!r || !r.model.visible) continue;
        let el = marks.get(id); if (!el) { el = document.createElement('div'); el.className = 'mi-mind'; el.innerHTML = '<b>?</b><i></i>'; box.append(el); marks.set(id, el); }
        const c = 'mi-mind' + (mind === 2 ? ' fights' : '') + (mind === 2 && r.buf.at(-1)?.weapon === 'sniper' ? ' glint' : ''); if (el.className !== c) { el.className = c; el.firstChild.textContent = mind === 2 ? '!' : '?'; }
        el.style.setProperty('--doubt', mind === 2 ? 1 : mind); const p = r.model.position; place(el, p.x, p.y + 2.35, p.z, false);
      }
    },
    // the order, before he goes: who, where, what (main.js: btnPlay). choice: { hard, pick(hard) }
    order(choice, accept) {
      let el = $('order'); if (!el) {
        el = document.createElement('div'); el.id = 'order'; el.className = 'modal hidden'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'orHead');
        el.innerHTML = `<div class="or-paper"><div class="or-left"><img src="/images/missions/iron-target.webp" alt="The Iron Commander, in black with gold on his shoulders"><b>Target</b><p>The Iron Commander. Black uniform, gold on the shoulders. Four bodyguards never leave him.</p></div>
          <div class="or-right"><h2 id="orHead">Kill the Iron Commander</h2><p>He holds Dead Front, and the village with it. Nobody goes with you, and everybody there is against you.</p>
          <img class="or-map" src="/images/missions/deadfront-map.webp" alt="Map: you start in the trench in the west, the radio room is in the village, the base is in the east">
          <ol><li><b>Find him.</b> The map in the village's radio room shows where he is.</li><li><b>Kill him.</b> Cut the alarm at the gate first and nobody comes to help. Wounded, he runs for his helicopter: you have 60 seconds.</li><li><b>Get out</b> by the south-east corner within 90 seconds.</li></ol>
          <div class="seg"><button data-h="0">Normal, 3 lives</button><button data-h="1">Hard, 1 life</button></div><div class="row tight right"><button class="btn link" id="orBack">Not now</button><button class="btn primary" id="orGo">Accept and start</button></div></div></div>`;
        document.body.append(el); el.onclick = (e) => { if (e.target === el) this.closeOrder(); };
      }
      const show = () => el.querySelectorAll('[data-h]').forEach((b) => { const on = !!+b.dataset.h === choice.hard; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      el.querySelectorAll('[data-h]').forEach((b) => { b.onclick = () => { choice.pick(!!+b.dataset.h); show(); }; }); show();
      $('orBack').onclick = () => { this.closeOrder(); $('btnPlay').focus(); }; $('orGo').onclick = () => { this.closeOrder(); accept(); }; el.classList.remove('hidden'); $('orGo').focus(); A.playPaper();
    },
    closeOrder() { $('order')?.classList.add('hidden'); },
    // the last screen, after Victory or Defeat (main.js: decide)
    why: (m) => (m.won ? 'The Iron Commander is dead, and you are out' : REASONS[m.why]),
    results(m, account) {
      return `<div class="wall"></div><h1 class="${m.won ? '' : 'lost'}">${m.won ? 'Mission complete' : 'Mission failed'}</h1><p class="mi-why">${this.why(m)}</p>
        <div class="mi-stars">${starsOf(m.stars)}</div>
        ${m.won ? `<p class="mi-new">${m.first ? '<b>You have earned the Iron skin.</b> Every fighter can wear it: choose it under Fighters. ' : ''}${account ? '' : 'Your stars are kept in this browser. Save your name in the lobby to have them everywhere.'}</p>` : ''}
        <div class="rail"><div class="end-me num"><div><b>${clock(m.time)}</b>time</div><div><b>${m.kills}</b>kills</div><div><b>${m.lost}</b>${m.lost === 1 ? 'life' : 'lives'} lost</div></div>`;
    },
  };
}
