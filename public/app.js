/* Seamedu Admission Calling Hub — front-end (vanilla JS, no build step) · Seamedu, Pune */
(function () {
  'use strict';
  const Core = window.Core;
  const app = document.getElementById('app');
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };

  const S = { data: null, view: 'home', f: { q: '', temp: '', call: '', tat: '', who: '', range: 'all', stage: '' }, perf: null };

  /* ---------------- API ---------------- */
  async function api(action, body) {
    if (window.DemoAPI) return window.DemoAPI.call(action, body);
    let r;
    try {
      r = await fetch('/api/' + action.replace(/[^\w\/-]/g, ''), { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Seamedu' }, body: JSON.stringify(body || {}) });
    } catch (e) { throw new Error('Cannot reach the server. Check your internet.'); }
    const j = await r.json().catch(() => ({ error: 'Unexpected server reply.' }));
    if (!r.ok) {
      if (r.status === 401 && action !== 'login') { S.data = null; renderLogin(j.error); }
      throw new Error(j.error || 'Something went wrong.');
    }
    return j;
  }

  function toast(msg, bad) {
    const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2800);
  }

  /* ---------------- helpers ---------------- */
  const D = () => S.data;
  const me = () => S.data.me;
  const isBoss = () => ['admin', 'manager'].includes(me().role);
  const uname = (id) => { const u = D().users.find((x) => x.id === id); return u ? u.name : ''; };
  const initials = (n) => String(n || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const fmt = (ymd) => { if (!ymd) return '—'; const [y, m, d] = ymd.split('-'); return `${d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1]}`; };
  const fmtDT = (iso) => { const d = new Date(iso); return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const leads = () => D().leads.map((l) => Core.derive(l, D().settings, D().today));
  const tatPill = (s) => s ? `<span class="pill ${s === 'ON TIME' ? 'ok' : s === 'PENDING' ? 'pending' : 'late'}">${esc(s)}</span>` : '<span class="muted">—</span>';
  const tempPill = (t) => t ? `<span class="pill ${esc(t.toLowerCase())}">${t === 'Hot' ? '🔥 ' : ''}${esc(t)}</span>` : '';
  const callBtns = (p) => p ? `<a class="icon-btn" href="tel:+91${esc(p)}" title="Call" data-stop>📞</a> <a class="icon-btn wa" href="https://wa.me/91${esc(p)}" target="_blank" rel="noopener" title="WhatsApp" data-stop>💬</a>` : '';
  const logoHTML = (dark) => {
    const url = D() ? D().settings.logoUrl : (window.LOGO_URL || 'https://www.seamedu.com/images/seamedu-white-logo.svg');
    const src = dark ? url : url.replace('white', 'black');
    return url ? `<img class="logo hidden" src="${esc(src)}" alt="Seamedu" data-logo><span class="wordmark" data-wm>seam<i>edu</i></span>` : `<span class="wordmark">seam<i>edu</i></span>`;
  };
  function fixLogos() {
    document.querySelectorAll('img[data-logo]').forEach((img) => {
      // Wordmark shows by default; the real logo replaces it only once it has loaded.
      const ok = () => { img.classList.remove('hidden'); const w = img.nextElementSibling; if (w) w.classList.add('hidden'); };
      if (img.complete && img.naturalWidth) ok(); else img.addEventListener('load', ok, { once: true });
    });
  }
  function ring(val, max, label, color) {
    const p = Math.min(1, max ? val / max : 0), C = 2 * Math.PI * 46;
    return `<div class="ring"><svg viewBox="0 0 110 110"><circle cx="55" cy="55" r="46" fill="none" stroke="#efede8" stroke-width="11"/>
      <circle cx="55" cy="55" r="46" fill="none" stroke="${color || 'var(--red)'}" stroke-width="11" stroke-linecap="${p > 0 ? 'round' : 'butt'}" stroke-dasharray="${(C * p).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 55 55)"/>
      <text x="55" y="53" text-anchor="middle" font-family="Poppins" font-weight="700" font-size="20" fill="#1a1a1a">${val}</text>
      <text x="55" y="72" text-anchor="middle" font-size="11" fill="#6d6b66">of ${max}</text></svg><div class="l">${esc(label)}</div></div>`;
  }
  const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

  /* ---------------- login ---------------- */
  function renderLogin(error) {
    const demo = window.DemoAPI ? window.DemoAPI.accounts : null;
    app.innerHTML = `<div class="login">
      <div class="login-art">
        <div>${logoHTML(true)}</div>
        <div>
          <h1>One hub for every <em>call</em>, every follow-up, every admission.</h1>
          <p>Telecallers and counsellors work on the same lead — no more two sheets. Targets, TAT and follow-ups update by themselves.</p>
          <div class="flow"><span><b>1</b>Call & log</span><span><b>2</b>Hand over</span><span><b>3</b>3 follow-ups</span><span><b>4</b>Admission</span></div>
        </div>
        <small style="color:#888;position:relative;z-index:1">Seamedu Admission Calling Hub · Secure staff login · Powered by <b style="color:#ddd">Yash InfoTech</b></small>
      </div>
      <div class="login-form"><form class="login-card" id="loginForm" autocomplete="on">
        <h2>Welcome to Seamedu 👋</h2><div class="sub">Log in with the account your Seamedu admin created for you.</div>
        ${error ? `<div class="err">${esc(error)}</div>` : ''}
        <label class="f"><span>Username</span><input class="in" name="username" autocomplete="username" required autofocus></label>
        <label class="f"><span>Password</span><input class="in" type="password" name="password" autocomplete="current-password" required></label>
        <button class="btn btn-red btn-block" type="submit">Log in →</button>
        <p class="muted" style="font-size:12.5px;margin-top:14px">Forgot password? Ask the Seamedu Super Admin to reset it. <a href="#" data-act="owner-reset">Main admin? Reset with OTP</a></p>
        ${demo ? `<div class="demo-box"><b>Demo accounts</b> (password <code>Demo@1234</code>) — tap to fill:<br>${demo.map((a) => `<button type="button" data-act="demo-fill" data-u="${esc(a.u)}">${esc(a.label)}</button>`).join('')}</div>` : ''}
      </form></div></div>`;
    fixLogos();
    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      try { await api('login', { username: fd.get('username'), password: fd.get('password') }); S.view = 'home'; S.f = { q: '', temp: '', call: '', tat: '', who: '', range: 'all', stage: '' }; S.perf = null; await boot(); }
      catch (err) { renderLogin(err.message); }
    });
  }

  async function boot() {
    try { S.data = await api('bootstrap'); } catch (e) { if (!S.data) renderLogin(); return; }
    if (me().mustChange) return renderPasswordChange(true);
    render();
    const unreadUrgent = D().notices.filter((n) => !n.read && n.priority === 'urgent');
    if (unreadUrgent.length) showNotice(unreadUrgent[0]);
    else if (!store.get('sah_help_' + me().id)) showHelp();
  }

  function renderPasswordChange(forced, err) {
    const owner = me().owner && D().otpRequired;
    const html = `<div class="${forced ? 'login-form' : ''}" style="${forced ? 'min-height:100vh' : ''}"><form class="login-card" id="pwForm">
      <h2>${forced ? 'Set your own password 🔒' : 'Change password'}</h2>
      <div class="sub">${forced ? 'For security, choose a new password before you start.' : ''} Use 8+ characters with letters and numbers.</div>
      ${err ? `<div class="err">${esc(err)}</div>` : ''}
      ${owner ? `<div class="sec" style="margin-bottom:12px"><b>🛡️ Main admin account</b><br><span class="muted" style="font-size:12.5px">The password can only change with the OTP sent to <b>${esc(D().ownerEmailHint)}</b>.</span>
        <div style="display:flex;gap:8px;margin-top:8px"><input class="in" name="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6-digit OTP" required style="margin:0"><button type="button" class="btn btn-dark" data-act="send-otp">Send OTP</button></div></div>` : ''}
      <label class="f"><span>Current password</span><input class="in" type="password" name="old" autocomplete="current-password" required></label>
      <label class="f"><span>New password</span><input class="in" type="password" name="new" autocomplete="new-password" required minlength="8"></label>
      <label class="f"><span>Repeat new password</span><input class="in" type="password" name="new2" autocomplete="new-password" required></label>
      <button class="btn btn-red btn-block">Save password</button>
      ${forced ? '<p style="text-align:center"><a href="#" data-act="logout">Log out</a></p>' : ''}
    </form></div>`;
    if (forced) app.innerHTML = html; else modal(html);
    document.getElementById('pwForm').addEventListener('submit', async (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      if (fd.get('new') !== fd.get('new2')) return renderPasswordChange(forced, 'The two new passwords do not match.');
      try { await api('changePassword', { old: fd.get('old'), new: fd.get('new'), otp: fd.get('otp') || undefined }); closeOverlay(); toast('Password updated ✓'); await boot(); }
      catch (er) { renderPasswordChange(forced, er.message); }
    });
  }

  /* Main admin forgot password → OTP to the Seamedu owner email */
  function ownerResetModal(msg, err) {
    modal(`<h2>🛡️ Reset main admin password</h2><p class="muted">An OTP is sent only to the Seamedu owner email. Without it the main admin password cannot change.</p>
      ${msg ? `<div class="sec" style="margin-bottom:10px">${esc(msg)}</div>` : ''}${err ? `<div class="err">${esc(err)}</div>` : ''}
      <form id="orForm"><label class="f"><span>Main admin username</span><input class="in" name="username" required autocomplete="username"></label>
      <button type="button" class="btn btn-dark" data-act="owner-send">Send OTP</button>
      <label class="f" style="margin-top:12px"><span>OTP</span><input class="in" name="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label>
      <label class="f"><span>New password</span><input class="in" type="password" name="new" autocomplete="new-password" minlength="8"></label>
      <div style="display:flex;gap:10px;justify-content:flex-end"><button type="button" class="btn btn-ghost" data-act="close">Cancel</button><button class="btn btn-red">Reset password</button></div></form>`);
    const f = document.getElementById('orForm');
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api('owner-reset/confirm', { username: f.username.value, otp: f.otp.value, new: f.new.value }); closeOverlay(); renderLogin(); toast('Main admin password reset ✓ Please log in.'); }
      catch (x) { toast(x.message, true); }
    });
  }

  /* ---------------- shell ---------------- */
  function navItems() {
    const r = me().role, L = leads();
    const due = L.filter((l) => l.nextDue && ['overdue', 'today'].includes(l.nextDue.state)).length;
    const unread = D().notices.filter((n) => !n.read).length;
    const items = [['home', '🏠', 'Home']];
    items.push(['leads', '📋', r === 'telecaller' || r === 'counsellor' ? 'My Leads' : 'All Leads']);
    if (r !== 'telecaller') items.push(['follow', '⏰', 'Follow-ups', due]);
    if (isBoss()) items.push(['perf', '📊', 'Performance']);
    items.push(['champs', '🏆', 'Champions']);
    items.push(['notices', '📣', 'Notices', unread]);
    if (r === 'admin') items.push(['team', '👥', 'Team & Access']);
    if (r === 'admin') items.push(['settings', '⚙️', 'Settings']);
    return items;
  }
  function render() {
    const m = me();
    app.innerHTML = `<div class="shell">
      <aside class="side">
        <div class="brand">${logoHTML(true)}<small>Seamedu Admission Calling Hub</small><small class="pwr">Powered by Yash InfoTech</small></div>
        <nav class="nav">${navItems().map(([k, ic, lb, b]) => `<a data-act="nav" data-v="${k}" class="${S.view === k ? 'on' : ''}"><span class="ic">${ic}</span><span class="lb">${lb}</span><span class="lbs">${{ leads: 'Leads', perf: 'Reports', champs: 'Champions', team: 'Team', follow: 'Follow-ups' }[k] || lb}</span>${b ? `<span class="badge">${b}</span>` : ''}</a>`).join('')}</nav>
        <div class="me"><div class="avatar">${esc(initials(m.name))}</div><div><b>${esc(m.name)}</b><small>${esc(D().roles[m.role].label)}</small></div>
          <button title="Log out" data-act="logout">⎋</button></div>
      </aside>
      <main class="main" id="main"></main></div>`;
    fixLogos(); renderView();
  }
  function setTop(title, extra) {
    return `<div class="top"><div class="ttl"><h1>${title}</h1><span class="date">${new Date(D().today + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span></div><span class="sp"></span>${extra ? `<div class="tacts">${extra}</div>` : ''}
      <div class="ticons"><button class="btn btn-ghost btn-sm mob" data-act="pw" aria-label="Change password" title="Change password">🔒</button><button class="btn btn-ghost btn-sm" data-act="help" aria-label="How it works" title="How it works"><b class="q">?</b><span class="lbl"> How it works</span></button><button class="btn btn-ghost btn-sm mob" data-act="logout" aria-label="Log out" title="Log out"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg></button></div></div>`;
  }
  function renderView() {
    const main = document.getElementById('main'); if (!main) return;
    const v = { home: viewHome, leads: viewLeads, follow: viewFollow, perf: viewPerf, champs: viewChamps, notices: viewNotices, team: viewTeam, settings: viewSettings }[S.view] || viewHome;
    main.innerHTML = v();
    if (S.view === 'perf') loadPerf();
    if (S.view === 'champs') loadChamps();
    if (S.view === 'team') loadTeam();
    if (S.view === 'settings') loadAudit();
    if (S.view === 'home' && isBoss()) loadHomeBoss();
  }
  async function refresh() { S.data = await api('bootstrap'); render(); }

  /* ---------------- HOME ---------------- */
  // Champion highlight: leader of the week (or of the prize contest) + your own rank
  const MEDAL = ['🥇', '🥈', '🥉'];
  function champBanner() {
    const c = D().champ; if (!c) return '';
    const top = c.board.filter((p) => p.points > 0), lead = top[0];
    const pz = c.prize, mine = c.mine, my = mine >= 0 ? mine + 1 : 0;
    if (!lead && !pz) return '';
    const days = pz ? Math.max(0, Core.diffDays(D().today, pz.to)) : 0;
    let you = '';
    if (my && (me().role === 'telecaller' || me().role === 'counsellor')) {
      you = my === 1 ? '<b>You are #1 — defend the crown! 👑</b>' : `You are <b>#${my}</b> with ${c.myPts} pts${top[my - 2] ? ` · <b>${top[my - 2].points - c.myPts + 1} pts</b> to pass ${esc(top[my - 2].name.split(' ')[0])}` : ''}`;
    }
    return `<div class="champ-banner" data-act="nav" data-v="champs" role="button" tabindex="0">
      <div class="cb-trophy">🏆</div>
      <div class="cb-main">
        <small>${pz ? `🎁 ${esc(pz.title)} · ${days ? days + ' day' + (days === 1 ? '' : 's') + ' left' : 'last day'}` : 'Champion of the week'}</small>
        <div class="cb-name">${lead ? `${esc(lead.name)} <span>${lead.points} pts</span>` : 'Be the first to score!'}</div>
        <div class="cb-podium">${top.slice(0, 3).map((p, i) => `<span>${MEDAL[i]} ${esc(p.name.split(' ')[0])} · ${p.points}</span>`).join('')}</div>
        ${you ? `<div class="cb-you">${you}</div>` : ''}
      </div>
      ${pz ? `<div class="cb-prize"><small>Winner gets</small><b>${esc(pz.rewards[0])}</b></div>` : ''}
      <span class="cb-go">›</span></div>`;
  }
  function noticeStrip() {
    const n = D().notices.find((x) => !x.read);
    return n ? `<div class="notice-bar"><span style="font-size:20px">📣</span><div style="flex:1"><b>${esc(n.title)}</b><div>${esc(n.body.length > 170 ? n.body.slice(0, 170).replace(/\s+\S*$/, '') + '…' : n.body)}</div><small class="muted">From ${esc(n.by)} · ${fmtDT(n.at)}</small></div><button class="btn btn-ghost btn-sm" data-act="read" data-id="${n.id}">Got it ✓</button></div>` : '';
  }
  function viewHome() {
    const r = me().role, L = leads(), t = D().settings.targets, today = D().today;
    const first = esc(isBoss() ? me().name : me().name.split(' ')[0]);
    let body = '';
    if (r === 'telecaller') {
      const td = L.filter((l) => l.date === today);
      const waiting = L.filter((l) => !l.counsellorId && (l.temp === 'Hot' || l.temp === 'Warm' || l.callStatus === 'Connected'));
      const callback = L.filter((l) => !l.counsellorId && ['Ringing / No Answer', 'Busy / Callback', 'Follow-up Scheduled'].includes(l.callStatus));
      body = `<div class="hero"><div><h2>${greet()}, ${first}!</h2><p>Your mission today: ${t.dailyCalls} calls · ${t.dailyConnected} connected · ${t.dailyHot} hot leads.</p></div>
          <div class="actions"><button class="btn btn-red" data-act="new">＋ Log a call</button><button class="btn btn-ghost" data-act="import">⬆ Upload Excel</button></div></div>
        ${noticeStrip()}${champBanner()}
        <div class="grid g2">
          <div class="card"><h3>🎯 Today's mission</h3><div class="ring-wrap">
            ${ring(td.length, t.dailyCalls, 'Calls logged')}${ring(td.filter((l) => l.callStatus === 'Connected').length, t.dailyConnected, 'Connected', 'var(--ink)')}${ring(td.filter((l) => l.temp === 'Hot').length, t.dailyHot, 'Hot leads', 'var(--warn)')}</div></div>
          <div class="card"><h3>🤝 Ready to hand over <span class="sp"></span><span class="pill dark">${waiting.length}</span></h3>
            <p class="muted" style="margin-top:-6px">Interested students not yet given to a counsellor. Hand over within ${t.telecallerTat} days to stay ON TIME.</p>
            ${leadList(waiting.slice(0, 6), (l) => `${tempPill(l.temp)} ${tatPill(l.tcSla)}`)}</div>
          <div class="card"><h3>🔁 Call back again <span class="sp"></span><span class="pill">${callback.length}</span></h3>${leadList(callback.slice(0, 6), (l) => `<span class="pill">${esc(l.callStatus)}</span>`)}</div>
          <div class="card"><h3>📈 This week</h3>${weekMini(L)}</div>
        </div>`;
    } else if (r === 'counsellor') {
      const open = L.filter((l) => l.nextDue);
      const od = open.filter((l) => l.nextDue.state === 'overdue'), td = open.filter((l) => l.nextDue.state === 'today');
      const w = Core.weekRange(today);
      const doneToday = L.reduce((s, l) => s + l.fu.filter((f) => f.act === today).length, 0);
      body = `<div class="hero"><div><h2>${greet()}, ${first}!</h2><p>${td.length} follow-ups due today${od.length ? ` · <b style="color:#fff">${od.length} overdue</b> — clear these first` : ' · nothing overdue 🎉'}</p></div>
          <div class="actions"><button class="btn btn-red" data-act="nav" data-v="follow">Open my follow-ups →</button></div></div>
        ${noticeStrip()}${champBanner()}
        <div class="grid g4" style="margin-bottom:16px">
          ${kpi('Leads with me', L.length, `${open.length} still open`, true)}
          ${kpi('Follow-ups done today', doneToday, 'keep the streak going')}
          ${kpi('TAT on time', L.filter((l) => l.cTat === 'ON TIME').length, `${L.filter((l) => l.cTat === 'LATE' || l.cTat === 'OVERDUE').length} late / overdue`)}
          ${kpi('Admissions this week', L.filter((l) => l.leadStatus === 'Admission Confirmed' && l.completedOn >= w.from).length, 'your wins 🏆')}
        </div>
        <div class="grid g2">
          <div class="card"><h3>🚨 Overdue <span class="sp"></span><span class="pill late">${od.length}</span></h3>${leadList(od, (l) => `<span class="pill late">FU${l.next + 1} · ${fmt(l.nextDue.tgt)}</span>`)}</div>
          <div class="card"><h3>📅 Due today <span class="sp"></span><span class="pill dark">${td.length}</span></h3>${leadList(td, (l) => `<span class="pill dark">FU${l.next + 1}</span>`)}</div>
        </div>`;
    } else {
      body = `<div class="hero"><div><h2>${greet()}, ${first}!</h2><p>Here is the whole admission team at a glance — calls, hand-overs, follow-ups and TAT.</p></div>
          <div class="actions"><button class="btn btn-red" data-act="push">📣 Push a notice</button><button class="btn btn-ghost" data-act="nav" data-v="team">＋ Create account</button></div></div>
        ${noticeStrip()}${champBanner()}<div id="bossHome"><div class="card empty">Loading team view…</div></div>`;
    }
    return setTop('Home') + body;
  }
  function kpi(l, v, s, red) { return `<div class="card kpi ${red ? 'red' : ''}"><div class="l">${esc(l)}</div><div class="v">${v}</div><div class="s">${s}</div></div>`; }
  function leadList(arr, right) {
    if (!arr.length) return '<div class="empty"><span class="big">✨</span>All clear here.</div>';
    return `<div class="list">${arr.map((l) => `<div class="row" data-act="open" data-id="${l.id}"><div class="avatar" style="background:var(--ink)">${esc(initials(l.studentName || '?'))}</div>
      <div class="who"><b>${esc(l.studentName || 'Unnamed student')}</b><small>${esc(l.id)} · ${esc(l.phone || 'no number')}${l.area ? ' · ' + esc(l.area) : ''}</small></div>${right(l)} ${callBtns(l.phone)}</div>`).join('')}</div>`;
  }
  function weekMini(L) {
    const w = Core.weekRange(D().today), t = D().settings.targets;
    const wk = L.filter((l) => l.date >= w.from && l.date <= w.to);
    const rows = [['Calls', wk.length, t.dailyCalls * t.workDays], ['Connected', wk.filter((l) => l.callStatus === 'Connected').length, t.dailyConnected * t.workDays], ['Hot leads', wk.filter((l) => l.temp === 'Hot').length, t.dailyHot * t.workDays]];
    return rows.map(([n, a, p]) => `<div style="margin-bottom:12px"><div style="display:flex;justify-content:space-between"><span>${n}</span><b>${a} / ${p} · ${pct(a, p)}%</b></div><div class="bar ${pct(a, p) >= 100 ? 'ok' : ''}"><i style="width:${Math.min(100, pct(a, p))}%"></i></div></div>`).join('') + `<small class="muted">Week ${fmt(w.from)} – ${fmt(w.to)}</small>`;
  }
  async function loadHomeBoss() {
    const el = document.getElementById('bossHome'); if (!el) return;
    let rep, lb;
    try { [rep, lb] = await Promise.all([api('report', {}), api('leaderboard', {})]); } catch (e) { el.innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
    const L = leads(), w = Core.weekRange(D().today);
    const wk = L.filter((l) => l.date >= w.from && l.date <= w.to);
    const conn = wk.filter((l) => l.callStatus === 'Connected').length;
    const tOn = rep.tele.reduce((s, x) => s + x.onTime, 0), tLate = rep.tele.reduce((s, x) => s + x.late, 0);
    const odC = L.filter((l) => l.cTat === 'OVERDUE');
    const odT = L.filter((l) => l.tcSla === 'OVERDUE' && (l.temp === 'Hot' || l.temp === 'Warm'));
    el.innerHTML = `<div class="grid g6" style="margin-bottom:16px">
        ${kpi('Calls this week', wk.length, `plan ${rep.tele.reduce((s, x) => s + x.leadsPlan, 0)}`, true)}
        ${kpi('Connected', conn, `${pct(conn, wk.length)}% connect rate`)}
        ${kpi('Hot leads', wk.filter((l) => l.temp === 'Hot').length, 'this week')}
        ${kpi('Handed over', wk.filter((l) => l.counsellorId).length, 'to counsellors')}
        ${kpi('Admissions', L.filter((l) => l.leadStatus === 'Admission Confirmed').length, 'all time')}
        ${kpi('SLA compliance', pct(tOn, tOn + tLate) + '%', `${tOn} on time · ${tLate} late`)}
      </div>
      <div class="grid g3">
        <div class="card"><h3>🔻 Admission funnel (this week)</h3>${funnel(rep.funnel)}</div>
        <div class="card"><h3>🚨 Needs attention</h3>
          <div class="list">
            <div class="row" data-act="filter-tat" data-v="OVERDUE"><div class="who"><b>${odC.length} counsellor leads past TAT</b><small>Deadline crossed, not completed</small></div><span class="pill late">View</span></div>
            <div class="row" data-act="filter-tc"><div class="who"><b>${odT.length} hot/warm leads not handed over</b><small>Older than ${D().settings.targets.telecallerTat} days</small></div><span class="pill late">View</span></div>
            ${rep.coun.filter((c) => c.fuDue).map((c) => `<div class="row" data-act="nav" data-v="follow"><div class="who"><b>${esc(c.name)}</b><small>${c.fuDue} follow-ups overdue</small></div><span class="pill pending">Nudge</span></div>`).join('')}
          </div></div>
        <div class="card"><h3>🏆 Champions this week <span class="sp"></span><a href="#" data-act="nav" data-v="champs" style="font-size:12.5px">See all</a></h3>${lbRows(lb.slice(0, 5))}</div>
      </div>
      <div class="card" style="margin-top:16px"><h3>👩‍💼 Telecaller progress vs weekly target</h3>
        ${rep.tele.filter((x) => x.active).map((x) => `<div style="display:grid;grid-template-columns:160px 1fr 90px;gap:12px;align-items:center;margin-bottom:9px"><span>${esc(x.name)}</span><div class="bar ${pct(x.leads, x.leadsPlan) >= 100 ? 'ok' : ''}"><i style="width:${Math.min(100, pct(x.leads, x.leadsPlan))}%"></i></div><b class="num">${x.leads}/${x.leadsPlan}</b></div>`).join('') || '<div class="empty">No telecallers yet — create accounts in Team & Access.</div>'}
      </div>`;
  }
  function funnel(f) {
    const max = Math.max(1, f[0][1]);
    return `<div class="funnel">${f.map(([n, v]) => `<div class="st"><span class="lb">${esc(n)}</span><div class="bx"><i style="width:${Math.max(8, (v / max) * 100)}%">${v}</i></div></div>`).join('')}</div>`;
  }
  function lbRows(lb) {
    if (!lb.length) return '<div class="empty">No points yet this week.</div>';
    return lb.map((p, i) => `<div class="lb-row"><span class="medal ${i < 3 ? 'm' + (i + 1) : ''}">${i + 1}</span><div style="flex:1"><b>${esc(p.name)}</b><br><small class="muted">${esc(D().roles[p.role].label)}</small></div><span class="pts">${p.points}</span></div>`).join('');
  }

  /* ---------------- LEADS ---------------- */
  function filtered() {
    const f = S.f, q = f.q.toLowerCase(), today = D().today, w = Core.weekRange(today);
    return leads().filter((l) => {
      if (q && !(`${l.id} ${l.studentName} ${l.phone} ${uname(l.telecallerId)} ${uname(l.counsellorId)} ${l.area} ${l.source || ''}`.toLowerCase().includes(q))) return false;
      if (f.temp && l.temp !== f.temp) return false;
      if (f.call && l.callStatus !== f.call) return false;
      if (f.tat && l.cTat !== f.tat && l.tcSla !== f.tat) return false;
      if (f.who && l.telecallerId !== f.who && l.counsellorId !== f.who) return false;
      if (f.stage === 'unassigned' && l.counsellorId) return false;
      if (f.stage === 'tc-overdue' && !(l.tcSla === 'OVERDUE' && (l.temp === 'Hot' || l.temp === 'Warm'))) return false;
      const rg = rangeOf(f);
      if (rg && !(l.date >= rg[0] && l.date <= rg[1])) return false;
      return true;
    }).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id));
  }
  // Date range for the leads filter: presets or a custom From–To
  function rangeOf(f) {
    const t = D().today, w = Core.weekRange(t), lw = Core.weekRange(Core.addDays(w.from, -1));
    switch (f.range) {
      case 'today': return [t, t];
      case 'yesterday': { const y = Core.addDays(t, -1); return [y, y]; }
      case 'week': return [w.from, w.to];
      case 'lastweek': return [lw.from, lw.to];
      case 'month': return [t.slice(0, 8) + '01', t];
      case 'last30': return [Core.addDays(t, -29), t];
      case 'custom': return [f.from || '0000-01-01', f.to || '9999-12-31'];
      default: return null;
    }
  }
  function viewLeads() {
    const S2 = D().settings, r = me().role, list = filtered();
    const people = D().users.filter((u) => u.role === 'telecaller' || u.role === 'counsellor');
    const opt = (arr, cur, all) => `<option value="">${all}</option>` + arr.map((v) => `<option ${v === cur ? 'selected' : ''}>${esc(v)}</option>`).join('');
    const canAdd = r === 'telecaller' || isBoss();
    return setTop(r === 'telecaller' || r === 'counsellor' ? 'My Leads' : 'All Leads',
      `${canAdd ? '<button class="btn btn-red" data-act="new">＋ New lead</button><button class="btn btn-ghost" data-act="import">⬆ Upload Excel</button>' : ''}${isBoss() ? '<button class="btn btn-ghost" data-act="uploads">🗂 Upload history</button>' : ''}<button class="btn btn-ghost" data-act="export">⬇ Excel</button>`) +
      `<div class="filters">
        <input class="in search" placeholder="🔍 Search name, number, ID, person, source…" data-f="q" value="${esc(S.f.q)}">
        <select class="in" data-f="range" aria-label="Date range">${[['all', 'All dates'], ['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'This week'], ['lastweek', 'Last week'], ['month', 'This month'], ['last30', 'Last 30 days'], ['custom', '📅 Pick dates…']].map(([v, t]) => `<option value="${v}" ${S.f.range === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
        ${S.f.range === 'custom' ? `<div class="drange"><label>From<input class="in" type="date" data-f="from" value="${esc(S.f.from || '')}" max="${D().today}"></label><span>→</span><label>To<input class="in" type="date" data-f="to" value="${esc(S.f.to || '')}" max="${D().today}"></label></div>` : ''}
        <select class="in" data-f="temp">${opt(S2.temps, S.f.temp, 'All temperatures')}</select>
        <select class="in" data-f="call">${opt(S2.callStatuses, S.f.call, 'All call status')}</select>
        <select class="in" data-f="tat">${opt(['ON TIME', 'PENDING', 'LATE', 'OVERDUE'], S.f.tat, 'All TAT status')}</select>
        ${isBoss() ? `<select class="in" data-f="who"><option value="">Everyone</option>${people.map((u) => `<option value="${u.id}" ${S.f.who === u.id ? 'selected' : ''}>${esc(u.name)} (${u.role === 'telecaller' ? 'TC' : 'C'})</option>`).join('')}</select>` : ''}
        ${Object.entries(S.f).some(([k, v]) => v && v !== 'all' && k !== 'fq') ? '<button class="btn btn-ghost btn-sm" data-act="clear-f">✕ Clear</button>' : ''}
      </div>
      <div class="muted" style="margin-bottom:8px">${list.length} lead${list.length === 1 ? '' : 's'}${rangeOf(S.f) && S.f.range !== 'all' ? ` · ${rangeOf(S.f)[0].startsWith('0000') ? 'from the start' : fmt(rangeOf(S.f)[0])} – ${rangeOf(S.f)[1].startsWith('9999') ? 'today' : fmt(rangeOf(S.f)[1])}` : ''}</div>
      <div class="tbl-wrap"><table class="tbl cards leads"><thead><tr><th>ID</th><th>Date</th><th>Student</th><th>Contact</th><th>Telecaller</th><th>Call status</th><th>Temp.</th><th>Interest</th><th>Source</th><th>Counsellor</th><th>Next follow-up</th><th>TC SLA</th><th>TAT</th><th>Lead status</th></tr></thead><tbody>
      ${list.slice(0, 500).map((l) => `<tr class="click" data-act="open" data-id="${l.id}"><td><b>${esc(l.id)}</b></td><td>${fmt(l.date)}</td><td>${esc(l.studentName || '—')}</td><td>${esc(l.phone)} ${callBtns(l.phone)}</td><td>${esc(uname(l.telecallerId))}</td><td>${esc(l.callStatus || '—')}</td><td>${tempPill(l.temp)}</td><td>${esc(l.area || '—')}</td><td>${l.source ? `<span class="pill">${esc(l.source)}</span>` : '—'}</td>
        <td>${l.counsellorId ? esc(uname(l.counsellorId)) : '<span class="pill pending">Not assigned</span>'}</td>
        <td>${l.nextDue ? `<span class="pill ${l.nextDue.state === 'overdue' ? 'late' : l.nextDue.state === 'today' ? 'dark' : ''}">FU${l.next + 1} · ${fmt(l.nextDue.tgt)}</span>` : l.completedOn ? '<span class="pill ok">Completed</span>' : '—'}</td>
        <td>${tatPill(l.tcSla)}</td><td>${l.counsellorId ? tatPill(l.cTat) + (l.delay ? ` <small class="muted">+${l.delay}d</small>` : '') : '—'}</td><td>${esc(l.leadStatus || '')}</td></tr>`).join('') || '<tr><td colspan="14"><div class="empty"><span class="big">🗂️</span>No leads match. Try clearing filters.</div></td></tr>'}
      </tbody></table></div>${list.length > 500 ? '<p class="muted">Showing first 500 — use search or filters to narrow down.</p>' : ''}`;
  }

  /* ---------------- LEAD DRAWER ---------------- */
  function openLead(id) {
    const S2 = D().settings, m = me(), today = D().today;
    const raw = id ? D().leads.find((l) => l.id === id) : { id: '', date: today, telecallerId: m.role === 'telecaller' ? m.id : '', fu: [{}, {}, {}], leadStatus: 'Open', history: [] };
    if (!raw) return;
    const l = Core.derive(raw, S2, today);
    const tcEdit = isBoss() || (m.role === 'telecaller' && raw.telecallerId === m.id);
    const cEdit = isBoss() || (m.role === 'counsellor' && raw.counsellorId === m.id);
    const dis = (ok) => (ok ? '' : 'disabled');
    const chips = (k, arr, cur, ok, cls) => `<div class="chips" data-group="${k}">${arr.map((v) => `<span class="chip ${cls ? esc(v.toLowerCase()) : ''} ${v === cur ? 'on' : ''}" data-act="${ok ? 'chip' : ''}" data-v="${esc(v)}" aria-disabled="${!ok}">${cls && v === 'Hot' ? '🔥 ' : ''}${esc(v)}</span>`).join('')}</div>`;
    const sel = (k, arr, cur, ok, blank) => `<select class="in" data-k="${k}" ${dis(ok)}>${blank !== false ? `<option value="">${blank || 'Select…'}</option>` : ''}${arr.map((v) => `<option ${v === cur ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
    const couns = D().users.filter((u) => u.role === 'counsellor' && (u.active || u.id === raw.counsellorId));
    const teles = D().users.filter((u) => u.role === 'telecaller' && (u.active || u.id === raw.telecallerId));
    const steps = ['New', 'Called', 'With counsellor', 'FU 1', 'FU 2', 'Done'];
    const html = `<div class="drawer" role="dialog" aria-label="Lead details">
      <div class="drawer-head"><div><h2>${id ? esc(raw.studentName || 'Unnamed student') : 'Log a new call'}</h2><small>${id ? esc(id) + ' · added by ' + esc(uname(raw.telecallerId)) : 'Fill what you know — you can update later'}</small></div>
        ${raw.phone ? `<span style="margin-left:auto;display:flex;gap:6px">${callBtns(raw.phone)}</span>` : ''}<button class="x" data-act="close" style="${raw.phone ? 'margin-left:6px' : ''}">✕</button></div>
      <div class="drawer-body">
        ${id ? `<div class="journey">${steps.map((s, i) => `<div class="s ${l.stage >= i ? 'on' : ''}"><div class="d">${l.stage > i ? '✓' : i + 1}</div>${s}</div>`).join('')}</div>` : ''}
        <div class="sec"><h4>📞 Step 1 · Telecaller call <span class="tag">${tcEdit ? 'You can edit' : 'View only'}</span></h4>
          <div class="two">
            <label class="f"><span>Student name</span><input class="in" data-k="studentName" value="${esc(raw.studentName)}" ${dis(tcEdit)} maxlength="80"></label>
            <label class="f"><span>Contact number</span><input class="in" data-k="phone" value="${esc(raw.phone)}" ${dis(tcEdit)} inputmode="numeric" placeholder="10-digit mobile" maxlength="14"></label>
            <label class="f"><span>Lead date</span><input class="in" type="date" data-k="date" value="${esc(raw.date)}" ${dis(tcEdit)}></label>
            ${isBoss() ? `<label class="f"><span>Telecaller</span>${sel('telecallerId', [], '', true, 'Select telecaller').replace('</select>', teles.map((u) => `<option value="${u.id}" ${u.id === raw.telecallerId ? 'selected' : ''}>${esc(u.name)}</option>`).join('') + '</select>')}</label>` : `<label class="f"><span>Area of interest</span>${sel('area', S2.areas, raw.area, tcEdit)}</label>`}
            ${isBoss() ? `<label class="f"><span>Area of interest</span>${sel('area', S2.areas, raw.area, tcEdit)}</label>` : ''}
          </div>
          <label class="f"><span>Call status</span>${chips('callStatus', S2.callStatuses, raw.callStatus, tcEdit)}</label>
          <label class="f"><span>Lead temperature</span>${chips('temp', S2.temps, raw.temp, tcEdit, true)}</label>
          <div class="two"><label class="f"><span>Telecaller remark</span><input class="in" data-k="tcRemark" value="${esc(raw.tcRemark)}" ${dis(tcEdit)} placeholder="e.g. wants hostel info, call after 6 pm"></label>
          <label class="f"><span>Source code</span><input class="in" data-k="source" value="${esc(raw.source)}" ${dis(tcEdit)} maxlength="40" placeholder="e.g. FB-NOV-26, Website, Walk-in"></label></div>
          <label class="f" style="margin-bottom:0"><span>Hand over to counsellor ${raw.assignedOn ? '· since ' + fmt(raw.assignedOn) : ''}</span>
            <select class="in" data-k="counsellorId" ${dis(tcEdit)}><option value="">— Not yet —</option>${couns.map((u) => `<option value="${u.id}" ${u.id === raw.counsellorId ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label>
          ${id ? `<div class="muted" style="margin-top:8px;font-size:12.5px">Telecaller TAT: <b>${l.tcTat == null ? '—' : l.tcTat + ' day(s)'}</b> · SLA ${tatPill(l.tcSla)} (target ≤ ${S2.targets.telecallerTat} days)</div>` : ''}
        </div>
        ${raw.counsellorId ? `
        <div class="tat"><div><small>Received</small><b>${fmt(raw.assignedOn)}</b></div><div><small>TAT deadline</small><b>${fmt(l.tatDeadline)}</b></div><div><small>Completed</small><b>${fmt(raw.completedOn)}</b></div><div><small>TAT status</small>${tatPill(l.cTat)}</div><div><small>Delay</small><b>${l.delay} day(s)</b></div></div>
        <div class="sec"><h4>🗓️ Step 2 · Counsellor follow-ups <span class="tag">${cEdit ? 'You can edit' : 'View only'}</span></h4>
          <div class="three">${l.fu.map((f, i) => `<div class="fu ${f.state}"><div class="h"><span>Follow-up ${i + 1}</span><span>${f.state === 'done' ? '✓' : f.state === 'done-late' ? '✓ late' : f.state === 'overdue' ? '⚠ overdue' : f.state === 'today' ? 'today' : ''}</span></div>
            <div class="tg">Target: <b>${fmt(f.tgt)}</b></div>
            <input class="in" type="date" data-fu="${i}" data-fk="act" value="${esc(f.act)}" ${dis(cEdit)}>
            ${cEdit && !f.act ? `<button class="btn btn-dark btn-sm" style="width:100%;justify-content:center;margin-bottom:6px" data-act="fu-today" data-i="${i}">✓ Done today</button>` : ''}
            ${i === 1 ? `<select class="in" data-fu="1" data-fk="meeting" ${dis(cEdit)}><option value="">Meeting status…</option>${S2.meetingStatuses.map((v) => `<option ${v === f.meeting ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>` : ''}
            <input class="in" data-fu="${i}" data-fk="remark" value="${esc(f.remark)}" placeholder="Remark" ${dis(cEdit)}></div>`).join('')}</div>
          <div class="two" style="margin-top:12px">
            <label class="f"><span>Lead status</span>${sel('leadStatus', S2.leadStatuses, raw.leadStatus, cEdit, false)}</label>
            <label class="f"><span>Counsellor remark</span><input class="in" data-k="remark" value="${esc(raw.remark)}" ${dis(cEdit)}></label>
          </div>
          <small class="muted">The lead is completed automatically when Follow-up 3 is done or the status is ${esc(D().finals.join(' / '))}.</small>
        </div>` : id ? `<div class="sec empty"><span class="big">🤝</span>Hand this lead to a counsellor to start the 3 follow-ups (targets: +${S2.followups.join(', +')} days).</div>` : ''}
        ${id && raw.history && raw.history.length ? `<div class="sec"><h4>🕒 Lead journey</h4><div class="timeline">${raw.history.slice().reverse().map((h) => `<div class="ev">${esc(h.text)}<small>${esc(h.by)} · ${fmtDT(h.at)}</small></div>`).join('')}</div></div>` : ''}
      </div>
      <div class="drawer-foot">${id && isBoss() ? `<button class="btn btn-ghost" data-act="del-lead" data-id="${id}" style="margin-right:auto;color:var(--red-d)">🗑 Delete</button>` : ''}
        <button class="btn btn-ghost" data-act="close">Cancel</button>${tcEdit || cEdit ? `<button class="btn btn-red" data-act="save-lead" data-id="${esc(id)}">${id ? 'Save changes' : 'Save lead'}</button>` : ''}</div>
    </div>`;
    overlay(html, false);
  }
  async function saveLead(id) {
    const root = document.querySelector('.drawer'); const b = { id: id || undefined };
    root.querySelectorAll('[data-k]').forEach((el) => { if (!el.disabled) b[el.dataset.k] = el.value; });
    root.querySelectorAll('[data-group]').forEach((g) => { if (g.querySelector('[data-act=chip]')) { const on = g.querySelector('.chip.on'); b[g.dataset.group] = on ? on.dataset.v : ''; } });
    const fu = [{}, {}, {}]; let anyFu = false;
    root.querySelectorAll('[data-fu]').forEach((el) => { if (!el.disabled) { fu[+el.dataset.fu][el.dataset.fk] = el.value; anyFu = true; } });
    if (anyFu) b.fu = fu;
    try { const out = await api('saveLead', b); closeOverlay(); toast(id ? 'Saved ✓' : `Lead ${out.id} added ✓`); await refresh(); }
    catch (e) { toast(e.message, true); }
  }

  /* ---------------- FOLLOW-UPS (kanban) ---------------- */
  function viewFollow() {
    const fq = (S.f.fq || '').trim().toLowerCase();
    const L = leads().filter((l) => l.nextDue && (!fq || `${l.id} ${l.studentName} ${l.phone} ${uname(l.counsellorId)} ${uname(l.telecallerId)} ${l.area} ${l.source || ''}`.toLowerCase().includes(fq)));
    const col = (title, st, pillCls) => {
      const arr = L.filter((l) => l.nextDue.state === st).sort((a, b) => a.nextDue.tgt.localeCompare(b.nextDue.tgt));
      return `<div class="card col"><h3>${title}<span class="pill ${pillCls}">${arr.length}</span></h3>${arr.map((l) => `<div class="fcard ${st}" data-act="open" data-id="${l.id}">
        <div class="ttl"><span>${esc(l.studentName || l.id)}</span>${tempPill(l.temp)}</div>
        <div class="meta">${esc(l.id)} · FU${l.next + 1} target ${fmt(l.nextDue.tgt)}${isBoss() ? ' · ' + esc(uname(l.counsellorId)) : ''}${l.area ? ' · ' + esc(l.area) : ''}</div>
        <div class="acts">${callBtns(l.phone)}${(me().role === 'counsellor' || isBoss()) ? `<button class="btn btn-dark btn-sm" data-act="quick-fu" data-id="${l.id}" data-stop>✓ Mark FU${l.next + 1} done</button>` : ''}</div></div>`).join('') || '<div class="empty">Nothing here 🎉</div>'}</div>`;
    };
    return setTop('Follow-ups') + `<div class="intro"><span>🗓️</span><p>Every handed-over lead gets <b>3 follow-ups</b>: day +${D().settings.followups.join(', +')} after it reaches the counsellor. TAT deadline is day +${D().settings.targets.counsellorTat}.</p></div>
      <div class="filters fsearch"><input class="in search" type="search" placeholder="🔍 Search student, number, ID, counsellor or telecaller…" data-f="fq" value="${esc(S.f.fq || '')}">${fq ? `<span class="muted">${L.length} match${L.length === 1 ? '' : 'es'}</span><button class="btn btn-ghost btn-sm" data-act="clear-fq">✕ Clear</button>` : ''}</div>
      <div class="kanban">${col('🚨 Overdue', 'overdue', 'late')}${col('📅 Due today', 'today', 'dark')}${col('🗓️ Coming up', 'upcoming', 'ok')}</div>`;
  }
  async function quickFu(id) {
    const raw = D().leads.find((l) => l.id === id); const l = Core.derive(raw, D().settings, D().today);
    const fu = [{}, {}, {}]; fu[l.next] = { act: D().today };
    try { await api('saveLead', { id, fu }); toast(`Follow-up ${l.next + 1} marked done ✓`); await refresh(); } catch (e) { toast(e.message, true); }
  }

  /* ---------------- PERFORMANCE ---------------- */
  function viewPerf() {
    if (!S.perf) S.perf = Core.weekRange(D().today);
    return setTop('Performance', '<button class="btn btn-ghost" data-act="export-perf">⬇ Excel report</button>') +
      `<div class="filters"><label class="muted">From</label><input class="in" type="date" data-p="from" value="${S.perf.from}"><label class="muted">To</label><input class="in" type="date" data-p="to" value="${S.perf.to}">
      <button class="btn btn-ghost btn-sm" data-act="perf-week" data-v="0">This week</button><button class="btn btn-ghost btn-sm" data-act="perf-week" data-v="-7">Last week</button></div>
      <div id="perfBody"><div class="card empty">Loading…</div></div>`;
  }
  async function loadPerf() {
    const el = document.getElementById('perfBody'); let r;
    try { r = await api('report', S.perf); } catch (e) { el.innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
    S.lastReport = r;
    const p = (a, b) => `<span class="pill ${pct(a, b) >= 100 ? 'ok' : pct(a, b) >= 60 ? 'pending' : 'late'}">${pct(a, b)}%</span>`;
    el.innerHTML = `<div class="card" style="margin-bottom:16px"><h3>📞 Telecaller weekly summary <span class="sp"></span><small class="muted">${fmt(r.from)} – ${fmt(r.to)} · ${r.days} working day(s)</small></h3>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th rowspan="2">Telecaller</th><th class="grp" colspan="3">Leads / calls</th><th class="grp" colspan="2">Hot leads</th><th class="grp" colspan="2">Connected</th><th class="grp" colspan="2">TAT (days)</th><th class="grp" colspan="3">SLA compliance</th><th rowspan="2">Handed over</th></tr>
      <tr><th class="num">Plan</th><th class="num">Act</th><th>% Ach</th><th class="num">Plan</th><th class="num">Act</th><th class="num">Plan</th><th class="num">Act</th><th class="num">Plan</th><th class="num">Act</th><th class="num">On time</th><th class="num">Late</th><th>%</th></tr></thead><tbody>
      ${r.tele.map((x) => `<tr><td><b>${esc(x.name)}</b>${x.active ? '' : ' <small class="muted">(inactive)</small>'}</td><td class="num">${x.leadsPlan}</td><td class="num">${x.leads}</td><td>${p(x.leads, x.leadsPlan)}</td><td class="num">${x.hotPlan}</td><td class="num">${x.hot}</td><td class="num">${x.connPlan}</td><td class="num">${x.conn}</td><td class="num">${x.tatPlan}</td><td class="num">${x.tat}</td><td class="num">${x.onTime}</td><td class="num">${x.late}</td><td>${x.onTime + x.late ? p(x.onTime, x.onTime + x.late) : '—'}</td><td class="num">${x.handed}</td></tr>`).join('') || '<tr><td colspan="14" class="empty">No telecallers yet.</td></tr>'}
      </tbody></table></div></div>
      <div class="grid" style="grid-template-columns:minmax(0,1.6fr) minmax(0,1fr)">
      <div class="card"><h3>🎓 Counsellor TAT summary</h3><div class="tbl-wrap"><table class="tbl cards"><thead><tr><th>Counsellor</th><th class="num">Received</th><th class="num">FU done</th><th class="num">FU overdue</th><th class="num">Meetings</th><th class="num">Admissions</th><th class="num">On time</th><th class="num">Late</th><th class="num">Overdue</th><th class="num">Delay days</th></tr></thead><tbody>
        ${r.coun.map((c) => `<tr><td><b>${esc(c.name)}</b></td><td class="num">${c.received}</td><td class="num">${c.fuDone}</td><td class="num">${c.fuDue ? `<span class="pill late">${c.fuDue}</span>` : 0}</td><td class="num">${c.meetings}</td><td class="num"><b>${c.admissions}</b></td><td class="num">${c.onTime}</td><td class="num">${c.late}</td><td class="num">${c.overdue}</td><td class="num">${c.delay}</td></tr>`).join('') || '<tr><td colspan="10" class="empty">No counsellors yet.</td></tr>'}
      </tbody></table></div></div>
      <div class="card"><h3>🔻 Funnel for this period</h3>${funnel(r.funnel)}</div></div>`;
  }

  /* ---------------- CHAMPIONS ---------------- */
  function champRange() {
    const t = D().today, w = Core.weekRange(t), lw = Core.weekRange(Core.addDays(w.from, -1)), pz = D().champ && D().champ.prize;
    if (!S.cp) S.cp = pz ? 'prize' : 'week';
    if (S.cp === 'prize' && !pz) S.cp = 'week';
    return { prize: pz ? [pz.from, pz.to] : null, week: [w.from, w.to], last: [lw.from, lw.to], month: [t.slice(0, 8) + '01', t] }[S.cp];
  }
  function viewChamps() {
    const c = D().champ || {}, pz = c.prize, admin = me().role === 'admin';
    const days = pz ? Math.max(0, Core.diffDays(D().today, pz.to)) : 0;
    const prizeCard = pz ? `<div class="prize-card">
        <div class="pc-glow"></div>
        <div class="pc-head"><span class="pc-badge">🎁 Prize contest</span><span class="pc-days">${days ? `⏳ ${days} day${days === 1 ? '' : 's'} left` : '⏳ Last day!'}</span></div>
        <h2>${esc(pz.title)}</h2>
        <p class="pc-dates">${fmt(pz.from)} – ${fmt(pz.to)} · top points win</p>
        <div class="pc-rewards">${pz.rewards.map((r, i) => r ? `<div class="pc-r r${i + 1}"><span>${MEDAL[i]}</span><small>${['1st place', '2nd place', '3rd place'][i]}</small><b>${esc(r)}</b></div>` : '').join('')}</div>
        ${pz.note ? `<p class="pc-note">${esc(pz.note)}</p>` : ''}
        ${admin ? `<div class="pc-admin"><button class="btn btn-ghost btn-sm" data-act="prize-new">✏️ Change prize</button><button class="btn btn-dark btn-sm" data-act="prize-end">🏁 End & declare winners</button></div>` : ''}
      </div>` : admin ? `<div class="prize-empty"><div><b>🎁 Motivate the team with a prize</b><p>Announce a reward for the top 3. Everyone gets a notice and sees it on their dashboard.</p></div><button class="btn btn-red" data-act="prize-new">🎁 Announce a prize</button></div>` : '';
    const periods = [pz ? ['prize', '🎁 Contest'] : null, ['week', 'This week'], ['last', 'Last week'], ['month', 'This month']].filter(Boolean);
    const past = (c.past || []).filter((p) => p.winners && p.winners.length);
    return setTop('Champions') + prizeCard + `
      <div class="seg">${periods.map(([v, t]) => `<button class="${S.cp === v ? 'on' : ''}" data-act="champ-period" data-v="${v}">${t}</button>`).join('')}</div>
      <div class="grid champ-grid">
        <div class="card stage-card"><div id="podium"><div class="empty">Loading…</div></div><div id="lbList"></div></div>
        <div class="side-col">
          ${c.lastWeek ? `<div class="card hof"><small>Last week's champion</small><div><span>👑</span><b>${esc(c.lastWeek.name)}</b></div><em>${c.lastWeek.points} pts</em></div>` : ''}
          <div class="card"><h3>⚡ How to earn points</h3><div class="earn">
            ${[['📞', 'Connected call', 2], ['🔥', 'Hot lead found', 5], ['🤝', 'Handed to counsellor', 3], ['✅', 'Follow-up done on time', 4], ['🎓', 'Admission confirmed', 25]].map(([i, t, p]) => `<div><span class="ei">${i}</span><b>${t}</b><em>+${p}</em></div>`).join('')}
          </div><p class="muted small">Points count automatically from the work logged in the hub. Weekly points restart every Monday.</p></div>
          ${past.length ? `<div class="card"><h3>🏅 Past prize winners</h3>${past.map((p) => `<div class="past"><b>${esc(p.title)}</b><small>${fmt(p.from)} – ${fmt(p.to)}</small><div>${p.winners.map((w, i) => `<span>${MEDAL[i]} ${esc(w.name)}</span>`).join('')}</div></div>`).join('')}</div>` : ''}
        </div>
      </div>`;
  }
  async function loadChamps() {
    const rg = champRange(); let lb;
    try { lb = await api('leaderboard', { from: rg[0], to: rg[1] }); } catch (e) { return; }
    const pod = document.getElementById('podium'); if (!pod) return;
    const top = lb.filter((p) => p.points > 0).slice(0, 3), order = [top[1], top[0], top[2]], max = Math.max(1, (lb[0] || {}).points || 1);
    pod.innerHTML = top.length ? `<div class="podium">${order.map((p, i) => { const rank = [2, 1, 3][i]; return p ? `<div class="p${rank}">${rank === 1 ? '<div class="crown">👑</div>' : ''}<div class="pav">${esc(initials(p.name))}</div><div class="nm">${esc(p.name)}</div><small class="rl">${esc(D().roles[p.role].label)}</small><div class="blk"><span>${MEDAL[rank - 1]}</span><b>${p.points}</b><small>pts</small></div></div>` : '<div class="pempty"></div>'; }).join('')}</div>` : '<div class="empty"><span class="big">🏁</span>No points yet in this period — the race is open!</div>';
    const el = document.getElementById('lbList');
    el.innerHTML = `<div class="lb">${lb.map((p, i) => `<div class="lbr ${p.id === me().id ? 'me' : ''}"><span class="medal ${i < 3 && p.points ? 'm' + (i + 1) : ''}">${i + 1}</span><div class="who"><b>${esc(p.name)}${p.id === me().id ? ' <em>you</em>' : ''}</b><small>${esc(D().roles[p.role].label)}</small><div class="bar"><i style="width:${Math.round(p.points / max * 100)}%"></i></div></div><span class="pts">${p.points}</span></div>`).join('') || '<div class="empty">No telecallers or counsellors yet.</div>'}</div>`;
  }
  function prizeModal() {
    const pz = (D().champ && D().champ.prize) || {}, w = Core.weekRange(D().today);
    modal(`<h2>🎁 ${pz.title ? 'Change the prize' : 'Announce a prize'}</h2><p class="muted">The top 3 by points in these dates win. Everyone gets an urgent notice, and the prize shows on every dashboard.</p>
      <form id="prizeForm">
        <label class="f"><span>Contest title</span><input class="in" name="title" maxlength="80" required value="${esc(pz.title || '')}" placeholder="e.g. November Admission Drive"></label>
        <div class="two"><label class="f"><span>From</span><input class="in" type="date" name="from" value="${esc(pz.from || w.from)}"></label><label class="f"><span>To</span><input class="in" type="date" name="to" value="${esc(pz.to || w.to)}"></label></div>
        <label class="f"><span>🥇 Prize for 1st place *</span><input class="in" name="r0" maxlength="80" required value="${esc((pz.rewards || [])[0] || '')}" placeholder="e.g. Amazon voucher ₹2,000"></label>
        <label class="f"><span>🥈 Prize for 2nd place</span><input class="in" name="r1" maxlength="80" value="${esc((pz.rewards || [])[1] || '')}" placeholder="e.g. ₹1,000 voucher"></label>
        <label class="f"><span>🥉 Prize for 3rd place</span><input class="in" name="r2" maxlength="80" value="${esc((pz.rewards || [])[2] || '')}" placeholder="e.g. Movie tickets for two"></label>
        <label class="f"><span>Message to the team (optional)</span><textarea class="in" name="note" maxlength="300" placeholder="e.g. Winners get their prize at the Monday meeting. Go team!">${esc(pz.note || '')}</textarea></label>
        <div style="display:flex;gap:10px;justify-content:flex-end"><button type="button" class="btn btn-ghost" data-act="close">Cancel</button><button class="btn btn-red">🎉 Announce to everyone</button></div>
      </form>`);
    document.getElementById('prizeForm').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = new FormData(e.target);
      try { await api('announcePrize', { title: f.get('title'), from: f.get('from'), to: f.get('to'), rewards: [f.get('r0'), f.get('r1'), f.get('r2')], note: f.get('note') }); closeOverlay(); S.cp = 'prize'; toast('Prize announced 🎉 Everyone has been notified'); await refresh(); }
      catch (x) { toast(x.message, true); }
    });
  }

  /* ---------------- NOTICES ---------------- */
  function viewNotices() {
    const N = D().notices;
    return setTop('Notices', isBoss() ? '<button class="btn btn-red" data-act="push">📣 Push a notice</button>' : '') +
      (N.length ? N.map((n) => `<div class="card" style="margin-bottom:12px;${n.priority === 'urgent' ? 'border-left:5px solid var(--red)' : ''}">
        <h3>${n.priority === 'urgent' ? '<span class="pill late">URGENT</span>' : ''} ${esc(n.title)} <span class="sp"></span>${!n.read ? '<span class="pill dark">New</span>' : ''}</h3>
        <div style="white-space:pre-wrap">${esc(n.body)}</div>
        <div class="muted" style="margin-top:10px;font-size:12.5px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">From ${esc(n.by)} · ${fmtDT(n.at)} · For: ${n.roles.length ? n.roles.map((r) => esc(D().roles[r].label)).join(', ') : 'Everyone'}${isBoss() ? ` · Seen by ${n.readBy || 0}` : ''}
          <span style="flex:1"></span>${!n.read ? `<button class="btn btn-ghost btn-sm" data-act="read" data-id="${n.id}">Mark as read</button>` : ''}${isBoss() ? `<button class="btn btn-ghost btn-sm" data-act="del-notice" data-id="${n.id}">Delete</button>` : ''}</div></div>`).join('')
        : '<div class="card empty"><span class="big">📭</span>No notices yet.</div>');
  }
  function pushNoticeModal() {
    modal(`<h2>📣 Push a notice</h2><p class="muted">It appears on the dashboard of the people you choose. Urgent notices pop up when they log in.</p>
      <form id="nForm"><label class="f"><span>Title</span><input class="in" name="title" required maxlength="120" placeholder="e.g. Open day on Saturday — invite all hot leads"></label>
      <label class="f"><span>Message</span><textarea class="in" name="body" maxlength="1500"></textarea></label>
      <label class="f"><span>Send to</span><div class="chips">${['telecaller', 'counsellor', 'manager'].map((r) => `<label class="chip"><input type="checkbox" name="roles" value="${r}" style="margin-right:6px">${esc(D().roles[r].label)}s</label>`).join('')}</div><small class="muted">Leave all unticked to send to everyone.</small></label>
      <label class="f"><span>Priority</span><select class="in" name="priority"><option value="normal">Normal</option><option value="urgent">Urgent (pop-up)</option></select></label>
      <div style="display:flex;gap:10px;justify-content:flex-end"><button type="button" class="btn btn-ghost" data-act="close">Cancel</button><button class="btn btn-red">Push notice</button></div></form>`);
    document.getElementById('nForm').addEventListener('submit', async (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      try { await api('pushNotice', { title: fd.get('title'), body: fd.get('body'), roles: fd.getAll('roles'), priority: fd.get('priority') }); closeOverlay(); toast('Notice pushed ✓'); await refresh(); }
      catch (er) { toast(er.message, true); }
    });
  }
  function showNotice(n) {
    modal(`<div style="text-align:center"><div style="font-size:40px">📣</div><h2>${esc(n.title)}</h2><p style="white-space:pre-wrap">${esc(n.body)}</p><p class="muted">From ${esc(n.by)} · ${fmtDT(n.at)}</p>
      <button class="btn btn-red" data-act="read" data-id="${n.id}">Got it</button></div>`);
  }

  /* ---------------- TEAM & ACCESS ---------------- */
  function viewTeam() {
    const can = D().roles[me().role].canCreate;
    return setTop('Team & Access', `<button class="btn btn-red" data-act="new-user">＋ Create account</button>`) +
      `<div class="card" style="margin-bottom:16px"><h3>🌳 Who can do what</h3><div id="tree" class="tree"></div>
        <div class="grid g4" style="margin-top:12px;font-size:13px">
          <div><b>Super Admin</b><br><span class="muted">The only role that creates accounts. Settings, targets, lists, backup, audit log. The main admin's password changes only with the Seamedu OTP.</span></div>
          <div><b>Admission Manager</b><br><span class="muted">Sees all leads, reassigns, pushes notices, reports, upload history. Cannot create accounts.</span></div>
          <div><b>Telecaller</b><br><span class="muted">Logs own calls, sets Hot/Warm/Cold, hands leads to a counsellor.</span></div>
          <div><b>Counsellor</b><br><span class="muted">Sees only leads given to them; does 3 follow-ups and closes the lead.</span></div></div></div>
      <div class="card"><h3>All accounts <span class="sp"></span><small class="muted">You can create: ${can.filter((r) => r !== 'admin' || me().owner).map((r) => esc(D().roles[r].label)).join(', ')}</small></h3><div id="userTbl" class="empty">Loading…</div></div>`;
  }
  async function loadTeam() {
    let users; try { users = await api('listUsers'); } catch (e) { return; }
    S.allUsers = users;
    const can = D().roles[me().role].canCreate;
    const lvl = (roles, cap) => { const us = users.filter((u) => roles.includes(u.role)); return us.length ? `<div class="lvl"><div class="cap">${cap}</div>${us.map((u) => `<div class="node ${u.active ? '' : 'off'}"><div class="avatar" style="${u.role === 'admin' ? '' : u.role === 'manager' ? 'background:var(--ink)' : 'background:#777'}">${esc(initials(u.name))}</div>${esc(u.name)}</div>`).join('')}</div>` : ''; };
    document.getElementById('tree').innerHTML = lvl(['admin'], 'Super Admin') + lvl(['manager'], 'Admission Managers') + lvl(['telecaller', 'counsellor'], 'Telecallers · Counsellors');
    document.getElementById('userTbl').className = '';
    document.getElementById('userTbl').innerHTML = `<div class="tbl-wrap"><table class="tbl cards"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Mobile</th><th>Status</th><th>Created by</th><th>Last login</th><th></th></tr></thead><tbody>
      ${users.map((u) => { const mine = me().role === 'admin' && !u.owner && (u.role !== 'admin' || me().owner); return `<tr><td><b>${esc(u.name)}</b>${u.owner ? ' <span class="pill hot">🛡️ Main admin</span>' : ''}${u.mustChange ? ' <span class="pill pending">first login pending</span>' : ''}${u.locked ? ' <span class="pill late">🔒 locked</span>' : ''}</td><td>${esc(u.username)}</td><td><span class="pill ${u.role === 'admin' ? 'hot' : u.role === 'manager' ? 'dark' : ''}">${esc(D().roles[u.role].label)}</span></td><td>${esc(u.phone || '—')}</td>
        <td>${u.active ? '<span class="pill ok">Active</span>' : '<span class="pill late">Inactive</span>'}</td><td>${esc(u.createdBy)}</td><td>${u.lastLogin ? fmtDT(u.lastLogin) : '—'}</td>
        <td>${mine && u.id !== me().id ? `${u.locked ? `<button class="btn btn-ghost btn-sm" data-act="unlock-user" data-id="${u.id}">🔓 Unlock</button> ` : ''}<button class="btn btn-ghost btn-sm" data-act="reset-pw" data-id="${u.id}">🔑 Reset</button> <button class="btn btn-ghost btn-sm" data-act="toggle-user" data-id="${u.id}">${u.active ? 'Deactivate' : 'Activate'}</button>` : u.id === me().id ? '<button class="btn btn-ghost btn-sm" data-act="pw">Change my password</button>' : ''}</td></tr>`; }).join('')}
    </tbody></table></div>`;
  }
  const genPw = () => { const c = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'; const a = new Uint32Array(10); crypto.getRandomValues(a); return Array.from(a, (x) => c[x % c.length]).join('').slice(0, 8) + '@' + (a[0] % 90 + 10); };
  function newUserModal() {
    const can = D().roles[me().role].canCreate.filter((r) => r !== 'admin' || me().owner), pw = genPw();
    modal(`<h2>＋ Create account</h2><p class="muted">Share the username and temporary password with the person. They must set their own password at first login.</p>
      <form id="uForm"><div class="two"><label class="f"><span>Full name</span><input class="in" name="name" required maxlength="60"></label>
      <label class="f"><span>Role</span><select class="in" name="role">${can.map((r) => `<option value="${r}" ${r === 'telecaller' ? 'selected' : ''}>${esc(D().roles[r].label)}</option>`).join('')}</select></label>
      <label class="f"><span>Username</span><input class="in" name="username" required pattern="[a-zA-Z0-9._\\-]{3,40}" placeholder="e.g. pooja.joshi"></label>
      <label class="f"><span>Mobile (optional)</span><input class="in" name="phone" inputmode="numeric"></label></div>
      <label class="f"><span>Temporary password</span><input class="in" name="password" value="${pw}" required></label>
      <div style="display:flex;gap:10px;justify-content:flex-end"><button type="button" class="btn btn-ghost" data-act="close">Cancel</button><button class="btn btn-red">Create account</button></div></form>`);
    const f = document.getElementById('uForm');
    f.name.addEventListener('input', () => { if (!f.username.dataset.touched) f.username.value = f.name.value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, ''); });
    f.username.addEventListener('input', () => { f.username.dataset.touched = 1; });
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); const fd = Object.fromEntries(new FormData(f));
      try { const u = await api('createUser', fd); closeOverlay(); await refresh(); credModal(u.name, u.username, fd.password); }
      catch (er) { toast(er.message, true); }
    });
  }
  function credModal(name, username, pw) {
    const text = `Hi ${name}, your Seamedu Admission Calling Hub login:\nLink: ${location.origin}${location.pathname}\nUsername: ${username}\nTemporary password: ${pw}\nPlease change it at first login.`;
    modal(`<h2>✅ Account ready</h2><p>Send these details to <b>${esc(name)}</b>:</p><pre style="background:var(--bg);padding:14px;border-radius:12px;white-space:pre-wrap">${esc(text)}</pre>
      <div style="display:flex;gap:10px;justify-content:flex-end"><a class="btn btn-ghost" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}">💬 Send on WhatsApp</a><button class="btn btn-dark" data-act="copy" data-text="${esc(text)}">Copy</button><button class="btn btn-red" data-act="close">Done</button></div>`);
  }

  /* ---------------- SETTINGS ---------------- */
  function viewSettings() {
    const s = D().settings, t = s.targets;
    const ta = (k, label) => `<label class="f"><span>${label}</span><textarea class="in" data-s="${k}" rows="6">${esc(s[k].join('\n'))}</textarea></label>`;
    const num = (k, label) => `<label class="f"><span>${label}</span><input class="in" type="number" min="0" data-t="${k}" value="${t[k]}"></label>`;
    return setTop('Settings', '<button class="btn btn-red" data-act="save-settings">Save settings</button>') +
      `<div class="grid g2"><div class="card"><h3>🎯 Targets & TAT</h3><div class="two">
        ${num('dailyCalls', 'Calls per telecaller / day')}${num('dailyConnected', 'Connected calls / day')}${num('dailyHot', 'Hot leads / day')}${num('workDays', 'Working days / week')}
        ${num('telecallerTat', 'Telecaller hand-over TAT (days)')}${num('counsellorTat', 'Counsellor TAT deadline (days)')}</div>
        <label class="f"><span>Follow-up targets (days after hand-over)</span><div class="three">${s.followups.map((v, i) => `<input class="in" type="number" min="0" data-fuo="${i}" value="${v}" title="Follow-up ${i + 1}">`).join('')}</div></label>
        <div class="two"><label class="f"><span>Organisation name (Seamedu)</span><input class="in" data-o="orgName" value="${esc(s.orgName)}"></label><label class="f"><span>Logo URL (https, white version)</span><input class="in" data-o="logoUrl" value="${esc(s.logoUrl)}"></label></div>
        ${window.DemoAPI ? '' : '<a class="btn btn-ghost" href="/api/backup">⬇ Download full backup (JSON)</a>'}
        <button class="btn btn-ghost" data-act="pw">🔒 Change my password</button></div>
      <div class="card"><h3>📝 Drop-down lists <small class="muted">(one per line)</small></h3><div class="two">${ta('callStatuses', 'Call status')}${ta('temps', 'Lead temperature')}${ta('areas', 'Area of interest / course')}${ta('meetingStatuses', 'Meeting status (FU 2)')}</div>${ta('leadStatuses', 'Counsellor lead status')}</div></div>
      <div class="card" style="margin-top:16px"><h3>🧪 Sample data <small class="muted">— try the hub with sample entries</small></h3>
        ${D().sampleLoaded ? `<p>Sample data is loaded (marked <span class="pill">SAMPLE</span> as source). Sample logins: <b>yashinfotech</b> (manager), <b>mahesh</b>, <b>anjali</b>… (telecallers), <b>sangita</b>, <b>rohan</b> (counsellors) — password <code>${esc(D().samplePassword)}</code>.</p><button class="btn btn-ghost" data-act="sample-remove">🗑 Remove all sample data</button>` : `<p class="muted">Adds 8 telecallers, 2 counsellors, 1 manager and about 90 sample leads with follow-ups, like the demo. You can remove all of it with one click.</p><button class="btn btn-dark" data-act="sample-load">＋ Load sample data</button>`}</div>
      <div class="card" style="margin-top:16px"><h3>🛡️ Audit log <small class="muted">— who did what</small></h3><div id="audit" class="empty">Loading…</div></div>`;
  }
  async function loadAudit() {
    let a; try { a = await api('audit'); } catch (e) { return; }
    const el = document.getElementById('audit'); el.className = '';
    el.innerHTML = `<div class="tbl-wrap" style="max-height:380px"><table class="tbl cards"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead><tbody>${a.map((x) => `<tr><td>${fmtDT(x.at)}</td><td>${esc(x.by)}</td><td>${esc(x.action)}</td><td>${esc(x.detail)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  async function saveSettings() {
    const b = { targets: {}, followups: [] };
    document.querySelectorAll('[data-s]').forEach((el) => { b[el.dataset.s] = el.value.split('\n').map((x) => x.trim()).filter(Boolean); });
    document.querySelectorAll('[data-t]').forEach((el) => { b.targets[el.dataset.t] = +el.value; });
    document.querySelectorAll('[data-fuo]').forEach((el) => { b.followups[+el.dataset.fuo] = +el.value; });
    document.querySelectorAll('[data-o]').forEach((el) => { b[el.dataset.o] = el.value; });
    try { await api('saveSettings', b); toast('Settings saved ✓'); await refresh(); } catch (e) { toast(e.message, true); }
  }

  /* ---------------- EXCEL import / export ---------------- */
  function masterRows(list) {
    const H = ['Lead ID', 'Lead Date', 'Telecaller Name', 'Student Name', 'Contact Number', 'Call Status', 'Area of Interest', 'Lead Temperature', 'Assigned To (Counsellor)', 'Hand-over / Received Date', 'Telecaller TAT (Days)', 'Telecaller SLA',
      'FU1 Tgt', 'FU1 Act', 'FU1 Remark', 'FU2 Tgt', 'FU2 Act', 'Meeting Status', 'FU2 Remark', 'FU3 Tgt', 'FU3 Act', 'FU3 Remark', 'Lead Status', 'Counsellor Remark', 'TAT Deadline', 'Completion Date', 'TAT Status', 'Delay Days', 'Telecaller Remark', 'Source Code'];
    return [H].concat(list.map((l) => [l.id, l.date, uname(l.telecallerId), l.studentName, l.phone, l.callStatus, l.area, l.temp, uname(l.counsellorId), l.assignedOn, l.tcTat == null ? '' : l.tcTat, l.tcSla,
      l.fu[0].tgt, l.fu[0].act, l.fu[0].remark, l.fu[1].tgt, l.fu[1].act, l.fu[1].meeting, l.fu[1].remark, l.fu[2].tgt, l.fu[2].act, l.fu[2].remark, l.leadStatus, l.remark, l.tatDeadline, l.completedOn, l.cTat, l.delay, l.tcRemark, l.source || '']));
  }
  // Stops "formula injection": a cell typed as =HYPERLINK(...) is saved as plain text
  const safeCell = (c) => (typeof c === 'string' && /^[=+\-@\t\r]/.test(c) ? "'" + c : c);
  function download(name, rowsBySheet) {
    rowsBySheet = Object.fromEntries(Object.entries(rowsBySheet).map(([n, rows]) => [n, rows.map((r) => r.map(safeCell))]));
    if (window.XLSX) {
      const wb = XLSX.utils.book_new();
      Object.entries(rowsBySheet).forEach(([n, rows]) => { const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = rows[0].map((h) => ({ wch: Math.max(10, String(h).length + 2) })); XLSX.utils.book_append_sheet(wb, ws, n.slice(0, 31)); });
      XLSX.writeFile(wb, name + '.xlsx');
    } else {
      const rows = Object.values(rowsBySheet)[0];
      const csv = rows.map((r) => r.map((c) => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(',')).join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = name + '.csv'; a.click();
    }
  }
  function exportLeads() {
    const list = filtered();
    const tele = [['L_ID', 'Date', 'Telecaller Name', 'Student Name', 'Contact Number', 'Call Status', 'Area of Interest', 'Lead Status', 'Assigned To', 'Completion Date', 'TAT (Days)', 'SLA Status']]
      .concat(list.map((l) => [l.id, l.date, uname(l.telecallerId), l.studentName, l.phone, l.callStatus, l.area, l.temp, uname(l.counsellorId), l.assignedOn, l.tcTat == null ? '' : l.tcTat, l.tcSla]));
    const coun = [['Lead ID', 'Counsellor Name', 'Student Name', 'Contact Number', 'Lead Received Date', 'FU1 Tgt', 'FU1 Act', 'FU1 Remark', 'FU2 Tgt', 'FU2 Act', 'Meeting Status', 'FU2 Remark', 'FU3 Tgt', 'FU3 Act', 'FU3 Remark', 'Lead Status', 'Remark', 'TAT Deadline', 'Completion Date', 'TAT Status', 'Delay Days']]
      .concat(list.filter((l) => l.counsellorId).map((l) => [l.id, uname(l.counsellorId), l.studentName, l.phone, l.assignedOn, l.fu[0].tgt, l.fu[0].act, l.fu[0].remark, l.fu[1].tgt, l.fu[1].act, l.fu[1].meeting, l.fu[1].remark, l.fu[2].tgt, l.fu[2].act, l.fu[2].remark, l.leadStatus, l.remark, l.tatDeadline, l.completedOn, l.cTat, l.delay]));
    download('Seamedu_Calling_Hub_Leads_' + D().today, { 'Master (Synced)': masterRows(list), 'Telecaller Tracker': tele, 'Counsellor Tracker': coun });
  }
  function exportPerf() {
    const r = S.lastReport; if (!r) return;
    download(`Seamedu_Weekly_Summary_${r.from}_to_${r.to}`, {
      'Telecaller Summary': [['Telecaller', 'Leads Plan', 'Leads Act', '% Ach', 'Hot Plan', 'Hot Act', 'Connected Plan', 'Connected Act', 'TAT Plan', 'TAT Act', 'On-Time', 'Late', 'Compliance %', 'Handed Over']]
        .concat(r.tele.map((x) => [x.name, x.leadsPlan, x.leads, pct(x.leads, x.leadsPlan) + '%', x.hotPlan, x.hot, x.connPlan, x.conn, x.tatPlan, x.tat, x.onTime, x.late, Math.round(x.compliance * 100) + '%', x.handed])),
      'Counsellor Summary': [['Counsellor', 'Received', 'FU Done', 'FU Overdue', 'Meetings', 'Admissions', 'On Time', 'Late', 'Overdue', 'Pending', 'Delay Days']]
        .concat(r.coun.map((c) => [c.name, c.received, c.fuDone, c.fuDue, c.meetings, c.admissions, c.onTime, c.late, c.overdue, c.pending, c.delay])),
      Funnel: [['Stage', 'Count']].concat(r.funnel),
    });
  }
  function importModal() {
    modal(`<h2>⬆ Upload leads from Excel</h2>
      <p class="muted">Use your existing <b>Telecaller Tracker</b> sheet or the Seamedu template. Columns read: Date, Telecaller Name, Student Name, Contact Number, Call Status, Area of Interest, Lead Status (Hot/Warm/Cold), Assigned To, Remark, Source Code. Duplicate numbers are skipped.</p>
      <label class="f"><span>Source Code Name <b style="color:var(--red)">*</b></span><input class="in" id="impSource" maxlength="40" placeholder="e.g. FB-NOV-26, Website, Education-Fair-Pune" required></label>
      <label class="f"><span>Excel sheet (.xlsx, .xls or .csv, up to 10 MB)</span><input type="file" id="impFile" accept=".xlsx,.xls,.csv" class="in" style="margin:0 0 6px"></label>
      <p class="muted" style="font-size:12.5px">📧 The Seamedu main admin gets an email with the sheet attached after every upload.</p>
      <div style="display:flex;gap:10px;justify-content:flex-end"><button class="btn btn-ghost" data-act="template">⬇ Template</button><button class="btn btn-ghost" data-act="close">Cancel</button><button class="btn btn-red" data-act="do-import">Upload</button></div><div id="impOut"></div>`);
  }
  const ALIASES = { source: ['source code', 'source code name', 'source', 'lead source', 'campaign'], date: ['date', 'lead date', 'lead received date & time', 'lead received date'], telecaller: ['telecaller name', 'telecaller'], studentName: ['student name', 'student', 'name'], phone: ['contact number', 'contact', 'phone', 'mobile', 'mobile number'], callStatus: ['call status'], area: ['area of interest', 'interest', 'course'], temp: ['lead status', 'lead temperature', 'temperature', 'temp'], counsellor: ['assigned to', 'counsellor', 'counsellor name', 'assigned to (counsellor)'], remark: ['remark', 'remarks', 'telecaller remark'] };
  function parseCSV(text) {
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) { const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c; }
    if (cur || row.length) { row.push(cur); rows.push(row); } return rows;
  }
  async function doImport() {
    const file = document.getElementById('impFile').files[0]; const out = document.getElementById('impOut');
    const source = document.getElementById('impSource').value.trim();
    if (!Core.cleanSource(source)) return toast('Enter the Source Code Name (2–40 letters/numbers)', true);
    if (!file) return toast('Choose a file first', true);
    if (file.size > 10 * 1024 * 1024) return toast('The file must be smaller than 10 MB', true);
    let aoa;
    try {
      if (/\.csv$/i.test(file.name)) aoa = parseCSV(await file.text());
      else {
        if (!window.XLSX) return toast('Excel reader not loaded — save as CSV and try again', true);
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
        const name = wb.SheetNames.find((n) => /telecaller|lead|master/i.test(n)) || wb.SheetNames[0];
        aoa = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' });
      }
    } catch (e) { return toast('Could not read this file', true); }
    const hi = aoa.findIndex((r) => r.some((c) => ALIASES.phone.includes(String(c).trim().toLowerCase())));
    if (hi < 0) return toast('Could not find a "Contact Number" column', true);
    const head = aoa[hi].map((c) => String(c).trim().toLowerCase()), col = {};
    Object.entries(ALIASES).forEach(([k, names]) => { const i = head.findIndex((h) => names.includes(h)); if (i >= 0) col[k] = i; });
    const val = (r, k) => { if (col[k] == null) return ''; const v = r[col[k]]; if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`; return v; };
    const rows = aoa.slice(hi + 1).map((r) => ({ date: val(r, 'date'), telecaller: val(r, 'telecaller'), studentName: val(r, 'studentName'), phone: String(val(r, 'phone') || ''), callStatus: val(r, 'callStatus'), area: val(r, 'area'), temp: val(r, 'temp'), counsellor: val(r, 'counsellor'), remark: val(r, 'remark'), source: val(r, 'source') }))
      .filter((r) => r.phone || r.studentName);
    if (!rows.length) return toast('No filled rows found', true);
    try {
      const btn = document.querySelector('[data-act=do-import]'); if (btn) { btn.disabled = true; btn.textContent = 'Uploading…'; }
      const data = await new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.onerror = no; fr.readAsDataURL(file); });
      const res = await api('importLeads', { rows, source, fileName: file.name, file: window.DemoAPI ? undefined : { data } });
      if (btn) { btn.disabled = false; btn.textContent = 'Upload'; }
      out.innerHTML = `<div class="sec" style="margin-top:14px"><b>✅ ${res.added} added · ${res.skipped} skipped</b> <span class="muted">· source ${esc(res.upload.source)} · main admin will be emailed</span>${res.problems.length ? `<ul style="font-size:12.5px;color:var(--muted)">${res.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}</div>`;
      S.data = await api('bootstrap');
    } catch (e) { const btn = document.querySelector('[data-act=do-import]'); if (btn) { btn.disabled = false; btn.textContent = 'Upload'; } toast(e.message, true); }
  }
  async function uploadsModal() {
    let list; try { list = await api('listUploads'); } catch (e) { return toast(e.message, true); }
    const admin = me().role === 'admin' && !window.DemoAPI;
    modal(`<h2>🗂 Excel upload history</h2><p class="muted">Every sheet uploaded to the Seamedu hub, with its source code. ${admin ? 'Tap a file name to download the original.' : ''}</p>
      <div class="tbl-wrap" style="max-height:420px"><table class="tbl cards"><thead><tr><th>When</th><th>By</th><th>Source code</th><th>File</th><th>Added</th><th>Skipped</th><th>Email</th></tr></thead><tbody>
      ${list.map((u) => `<tr><td>${fmtDT(u.at)}</td><td>${esc(u.by)}</td><td><span class="pill">${esc(u.source)}</span></td><td>${admin && u.hasFile ? `<a href="/api/upload/${encodeURIComponent(u.id)}">${esc(u.fileName)}</a>` : esc(u.fileName)}</td><td>${u.added}</td><td>${u.skipped}</td><td>${u.mailed ? '<span class="pill ok">sent</span>' : '<span class="pill pending">not sent</span>'}</td></tr>`).join('') || '<tr><td colspan="7"><div class="empty">No uploads yet.</div></td></tr>'}
      </tbody></table></div><div style="text-align:right;margin-top:12px"><button class="btn btn-red" data-act="close">Close</button></div>`);
  }

  /* ---------------- overlays ---------------- */
  // Phone card tables: each cell gets its column name as a label
  new MutationObserver(() => {
    document.querySelectorAll('table.cards').forEach((t) => {
      const hs = [...(t.tHead ? t.tHead.rows[t.tHead.rows.length - 1].cells : [])].map((c) => c.textContent.trim());
      t.querySelectorAll('tbody td:not([data-l])').forEach((c) => { c.dataset.l = c.colSpan > 1 ? '' : (hs[c.cellIndex] || ''); });
    });
  }).observe(document.body, { childList: true, subtree: true });

  function overlay(inner, center) {
    closeOverlay();
    const o = document.createElement('div'); o.className = 'overlay' + (center ? ' center' : ''); o.id = 'ovl'; o.innerHTML = inner; document.body.classList.add('noscroll');
    o.addEventListener('mousedown', (e) => { if (e.target === o) closeOverlay(); });
    document.body.appendChild(o);
  }
  function modal(inner) { overlay(`<div class="modal" role="dialog" aria-modal="true"><button type="button" class="mx" data-act="close" aria-label="Close">✕</button>${inner}</div>`, true); }
  function closeOverlay() { const o = document.getElementById('ovl'); document.body.classList.remove('noscroll'); if (o) { o.remove(); if (S.data && !me().mustChange && document.getElementById('main')) render(); } }
  function showHelp() {
    store.set('sah_help_' + me().id, '1');
    const r = me().role;
    const tip = { telecaller: 'Your job: log every call, mark Hot/Warm/Cold, and hand interested students to a counsellor quickly.', counsellor: 'Your job: open "Follow-ups" every morning, clear Overdue first, then Due today. Tap ✓ to mark done.', manager: 'Your job: watch Home and Performance, nudge people with overdue work, push notices and check the upload history.', admin: 'You control everything: only you create accounts. Targets, drop-down lists, upload history and backups are here too.' }[r];
    modal(`<h2>How the Seamedu Calling Hub works</h2><p class="muted">One lead = one record shared by telecaller and counsellor. No more two sheets.</p>
      <div class="steps"><div><b>1</b><strong>Telecaller calls</strong><br>Logs call status, interest and Hot / Warm / Cold.</div><div><b>2</b><strong>Hand over</strong><br>Picks a counsellor. The date is saved → telecaller TAT.</div>
      <div><b>3</b><strong>3 follow-ups</strong><br>Targets appear by themselves: +${D().settings.followups.join(', +')} days.</div><div><b>4</b><strong>Close</strong><br>FU 3 done or admission/lost → TAT ON TIME or LATE.</div></div>
      <div class="notice-bar" style="background:var(--bg);border-color:var(--line)"><span style="font-size:20px">💡</span><div>${esc(tip)}</div></div>
      <div style="text-align:right"><button class="btn btn-red" data-act="close">Let's start →</button></div>`);
  }

  /* ---------------- events ---------------- */
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (e.target.closest('[data-stop]') && (!el || !el.hasAttribute('data-stop'))) { if (el && el.dataset.act === 'open') return; }
    if (!el) return;
    const a = el.dataset.act, id = el.dataset.id;
    if (el.hasAttribute('data-stop')) e.stopPropagation();
    switch (a) {
      case 'nav': e.preventDefault(); S.view = el.dataset.v; render(); window.scrollTo(0, 0); break;
      case 'logout': e.preventDefault(); try { await api('logout'); } catch (x) {} S.data = null; renderLogin(); break;
      case 'demo-fill': document.querySelector('[name=username]').value = el.dataset.u; document.querySelector('[name=password]').value = 'Demo@1234'; break;
      case 'help': showHelp(); break;
      case 'pw': renderPasswordChange(false); break;
      case 'new': openLead(null); break;
      case 'open': openLead(id); break;
      case 'close': closeOverlay(); break;
      case 'chip': { const g = el.closest('[data-group]'); const was = el.classList.contains('on'); g.querySelectorAll('.chip').forEach((c) => c.classList.remove('on')); if (!was) el.classList.add('on'); break; }
      case 'fu-today': { const inp = document.querySelector(`[data-fu="${el.dataset.i}"][data-fk="act"]`); inp.value = D().today; el.remove(); break; }
      case 'save-lead': saveLead(id); break;
      case 'del-lead': if (confirmInline(el, 'Click again to delete')) { try { await api('deleteLead', { id }); closeOverlay(); toast('Lead deleted'); await refresh(); } catch (x) { toast(x.message, true); } } break;
      case 'quick-fu': quickFu(id); break;
      case 'clear-f': S.f = { q: '', temp: '', call: '', tat: '', who: '', range: 'all', stage: '', from: '', to: '', fq: S.f.fq || '' }; renderView(); break;
      case 'filter-tat': S.f = Object.assign({}, S.f, { tat: el.dataset.v, stage: '' }); S.view = 'leads'; render(); break;
      case 'filter-tc': S.f = Object.assign({}, S.f, { tat: '', stage: 'tc-overdue' }); S.view = 'leads'; render(); break;
      case 'export': exportLeads(); break;
      case 'export-perf': exportPerf(); break;
      case 'import': importModal(); break;
      case 'do-import': doImport(); break;
      case 'clear-fq': S.f.fq = ''; renderView(); break;
      case 'prize-new': prizeModal(); break;
      case 'prize-end': if (confirmInline(el, 'Click again to end & declare winners')) { try { const r2 = await api('endPrize'); toast(`Prize ended — winners: ${(r2.winners || []).map((w) => w.name).join(', ') || 'none'}`); await refresh(); } catch (x) { toast(x.message, true); } } break;
      case 'champ-period': S.cp = el.dataset.v; renderView(); break;
      case 'uploads': uploadsModal(); break;
      case 'owner-reset': e.preventDefault(); ownerResetModal(); break;
      case 'owner-send': { const f = document.getElementById('orForm'); if (!f.username.value.trim()) { toast('Enter the main admin username', true); break; } try { const r2 = await api('owner-reset/request', { username: f.username.value }); toast(r2.message || 'OTP sent'); } catch (x) { toast(x.message, true); } break; }
      case 'send-otp': try { const r2 = await api('requestOwnerOtp'); toast(`OTP sent to ${r2.sentTo}${r2.demoOtp ? ' — demo OTP: ' + r2.demoOtp : ''}`); } catch (x) { toast(x.message, true); } break;
      case 'unlock-user': try { await api('updateUser', { id, unlock: true }); toast('Account unlocked'); await refresh(); } catch (x) { toast(x.message, true); } break;
      case 'template': download('Seamedu_Lead_Upload_Template', { 'Telecaller Tracker': [['Date', 'Telecaller Name', 'Student Name', 'Contact Number', 'Call Status', 'Area of Interest', 'Lead Status', 'Assigned To', 'Remark', 'Source Code'], [D().today, D().users.find((u) => u.role === 'telecaller')?.name || 'Telecaller name', 'Student name', '9876543210', D().settings.callStatuses[0], D().settings.areas[0], 'Hot', '', '', 'FB-NOV-26']] }); break;
      case 'perf-week': { const base = Core.addDays(D().today, +el.dataset.v); S.perf = Core.weekRange(base); renderView(); break; }
      case 'push': pushNoticeModal(); break;
      case 'read': try { await api('readNotice', { id }); const n = D().notices.find((x) => x.id === id); if (n) n.read = true; closeOverlay(); render(); } catch (x) { toast(x.message, true); } break;
      case 'del-notice': try { await api('deleteNotice', { id }); await refresh(); } catch (x) { toast(x.message, true); } break;
      case 'new-user': newUserModal(); break;
      case 'reset-pw': { const u = S.allUsers.find((x) => x.id === id); const pw = genPw(); if (!confirmInline(el, 'Confirm reset?')) break; try { await api('updateUser', { id, password: pw }); credModal(u.name, u.username, pw); } catch (x) { toast(x.message, true); } break; }
      case 'toggle-user': { const u = S.allUsers.find((x) => x.id === id); try { await api('updateUser', { id, active: !u.active }); toast(u.active ? 'Account deactivated' : 'Account activated'); await refresh(); } catch (x) { toast(x.message, true); } break; }
      case 'copy': try { await navigator.clipboard.writeText(el.dataset.text); toast('Copied ✓'); } catch (x) { toast('Select and copy the text manually'); } break;
      case 'save-settings': saveSettings(); break;
      case 'sample-load': try { const r2 = await api('loadSampleData'); toast(`Sample data loaded: ${r2.leads} leads, ${r2.accounts} accounts ✓`); await refresh(); } catch (x) { toast(x.message, true); } break;
      case 'sample-remove': if (confirmInline(el, 'Click again to remove')) { try { const r2 = await api('removeSampleData'); toast(`Removed ${r2.leads} sample leads and ${r2.accounts} sample accounts`); await refresh(); } catch (x) { toast(x.message, true); } } break;
    }
  });
  function confirmInline(el, msg) {
    if (el.dataset.armed) return true;
    el.dataset.armed = '1'; const old = el.innerHTML; el.innerHTML = msg;
    setTimeout(() => { if (el.isConnected) { delete el.dataset.armed; el.innerHTML = old; } }, 3000);
    return false;
  }
  let qTimer;
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.f === 'q' || el.dataset.f === 'fq') { const k = el.dataset.f; S.f[k] = el.value; clearTimeout(qTimer); qTimer = setTimeout(() => { renderView(); const s2 = document.querySelector(`[data-f=${k}]`); if (s2) { s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length); } }, 250); }
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.f && el.dataset.f !== 'q' && el.dataset.f !== 'fq') { S.f[el.dataset.f] = el.value; renderView(); }
    if (el.dataset.p) { S.perf[el.dataset.p] = el.value; loadPerf(); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeOverlay(); });

  boot();
})();
