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
        { title: 'Vítej v průvodci 👋', text: 'Ukážu ti aplikaci krok za krokem a hned si všechno vyzkoušíš. Průvodce zavřeš kdykoli křížkem ✕ nebo klávesou Esc.' },
        { before: async () => { if (inApp()) { OSA.showHome(); await wait(500); } }, target: '.home .tile-main', title: 'Výběr prací', text: 'Práce jsou rozdělené do kategorií. Klepni na dlaždici Atlas náboženství.', task: 'Otevři Atlas náboženství', until: () => OSA.proj?.current() === 'nabozenstvi' && inApp() },
        { target: '#back', title: 'Šipka zpět', text: 'Touhle šipkou se kdykoli vrátíš na výběr prací. Zatím tu zůstaneme.' },
        { target: '#nav', title: 'Záložky', text: 'Osa je základ. Mapa ukazuje šíření náboženství, Kvíz tě zkouší a Porovnání, Osobnosti a Svátky doplňují učivo.' },
        { before: () => { seenOff = false; }, target: '#rel-chips', title: 'Filtr', text: 'Každé náboženství má svou barvu a dráhu. Klepnutím ho vypneš a dalším klepnutím zase zapneš.', task: 'Vypni a znovu zapni jedno náboženství', until: () => { const n = OSA.getState().r.length; if (n < OSA.rels.length) seenOff = true; return seenOff && n === OSA.rels.length; } },
        { before: () => { ppy0 = OSA.view.ppy; }, target: '#zoom-in', title: 'Přiblížení', text: 'Tlačítkem + osu přiblížíš, tlačítkem − oddálíš. Posouvat ji můžeš tažením prstu nebo myši, na telefonu i štípnutím dvěma prsty.', task: 'Přibliž osu tlačítkem +', until: () => OSA.view.ppy > ppy0 * 1.3 },
        { target: () => [...document.querySelectorAll('#svg .ev')].find(e => { const r = e.getBoundingClientRect(); return r.top > 120 && r.bottom < innerHeight - 40 && r.left > 60 && r.right < innerWidth - 10; }) || '#tl', title: 'Událost', text: 'Štít na ose je událost. Klepni na něj a otevře se svitek s popisem.', task: 'Klepni na událost', until: () => !!OSA.selected },
        { target: '#detail', title: 'Svitek', text: 'Dlouhý text se tu posouvá. Za spodní válec můžeš zatáhnout a svitek se roztáhne. Zavřeš ho křížkem nebo klepnutím mimo něj.', task: 'Zavři svitek', until: () => !OSA.selected },
        { target: '#preset-btn', title: 'Období', text: 'Tady skočíš rovnou do starověku, středověku nebo novověku.', task: 'Vyber období', onClick: '#presets [data-p]' },
        { target: '#act-btn', title: 'Akce', text: 'V téhle nabídce je odkaz na pohled, uložení osy jako obrázek, tisk a pracovní list.', task: 'Otevři nabídku Akce', until: () => !$('#act-menu').hidden },
        { target: '[data-tab=mapa]', title: 'Mapa', text: 'Mapa ukáže, kde se náboženství v dané době vyskytovala.', task: 'Otevři Mapu', until: () => !$('#pane-mapa').hidden },
        { before: async () => { for (let i = 0; i < 20 && !$('#m-era'); i++) await wait(150); era0 = +($('#m-era')?.value || 0); }, target: '#m-era', title: 'Posuvník doby', text: 'Posunutím posuvníku se vrátíš do minulosti nebo se přesuneš do dneška. Tlačítka ◀ ▶ posouvají po jednom období.', task: 'Posuň posuvník', until: () => +($('#m-era')?.value || 0) !== era0 },
        { target: '[data-tab=kviz]', title: 'Kvíz', text: 'Kvíz vybírá otázky z událostí na ose. Za správné odpovědi jsou body a bonus za sérii.', task: 'Otevři Kvíz', until: () => !$('#pane-kviz').hidden },
        { target: '#menu-btn', title: 'Nastavení ⚙', text: 'Tady přepneš vzhled (Pergamen nebo Moderní), spustíš tutoriál znovu nebo se přihlásíš jako učitel. Tmavý režim je tlačítko ☾.', task: 'Otevři nabídku ⚙', until: () => !$('#app-menu').hidden },
        { title: 'Hotovo 🎉', text: 'Umíš všechno důležité. Tutoriál najdeš kdykoli v nabídce ⚙. Učitelé mají ještě druhého průvodce (tvorba projektů).', last: true },
      ];
    },
    ucitel: () => {
      let evN = 0, newId = '';
      const newest = () => { const l = OSA.proj.list().filter(p => p.kind === 'user' || p.kind === 'server').sort((a, b) => (b.rec?.created || 0) - (a.rec?.created || 0)); return l[0]?.id || ''; };
      return [
        { title: 'Průvodce pro učitele 👩‍🏫', text: 'Ukážu ti, jak vytvořit projekt, přidat událost s obrázkem a jak ho dát žákům. Všechno si hned vyzkoušíš. Zavřeš ho křížkem ✕ nebo klávesou Esc.' },
        { skip: () => OSA.teacher, target: '#menu-btn', title: 'Přihlášení', text: 'Tvorba a úpravy jsou jen pro učitele. Otevři nabídku ⚙.', task: 'Otevři nabídku ⚙', until: () => !$('#app-menu').hidden },
        { skip: () => OSA.teacher, target: '#m-teacher', title: 'Zámek', text: 'Klepni na zámek. Poprvé si nastavíš heslo (aspoň 6 znaků), příště se jím přihlásíš.', task: 'Přihlas se jako učitel', until: () => OSA.teacher },
        { before: async () => { if (inApp()) { OSA.showHome(); await wait(500); } }, target: '#h-new', title: 'Nový projekt', text: 'Projekt je jedna práce, třeba časová osa pro dějepis.', task: 'Klepni na Nový projekt', until: () => dlgIs('Nový projekt') },
        { target: '#dlg-gen .gen', title: 'Název a šablona', text: 'Napiš název, vyber kategorii a šablonu (prázdná osa, šablona předmětu nebo kopie). Pak klepni na Vytvořit.', task: 'Vytvoř projekt', until: () => dlgIs('Nastavení projektu') },
        { target: '#g-lanes', title: 'Dráhy', text: 'Dráha je jedna řada na ose, třeba země nebo téma. Pojmenuj ji, vyber barvu a ikonu. Tlačítko ＋ přidá další.' },
        { target: '#g-evc', title: 'Druhy událostí', text: 'Druhy slouží k filtrování (třeba Válka, Kultura, Věda). Můžeš je přejmenovat.' },
        { target: '.gen-acts', title: 'Uložit', text: 'Dole zapneš i úkol pro žáky a zadáš text. Teď klepni na Uložit.', task: 'Ulož nastavení', until: () => !$('#dlg-gen').open },
        { before: () => { newId = newest(); }, target: () => document.querySelector(`.tile-main[data-open="${newId}"]`) || '.home .tile-main', title: 'Otevři projekt', text: 'Tvůj nový projekt je na úvodní obrazovce. Otevři ho.', task: 'Otevři svůj projekt', until: () => OSA.proj?.current() === newId && inApp() },
        { target: '#act-btn', title: 'Akce', text: 'Přidání události najdeš v nabídce Akce.', task: 'Otevři nabídku Akce', until: () => !$('#act-menu').hidden },
        { before: () => { evN = OSA.events.length; }, target: '#add-ev', title: 'Přidat událost', text: 'Klepni na „Přidat událost“. Dvojklik do dráhy na ose to udělá také.', task: 'Otevři formulář', until: () => $('#dlg')?.open },
        { target: '#dlg', title: 'Událost s obrázkem', text: 'Vyplň rok, název a popis. Tlačítkem Nahrát soubor přidáš obrázek (zmenší se sám), případně odkaz na zdroj. Potom Uložit.', task: 'Ulož událost', until: () => OSA.events.length > evN },
        { target: '#detail', title: 'Hotovo', text: 'Událost je na ose. Svitek zavři klepnutím mimo něj.', task: 'Zavři svitek', until: () => !OSA.selected },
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
  function maybeAsk() {
    if (store.get('tutDone-zak', false) || store.get('tutAsk-zak', null) != null) return;
    setTimeout(() => { if (!$('#home').hidden) ask('zak', 'Jsi tu poprvé? Projdi si krátký tutoriál (asi minuta), kde si všechno hned vyzkoušíš.'); }, 1200);
  }
  window.OSA_TUT = {
    start, stop: () => stop(), active: () => !!S,
    onTeacher() { if (!store.get('tutDone-ucitel', false) && store.get('tutAsk-ucitel', null) == null) setTimeout(() => ask('ucitel', 'Jsi v režimu učitele. Chceš projít tutoriál tvorby projektů?'), 700); },
  };
  document.addEventListener('DOMContentLoaded', maybeAsk); if (document.readyState !== 'loading') maybeAsk();
})();
