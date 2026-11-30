/* Projekty: výběr prací podle kategorií, úložiště v zařízení, učitelský režim, import a export, vzhled.
   Aplikace nemá server. Projekty vytvořené učitelem se ukládají do prohlížeče (IndexedDB) a žákům se posílají souborem,
   odkazem nebo se zveřejní ve složce projekty/ v repozitáři. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('osa:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('osa:' + k, JSON.stringify(v)); } catch { /* ignoruj */ } },
  };
  const rid = () => Math.random().toString(36).slice(2, 8);
  const clean = (v, n) => String(v ?? '').trim().slice(0, n);
  const ATLAS = 'nabozenstvi', MAX_BYTES = 15e6, HEX = /^#[0-9a-f]{6}$/i;
  const PALETTE = ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#dc2626', '#0891b2', '#78716c', '#be185d', '#4b5563', '#ea580c'];
  const ICONS = ['dot', 'book', 'flag', 'globe', 'person', 'bulb', 'gear', 'star', 'sun', 'flame', 'cross', 'crescent', 'wheel', 'lotus'];
  const ICON_NAME = { dot: 'Tečka', book: 'Kniha', flag: 'Vlajka', globe: 'Zeměkoule', person: 'Osoba', bulb: 'Nápad', gear: 'Ozubené kolo', star: 'Hvězda', sun: 'Slunce', flame: 'Plamen', cross: 'Kříž', crescent: 'Půlměsíc', wheel: 'Kolo', lotus: 'Lotos' };
  const DEF_EVCATS = [{ id: 'udalost', name: 'Událost' }, { id: 'osobnost', name: 'Osobnost' }, { id: 'misto', name: 'Místo' }, { id: 'dalsi', name: 'Další' }];
  const TEMPLATES = {
    dejepis: { name: 'Dějepis', from: -500, to: 2030, lanes: ['Česko', 'Evropa', 'Svět'], cats: ['Politika', 'Válka', 'Kultura', 'Věda a technika'] },
    zemepis: { name: 'Zeměpis', from: 1400, to: 2030, lanes: ['Objevy a cesty', 'Státy a hranice', 'Příroda'], cats: ['Objev', 'Událost', 'Osobnost'] },
    literatura: { name: 'Literatura', from: 1700, to: 2030, lanes: ['Česká literatura', 'Světová literatura'], cats: ['Autor', 'Dílo', 'Směr'] },
    vynalezy: { name: 'Dějiny vynálezů', from: 1400, to: 2030, lanes: ['Doprava', 'Komunikace', 'Věda a medicína', 'Domácnost'], cats: ['Vynález', 'Objev', 'Osobnost'] },
    zivotopis: { name: 'Životopis osobnosti', from: 1800, to: 2030, lanes: ['Život', 'Dílo', 'Doba'], cats: ['Událost', 'Dílo', 'Setkání'] },
  };
  const DEF_CATS = ['Náboženství', 'Dějepis', 'Ostatní'];
  let cats = store.get('kategorie', DEF_CATS);
  const projects = new Map();          // id -> { id, name, category, cover, kind: 'builtin' | 'remote' | 'user', rec }
  let atlasData = null, curId = null, teacherCfg = null;
  let SERVER = false, UCTY = false, ACCT = null, token = (() => { try { return sessionStorage.getItem('osa:token') || ''; } catch { return ''; } })();
  async function api(path, opts = {}) {            // rozhraní školního serveru (server/server.js)
    const r = await fetch('api/' + path, { ...opts, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(opts.headers || {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.chyba || 'Chyba serveru (' + r.status + ')'); return j;
  }

  const toast = m => (window.OSA?.toast ? OSA.toast(m) : alert(m));
  const validUrl = u => { try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:'; } catch { return false; } };
  const validImg = u => typeof u === 'string' && (/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(u) || validUrl(u));
  const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'projekt';

  /* ---------- obrázky: zmenšení před uložením ---------- */
  async function resizeImage(file, max = 1000, q = 0.82) {
    if (!file.type.startsWith('image/')) throw new Error('soubor není obrázek');
    if (file.size > 25e6) throw new Error('obrázek je větší než 25 MB');
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('formát obrázku prohlížeč nezná (u HEIC ho nejdřív převeď na JPG)')); i.src = url; });
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
      let out = c.toDataURL('image/jpeg', q);
      while (out.length > 1.5e6 && q > 0.4) { q -= 0.12; out = c.toDataURL('image/jpeg', q); }
      return out;
    } finally { URL.revokeObjectURL(url); }
  }
  OSA.resizeImage = resizeImage;

  /* ---------- úložiště projektů (IndexedDB, záložně localStorage) ---------- */
  const DB = (() => {
    let db = null, fallback = false;
    const ready = new Promise(res => {
      try { const r = indexedDB.open('osa-projekty', 1); r.onupgradeneeded = () => r.result.createObjectStore('projects', { keyPath: 'id' }); r.onsuccess = () => { db = r.result; res(); }; r.onerror = () => { fallback = true; res(); }; }
      catch { fallback = true; res(); }
    });
    const os = m => db.transaction('projects', m).objectStore('projects');
    const rq = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    return {
      async all() { await ready; return fallback ? store.get('projects', []) : rq(os('readonly').getAll()); },
      async put(rec) { await ready; if (fallback) { const a = store.get('projects', []).filter(x => x.id !== rec.id); a.push(rec); store.set('projects', a); return; } return rq(os('readwrite').put(rec)); },
      async del(id) { await ready; if (fallback) { store.set('projects', store.get('projects', []).filter(x => x.id !== id)); return; } return rq(os('readwrite').delete(id)); },
    };
  })();
  const timers = {};
  const accStudent = () => UCTY && ACCT?.role === 'zak';
  const saveRec = rec => {
    if (projects.get(rec.id)?.kind === 'server') return api('projekty/' + rec.id, { method: 'PUT', body: rec });
    if (accStudent() && rec.student) api('prace/' + rec.id, { method: 'PUT', body: rec }).catch(e => toast('Práce se nepodařilo uložit na server: ' + e.message));
    return DB.put(rec);
  };
  function persist(rec) {                    // ukládání s krátkým zpožděním, aby se zápisy slučovaly
    clearTimeout(timers[rec.id]); rec.updated = Date.now();
    timers[rec.id] = setTimeout(() => saveRec(rec).catch(e => toast('Projekt se nepodařilo uložit: ' + (e?.message || e))), 250);
  }
  const flushAll = () => Promise.all(Object.keys(timers).map(id => { const p = projects.get(id); return p?.rec && p.kind !== 'server' ? DB.put(p.rec) : null; }));
  window.addEventListener('pagehide', () => { flushAll(); });

  /* ---------- kontrola a čištění projektu (import, odkaz) ---------- */
  function sanitizeProject(src) {
    const p = src && typeof src === 'object' ? (src.project || src) : null;
    if (!p) throw new Error('soubor není projekt');
    const name = clean(p.name, 60); if (!name) throw new Error('projekt nemá název');
    const used = new Set(), idOf = (v, pre) => { let s = String(v ?? '').replace(/[^\w-]/g, '').slice(0, 24); if (!s) s = pre + rid(); while (used.has(s)) s = pre + rid(); used.add(s); return s; };
    const lanes = (Array.isArray(p.lanes) ? p.lanes : []).filter(l => l && clean(l.name, 30)).slice(0, 20).map(l => ({ id: idOf(l.id, 'u-'), name: clean(l.name, 30), short: clean(l.name, 12), color: HEX.test(l.color) ? l.color.toLowerCase() : PALETTE[0], icon: ICONS.includes(l.icon) ? l.icon : 'dot' }));
    if (!lanes.length) throw new Error('projekt nemá žádnou dráhu');
    const usedC = new Set();
    let categories = (Array.isArray(p.categories) ? p.categories : []).filter(c => c && clean(c.name, 30)).slice(0, 12).map(c => { let s = String(c.id ?? '').replace(/[^\w-]/g, '').slice(0, 24) || 'k' + rid(); while (usedC.has(s)) s = 'k' + rid(); usedC.add(s); return { id: s, name: clean(c.name, 30) }; });
    if (!categories.length) categories = DEF_EVCATS.map(c => ({ ...c }));
    const laneIds = new Set(lanes.map(l => l.id)), catIds = new Set(categories.map(c => c.id)), evIds = new Set();
    const events = (Array.isArray(p.events) ? p.events : []).slice(0, 2000).filter(e => e && laneIds.has(e.r) && Number.isInteger(e.y) && e.y !== 0 && clean(e.t, 80)).map(e => {
      let id = String(e.id ?? '').replace(/[^\w-]/g, '').slice(0, 30) || 'u' + rid(); while (evIds.has(id)) id = 'u' + rid(); evIds.add(id);
      const o = { id, r: e.r, y: e.y, c: catIds.has(e.c) ? e.c : categories[0].id, t: clean(e.t, 80), x: clean(e.x, 800) };
      if (Number.isInteger(e.e) && e.e !== 0 && e.e > e.y) o.e = e.e;
      if (e.ap) o.ap = 1; if (clean(e.d, 4000)) o.d = clean(e.d, 4000);
      if (e.s && validUrl(e.s)) o.s = e.s; if (e.i && validImg(e.i)) o.i = e.i;
      return o;
    });
    const stu = p.student && clean(p.student.name, 60) ? { name: clean(p.student.name, 60), from: clean(p.student.from, 48), submitted: clean(p.student.submitted, 40) } : null;
    const asg = p.assignment && p.assignment.on ? { on: true, text: clean(p.assignment.text, 600) } : null;
    const yr = v => (Number.isInteger(v) && v !== 0 && Math.abs(v) <= 5000 ? v : null);
    const rec = { id: 'p-' + Date.now().toString(36) + rid(), name, category: stu ? 'Odevzdané práce' : clean(p.category, 30) || cats[cats.length - 1], cover: p.cover && validImg(p.cover) ? p.cover : '', from: yr(p.from), to: yr(p.to), lanes, categories, events, created: Date.now(), updated: Date.now() };
    if (stu) rec.student = stu; if (asg) rec.assignment = asg; if (stu && p.sid) rec.sid = String(p.sid).replace(/[^\w~-]/g, '').slice(0, 100);
    if (JSON.stringify(rec).length > MAX_BYTES) throw new Error('projekt je příliš velký (nad 15 MB), zmenši obrázky');
    return rec;
  }

  /* ---------- načtení seznamu projektů ---------- */
  async function loadAll() {
    projects.clear();
    projects.set(ATLAS, { id: ATLAS, name: 'Atlas náboženství', category: 'Náboženství', cover: '', kind: 'builtin', blurb: 'Ukázkový projekt: pět světových náboženství, mapa, kvíz, osobnosti a svátky.' });
    try {
      const idx = await fetch('projekty/index.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null));
      const files = Array.isArray(idx) ? idx : idx?.projects;
      for (const f of (files || []).slice(0, 60)) {
        try {
          const rec = sanitizeProject(await fetch('projekty/' + String(f).replace(/[^\w.\-]/g, ''), { cache: 'no-cache' }).then(r => r.json()));
          rec.id = 'r-' + slug(f); projects.set(rec.id, { id: rec.id, name: rec.name, category: rec.category, cover: rec.cover, kind: 'remote', rec });
        } catch { /* poškozený soubor se přeskočí */ }
      }
    } catch { /* složka projekty/ neexistuje */ }
    if (SERVER) {
      try { for (const rec of await api('projekty')) { if (!rec?.id || !Array.isArray(rec.lanes)) continue; projects.set(rec.id, { id: rec.id, name: rec.name, category: rec.category, cover: rec.cover || '', kind: 'server', rec }); } } catch { /* server nedostupný */ }
    }
    for (const rec of await DB.all()) projects.set(rec.id, { id: rec.id, name: rec.name, category: rec.category, cover: rec.cover, kind: 'user', rec });
  }

  /* ---------- otevření projektu v ose ---------- */
  function toOSA(rec, readonly, editable = false) {
    return {
      id: rec.id, name: rec.name, builtin: false, readonly, editable, assignment: rec.assignment || null, student: rec.student || null, from: rec.from, to: rec.to, filtersKey: 'filters:' + rec.id,
      data: { religions: [], categories: rec.categories, periods: [], events: [] },
      loadCustom: () => ({ religions: rec.lanes, events: rec.events }),
      save: c => { if (readonly) return false; rec.lanes = c.religions; rec.events = c.events; persist(rec); return true; },
    };
  }
  async function openProject(id) {
    const info = projects.get(id); if (!info) { showHome(); return; }
    let op;
    if (info.kind === 'builtin') {
      if (!atlasData) atlasData = await fetch('data/udalosti.json').then(r => r.json());
      op = { id: ATLAS, name: info.name, builtin: true, filtersKey: 'filters', data: atlasData, loadCustom: () => store.get('custom', null), save: c => { localStorage.setItem('osa:custom', JSON.stringify(c)); return true; } };
    } else op = toOSA(info.rec, info.kind === 'remote' || (info.kind === 'server' && !OSA.teacher), info.kind === 'user' && !!info.rec.student);
    curId = id; document.title = info.name + ' · Časové osy';
    $('#home').hidden = true; $('#app').hidden = false; $('#back').hidden = false;
    setTitle(info.name); $('#foot-atlas').hidden = info.kind !== 'builtin'; syncProjBtn();
    renderAsgBar(op);
    OSA.openProject(op);
  }
  function showHome() {
    curId = null; $('#app').hidden = true; $('#home').hidden = false; $('#back').hidden = true; document.title = 'Časové osy';
    setTitle('Časové osy'); $('#foot-atlas').hidden = true; syncProjBtn(); renderHome();
  }
  function setTitle(t) { const h = $('#app-title'); h.innerHTML = `<span class="drop">${esc(t.slice(0, 1))}</span>${esc(t.slice(1))}`; }
  OSA.modal = (...a) => modal(...a);
  OSA.hashFor = (o = {}) => { const a = ['p=' + (curId || ATLAS)]; for (const k of ['t', 'e', 'v', 'r', 'c']) if (o[k]) a.push(k + '=' + o[k]); return '#' + a.join('&'); };
  OSA.showHome = () => { location.hash = '#projekty'; };
  OSA.proj = { list: () => [...projects.values()], current: () => curId, server: () => SERVER, ucty: () => UCTY, count: () => projects.size };

  /* ---------- učitel ---------- */
  // SHA-256: vestavěná funkce prohlížeče (jen https nebo localhost), jinak záložní výpočet, aby heslo fungovalo i na školním serveru bez https
  function sha256js(str) {
    const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
    const bytes = new TextEncoder().encode(str), l = bytes.length, total = (((l + 9 + 63) >> 6) << 6), m = new Uint8Array(total);
    m.set(bytes); m[l] = 0x80; new DataView(m.buffer).setUint32(total - 4, l * 8, false); new DataView(m.buffer).setUint32(total - 8, Math.floor(l / 0x20000000), false);
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), w = new Uint32Array(64), rr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let o = 0; o < total; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = new DataView(m.buffer).getUint32(o + i * 4, false);
      for (let i = 16; i < 64; i++) { const s0 = rr(w[i - 15], 7) ^ rr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rr(w[i - 2], 17) ^ rr(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0; }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25), ch = (e & f) ^ (~e & g), t1 = (h + S1 + ch + K[i] + w[i]) | 0, S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22), mj = (a & b) ^ (a & c) ^ (b & c), t2 = (S0 + mj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    return [...H].map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }
  async function sha(s) {
    if (globalThis.crypto?.subtle) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
    return sha256js(s);
  }
  const localCfg = () => store.get('ucitel', null);
  const activeCfg = () => teacherCfg || localCfg();
  async function checkPw(pw) { const c = activeCfg(); return !!c && (await sha(c.salt + pw)) === c.hash; }
  function setTeacher(on) {
    OSA.teacher = on; document.documentElement.classList.toggle('is-teacher', on);
    try { on ? sessionStorage.setItem('osa:ucitel', '1') : sessionStorage.removeItem('osa:ucitel'); } catch { /* ignoruj */ }
    $('#teacher-bar').hidden = !on; syncProjBtn(); syncAcctUi();
    if (curId && !$('#app').hidden && OSA.project) openProject(curId); else OSA.refresh?.();
    if (!$('#home').hidden) renderHome();
    $('#m-pass').hidden = SERVER; if (on) window.OSA_TUT?.onTeacher();
  }
  function syncAcctUi() {
    $('#m-teacher').textContent = UCTY ? (ACCT ? `👤 ${ACCT.jmeno} · Odhlásit se` : '👤 Přihlásit se / registrace') : (OSA.teacher ? '🔓 Odhlásit učitele' : '🔒 Přihlásit se jako učitel');
    const cl = $('#h-cls'); if (cl) cl.hidden = !(UCTY && OSA.teacher);
  }
  let fails = 0, lockUntil = 0;
  async function serverLogin(pw) { const r = await api('prihlaseni', { method: 'POST', body: { heslo: pw } }); token = r.token; try { sessionStorage.setItem('osa:token', token); } catch { /* ignoruj */ } }
  function teacherFlow() {
    closeMenu();
    if (UCTY) { if (ACCT) logout(); else accountDialog(); return; }
    if (OSA.teacher) { if (SERVER && token) { api('odhlaseni', { method: 'POST' }).catch(() => {}); } token = ''; try { sessionStorage.removeItem('osa:token'); } catch { /* ignoruj */ } setTeacher(false); toast('Odhlášeno z režimu učitele.'); return; }
    if (SERVER) {
      const d = modal({ title: 'Přihlášení učitele', html: '<label class="f"><span>Heslo (nastavil správce serveru)</span><input id="g-pw" type="password" autocomplete="current-password"></label>',
        buttons: [{ label: 'Přihlásit', primary: true, run: async dl => { try { await serverLogin($('#g-pw', dl).value); setTeacher(true); await loadAll(); renderHome(); return true; } catch (e) { return gerr(e.message); } } }, { label: 'Zrušit' }] });
      $('#g-pw', d).addEventListener('keydown', e => { if (e.key === 'Enter') d.querySelector('[data-b="0"]').click(); }); $('#g-pw', d).focus(); return;
    }
    if (!activeCfg()) {
      const d = modal({ title: 'Nastavit heslo učitele', html: '<p>Heslo chrání tvorbu a úpravy projektů. Uloží se jen v tomto prohlížeči (zašifrované). Zapomenuté heslo nejde obnovit.</p><label class="f"><span>Nové heslo (aspoň 6 znaků)</span><input id="g-p1" type="password" autocomplete="new-password"></label><label class="f"><span>Heslo znovu</span><input id="g-p2" type="password" autocomplete="new-password"></label>',
        buttons: [{ label: 'Nastavit a přihlásit', primary: true, run: async dl => {
          const a = $('#g-p1', dl).value, b = $('#g-p2', dl).value;
          if (a.length < 6) return gerr('Heslo musí mít aspoň 6 znaků.'); if (a !== b) return gerr('Hesla se neshodují.');
          const salt = rid() + rid(); store.set('ucitel', { salt, hash: await sha(salt + a) }); setTeacher(true); toast('Heslo je nastavené, jsi přihlášen jako učitel.');
        } }, { label: 'Zrušit' }] });
      $('#g-p1', d).focus(); return;
    }
    const d = modal({ title: 'Přihlášení učitele', html: '<label class="f"><span>Heslo</span><input id="g-pw" type="password" autocomplete="current-password"></label>',
      buttons: [{ label: 'Přihlásit', primary: true, run: async dl => {
        if (Date.now() < lockUntil) return gerr(`Příliš mnoho pokusů, zkus to za ${Math.ceil((lockUntil - Date.now()) / 1000)} s.`);
        if (await checkPw($('#g-pw', dl).value)) { fails = 0; setTeacher(true); return true; }
        if (++fails >= 5) { lockUntil = Date.now() + 30000; fails = 0; } return gerr('Špatné heslo.');
      } }, { label: 'Zrušit' }] });
    $('#g-pw', d).addEventListener('keydown', e => { if (e.key === 'Enter') d.querySelector('[data-b="0"]').click(); }); $('#g-pw', d).focus();
  }
  /* ---------- účty (serverový režim s účty): přihlášení, registrace, 2FA, třídy ---------- */
  function endSession() { token = ''; try { sessionStorage.removeItem('osa:token'); } catch { /* ignoruj */ } }
  async function logout() {
    api('odhlaseni', { method: 'POST' }).catch(() => {}); endSession();
    for (const [id, p] of [...projects]) if (p.kind === 'user' && p.rec?.student) { await DB.del(id); projects.delete(id); }   // lokální kopie na sdíleném počítači nezůstanou
    ACCT = null; setTeacher(false); await loadAll(); showHome(); toast('Odhlášeno.');
  }
  async function afterLogin(r) {
    token = r.token; try { sessionStorage.setItem('osa:token', token); } catch { /* ignoruj */ }
    ACCT = { role: r.role, jmeno: r.jmeno, id: r.id };
    if (r.role === 'zak') await syncStudent();
    setTeacher(r.role === 'ucitel'); await loadAll(); syncAcctUi(); showHome(); toast(`Přihlášen: ${r.jmeno}.`);
  }
  async function syncStudent() {                   // práce žáka se ukládají k jeho účtu na serveru
    try { for (const r of await api('prace')) { const rec = sanitizeProject(r); rec.id = r.id; await DB.put(rec); } } catch { /* offline */ }
  }
  function twoFaDialog(creds, setup) {
    const d = modal({ title: 'Dvoufázové ověření', html: `<p>1. V telefonu otevři <b>Google Authenticator</b> (nebo Microsoft Authenticator, Authy), zvol „Přidat účet“ → „Zadat klíč“.</p>
        <p>2. Jako klíč zadej: <code class="g-key">${esc(setup.secret.replace(/(.{4})/g, '$1 ').trim())}</code> (typ: podle času). <a href="${esc(setup.uri)}">Otevřít v aplikaci</a></p>
        <p>3. Opiš sem 6místný kód, který aplikace ukazuje:</p><label class="f"><span>Kód z aplikace</span><input id="g-kod" type="text" inputmode="numeric" maxlength="7" autocomplete="one-time-code"></label>
        <p class="muted small">Klíč si nikam nepiš ani nesděluj. Při dalších přihlášeních budeš vždy potřebovat heslo i kód z aplikace.</p>`,
      buttons: [{ label: 'Potvrdit a přihlásit', primary: true, run: async dl => { try { await afterLogin(await api('ucet/2fa', { method: 'POST', body: { ...creds, kod: $('#g-kod', dl).value } })); } catch (e) { return gerr(e.message); } } }, { label: 'Zrušit' }] });
    $('#g-kod', d).focus();
  }
  function accountDialog(tab = 0) {
    const f = (id, label, type = 'text', extra = '') => `<label class="f"><span>${label}</span><input id="${id}" type="${type}" ${extra}></label>`;
    const d = modal({ title: 'Účet', html: `<div class="info-tabs"><button type="button" class="btn small" data-t="0">Přihlásit se</button><button type="button" class="btn small" data-t="1">Nový žák</button><button type="button" class="btn small" data-t="2">Nový učitel</button></div>
      <div class="info-pane" data-p="0">${f('a-login', 'Přihlašovací jméno nebo e-mail', 'text', 'autocomplete="username"')}${f('a-pw', 'Heslo', 'password', 'autocomplete="current-password"')}${f('a-kod', 'Kód z ověřovací aplikace (jen učitelé)', 'text', 'inputmode="numeric" maxlength="7" autocomplete="one-time-code"')}</div>
      <div class="info-pane" data-p="1" hidden><p class="muted small">Kód třídy ti dá učitel. Tvoje práce se ukládají k účtu a zůstanou ti na každém zařízení.</p>${f('z-jm', 'Jméno a příjmení')}${f('z-login', 'Přihlašovací jméno', 'text', 'autocomplete="username"')}${f('z-pw', 'Heslo (aspoň 6 znaků)', 'password', 'autocomplete="new-password"')}${f('z-trida', 'Kód třídy', 'text', 'maxlength="12" autocapitalize="characters"')}</div>
      <div class="info-pane" data-p="2" hidden><p class="muted small">Kód pro učitele ti dá správce serveru. Po registraci si nastavíš dvoufázové ověření v Google Authenticatoru.</p>${f('u-jm', 'Jméno a příjmení')}${f('u-login', 'E-mail nebo přihlašovací jméno', 'text', 'autocomplete="username"')}${f('u-pw', 'Heslo (aspoň 8 znaků)', 'password', 'autocomplete="new-password"')}${f('u-kod', 'Kód pro učitele', 'password')}</div>`,
      buttons: [{ label: 'Pokračovat', primary: true, run: async dl => {
        const t = +dl.dataset.tab || 0, v = id => $('#' + id, dl).value;
        try {
          if (t === 0) {
            const body = { login: v('a-login'), heslo: v('a-pw'), kod: v('a-kod') }, r = await api('ucet/prihlaseni', { method: 'POST', body });
            if (r.krok === '2fa') { dl.close(); twoFaDialog({ login: body.login, heslo: body.heslo }, r); return false; }
            await afterLogin(r);
          } else if (t === 1) await afterLogin(await api('ucet/registrace', { method: 'POST', body: { role: 'zak', jmeno: v('z-jm'), login: v('z-login'), heslo: v('z-pw'), trida: v('z-trida') } }));
          else { const body = { role: 'ucitel', jmeno: v('u-jm'), login: v('u-login'), heslo: v('u-pw'), kod: v('u-kod') }, r = await api('ucet/registrace', { method: 'POST', body }); dl.close(); twoFaDialog({ login: body.login, heslo: body.heslo }, r); return false; }
        } catch (e) { return gerr(e.message); }
      } }, { label: 'Zrušit' }] });
    const tabs = d.querySelector('.info-tabs'), show = i => { d.dataset.tab = i; tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.t === i))); d.querySelectorAll('[data-p]').forEach(p => { p.hidden = +p.dataset.p !== i; }); };
    tabs.addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) show(+b.dataset.t); }); show(tab);
    d.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') d.querySelector('[data-b="0"]').click(); });
  }
  async function classesDialog() {
    let list = []; try { list = await api('tridy'); } catch (e) { toast(e.message); return; }
    const draw = d => { $('#g-cls', d).innerHTML = list.length ? `<div class="tbl">${list.map(t => `<div class="tr"><span><b>${esc(t.name)}</b><small>${t.zaku} žáků</small></span><span class="g-code">${esc(t.code)}</span><button type="button" class="btn small danger" data-rm="${esc(t.id)}">✕</button></div>`).join('')}</div>` : '<p class="muted">Zatím nemáš žádnou třídu.</p>'; };
    const d = modal({ title: 'Třídy a kódy', wide: true, html: `<p class="muted small">Žáci se při registraci zadají kód své třídy a pak vidí tvoje projekty a mohou ti odevzdávat práce.</p><div id="g-cls"></div><div class="sub-top"><input id="g-cn" type="text" maxlength="40" placeholder="Název třídy, např. 8.A"><button id="g-ca" class="btn small primary" type="button">Přidat třídu</button></div>`, buttons: [{ label: 'Zavřít', primary: true }] });
    draw(d); const g = $('.gen-body', d);
    g.addEventListener('click', async e => {
      try {
        if (e.target.closest('#g-ca')) { const n = $('#g-cn', d).value.trim(); if (!n) return; list.push({ ...(await api('tridy', { method: 'POST', body: { name: n } })), zaku: 0 }); $('#g-cn', d).value = ''; draw(d); }
        const r = e.target.closest('[data-rm]'); if (r && confirm('Smazat třídu? Žákům s tímto kódem se už nepůjde registrovat.')) { await api('tridy/' + r.dataset.rm, { method: 'DELETE' }); list = list.filter(t => t.id !== r.dataset.rm); draw(d); }
      } catch (err) { gerr(err.message); }
    });
  }
  function passwordDialog() {      // změna hesla a vytvoření hesla pro všechna zařízení třídy
    closeMenu();
    if (SERVER) { modal({ title: 'Heslo učitele', html: '<p>Heslo spravuje správce serveru. Změní se příkazem <code>node server/server.js --heslo "nové-heslo"</code> a restartem služby.</p>', buttons: [{ label: 'Zavřít', primary: true }] }); return; }
    modal({ title: 'Heslo učitele', wide: true, html: `<p>Nové heslo se uloží do tohoto prohlížeče.</p>
      <label class="f"><span>Nové heslo (aspoň 6 znaků)</span><input id="g-n1" type="password" autocomplete="new-password"></label>
      <p class="muted small">Chceš, aby heslo platilo na všech zařízeních třídy a žáci si nemohli nastavit vlastní? Zadej heslo výše a klepni na „Připravit soubor pro třídu“. Zobrazí se obsah souboru <code>data/ucitel.json</code>, který vložíš do repozitáře.</p>
      <pre id="g-cfg" class="g-pre" hidden></pre>`,
      buttons: [{ label: 'Uložit heslo', primary: true, run: async dl => { const a = $('#g-n1', dl).value; if (a.length < 6) return gerr('Heslo musí mít aspoň 6 znaků.'); const salt = rid() + rid(); store.set('ucitel', { salt, hash: await sha(salt + a) }); toast('Heslo je změněné.'); } },
        { label: 'Připravit soubor pro třídu', run: async dl => { const a = $('#g-n1', dl).value; if (a.length < 6) return gerr('Heslo musí mít aspoň 6 znaků.'); const salt = rid() + rid(), hash = await sha(salt + a), pre = $('#g-cfg', dl); pre.hidden = false; pre.textContent = JSON.stringify({ salt, hash }, null, 1); toast('Zkopíruj text do souboru data/ucitel.json v repozitáři.'); return false; } },
        { label: 'Zavřít' }] });
  }

  /* ---------- menu, vzhled ---------- */
  const menu = $('#app-menu'), menuBtn = $('#menu-btn');
  function syncProjBtn() {
    const k = projects.get(curId), ok = !!k && (k.kind === 'user' || k.kind === 'server') && (OSA.teacher || (k.kind === 'user' && !!k.rec?.student));
    ['#m-proj', '#m-proj2'].forEach(s => { const b = $(s); if (b) b.hidden = !ok; });
  }
  function closeMenu() { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); }
  menuBtn.addEventListener('click', e => { e.stopPropagation(); menu.hidden = !menu.hidden; menuBtn.setAttribute('aria-expanded', String(!menu.hidden)); });
  document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target)) closeMenu(); });
  function syncSkin() { const s = document.documentElement.dataset.skin === 'modern' ? 'modern' : 'pergamen'; menu.querySelectorAll('[data-skin]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.skin === s))); }
  menu.querySelectorAll('[data-skin]').forEach(b => b.addEventListener('click', () => {
    const s = b.dataset.skin;
    if (OSA.setSkin) OSA.setSkin(s); else { document.documentElement.dataset.skin = s; store.set('skin', s); }
    syncSkin();
  }));
  $('#m-teacher').addEventListener('click', teacherFlow); $('#t-off').addEventListener('click', teacherFlow);
  const projSettings = () => { closeMenu(); if (curId) settingsDialog(curId); };
  $('#m-proj').addEventListener('click', projSettings); $('#m-proj2').addEventListener('click', projSettings);
  $('#m-info').addEventListener('click', () => { closeMenu(); window.OSA_TUT?.info(); });
  $('#m-tut-zak').addEventListener('click', () => { closeMenu(); window.OSA_TUT?.start('zak'); }); $('#m-tut-uc').addEventListener('click', () => { closeMenu(); window.OSA_TUT?.start('ucitel'); });
  $('#m-pass').addEventListener('click', passwordDialog); $('#m-help').addEventListener('click', () => { closeMenu(); helpDialog(); });
  $('#back').addEventListener('click', () => OSA.showHome());

  /* ---------- okna ---------- */
  function gerr(msg) { const e = $('#g-err'); e.textContent = msg; e.hidden = !msg; return false; }
  function modal({ title, html, buttons = [], wide = false }) {
    const d = $('#dlg-gen'); d.className = 'dlg dlg-gen' + (wide ? ' wide' : '');
    d.innerHTML = `<div class="gen"><h2>${esc(title)}</h2><div class="gen-body">${html}</div><p class="f-err" id="g-err" hidden role="alert"></p>
      <div class="acts gen-acts">${buttons.map((b, i) => `<button type="button" class="btn${b.primary ? ' primary' : ''}${b.danger ? ' danger' : ''}" data-b="${i}">${esc(b.label)}</button>`).join('')}</div></div>`;
    d.querySelector('.gen-acts').addEventListener('click', async e => {
      const b = e.target.closest('[data-b]'); if (!b) return; const def = buttons[+b.dataset.b];
      b.disabled = true; let r = true; try { r = def.run ? await def.run(d) : true; } catch (err) { r = gerr(err.message || String(err)); } b.disabled = false;
      if (r !== false) d.close();
    });
    d.onclick = e => { if (e.target === d) d.close(); };
    d.showModal(); return d;
  }
  function helpDialog() {
    modal({ title: 'Návod pro učitele', wide: true, html: `<ol class="help-list">
      <li><b>Přihlášení.</b> V nabídce ⚙ klepni na zámek a nastav heslo. Bez přihlášení se projekty jen prohlížejí.</li>
      <li><b>Nový projekt.</b> Na úvodní obrazovce „＋ Nový projekt“: vyber kategorii (Náboženství, Dějepis…), název, rozsah let a šablonu (prázdná osa nebo kopie existujícího projektu).</li>
      <li><b>Nastavení projektu</b> (⋮ u dlaždice): název, kategorie, náhledový obrázek, dráhy (třeba země, osobnosti, vynálezy) a druhy událostí.</li>
      <li><b>Události.</b> V projektu „＋ Událost“ nebo dvojklik do dráhy. K události lze nahrát obrázek, zdroj a popis.</li>
      <li><b>Žákům projekt dáš</b> přes ⋮ → Sdílet: soubor (vše včetně obrázků), odkaz (jen text) nebo zveřejnění pro celou třídu: soubor vložíš do složky <code>projekty/</code> v repozitáři a jeho jméno přidáš do <code>projekty/index.json</code>. Žáci pak projekt vidí hned a jen ke čtení.</li>
      <li><b>Kde jsou data.</b> Tvoje projekty jsou jen v tomto prohlížeči. Exportuj je jako zálohu. Smazání dat stránky je smaže.</li>
      <li><b>Heslo.</b> Bez serveru jde o ochranu před omylem, ne před zkušeným žákem. Aby heslo platilo na všech zařízeních, použij „Změnit nebo sdílet heslo“ a vlož soubor <code>data/ucitel.json</code> do repozitáře.</li></ol>`, buttons: [{ label: 'Rozumím', primary: true }] });
  }

  /* ---------- úvodní obrazovka ---------- */
  const tileBg = name => { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360; return `linear-gradient(135deg, hsl(${h} 45% 55%), hsl(${(h + 40) % 360} 50% 38%))`; };
  function renderHome() {
    const list = [...projects.values()], all = [...cats]; list.forEach(p => { if (!all.includes(p.category)) all.push(p.category); });
    const teacher = OSA.teacher;
    const tile = p => {
      const n = p.rec ? `${p.rec.events.length} událostí · ${p.rec.lanes.length} drah` : (p.blurb || '');
      const cover = p.cover ? `background-image:url("${esc(p.cover)}")` : `background-image:${tileBg(p.name)}`;
      return `<article class="tile"><button type="button" class="tile-main" data-open="${esc(p.id)}"><span class="tile-cover" style="${cover}">${p.cover ? '' : `<b>${esc(p.name.slice(0, 1))}</b>`}</span><span class="tile-name">${esc(p.name)}</span><span class="tile-meta">${esc(n)}${p.kind === 'remote' || (p.kind === 'server' && !teacher) ? ' · od učitele' : ''}${p.rec?.student ? ' · ' + esc(p.rec.student.name) : ''}</span></button>${p.kind !== 'builtin' || teacher ? `<button type="button" class="tile-menu" data-menu="${esc(p.id)}" aria-label="Nabídka projektu ${esc(p.name)}">⋮</button>` : ''}</article>`;
    };
    $('#home').innerHTML = `<div class="home-bar"><h2>Moje práce</h2><div class="home-acts"><button id="h-new" class="btn primary small teacher-only" type="button">＋ Nový projekt</button>
        <div class="dd-wrap"><button id="h-more" class="btn small dd-btn" type="button" aria-haspopup="true" aria-expanded="false">Více ▾</button>
          <div id="h-menu" class="dd-menu right" hidden role="menu">
            <button id="h-imp" type="button" role="menuitem">📥 Importovat projekt</button>
            <button id="h-cats" class="teacher-only" type="button" role="menuitem">🗂 Kategorie</button>
            <button id="h-cls" class="teacher-only" type="button" role="menuitem" ${UCTY && OSA.teacher ? '' : 'hidden'}>👥 Třídy a kódy</button>
            <button id="h-sub" class="teacher-only" type="button" role="menuitem">📤 Odevzdané práce</button>
            <button id="h-res" class="teacher-only" type="button" role="menuitem">📊 Výsledky kvízu</button>
            <div class="dd-sep"></div>
            <button id="h-info" type="button" role="menuitem">ℹ Info a nápověda</button>
            <button id="h-tut" type="button" role="menuitem">▶ Tutoriál</button>
          </div></div>
        <input id="h-file" type="file" accept=".json,application/json" multiple hidden></div></div>
      ${all.map(c => { const ps = list.filter(p => p.category === c); if (!ps.length && !teacher) return ''; return `<section class="home-cat"><h3>${esc(c)}</h3><div class="tiles">${ps.map(tile).join('') || '<p class="muted small">Zatím žádný projekt.</p>'}</div></section>`; }).join('')}
      <p class="muted small home-note">${UCTY ? (ACCT ? `Přihlášen: ${esc(ACCT.jmeno)}. Tvoje práce se ukládají k účtu na školním serveru.` : 'Přihlas se v nabídce ⚙ (👤), aby se ti práce ukládaly k účtu a mohl(a) jsi odevzdávat.') : SERVER ? 'Projekty učitele jsou uložené na školním serveru a žáci je vidí hned.' : 'Projekty vytvořené učitelem jsou uložené v jeho zařízení. Žákům je pošle souborem, odkazem nebo je zveřejní pro celou třídu.'}</p>`;
    OSA.dropdown($('#h-more'), $('#h-menu'));
  }
  $('#home').addEventListener('click', e => {
    const o = e.target.closest('[data-open]'), m = e.target.closest('[data-menu]');
    if (o) location.hash = '#p=' + o.dataset.open;
    else if (m) tileMenu(m.dataset.menu);
    else if (e.target.closest('#h-new')) newProjectDialog();
    else if (e.target.closest('#h-cats')) categoriesDialog();
    else if (e.target.closest('#h-cls')) classesDialog();
    else if (e.target.closest('#h-sub')) submissionsDialog();
    else if (e.target.closest('#h-res')) resultsDialog();
    else if (e.target.closest('#h-info')) window.OSA_TUT?.info();
    else if (e.target.closest('#h-tut')) window.OSA_TUT?.start('zak');
    else if (e.target.closest('#h-imp')) $('#h-file').click();
  });
  $('#home').addEventListener('change', async e => {
    if (e.target.id !== 'h-file') return; const fs = [...e.target.files]; e.target.value = ''; if (!fs.length) return;
    if (fs.length === 1) { try { const rec = sanitizeProject(JSON.parse(await fs[0].text())); await addUser(rec); toast(`Projekt „${rec.name}“ je přidaný.`); } catch (err) { toast('Import se nezdařil: ' + err.message); } } else await importFiles(fs);
  });
  async function addUser(rec) {
    const kind = SERVER && OSA.teacher && !rec.student ? 'server' : 'user';
    if (kind === 'server') await api('projekty/' + rec.id, { method: 'PUT', body: rec }); else { await DB.put(rec); if (accStudent() && rec.student) await api('prace/' + rec.id, { method: 'PUT', body: rec }).catch(() => {}); }
    projects.set(rec.id, { id: rec.id, name: rec.name, category: rec.category, cover: rec.cover, kind, rec }); if (!cats.includes(rec.category)) { cats.push(rec.category); store.set('kategorie', cats); } renderHome(); }

  function tileMenu(id) {
    const p = projects.get(id); if (!p) return; const t = OSA.teacher, own = !!p.rec?.student && p.kind === 'user', editable = (p.kind === 'user' || p.kind === 'server') && (t || own);
    const items = [];
    if (editable) items.push(['edit', '⚙ Nastavení projektu']);
    if (t) items.push(['dup', p.kind === 'user' || p.kind === 'server' ? '⧉ Duplikovat' : '⧉ Vytvořit upravitelnou kopii']);
    if (p.kind !== 'builtin') items.push(['share', '⇪ Sdílet nebo exportovat']);
    if (p.kind === 'user' || (p.kind === 'server' && t)) items.push(['del', t ? '🗑 Smazat projekt' : '🗑 Odebrat z tohoto zařízení']);
    const d = modal({ title: p.name, html: `<div class="menu-list">${items.map(([k, l]) => `<button type="button" class="btn block" data-act="${k}">${esc(l)}</button>`).join('') || '<p class="muted">Pro tento projekt tu není žádná akce.</p>'}</div>`, buttons: [{ label: 'Zavřít' }] });
    d.querySelector('.menu-list').addEventListener('click', ev => {
      const b = ev.target.closest('[data-act]'); if (!b) return; d.close();
      ({ edit: () => settingsDialog(id), dup: () => duplicate(id), share: () => shareDialog(id), del: () => removeProject(id) })[b.dataset.act]();
    });
  }
  async function removeProject(id) {
    const p = projects.get(id); if (!p || (p.kind !== 'user' && p.kind !== 'server')) return;
    modal({ title: 'Smazat projekt?', html: `<p>Projekt „${esc(p.name)}“ a všechny jeho události se smažou z tohoto zařízení. Nejdřív ho případně exportuj.</p>`, buttons: [{ label: 'Smazat', danger: true, run: async () => { if (p.kind === 'server') await api('projekty/' + id, { method: 'DELETE' }); else { await DB.del(id); if (accStudent() && p.rec?.student) api('prace/' + id, { method: 'DELETE' }).catch(() => {}); } projects.delete(id); localStorage.removeItem('osa:filters:' + id); renderHome(); } }, { label: 'Zrušit' }] });
  }
  async function duplicate(id) {
    const p = projects.get(id); if (!p) return; let src;
    if (p.kind === 'builtin') { if (!atlasData) atlasData = await fetch('data/udalosti.json').then(r => r.json()); const c = store.get('custom', null) || {}; src = { name: 'Kopie: ' + p.name, category: p.category, lanes: [...atlasData.religions, ...(c.religions || [])], categories: atlasData.categories, events: [...atlasData.events, ...(c.events || [])], from: -2800, to: 2040 }; }
    else src = { ...p.rec, name: 'Kopie: ' + p.name };
    try { const rec = sanitizeProject(JSON.parse(JSON.stringify(src))); await addUser(rec); toast('Kopie je v kategorii „' + rec.category + '“.'); } catch (err) { toast('Kopii se nepodařilo vytvořit: ' + err.message); }
  }

  /* ---------- nový projekt ---------- */
  function yearVal(s) { const v = String(s).trim(); if (!v) return null; const n = Number(v); return Number.isInteger(n) && n !== 0 && Math.abs(n) <= 5000 ? n : NaN; }
  function newProjectDialog() {
    const catOpts = [...cats].map(c => `<option>${esc(c)}</option>`).join('');
    const tpl = [...projects.values()].filter(p => p.kind !== 'builtin').map(p => `<option value="${esc(p.id)}">Kopie: ${esc(p.name)}</option>`).join('');
    const d = modal({ title: 'Nový projekt', html: `<label class="f"><span>Název</span><input id="g-name" type="text" maxlength="60" placeholder="např. Dějiny 20. století"></label>
      <label class="f"><span>Kategorie</span><select id="g-cat">${catOpts}</select></label>
      <label class="f"><span>Šablona</span><select id="g-tpl"><option value="empty">Prázdná osa</option><optgroup label="Šablony předmětů (prázdné)">${Object.entries(TEMPLATES).map(([k, t]) => `<option value="tpl:${k}">${t.name}</option>`).join('')}</optgroup><optgroup label="Kopie"><option value="${ATLAS}">Kopie Atlasu náboženství (se všemi událostmi)</option>${tpl}</optgroup></select></label>
      <div class="f-row"><label class="f"><span>Osa od roku</span><input id="g-from" type="number" step="1" placeholder="1900"></label><label class="f"><span>do roku</span><input id="g-to" type="number" step="1" placeholder="2030"></label></div>
      <p class="muted small">Roky před naším letopočtem zadej záporně (−500 je 500 př. n. l.). Prázdné políčko se doplní podle událostí.</p>`,
      buttons: [{ label: 'Vytvořit', primary: true, run: async dl => {
        const name = clean($('#g-name', dl).value, 60); if (!name) return gerr('Vyplň název projektu.');
        const from = yearVal($('#g-from', dl).value), to = yearVal($('#g-to', dl).value); if (Number.isNaN(from) || Number.isNaN(to)) return gerr('Roky zadej jako celá čísla bez nuly.');
        if (from != null && to != null && to <= from) return gerr('Konec osy musí být později než začátek.');
        const category = $('#g-cat', dl).value, t = $('#g-tpl', dl).value; let rec;
        if (t.startsWith('tpl:')) { const T = TEMPLATES[t.slice(4)]; rec = { name, category, cover: '', from: from ?? T.from, to: to ?? T.to, lanes: T.lanes.map((n, i) => ({ id: 'u-' + rid(), name: n, short: n, color: PALETTE[i % PALETTE.length], icon: ICONS[(i + 1) % 8] })), categories: T.cats.map(n => ({ id: 'k' + rid(), name: n })), events: [] }; }
        else if (t === 'empty') rec = { name, category, cover: '', from: from ?? 1900, to: to ?? 2030, lanes: [{ id: 'u-' + rid(), name: 'Dráha 1', short: 'Dráha 1', color: PALETTE[0], icon: 'dot' }], categories: DEF_EVCATS.map(c => ({ ...c })), events: [] };
        else {
          let src; if (t === ATLAS) { if (!atlasData) atlasData = await fetch('data/udalosti.json').then(r => r.json()); const c = store.get('custom', null) || {}; src = { lanes: [...atlasData.religions, ...(c.religions || [])], categories: atlasData.categories, events: [...atlasData.events, ...(c.events || [])] }; } else src = projects.get(t).rec;
          rec = { ...JSON.parse(JSON.stringify(src)), name, category, cover: '', from: from ?? src.from ?? -2800, to: to ?? src.to ?? 2040 };
        }
        const clean2 = sanitizeProject(rec); await addUser(clean2); setTimeout(() => settingsDialog(clean2.id), 50); toast('Projekt je vytvořený. Dolaď nastavení a přidej události.');
      } }, { label: 'Zrušit' }] });
    $('#g-name', d).focus();
  }

  /* ---------- nastavení projektu ---------- */
  function settingsDialog(id) {
    const p = projects.get(id); if (!p || (p.kind !== 'user' && p.kind !== 'server')) return; const rec = p.rec, own = !!rec.student;
    const lanes = rec.lanes.map(l => ({ ...l, orig: l.id })), evcats = rec.categories.map(c => ({ ...c, orig: c.id })); let cover = rec.cover;
    const iconOpts = cur => ICONS.map(i => `<option value="${i}" ${i === cur ? 'selected' : ''}>${ICON_NAME[i]}</option>`).join('');
    const draw = d => {
      $('#g-lanes', d).innerHTML = lanes.map((l, i) => `<div class="ed-row"><input type="color" value="${l.color}" data-li="${i}" data-k="color" aria-label="Barva"><select data-li="${i}" data-k="icon" aria-label="Ikona">${iconOpts(l.icon)}</select><input type="text" value="${esc(l.name)}" maxlength="30" data-li="${i}" data-k="name" aria-label="Název dráhy"><button type="button" class="icon-x" data-ldel="${i}" aria-label="Odebrat dráhu">✕</button></div>`).join('');
      $('#g-evc', d).innerHTML = evcats.map((c, i) => `<div class="ed-row"><input type="text" value="${esc(c.name)}" maxlength="30" data-ci="${i}" aria-label="Název druhu"><button type="button" class="icon-x" data-cdel="${i}" aria-label="Odebrat druh">✕</button></div>`).join('');
      const pv = $('#g-cover-prev', d); pv.hidden = !cover; pv.querySelector('img').src = cover || '';
    };
    const d = modal({ title: 'Nastavení projektu', wide: true, html: `<label class="f"><span>Název</span><input id="g-name" type="text" maxlength="60" value="${esc(rec.name)}"></label>
      ${own ? '' : `<label class="f"><span>Kategorie</span><select id="g-cat">${cats.map(c => `<option ${c === rec.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`}
      <div class="f-row"><label class="f"><span>Osa od roku</span><input id="g-from" type="number" step="1" value="${rec.from ?? ''}"></label><label class="f"><span>do roku</span><input id="g-to" type="number" step="1" value="${rec.to ?? ''}"></label></div>
      <div class="f"><span>Náhledový obrázek (na dlaždici)</span><div class="img-row"><label class="btn small filebtn">Nahrát obrázek<input id="g-cover" type="file" accept="image/*" hidden></label></div>
        <div id="g-cover-prev" class="f-prev" hidden><img alt="Náhled projektu"><button id="g-cover-x" class="btn small" type="button">Odebrat</button></div></div>
      ${own ? '' : `<div class="f"><label class="check"><input type="checkbox" id="g-asg" ${rec.assignment?.on ? 'checked' : ''}><span>Úkol: žáci si z projektu mohou vytvořit vlastní osu a odevzdat ji</span></label><textarea id="g-asgt" rows="3" maxlength="600" placeholder="Zadání pro žáky (např. Doplň dalších pět událostí a ke každé obrázek)">${esc(rec.assignment?.text || '')}</textarea></div>`}
      <h3 class="g-h">Dráhy</h3><div id="g-lanes"></div><button id="g-ladd" class="btn small" type="button">＋ Přidat dráhu</button>
      <h3 class="g-h">Druhy událostí</h3><div id="g-evc"></div><button id="g-cadd" class="btn small" type="button">＋ Přidat druh</button>`,
      buttons: [{ label: 'Uložit', primary: true, run: async dl => {
        const name = clean($('#g-name', dl).value, 60); if (!name) return gerr('Vyplň název.');
        const from = yearVal($('#g-from', dl).value), to = yearVal($('#g-to', dl).value); if (Number.isNaN(from) || Number.isNaN(to)) return gerr('Roky zadej jako celá čísla bez nuly.');
        if (from != null && to != null && to <= from) return gerr('Konec osy musí být později než začátek.');
        const L = lanes.filter(l => clean(l.name, 30)), C = evcats.filter(c => clean(c.name, 30)); if (!L.length) return gerr('Potřebuješ aspoň jednu dráhu.'); if (!C.length) return gerr('Potřebuješ aspoň jeden druh události.');
        const keepL = new Set(L.map(l => l.orig).filter(Boolean)), lost = rec.events.filter(e => !keepL.has(e.r)).length;
        if (lost && !confirm(`Odebrané dráhy mají ${lost} událostí. Smažou se. Pokračovat?`)) return false;
        rec.name = name; rec.category = own ? rec.category : $('#g-cat', dl).value; rec.from = from; rec.to = to; rec.cover = cover;
        if (!own) { if ($('#g-asg', dl)?.checked) rec.assignment = { on: true, text: clean($('#g-asgt', dl).value, 600) }; else delete rec.assignment; }
        rec.lanes = L.map(l => ({ id: l.orig || 'u-' + rid(), name: clean(l.name, 30), short: clean(l.name, 12), color: l.color, icon: l.icon }));
        const idMap = new Map(); L.forEach((l, i) => idMap.set(l.orig, rec.lanes[i].id));
        rec.events = rec.events.filter(e => keepL.has(e.r));
        rec.categories = C.map(c => ({ id: c.orig || 'k' + rid(), name: clean(c.name, 30) })); const cIds = new Set(rec.categories.map(c => c.id));
        rec.events.forEach(e => { if (!cIds.has(e.c)) e.c = rec.categories[0].id; });
        await saveRec(rec); Object.assign(p, { name, category: rec.category, cover });
        if (!cats.includes(rec.category)) { cats.push(rec.category); store.set('kategorie', cats); }
        if (curId === id) openProject(id); else renderHome();
        toast('Nastavení je uložené.');
      } }, { label: 'Zrušit' }] });
    draw(d);
    const body = d.querySelector('.gen-body');
    body.addEventListener('input', e => { const t = e.target; if (t.dataset.li != null) lanes[+t.dataset.li][t.dataset.k] = t.value; else if (t.dataset.ci != null) evcats[+t.dataset.ci].name = t.value; });
    body.addEventListener('change', e => { const t = e.target; if (t.dataset.li != null && t.dataset.k === 'icon') lanes[+t.dataset.li].icon = t.value; });
    body.addEventListener('click', e => {
      const t = e.target;
      if (t.id === 'g-ladd') { if (lanes.length >= 20) return gerr('Nejvýše 20 drah.'); lanes.push({ id: '', orig: '', name: 'Nová dráha', color: PALETTE[lanes.length % PALETTE.length], icon: 'dot' }); draw(d); }
      else if (t.id === 'g-cadd') { if (evcats.length >= 12) return gerr('Nejvýše 12 druhů.'); evcats.push({ id: '', orig: '', name: 'Nový druh' }); draw(d); }
      else if (t.dataset.ldel != null) { if (lanes.length > 1) { lanes.splice(+t.dataset.ldel, 1); draw(d); } else gerr('Musí zůstat aspoň jedna dráha.'); }
      else if (t.dataset.cdel != null) { if (evcats.length > 1) { evcats.splice(+t.dataset.cdel, 1); draw(d); } else gerr('Musí zůstat aspoň jeden druh.'); }
      else if (t.id === 'g-cover-x') { cover = ''; draw(d); }
    });
    $('#g-cover', d).addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { cover = await resizeImage(f, 600, 0.8); draw(d); } catch (err) { gerr('Obrázek se nepodařilo načíst: ' + err.message); } });
  }

  /* ---------- kategorie ---------- */
  function categoriesDialog() {
    const rows = cats.map(c => ({ name: c, orig: c }));
    const d = modal({ title: 'Kategorie projektů', html: '<p class="muted small">Kategorie dělí projekty na úvodní obrazovce. Přejmenování změní kategorii i u projektů. Smazaná kategorie přesune projekty do první.</p><div id="g-rows"></div><button id="g-radd" class="btn small" type="button">＋ Přidat kategorii</button>',
      buttons: [{ label: 'Uložit', primary: true, run: async () => {
        const R = rows.filter(r => clean(r.name, 30)); if (!R.length) return gerr('Potřebuješ aspoň jednu kategorii.');
        const names = R.map(r => clean(r.name, 30)); if (new Set(names).size !== names.length) return gerr('Názvy kategorií se nesmí opakovat.');
        const map = new Map(R.map((r, i) => [r.orig, names[i]]));
        for (const p of projects.values()) { if ((p.kind !== 'user' && p.kind !== 'server') || !map.size || ![...map.keys()].includes(p.category) && !rows.some(r => r.orig === p.category) && !cats.includes(p.category)) continue; if (!cats.includes(p.category)) continue; const n = map.get(p.category) ?? names[0]; if (n !== p.category) { p.category = n; p.rec.category = n; await saveRec(p.rec); } }
        cats = names; store.set('kategorie', cats); renderHome();
      } }, { label: 'Zrušit' }] });
    const draw = () => { $('#g-rows', d).innerHTML = rows.map((r, i) => `<div class="ed-row"><input type="text" value="${esc(r.name)}" maxlength="30" data-ri="${i}" aria-label="Název kategorie"><button type="button" class="icon-x" data-rdel="${i}" aria-label="Odebrat">✕</button></div>`).join(''); };
    draw();
    d.addEventListener('input', e => { if (e.target.dataset.ri != null) rows[+e.target.dataset.ri].name = e.target.value; });
    d.addEventListener('click', e => { const t = e.target; if (t.id === 'g-radd') { rows.push({ name: 'Nová kategorie', orig: '' }); draw(); } else if (t.dataset.rdel != null) { if (rows.length > 1) { rows.splice(+t.dataset.rdel, 1); draw(); } } });
  }

  /* ---------- export, odkaz, sdílení ---------- */
  function download(name, text, type = 'application/json') {
    const u = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 3000);
  }
  const exportText = rec => JSON.stringify({ format: 'osa-projekt', version: 1, exported: new Date().toISOString(), project: rec });
  const b64u = bytes => { let s = ''; bytes.forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64u = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  async function encodeLink(rec) {
    const slim = JSON.parse(JSON.stringify(rec)); slim.cover = ''; slim.events.forEach(e => { if (e.i && e.i.startsWith('data:')) delete e.i; });
    const bytes = new TextEncoder().encode(JSON.stringify(slim));
    if (typeof CompressionStream === 'function') { const cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip')); return 'g' + b64u(new Uint8Array(await new Response(cs).arrayBuffer())); }
    return 'r' + b64u(bytes);
  }
  async function decodeLink(code) {
    let bytes = unb64u(code.slice(1));
    if (code[0] === 'g') { if (typeof DecompressionStream !== 'function') throw new Error('prohlížeč neumí rozbalit odkaz, požádej o soubor'); bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  async function shareDialog(id) {
    const p = projects.get(id); if (!p?.rec) return; const rec = p.rec, link = location.origin + location.pathname + '#import=' + await encodeLink(rec);
    const imgs = rec.events.filter(e => e.i && e.i.startsWith('data:')).length + (rec.cover ? 1 : 0), size = JSON.stringify(rec).length;
    const d = modal({ title: 'Sdílet projekt', wide: true, html: `<p><b>${esc(rec.name)}</b>: ${rec.events.length} událostí, ${imgs} obrázků, asi ${(size / 1048576).toFixed(1)} MB.</p>
      <h3 class="g-h">1. Soubor (doporučené)</h3><p class="muted small">Obsahuje všechno včetně obrázků. Pošli ho žákům (e-mail, Teams, Bakaláři). Žák ho v aplikaci otevře tlačítkem „Importovat“.</p><button id="g-file" class="btn primary small" type="button">⬇ Stáhnout soubor projektu</button>
      <h3 class="g-h">2. Odkaz (jen text)</h3><p class="muted small">Délka odkazu je ${link.length} znaků${link.length > 8000 ? ', je dlouhý, raději použij soubor' : ''}. Obrázky se do odkazu nevejdou.</p><button id="g-link" class="btn small" type="button">🔗 Zkopírovat odkaz</button>
      <h3 class="g-h">3. Pro celou třídu</h3><p class="muted small">Soubor z bodu 1 vlož do složky <code>projekty/</code> v repozitáři a do souboru <code>projekty/index.json</code> přidej jeho jméno, například <code>{ "projects": ["${esc(slug(rec.name))}.osa.json"] }</code>. Po nasazení stránky ho uvidí všichni žáci jen ke čtení.</p>`,
      buttons: [{ label: 'Zavřít', primary: true }] });
    $('#g-file', d).onclick = () => download(slug(rec.name) + '.osa.json', exportText(rec));
    $('#g-link', d).onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Odkaz je zkopírovaný.'); } catch { toast('Odkaz se nepodařilo zkopírovat.'); } };
  }
  async function importFromLink(code) {
    history.replaceState(null, '', location.pathname + location.search + '#projekty');
    try {
      const rec = sanitizeProject(await decodeLink(code));
      modal({ title: 'Přidat projekt?', html: `<p>Odkaz obsahuje projekt <b>${esc(rec.name)}</b> (${rec.events.length} událostí). Přidá se do tohoto zařízení.</p>`, buttons: [{ label: 'Přidat a otevřít', primary: true, run: async () => { await addUser(rec); location.hash = '#p=' + rec.id; } }, { label: 'Zrušit' }] });
    } catch (err) { toast('Odkaz se nepodařilo přečíst: ' + err.message); }
  }


  /* ---------- úkoly pro žáky, odevzdání prací, výsledky kvízu ---------- */
  function renderAsgBar(op) {
    const bar = $('#asg-bar'), sub = $('#act-submit'); sub.hidden = true; bar.hidden = true; bar.innerHTML = '';
    if (op.student && op.editable) {
      bar.hidden = false; sub.hidden = false;
      bar.innerHTML = `<span>📝 <b>Moje práce</b> (${esc(op.student.name)}). Přidávej události, potom ji odevzdej.</span><button id="asg-submit" class="btn primary small" type="button">📤 Odevzdat učiteli</button>`;
    } else if (op.assignment?.on && !OSA.teacher) {
      bar.hidden = false;
      bar.innerHTML = `<span>📝 <b>Úkol:</b> ${esc(op.assignment.text || 'Vytvoř si vlastní osu podle tohoto projektu.')}</span><button id="asg-start" class="btn primary small" type="button">Vytvořit moji osu</button>`;
    }
  }
  $('#asg-bar').addEventListener('click', e => { if (e.target.closest('#asg-start')) startAssignment(curId); else if (e.target.closest('#asg-submit')) submitDialog(); });
  $('#act-submit').addEventListener('click', () => submitDialog());
  function startAssignment(id) {
    const info = projects.get(id); if (!info?.rec) return;
    if (UCTY && !accStudent()) { toast('Nejdřív se přihlas jako žák.'); accountDialog(0); return; }
    const d = modal({ title: 'Vytvořit moji osu', html: `<p>Vytvoří se tvoje vlastní kopie projektu „${esc(info.name)}“. Můžeš ji upravovat a potom odevzdat učiteli.</p><label class="f"><span>Tvoje jméno</span><input id="g-jm" type="text" maxlength="60" value="${esc(ACCT?.jmeno || store.get('zak', ''))}" ${accStudent() ? 'readonly' : ''} placeholder="např. Jana Nováková"></label>`,
      buttons: [{ label: 'Vytvořit', primary: true, run: async dl => {
        const jm = clean($('#g-jm', dl).value, 60); if (!jm) return gerr('Napiš své jméno.'); store.set('zak', jm);
        const src = JSON.parse(JSON.stringify(info.rec)); delete src.assignment; src.name = `${info.name} (${jm})`; src.student = { name: jm, from: id };
        const rec = sanitizeProject(src); rec.category = 'Moje práce'; await addUser(rec); location.hash = '#p=' + rec.id; toast('Tvoje osa je hotová. Uprav ji a potom odevzdej.');
      } }, { label: 'Zrušit' }] });
    $('#g-jm', d).focus();
  }
  function submitDialog() {
    const info = projects.get(curId); if (!info?.rec?.student) return; const rec = info.rec;
    if (UCTY && !accStudent()) { toast('K odevzdání se přihlas jako žák.'); accountDialog(0); return; }
    const d = modal({ title: 'Odevzdat práci', html: `<p>Práce „${esc(rec.name)}“ (${rec.events.length} událostí).</p><label class="f"><span>Tvoje jméno</span><input id="g-jm" type="text" maxlength="60" value="${esc(rec.student.name)}"></label><p class="muted small">${UCTY ? 'Práce se odešle učiteli do složky tohoto úkolu. Odevzdat ji můžeš i znovu, učitel uvidí poslední verzi.' : SERVER ? 'Práce se odešle učiteli na školní server.' : 'Stáhne se soubor, který pošli učiteli. Učitel ho v aplikaci otevře tlačítkem Importovat.'}</p>`,
      buttons: [{ label: SERVER ? 'Odeslat' : 'Stáhnout soubor', primary: true, run: async dl => {
        const jm = clean($('#g-jm', dl).value, 60); if (!jm) return gerr('Napiš své jméno.'); store.set('zak', jm); rec.student.name = jm; rec.student.submitted = new Date().toISOString(); persist(rec);
        if (SERVER) { await api('odevzdani', { method: 'POST', body: rec }); toast('Práce je odevzdaná. Díky!'); } else { download(slug(jm + '-' + rec.name) + '.osa.json', exportText(rec)); toast('Soubor je stažený. Pošli ho učiteli.'); }
      } }, { label: 'Zrušit' }] });
    $('#g-jm', d).select();
  }
  /* ---------- odevzdané práce: seznam jmen, poznámky, stav zobrazení ---------- */
  const metaCache = {};                            // v režimu s účty se poznámky a stav „zobrazeno“ ukládají na server
  const odev = {
    get: () => (UCTY ? metaCache : store.get('odev', {})),
    set(id, patch) {
      if (UCTY) { const [pid, uid] = id.replace(/^s:/, '').split('~'); metaCache[id] = { ...(metaCache[id] || {}), ...patch }; if (pid && uid) api(`odevzdani/${pid}~${uid}/meta`, { method: 'PUT', body: patch }).catch(() => {}); return; }
      const m = odev.get(); m[id] = { ...(m[id] || {}), ...patch }; store.set('odev', m);
    },
  };
  const subKey = rec => rec.sid ? 's:' + rec.sid : rec.id;
  function markSeen(rec) { if (!rec?.student) return; const k = subKey(rec); if (!odev.get()[k]?.seen) odev.set(k, { seen: new Date().toISOString() }); }
  async function importFiles(files) {              // více souborů najednou
    let ok = 0, bad = 0;
    for (const f of files) {
      try { const rec = sanitizeProject(JSON.parse(await f.text())); await addUser(rec); ok++; } catch { bad++; }
    }
    toast(`Přidáno prací: ${ok}${bad ? ', nezdařilo se: ' + bad : ''}.`);
    return ok;
  }
  async function submissionsAccounts() {         // odevzdané práce rozdělené podle úkolů (každý úkol má na serveru vlastní složku)
    let list = []; try { list = await api('odevzdani'); } catch (e) { toast(e.message); return; }
    for (const s of list) metaCache['s:' + s.id] = s.meta || {};
    const draw = d => {
      const groups = new Map(); for (const s of list) { if (!groups.has(s.ukolId)) groups.set(s.ukolId, { name: s.ukol, items: [] }); groups.get(s.ukolId).items.push(s); }
      const m = odev.get();
      $('#g-sub', d).innerHTML = list.length ? [...groups.values()].map(g => { g.items.sort((a, b) => (a.student?.name || '').localeCompare(b.student?.name || '', 'cs')); const seen = g.items.filter(s => m['s:' + s.id]?.seen).length;
        return `<section class="sub-group"><h4>${esc(g.name)} <small class="muted">zobrazeno ${seen} z ${g.items.length}</small></h4><div class="subs">${g.items.map(s => { const k = 's:' + s.id, mm = m[k] || {};
          return `<div class="sub"><div class="sub-h"><button type="button" class="sub-name" data-id="${esc(s.id)}"><b>${esc(s.student?.name || '?')}</b><small>${s.events} událostí · ${esc((s.student?.submitted || '').slice(0, 10))}</small></button><span class="sub-state ${mm.seen ? 'seen' : 'new'}">${mm.seen ? 'Zobrazeno ✓' : 'Nové'}</span><button type="button" class="btn small danger" data-rm="${esc(s.id)}" title="Smazat">✕</button></div><textarea class="sub-note" rows="2" maxlength="1000" placeholder="Poznámka k žákovi…" data-note="${esc(k)}">${esc(mm.note || '')}</textarea></div>`; }).join('')}</div></section>`; }).join('')
        : '<p class="muted">Zatím nic neodevzdáno. Žáci tvé třídy odevzdávají v projektu s úkolem.</p>';
    };
    const d = modal({ title: 'Odevzdané práce', wide: true, html: '<div id="g-sub"></div>', buttons: [{ label: 'Zavřít', primary: true }] });
    draw(d); const g = $('.gen-body', d);
    g.addEventListener('input', e => { const t = e.target.closest('[data-note]'); if (t) odev.set(t.dataset.note, { note: t.value }); });
    g.addEventListener('click', async e => {
      const o = e.target.closest('.sub-name'), r = e.target.closest('[data-rm]');
      try {
        if (o) { const rec = sanitizeProject(await api('odevzdani/' + o.dataset.id)); rec.sid = o.dataset.id; rec.id = 'sub-' + o.dataset.id.replace(/[^\w-]/g, '-'); await addUser(rec); markSeen(rec); d.close(); location.hash = '#p=' + rec.id; }
        else if (r && confirm('Smazat odevzdanou práci?')) { await api('odevzdani/' + r.dataset.rm, { method: 'DELETE' }); list = list.filter(s => s.id !== r.dataset.rm); draw(d); }
      } catch (err) { gerr(err.message); }
    });
  }
  async function submissionsDialog() {
    if (UCTY) return submissionsAccounts();
    let remote = []; if (SERVER) { try { remote = await api('odevzdani'); } catch (e) { toast(e.message); return; } }
    const rows = () => {
      const local = [...projects.values()].filter(p => p.kind === 'user' && p.rec?.student).map(p => ({ key: subKey(p.rec), pid: p.id, who: p.rec.student.name, name: p.rec.name, n: p.rec.events.length, date: (p.rec.student.submitted || '').slice(0, 10) }));
      const have = new Set(local.map(r => r.key));
      const srv = remote.filter(s => !have.has('s:' + s.id)).map(s => ({ key: 's:' + s.id, sid: s.id, who: s.student?.name || '?', name: s.name, n: s.events, date: (s.student?.submitted || '').slice(0, 10) }));
      return [...local, ...srv].sort((a, b) => a.who.localeCompare(b.who, 'cs'));
    };
    const draw = d => {
      const m = odev.get(), list = rows(), seen = list.filter(r => m[r.key]?.seen).length;
      $('#g-sub', d).innerHTML = list.length
        ? `<p class="muted small">Zobrazeno ${seen} z ${list.length}. Klepni na jméno a práce se otevře.</p><div class="subs">${list.map(r => `<div class="sub" data-k="${esc(r.key)}"><div class="sub-h"><button type="button" class="sub-name" data-open="${esc(r.pid || '')}" data-sid="${esc(r.sid || '')}"><b>${esc(r.who)}</b><small>${esc(r.name)} · ${r.n} událostí${r.date ? ' · ' + esc(r.date) : ''}</small></button><span class="sub-state ${m[r.key]?.seen ? 'seen' : 'new'}">${m[r.key]?.seen ? 'Zobrazeno ✓' : 'Nové'}</span>${r.sid ? `<button type="button" class="btn small danger" data-rm="${esc(r.sid)}" title="Smazat ze serveru">✕</button>` : ''}</div><textarea class="sub-note" rows="2" maxlength="1000" placeholder="Poznámka k žákovi…" data-note="${esc(r.key)}">${esc(m[r.key]?.note || '')}</textarea></div>`).join('')}</div>`
        : '<p class="muted">Zatím tu nejsou žádné práce. Klepni na „Nahrát soubory“ a vyber jich víc najednou (žáci je posílají jako soubory .osa.json).</p>';
    };
    const d = modal({ title: 'Odevzdané práce', wide: true, html: `<div class="sub-top"><label class="btn small filebtn">Nahrát soubory<input id="g-subfiles" type="file" accept=".json,application/json" multiple hidden></label><span class="muted small">${SERVER ? 'Práce odevzdané přes server se objeví samy.' : 'Vyber najednou víc souborů od žáků.'}</span></div><div id="g-sub"></div>`, buttons: [{ label: 'Zavřít', primary: true }] });
    draw(d);
    const g = $('.gen-body', d);
    $('#g-subfiles', d).addEventListener('change', async e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) { await importFiles(fs); draw(d); } });
    g.addEventListener('input', e => { const t = e.target.closest('[data-note]'); if (t) odev.set(t.dataset.note, { note: t.value }); });
    g.addEventListener('click', async e => {
      const o = e.target.closest('.sub-name'), r = e.target.closest('[data-rm]');
      try {
        if (o) {
          let pid = o.dataset.open;
          if (!pid) { const rec = sanitizeProject(await api('odevzdani/' + o.dataset.sid)); rec.sid = o.dataset.sid; await addUser(rec); pid = rec.id; remote = remote.filter(s => s.id !== o.dataset.sid); }
          markSeen(projects.get(pid)?.rec); d.close?.(); location.hash = '#p=' + pid;
        } else if (r && confirm('Smazat odevzdanou práci ze serveru?')) { await api('odevzdani/' + r.dataset.rm, { method: 'DELETE' }); remote = remote.filter(s => s.id !== r.dataset.rm); draw(d); }
      } catch (err) { gerr(err.message); }
    });
  }
  const b64json = o => { const bytes = new TextEncoder().encode(JSON.stringify(o)); return b64u(bytes); };
  OSA.sendResult = async res => {                   // volá kvíz: na serveru se výsledek odešle, jinak vznikne kód k odeslání
    const body = { j: clean(res.j, 60), p: curId || '', n: clean(OSA.project?.name || '', 60), s: res.s, c: res.c, t: res.t, k: res.k || '' };
    if (SERVER) { await api('vysledky', { method: 'POST', body }); return { mode: 'server' }; }
    return { mode: 'code', code: 'K1.' + b64json(body) };
  };
  async function resultsDialog() {
    let rows = []; let err = '';
    if (SERVER) { try { rows = await api('vysledky'); } catch (e) { err = e.message; } }
    const draw = (d, list) => {
      list = [...list].sort((a, b) => (a.n || '').localeCompare(b.n || '') || b.s - a.s);
      $('#g-res', d).innerHTML = list.length ? `<div class="tbl"><div class="tr th"><span>Žák</span><span>Projekt</span><span>Body</span><span>Správně</span></div>${list.map(r => `<div class="tr"><span>${esc(r.j)}</span><span>${esc(r.n)}</span><span>${r.s}</span><span>${r.c}/${r.t}</span></div>`).join('')}</div>` : '<p class="muted">Zatím žádné výsledky.</p>';
      d._rows = list;
    };
    const d = modal({ title: 'Výsledky kvízu', wide: true, html: `${err ? `<p class="f-err">${esc(err)}</p>` : ''}${SERVER ? '' : '<p class="muted small">Žák po kvízu zkopíruje kód výsledku a pošle ho učiteli. Vlož kódy (jeden na řádek) a klepni na „Načíst kódy“.</p><textarea id="g-codes" rows="4" placeholder="K1.eyJq…"></textarea><button id="g-load" class="btn small" type="button">Načíst kódy</button>'}<div id="g-res"></div>`,
      buttons: [{ label: 'Stáhnout CSV', run: dl => { const L = dl._rows || []; download('vysledky-kvizu.csv', '﻿' + 'jméno;projekt;body;správně;celkem\n' + L.map(r => [r.j, r.n, r.s, r.c, r.t].map(x => '"' + String(x).replace(/"/g, '""') + '"').join(';')).join('\n'), 'text/csv'); return false; } },
        ...(SERVER ? [{ label: 'Smazat všechny výsledky', danger: true, run: async dl => { if (!confirm('Smazat všechny výsledky ze serveru?')) return false; await api('vysledky', { method: 'DELETE' }); draw(dl, []); return false; } }] : []), { label: 'Zavřít', primary: true }] });
    draw(d, rows);
    $('#g-load', d)?.addEventListener('click', () => {
      const out = []; for (const line of $('#g-codes', d).value.split(/\s+/).filter(Boolean)) { try { const o = JSON.parse(new TextDecoder().decode(unb64u(line.replace(/^K1\./, '')))); if (o && Number.isFinite(o.s) && o.j) out.push(o); } catch { /* neplatný kód */ } }
      draw(d, out); if (!out.length) gerr('Žádný kód se nepodařilo přečíst.'); else gerr('');
    });
  }


  /* ---------- směrování podle adresy ---------- */
  function parseHash() {
    const o = {}; const raw = location.hash.replace(/^#/, ''); raw.split('&').forEach((p, i) => { const [k, v] = p.split('='); if (v !== undefined) o[k] = decodeURIComponent(v); else if (i === 0 && k) o._first = k; });
    return o;
  }
  async function route() {
    const h = parseHash();
    if (h.import) { showHome(); await importFromLink(h.import); return; }
    let pid = h.p;
    if (!pid && (h.e || h.v || h.r || ['osa', 'mapa', 'kviz', 'porovnani', 'osobnosti', 'svatky'].includes(h._first))) pid = ATLAS;   // starší odkazy bez projektu patří Atlasu
    if (OSA.teacher && pid && projects.get(pid)?.rec?.student) markSeen(projects.get(pid).rec);
    if (pid && projects.has(pid)) { if (pid !== curId) await openProject(pid); else if (!$('#home').hidden) await openProject(pid); }
    else showHome();
  }

  /* ---------- start ---------- */
  (async () => {
    try { const r = await fetch('data/ucitel.json', { cache: 'no-cache' }); if (r.ok) { const c = await r.json(); if (c?.salt && c?.hash) teacherCfg = c; } } catch { /* soubor není */ }
    try { const st = await Promise.race([fetch('api/stav', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)), new Promise(r => setTimeout(() => r(null), 2500))]); SERVER = !!st?.server; UCTY = !!st?.ucty; } catch { SERVER = false; }
    if (SERVER && token) { try { const me = await api('ja'); if (UCTY) { ACCT = { role: me.role, jmeno: me.jmeno, id: me.id }; if (me.role === 'zak') await syncStudent(); } } catch { endSession(); } }
    await loadAll(); syncSkin(); $('#m-pass').hidden = SERVER || !OSA.teacher;
    try { if (UCTY) { if (ACCT?.role === 'ucitel') setTeacher(true); else syncAcctUi(); } else if (sessionStorage.getItem('osa:ucitel') === '1' && (SERVER ? token : activeCfg())) setTeacher(true); } catch { /* ignoruj */ }
    window.addEventListener('hashchange', route);
    await route();
  })();
})();
