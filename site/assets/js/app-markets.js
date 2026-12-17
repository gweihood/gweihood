/* GWEIHOOD app — Markets (#markets[/SYM]): every Lighter market the engine tracks as a heatmap (size = 24 h volume, colour =
   24 h change), Lighter's funding rate (8 h basis), the 24 h range, and which agent holds it right now. One /api/markets call
   (edge-cached) every 30 s while the view is open, funding once per 5 min; never a call per market. */
(() => {
  'use strict';
  const X = window.BX, BD = window.BD, GL = window.GL, APP = window.BAPP = window.BAPP || { views: {} }, { $, $$, esc, I } = X;
  if (!GL || !GL.mk) return;
  const F = GL.fmt;
  const S = { data: null, desk: null, held: new Map(), sort: 'vol', dir: -1, q: '', kind: 'all', sel: null, timer: 0, err: null };
  let el = null;
  const COLS = [['sym', 'Market'], ['last', 'Last'], ['chg', '24 h'], ['range', '24 h range', true], ['fund', 'Funding 8 h'], ['vol', 'Volume 24 h'], ['oiu', 'Open interest'], ['held', 'Held by']];
  const usdK = (v) => { v = F.num(v); if (v == null) return '–'; const a = Math.abs(v); return '$' + (a >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : a >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : v.toFixed(0)); };

  const PICK = () => `${I.search}<span>Pick a market on the map or in the table: its numbers, who holds it, and a question to the desk.</span>`;
  function head() {
    return `<div class="bx-hero">
      <div class="bx-hero__t">
        <span class="bx-kicker"><i class="bx-live"></i>Lighter perps · Robinhood Chain · 24 h</span>
        <h1 class="bx-h1">Markets</h1>
        <p class="bx-lead">Every market the desk can trade, sized by its <b>24-hour volume</b> and coloured by its <b>24-hour move</b>. Funding is Lighter's current rate on an 8-hour basis; an agent icon means an agent holds that market right now, on&nbsp;paper.</p>
      </div>
      <div class="bx-hstats" data-mstats>${[0, 1, 2, 3].map(() => '<div class="bx-hstat"><small><span class="bx-sk1"></span></small><b><span class="bx-sk1"></span></b></div>').join('')}</div>
    </div>
    <section class="bx-card gx-mcard" aria-label="Heatmap">
      <div class="bx-card-h"><h3>${I.candle || ''}Heatmap</h3><span class="bx-sub" data-msrc>size = 24 h volume · colour = 24 h change</span></div>
      <div class="gx-map" data-map style="min-height:420px">${X.skeleton(1, 400)}</div>
      <div class="gx-mfoot"><span class="gx-legend"><span>24 h</span><span>−8%<i class="gx-legend__bar"></i>+8%</span><span class="gx-legend__held"><span class="gx-mini">${F.agIcon('sniper')}</span> held by an agent now</span></span><span class="gx-mfoot__s" data-mupd></span></div>
    </section>
    <p class="gx-msel" data-msel aria-live="polite">${PICK()}</p>
    <section class="bx-card gx-mcard" aria-label="Every market">
      <div class="bx-card-h gx-mtools"><h3>Every market</h3>
        <div class="bx-seg bx-seg--sm" role="group" aria-label="Kind" data-mk>${[['all', 'All'], ['crypto', 'Crypto'], ['stock', 'Stocks'], ['held', 'Held now']].map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('')}</div>
        <label class="bx-search">${I.search}<input type="search" placeholder="Find a market" aria-label="Find a market" data-mq autocomplete="off" spellcheck="false"></label></div>
      <div data-mtable>${X.skeleton(8, 40)}</div>
    </section>`;
  }
  function stats() {
    const box = el && $('[data-mstats]', el); if (!box || !S.data) return;
    const ms = S.data.markets.filter((m) => m.listed), up = ms.filter((m) => (m.chg || 0) > 0).length, dn = ms.filter((m) => (m.chg || 0) < 0).length;
    const best = ms.slice().sort((a, b) => (b.chg ?? -1e9) - (a.chg ?? -1e9))[0], vol = ms.reduce((s, m) => s + (m.vol || 0), 0);
    const st = [['Markets', `<b>${ms.length}</b>`, `${S.data.markets.length - ms.length ? S.data.markets.length - ms.length + ' not listed now' : 'all listed'}`], ['Up · down', `<b><span class="bx-up">${up}</span> · <span class="bx-down">${dn}</span></b>`, 'over 24 hours'],
      ['Top mover', best ? `<b class="bx-${X.tone(best.chg)}">${F.pct(best.chg)}</b>` : '<b>–</b>', best ? `${esc(best.sym)} · ${esc(best.name)}` : ''], ['Held now', `<b>${S.held.size}</b>`, `markets with an open position`]];
    box.innerHTML = st.map(([k, v, s]) => `<div class="bx-hstat"><small>${k}</small>${v}<span>${s}</span></div>`).join('');
    const u = $('[data-mupd]', el); if (u) u.innerHTML = `Lighter via the engine · ${esc(F.hms(S.data.at * 1000))} UTC · funding from ${S.data.fundingSrc === 'engine' ? 'the engine' : 'Lighter'} · ${usdK(vol)} traded in 24 h`;
  }
  function selBar() {
    const b = el && $('[data-msel]', el); if (!b) return;
    const m = S.sel && S.data && S.data.markets.find((x) => x.sym === S.sel);
    if (!m) { b.innerHTML = PICK(); b.classList.remove('is-on'); return; }
    const ids = S.held.get(m.sym) || [];
    b.classList.add('is-on');
    b.innerHTML = `${X.mkt(m.sym)}<b>${esc(m.sym)}</b><span>${esc(m.name)}</span><span class="mono">${F.price(m.last)}</span><span class="mono bx-${X.tone(m.chg)}">${F.pct(m.chg)}</span><span class="mono">funding 8 h ${GL.mk.fundTxt(m.fund)}</span>${ids.length ? `<span>held by ${ids.map((i) => esc(F.agName(i))).join(', ')}</span>` : '<span>no agent holds it now</span>'}
      <a class="bx-btn bx-btn--ember bx-btn--sm" href="#ask/${esc(m.sym)}">Ask the desk about ${esc(m.sym)}</a><a class="bx-btn bx-btn--quiet bx-btn--sm" href="#markets">Clear</a>`;
  }
  function rows() {
    if (!S.data) return [];
    const q = S.q.trim().toLowerCase();
    let l = S.data.markets.map((m) => ({ ...m, oiu: m.oi != null && (m.mark || m.last) ? m.oi * (m.mark || m.last) : null, held: (S.held.get(m.sym) || []).length }));
    l = l.filter((m) => (S.kind === 'all' || (S.kind === 'held' ? m.held : m.kind === S.kind)) && (!q || m.sym.toLowerCase().includes(q) || String(m.name).toLowerCase().includes(q)));
    const k = S.sort, d = S.dir;
    l.sort((a, b) => { if (!a.listed !== !b.listed) return a.listed ? -1 : 1; const u = a[k], v = b[k]; if (k === 'sym') return String(u).localeCompare(String(v)) * d; if (u == null && v == null) return 0; if (u == null) return 1; if (v == null) return -1; return (u - v) * d; });
    return l;
  }
  function range(m) {
    if (m.lo == null || m.hi == null || m.last == null || m.hi <= m.lo) return '<span class="bx-dim">–</span>';
    const p = Math.max(0, Math.min(1, (m.last - m.lo) / (m.hi - m.lo))) * 100;
    return `<span class="gx-rng" title="24 h low ${esc(F.price(m.lo))} · high ${esc(F.price(m.hi))}"><span class="gx-rng__b"><i style="left:${p.toFixed(1)}%"></i></span><small>${esc(F.price(m.lo))}</small><small>${esc(F.price(m.hi))}</small></span>`;
  }
  function table() {
    const box = el && $('[data-mtable]', el); if (!box) return;
    if (S.err && !S.data) { box.innerHTML = X.errorBox(S.err, () => load(true)); return; }
    if (!S.data) return;
    const l = rows();
    if (!l.length) { box.innerHTML = X.empty({ icon: I.search, title: 'No market matches', text: S.kind === 'held' ? 'No agent holds a market right now.' : 'Try another name or ticker.' }); return; }
    box.innerHTML = `<div class="bx-tablewrap"><table class="bx-btable gx-mtbl"><thead><tr>${COLS.map(([k, t, ns]) => `<th class="${k === 'sym' || k === 'held' || k === 'range' ? '' : 'bx-c-n'}${S.sort === k ? ' is-sort' : ''}">${ns ? t : `<button type="button" data-msort="${k}">${t}${S.sort === k ? I.down : ''}</button>`}</th>`).join('')}<th><span class="sr">Ask</span></th></tr></thead>
      <tbody>${l.map((m) => `<tr data-sym="${esc(m.sym)}" class="${S.sel === m.sym ? 'is-sel' : ''}${m.listed ? '' : ' is-off'}">
        <td><span class="gx-mcell">${X.mkt(m.sym)}<span><b>${esc(m.sym)}</b><small>${esc(m.name)}${m.listed ? '' : ' · not listed now'}</small></span></span></td>
        <td class="bx-c-n mono">${F.price(m.last)}</td>
        <td class="bx-c-n mono"><span class="bx-${X.tone(m.chg)}">${F.pct(m.chg)}</span></td>
        <td>${range(m)}</td>
        <td class="bx-c-n mono${m.fund != null && m.fund < 0 ? ' bx-down' : ''}">${GL.mk.fundTxt(m.fund)}</td>
        <td class="bx-c-n mono">${usdK(m.vol)}</td>
        <td class="bx-c-n mono">${usdK(m.oiu)}</td>
        <td>${GL.mk.heldHtml(S.held.get(m.sym), 4) || '<span class="bx-dim">–</span>'}</td>
        <td><a class="bx-btn bx-btn--quiet bx-btn--sm" href="#ask/${esc(m.sym)}">Ask</a></td></tr>`).join('')}</tbody></table></div>
      <p class="bx-boardnote">${l.length} of ${S.data.markets.length} markets · open interest ≈ base units × mark price · funding: + means longs pay shorts · prices from Lighter's public&nbsp;API</p>`;
  }
  function paint() {
    if (!el || el.hidden) return;
    stats(); selBar(); table();
    const m = $('[data-map]', el);
    if (m && S.data) { m.style.minHeight = ''; GL.mk.map(m, S.data, S.held, { sel: S.sel, href: (x) => '#markets/' + x.sym }); }
  }
  async function load(force) {
    try {
      const [d, desk] = await Promise.all([GL.mk.load(force), (APP.deskData && APP.deskData()) ? Promise.resolve(APP.deskData()) : BD.desk().catch(() => null)]);
      S.data = d; S.err = null; if (desk) { S.desk = desk; S.held = GL.mk.held(desk); }
    } catch (e) { S.err = e; }
    paint();
  }
  const segs = () => $$('[data-mk] button', el).forEach((b) => { const on = S.kind === b.dataset.v; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
  function wire() {
    $('[data-mq]', el).addEventListener('input', (e) => { S.q = e.target.value; table(); });
    if (el._mw) return; el._mw = true;
    el.addEventListener('click', (e) => {
      const s = e.target.closest('[data-msort]'); if (s) { const k = s.dataset.msort; S.dir = S.sort === k ? -S.dir : k === 'sym' ? 1 : -1; S.sort = k; table(); return; }
      const k = e.target.closest('[data-mk] button'); if (k) { S.kind = k.dataset.v; segs(); table(); return; }
      // pick a market in place (no hash navigation, so the page keeps its scroll position)
      const tile = e.target.closest('.gx-tile[data-sym]'), tr = !tile && !e.target.closest('a, button') && e.target.closest('tr[data-sym]'), pick = tile || tr;
      if (pick && !(e.metaKey || e.ctrlKey || e.shiftKey)) { e.preventDefault(); const sym = pick.dataset.sym; S.sel = S.sel === sym ? null : sym; history.replaceState(null, '', S.sel ? '#markets/' + S.sel : '#markets'); paint(); }
    });
  }
  APP.views.markets = {
    render(root, arg) {
      const sym = arg ? String(arg).toUpperCase() : null;
      if (el === root && root.firstChild && S.data) { S.sel = sym; paint(); const t = sym && $(`.gx-tile[data-sym="${CSS.escape(sym)}"]`, el); if (t) t.scrollIntoView({ block: 'nearest', behavior: GL.REDUCE ? 'auto' : 'smooth' }); return; }
      el = root; S.sel = sym; root.innerHTML = head(); wire(); segs(); load();
      clearInterval(S.timer); S.timer = setInterval(() => { if (!document.hidden && el && !el.hidden) load(); }, 30000);
    },
    leave() { clearInterval(S.timer); },
  };
})();
