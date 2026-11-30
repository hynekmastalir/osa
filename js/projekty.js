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
  const DEF_CATS = ['Náboženství', 'Dějepis', 'Ostatní'];
  let cats = store.get('kategorie', DEF_CATS);
  const projects = new Map();          // id -> { id, name, category, cover, kind: 'builtin' | 'remote' | 'user', rec }
  let atlasData = null, curId = null, teacherCfg = null;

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
  function persist(rec) {                    // ukládání s krátkým zpožděním, aby se zápisy slučovaly
    clearTimeout(timers[rec.id]); rec.updated = Date.now();
    timers[rec.id] = setTimeout(() => DB.put(rec).catch(e => toast('Projekt se nepodařilo uložit: ' + (e?.message || e))), 250);
  }
  const flushAll = () => Promise.all(Object.keys(timers).map(id => { const p = projects.get(id); return p?.rec ? DB.put(p.rec) : null; }));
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
    const yr = v => (Number.isInteger(v) && v !== 0 && Math.abs(v) <= 5000 ? v : null);
    const rec = { id: 'p-' + Date.now().toString(36) + rid(), name, category: clean(p.category, 30) || cats[cats.length - 1], cover: p.cover && validImg(p.cover) ? p.cover : '', from: yr(p.from), to: yr(p.to), lanes, categories, events, created: Date.now(), updated: Date.now() };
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
    for (const rec of await DB.all()) projects.set(rec.id, { id: rec.id, name: rec.name, category: rec.category, cover: rec.cover, kind: 'user', rec });
  }

  /* ---------- otevření projektu v ose ---------- */
  function toOSA(rec, readonly) {
    return {
      id: rec.id, name: rec.name, builtin: false, readonly, from: rec.from, to: rec.to, filtersKey: 'filters:' + rec.id,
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
    } else op = toOSA(info.rec, info.kind === 'remote');
    curId = id; document.title = info.name + ' · Časové osy';
    $('#home').hidden = true; $('#app').hidden = false; $('#back').hidden = false;
    setTitle(info.name); $('#foot-atlas').hidden = info.kind !== 'builtin'; syncProjBtn();
    OSA.openProject(op);
  }
  function showHome() {
    curId = null; $('#app').hidden = true; $('#home').hidden = false; $('#back').hidden = true; document.title = 'Časové osy';
    setTitle('Časové osy'); $('#foot-atlas').hidden = true; syncProjBtn(); renderHome();
  }
  function setTitle(t) { const h = $('#app-title'); h.innerHTML = `<span class="drop">${esc(t.slice(0, 1))}</span>${esc(t.slice(1))}`; }
  OSA.hashFor = (o = {}) => { const a = ['p=' + (curId || ATLAS)]; for (const k of ['t', 'e', 'v', 'r', 'c']) if (o[k]) a.push(k + '=' + o[k]); return '#' + a.join('&'); };
  OSA.showHome = () => { location.hash = '#projekty'; };

  /* ---------- učitel ---------- */
  async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
  const localCfg = () => store.get('ucitel', null);
  const activeCfg = () => teacherCfg || localCfg();
  async function checkPw(pw) { const c = activeCfg(); return !!c && (await sha(c.salt + pw)) === c.hash; }
  function setTeacher(on) {
    OSA.teacher = on; document.documentElement.classList.toggle('is-teacher', on);
    try { on ? sessionStorage.setItem('osa:ucitel', '1') : sessionStorage.removeItem('osa:ucitel'); } catch { /* ignoruj */ }
    $('#teacher-bar').hidden = !on; syncProjBtn(); $('#m-teacher').textContent = on ? '🔓 Odhlásit učitele' : '🔒 Přihlásit se jako učitel';
    OSA.refresh?.(); if (!$('#home').hidden) renderHome();
  }
  let fails = 0, lockUntil = 0;
  function teacherFlow() {
    closeMenu();
    if (OSA.teacher) { setTeacher(false); toast('Odhlášeno z režimu učitele.'); return; }
    if (!crypto?.subtle) { toast('Tento prohlížeč nepodporuje zabezpečení heslem (potřebuje https).'); return; }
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
  function passwordDialog() {      // změna hesla a vytvoření hesla pro všechna zařízení třídy
    closeMenu();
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
  function syncProjBtn() { const b = $('#m-proj'); if (b) b.hidden = !(OSA.teacher && curId && projects.get(curId)?.kind === 'user'); }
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
  $('#m-proj').addEventListener('click', () => { closeMenu(); if (curId) settingsDialog(curId); });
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
      return `<article class="tile"><button type="button" class="tile-main" data-open="${esc(p.id)}"><span class="tile-cover" style="${cover}">${p.cover ? '' : `<b>${esc(p.name.slice(0, 1))}</b>`}</span><span class="tile-name">${esc(p.name)}</span><span class="tile-meta">${esc(n)}${p.kind === 'remote' ? ' · od učitele' : ''}</span></button>${p.kind !== 'builtin' || teacher ? `<button type="button" class="tile-menu" data-menu="${esc(p.id)}" aria-label="Nabídka projektu ${esc(p.name)}">⋮</button>` : ''}</article>`;
    };
    $('#home').innerHTML = `<div class="home-bar"><h2>Moje práce</h2><div class="home-acts"><button id="h-new" class="btn primary small teacher-only" type="button">＋ Nový projekt</button><button id="h-cats" class="btn small teacher-only" type="button">Kategorie</button><button id="h-imp" class="btn small" type="button">Importovat</button><input id="h-file" type="file" accept=".json,application/json" hidden></div></div>
      ${all.map(c => { const ps = list.filter(p => p.category === c); if (!ps.length && !teacher) return ''; return `<section class="home-cat"><h3>${esc(c)}</h3><div class="tiles">${ps.map(tile).join('') || '<p class="muted small">Zatím žádný projekt.</p>'}</div></section>`; }).join('')}
      <p class="muted small home-note">Projekty vytvořené učitelem jsou uložené v jeho zařízení. Žákům je pošle souborem, odkazem nebo je zveřejní pro celou třídu.</p>`;
  }
  $('#home').addEventListener('click', e => {
    const o = e.target.closest('[data-open]'), m = e.target.closest('[data-menu]');
    if (o) location.hash = '#p=' + o.dataset.open;
    else if (m) tileMenu(m.dataset.menu);
    else if (e.target.closest('#h-new')) newProjectDialog();
    else if (e.target.closest('#h-cats')) categoriesDialog();
    else if (e.target.closest('#h-imp')) $('#h-file').click();
  });
  $('#home').addEventListener('change', async e => {
    if (e.target.id !== 'h-file') return; const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const rec = sanitizeProject(JSON.parse(await f.text())); await addUser(rec); toast(`Projekt „${rec.name}“ je přidaný.`); } catch (err) { toast('Import se nezdařil: ' + err.message); }
  });
  async function addUser(rec) { await DB.put(rec); projects.set(rec.id, { id: rec.id, name: rec.name, category: rec.category, cover: rec.cover, kind: 'user', rec }); if (!cats.includes(rec.category)) { cats.push(rec.category); store.set('kategorie', cats); } renderHome(); }

  function tileMenu(id) {
    const p = projects.get(id); if (!p) return; const t = OSA.teacher, user = p.kind === 'user';
    const items = [];
    if (t && user) items.push(['edit', '⚙ Nastavení projektu']);
    if (t && p.kind !== 'user') items.push(['dup', '⧉ Vytvořit upravitelnou kopii']);
    if (t && user) items.push(['dup', '⧉ Duplikovat']);
    if (p.kind !== 'builtin') items.push(['share', '⇪ Sdílet projekt']);
    if (user) items.push(['del', t ? '🗑 Smazat projekt' : '🗑 Odebrat z tohoto zařízení']);
    const d = modal({ title: p.name, html: `<div class="menu-list">${items.map(([k, l]) => `<button type="button" class="btn block" data-act="${k}">${esc(l)}</button>`).join('') || '<p class="muted">Pro tento projekt tu není žádná akce.</p>'}</div>`, buttons: [{ label: 'Zavřít' }] });
    d.querySelector('.menu-list').addEventListener('click', ev => {
      const b = ev.target.closest('[data-act]'); if (!b) return; d.close();
      ({ edit: () => settingsDialog(id), dup: () => duplicate(id), share: () => shareDialog(id), del: () => removeProject(id) })[b.dataset.act]();
    });
  }
  async function removeProject(id) {
    const p = projects.get(id); if (!p || p.kind !== 'user') return;
    modal({ title: 'Smazat projekt?', html: `<p>Projekt „${esc(p.name)}“ a všechny jeho události se smažou z tohoto zařízení. Nejdřív ho případně exportuj.</p>`, buttons: [{ label: 'Smazat', danger: true, run: async () => { await DB.del(id); projects.delete(id); localStorage.removeItem('osa:filters:' + id); renderHome(); } }, { label: 'Zrušit' }] });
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
      <label class="f"><span>Šablona</span><select id="g-tpl"><option value="empty">Prázdná osa</option><option value="${ATLAS}">Kopie Atlasu náboženství (se všemi událostmi)</option>${tpl}</select></label>
      <div class="f-row"><label class="f"><span>Osa od roku</span><input id="g-from" type="number" step="1" placeholder="1900"></label><label class="f"><span>do roku</span><input id="g-to" type="number" step="1" placeholder="2030"></label></div>
      <p class="muted small">Roky před naším letopočtem zadej záporně (−500 je 500 př. n. l.). Prázdné políčko se doplní podle událostí.</p>`,
      buttons: [{ label: 'Vytvořit', primary: true, run: async dl => {
        const name = clean($('#g-name', dl).value, 60); if (!name) return gerr('Vyplň název projektu.');
        const from = yearVal($('#g-from', dl).value), to = yearVal($('#g-to', dl).value); if (Number.isNaN(from) || Number.isNaN(to)) return gerr('Roky zadej jako celá čísla bez nuly.');
        if (from != null && to != null && to <= from) return gerr('Konec osy musí být později než začátek.');
        const category = $('#g-cat', dl).value, t = $('#g-tpl', dl).value; let rec;
        if (t === 'empty') rec = { name, category, cover: '', from: from ?? 1900, to: to ?? 2030, lanes: [{ id: 'u-' + rid(), name: 'Dráha 1', short: 'Dráha 1', color: PALETTE[0], icon: 'dot' }], categories: DEF_EVCATS.map(c => ({ ...c })), events: [] };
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
    const p = projects.get(id); if (!p || p.kind !== 'user') return; const rec = p.rec;
    const lanes = rec.lanes.map(l => ({ ...l, orig: l.id })), evcats = rec.categories.map(c => ({ ...c, orig: c.id })); let cover = rec.cover;
    const iconOpts = cur => ICONS.map(i => `<option value="${i}" ${i === cur ? 'selected' : ''}>${ICON_NAME[i]}</option>`).join('');
    const draw = d => {
      $('#g-lanes', d).innerHTML = lanes.map((l, i) => `<div class="ed-row"><input type="color" value="${l.color}" data-li="${i}" data-k="color" aria-label="Barva"><select data-li="${i}" data-k="icon" aria-label="Ikona">${iconOpts(l.icon)}</select><input type="text" value="${esc(l.name)}" maxlength="30" data-li="${i}" data-k="name" aria-label="Název dráhy"><button type="button" class="icon-x" data-ldel="${i}" aria-label="Odebrat dráhu">✕</button></div>`).join('');
      $('#g-evc', d).innerHTML = evcats.map((c, i) => `<div class="ed-row"><input type="text" value="${esc(c.name)}" maxlength="30" data-ci="${i}" aria-label="Název druhu"><button type="button" class="icon-x" data-cdel="${i}" aria-label="Odebrat druh">✕</button></div>`).join('');
      const pv = $('#g-cover-prev', d); pv.hidden = !cover; pv.querySelector('img').src = cover || '';
    };
    const d = modal({ title: 'Nastavení projektu', wide: true, html: `<label class="f"><span>Název</span><input id="g-name" type="text" maxlength="60" value="${esc(rec.name)}"></label>
      <label class="f"><span>Kategorie</span><select id="g-cat">${cats.map(c => `<option ${c === rec.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <div class="f-row"><label class="f"><span>Osa od roku</span><input id="g-from" type="number" step="1" value="${rec.from ?? ''}"></label><label class="f"><span>do roku</span><input id="g-to" type="number" step="1" value="${rec.to ?? ''}"></label></div>
      <div class="f"><span>Náhledový obrázek (na dlaždici)</span><div class="img-row"><label class="btn small filebtn">Nahrát obrázek<input id="g-cover" type="file" accept="image/*" hidden></label></div>
        <div id="g-cover-prev" class="f-prev" hidden><img alt="Náhled projektu"><button id="g-cover-x" class="btn small" type="button">Odebrat</button></div></div>
      <h3 class="g-h">Dráhy</h3><div id="g-lanes"></div><button id="g-ladd" class="btn small" type="button">＋ Přidat dráhu</button>
      <h3 class="g-h">Druhy událostí</h3><div id="g-evc"></div><button id="g-cadd" class="btn small" type="button">＋ Přidat druh</button>`,
      buttons: [{ label: 'Uložit', primary: true, run: async dl => {
        const name = clean($('#g-name', dl).value, 60); if (!name) return gerr('Vyplň název.');
        const from = yearVal($('#g-from', dl).value), to = yearVal($('#g-to', dl).value); if (Number.isNaN(from) || Number.isNaN(to)) return gerr('Roky zadej jako celá čísla bez nuly.');
        if (from != null && to != null && to <= from) return gerr('Konec osy musí být později než začátek.');
        const L = lanes.filter(l => clean(l.name, 30)), C = evcats.filter(c => clean(c.name, 30)); if (!L.length) return gerr('Potřebuješ aspoň jednu dráhu.'); if (!C.length) return gerr('Potřebuješ aspoň jeden druh události.');
        const keepL = new Set(L.map(l => l.orig).filter(Boolean)), lost = rec.events.filter(e => !keepL.has(e.r)).length;
        if (lost && !confirm(`Odebrané dráhy mají ${lost} událostí. Smažou se. Pokračovat?`)) return false;
        rec.name = name; rec.category = $('#g-cat', dl).value; rec.from = from; rec.to = to; rec.cover = cover;
        rec.lanes = L.map(l => ({ id: l.orig || 'u-' + rid(), name: clean(l.name, 30), short: clean(l.name, 12), color: l.color, icon: l.icon }));
        const idMap = new Map(); L.forEach((l, i) => idMap.set(l.orig, rec.lanes[i].id));
        rec.events = rec.events.filter(e => keepL.has(e.r));
        rec.categories = C.map(c => ({ id: c.orig || 'k' + rid(), name: clean(c.name, 30) })); const cIds = new Set(rec.categories.map(c => c.id));
        rec.events.forEach(e => { if (!cIds.has(e.c)) e.c = rec.categories[0].id; });
        await DB.put(rec); Object.assign(p, { name, category: rec.category, cover });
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
        for (const p of projects.values()) { if (p.kind !== 'user') continue; const n = map.get(p.category) ?? names[0]; if (n !== p.category) { p.category = n; p.rec.category = n; await DB.put(p.rec); } }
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
    if (pid && projects.has(pid)) { if (pid !== curId) await openProject(pid); else if (!$('#home').hidden) await openProject(pid); }
    else showHome();
  }

  /* ---------- start ---------- */
  (async () => {
    try { const r = await fetch('data/ucitel.json', { cache: 'no-cache' }); if (r.ok) { const c = await r.json(); if (c?.salt && c?.hash) teacherCfg = c; } } catch { /* soubor není */ }
    await loadAll(); syncSkin();
    try { if (sessionStorage.getItem('osa:ucitel') === '1' && activeCfg()) setTeacher(true); } catch { /* ignoruj */ }
    window.addEventListener('hashchange', route);
    await route();
  })();
})();
