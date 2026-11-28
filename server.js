/* Seamedu Admission Calling Hub — secure server
   Seamedu School of Pro-Expressionism · admissions calling system
   Run:  npm install  →  npm start   (default http://localhost:3000)        */
'use strict';
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const path = require('path');
const Core = require('./public/core.js');
const SeameduStore = require('./lib/store.js');
const mailer = require('./lib/mailer.js');

const PORT = process.env.PORT || 3000;
const PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const SESSION_HOURS = Number(process.env.SESSION_HOURS || 10);
const IDLE_MINUTES = Number(process.env.SESSION_IDLE_MINUTES || 120);
// The main admin's OTP always goes to this address. It is fixed in code on purpose.
const OWNER_EMAIL = Core.SEAMEDU_OWNER_EMAIL;
const MAIL = mailer.config();
// OTP for the main admin is enforced as soon as email (SMTP) is set up. Until then the main admin works without OTP.
const OTP_ON = mailer.isConfigured(MAIL);
const APP_URL = process.env.APP_URL || '';

/* ---------- secure background database (Neon PostgreSQL or local folder) ---------- */
const DATABASE_URL = process.env.DATABASE_URL || '';
if (PROD && !DATABASE_URL) console.warn('\n  [seamedu] WARNING: DATABASE_URL (Neon) is not set — data is kept in a local folder and is LOST when a free server restarts.\n');
if (PROD && !process.env.SEAMEDU_DB_KEY) console.warn('\n  [seamedu] WARNING: SEAMEDU_DB_KEY is not set — the database is NOT encrypted on disk.\n');
if (!mailer.isConfigured(MAIL)) console.warn('\n  [seamedu] WARNING: email (SMTP_USER / SMTP_PASS) is not set — OTP and upload emails cannot be sent.\n');
const store = new SeameduStore({ dir: DATA_DIR, key: process.env.SEAMEDU_DB_KEY, databaseUrl: DATABASE_URL });
let db;
async function openDatabase() {
db = await store.load();
if (db) {
  const d = Core.defaults();
  db.settings = Object.assign(d.settings, db.settings || {});
  ['users', 'leads', 'notices', 'audit', 'uploads'].forEach((k) => { db[k] = db[k] || []; });
  // Older databases: the first Super Admin becomes the protected main admin
  if (!db.users.some((u) => u.owner)) { const a = db.users.find((u) => u.role === 'admin'); if (a) a.owner = true; }
} else {
  db = Core.defaults();
  const pass = process.env.ADMIN_PASSWORD;
  if (!pass && PROD) { console.error('\n  [seamedu] ADMIN_PASSWORD must be set for the first start in production.\n'); process.exit(1); }
  const user = (process.env.ADMIN_USER || 'admin').toLowerCase();
  db.users.push({ id: Core.uid(), username: user, name: process.env.ADMIN_NAME || 'Seamedu Admin', role: 'admin', owner: true, passHash: bcrypt.hashSync(pass || 'Seamedu@Setup1', 12), active: true, mustChange: true, createdBy: 'Seamedu system', createdAt: new Date().toISOString() });
  console.log(`\n  First run: Seamedu main admin created → username "${user}". Log in with ADMIN_PASSWORD${pass ? '' : ' (local default: Seamedu@Setup1)'}, then set a new password with the OTP sent to ${Core.maskEmail(OWNER_EMAIL)}.\n`);
}
db.sessions = db.sessions || {};
// One-time sample data (same as the demo) when SEAMEDU_SAMPLE_DATA=on. Loaded only once; remove it from Settings.
if (process.env.SEAMEDU_SAMPLE_DATA === 'on' && !db.sampleSeededOnce) {
  const r = Core.loadSample(db, { hash: (p) => bcrypt.hashSync(p, 10), password: Core.SAMPLE_PASSWORD });
  db.sampleSeededOnce = true;
  console.log(`  [seamedu] Sample data loaded: ${r.accounts} accounts, ${r.leads} leads (password for sample accounts: ${Core.SAMPLE_PASSWORD})`);
}
const ownerU = db.users.find((u) => u.owner);
if (!OTP_ON && ownerU && ownerU.mustChange) { ownerU.mustChange = false; console.log('  [seamedu] Email not set up yet: main admin can log in with ADMIN_PASSWORD and work without OTP. OTP turns on automatically once SMTP_PASS is added.'); }
console.log(`  [seamedu] data stored in: ${store.where}${process.env.SEAMEDU_DB_KEY ? ' (encrypted)' : ''}`);
}
const save = () => store.save(db);
const shutdown = async () => { try { store.db = db; await store.close(); } catch (e) { console.error(e.message); } finally { process.exit(0); } };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

/* ---------- sessions (server-side, random tokens, idle timeout) ---------- */
// Only a SHA-256 of each token is kept (in the encrypted database), so a stolen backup cannot log anyone in.
// Sessions survive the free server sleeping/restarting.
const COOKIE = PROD ? '__Host-seamedu_sid' : 'seamedu_sid';
const tokHash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const sessions = {
  get: (tok) => tok && db.sessions[tokHash(tok)],
  delete: (tok) => { if (tok && db.sessions[tokHash(tok)]) { delete db.sessions[tokHash(tok)]; save(); } },
};
function newSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions[tokHash(token)] = { userId, exp: Date.now() + SESSION_HOURS * 3600e3, seen: Date.now() };
  save();
  return token;
}
function getSession(req) {
  const tok = req.cookies[COOKIE]; const s = sessions.get(tok);
  if (!s) return null;
  if (s.exp < Date.now() || Date.now() - s.seen > IDLE_MINUTES * 60e3) { sessions.delete(tok); return null; }
  if (Date.now() - s.seen > 60e3) { s.seen = Date.now(); save(); } // save at most once a minute per session
  return s;
}
const endSessions = (userId, keepToken) => {
  const keep = keepToken && tokHash(keepToken);
  for (const k of Object.keys(db.sessions)) if (db.sessions[k].userId === userId && k !== keep) delete db.sessions[k];
  save();
};
setInterval(() => { if (!db) return; const n = Date.now(); let ch = false; for (const k of Object.keys(db.sessions)) { const s = db.sessions[k]; if (s.exp < n || n - s.seen > IDLE_MINUTES * 60e3) { delete db.sessions[k]; ch = true; } } if (ch) save(); }, 600e3).unref();

const hash = (p) => bcrypt.hashSync(p, 12);
const DUMMY = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12);
const verify = (p, h) => bcrypt.compareSync(String(p), h || DUMMY) && !!h; // same time whether the user exists or not

/* ---------- OTP for the main admin (sent only to the Seamedu owner email) ---------- */
let otp = null; // { hash, exp, tries, sentAt }
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
async function sendOwnerOtp(reason) {
  if (otp && Date.now() - otp.sentAt < 60e3) throw new Core.AppError('An OTP was sent less than a minute ago. Please check the inbox.', 429);
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  await mailer.send(MAIL, {
    to: OWNER_EMAIL,
    subject: `Seamedu Calling Hub OTP: ${code}`,
    text: `Seamedu Admission Calling Hub\n\nYour one-time password (OTP) is: ${code}\n\nPurpose: ${reason}\nIt is valid for 10 minutes and can be used once.\n\nIf you did not ask for this, someone may be trying to change the Seamedu main admin password. Do not share this code.\n\n— Seamedu Admission Calling Hub`,
  });
  otp = { hash: sha(code), exp: Date.now() + 10 * 60e3, tries: 0, sentAt: Date.now() };
  db.audit.unshift({ at: new Date().toISOString(), by: 'Seamedu system', action: 'Main admin OTP sent', detail: reason });
  save();
}
function checkOwnerOtp(user, code) {
  if (!user || !user.owner || !otp || otp.exp < Date.now()) return false;
  otp.tries += 1;
  if (otp.tries > 5) { otp = null; return false; }
  const ok = crypto.timingSafeEqual(Buffer.from(sha(String(code || '').trim())), Buffer.from(otp.hash));
  if (ok) otp = null; // one use only
  return ok;
}

/* ---------- email to the main admin ---------- */
async function notifyOwner(subject, text, attachments) {
  try { await mailer.send(MAIL, { to: OWNER_EMAIL, subject, text, attachments }); return true; }
  catch (e) { console.error('[seamedu] email failed:', e.message); return false; }
}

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
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
    },
  },
  referrerPolicy: { policy: 'same-origin' },
  hsts: PROD ? { maxAge: 31536000, includeSubDomains: true } : false,
}));
app.use((req, res, next) => { res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()'); if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store'); next(); });
app.use('/api/importLeads', express.json({ limit: '16mb' })); // Excel upload (file + rows)
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

const cookieOpts = { httpOnly: true, sameSite: 'strict', secure: PROD, maxAge: SESSION_HOURS * 3600e3, path: '/' };
const loginLimiter = rateLimit({ windowMs: 15 * 60e3, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many login attempts. Try again in 15 minutes.' } });
const otpLimiter = rateLimit({ windowMs: 15 * 60e3, max: 6, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many OTP requests. Try again in 15 minutes.' } });
const apiLimiter = rateLimit({ windowMs: 60e3, max: 300, standardHeaders: true, legacyHeaders: false });
const uploadLimiter = rateLimit({ windowMs: 60 * 60e3, max: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many uploads this hour.' } });

// CSRF guard: custom header + same-site cookie + the request must come from our own site
function csrf(req, res, next) {
  if (req.get('X-Requested-With') !== 'Seamedu') return res.status(403).json({ error: 'Blocked request.' });
  const origin = req.get('Origin');
  if (origin) { try { if (new URL(origin).host !== req.get('host')) return res.status(403).json({ error: 'Blocked request.' }); } catch (e) { return res.status(403).json({ error: 'Blocked request.' }); } }
  next();
}
const fail = (res, e) => {
  if (!(e instanceof Core.AppError)) console.error(e);
  res.status(e.code || 500).json({ error: e instanceof Core.AppError ? e.message : 'Something went wrong.' });
};

app.post('/api/login', loginLimiter, csrf, (req, res) => {
  try {
    const u = Core.login(db, req.body.username, req.body.password, verify);
    save();
    res.cookie(COOKIE, newSession(u.id), cookieOpts).json({ ok: true });
  } catch (e) { save(); fail(res, e); }
});

app.post('/api/logout', csrf, (req, res) => {
  sessions.delete(req.cookies[COOKIE]);
  res.clearCookie(COOKIE, { path: '/' }).json({ ok: true });
});

/* Main admin forgot password: OTP to the Seamedu owner email, no login needed */
app.post('/api/owner-reset/request', otpLimiter, csrf, async (req, res) => {
  const owner = db.users.find((u) => u.owner);
  const asked = String(req.body.username || '').trim().toLowerCase();
  try {
    if (owner && asked === owner.username) await sendOwnerOtp('Reset the main admin password (forgot password)');
    res.json({ ok: true, message: `If this is the main admin account, an OTP has been sent to ${Core.maskEmail(OWNER_EMAIL)}.` });
  } catch (e) { fail(res, e instanceof Core.AppError ? e : new Core.AppError('Could not send the OTP email. Check the server email settings.', 502)); }
});
app.post('/api/owner-reset/confirm', otpLimiter, csrf, (req, res) => {
  const owner = db.users.find((u) => u.owner);
  try {
    if (!owner || String(req.body.username || '').trim().toLowerCase() !== owner.username) throw new Core.AppError('Wrong OTP or it has expired.', 403);
    if (!checkOwnerOtp(owner, req.body.otp)) throw new Core.AppError('Wrong OTP or it has expired.', 403);
    Core.checkPassword(req.body.new);
    owner.passHash = hash(req.body.new); owner.mustChange = false; owner.failed = 0; owner.lockedUntil = 0;
    endSessions(owner.id);
    db.audit.unshift({ at: new Date().toISOString(), by: owner.name, action: 'Main admin password reset with OTP', detail: owner.username });
    save();
    notifyOwner('Seamedu Calling Hub: main admin password was reset', `The Seamedu main admin password was reset with an OTP at ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.\nIf this was not you, contact Yash InfoTech immediately.`);
    res.json({ ok: true });
  } catch (e) { fail(res, e); }
});

function auth(req, res) {
  const s = getSession(req);
  if (!s) { res.status(401).json({ error: 'Session expired. Please log in again.' }); return null; }
  const user = db.users.find((u) => u.id === s.userId);
  if (!user || !user.active) { sessions.delete(req.cookies[COOKIE]); res.status(401).json({ error: 'Account not available.' }); return null; }
  return user;
}

/* Logged-in main admin asks for an OTP to change the password */
app.post('/api/requestOwnerOtp', otpLimiter, csrf, async (req, res) => {
  const user = auth(req, res); if (!user) return;
  if (!user.owner) return res.status(403).json({ error: 'Only the main admin uses an OTP.' });
  try { await sendOwnerOtp('Change the main admin password'); res.json({ ok: true, sentTo: Core.maskEmail(OWNER_EMAIL) }); }
  catch (e) { fail(res, e instanceof Core.AppError ? e : new Core.AppError('Could not send the OTP email. Check the server email settings (SMTP).', 502)); }
});

/* Excel upload: keeps the original file (encrypted) and emails the main admin */
const ALLOWED = { xlsx: [0x50, 0x4b], xls: [0xd0, 0xcf], csv: null };
const MIME = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel', csv: 'text/csv' };
app.post('/api/importLeads', uploadLimiter, csrf, async (req, res) => {
  const user = auth(req, res); if (!user) return;
  try {
    const b = req.body || {};
    let fileBuf = null, ext = '';
    if (b.file && b.file.data) {
      ext = String(b.fileName || '').toLowerCase().split('.').pop();
      if (!Object.prototype.hasOwnProperty.call(ALLOWED, ext)) throw new Core.AppError('Only .xlsx, .xls or .csv files can be uploaded.');
      fileBuf = Buffer.from(String(b.file.data), 'base64');
      if (!fileBuf.length || fileBuf.length > 10 * 1024 * 1024) throw new Core.AppError('The file must be smaller than 10 MB.');
      const sig = ALLOWED[ext];
      if (sig && !(fileBuf[0] === sig[0] && fileBuf[1] === sig[1])) throw new Core.AppError('This file is not a real Excel file.');
      if (!sig && fileBuf.includes(0)) throw new Core.AppError('This file is not a real CSV file.');
    }
    const out = Core.run('importLeads', { db, user, hash, verify }, { rows: b.rows, source: b.source, fileName: b.fileName });
    const up = db.uploads.find((u) => u.id === out.upload.id);
    if (fileBuf) { await store.saveUpload(up.id, fileBuf); up.hasFile = true; up.ext = ext; }
    save();
    res.json(out);
    // Email to the main admin (in the background, after replying)
    const when = new Date(up.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
    const text = `Seamedu Admission Calling Hub — new Excel upload\n\nUploaded by : ${user.name} (${Core.ROLES[user.role].label}, @${user.username})\nSource code : ${up.source}\nFile name   : ${up.fileName}\nWhen        : ${when} IST\nRows in file: ${up.rows}\nLeads added : ${up.added}\nSkipped     : ${up.skipped}${out.problems.length ? '\n\nFirst problems:\n- ' + out.problems.slice(0, 10).join('\n- ') : ''}\n\n${APP_URL ? 'Open the hub: ' + APP_URL + '\n' : ''}The original sheet is attached.\n— Seamedu Admission Calling Hub`;
    const ok = await notifyOwner(`Seamedu Calling Hub: ${up.added} leads uploaded by ${user.name} (source ${up.source})`, text, fileBuf ? [{ filename: up.fileName, content: fileBuf, contentType: MIME[ext] }] : []);
    up.mailed = ok;
    db.audit.unshift({ at: new Date().toISOString(), by: 'Seamedu system', action: ok ? 'Upload email sent to main admin' : 'Upload email FAILED', detail: `${up.fileName} · ${up.source}` });
    save();
  } catch (e) { if (!res.headersSent) fail(res, e); else console.error(e); }
});

/* Admin downloads an original uploaded sheet */
app.get('/api/upload/:id', async (req, res) => {
  const user = auth(req, res); if (!user) return;
  if (user.role !== 'admin') return res.status(403).send('Forbidden');
  const up = db.uploads.find((u) => u.id === req.params.id);
  const buf = up && up.hasFile && await store.readUpload(up.id).catch(() => null);
  if (!buf) return res.status(404).send('File not found');
  res.setHeader('Content-Type', MIME[up.ext] || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${up.fileName.replace(/[^\w .()-]/g, '_')}"`);
  res.send(buf);
});

app.post('/api/:action', apiLimiter, csrf, (req, res) => {
  const user = auth(req, res); if (!user) return;
  try {
    const out = Core.run(req.params.action, { db, user, hash, verify, checkOtp: checkOwnerOtp, otpRequired: OTP_ON }, req.body);
    if (!['bootstrap', 'listUsers', 'audit', 'report', 'leaderboard', 'listUploads'].includes(req.params.action)) save();
    // Password changed → log out that person's other devices
    if (req.params.action === 'changePassword') {
      endSessions(user.id, req.cookies[COOKIE]);
      if (user.owner) notifyOwner('Seamedu Calling Hub: main admin password changed', `The Seamedu main admin password was changed with an OTP at ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.`);
    }
    // Admin deactivated someone or reset a password → end that person's sessions
    if (req.params.action === 'updateUser' && (req.body.active === false || req.body.password)) endSessions(req.body.id);
    res.json(out);
  } catch (e) { fail(res, e); }
});

// Admin-only full backup download (no password hashes)
app.get('/api/backup', (req, res) => {
  const user = auth(req, res); if (!user) return;
  if (user.role !== 'admin') return res.status(403).send('Forbidden');
  const safe = Object.assign({}, db, { sessions: undefined, users: db.users.map((u) => Object.assign({}, u, { passHash: undefined })) });
  db.audit.unshift({ at: new Date().toISOString(), by: user.name, action: 'Backup downloaded', detail: '' }); save();
  res.setHeader('Content-Disposition', `attachment; filename="seamedu-calling-hub-backup-${Core.todayIST()}.json"`);
  res.json(safe);
});

// Phones always check for the newest version (unchanged files are not downloaded again thanks to ETag)
app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html', maxAge: 0, setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));
app.use((req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

openDatabase().then(() => {
  save();
  store.startBackground(() => db, 10);
  app.listen(PORT, () => console.log(`Seamedu Admission Calling Hub running on http://localhost:${PORT}`));
}).catch((e) => { console.error('\n  [seamedu] Could not open the database: ' + e.message + '\n'); process.exit(1); });
