/* Seamedu Admission Calling Hub — DEMO MODE ONLY
   Runs the same business logic in the browser with sample data.
   Not loaded by the real server deployment. In the demo the OTP is shown on screen
   instead of being emailed to the Seamedu owner, and no emails are sent. */
(function () {
  'use strict';
  const Core = window.Core, KEY = 'seamedu_demo_db_v4';
  const hash = (p) => 'demo:' + p, verify = (p, h) => h === 'demo:' + p;
  let session = null, demoOtp = null;
  const checkOtp = (u, code) => { const ok = !!(u && u.owner && demoOtp && String(code || '').trim() === demoOtp); if (ok) demoOtp = null; return ok; };
  const newOtp = () => { demoOtp = String(Math.floor(100000 + Math.random() * 900000)); return demoOtp; };

  function seed() {
    const db = Core.defaults();
    db.users.push({ id: Core.uid(), username: 'admin', name: 'Seamedu Admin', role: 'admin', owner: true, passHash: hash('Demo@1234'), active: true, mustChange: false, createdBy: 'system', createdAt: new Date().toISOString() });
    Core.loadSample(db, { hash, password: 'Demo@1234' });
    db.audit = db.audit.slice(0, 20);
    return db;
  }
  function load() { try { const s = localStorage.getItem(KEY); if (s) return JSON.parse(s); } catch (e) {} return seed(); }
  let db = load();
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} };
  persist();

  window.DemoAPI = {
    accounts: [{ u: 'admin', label: 'Main Admin (Seamedu Admin)' }, { u: 'yashinfotech', label: 'Manager (Yash InfoTech)' }, { u: 'mahesh', label: 'Telecaller' }, { u: 'sangita', label: 'Counsellor' }],
    async call(action, body) {
      await new Promise((r) => setTimeout(r, 60));
      try {
        if (action === 'login') { const u = Core.login(db, body.username, body.password, verify); session = u.id; persist(); return { ok: true }; }
        if (action === 'logout') { session = null; return { ok: true }; }
        const owner = db.users.find((u) => u.owner);
        if (action === 'owner-reset/request') {
          const m = `Demo: OTP would be emailed to ${Core.maskEmail(Core.SEAMEDU_OWNER_EMAIL)}.`;
          return owner && String(body.username || '').trim().toLowerCase() === owner.username ? { ok: true, message: `${m} Demo OTP: ${newOtp()}` } : { ok: true, message: m };
        }
        if (action === 'owner-reset/confirm') {
          if (!owner || String(body.username || '').trim().toLowerCase() !== owner.username || !checkOtp(owner, body.otp)) throw new Core.AppError('Wrong OTP or it has expired.', 403);
          Core.checkPassword(body.new); owner.passHash = hash(body.new); owner.mustChange = false; persist(); return { ok: true };
        }
        const user = db.users.find((u) => u.id === session && u.active);
        if (!user) throw new Core.AppError('Please log in.', 401);
        if (action === 'requestOwnerOtp') { if (!user.owner) throw new Core.AppError('Only the main admin uses an OTP.', 403); return { ok: true, sentTo: Core.maskEmail(Core.SEAMEDU_OWNER_EMAIL), demoOtp: newOtp() }; }
        const out = Core.run(action, { db, user, hash, verify, checkOtp }, body);
        if (action === 'importLeads') out.upload.mailed = true; // demo: pretend the email went out
        persist();
        return JSON.parse(JSON.stringify(out));
      } catch (e) { throw new Error(e.message); }
    },
    reset() { try { localStorage.removeItem(KEY); } catch (e) {} db = seed(); persist(); },
  };
})();
