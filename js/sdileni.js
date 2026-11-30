/* Sdílení a export: odkaz na událost nebo pohled, uložení osy jako obrázek, tisk do PDF. */
(() => {
  'use strict';
  const base = () => location.origin + location.pathname + location.search;
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* záložní způsob */ }
    const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* nelze */ } t.remove(); return ok;
  }
  function viewLink() {
    const s = OSA.getState();
    return base() + OSA.hashFor({ v: s.v.join(','), r: s.r.join('.'), c: s.c.join('.'), e: s.e });
  }
  const localOnly = () => /^p-/.test(OSA.project?.id || '');
  async function shareUrl(url, title, text) {
    if (localOnly()) { OSA.toast('Tento projekt je jen v tvém zařízení. Pošli ho žákům jako soubor: na úvodní obrazovce ⋮ → Sdílet projekt.'); return; }
    if (navigator.share) { try { await navigator.share({ title, text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    OSA.toast((await copy(url)) ? 'Odkaz je zkopírovaný.' : 'Odkaz se nepodařilo zkopírovat: ' + url);
  }
  // uložení zobrazeného úseku osy jako PNG: styly textu se vloží přímo do SVG, protože SVG jako obrázek nezná styly stránky
  async function axisBlob() {
    const src = OSA.svg, W = OSA.W, H = OSA.H, pad = 46;
    const clone = src.cloneNode(true);
    const a = src.querySelectorAll('*'), b = clone.querySelectorAll('*');
    const props = ['fill', 'stroke', 'stroke-width', 'opacity', 'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-anchor'];
    a.forEach((el, i) => { const cs = getComputedStyle(el), o = b[i]; props.forEach(p => { const v = cs.getPropertyValue(p); if (v) o.style.setProperty(p, v); }); });
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); clone.setAttribute('width', W); clone.setAttribute('height', H + pad);
    clone.setAttribute('viewBox', `0 ${-pad} ${W} ${H + pad}`);
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); bg.setAttribute('x', 0); bg.setAttribute('y', -pad); bg.setAttribute('width', W); bg.setAttribute('height', H + pad); bg.setAttribute('fill', OSA.pal.bg);
    const title = document.createElementNS('http://www.w3.org/2000/svg', 'text'); title.setAttribute('x', 12); title.setAttribute('y', -16); title.setAttribute('font-size', 20); title.setAttribute('fill', getComputedStyle(document.body).color); title.setAttribute('font-family', 'Georgia, serif');
    title.textContent = OSA.project?.name || 'Časová osa'; 
    clone.insertBefore(title, clone.firstChild); clone.insertBefore(bg, clone.firstChild);
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
    const img = new Image(); img.decoding = 'async';
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('obrázek se nepodařilo vykreslit')); img.src = url; });
    const k = Math.min(2, 4096 / Math.max(W, H + pad)), c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round((H + pad) * k);
    const g = c.getContext('2d'); g.scale(k, k); g.drawImage(img, 0, 0, W, H + pad);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    if (!blob) throw new Error('export se nezdařil');
    return blob;
  }
  async function png() {
    const blob = await axisBlob();
    const file = new File([blob], 'casova-osa-nabozenstvi.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Časová osa náboženství' }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const u = URL.createObjectURL(blob), l = document.createElement('a'); l.href = u; l.download = file.name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 3000);
    OSA.toast('Obrázek je uložený (stažené soubory).');
  }

  /* ---------- pracovní list: tisknutelný list s osou a úkoly ---------- */
  const esc = x => String(x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  async function buildWorksheet(o) {
    const all = OSA.visible().slice().sort((a, b) => a.y - b.y); if (all.length < 2) throw new Error('Na ose je málo událostí (zkontroluj filtry).');
    const step = all.length / Math.min(o.n, all.length), pick = Array.from({ length: Math.min(o.n, all.length) }, (_, i) => all[Math.floor(i * step)]);
    const lane = e => OSA.relById[e.r]?.name || '', line = '<span class="ws-line"></span>';
    let img = ''; if (o.img) { try { const blob = await axisBlob(); const url = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); }); img = `<img class="ws-img" src="${url}" alt="Časová osa">`; } catch { /* bez obrázku */ } }
    const rows = { roky: shuffle(pick), udalosti: pick, draha: shuffle(pick), vzor: pick }[o.type];
    const head = { roky: 'Ke každé události doplň rok.', udalosti: 'Ke každému roku napiš, co se stalo.', draha: `Ke každé události napiš, do které dráhy patří. Dráhy: ${OSA.rels.filter(r => OSA.visible().some(e => e.r === r.id)).map(r => esc(r.name)).join(', ')}.`, vzor: 'Vzor řešení.' }[o.type];
    const body = rows.map((e, i) => {
      const ans = { roky: esc(OSA.span(e)), udalosti: esc(e.t), draha: esc(lane(e)), vzor: '' }[o.type];
      const cell = { roky: `${esc(e.t)} <small>(${esc(lane(e))})</small>`, udalosti: `<b>${esc(OSA.span(e))}</b> <small>(${esc(lane(e))})</small>`, draha: `${esc(e.t)} <small>(${esc(OSA.span(e))})</small>`, vzor: `<b>${esc(OSA.span(e))}</b> ${esc(e.t)} <small>(${esc(lane(e))})</small><br><small>${esc(e.x || '')}</small>` }[o.type];
      return `<tr><td class="n">${i + 1}.</td><td>${cell}</td><td class="a">${o.type === 'vzor' ? '' : line}</td></tr>`;
    }).join('');
    const key = o.key && o.type !== 'vzor' ? `<div class="ws-key"><h2>Klíč řešení</h2><ol>${rows.map(e => `<li>${{ roky: esc(OSA.span(e)), udalosti: esc(e.t), draha: esc(lane(e)) }[o.type]}</li>`).join('')}</ol></div>` : '';
    return `<h1>${esc(OSA.project?.name || 'Časová osa')}: pracovní list</h1><p class="ws-name">Jméno: <span class="ws-line short"></span> Třída: <span class="ws-line short"></span> Datum: <span class="ws-line short"></span></p><p>${head}</p>${img}<table class="ws-tab"><tbody>${body}</tbody></table>${key}`;
  }
  OSA.worksheet = () => {
    const d = OSA.modal({ title: 'Pracovní list', html: `<p class="muted small">Z událostí na ose (podle zapnutých filtrů) se připraví list k vytištění nebo uložení do PDF.</p>
      <label class="f"><span>Typ úkolu</span><select id="w-type"><option value="roky">Doplň roky</option><option value="udalosti">Doplň události</option><option value="draha">Přiřaď dráhu</option><option value="vzor">Osa s událostmi (vzor pro učitele)</option></select></label>
      <label class="f"><span>Počet událostí</span><select id="w-n"><option>8</option><option selected>12</option><option>16</option><option>20</option><option>30</option></select></label>
      <label class="check"><input type="checkbox" id="w-img" checked><span>Přidat obrázek osy (zobrazený úsek)</span></label>
      <label class="check"><input type="checkbox" id="w-key" checked><span>Přidat klíč řešení na konec</span></label>`,
      buttons: [{ label: 'Připravit k tisku', primary: true, run: async dl => {
        try {
          const html = await buildWorksheet({ type: dl.querySelector('#w-type').value, n: +dl.querySelector('#w-n').value, img: dl.querySelector('#w-img').checked, key: dl.querySelector('#w-key').checked });
          const ws = document.querySelector('#ws'); ws.innerHTML = html; dl.close(); document.documentElement.classList.add('printing-ws'); setTimeout(() => window.print(), 250);
        } catch (e) { const er = dl.querySelector('#g-err'); er.textContent = e.message; er.hidden = false; return false; }
      } }, { label: 'Zrušit' }] });
    return d;
  };
  window.addEventListener('afterprint', () => { document.documentElement.classList.remove('printing-ws'); const ws = document.querySelector('#ws'); if (ws) ws.innerHTML = ''; });

  document.addEventListener('osa-ready', () => {
    Object.assign(OSA, { copyText: copy, shareEvent: id => { const e = OSA.events.find(x => x.id === id); shareUrl(base() + OSA.hashFor({ e: id }), e ? e.t : 'Časová osa náboženství', e ? `${OSA.span(e)}: ${e.t}` : ''); } });
    document.querySelector('#act-menu').addEventListener('click', async e => {
      const b = e.target.closest('[data-share]'); if (!b) return;
      if (b.dataset.share === 'link') shareUrl(viewLink(), 'Časová osa', 'Odkaz na tento pohled na časovou osu');
      else if (b.dataset.share === 'png') { try { await png(); } catch (err) { OSA.toast('Obrázek se nepodařilo vytvořit: ' + err.message); } }
      else if (b.dataset.share === 'print') window.print();
      else if (b.dataset.share === 'sheet') OSA.worksheet?.();
    });
    window.addEventListener('beforeprint', () => { document.querySelectorAll('details.list').forEach(d => { d.dataset.was = d.open; d.open = true; }); });
    window.addEventListener('afterprint', () => { document.querySelectorAll('details.list').forEach(d => { d.open = d.dataset.was === 'true'; }); });
  });
})();
