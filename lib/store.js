/* Seamedu Admission Calling Hub — secure background database
   - One JSON database, encrypted at rest with AES-256-GCM when SEAMEDU_DB_KEY is set
   - Atomic writes (temp file + fsync + rename), so a crash never leaves a half-written file
   - Automatic background backups: hourly (last 48) and daily (last 90)
   - If the main file is damaged, the newest good backup is restored automatically
   - Uploaded Excel files are kept encrypted next to the database */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAGIC = 'seamedu-enc-v1';

class SeameduStore {
  constructor({ dir, key, log }) {
    this.dir = dir;
    this.file = path.join(dir, 'db.json');
    this.backupDir = path.join(dir, 'backups');
    this.uploadDir = path.join(dir, 'uploads');
    this.log = log || console.log;
    this.key = key ? crypto.scryptSync(String(key), 'seamedu-calling-hub', 32) : null;
    [dir, this.backupDir, this.uploadDir].forEach((d) => fs.mkdirSync(d, { recursive: true, mode: 0o700 }));
    this.dirty = false;
    this.timer = null;
  }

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
    if (buf[0] === 0x7b) { try { const j = JSON.parse(buf.toString('utf8')); if (j && j.seamedu === MAGIC) wrapped = j; } catch (e) { /* plain file */ } }
    if (!wrapped) return buf; // plain (old or unencrypted) file
    if (!this.key) throw new Error('Database is encrypted but SEAMEDU_DB_KEY is not set.');
    const d = crypto.createDecipheriv('aes-256-gcm', this.key, Buffer.from(wrapped.iv, 'base64'));
    d.setAuthTag(Buffer.from(wrapped.tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(wrapped.data, 'base64')), d.final()]);
  }

  writeAtomic(file, buf) {
    const tmp = file + '.' + process.pid + '.tmp';
    const fd = fs.openSync(tmp, 'w', 0o600);
    try { fs.writeSync(fd, buf); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  }
  readJSON(file) { return JSON.parse(this.open(fs.readFileSync(file)).toString('utf8')); }

  /* ---------- load with automatic recovery ---------- */
  load() {
    if (!fs.existsSync(this.file)) {
      const any = this.listBackups();
      if (!any.length) return null; // brand-new install
    }
    try {
      return this.readJSON(this.file);
    } catch (e) {
      if (/SEAMEDU_DB_KEY/.test(e.message)) throw e; // wrong/missing key: never overwrite data
      this.log(`[seamedu-db] Main database could not be read (${e.message}). Trying backups…`);
      for (const b of this.listBackups()) {
        try {
          const db = this.readJSON(path.join(this.backupDir, b));
          this.log(`[seamedu-db] Restored from backup ${b}`);
          if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.damaged-' + Date.now()); // keep the bad file for inspection
          return db;
        } catch (x) { /* try the next one */ }
      }
      throw new Error('Database is damaged and no readable backup was found.');
    }
  }
  listBackups() {
    try { return fs.readdirSync(this.backupDir).filter((f) => /^(hourly|daily)-.*\.json$/.test(f)).sort((a, b) => fs.statSync(path.join(this.backupDir, b)).mtimeMs - fs.statSync(path.join(this.backupDir, a)).mtimeMs); }
    catch (e) { return []; }
  }

  /* ---------- save (debounced) + background backups ---------- */
  save(db) { this.db = db; this.dirty = true; clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 250); }
  flush() {
    clearTimeout(this.timer);
    if (!this.dirty || !this.db) return;
    this.dirty = false;
    const buf = this.seal(Buffer.from(JSON.stringify(this.db)));
    this.writeAtomic(this.file, buf);
    this.backup(buf);
  }
  backup(buf) {
    const iso = new Date(Date.now() + 330 * 60000).toISOString(); // India time
    const hourly = path.join(this.backupDir, `hourly-${iso.slice(0, 13)}.json`);
    const daily = path.join(this.backupDir, `daily-${iso.slice(0, 10)}.json`);
    try {
      this.writeAtomic(hourly, buf);
      if (!fs.existsSync(daily)) this.writeAtomic(daily, buf);
      this.prune('hourly-', 48); this.prune('daily-', 90);
    } catch (e) { this.log('[seamedu-db] Backup failed: ' + e.message); }
  }
  prune(prefix, keep) {
    const files = fs.readdirSync(this.backupDir).filter((f) => f.startsWith(prefix)).sort().reverse();
    files.slice(keep).forEach((f) => { try { fs.unlinkSync(path.join(this.backupDir, f)); } catch (e) { /* ignore */ } });
  }
  // Runs in the background: writes pending changes and checks the file can be read back
  startBackground(getDb, minutes) {
    const t = setInterval(() => {
      try {
        if (getDb) { this.db = getDb(); this.dirty = true; }
        this.flush();
        this.readJSON(this.file); // integrity check
      } catch (e) { this.log('[seamedu-db] Background check failed: ' + e.message); }
    }, (minutes || 15) * 60e3);
    t.unref();
    return t;
  }

  /* ---------- uploaded files (encrypted) ---------- */
  saveUpload(id, buf) { this.writeAtomic(path.join(this.uploadDir, id + '.bin'), this.seal(buf)); }
  readUpload(id) {
    if (!/^[a-z0-9]+$/i.test(id)) return null;
    const f = path.join(this.uploadDir, id + '.bin');
    return fs.existsSync(f) ? this.open(fs.readFileSync(f)) : null;
  }
}

module.exports = SeameduStore;
