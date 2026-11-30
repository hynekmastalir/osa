#!/usr/bin/env node
/* Školní server pro Časové osy. Jediný soubor bez závislostí, potřebuje Node.js 18 nebo novější.
   Dělá dvě věci: 1) vydává aplikaci (statické soubory), 2) ukládá projekty, odevzdané práce a výsledky kvízu do složky se soubory.
   Spuštění:  node server/server.js            (port 8080)
   Heslo učitele:  node server/server.js --heslo "tajne-heslo"     (uloží se zašifrované, pak server spusť normálně)
   Nastavení přes prostředí: PORT, DATA_DIR (kam se ukládají data), UCITEL_HESLO (heslo při prvním startu).
   Účty (volitelně): node server/server.js --kod-ucitelu "tajny-kod"   zapne režim s účty. Učitelé se registrují tímto kódem a mají
   dvoufázové ověření (Google Authenticator), žáci se registrují kódem třídy od učitele. Proměnná UCITELE_KOD dělá totéž při prvním startu. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT) || 8080;
const DATA = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'server-data'));
const SERVE = new Set(['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'data', 'img', 'icons', 'fonts', 'projekty']);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };
const MAX_PROJECT = 25 * 1024 * 1024, MAX_SUBMIT = 12 * 1024 * 1024, TOKEN_TTL = 8 * 3600 * 1000;
const ID = /^[A-Za-z0-9_-]{1,48}$/;

for (const d of ['projekty', 'odevzdani', 'ucty', 'tridy', 'prace']) fs.mkdirSync(path.join(DATA, d), { recursive: true });

/* ---------- heslo učitele (scrypt) ---------- */
const PASS_FILE = path.join(DATA, 'ucitel.json');
function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) { return { salt, hash: crypto.scryptSync(pw, salt, 32).toString('hex') }; }
function setPassword(pw) { fs.writeFileSync(PASS_FILE, JSON.stringify(hashPassword(pw)), { mode: 0o600 }); }
function checkPassword(pw) {
  let c; try { c = JSON.parse(fs.readFileSync(PASS_FILE, 'utf8')); } catch { return false; }
  const a = Buffer.from(crypto.scryptSync(String(pw), c.salt, 32).toString('hex')), b = Buffer.from(c.hash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const argPw = process.argv.indexOf('--heslo');
if (argPw > 0) {
  const pw = process.argv[argPw + 1];
  if (!pw || pw.length < 8) { console.error('Heslo musí mít aspoň 8 znaků.'); process.exit(1); }
  setPassword(pw); console.log('Heslo učitele je uloženo. Server teď spusť bez --heslo.'); process.exit(0);
}
if (!fs.existsSync(PASS_FILE) && process.env.UCITEL_HESLO) { setPassword(process.env.UCITEL_HESLO); console.log('Heslo učitele nastaveno z proměnné UCITEL_HESLO.'); }
const hasPassword = () => fs.existsSync(PASS_FILE);

/* ---------- přihlášení, omezení počtu pokusů ---------- */
const tokens = new Map(), fails = new Map(), hits = new Map();
const ip = req => (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '?';
function limited(map, key, max, windowMs) {            // true = limit překročen
  const now = Date.now(), arr = (map.get(key) || []).filter(t => now - t < windowMs);
  arr.push(now); map.set(key, arr); return arr.length > max;
}
function who(req) {                                    // přihlášený uživatel { role, uid } nebo null
  const m = /^Bearer ([a-f0-9]{48})$/.exec(req.headers.authorization || ''); if (!m) return null;
  const t = tokens.get(m[1]); if (!t || t.exp < Date.now()) { tokens.delete(m[1]); return null; } return t;
}
const isTeacher = req => who(req)?.role === 'ucitel';
const newToken = (role, uid) => { const token = crypto.randomBytes(24).toString('hex'); tokens.set(token, { exp: Date.now() + TOKEN_TTL, role, uid }); return token; };
setInterval(() => { const n = Date.now(); for (const [t, e] of tokens) if (e.exp < n) tokens.delete(t); }, 600000).unref();

/* ---------- účty: učitelé s dvoufázovým ověřením (TOTP), žáci s kódem třídy ---------- */
const CFG_FILE = path.join(DATA, 'ucty-config.json');
const argKod = process.argv.indexOf('--kod-ucitelu');
if (argKod > 0) {
  const k = process.argv[argKod + 1]; if (!k || k.length < 6) { console.error('Kód pro učitele musí mít aspoň 6 znaků.'); process.exit(1); }
  fs.writeFileSync(CFG_FILE, JSON.stringify({ kod: hashPassword(k) }), { mode: 0o600 }); console.log('Režim s účty je zapnutý. Server teď spusť bez --kod-ucitelu.'); process.exit(0);
}
if (!fs.existsSync(CFG_FILE) && process.env.UCITELE_KOD && process.env.UCITELE_KOD.length >= 6) fs.writeFileSync(CFG_FILE, JSON.stringify({ kod: hashPassword(process.env.UCITELE_KOD) }), { mode: 0o600 });
const UCTY = fs.existsSync(CFG_FILE);
const checkHash = (pw, c) => { try { const a = Buffer.from(crypto.scryptSync(String(pw), c.salt, 32).toString('hex')), b = Buffer.from(c.hash); return a.length === b.length && crypto.timingSafeEqual(a, b); } catch { return false; } };
const accFile = id => path.join(DATA, 'ucty', id + '.json');
const accounts = new Map(), byLogin = new Map();       // id -> účet, přihlašovací jméno -> id
if (UCTY) for (const f of fs.readdirSync(path.join(DATA, 'ucty'))) if (f.endsWith('.json')) { try { const a = readJsonSafe(path.join(DATA, 'ucty', f)); accounts.set(a.id, a); byLogin.set(a.login, a.id); } catch { /* přeskočit */ } }
function readJsonSafe(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
const saveAcc = a => { fs.writeFileSync(accFile(a.id), JSON.stringify(a), { mode: 0o600 }); accounts.set(a.id, a); byLogin.set(a.login, a.id); };
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32(buf) { let bits = 0, v = 0, out = ''; for (const b of buf) { v = (v << 8) | b; bits += 8; while (bits >= 5) { out += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) out += B32[(v << (5 - bits)) & 31]; return out; }
function unb32(s) { let bits = 0, v = 0; const out = []; for (const ch of s) { const i = B32.indexOf(ch); if (i < 0) continue; v = (v << 5) | i; bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); }
function totp(secret, t = Date.now()) {               // RFC 6238: SHA-1, 30 s, 6 číslic
  const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(t / 30000)));
  const h = crypto.createHmac('sha1', unb32(secret)).update(ctr).digest(), o = h[19] & 15;
  return String(((h[o] & 127) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 1000000).padStart(6, '0');
}
const totpOk = (secret, code) => { const c = String(code || '').replace(/\s/g, ''); return /^\d{6}$/.test(c) && [-30000, 0, 30000].some(d => c === totp(secret, Date.now() + d)); };
const userId = () => 'u' + crypto.randomBytes(6).toString('hex');
const normLogin = s => str(s, 60).toLowerCase();
const classCode = () => { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 6; i++) s += A[crypto.randomInt(A.length)]; return s; };

/* ---------- pomocné funkce ---------- */
function send(res, code, body, headers = {}) {
  const isObj = body !== null && typeof body === 'object' && !Buffer.isBuffer(body);
  const data = isObj ? JSON.stringify(body) : body;
  res.writeHead(code, { 'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(data);
}
const err = (res, code, msg) => send(res, code, { chyba: msg });
function readBody(req, max) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > max) { reject(Object.assign(new Error('Požadavek je příliš velký.'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(Object.assign(new Error('Neplatný JSON.'), { code: 400 })); } });
    req.on('error', reject);
  });
}
function writeJson(file, obj) { const tmp = file + '.' + crypto.randomBytes(4).toString('hex') + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(obj)); fs.renameSync(tmp, file); }
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const str = (v, n) => String(v ?? '').trim().slice(0, n);
function validProject(p) {
  return p && typeof p === 'object' && typeof p.name === 'string' && p.name.trim() && Array.isArray(p.lanes) && p.lanes.length && p.lanes.length <= 20 && Array.isArray(p.events) && p.events.length <= 2000 && Array.isArray(p.categories);
}

/* ---------- rozhraní API ---------- */
async function api(req, res, url) {
  const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean), m = req.method;
  const teacher = () => { if (isTeacher(req)) return true; err(res, 401, 'Tuhle akci smí jen přihlášený učitel.'); return false; };
  const me = who(req), acc = me && UCTY ? accounts.get(me.uid) : null;
  const pdir = path.join(DATA, 'projekty');
  const projOwner = id => { try { return readJsonSafe(path.join(pdir, id + '.json')).owner || null; } catch { return null; } };
  const mayRead = p => !UCTY || (acc && ((acc.role === 'ucitel' && p.owner === acc.id) || (acc.role === 'zak' && p.owner === acc.ucitel)));

  if (parts[0] === 'ja' && m === 'GET') {
    if (!me) return err(res, 401, 'Nejsi přihlášen.');
    return send(res, 200, UCTY && acc ? { ucitel: acc.role === 'ucitel', role: acc.role, jmeno: acc.jmeno, id: acc.id } : { ucitel: true });
  }
  if (parts[0] === 'stav' && m === 'GET') return send(res, 200, { server: true, verze: 2, ucty: UCTY, ucitelNastaven: UCTY || hasPassword() });

  /* --- účty --- */
  if (parts[0] === 'ucet' && UCTY) {
    const tokenFor = a => ({ token: newToken(a.role, a.id), role: a.role, jmeno: a.jmeno, id: a.id, platnost: TOKEN_TTL / 1000 });
    const setup = a => ({ krok: '2fa', secret: a.totp.secret, uri: `otpauth://totp/Casove%20osy:${encodeURIComponent(a.login)}?secret=${a.totp.secret}&issuer=Casove%20osy` });
    if (parts[1] === 'registrace' && m === 'POST') {
      if (limited(hits, 'r' + ip(req), 15, 3600000)) return err(res, 429, 'Příliš mnoho registrací, zkus to později.');
      const b = await readBody(req, 4096), login = normLogin(b.login), jmeno = str(b.jmeno, 60), heslo = String(b.heslo || '');
      if (login.length < 3) return err(res, 400, 'Přihlašovací jméno nebo e-mail má mít aspoň 3 znaky.');
      if (!jmeno) return err(res, 400, 'Napiš své jméno.');
      if (byLogin.has(login)) return err(res, 409, 'Tohle přihlašovací jméno už existuje.');
      if (b.role === 'ucitel') {
        if (heslo.length < 8) return err(res, 400, 'Heslo učitele musí mít aspoň 8 znaků.');
        if (limited(fails, 'k' + ip(req), 8, 60000)) return err(res, 429, 'Příliš mnoho pokusů, zkus to za minutu.');
        let cfg; try { cfg = readJsonSafe(CFG_FILE); } catch { return err(res, 503, 'Server nemá nastavený kód pro učitele.'); }
        if (!checkHash(b.kod, cfg.kod)) return err(res, 403, 'Kód pro učitele není správný (zeptej se správce serveru).');
        const a = { id: userId(), role: 'ucitel', login, jmeno, pass: hashPassword(heslo), totp: { secret: b32(crypto.randomBytes(20)), on: false }, created: Date.now() };
        saveAcc(a); return send(res, 200, setup(a));
      }
      if (heslo.length < 6) return err(res, 400, 'Heslo musí mít aspoň 6 znaků.');
      if (limited(fails, 'k' + ip(req), 8, 60000)) return err(res, 429, 'Příliš mnoho pokusů, zkus to za minutu.');
      const code = str(b.trida, 12).toUpperCase(); let cls = null;
      for (const f of fs.readdirSync(path.join(DATA, 'tridy'))) { try { const t = readJsonSafe(path.join(DATA, 'tridy', f)); if (t.code === code) cls = t; } catch { /* přeskočit */ } }
      if (!cls) return err(res, 403, 'Kód třídy není správný (zeptej se učitele).');
      const a = { id: userId(), role: 'zak', login, jmeno, pass: hashPassword(heslo), trida: cls.id, ucitel: cls.owner, created: Date.now() };
      saveAcc(a); return send(res, 200, tokenFor(a));
    }
    if ((parts[1] === 'prihlaseni' || parts[1] === '2fa') && m === 'POST') {
      const b = await readBody(req, 4096), login = normLogin(b.login);
      if (limited(fails, 'p' + ip(req) + login, 8, 60000)) return err(res, 429, 'Příliš mnoho pokusů, zkus to za minutu.');
      const a = accounts.get(byLogin.get(login));
      if (!a || !checkHash(b.heslo, a.pass)) return err(res, 401, 'Špatné jméno nebo heslo.');
      if (a.role === 'ucitel') {
        if (!a.totp.on) {                                        // dokončení registrace: ověří první kód z aplikace
          if (parts[1] === 'prihlaseni' && !b.kod) return send(res, 200, setup(a));
          if (!totpOk(a.totp.secret, b.kod)) return err(res, 401, 'Kód z aplikace není správný.');
          a.totp.on = true; saveAcc(a); return send(res, 200, tokenFor(a));
        }
        if (!totpOk(a.totp.secret, b.kod)) return err(res, 401, 'Kód z ověřovací aplikace chybí nebo není správný.');
      }
      return send(res, 200, tokenFor(a));
    }
    if (parts[1] === 'heslo' && m === 'POST') {
      if (!acc) return err(res, 401, 'Nejsi přihlášen.'); const b = await readBody(req, 4096);
      if (!checkHash(b.stare, acc.pass)) return err(res, 401, 'Staré heslo není správné.'); if (String(b.nove || '').length < (acc.role === 'ucitel' ? 8 : 6)) return err(res, 400, 'Nové heslo je příliš krátké.');
      acc.pass = hashPassword(String(b.nove)); saveAcc(acc); return send(res, 200, { ok: true });
    }
  }
  if (parts[0] === 'tridy' && UCTY) {                              // třídy učitele a jejich kódy
    if (!acc || acc.role !== 'ucitel') return err(res, 401, 'Třídy smí spravovat jen přihlášený učitel.');
    const dir = path.join(DATA, 'tridy');
    if (!parts[1] && m === 'GET') {
      const out = []; for (const f of fs.readdirSync(dir)) { try { const t = readJsonSafe(path.join(dir, f)); if (t.owner === acc.id) out.push({ ...t, zaku: [...accounts.values()].filter(x => x.trida === t.id).length }); } catch { /* přeskočit */ } }
      return send(res, 200, out);
    }
    if (!parts[1] && m === 'POST') {
      const b = await readBody(req, 2048), name = str(b.name, 40); if (!name) return err(res, 400, 'Napiš název třídy.');
      const t = { id: 't' + crypto.randomBytes(5).toString('hex'), name, code: classCode(), owner: acc.id }; writeJson(path.join(dir, t.id + '.json'), t); return send(res, 200, t);
    }
    if (parts[1] && ID.test(parts[1]) && m === 'DELETE') { const f = path.join(dir, parts[1] + '.json'); try { if (readJsonSafe(f).owner === acc.id) fs.unlinkSync(f); } catch { /* neexistuje */ } return send(res, 200, { ok: true }); }
  }
  if (parts[0] === 'prace' && UCTY) {                              // rozpracované práce žáka (ukládají se k jeho účtu)
    if (!acc || acc.role !== 'zak') return err(res, 401, 'Přihlas se jako žák.');
    const dir = path.join(DATA, 'prace', acc.id); fs.mkdirSync(dir, { recursive: true });
    if (!parts[1] && m === 'GET') { const out = []; for (const f of fs.readdirSync(dir)) { try { out.push(readJsonSafe(path.join(dir, f))); } catch { /* přeskočit */ } } return send(res, 200, out); }
    if (parts[1] && ID.test(parts[1])) {
      const f = path.join(dir, parts[1] + '.json');
      if (m === 'PUT') { const b = await readBody(req, MAX_PROJECT); if (!validProject(b)) return err(res, 400, 'Práce nemá správnou podobu.'); b.id = parts[1]; b.updated = Date.now(); writeJson(f, b); return send(res, 200, { ok: true }); }
      if (m === 'DELETE') { try { fs.unlinkSync(f); } catch { /* neexistuje */ } return send(res, 200, { ok: true }); }
    }
  }

  if (parts[0] === 'prihlaseni' && m === 'POST' && !UCTY) {
    if (!hasPassword()) return err(res, 503, 'Heslo učitele ještě není nastavené (spusť server s parametrem --heslo).');
    if (limited(fails, ip(req), 8, 60000)) return err(res, 429, 'Příliš mnoho pokusů, zkus to za minutu.');
    const b = await readBody(req, 4096);
    if (!checkPassword(b.heslo)) return err(res, 401, 'Špatné heslo.');
    return send(res, 200, { token: newToken('ucitel', '_'), platnost: TOKEN_TTL / 1000 });
  }
  if (parts[0] === 'odhlaseni' && m === 'POST') { const t = /^Bearer (.+)$/.exec(req.headers.authorization || ''); if (t) tokens.delete(t[1]); return send(res, 200, { ok: true }); }

  if (parts[0] === 'projekty') {
    const dir = pdir;
    if (!parts[1] && m === 'GET') {
      const out = []; for (const f of fs.readdirSync(dir)) if (f.endsWith('.json')) { try { const p = readJson(path.join(dir, f)); if (mayRead(p)) out.push(p); } catch { /* poškozený soubor se přeskočí */ } }
      return send(res, 200, out);
    }
    if (parts[1] && !ID.test(parts[1])) return err(res, 400, 'Neplatné ID projektu.');
    const file = parts[1] && path.join(dir, parts[1] + '.json');
    if (parts[1] && m === 'GET') { if (!fs.existsSync(file)) return err(res, 404, 'Projekt neexistuje.'); const p = readJson(file); if (!mayRead(p)) return err(res, 403, 'K tomuhle projektu nemáš přístup.'); return send(res, 200, p); }
    if (parts[1] && m === 'PUT') {
      if (!teacher()) return;
      const b = await readBody(req, MAX_PROJECT); if (!validProject(b)) return err(res, 400, 'Projekt nemá správnou podobu.');
      if (UCTY) { const o = projOwner(parts[1]); if (o && o !== acc?.id) return err(res, 403, 'Tenhle projekt patří jinému učiteli.'); b.owner = acc.id; }
      b.id = parts[1]; b.updated = Date.now(); writeJson(file, b); return send(res, 200, { ok: true });
    }
    if (parts[1] && m === 'DELETE') { if (!teacher()) return; if (UCTY && projOwner(parts[1]) !== acc?.id) return err(res, 403, 'Tenhle projekt patří jinému učiteli.'); try { fs.unlinkSync(file); } catch { /* už neexistuje */ } return send(res, 200, { ok: true }); }
  }

  if (parts[0] === 'odevzdani' && UCTY) {                          // každý úkol má vlastní složku: odevzdani/<úkol>/<žák>.json
    const dir = path.join(DATA, 'odevzdani');
    if (!parts[1] && m === 'POST') {
      if (!acc || acc.role !== 'zak') return err(res, 401, 'K odevzdání se přihlas jako žák.');
      if (limited(hits, 'o' + acc.id, 30, 3600000)) return err(res, 429, 'Příliš mnoho odevzdání, zkus to později.');
      const b = await readBody(req, MAX_SUBMIT), from = str(b.student?.from, 48);
      if (!validProject(b) || !ID.test(from)) return err(res, 400, 'Práce nemá správnou podobu.');
      let src; try { src = readJsonSafe(path.join(pdir, from + '.json')); } catch { return err(res, 404, 'Úkol už neexistuje.'); }
      if (src.owner !== acc.ucitel) return err(res, 403, 'Tenhle úkol není pro tvoji třídu.');
      b.student = { name: acc.jmeno, uid: acc.id, from, submitted: new Date().toISOString() }; delete b.assignment; b.owner = src.owner;
      const d = path.join(dir, from); fs.mkdirSync(d, { recursive: true }); writeJson(path.join(d, acc.id + '.json'), b);
      const mf = path.join(d, acc.id + '.meta'); let meta = {}; try { meta = readJsonSafe(mf); } catch { /* nová práce */ } meta.seen = null; writeJson(mf, meta);
      return send(res, 200, { ok: true });
    }
    if (!acc || acc.role !== 'ucitel') return err(res, 401, 'Odevzdané práce vidí jen učitel.');
    if (!parts[1] && m === 'GET') {
      const out = [];
      for (const pid of fs.readdirSync(dir)) {
        if (!ID.test(pid) || projOwner(pid) !== acc.id) continue;
        let ukol = pid; try { ukol = readJsonSafe(path.join(pdir, pid + '.json')).name; } catch { /* */ }
        for (const f of fs.readdirSync(path.join(dir, pid))) if (f.endsWith('.json')) {
          try { const p = readJsonSafe(path.join(dir, pid, f)), uid = f.slice(0, -5); let meta = {}; try { meta = readJsonSafe(path.join(dir, pid, uid + '.meta')); } catch { /* bez poznámky */ }
            out.push({ id: pid + '~' + uid, ukolId: pid, ukol, name: p.name, student: p.student, events: p.events.length, meta }); } catch { /* přeskočit */ }
        }
      }
      return send(res, 200, out);
    }
    const [pid, uid] = String(parts[1] || '').split('~');
    if (ID.test(pid || '') && ID.test(uid || '') && projOwner(pid) === acc.id) {
      const f = path.join(dir, pid, uid + '.json'), mf = path.join(dir, pid, uid + '.meta');
      if (parts[2] === 'meta' && m === 'PUT') { const b = await readBody(req, 4096); let meta = {}; try { meta = readJsonSafe(mf); } catch { /* nové */ } if ('seen' in b) meta.seen = b.seen ? new Date().toISOString() : null; if ('note' in b) meta.note = str(b.note, 1000); writeJson(mf, meta); return send(res, 200, { ok: true }); }
      if (m === 'GET') { if (!fs.existsSync(f)) return err(res, 404, 'Práce neexistuje.'); return send(res, 200, readJsonSafe(f)); }
      if (m === 'DELETE') { for (const x of [f, mf]) { try { fs.unlinkSync(x); } catch { /* už neexistuje */ } } return send(res, 200, { ok: true }); }
    }
    return err(res, 404, 'Práce neexistuje.');
  }
  if (parts[0] === 'odevzdani') {
    const dir = path.join(DATA, 'odevzdani');
    if (!parts[1] && m === 'POST') {
      if (limited(hits, 'o' + ip(req), 20, 3600000)) return err(res, 429, 'Příliš mnoho odevzdání, zkus to později.');
      const b = await readBody(req, MAX_SUBMIT); if (!validProject(b) || !b.student?.name) return err(res, 400, 'Práce nemá správnou podobu (chybí jméno žáka).');
      const id = Date.now().toString(36) + crypto.randomBytes(3).toString('hex'); b.student = { name: str(b.student.name, 60), from: str(b.student.from, 48), submitted: new Date().toISOString() };
      writeJson(path.join(dir, id + '.json'), b); return send(res, 200, { ok: true, id });
    }
    if (!teacher()) return;
    if (!parts[1] && m === 'GET') {
      const out = []; for (const f of fs.readdirSync(dir).sort().reverse()) if (f.endsWith('.json')) { try { const p = readJson(path.join(dir, f)); out.push({ id: f.slice(0, -5), name: p.name, student: p.student, events: p.events.length, lanes: p.lanes.length }); } catch { /* přeskočit */ } }
      return send(res, 200, out);
    }
    if (parts[1] && ID.test(parts[1])) {
      const file = path.join(dir, parts[1] + '.json');
      if (m === 'GET') { if (!fs.existsSync(file)) return err(res, 404, 'Práce neexistuje.'); return send(res, 200, readJson(file)); }
      if (m === 'DELETE') { try { fs.unlinkSync(file); } catch { /* už neexistuje */ } return send(res, 200, { ok: true }); }
    }
  }

  if (parts[0] === 'vysledky') {
    const file = path.join(DATA, 'vysledky.jsonl');
    if (m === 'POST') {
      if (limited(hits, 'v' + ip(req), 60, 3600000)) return err(res, 429, 'Příliš mnoho výsledků, zkus to později.');
      const b = await readBody(req, 4096), s = Number(b.s), c = Number(b.c), t = Number(b.t);
      if (!str(b.j, 60) || ![s, c, t].every(Number.isFinite)) return err(res, 400, 'Výsledek není úplný.');
      fs.appendFileSync(file, JSON.stringify({ j: str(b.j, 60), p: str(b.p, 48), n: str(b.n, 60), s, c, t, k: str(b.k, 20), d: new Date().toISOString() }) + '\n'); return send(res, 200, { ok: true });
    }
    if (!teacher()) return;
    if (m === 'GET') { let t = ''; try { t = fs.readFileSync(file, 'utf8'); } catch { /* zatím nic */ } return send(res, 200, t.split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean)); }
    if (m === 'DELETE') { try { fs.unlinkSync(file); } catch { /* už neexistuje */ } return send(res, 200, { ok: true }); }
  }
  return err(res, 404, 'Neznámá adresa rozhraní.');
}

/* ---------- statické soubory ---------- */
function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname); if (rel === '/' || rel === '') rel = '/index.html';
  const abs = path.resolve(ROOT, '.' + rel);
  if (!abs.startsWith(ROOT + path.sep) || !SERVE.has(path.relative(ROOT, abs).split(path.sep)[0])) return err(res, 404, 'Nenalezeno.');
  fs.stat(abs, (e, st) => {
    if (e || !st.isFile()) return err(res, 404, 'Nenalezeno.');
    const etag = '"' + st.size.toString(16) + '-' + Math.floor(st.mtimeMs).toString(16) + '"';
    const h = { 'Content-Type': MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: etag, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https: http:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; font-src 'self'; frame-ancestors 'self'" };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); return res.end(); }
    res.writeHead(200, { ...h, 'Content-Length': st.size }); if (req.method === 'HEAD') return res.end(); fs.createReadStream(abs).pipe(res);
  });
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/') || url.pathname === '/api') return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return err(res, 405, 'Metoda není povolená.');
    serveStatic(req, res, url);
  } catch (e) { if (!res.headersSent) err(res, e.code === 413 || e.code === 400 ? e.code : 500, e.code === 413 || e.code === 400 ? e.message : 'Chyba serveru.'); else res.end(); if (!e.code) console.error(e); }
}).listen(PORT, () => {
  console.log(`Časové osy běží na adrese http://localhost:${PORT}  (data: ${DATA})`);
  if (!hasPassword()) console.log('POZOR: heslo učitele není nastavené. Spusť: node server/server.js --heslo "tvoje-heslo"');
});
