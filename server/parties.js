// Parties: you and up to 2 friends, into matches together, on one team, on the map the leader has on the page.
//
// A member is a seat, not a connection. Another map is another page (public/js/maps.js), a reload too, and both end the
// connection: the seat, with its name and the lead, is then held for a while, and the page takes it back with the key it was
// given (hello: seat). Who comes back on another connection has another id; `sit` puts it everywhere the old one stood.
import { randomBytes } from 'node:crypto';
import { FIGHTERS, PRIMARIES } from '../shared/weapons.js';
import { validSkin } from '../shared/skins.js';

const PARTY_MAX = 3;
export const MOVING = 4001; // the page closes with this code when it goes to another map (main.js: changeMap)
const HOLD = { moving: 60e3, gone: +process.env.FIRELINE_SEAT_HOLD || 45e3 }; // how long a seat waits, ms: a map's page on its way; a reload, a lost line (main.js, backTo: 40 s), or somebody who left

const parties = new Map(); // code -> { code, leaderId, members: [seat] }
const seats = new Map(); // key -> seat { key, id, name, guestN, client (null: away), party, timer, due }

const sendTo = (c, m) => { if (c?.ws.readyState === 1) c.ws.send(JSON.stringify(m)); };
const NONE = { t: 'party', code: null, leaderId: null, members: [] };
const seatOf = (c) => c.party?.members.find((s) => s.client === c);
const leaderOf = (party) => party.members.find((s) => s.id === party.leaderId);

export function createParties({ newCode, isOpen, freeGuest }) {
  const tell = (party) => {
    const map = leaderOf(party)?.map, msg = { t: 'party', code: party.code, leaderId: party.leaderId, map: isOpen(map) ? map : null, members: party.members.map((s) => ({ id: s.id, name: s.name, ...s.look, away: !s.client })) };
    for (const s of party.members) sendTo(s.client, { ...msg, seat: s.key });
  };
  const sit = (c, party) => { const s = { key: randomBytes(16).toString('hex'), id: c.id, name: c.name, look: c.look, guestN: c.guestN, map: c.map, client: c, party, timer: 0, due: null }; party.members.push(s); seats.set(s.key, s); c.party = party; };
  const remove = (s) => {
    const party = s.party; clearTimeout(s.timer); seats.delete(s.key); party.members = party.members.filter((x) => x !== s);
    if (s.client) { s.client.party = null; sendTo(s.client, NONE); } else if (s.guestN) freeGuest(s.guestN);
    if (!party.members.length) { parties.delete(party.code); return; }
    if (party.leaderId === s.id) party.leaderId = (party.members.find((x) => x.client) || party.members[0]).id;
    tell(party);
  };
  return {
    has: (code) => parties.has(code),
    create(c) { if (!c.party) { const party = { code: newCode(), leaderId: c.id, members: [] }; parties.set(party.code, party); sit(c, party); } tell(c.party); },
    // the reason why not, or nothing
    join(c, code) {
      const party = parties.get(code);
      if (!party) return 'That party is gone. Ask for a new invite link.';
      if (party !== c.party) {
        if (party.members.length >= PARTY_MAX) return 'That party is full (3 players).';
        if (c.party) remove(seatOf(c));
        sit(c, party);
      }
      tell(party);
    },
    leave(c) { if (c.party) remove(seatOf(c)); },
    // the fighter somebody stands there as in their friends' lobby
    look(c, w, sk) {
      if (!PRIMARIES.includes(w)) return; const look = { w, sk: validSkin(FIGHTERS[w].id, String(sk || ''), c.missions) };
      if (c.look?.w === look.w && c.look.sk === look.sk) return; c.look = look;
      const s = c.party && seatOf(c); if (s) { s.look = look; tell(c.party); }
    },
    kick(c, id) { const s = c.party?.leaderId === c.id && id !== c.id && c.party.members.find((x) => x.id === id); if (s) remove(s); },
    // the connection has ended. True: its seat is held, and so is its guest name
    away(c, moving) {
      const s = c.party && seatOf(c); if (!s) return false;
      s.client = null; c.party = null; s.timer = setTimeout(remove, moving ? HOLD.moving : HOLD.gone, s); tell(s.party); return true;
    },
    // The seat this key belongs to, if it waits for somebody. One whose page is still there is not given away: a tab that was
    // duplicated has the same key.
    held(key) { const s = typeof key === 'string' ? seats.get(key) : null; return s && !s.client ? s : null; },
    // c (named by now) takes a held seat. The answer: the match it should have gone into meanwhile, { code, team }, if any
    back(c, s) {
      const party = s.party, due = s.due; clearTimeout(s.timer);
      if (party.leaderId === s.id) party.leaderId = c.id;
      if (s.guestN && s.guestN !== c.guestN) freeGuest(s.guestN); // has logged in
      Object.assign(s, { id: c.id, name: c.name, guestN: c.guestN, map: c.map, client: c, due: null }); c.party = party; tell(party); return due;
    },
    none: (c) => sendTo(c, NONE),
    // who goes into a match when c starts one: everybody of a party c leads. `size` counts those on their way as well
    group(c) { const all = c.party?.leaderId === c.id ? c.party.members : null; return all ? { there: all.map((s) => s.client).filter(Boolean), size: all.length } : { there: [c], size: 1 }; },
    // the party's match is this one: whoever is not in it yet (page of another map, or none at the moment) is let in on coming back
    going(c, room, team) { if (c.party?.leaderId === c.id) for (const s of c.party.members) s.due = s.client?.room === room ? null : { code: room.code, team, leader: c }; },
    mateIn: (c, room) => c.party?.members.find((s) => s.client && s.client !== c && s.client.room === room)?.client,
  };
}
