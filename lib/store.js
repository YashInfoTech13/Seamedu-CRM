/* Seamedu Admission Calling Hub — secure background database
   Two ways to store data (chosen automatically):
   - DATABASE_URL set  → Neon / any PostgreSQL (free Neon plan works; nothing is lost when the free server restarts)
   - no DATABASE_URL   → a local folder (for running on your own computer)
   Everywhere:
   - Data is encrypted with AES-256-GCM when SEAMEDU_DB_KEY is set (the database never sees plain data)
   - Writes are queued one after another, so two saves never collide
   - Automatic background backups: hourly (last 48) and daily (last 90)
   - If the main record is damaged, the newest good backup is restored automatically
   - Uploaded Excel files are kept encrypted next to the data */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAGIC = 'seamedu-enc-v1';
const istSlot = () => new Date(Date.now() + 330 * 60000).toISOString(); // India time

/* ---------- backend 1: PostgreSQL (Neon) ---------- */
class PgBackend {
  constructor(url, log) {
    const { Pool } = require('pg');
    const local = /localhost|127\.0\.0\.1/.test(url) || process.env.PGSSL === 'disable';
    this.pool = new Pool({ connectionString: url, ssl: local ? false : { rejectUnauthorized: true }, max: 3, idleTimeoutMillis: 30000, connectionTimeoutMillis: 20000 });
    this.pool.on('error', (e) => log('[seamedu-db] database connection dropped: ' + e.message)); // Neon sleeps when idle; the pool reconnects
    this.name = 'Neon PostgreSQL';
  }
  async init() {
    await this.pool.query(`CREATE TABLE IF NOT EXISTS seamedu_state (id INT PRIMARY KEY, data BYTEA NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS seamedu_backups (slot TEXT PRIMARY KEY, data BYTEA NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS seamedu_uploads (id TEXT PRIMARY KEY, data BYTEA NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  }
  async readMain() { const r = await this.pool.query('SELECT data FROM seamedu_state WHERE id = 1'); return r.rows[0] ? r.rows[0].data : null; }
  async writeMain(buf) { await this.pool.query('INSERT INTO seamedu_state (id, data, updated_at) VALUES (1, $1, now()) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()', [buf]); }
  async writeBackup(slot, buf, onlyIfNew) {
    await this.pool.query(`INSERT INTO seamedu_backups (slot, data, created_at) VALUES ($1, $2, now()) ON CONFLICT (slot) DO ${onlyIfNew ? 'NOTHING' : 'UPDATE SET data = EXCLUDED.data, created_at = now()'}`, [slot, buf]);
  }
  async listBackups() { const r = await this.pool.query('SELECT slot FROM seamedu_backups ORDER BY created_at DESC'); return r.rows.map((x) => x.slot); }
  async readBackup(slot) { const r = await this.pool.query('SELECT data FROM seamedu_backups WHERE slot = $1', [slot]); return r.rows[0] ? r.rows[0].data : null; }
  async deleteBackup(slot) { await this.pool.query('DELETE FROM seamedu_backups WHERE slot = $1', [slot]); }
  async writeUpload(id, buf) { await this.pool.query('INSERT INTO seamedu_uploads (id, data) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data', [id, buf]); }
  async readUpload(id) { const r = await this.pool.query('SELECT data FROM seamedu_uploads WHERE id = $1', [id]); return r.rows[0] ? r.rows[0].data : null; }
  async close() { await this.pool.end(); }
}

/* ---------- backend 2: local folder ---------- */
class FileBackend {
  constructor(dir) {
    this.dir = dir; this.file = path.join(dir, 'db.json');
    this.backupDir = path.join(dir, 'backups'); this.uploadDir = path.join(dir, 'uploads');
    this.name = 'local folder ' + dir;
  }
  async init() { [this.dir, this.backupDir, this.uploadDir].forEach((d) => fs.mkdirSync(d, { recursive: true, mode: 0o700 })); }
  atomic(file, buf) {
    const tmp = file + '.' + process.pid + '.tmp';
    const fd = fs.openSync(tmp, 'w', 0o600);
    try { fs.writeSync(fd, buf); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  }
  async readMain() { return fs.existsSync(this.file) ? fs.readFileSync(this.file) : null; }
  async writeMain(buf) { this.atomic(this.file, buf); }
  async writeBackup(slot, buf, onlyIfNew) { const f = path.join(this.backupDir, slot + '.json'); if (onlyIfNew && fs.existsSync(f)) return; this.atomic(f, buf); }
  async listBackups() {
    return fs.readdirSync(this.backupDir).filter((f) => f.endsWith('.json'))
      .map((f) => ({ slot: f.slice(0, -5), t: fs.statSync(path.join(this.backupDir, f)).mtimeMs })).sort((a, b) => b.t - a.t).map((x) => x.slot);
  }
  async readBackup(slot) { const f = path.join(this.backupDir, slot + '.json'); return fs.existsSync(f) ? fs.readFileSync(f) : null; }
  async deleteBackup(slot) { try { fs.unlinkSync(path.join(this.backupDir, slot + '.json')); } catch (e) { /* ignore */ } }
  async writeUpload(id, buf) { this.atomic(path.join(this.uploadDir, id + '.bin'), buf); }
  async readUpload(id) { const f = path.join(this.uploadDir, id + '.bin'); return fs.existsSync(f) ? fs.readFileSync(f) : null; }
  async close() {}
}

class SeameduStore {
  constructor({ dir, key, databaseUrl, log }) {
    this.log = log || console.log;
    this.key = key ? crypto.scryptSync(String(key), 'seamedu-calling-hub', 32) : null;
    this.backend = databaseUrl ? new PgBackend(databaseUrl, this.log) : new FileBackend(dir);
    this.dirty = false; this.timer = null; this.chain = Promise.resolve();
  }
  get where() { return this.backend.name; }

  /* ---------- encryption ---------- */
  seal(buf) {
    if (!this.key) return buf;
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const data = Buffer.concat([c.update(buf), c.final()]);
    return Buffer.from(JSON.stringify({ seamedu: MAGIC, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') }));
  }
  open(buf) {
    let wrapped = null;
    if (buf[0] === 0x7b) { try { const j = JSON.parse(buf.toString('utf8')); if (j && j.seamedu === MAGIC) wrapped = j; } catch (e) { /* plain */ } }
    if (!wrapped) return buf;
    if (!this.key) throw new Error('Data is encrypted but SEAMEDU_DB_KEY is not set.');
    const d = crypto.createDecipheriv('aes-256-gcm', this.key, Buffer.from(wrapped.iv, 'base64'));
    d.setAuthTag(Buffer.from(wrapped.tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(wrapped.data, 'base64')), d.final()]);
  }
  parse(buf) { return JSON.parse(this.open(buf).toString('utf8')); }

  /* ---------- load with automatic recovery ---------- */
  async load() {
    await this.backend.init();
    const main = await this.backend.readMain();
    if (main) {
      try { return this.parse(main); }
      catch (e) {
        if (/SEAMEDU_DB_KEY|unable to authenticate/i.test(e.message)) throw new Error('Cannot open the Seamedu data: SEAMEDU_DB_KEY is missing or wrong. Never change this key.');
        this.log(`[seamedu-db] Main data could not be read (${e.message}). Trying backups…`);
      }
    }
    const slots = await this.backend.listBackups();
    for (const s of slots) {
      try { const db = this.parse(await this.backend.readBackup(s)); this.log(`[seamedu-db] Restored from backup ${s}`); return db; }
      catch (e) { /* try the next one */ }
    }
    if (main) throw new Error('The Seamedu data is damaged and no readable backup was found.');
    return null; // brand-new install
  }

  /* ---------- save (debounced, queued) + background backups ---------- */
  save(db) { this.db = db; this.dirty = true; clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 300); }
  flush() {
    clearTimeout(this.timer);
    this.chain = this.chain.then(async () => {
      if (!this.dirty || !this.db) return;
      this.dirty = false;
      const buf = this.seal(Buffer.from(JSON.stringify(this.db)));
      try {
        await this.backend.writeMain(buf);
        await this.backup(buf);
      } catch (e) { this.dirty = true; this.log('[seamedu-db] Save failed, will retry: ' + e.message); this.timer = setTimeout(() => this.flush(), 5000); }
    });
    return this.chain;
  }
  async backup(buf) {
    const iso = istSlot();
    await this.backend.writeBackup(`hourly-${iso.slice(0, 13)}`, buf, false);
    await this.backend.writeBackup(`daily-${iso.slice(0, 10)}`, buf, true);
    const all = await this.backend.listBackups();
    const drop = (prefix, keep) => all.filter((s) => s.startsWith(prefix)).sort().reverse().slice(keep);
    for (const s of [...drop('hourly-', 48), ...drop('daily-', 90)]) await this.backend.deleteBackup(s);
  }
  // Background: every few minutes write pending changes and check the data reads back
  startBackground(getDb, minutes) {
    const t = setInterval(async () => {
      try {
        if (getDb) { this.db = getDb(); this.dirty = true; }
        await this.flush();
        const main = await this.backend.readMain(); if (main) this.parse(main);
      } catch (e) { this.log('[seamedu-db] Background check failed: ' + e.message); }
    }, (minutes || 15) * 60e3);
    t.unref();
    return t;
  }
  async close() { this.dirty = true; await this.flush(); await this.backend.close(); }

  /* ---------- uploaded files (encrypted) ---------- */
  async saveUpload(id, buf) { await this.backend.writeUpload(id, this.seal(buf)); }
  async readUpload(id) {
    if (!/^[a-z0-9]+$/i.test(id)) return null;
    const b = await this.backend.readUpload(id);
    return b ? this.open(b) : null;
  }
}

module.exports = SeameduStore;
