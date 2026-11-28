/* Seamedu Admission Calling Hub — DEMO MODE ONLY
   Runs the same business logic in the browser with sample data.
   Not loaded by the real server deployment. In the demo the OTP is shown on screen
   instead of being emailed to the Seamedu owner, and no emails are sent. */
(function () {
  'use strict';
  const Core = window.Core, KEY = 'seamedu_demo_db_v2';
  const hash = (p) => 'demo:' + p, verify = (p, h) => h === 'demo:' + p;
  let session = null, demoOtp = null;
  const checkOtp = (u, code) => { const ok = !!(u && u.owner && demoOtp && String(code || '').trim() === demoOtp); if (ok) demoOtp = null; return ok; };
  const newOtp = () => { demoOtp = String(Math.floor(100000 + Math.random() * 900000)); return demoOtp; };

  function seed() {
    const db = Core.defaults(), today = Core.todayIST(), pw = hash('Demo@1234');
    const mk = (username, name, role) => { const u = { id: Core.uid(), username, name, role, passHash: pw, active: true, mustChange: false, createdBy: 'system', createdAt: new Date().toISOString() }; db.users.push(u); return u; };
    mk('admin', 'Dr. Atul Kathole', 'admin').owner = true;
    const mgr = mk('yashinfotech', 'Yash InfoTech', 'manager');
    const tcs = ['Anjali Kadam', 'Mahesh Chorghe', 'Krushna Musmade', 'Guarav Nirgule', 'Moazzam Mushtaque', 'Pooja Joshi', 'Shreyas Jagtap', 'Soni Rane']
      .map((n) => mk(n.split(' ')[0].toLowerCase(), n, 'telecaller'));
    const cs = [mk('sangita', 'Sangita', 'counsellor'), mk('rohan', 'Rohan Patil', 'counsellor')];
    const first = ['Aarav', 'Isha', 'Vivaan', 'Sneha', 'Aditya', 'Riya', 'Kabir', 'Tanvi', 'Arjun', 'Neha', 'Omkar', 'Pranali', 'Yash', 'Sakshi', 'Rahul', 'Mrunal', 'Siddhi', 'Harsh', 'Gauri', 'Nikhil'];
    const last = ['Patil', 'Deshmukh', 'Shinde', 'Kulkarni', 'Pawar', 'Jadhav', 'More', 'Gaikwad', 'Bhosale', 'Joshi'];
    let r = 7; const rnd = (n) => { r = (r * 9301 + 49297) % 233280; return Math.floor((r / 233280) * n); };
    const S = db.settings, ctxFor = (u, dayOffset) => ({ db, user: u, hash, verify, now: Date.parse(Core.addDays(today, dayOffset) + 'T06:00:00Z') });
    // the sample lead from the uploaded Counsellor tracker
    for (let i = 0; i < 90; i++) {
      const off = -rnd(13), tc = tcs[rnd(tcs.length)];
      const call = S.callStatuses[[0, 0, 0, 1, 2, 2, 3, 4, 5][rnd(9)]];
      const temp = call === 'Connected' || call === 'Follow-up Scheduled' ? S.temps[rnd(3)] : call === 'Not Interested' ? 'Cold' : '';
      const body = { studentName: `${first[rnd(20)]} ${last[rnd(10)]}`, phone: '9' + String(100000000 + rnd(899999999)).slice(0, 9), callStatus: call, area: S.areas[rnd(6)], temp, source: ['Website', 'FB-NOV-26', 'Walk-in', 'Education-Fair-Pune'][rnd(4)] };
      let lead;
      try { lead = Core.run('saveLead', ctxFor(tc, off), Object.assign({ date: Core.addDays(today, off) }, body)); } catch (e) { continue; }
      if (temp === 'Hot' || (temp === 'Warm' && rnd(2))) {
        const c = cs[rnd(2)], aOff = Math.min(0, off + rnd(3));
        Core.run('saveLead', ctxFor(tc, aOff), { id: lead.id, counsellorId: c.id });
        const age = -aOff; const fu = [{}, {}, {}];
        S.followups.forEach((d, k) => { const act = Core.addDays(today, aOff + d + (rnd(4) === 0 ? 1 : 0)); if (age >= d && act <= today && rnd(10) < 7) fu[k] = { act, remark: ['Shared brochure', 'Parents interested', 'Asked fee details', 'Visit booked'][rnd(4)], meeting: k === 1 ? S.meetingStatuses[1 + rnd(3)] : '' }; });
        const ok = fu.filter((f) => f.act && f.act <= today);
        if (ok.length) Core.run('saveLead', ctxFor(c, 0), { id: lead.id, fu, leadStatus: ok.length === 3 ? ['Admission Confirmed', 'Application Filled', 'Not Interested'][rnd(3)] : ['Interested', 'Visit Planned', 'Open'][rnd(3)] });
      }
    }
    Core.run('pushNotice', ctxFor(db.users[0], 0), { title: 'Welcome to the new Admission Calling Hub 🎉', body: 'From today all calls and follow-ups are logged here — no more separate sheets. Telecallers: hand Hot leads to a counsellor the same day. Counsellors: clear Overdue first every morning.', roles: [], priority: 'urgent' });
    Core.run('pushNotice', ctxFor(mgr, 0), { title: 'Open House this Saturday, 11 AM', body: 'Invite every Hot and Warm lead for a campus visit. Mark the meeting in Follow-up 2.', roles: ['telecaller', 'counsellor'], priority: 'normal' });
    db.uploads = [{ id: Core.uid(), at: new Date().toISOString(), by: 'Mahesh Chorghe', byId: tcs[1].id, role: 'telecaller', source: 'FB-NOV-26', fileName: 'TeleCaller_Calling.xlsx', rows: 24, added: 22, skipped: 2, mailed: true, hasFile: true }];
    db.audit = db.audit.slice(0, 20);
    return db;
  }
  function load() { try { const s = localStorage.getItem(KEY); if (s) return JSON.parse(s); } catch (e) {} return seed(); }
  let db = load();
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} };
  persist();

  window.DemoAPI = {
    accounts: [{ u: 'admin', label: 'Main Admin (Dr. Atul Kathole)' }, { u: 'yashinfotech', label: 'Manager (Yash InfoTech)' }, { u: 'mahesh', label: 'Telecaller' }, { u: 'sangita', label: 'Counsellor' }],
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
