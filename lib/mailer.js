/* Seamedu Admission Calling Hub — small SMTP mailer (no extra packages)
   Works with Gmail (smtp.gmail.com, port 465, App Password) and any normal SMTP server.
   Env: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM
        SMTP_SECURE=true (TLS from the start, default for port 465) or STARTTLS on 587 */
'use strict';
const net = require('net');
const tls = require('tls');
const os = require('os');
const crypto = require('crypto');

function config(env) {
  env = env || process.env;
  const port = Number(env.SMTP_PORT || 465);
  return {
    host: env.SMTP_HOST || 'smtp.gmail.com',
    port,
    secure: env.SMTP_SECURE ? env.SMTP_SECURE === 'true' : port === 465,
    startTls: env.SMTP_STARTTLS !== 'false',
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.MAIL_FROM || env.SMTP_USER || '',
  };
}
const isConfigured = (c) => !!(c.host && c.user && c.pass && c.from);

const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64');
const wrap76 = (s) => s.replace(/.{1,76}/g, '$&\r\n');
const encHeader = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
const cleanAddr = (a) => { const s = String(a || '').trim(); if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(s)) throw new Error('Bad email address: ' + s); return s; };
const cleanHeader = (s) => String(s || '').replace(/[\r\n]+/g, ' ').slice(0, 200);

function buildMessage({ from, to, subject, text, attachments }) {
  const boundary = 'seamedu_' + crypto.randomBytes(12).toString('hex');
  const head = [
    `From: "Seamedu Calling Hub" <${from}>`,
    `To: ${to.join(', ')}`,
    `Subject: ${encHeader(cleanHeader(subject))}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomBytes(16).toString('hex')}@seamedu-calling-hub>`,
    'MIME-Version: 1.0',
    'X-Mailer: Seamedu Admission Calling Hub',
  ];
  let body;
  if (attachments && attachments.length) {
    head.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
    body = `--${boundary}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(b64(text))}`;
    attachments.forEach((a) => {
      const name = cleanHeader(a.filename).replace(/"/g, '');
      body += `--${boundary}\r\nContent-Type: ${a.contentType || 'application/octet-stream'}; name="${encHeader(name)}"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename="${encHeader(name)}"\r\n\r\n${wrap76(a.content.toString('base64'))}`;
    });
    body += `--${boundary}--\r\n`;
  } else {
    head.push('Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64');
    body = wrap76(b64(text));
  }
  return head.join('\r\n') + '\r\n\r\n' + body;
}

// Reads SMTP replies (handles multi-line "250-..." answers)
function reader() {
  let buf = '', waiting = null, lines = [];
  const queue = [];
  const onData = (d) => {
    buf += d.toString('utf8');
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1);
      lines.push(line);
      if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) {
        const res = { code: Number(line.slice(0, 3)), lines }; lines = [];
        if (waiting) { const w = waiting; waiting = null; w.resolve(res); } else queue.push(res);
      }
    }
  };
  return {
    attach(sock) {
      sock.on('data', onData);
      sock.on('error', (e) => { if (waiting) { const w = waiting; waiting = null; w.reject(e); } });
    },
    next(timeoutMs) {
      if (queue.length) return Promise.resolve(queue.shift());
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => { waiting = null; reject(new Error('SMTP timeout')); }, timeoutMs || 20000);
        waiting = { resolve: (r) => { clearTimeout(t); resolve(r); }, reject: (e) => { clearTimeout(t); reject(e); } };
      });
    },
  };
}

async function send(cfg, msg) {
  if (!isConfigured(cfg)) throw new Error('Email is not set up on the server (SMTP_USER / SMTP_PASS missing).');
  const to = (Array.isArray(msg.to) ? msg.to : [msg.to]).map(cleanAddr);
  const from = cleanAddr(cfg.from);
  let sock;
  const r = reader();
  const connect = () => new Promise((resolve, reject) => {
    sock = cfg.secure
      ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host }, resolve)
      : net.connect({ host: cfg.host, port: cfg.port }, resolve);
    sock.once('error', reject);
    sock.setTimeout(30000, () => sock.destroy(new Error('SMTP connection timed out')));
    r.attach(sock);
  });
  const cmd = async (line, expect) => {
    if (line != null) sock.write(line + '\r\n');
    const res = await r.next();
    if (!expect.includes(res.code)) throw new Error(`SMTP error ${res.code}: ${res.lines.join(' ').slice(0, 200)}`);
    return res;
  };
  const greetingP = connect().then(() => r.next());
  try {
    const g = await greetingP; if (g.code !== 220) throw new Error('SMTP greeting failed: ' + g.code);
    const me = os.hostname().replace(/[^a-z0-9.-]/gi, '') || 'seamedu-calling-hub';
    let ehlo = await cmd('EHLO ' + me, [250]);
    if (!cfg.secure && cfg.startTls) {
      if (!ehlo.lines.some((l) => /STARTTLS/i.test(l))) throw new Error('SMTP server does not offer STARTTLS; refusing to send without encryption.');
      await cmd('STARTTLS', [220]);
      sock.removeAllListeners('data'); sock.removeAllListeners('error');
      sock = await new Promise((resolve, reject) => { const s = tls.connect({ socket: sock, servername: cfg.host }, () => resolve(s)); s.once('error', reject); });
      r.attach(sock);
      ehlo = await cmd('EHLO ' + me, [250]);
    }
    await cmd('AUTH LOGIN', [334]);
    await cmd(b64(cfg.user), [334]);
    await cmd(b64(cfg.pass), [235]);
    await cmd(`MAIL FROM:<${from}>`, [250]);
    for (const t of to) await cmd(`RCPT TO:<${t}>`, [250, 251]);
    await cmd('DATA', [354]);
    const data = buildMessage({ from, to, subject: msg.subject, text: msg.text, attachments: msg.attachments })
      .replace(/\r\n\./g, '\r\n..'); // dot-stuffing
    await cmd(data + '\r\n.', [250]);
    await cmd('QUIT', [221]).catch(() => {});
    return { ok: true };
  } finally {
    try { sock && sock.end(); } catch (e) { /* ignore */ }
  }
}

module.exports = { config, isConfigured, send, buildMessage };
