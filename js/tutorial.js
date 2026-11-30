/* Tutoriál: průvodce s popisky a šipkou, kde si žák nebo učitel úkoly rovnou vyzkouší.
   Jde kdykoli zavřít křížkem nebo klávesou Esc a znovu spustit v nabídce ⚙. Dva průvodci: pro žáky a pro učitele. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('osa:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('osa:' + k, JSON.stringify(v)); } catch { /* ignoruj */ } },
  };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const dlgIs = t => { const d = $('#dlg-gen'); return !!d?.open && d.querySelector('h2')?.textContent === t; };
  const inApp = () => !$('#app').hidden && OSA.ready;
  let S = null;                               // běžící tutoriál

  /* ---------- obsah ---------- */
  const DEF = {
    zak: () => {
      let ppy0 = 0, seenOff = false, era0 = 0;
      return [
        { title: 'Vítej v průvodci 👋', text: 'Ukážu ti aplikaci krok za krokem a tlačítkem Další půjdeš dál. Průvodce zavřeš kdykoli křížkem ✕ nebo klávesou Esc.' },
        { before: async () => { if (inApp()) { OSA.showHome(); await wait(500); } }, target: '.home .tile-main', title: 'Výběr prací', text: 'Práce jsou rozdělené do kategorií. Každá dlaždice je jedna práce, třeba Atlas náboženství.' },
        { before: async () => { if (!inApp()) { location.hash = '#p=nabozenstvi'; for (let i = 0; i < 30 && !inApp(); i++) await wait(150); } }, target: '#back', title: 'Šipka zpět', text: 'Touhle šipkou se kdykoli vrátíš na výběr prací. Zatím tu zůstaneme.' },
        { target: '#nav', title: 'Záložky', text: 'Osa je základ. Mapa ukazuje šíření náboženství, Kvíz tě zkouší a Porovnání, Osobnosti a Svátky doplňují učivo.' },
        { before: () => { seenOff = false; }, target: '#rel-chips', title: 'Filtr', text: 'Každé náboženství má svou barvu a dráhu. Klepnutím ho vypneš a dalším zase zapneš.' },
        { before: () => { ppy0 = OSA.view.ppy; }, target: '#zoom-in', title: 'Přiblížení', text: 'Tlačítkem + osu přiblížíš, tlačítkem − oddálíš. Posouvat ji můžeš tažením prstu nebo myši, na telefonu i štípnutím dvěma prsty.' },
        { target: () => [...document.querySelectorAll('#svg .ev')].find(e => { const r = e.getBoundingClientRect(); return r.top > 120 && r.bottom < innerHeight - 40 && r.left > 60 && r.right < innerWidth - 10; }) || '#tl', title: 'Událost', text: 'Štít na ose je událost. Po klepnutí se otevře svitek s popisem.' },
        { before: async () => { if (!OSA.selected) { const e = OSA.events[0]; if (e) { location.hash = '#p=nabozenstvi&t=osa&e=' + encodeURIComponent(e.id); await wait(900); } } }, target: '#detail', title: 'Svitek', text: 'Dlouhý text se tu posouvá. Za spodní válec můžeš zatáhnout a svitek se roztáhne. Zavřeš ho křížkem nebo klepnutím mimo něj.' },
        { before: async () => { if (OSA.selected) { document.querySelector('#detail [data-close]')?.click(); await wait(500); } }, target: '#preset-btn', title: 'Období', text: 'Tady skočíš rovnou do starověku, středověku nebo novověku.' },
        { target: '#act-btn', title: 'Akce', text: 'V téhle nabídce je odkaz na pohled, uložení osy jako obrázek, tisk a pracovní list.' },
        { before: async () => { location.hash = '#p=nabozenstvi&t=mapa'; await wait(700); }, target: '[data-tab=mapa]', title: 'Mapa', text: 'Mapa ukáže, kde se náboženství v dané době vyskytovala.' },
        { before: async () => { for (let i = 0; i < 20 && !$('#m-era'); i++) await wait(150); era0 = +($('#m-era')?.value || 0); }, target: '#m-era', title: 'Posuvník doby', text: 'Posunutím posuvníku se vrátíš do minulosti nebo se přesuneš do dneška. Tlačítka ◀ ▶ posouvají po jednom období.' },
        { before: async () => { location.hash = '#p=nabozenstvi&t=kviz'; await wait(700); }, target: '[data-tab=kviz]', title: 'Kvíz', text: 'Kvíz vybírá otázky z událostí na ose. Za správné odpovědi jsou body a bonus za sérii.' },
        { target: '#menu-btn', title: 'Nastavení ⚙', text: 'Tady přepneš vzhled (Pergamen nebo Moderní), spustíš tutoriál znovu nebo se přihlásíš jako učitel. Tmavý režim je tlačítko ☾.' },
        { title: 'Hotovo 🎉', text: 'Umíš všechno důležité. Tutoriál najdeš kdykoli v nabídce ⚙. Učitelé mají ještě druhého průvodce (tvorba projektů).', last: true },
      ];
    },
    ucitel: () => {
      let evN = 0, newId = '';
      const newest = () => { const l = OSA.proj.list().filter(p => p.kind === 'user' || p.kind === 'server').sort((a, b) => (b.rec?.created || 0) - (a.rec?.created || 0)); return l[0]?.id || ''; };
      return [
        { title: 'Průvodce pro učitele 👩‍🏫', text: 'Ukážu ti, jak vytvořit projekt, přidat událost s obrázkem a jak ho dát žákům. Tlačítkem Další půjdeš dál. Zavřeš ho křížkem ✕ nebo klávesou Esc.' },
        { skip: () => OSA.teacher, target: '#menu-btn', title: 'Přihlášení', text: 'Tvorba a úpravy jsou jen pro učitele. V nabídce ⚙ je zámek: poprvé si nastavíš heslo (aspoň 6 znaků), příště se jím přihlásíš.' },
        { before: async () => { if (inApp()) { OSA.showHome(); await wait(500); } }, target: '#h-new', title: 'Nový projekt', text: 'Projekt je jedna práce, třeba časová osa pro dějepis. Po klepnutí napíšeš název, vybereš kategorii a šablonu (prázdná osa, předmět nebo kopie).' },
        
        { title: 'Dráhy', text: 'Dráha je jedna řada na ose, třeba země nebo téma. Pojmenuj ji, vyber barvu a ikonu. Tlačítko ＋ přidá další.' },
        { title: 'Druhy událostí', text: 'Druhy slouží k filtrování (třeba Válka, Kultura, Věda). Můžeš je přejmenovat.' },
        { title: 'Úkol pro žáky', text: 'V nastavení projektu můžeš dole zapnout úkol pro žáky a zadat jeho text. Žák si pak vytvoří vlastní osu a odevzdá ji. Změny uložíš tlačítkem Uložit.' },
        { title: 'Přidat událost', text: 'Ve svém projektu otevři nabídku Akce a vyber Přidat událost. Dvojklik do dráhy na ose to udělá také.' },
        { title: 'Událost s obrázkem', text: 'Ve formuláři vyplň rok, název a popis. Tlačítkem Nahrát soubor přidáš obrázek (zmenší se sám), případně odkaz na zdroj. Potom Uložit.' },
        
        { before: async () => { OSA.showHome(); await wait(600); }, target: () => document.querySelector(`.tile-menu[data-menu="${newId}"]`) || '.home', title: 'Sdílení se žáky', text: 'Pod ⋮ u projektu je Sdílet: soubor pro žáky, odkaz, nebo složka projekty/ pro celou třídu (na školním serveru vidí žáci změny hned). V nastavení můžeš zapnout Úkol, žáci si pak vytvoří vlastní osu a odevzdají ji.' },
        { target: '#h-more', title: 'Více', text: 'Tady jsou Kategorie, Importovat, Odevzdané práce a Výsledky kvízu.' },
        { title: 'Skvělé 🎉', text: 'Máš vše potřebné. Průvodce najdeš kdykoli v nabídce ⚙. Žákům stačí ten první.', last: true },
      ];
    },
  };

  /* ---------- vykreslení ---------- */
  function build() {
    const root = document.createElement('div'); root.id = 'tut'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Tutoriál');
    root.innerHTML = '<div class="tut-ring" hidden></div><div class="tut-card" tabindex="-1"><button type="button" class="tut-x" aria-label="Zavřít tutoriál" title="Zavřít (Esc)">✕</button><button type="button" class="tut-min" aria-label="Sbalit okénko" title="Sbalit okénko, když překáží">–</button><div class="tut-arrow"></div><h3 class="tut-title"></h3><p class="tut-text"></p><div class="tut-task" hidden><span class="tut-chk" aria-hidden="true"></span><span class="tut-tt"></span></div><div class="tut-bar"><i></i></div><div class="tut-foot"><span class="tut-n"></span><span class="grow"></span><button type="button" class="btn small tut-back">Zpět</button><button type="button" class="btn small primary tut-next">Další</button></div></div>';
    return root;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function place() {
    if (!S) return;
    const host = document.querySelector('dialog[open]') || document.body;       // v otevřeném okně musí být průvodce uvnitř, jinak je okno zablokuje
    if (S.root.parentNode !== host) host.appendChild(S.root);
    const s = S.steps[S.i], ring = $('.tut-ring', S.root), card = $('.tut-card', S.root), arrow = $('.tut-arrow', S.root);
    let el = typeof s.target === 'function' ? s.target() : s.target; if (typeof el === 'string') el = $(el);
    const ok = visible(el), vw = innerWidth, vh = innerHeight, cw = Math.min(330, vw - 20);
    card.style.width = cw + 'px';
    if (S.pos) { ring.hidden = !ok; if (ok) { const r = el.getBoundingClientRect(); Object.assign(ring.style, { left: r.left - 6 + 'px', top: r.top - 6 + 'px', width: r.width + 12 + 'px', height: r.height + 12 + 'px' }); } arrow.style.display = 'none'; card.style.left = clamp(S.pos.x, 4, vw - cw - 4) + 'px'; card.style.top = clamp(S.pos.y, 4, vh - 50) + 'px'; return; }
    if (!ok) { ring.hidden = true; arrow.style.display = 'none'; card.style.left = (vw - cw) / 2 + 'px'; card.style.top = Math.max(10, (vh - card.offsetHeight) / 2) + 'px'; return; }
    if (!S.scrolled) { const q = el.getBoundingClientRect(); S.scrolled = true; if (q.top < 60 || q.bottom > vh - 60) { try { el.scrollIntoView({ block: 'center' }); } catch { /* ignoruj */ } } }
    const r = el.getBoundingClientRect(), pad = 6, x = r.left - pad, y = r.top - pad, w = r.width + pad * 2, h = r.height + pad * 2;
    ring.hidden = false; Object.assign(ring.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
    const ch = card.offsetHeight, below = y + h + 14 + ch <= vh - 8, top = below ? y + h + 14 : Math.max(8, y - 14 - ch), left = clamp(r.left + r.width / 2 - cw / 2, 10, vw - cw - 10);
    card.style.left = left + 'px'; card.style.top = clamp(below || y - 14 - ch >= 8 ? top : vh - ch - 8, 8, Math.max(8, vh - ch - 8)) + 'px';
    arrow.style.display = ''; arrow.className = 'tut-arrow ' + (below ? 'up' : 'down'); arrow.style.left = clamp(r.left + r.width / 2 - left - 9, 14, cw - 32) + 'px';
  }
  function loop() { if (!S) return; place(); S.raf = requestAnimationFrame(loop); }

  async function go(i) {
    if (!S) return;
    clearInterval(S.poll); S.offClick?.(); S.done = false;
    S.i = clamp(i, 0, S.steps.length - 1);
    let s = S.steps[S.i];
    while (s.skip?.() && S.i < S.steps.length - 1 && i >= S.last) { S.i++; s = S.steps[S.i]; }      // kroky, které už nejsou potřeba (třeba přihlášení)
    S.last = S.i; S.pos = null; S.scrolled = false; S.root.classList.remove('min');
    try { await s.before?.(); } catch { /* krok se zobrazí i bez přípravy */ }
    if (!S) return;
    const card = $('.tut-card', S.root), n = S.steps.length;
    $('.tut-title', S.root).textContent = s.title; $('.tut-text', S.root).textContent = s.text;
    const task = $('.tut-task', S.root); task.hidden = !(s.until || s.onClick); task.classList.remove('done'); $('.tut-tt', S.root).textContent = s.task ? 'Zkus to: ' + s.task : '';
    $('.tut-n', S.root).textContent = `${S.i + 1} / ${n}`; $('.tut-bar i', S.root).style.width = Math.round(100 * (S.i + 1) / n) + '%';
    $('.tut-back', S.root).hidden = S.i === 0;
    const next = $('.tut-next', S.root); next.textContent = s.last ? 'Dokončit' : (s.until || s.onClick) ? 'Přeskočit krok' : 'Další'; next.classList.toggle('primary', !(s.until || s.onClick));
    card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
    const finish = () => {
      if (!S || S.done || S.steps[S.i] !== s) return; S.done = true; task.classList.add('done'); next.textContent = 'Další'; next.classList.add('primary');
      S.t = setTimeout(() => { if (S && S.steps[S.i] === s) go(S.i + 1); }, 1100);
    };
    if (s.until) S.poll = setInterval(() => { try { if (s.until()) { clearInterval(S.poll); finish(); } } catch { /* ještě není připraveno */ } }, 200);
    if (s.onClick) { const h = e => { if (e.target.closest(s.onClick)) setTimeout(finish, 350); }; document.addEventListener('click', h, true); S.offClick = () => document.removeEventListener('click', h, true); }
    if (s.until) { try { if (s.until()) { clearInterval(S.poll); } } catch { /* ignoruj */ } }
    place();
  }
  function stop(silent) {
    if (!S) return; clearInterval(S.poll); clearTimeout(S.t); cancelAnimationFrame(S.raf); S.offClick?.(); document.removeEventListener('keydown', S.key, true);
    S.root.remove(); const name = S.name, completed = S.i >= S.steps.length - 1; S = null;
    if (!silent) { store.set('tutDone-' + name, true); if (completed) OSA.toast?.('Tutoriál je hotový. Znovu ho spustíš v nabídce ⚙.'); }
  }
  function start(name) {
    if (!DEF[name]) return; stop(true); hidePrompt();
    document.querySelector('#app-menu') && ($('#app-menu').hidden = true);
    S = { name, steps: DEF[name](), i: 0, last: -1, root: build() };
    S.key = e => { if (e.key === 'Escape') { e.stopPropagation(); stop(); } }; document.addEventListener('keydown', S.key, true);
    document.body.appendChild(S.root);
    $('.tut-x', S.root).onclick = () => stop();
    const card = $('.tut-card', S.root), minB = $('.tut-min', S.root);
    minB.onclick = () => { const m = S.root.classList.toggle('min'); minB.textContent = m ? '▢' : '–'; minB.title = m ? 'Rozbalit okénko' : 'Sbalit okénko, když překáží'; };
    // okénko jde přetáhnout za nadpis, kdyby překáželo
    let drag = null;
    $('.tut-title', S.root).addEventListener('pointerdown', e => { drag = { dx: e.clientX - card.offsetLeft, dy: e.clientY - card.offsetTop }; e.target.setPointerCapture(e.pointerId); });
    $('.tut-title', S.root).addEventListener('pointermove', e => { if (drag) S.pos = { x: e.clientX - drag.dx, y: e.clientY - drag.dy }; });
    $('.tut-title', S.root).addEventListener('pointerup', () => { drag = null; });
    $('.tut-next', S.root).onclick = () => { if (S.i >= S.steps.length - 1) stop(); else { clearTimeout(S.t); go(S.i + 1); } };
    $('.tut-back', S.root).onclick = () => { clearTimeout(S.t); go(S.i - 1); };
    go(0); loop();
  }

  /* ---------- nabídka při prvním otevření ---------- */
  let promptEl = null;
  function hidePrompt() { promptEl?.remove(); promptEl = null; }
  function ask(name, text) {
    if (promptEl || S) return;
    promptEl = document.createElement('div'); promptEl.className = 'tut-prompt';
    promptEl.innerHTML = `<p>${esc(text)}</p><div class="row"><button type="button" class="btn primary small" data-a="go">Spustit tutoriál</button><button type="button" class="btn small" data-a="later">Později</button><button type="button" class="btn small" data-a="never">Už nezobrazovat</button></div>`;
    promptEl.addEventListener('click', e => { const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return; hidePrompt(); if (a === 'go') start(name); else if (a === 'never') store.set('tutAsk-' + name, 'never'); else store.set('tutAsk-' + name, Date.now()); });
    document.body.appendChild(promptEl);
  }
  const FEATURES = `<ul class="welcome">
      <li>🗂 <b>Projekty v kategoriích</b>: časové osy k dějepisu, zeměpisu, literatuře i dalším předmětům.</li>
      <li>⏳ <b>Osa s dráhami</b>: zoom, posun, filtry, hledání a svitek s popisem a obrázkem u každé události.</li>
      <li>✏️ <b>Učitel</b> tvoří vlastní osy z šablon, nahrává obrázky a zadává úkoly.</li>
      <li>🎓 <b>Žáci</b> si vytvoří vlastní osu a odevzdají ji.</li>
      <li>📤 <b>Odevzdané práce</b>: nahrání víc souborů najednou, seznam jmen, poznámka ke každému žákovi a stav „zobrazeno“.</li>
      <li>🧠 <b>Kvíz</b> s výsledky pro učitele, 🗺 mapa, porovnání, osobnosti a svátky v Atlasu náboženství.</li>
      <li>🖨 <b>Pracovní list</b> k tisku, export do PNG a sdílení odkazem nebo souborem.</li>
      <li>🌙 Tmavý i světlý vzhled, funguje i offline a jde ho dát na školní server.</li></ul>`;
  const storage = (server, ucty) => ucty
    ? `<ul class="welcome">
      <li>👤 <b>Každý má účet</b> na školním serveru. Učitel se přihlašuje heslem a kódem z Google Authenticatoru, žák heslem.</li>
      <li>💾 <b>Práce se ukládají samy</b> k účtu na serveru. Po přihlášení je máš na každém zařízení.</li>
      <li>📁 <b>Každý úkol má vlastní složku</b> odevzdaných prací, takže se nemíchají. Učitel je vidí rozdělené podle úkolů, s poznámkou a stavem „zobrazeno“.</li>
      <li>🔒 Učitel vidí jen práce svých úkolů, žák jen své práce a projekty svého učitele.</li>
      <li>💽 <b>Záloha:</b> stačí zkopírovat datovou složku serveru (<code>DATA_DIR</code>).</li></ul>`
    : server
    ? `<ul class="welcome">
      <li>🖥 <b>Projekty učitele</b> jsou na školním serveru ve složce <code>projekty/</code> (uvnitř datové složky serveru, <code>DATA_DIR</code>). Žáci je vidí hned, jen ke čtení.</li>
      <li>📥 <b>Odevzdané práce</b> a <b>výsledky kvízu</b> se ukládají na server (<code>odevzdani/</code>, <code>vysledky.jsonl</code>). Vidí je jen přihlášený učitel.</li>
      <li>🔑 <b>Heslo učitele</b> je na serveru (zahashované) a přihlášení platí 8 hodin.</li>
      <li>📝 <b>Poznámky k žákům</b> a stav „zobrazeno“ jsou jen v prohlížeči učitele.</li>
      <li>🧒 <b>Rozpracované práce žáků</b> zůstávají v jejich prohlížeči, dokud je neodevzdají.</li>
      <li>💾 <b>Záloha:</b> stačí zkopírovat datovou složku serveru.</li></ul>`
    : `<ul class="welcome">
      <li>💻 <b>Vše se ukládá jen v tomto prohlížeči</b> (v tomto zařízení): projekty v úložišti IndexedDB, nastavení a poznámky v localStorage. Nic se neposílá na internet.</li>
      <li>🧹 Data zmizí, když smažeš data stránek nebo použiješ anonymní okno. Proto si projekty zálohuj do souboru (⋮ u projektu → Sdílet).</li>
      <li>📦 <b>Sdílení se žáky:</b> soubor <code>.osa.json</code>, odkaz, nebo soubor ve složce <code>projekty/</code> na školním webu, který pak vidí všichni.</li>
      <li>📤 <b>Odevzdání práce:</b> žák stáhne soubor a pošle ho učiteli. Učitel jich nahraje víc najednou v Odevzdané práce.</li>
      <li>📝 <b>Poznámky k žákům</b> a stav „zobrazeno“ jsou v prohlížeči učitele.</li>
      <li>🔑 <b>Heslo učitele</b> chrání jen úpravy v aplikaci, není to zabezpečení serveru. Pro skutečné přihlášení slouží serverový režim.</li></ul>`;
  const HOW = `<ol class="welcome">
      <li>Na úvodní obrazovce vybereš projekt. Atlas náboženství je ukázka.</li>
      <li>Učitel se přihlásí zámkem v nabídce ⚙ a vytvoří projekt (Nový projekt, šablona, dráhy, druhy událostí, obrázek).</li>
      <li>Události přidává v nabídce Akce nebo dvojklikem do dráhy, každá má rok, popis, zdroj a obrázek.</li>
      <li>Projekt pošle žákům (soubor, odkaz, nebo server). Zapne-li úkol, žák si vytvoří vlastní osu a odevzdá ji.</li>
      <li>Učitel práce prohlíží, píše poznámky a v kvízu sleduje výsledky.</li></ol>`;
  function info(first) {
    if (S || !OSA.modal) return; store.set('welcome', true);
    const server = !!OSA.proj?.server?.(), ucty = !!OSA.proj?.ucty?.();
    const d = OSA.modal({ title: first ? 'Co všechno aplikace umí' : 'Info o aplikaci', wide: true,
      html: `<div class="info-tabs" role="tablist"><button type="button" class="btn small" data-t="0" aria-pressed="true">Co umí</button><button type="button" class="btn small" data-t="1" aria-pressed="false">Kam se ukládají soubory</button><button type="button" class="btn small" data-t="2" aria-pressed="false">Jak to funguje</button></div>
        <div class="info-pane">${FEATURES}</div><div class="info-pane" hidden>${storage(server, ucty)}</div><div class="info-pane" hidden>${HOW}</div>`,
      buttons: [{ label: 'Zavřít' }, { label: 'Spustit tutoriál', primary: true, run: () => { setTimeout(() => start('zak'), 250); } }] });
    const tabs = d.querySelector('.info-tabs'), panes = d.querySelectorAll('.info-pane');
    tabs.addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; tabs.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); panes.forEach((p, i) => { p.hidden = i !== +b.dataset.t; }); });
  }
  const welcome = () => info(true);
  function maybeAsk() {
    if (store.get('welcome', false) || store.get('tutDone-zak', false)) return;
    setTimeout(() => { if (!$('#home').hidden) welcome(); }, 900);
  }
  window.OSA_TUT = {
    start, info: () => info(false), stop: () => stop(), active: () => !!S,
    onTeacher() { if (!store.get('tutDone-ucitel', false) && store.get('tutAsk-ucitel', null) == null) setTimeout(() => ask('ucitel', 'Jsi v režimu učitele. Chceš projít tutoriál tvorby projektů?'), 700); },
  };
  document.addEventListener('DOMContentLoaded', maybeAsk); if (document.readyState !== 'loading') maybeAsk();
})();
