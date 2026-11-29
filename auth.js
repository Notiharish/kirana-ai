'use strict';

const {createHash, randomBytes} = require('node:crypto');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');

const SESSION_MS = 12 * 60 * 60 * 1000;

function normalizePhone(value) {
  if (typeof value !== 'string' || value.length > 32) return null;
  const phone = value.trim().replace(/[ ()-]/g, '');
  if (/^[6-9]\d{9}$/.test(phone)) return '+91' + phone;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}

const validPin = pin => typeof pin === 'string' && /^\d{4,6}$/.test(pin);
const hashToken = token => createHash('sha256').update(token).digest('hex');

function openAuth(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS store_owner (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      phone TEXT NOT NULL,
      pin_hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS store_staff (
      phone TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      pin_hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    );
  `);
  const columns = new Set(db.pragma('table_info(sessions)').map(column=>column.name));
  if (!columns.has('staff_phone')) db.exec('ALTER TABLE sessions ADD COLUMN staff_phone TEXT');
  if (!columns.has('last_active')) db.exec('ALTER TABLE sessions ADD COLUMN last_active INTEGER');
  const staff = db.prepare('SELECT phone, name, pin_hash FROM store_staff WHERE phone = ?');
  const listStaff = db.prepare('SELECT phone, name FROM store_staff ORDER BY name, phone');
  const saveStaff = db.prepare('INSERT OR REPLACE INTO store_staff VALUES (?, ?, ?)');
  const dropStaff = db.prepare('DELETE FROM store_staff WHERE phone = ?');
  const clearStaffSessions = db.prepare('DELETE FROM sessions WHERE staff_phone = ?');
  const owner = db.prepare('SELECT phone, pin_hash FROM store_owner WHERE id = 1');
  const saveOwner = db.prepare('INSERT OR REPLACE INTO store_owner VALUES (1, ?, ?)');
  const insertSession = db.prepare('INSERT INTO sessions (token_hash, expires_at, staff_phone, last_active) VALUES (?, ?, ?, ?)');
  const readSession = db.prepare('SELECT staff_phone FROM sessions WHERE token_hash = ? AND expires_at > ? AND (last_active IS NULL OR last_active > ?)');
  const touchSession = db.prepare('UPDATE sessions SET last_active = ? WHERE token_hash = ?');
  const removeSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
  const removeExpired = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');
  const clearSessions = db.prepare('DELETE FROM sessions');
  const countSessions = db.prepare('SELECT COUNT(*) AS count FROM sessions WHERE expires_at > ?');

  return {
    owner: () => owner.get(),
    staff: phone => staff.get(phone),
    staffList: () => listStaff.all(),
    saveStaff: db.transaction((phone,name,hash)=>{
      saveStaff.run(phone,name,hash);
      clearStaffSessions.run(phone);
    }),
    removeStaff: db.transaction(phone=>{
      dropStaff.run(phone);
      clearStaffSessions.run(phone);
    }),
    activeSessions: () => countSessions.get(Date.now()).count,
    deleteAllSessions: () => clearSessions.run(),
    replaceOwner: db.transaction((phone, pinHash) => {
      dropStaff.run(phone);
      saveOwner.run(phone, pinHash);
      clearSessions.run();
    }),
    createSession(previousToken, staffPhone = null) {
      const token = randomBytes(32).toString('hex');
      removeExpired.run(Date.now());
      if (isToken(previousToken)) removeSession.run(hashToken(previousToken));
      insertSession.run(hashToken(token), Date.now() + SESSION_MS, staffPhone, Date.now());
      return token;
    },
    session(token, touch = false) {
      if (!isToken(token)) return null;
      const hash = hashToken(token);
      const time = Date.now();
      const row = readSession.get(hash,time,time-15*60*1000);
      if (!row || (row.staff_phone && !staff.get(row.staff_phone))) return null;
      if (touch) touchSession.run(time,hash);
      return {role:row.staff_phone?'staff':'owner'};
    },
    deleteSession(token) {
      if (isToken(token)) removeSession.run(hashToken(token));
    },
  };
}

function isToken(token) {
  return typeof token === 'string' && /^[0-9a-f]{64}$/.test(token);
}

if (require.main === module) {
  const phone = normalizePhone(process.argv[2]);
  const pin = readFileSync(0, 'utf8').trim();
  if (!phone || !validPin(pin)) {
    console.error('Enter an Indian mobile number or an international number with country code, and a 4–6 digit PIN.');
    process.exitCode = 1;
  } else {
    const dataDirectory = process.env.KIRANA_DATA_DIR || __dirname;
    require('node:fs').mkdirSync(dataDirectory,{recursive:true});
    const db = new Database(path.join(dataDirectory,'kirana.db'));
    try {
      openAuth(db).replaceOwner(phone, bcrypt.hashSync(pin, 12));
      console.log('Store login saved. Previous sessions have been signed out.');
    } finally {
      db.close();
    }
  }
}

module.exports = {openAuth, normalizePhone, validPin, SESSION_MS};
