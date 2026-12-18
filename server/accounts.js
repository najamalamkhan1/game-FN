// Optional accounts: a player may register a unique username (case-insensitive) with a password.
// Stored in data/users.json. Passwords are hashed with scrypt + per-user salt.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = path.resolve(process.env.DATA_DIR || 'data');
const FILE = path.join(DATA_DIR, 'users.json');

let db = { users: {}, tokens: {} };
try {
  if (fs.existsSync(FILE)) db = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch (e) {
  console.error('Could not read users.json, starting empty:', e.message);
}

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, FILE);
  }, 200);
}

const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;
const RESERVED = /^(player|bot|guest|admin|server)/i;

export function validateName(name) {
  if (typeof name !== 'string' || !NAME_RE.test(name)) return '3-16 characters: letters, numbers or _';
  if (RESERVED.test(name)) return 'Names starting with Player, Bot, Guest, Admin or Server are reserved';
  return null;
}

function hash(password, salt) {
  return crypto.scryptSync(password, salt, 32).toString('hex');
}

function newToken(key) {
  const token = crypto.randomBytes(24).toString('hex');
  db.tokens[token] = key;
  save();
  return token;
}

export function register(name, password) {
  const err = validateName(name);
  if (err) return { error: err };
  if (typeof password !== 'string' || password.length < 6 || password.length > 100) return { error: 'Password must be at least 6 characters' };
  const key = name.toLowerCase();
  if (db.users[key]) return { error: 'This username is already taken' };
  const salt = crypto.randomBytes(16).toString('hex');
  db.users[key] = { name, salt, hash: hash(password, salt), created: Date.now(), kills: 0, deaths: 0, matches: 0 };
  save();
  return { token: newToken(key), name };
}

export function login(name, password) {
  if (typeof name !== 'string' || typeof password !== 'string') return { error: 'Wrong username or password' };
  const u = db.users[name.toLowerCase()];
  if (!u) return { error: 'Wrong username or password' };
  const h = hash(password, u.salt);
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
  if (!u) return;
  u.kills = (u.kills || 0) + kills;
  u.deaths = (u.deaths || 0) + deaths;
  u.matches = (u.matches || 0) + 1;
  save();
}
