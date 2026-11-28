/* Seamedu Admission Calling Hub — secure server
   Run:  npm install  →  npm start   (default http://localhost:3000)        */
'use strict';
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Core = require('./public/core.js');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PROD = process.env.NODE_ENV === 'production';
const SESSION_HOURS = Number(process.env.SESSION_HOURS || 10);

/* ---------- storage: one JSON file, atomic writes, daily backup ---------- */
fs.mkdirSync(DATA_DIR, { recursive: true });
let db;
if (fs.existsSync(DB_FILE)) {
  db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  const d = Core.defaults();
  db.settings = Object.assign(d.settings, db.settings || {});
  ['users', 'leads', 'notices', 'audit'].forEach((k) => { db[k] = db[k] || []; });
} else {
  db = Core.defaults();
  const user = (process.env.ADMIN_USER || 'admin').toLowerCase();
  const pass = process.env.ADMIN_PASSWORD || 'Admin@1234';
  db.users.push({ id: Core.uid(), username: user, name: process.env.ADMIN_NAME || 'Super Admin', role: 'admin', passHash: bcrypt.hashSync(pass, 12), active: true, mustChange: true, createdBy: 'system', createdAt: new Date().toISOString() });
  console.log(`\n  First run: Super Admin created → username "${user}"  password "${pass}" (you must change it at first login)\n`);
}
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, DB_FILE);
    const bk = path.join(DATA_DIR, `backup-${Core.todayIST()}.json`);
    if (!fs.existsSync(bk)) fs.copyFileSync(DB_FILE, bk);
  }, 300);
}
save();

/* ---------- sessions (server-side, random tokens) ---------- */
const sessions = new Map(); // token -> { userId, exp }
const COOKIE = 'sah_sid';
function newSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { userId, exp: Date.now() + SESSION_HOURS * 3600e3 });
  return token;
}
setInterval(() => { const n = Date.now(); for (const [k, s] of sessions) if (s.exp < n) sessions.delete(k); }, 600e3).unref();

const hash = (p) => bcrypt.hashSync(p, 12);
const verify = (p, h) => !!h && bcrypt.compareSync(p, h);

/* ---------- app ---------- */
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://cdn.sheetjs.com'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'"],
      frameAncestors: ["'none'"],
    },
  },
}));
app.use(express.json({ limit: '5mb' }));
app.use(cookieParser());

const cookieOpts = { httpOnly: true, sameSite: 'strict', secure: PROD, maxAge: SESSION_HOURS * 3600e3, path: '/' };
const loginLimiter = rateLimit({ windowMs: 15 * 60e3, max: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many login attempts. Try again in 15 minutes.' } });
const apiLimiter = rateLimit({ windowMs: 60e3, max: 300, standardHeaders: true, legacyHeaders: false });

// Simple CSRF guard: API calls must come from our own page (custom header + same-site cookie)
function csrf(req, res, next) {
  if (req.get('X-Requested-With') !== 'SAH') return res.status(403).json({ error: 'Blocked request.' });
  next();
}

app.post('/api/login', loginLimiter, csrf, (req, res) => {
  try {
    const u = Core.login(db, req.body.username, req.body.password, verify);
    save();
    res.cookie(COOKIE, newSession(u.id), cookieOpts).json({ ok: true });
  } catch (e) { res.status(e.code || 400).json({ error: e.message }); }
});

app.post('/api/logout', csrf, (req, res) => {
  sessions.delete(req.cookies[COOKIE]);
  res.clearCookie(COOKIE, { path: '/' }).json({ ok: true });
});

app.post('/api/:action', apiLimiter, csrf, (req, res) => {
  const s = sessions.get(req.cookies[COOKIE]);
  if (!s || s.exp < Date.now()) return res.status(401).json({ error: 'Session expired. Please log in again.' });
  const user = db.users.find((u) => u.id === s.userId);
  if (!user || !user.active) { sessions.delete(req.cookies[COOKIE]); return res.status(401).json({ error: 'Account not available.' }); }
  try {
    const out = Core.run(req.params.action, { db, user, hash, verify }, req.body);
    if (!['bootstrap', 'listUsers', 'audit', 'report', 'leaderboard'].includes(req.params.action)) save();
    // When an admin deactivates someone or resets a password, end that person's sessions
    if (req.params.action === 'updateUser' && (req.body.active === false || req.body.password)) {
      for (const [k, v] of sessions) if (v.userId === req.body.id) sessions.delete(k);
    }
    res.json(out);
  } catch (e) {
    if (!(e instanceof Core.AppError)) console.error(e);
    res.status(e.code || 500).json({ error: e instanceof Core.AppError ? e.message : 'Something went wrong.' });
  }
});

// Admin-only full backup download
app.get('/api/backup', (req, res) => {
  const s = sessions.get(req.cookies[COOKIE]);
  const user = s && db.users.find((u) => u.id === s.userId);
  if (!user || user.role !== 'admin') return res.status(403).send('Forbidden');
  const safe = Object.assign({}, db, { users: db.users.map((u) => Object.assign({}, u, { passHash: undefined })) });
  res.setHeader('Content-Disposition', `attachment; filename="calling-hub-backup-${Core.todayIST()}.json"`);
  res.json(safe);
});

app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html', maxAge: PROD ? '1h' : 0 }));
app.use((req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, () => console.log(`Seamedu Admission Calling Hub running on http://localhost:${PORT}`));
