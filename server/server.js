#!/usr/bin/env node
/* Školní server pro Časové osy. Jediný soubor bez závislostí, potřebuje Node.js 18 nebo novější.
   Dělá dvě věci: 1) vydává aplikaci (statické soubory), 2) ukládá projekty, odevzdané práce a výsledky kvízu do složky se soubory.
   Spuštění:  node server/server.js            (port 8080)
   Heslo učitele:  node server/server.js --heslo "tajne-heslo"     (uloží se zašifrované, pak server spusť normálně)
   Nastavení přes prostředí: PORT, DATA_DIR (kam se ukládají data), UCITEL_HESLO (heslo při prvním startu). */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT) || 8080;
const DATA = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'server-data'));
const SERVE = new Set(['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'data', 'img', 'icons', 'fonts', 'projekty']);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };
const MAX_PROJECT = 25 * 1024 * 1024, MAX_SUBMIT = 12 * 1024 * 1024, TOKEN_TTL = 8 * 3600 * 1000;
const ID = /^[A-Za-z0-9_-]{1,48}$/;

for (const d of ['projekty', 'odevzdani']) fs.mkdirSync(path.join(DATA, d), { recursive: true });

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
function isTeacher(req) {
  const m = /^Bearer ([a-f0-9]{48})$/.exec(req.headers.authorization || ''); if (!m) return false;
  const exp = tokens.get(m[1]); if (!exp || exp < Date.now()) { tokens.delete(m[1]); return false; } return true;
}
setInterval(() => { const n = Date.now(); for (const [t, e] of tokens) if (e < n) tokens.delete(t); }, 600000).unref();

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

  if (parts[0] === 'ja' && m === 'GET') return isTeacher(req) ? send(res, 200, { ucitel: true }) : err(res, 401, 'Nejsi přihlášen.');
  if (parts[0] === 'stav' && m === 'GET') return send(res, 200, { server: true, verze: 1, ucitelNastaven: hasPassword() });

  if (parts[0] === 'prihlaseni' && m === 'POST') {
    if (!hasPassword()) return err(res, 503, 'Heslo učitele ještě není nastavené (spusť server s parametrem --heslo).');
    if (limited(fails, ip(req), 8, 60000)) return err(res, 429, 'Příliš mnoho pokusů, zkus to za minutu.');
    const b = await readBody(req, 4096);
    if (!checkPassword(b.heslo)) return err(res, 401, 'Špatné heslo.');
    const token = crypto.randomBytes(24).toString('hex'); tokens.set(token, Date.now() + TOKEN_TTL);
    return send(res, 200, { token, platnost: TOKEN_TTL / 1000 });
  }
  if (parts[0] === 'odhlaseni' && m === 'POST') { const t = /^Bearer (.+)$/.exec(req.headers.authorization || ''); if (t) tokens.delete(t[1]); return send(res, 200, { ok: true }); }

  if (parts[0] === 'projekty') {
    const dir = path.join(DATA, 'projekty');
    if (!parts[1] && m === 'GET') {
      const out = []; for (const f of fs.readdirSync(dir)) if (f.endsWith('.json')) { try { out.push(readJson(path.join(dir, f))); } catch { /* poškozený soubor se přeskočí */ } }
      return send(res, 200, out);
    }
    if (parts[1] && !ID.test(parts[1])) return err(res, 400, 'Neplatné ID projektu.');
    const file = parts[1] && path.join(dir, parts[1] + '.json');
    if (parts[1] && m === 'GET') { if (!fs.existsSync(file)) return err(res, 404, 'Projekt neexistuje.'); return send(res, 200, readJson(file)); }
    if (parts[1] && m === 'PUT') {
      if (!teacher()) return;
      const b = await readBody(req, MAX_PROJECT); if (!validProject(b)) return err(res, 400, 'Projekt nemá správnou podobu.');
      b.id = parts[1]; b.updated = Date.now(); writeJson(file, b); return send(res, 200, { ok: true });
    }
    if (parts[1] && m === 'DELETE') { if (!teacher()) return; try { fs.unlinkSync(file); } catch { /* už neexistuje */ } return send(res, 200, { ok: true }); }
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
