/* =====================================================================
   Seamedu Admission Calling Hub — shared business logic (Seamedu, Pune)
   One lead record = Telecaller Tracker + Counsellor Calling Tracker,
   synchronised. Used by the server (Node) and by the browser (demo).
   ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Only the Super Admin creates accounts. Only the main admin (Seamedu owner) can create another Super Admin.
  const SEAMEDU_OWNER_EMAIL = 'yashinfotech13@gmail.com';
  const ROLES = {
    admin:      { label: 'Super Admin',          rank: 4, canCreate: ['admin', 'manager', 'telecaller', 'counsellor'] },
    manager:    { label: 'Admission Manager',    rank: 3, canCreate: [] },
    telecaller: { label: 'Telecaller',           rank: 1, canCreate: [] },
    counsellor: { label: 'Counsellor',           rank: 1, canCreate: [] },
  };

  const FINAL_STATUSES = ['Admission Confirmed', 'Not Interested', 'Joined Other College'];

  function defaults() {
    return {
      seq: 1000,
      users: [],
      leads: [],
      notices: [],
      audit: [],
      uploads: [],
      settings: {
        orgName: 'Seamedu School of Pro-Expressionism',
        logoUrl: 'https://www.seamedu.com/images/seamedu-white-logo.svg',
        callStatuses: ['Connected', 'Follow-up Scheduled', 'Ringing / No Answer', 'Busy / Callback', 'Not Interested', 'Invalid / Switch Off'],
        temps: ['Hot', 'Warm', 'Cold'],
        areas: ['Filmmaking', 'Animation & VFX', 'Game Design & Development', 'Sound & Music Production', 'Photography', 'Media & Communication', 'Other'],
        meetingStatuses: ['Not Scheduled', 'Scheduled', 'Campus Visit Done', 'Online Meeting Done', 'No Show'],
        leadStatuses: ['Open', 'Interested', 'Visit Planned', 'Application Filled', 'Admission Confirmed', 'Not Interested', 'Joined Other College'],
        // From the Weekly Summary sheet: 150 calls, 5 hot, 40 connected per day; TAT plan 5 days
        targets: { dailyCalls: 150, dailyHot: 5, dailyConnected: 40, workDays: 5, telecallerTat: 5, counsellorTat: 7 },
        // From the Counsellor tracker: received 23 → FU1 24, FU2 26, FU3 30
        followups: [1, 3, 7],
      },
    };
  }

  /* ---------- dates (India time) ---------- */
  const IST = 330 * 60000;
  const todayIST = (now) => new Date((now || Date.now()) + IST).toISOString().slice(0, 10);
  const nowISO = (now) => new Date(now || Date.now()).toISOString();
  function addDays(ymd, n) {
    if (!ymd) return '';
    const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function diffDays(a, b) { // b - a in days
    if (!a || !b) return null;
    return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);
  }
  function weekRange(ymd) { // Monday–Saturday of the week containing ymd
    const d = new Date(ymd + 'T00:00:00Z'); const dow = (d.getUTCDay() + 6) % 7;
    const from = addDays(ymd, -dow); return { from, to: addDays(from, 5) };
  }
  function normDate(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'number') { // Excel serial
      const d = new Date(Math.round((v - 25569) * 86400000)); return d.toISOString().slice(0, 10);
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
    return '';
  }

  /* ---------- helpers ---------- */
  class AppError extends Error { constructor(msg, code) { super(msg); this.code = code || 400; } }
  const fail = (m, c) => { throw new AppError(m, c); };
  const str = (v, max = 300) => (v == null ? '' : String(v).trim().slice(0, max));
  const pick = (v, list) => (list.includes(v) ? v : '');
  const cleanPhone = (v) => { const d = String(v || '').replace(/\D/g, ''); return d.length > 10 ? d.slice(-10) : d; };
  // Cryptographically random ids (Node 18+ and all modern browsers have globalThis.crypto)
  const uid = () => {
    const c = typeof globalThis !== 'undefined' && globalThis.crypto;
    if (c && c.getRandomValues) { const a = new Uint8Array(10); c.getRandomValues(a); return Array.from(a, (x) => (x % 36).toString(36)).join(''); }
    return Math.random().toString(36).slice(2, 12);
  };
  const publicUser = (u) => u && ({ id: u.id, username: u.username, name: u.name, role: u.role, owner: !!u.owner, phone: u.phone || '', active: u.active, createdBy: u.createdBy || '', mustChange: !!u.mustChange, createdAt: u.createdAt, lastLogin: u.lastLogin || '', locked: !!(u.lockedUntil && u.lockedUntil > Date.now()) });
  const SOURCE_RE = /^[A-Za-z0-9][A-Za-z0-9 _\-\/.&]{1,39}$/;
  const cleanSource = (v) => { const s2 = str(v, 40); return s2 && SOURCE_RE.test(s2) ? s2 : ''; };
  function log(db, user, action, detail) {
    db.audit.unshift({ at: nowISO(), by: user ? user.name : 'system', action, detail: str(detail, 300) });
    if (db.audit.length > 2000) db.audit.length = 2000;
  }
  function checkPassword(p) {
    if (typeof p !== 'string' || p.length < 8 || p.length > 128 || !/[A-Za-z]/.test(p) || !/\d/.test(p))
      fail('Password must be 8–128 characters with letters and numbers.');
    if (/^(password|seamedu|admin|welcome|qwerty)\d*[^A-Za-z0-9]*\d*$/i.test(p) || /^(admin@1234|demo@1234|seamedu@123)$/i.test(p))
      fail('This password is too easy to guess. Choose another one.');
  }

  /* ---------- derived fields (the "synchronisation") ---------- */
  function derive(lead, settings, today) {
    const t = settings.targets, offs = settings.followups;
    today = today || todayIST();
    const d = Object.assign({}, lead);
    // Telecaller side: TAT = days from lead date to hand-over to counsellor
    if (lead.assignedOn) {
      d.tcTat = Math.max(0, diffDays(lead.date, lead.assignedOn));
      d.tcSla = d.tcTat <= t.telecallerTat ? 'ON TIME' : 'LATE';
    } else {
      d.tcTat = null;
      d.tcSla = lead.date && diffDays(lead.date, today) > t.telecallerTat ? 'OVERDUE' : 'PENDING';
    }
    // Counsellor side
    d.fu = [0, 1, 2].map((i) => {
      const f = (lead.fu && lead.fu[i]) || {};
      const tgt = lead.assignedOn ? addDays(lead.assignedOn, offs[i]) : '';
      let state = 'waiting';
      if (f.act) state = f.act <= tgt ? 'done' : 'done-late';
      else if (tgt) state = tgt < today ? 'overdue' : tgt === today ? 'today' : 'upcoming';
      return { tgt, act: f.act || '', remark: f.remark || '', meeting: f.meeting || '', state };
    });
    d.tatDeadline = lead.assignedOn ? addDays(lead.assignedOn, t.counsellorTat) : '';
    if (!lead.assignedOn) { d.cTat = ''; d.delay = 0; }
    else if (lead.completedOn) {
      d.cTat = lead.completedOn <= d.tatDeadline ? 'ON TIME' : 'LATE';
      d.delay = Math.max(0, diffDays(d.tatDeadline, lead.completedOn));
    } else {
      d.cTat = today > d.tatDeadline ? 'OVERDUE' : 'PENDING';
      d.delay = Math.max(0, diffDays(d.tatDeadline, today));
    }
    d.next = d.fu.findIndex((f) => !f.act);
    d.nextDue = !lead.completedOn && d.next >= 0 && lead.assignedOn ? d.fu[d.next] : null;
    // Journey stage 0..5
    d.stage = lead.completedOn ? 5 : lead.assignedOn ? 2 + d.fu.filter((f) => f.act).length : lead.callStatus ? 1 : 0;
    if (d.stage > 5) d.stage = 5;
    d.isFinal = FINAL_STATUSES.includes(lead.leadStatus);
    return d;
  }

  /* ---------- visibility & permissions ---------- */
  function visibleLeads(db, user) {
    if (user.role === 'admin' || user.role === 'manager') return db.leads;
    if (user.role === 'telecaller') return db.leads.filter((l) => l.telecallerId === user.id);
    if (user.role === 'counsellor') return db.leads.filter((l) => l.counsellorId === user.id);
    return [];
  }
  const isBoss = (u) => u.role === 'admin' || u.role === 'manager';
  const require = (cond, msg) => { if (!cond) fail(msg || 'You do not have access to do this.', 403); };

  function applyLeadFields(db, user, lead, body, today) {
    const S = db.settings, hist = [];
    const tcEdit = isBoss(user) || (user.role === 'telecaller' && lead.telecallerId === user.id);
    const cEdit = isBoss(user) || (user.role === 'counsellor' && lead.counsellorId === user.id);
    const set = (k, v, label) => { if (v !== undefined && lead[k] !== v) { if (lead[k] || v) hist.push(`${label}: ${v || '—'}`); lead[k] = v; } };

    if (tcEdit) {
      if (body.date !== undefined) set('date', normDate(body.date) || lead.date || today, 'Lead date');
      if (body.studentName !== undefined) set('studentName', str(body.studentName, 80), 'Student');
      if (body.phone !== undefined) {
        const p = cleanPhone(body.phone);
        if (p && p.length !== 10) fail('Contact number must be 10 digits.');
        if (p) {
          const dup = db.leads.find((l) => l.phone === p && l.id !== lead.id);
          if (dup) fail(`This number already exists as ${dup.id}. Open that lead instead.`, 409);
        }
        set('phone', p, 'Phone');
      }
      if (body.callStatus !== undefined) set('callStatus', pick(body.callStatus, S.callStatuses), 'Call status');
      if (body.area !== undefined) set('area', pick(body.area, S.areas), 'Interest');
      if (body.temp !== undefined) set('temp', pick(body.temp, S.temps), 'Lead temperature');
      if (body.tcRemark !== undefined) set('tcRemark', str(body.tcRemark), 'Telecaller remark');
      if (body.source !== undefined) set('source', cleanSource(body.source), 'Source code');
      if (body.counsellorId !== undefined && body.counsellorId !== lead.counsellorId) {
        const c = db.users.find((u) => u.id === body.counsellorId && u.role === 'counsellor' && u.active);
        if (body.counsellorId && !c) fail('Choose an active counsellor.');
        lead.counsellorId = body.counsellorId || '';
        lead.assignedOn = c ? (normDate(body.assignedOn) || today) : '';
        if (!c) { lead.completedOn = ''; }
        hist.push(c ? `Handed over to ${c.name}` : 'Counsellor removed');
      }
      if (isBoss(user) && body.telecallerId !== undefined && body.telecallerId !== lead.telecallerId) {
        const t = db.users.find((u) => u.id === body.telecallerId && u.role === 'telecaller');
        if (!t) fail('Choose a telecaller.');
        lead.telecallerId = t.id; hist.push(`Telecaller set to ${t.name}`);
      }
      if (isBoss(user) && body.assignedOn !== undefined && lead.counsellorId) {
        const a = normDate(body.assignedOn); if (a && a !== lead.assignedOn) { lead.assignedOn = a; hist.push(`Received date: ${a}`); }
      }
    }
    if (cEdit && lead.counsellorId) {
      if (Array.isArray(body.fu)) {
        lead.fu = lead.fu || [{}, {}, {}];
        body.fu.slice(0, 3).forEach((f, i) => {
          if (!f) return; const cur = lead.fu[i] || (lead.fu[i] = {});
          const act = f.act !== undefined ? normDate(f.act) : cur.act;
          const remark = f.remark !== undefined ? str(f.remark) : cur.remark;
          const meeting = i === 1 && f.meeting !== undefined ? pick(f.meeting, S.meetingStatuses) : cur.meeting;
          if (act !== cur.act || remark !== cur.remark || meeting !== cur.meeting) {
            hist.push(`Follow-up ${i + 1}${act ? ' done ' + act : ''}${meeting ? ' · ' + meeting : ''}${remark ? ' · ' + remark : ''}`);
            Object.assign(cur, { act: act || '', remark: remark || '', meeting: meeting || '' });
          }
        });
      }
      if (body.leadStatus !== undefined) set('leadStatus', pick(body.leadStatus, S.leadStatuses), 'Lead status');
      if (body.remark !== undefined) set('remark', str(body.remark), 'Counsellor remark');
      // Completion: closed status or 3rd follow-up done
      const done = FINAL_STATUSES.includes(lead.leadStatus) || !!(lead.fu && lead.fu[2] && lead.fu[2].act);
      if (done && !lead.completedOn) { lead.completedOn = normDate(body.completedOn) || today; hist.push('Lead completed'); }
      if (!done && lead.completedOn) { lead.completedOn = ''; hist.push('Lead reopened'); }
    }
    return hist;
  }

  /* ---------- reports ---------- */
  function inRange(d, from, to) { return d && d >= from && d <= to; }
  function report(db, from, to, today) {
    const S = db.settings, t = S.targets;
    const days = Math.max(1, Math.min(t.workDays, (diffDays(from, to) || 0) + 1));
    const tele = db.users.filter((u) => u.role === 'telecaller').map((u) => {
      const ls = db.leads.filter((l) => l.telecallerId === u.id && inRange(l.date, from, to)).map((l) => derive(l, S, today));
      const done = ls.filter((l) => l.tcSla === 'ON TIME' || l.tcSla === 'LATE');
      const onTime = ls.filter((l) => l.tcSla === 'ON TIME').length, late = ls.filter((l) => l.tcSla === 'LATE').length;
      return {
        id: u.id, name: u.name, active: u.active,
        leadsPlan: t.dailyCalls * days, leads: ls.length,
        hotPlan: t.dailyHot * days, hot: ls.filter((l) => l.temp === 'Hot').length,
        connPlan: t.dailyConnected * days, conn: ls.filter((l) => l.callStatus === 'Connected').length,
        tatPlan: t.telecallerTat, tat: done.length ? +(done.reduce((s, l) => s + l.tcTat, 0) / done.length).toFixed(1) : 0,
        onTime, late, compliance: onTime + late ? onTime / (onTime + late) : 0,
        handed: ls.filter((l) => l.counsellorId).length,
      };
    });
    const coun = db.users.filter((u) => u.role === 'counsellor').map((u) => {
      const ls = db.leads.filter((l) => l.counsellorId === u.id && inRange(l.assignedOn, from, to)).map((l) => derive(l, S, today));
      const fuDone = ls.reduce((s, l) => s + l.fu.filter((f) => f.act).length, 0);
      return {
        id: u.id, name: u.name, active: u.active, received: ls.length,
        fuDone, fuDue: ls.reduce((s, l) => s + l.fu.filter((f) => f.state === 'overdue').length, 0),
        meetings: ls.filter((l) => ['Campus Visit Done', 'Online Meeting Done'].includes(l.fu[1].meeting)).length,
        admissions: ls.filter((l) => l.leadStatus === 'Admission Confirmed').length,
        onTime: ls.filter((l) => l.cTat === 'ON TIME').length, late: ls.filter((l) => l.cTat === 'LATE').length,
        overdue: ls.filter((l) => l.cTat === 'OVERDUE').length, pending: ls.filter((l) => l.cTat === 'PENDING').length,
        delay: ls.reduce((s, l) => s + (l.delay || 0), 0),
      };
    });
    const all = db.leads.filter((l) => inRange(l.date, from, to)).map((l) => derive(l, S, today));
    const funnel = [
      ['Leads called', all.length],
      ['Connected', all.filter((l) => l.callStatus === 'Connected' || l.callStatus === 'Follow-up Scheduled').length],
      ['Handed to counsellor', all.filter((l) => l.counsellorId).length],
      ['Meeting / visit done', all.filter((l) => ['Campus Visit Done', 'Online Meeting Done'].includes(l.fu[1].meeting)).length],
      ['Admission confirmed', all.filter((l) => l.leadStatus === 'Admission Confirmed').length],
    ];
    return { from, to, days, tele, coun, funnel };
  }

  // Points: connected 2 · hot 5 · hand-over 3 · on-time follow-up 4 · admission 25
  function leaderboard(db, from, to, today) {
    const S = db.settings, pts = {};
    db.users.filter((u) => u.active && (u.role === 'telecaller' || u.role === 'counsellor')).forEach((u) => { pts[u.id] = { id: u.id, name: u.name, role: u.role, points: 0 }; });
    db.leads.forEach((raw) => {
      const l = derive(raw, S, today);
      const tc = pts[l.telecallerId];
      if (tc && inRange(l.date, from, to)) {
        if (l.callStatus === 'Connected') tc.points += 2;
        if (l.temp === 'Hot') tc.points += 5;
        if (l.counsellorId) tc.points += 3;
      }
      const c = pts[l.counsellorId];
      if (c) {
        l.fu.forEach((f) => { if (f.state === 'done' && inRange(f.act, from, to)) c.points += 4; });
        if (l.leadStatus === 'Admission Confirmed' && inRange(l.completedOn, from, to)) c.points += 25;
      }
    });
    return Object.values(pts).sort((a, b) => b.points - a.points);
  }

  /* ---------- actions (API) ---------- */
  // ctx: { db, user, now, hash(pw), verify(pw, hash) }
  const actions = {
    bootstrap({ db, user, now, otpRequired }) {
      const today = todayIST(now);
      const users = db.users.map((u) => ({ id: u.id, name: u.name, role: u.role, active: u.active }));
      const notices = db.notices.filter((n) => !n.roles.length || n.roles.includes(user.role) || isBoss(user))
        .map((n) => Object.assign({}, n, { read: (n.readBy || []).includes(user.id), readBy: isBoss(user) ? (n.readBy || []).length : undefined }));
      return { me: publicUser(user), today, settings: db.settings, users, leads: visibleLeads(db, user), notices, roles: ROLES, finals: FINAL_STATUSES, ownerEmailHint: maskEmail(SEAMEDU_OWNER_EMAIL), otpRequired: otpRequired !== false };
    },

    changePassword({ db, user, hash, verify, checkOtp, otpRequired }, b) {
      if (!verify(String(b.old || ''), user.passHash)) fail('Current password is not correct.');
      checkPassword(b.new);
      if (b.new === b.old) fail('New password must be different.');
      // The main admin password can only change with the OTP mailed to the Seamedu owner email
      // (OTP is switched off only while the server has no email set up; it turns on by itself once SMTP is added)
      if (user.owner && otpRequired !== false && !(checkOtp && checkOtp(user, b.otp))) fail(`Enter the valid OTP sent to ${maskEmail(SEAMEDU_OWNER_EMAIL)}.`, 403);
      user.passHash = hash(b.new); user.mustChange = false;
      log(db, user, 'Password changed', user.username);
      return { ok: true };
    },

    listUsers({ db, user }) {
      require(user.role === 'admin', 'Only the Super Admin manages accounts.');
      return db.users.map(publicUser);
    },

    createUser({ db, user, hash, now }, b) {
      const role = String(b.role || '');
      require(user.role === 'admin', 'Only the Super Admin can create new accounts.');
      require(ROLES[user.role].canCreate.includes(role), `${ROLES[user.role].label} cannot create ${role || 'this'} accounts.`);
      require(role !== 'admin' || user.owner, 'Only the main admin can create another Super Admin.');
      const username = str(b.username, 40).toLowerCase();
      if (!/^[a-z0-9._-]{3,40}$/.test(username)) fail('Username: 3–40 letters, numbers, dot, dash or underscore.');
      if (db.users.some((u) => u.username === username)) fail('This username is already taken.');
      const name = str(b.name, 60); if (!name) fail('Enter the full name.');
      checkPassword(b.password);
      const u = { id: uid(), username, name, role, phone: cleanPhone(b.phone), passHash: hash(b.password), active: true, mustChange: true, createdBy: user.name, createdAt: nowISO(now) };
      db.users.push(u); log(db, user, 'Account created', `${name} (${ROLES[role].label})`);
      return publicUser(u);
    },

    updateUser({ db, user, hash }, b) {
      const u = db.users.find((x) => x.id === b.id); if (!u) fail('Account not found.', 404);
      require(user.role === 'admin', 'Only the Super Admin manages accounts.');
      // Main admin account is protected: nobody can reset, deactivate or change its role here
      if (u.owner && (b.password || b.active !== undefined || b.role !== undefined)) fail(`The main admin account is protected. Its password changes only with the OTP sent to ${maskEmail(SEAMEDU_OWNER_EMAIL)}.`, 403);
      if (u.owner && u.id !== user.id) fail('Only the main admin can edit the main admin account.', 403);
      if (u.role === 'admin' && u.id !== user.id && !user.owner) fail('Only the main admin can manage other Super Admins.', 403);
      if (u.id === user.id && b.active === false) fail('You cannot deactivate your own account.');
      if (b.name !== undefined) u.name = str(b.name, 60) || u.name;
      if (b.phone !== undefined) u.phone = cleanPhone(b.phone);
      if (b.active !== undefined) {
        if (!b.active && u.role === 'admin' && db.users.filter((x) => x.role === 'admin' && x.active).length < 2) fail('At least one active Super Admin is needed.');
        u.active = !!b.active; log(db, user, u.active ? 'Account activated' : 'Account deactivated', u.name);
      }
      if (b.role !== undefined && b.role !== u.role) {
        require(ROLES[user.role].canCreate.includes(b.role), 'You cannot give this role.');
        require(b.role !== 'admin' || user.owner, 'Only the main admin can make someone a Super Admin.');
        log(db, user, 'Role changed', `${u.name}: ${u.role} → ${b.role}`); u.role = b.role;
      }
      if (b.password) { checkPassword(b.password); u.passHash = hash(b.password); u.mustChange = true; u.failed = 0; u.lockedUntil = 0; log(db, user, 'Password reset', u.name); }
      if (b.unlock) { u.failed = 0; u.lockedUntil = 0; log(db, user, 'Account unlocked', u.name); }
      return publicUser(u);
    },

    saveLead({ db, user, now }, b) {
      const today = todayIST(now);
      let lead;
      if (b.id) {
        lead = db.leads.find((l) => l.id === b.id); if (!lead) fail('Lead not found.', 404);
        require(visibleLeads(db, user).includes(lead), 'This lead is not assigned to you.');
      } else {
        require(user.role === 'telecaller' || isBoss(user), 'Only telecallers and managers can add leads.');
        let tcId = user.role === 'telecaller' ? user.id : b.telecallerId;
        if (!db.users.some((u) => u.id === tcId && u.role === 'telecaller')) fail('Choose the telecaller for this lead.');
        db.seq += 1;
        lead = { id: 'L-' + db.seq, telecallerId: tcId, date: today, studentName: '', phone: '', callStatus: '', area: '', temp: '', counsellorId: '', assignedOn: '', fu: [{}, {}, {}], leadStatus: 'Open', remark: '', tcRemark: '', completedOn: '', createdAt: nowISO(now), history: [] };
        if (!b.phone && !b.studentName) fail('Enter at least the student name or contact number.');
        db.leads.push(lead);
        try { applyLeadFields(db, user, lead, b, today); } catch (e) { db.leads.pop(); db.seq -= 1; throw e; }
        lead.history.push({ at: nowISO(now), by: user.name, text: 'Lead created' });
        log(db, user, 'Lead added', lead.id);
        return lead;
      }
      const hist = applyLeadFields(db, user, lead, b, today);
      if (hist.length) {
        lead.history = lead.history || [];
        lead.history.push({ at: nowISO(now), by: user.name, text: hist.join(' · ') });
        if (lead.history.length > 60) lead.history = lead.history.slice(-60);
        lead.updatedAt = nowISO(now);
      }
      return lead;
    },

    deleteLead({ db, user }, b) {
      require(isBoss(user));
      const i = db.leads.findIndex((l) => l.id === b.id); if (i < 0) fail('Lead not found.', 404);
      db.leads.splice(i, 1); log(db, user, 'Lead deleted', b.id);
      return { ok: true };
    },

    importLeads({ db, user, now }, b) {
      require(user.role === 'telecaller' || isBoss(user), 'Only telecallers, managers and admins can upload lead sheets.');
      const source = cleanSource(b.source);
      if (!source) fail('Enter the Source Code Name (2–40 letters/numbers, e.g. FB-NOV-26 or Website).');
      const rows = Array.isArray(b.rows) ? b.rows.slice(0, 5000) : [];
      if (!rows.length) fail('The sheet has no filled rows.');
      const fileName = str(b.fileName, 120).replace(/[^\w .()\-]/g, '_') || 'upload.xlsx';
      const byName = (n, role) => { n = String(n || '').trim().toLowerCase(); return n && db.users.find((u) => u.role === role && (u.name.toLowerCase() === n || u.username === n || u.name.toLowerCase().split(' ')[0] === n)); };
      let added = 0, skipped = 0; const problems = [];
      rows.forEach((r, i) => {
        const tc = user.role === 'telecaller' ? user : byName(r.telecaller, 'telecaller');
        if (!tc) { skipped++; problems.push(`Row ${i + 2}: telecaller "${r.telecaller || ''}" not found`); return; }
        const c = byName(r.counsellor, 'counsellor');
        try {
          actions.saveLead({ db, user, now }, { telecallerId: tc.id, date: r.date, studentName: r.studentName, phone: r.phone, callStatus: r.callStatus, area: r.area, temp: r.temp, counsellorId: c ? c.id : undefined, assignedOn: r.assignedOn || undefined, tcRemark: r.remark, source: cleanSource(r.source) || source });
          added++;
        } catch (e) { skipped++; if (problems.length < 30) problems.push(`Row ${i + 2}: ${e.message}`); }
      });
      const up = { id: uid(), at: nowISO(now), by: user.name, byId: user.id, role: user.role, source, fileName, rows: rows.length, added, skipped, mailed: false, hasFile: false };
      db.uploads = db.uploads || [];
      db.uploads.unshift(up); if (db.uploads.length > 1000) db.uploads.length = 1000;
      log(db, user, 'Excel uploaded', `${fileName} · source ${source} · ${added} added, ${skipped} skipped`);
      return { added, skipped, problems, upload: up };
    },

    listUploads({ db, user }) {
      require(isBoss(user), 'Only admin and managers can see upload history.');
      return (db.uploads || []).slice(0, 300);
    },

    pushNotice({ db, user, now }, b) {
      require(isBoss(user), 'Only admin and managers can push notices.');
      const title = str(b.title, 120); if (!title) fail('Enter a title.');
      const roles = (Array.isArray(b.roles) ? b.roles : []).filter((r) => ROLES[r]);
      const n = { id: uid(), title, body: str(b.body, 1500), roles, priority: b.priority === 'urgent' ? 'urgent' : 'normal', by: user.name, at: nowISO(now), readBy: [] };
      db.notices.unshift(n); if (db.notices.length > 200) db.notices.length = 200;
      log(db, user, 'Notice pushed', title);
      return n;
    },
    deleteNotice({ db, user }, b) {
      require(isBoss(user)); db.notices = db.notices.filter((n) => n.id !== b.id); return { ok: true };
    },
    readNotice({ db, user }, b) {
      const n = db.notices.find((x) => x.id === b.id); if (n) { n.readBy = n.readBy || []; if (!n.readBy.includes(user.id)) n.readBy.push(user.id); }
      return { ok: true };
    },

    saveSettings({ db, user }, b) {
      require(user.role === 'admin', 'Only the Super Admin can change settings.');
      const S = db.settings;
      const list = (v, cur) => (Array.isArray(v) ? v.map((x) => str(x, 60)).filter(Boolean).slice(0, 40) : cur);
      ['callStatuses', 'temps', 'areas', 'meetingStatuses', 'leadStatuses'].forEach((k) => { S[k] = list(b[k], S[k]); if (!S[k].length) fail('Lists cannot be empty.'); });
      if (!S.callStatuses.includes('Connected')) S.callStatuses.unshift('Connected');
      if (!S.temps.includes('Hot')) S.temps.unshift('Hot');
      if (b.targets) Object.keys(S.targets).forEach((k) => { const n = Number(b.targets[k]); if (Number.isFinite(n) && n >= 0 && n <= 10000) S.targets[k] = Math.round(n); });
      if (Array.isArray(b.followups) && b.followups.length === 3) S.followups = b.followups.map((n) => Math.max(0, Math.min(60, Math.round(Number(n) || 0))));
      if (b.orgName !== undefined) S.orgName = str(b.orgName, 60) || S.orgName;
      if (b.logoUrl !== undefined) { const u = str(b.logoUrl, 400); S.logoUrl = /^https:\/\//.test(u) || u === '' ? u : S.logoUrl; }
      log(db, user, 'Settings updated', '');
      return S;
    },

    audit({ db, user }) { require(user.role === 'admin'); return db.audit.slice(0, 300); },

    report({ db, user, now }, b) {
      require(isBoss(user));
      const today = todayIST(now), w = weekRange(today);
      return report(db, normDate(b.from) || w.from, normDate(b.to) || w.to, today);
    },
    leaderboard({ db, now }, b) {
      const today = todayIST(now), w = weekRange(today);
      return leaderboard(db, normDate(b && b.from) || w.from, normDate(b && b.to) || w.to, today);
    },
  };

  function run(name, ctx, body) {
    if (!Object.prototype.hasOwnProperty.call(actions, name)) fail('Unknown action.', 404);
    if (ctx.user.mustChange && !['bootstrap', 'changePassword', 'readNotice'].includes(name)) fail('Please set a new password first.', 403);
    return actions[name](ctx, body || {});
  }

  // 10 wrong passwords → that account is locked for 15 minutes
  const MAX_FAILS = 10, LOCK_MS = 15 * 60e3;
  function login(db, username, password, verify, now) {
    const t = now || Date.now();
    const u = db.users.find((x) => x.username === String(username || '').trim().toLowerCase());
    if (u && u.lockedUntil && u.lockedUntil > t) { verify(String(password || ''), null); fail('Too many wrong passwords. This account is locked for 15 minutes.', 423); }
    if (!u || !verify(String(password || ''), u ? u.passHash : null)) {
      if (u) {
        u.failed = (u.failed || 0) + 1;
        if (u.failed >= MAX_FAILS) { u.lockedUntil = t + LOCK_MS; u.failed = 0; log(db, null, 'Account locked (wrong passwords)', u.username); }
      }
      fail('Wrong username or password.', 401);
    }
    if (!u.active) fail('This account is deactivated. Contact your admin.', 403);
    u.failed = 0; u.lockedUntil = 0;
    u.lastLogin = nowISO(t); log(db, u, 'Logged in', u.username);
    return u;
  }
  function maskEmail(e) { const [a, d] = String(e).split('@'); return a.slice(0, 3) + '•••@' + d; }

  return { ROLES, FINAL_STATUSES, SEAMEDU_OWNER_EMAIL, defaults, derive, report, leaderboard, run, login, todayIST, addDays, diffDays, weekRange, normDate, cleanPhone, cleanSource, checkPassword, maskEmail, publicUser, uid, AppError };
});
