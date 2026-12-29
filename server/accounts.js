// Optional accounts: a player may register a unique username (case-insensitive) with a password.
// Stored in data/users.json. Passwords are hashed with scrypt + per-user salt.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const DATA_DIR = path.resolve(process.env.DATA_DIR || 'data');
const FILE = path.join(DATA_DIR, 'users.json');

let db = { users: {}, tokens: {} };
if (fs.existsSync(FILE)) {
  const text = fs.readFileSync(FILE, 'utf8'); // cannot be read at all: the server does not start, or it would write over the accounts
  try {
    const was = JSON.parse(text); if (!was?.users || !was.tokens) throw new Error('no users or tokens in it');
    db = was;
  } catch (e) {
    const kept = `${FILE}.damaged-${Date.now()}`; fs.renameSync(FILE, kept);
    console.error(`users.json is damaged (${e.message}). It is kept as ${kept}; starting without accounts.`);
  }
}

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(db));
      fs.renameSync(tmp, FILE);
    } catch (e) { // disk full, or another program holds the file: the matches go on
      console.error('Accounts not saved, trying again in 5 s:', e.message); saveTimer = setTimeout(save, 5000);
    }
  }, 200);
}

const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;
const RESERVED = /^(player|bot|guest|admin|server)/i;

export function validateName(name) {
  if (typeof name !== 'string' || !NAME_RE.test(name)) return '3-16 characters: letters, numbers or _';
  if (RESERVED.test(name)) return 'Names starting with Player, Bot, Guest, Admin or Server are reserved';
  return null;
}

// heavy on purpose (some 50 to 90 ms), so on another thread: the matches go on meanwhile
const scrypt = promisify(crypto.scrypt);
const hash = async (password, salt) => (await scrypt(password, salt, 32)).toString('hex');

function newToken(key) {
  const token = crypto.randomBytes(24).toString('hex');
  db.tokens[token] = key;
  save();
  return token;
}

export async function register(name, password) {
  const err = validateName(name);
  if (err) return { error: err };
  if (typeof password !== 'string' || password.length < 6 || password.length > 100) return { error: 'Password must be at least 6 characters' };
  const key = name.toLowerCase();
  if (db.users[key]) return { error: 'This username is already taken' };
  const salt = crypto.randomBytes(16).toString('hex');
  const h = await hash(password, salt);
  if (db.users[key]) return { error: 'This username is already taken' }; // by somebody else, meanwhile
  db.users[key] = { name, salt, hash: h, created: Date.now(), kills: 0, deaths: 0, matches: 0 };
  save();
  return { token: newToken(key), name };
}

export async function login(name, password) {
  if (typeof name !== 'string' || typeof password !== 'string') return { error: 'Wrong username or password' };
  const u = db.users[name.toLowerCase()];
  if (!u) return { error: 'Wrong username or password' };
  const h = await hash(password, u.salt);
  if (!crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(u.hash, 'hex'))) return { error: 'Wrong username or password' };
  return { token: newToken(name.toLowerCase()), name: u.name };
}

export function logout(token) {
  if (db.tokens[token]) { delete db.tokens[token]; save(); }
}

export function userFromToken(token) {
  if (typeof token !== 'string') return null;
  const key = db.tokens[token];
  if (!key || !db.users[key]) return null;
  const u = db.users[key];
  return { key, name: u.name, kills: u.kills || 0, deaths: u.deaths || 0, matches: u.matches || 0 };
}

export function isNameTaken(name) {
  return !!db.users[String(name).toLowerCase()];
}

export function addStats(key, kills, deaths) {
  const u = db.users[key];
  if (!u || !(kills + deaths)) return; // came and went: no match played
  u.kills = (u.kills || 0) + kills;
  u.deaths = (u.deaths || 0) + deaths;
  u.matches = (u.matches || 0) + 1;
  save();
}
