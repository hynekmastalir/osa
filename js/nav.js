/* Přepínání částí projektu (osa, mapa, kvíz, porovnání, osobnosti, svátky) a odkazy v adrese (#p=projekt&t=mapa&e=ID&v=…).
   Mapa, porovnání, osobnosti a svátky jsou jen u Atlasu náboženství, ostatní projekty mají osu a kvíz. */
(() => {
  'use strict';
  const TABS = ['osa', 'mapa', 'kviz', 'porovnani', 'osobnosti', 'svatky'];
  const mods = {}, loading = {};
  window.OSA_TABS = {};
  let cur = 'osa';
  const featuresOf = p => (p?.builtin ? TABS : ['osa', 'kviz']);

  const parse = () => {
    const o = {}; const raw = location.hash.replace(/^#/, ''); if (!raw) return o;
    raw.split('&').forEach((p, i) => { const [k, v] = p.split('='); if (v === undefined) { if (i === 0 && TABS.includes(k)) o.t = k; } else o[k] = decodeURIComponent(v); });
    if (o.tab) o.t = o.tab;
    if (o.e && !o.t) o.t = 'osa';
    return o;
  };
  const setHash = h => { try { history.replaceState(null, '', location.pathname + location.search + h); } catch { /* ignoruj */ } };
  const hashNow = (tab, e) => OSA.hashFor({ t: tab && tab !== 'osa' ? tab : '', e });

  function loadScript(tab) {
    if (loading[tab]) return loading[tab];
    return loading[tab] = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = `js/${tab}.js`; s.onload = res; s.onerror = () => rej(new Error('nepodařilo se načíst část ' + tab)); document.head.appendChild(s);
    });
  }
  async function show(tab, { hash = true } = {}) {
    if (!featuresOf(OSA.project).includes(tab)) tab = 'osa';
    for (const t of TABS) document.querySelector('#pane-' + t).hidden = t !== tab;
    document.querySelectorAll('#nav [data-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
    if (cur !== 'osa' && cur !== tab) window.OSA_TABS[cur]?.hide?.();
    cur = tab;
    if (tab === 'osa') { if (hash) setHash(hashNow('osa', OSA.selected)); return; }
    const pane = document.querySelector('#pane-' + tab);
    try {
      await loadScript(tab);
      const m = window.OSA_TABS[tab];
      if (!mods[tab]) { mods[tab] = true; m.init(pane); }
      m.show?.();
    } catch (err) { pane.innerHTML = `<p class="muted">${err.message}. Zkus stránku obnovit.</p>`; }
    if (hash) setHash(hashNow(tab));
  }
  function applyHash() {
    const h = parse();
    if (h.p && h.p !== OSA.project?.id) return;                      // jiný projekt řeší výběr projektů
    if (h.t && h.t !== 'osa') { show(h.t, { hash: false }); return; }
    show('osa', { hash: false });
    if (h.e || h.v || h.r) {
      OSA.applyState({ e: h.e, v: h.v ? h.v.split(',').map(Number) : null, r: h.r ? h.r.split('.') : null, c: h.c ? h.c.split('.') : null });
    }
  }

  document.addEventListener('osa-ready', () => {
    Object.assign(OSA, {
      go: show,
      showEvent: id => { show('osa'); OSA.select(id); },
    });
    OSA.onSelect = id => { if (cur === 'osa') setHash(hashNow('osa', id)); };
    window.addEventListener('hashchange', applyHash);
  });
  // při otevření projektu: ukázat jen jeho části a použít případný odkaz na událost nebo pohled
  document.addEventListener('osa-project', e => {
    const feats = featuresOf(e.detail);
    document.querySelectorAll('#nav [data-tab]').forEach(b => { b.hidden = !feats.includes(b.dataset.tab); });
    document.querySelector('#nav').hidden = feats.length < 2;
    cur = 'osa'; applyHash();
  });
  document.querySelector('#nav').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    if (!window.OSA?.ready) return; show(b.dataset.tab);
  });
})();
