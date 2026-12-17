/* GWEIHOOD markets (window.GL.mk). Classic script, after live.js.
   Every Lighter market the engine tracks (/api/markets: one edge-cached call): colour = 24 h change, funding = Lighter's current
   rate on an 8 h basis (engine field when present, else ONE call to Lighter's /funding-rates, cached 5 min), marks = markets an
   agent holds right now (the desk's open positions). Views: a squarified heatmap (size = 24 h volume), a compact strip, a table. */
(() => {
  'use strict';
  const D = document, GL = window.GL; if (!GL) return;
  const { esc, pct, price, num, agName, agIcon } = GL.fmt;
  const LIGHTER = 'https://api.rh.lighter.xyz/api/v1';
  const S = { data: null, at: 0, busy: null };

  async function funding() {
    const c = GL.store.sget('gwei:funding', 300000); if (c) return c;
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 9000);
    try {
      const r = await fetch(LIGHTER + '/funding-rates', { signal: ctl.signal, cache: 'no-store' });
      if (!r.ok) return {};
      const j = await r.json(), m = {};
      (j.funding_rates || []).forEach((f) => { if (f.exchange === 'lighter' && f.symbol && Number.isFinite(Number(f.rate))) m[String(f.symbol).toUpperCase()] = Number(f.rate) * 100; });
      GL.store.sset('gwei:funding', m); return m;
    } catch (e) { return {}; } finally { clearTimeout(to); }
  }
  async function load(force) {
    if (!force && S.data && Date.now() - S.at < 30000) return S.data;
    if (S.busy) return S.busy;
    S.busy = (async () => {
      const j = await GL.api('/markets', { fallback: false, timeout: 15000 });
      const eng = (j.markets || []).some((m) => m.funding && num(m.funding.rate8h) != null);
      const fr = eng ? {} : await funding();
      const ms = (j.markets || []).map((m) => ({
        sym: String(m.sym).toUpperCase(), name: m.name || m.sym, kind: m.kind, listed: m.listed !== false && m.last != null,
        last: num(m.last), chg: num(m.change24h), hi: num(m.high24h), lo: num(m.low24h), vol: num(m.volume24h), oi: num(m.openInterest), mark: num(m.mark),
        fund: eng ? num(m.funding && m.funding.rate8h) : (fr[String(m.sym).toUpperCase()] ?? null),
      }));
      S.data = { at: num(j.at) || Math.floor(Date.now() / 1000), markets: ms, fundingSrc: eng ? 'engine' : 'lighter' }; S.at = Date.now();
      return S.data;
    })().finally(() => { S.busy = null; });
    return S.busy;
  }
  // sym -> [agent ids holding it] from the desk's open positions
  function held(desk) {
    const m = new Map();
    GL.openList(desk, { house: false }).forEach((p) => { const l = m.get(p.sym) || []; if (!l.includes(p.agent)) l.push(p.agent); m.set(p.sym, l); });
    return m;
  }
  // tint: lime for up, red for down, intensity by |change| (capped so text keeps >= 4.5:1)
  function tint(chg) {
    if (chg == null) return 'background:var(--ink2)';
    const k = Math.min(1, Math.abs(chg) / 8), a = (chg >= 0 ? 0.05 + k * 0.19 : 0.05 + k * 0.15).toFixed(3);
    return `background:linear-gradient(rgba(${chg >= 0 ? '204,255,0' : '255,77,109'},${a}),rgba(${chg >= 0 ? '204,255,0' : '255,77,109'},${a})),var(--ink2);border-color:rgba(${chg >= 0 ? '204,255,0' : '255,77,109'},${(0.12 + k * 0.3).toFixed(3)})`;
  }
  const fundTxt = (f) => (f == null ? '–' : (f > 0 ? '+' : f < 0 ? '−' : '') + Math.abs(f).toFixed(4) + '%');
  const heldHtml = (ids, n = 3) => (ids && ids.length ? `<span class="gx-held" title="Held now by ${esc(ids.map((i) => agName(i)).join(', '))}">${ids.slice(0, n).map((i) => `<span class="gx-mini${i === 'alpha' ? ' is-ai' : ''}">${agIcon(i) || '<i></i>'}</span>`).join('')}${ids.length > n ? `<em>+${ids.length - n}</em>` : ''}</span>` : '');

  /* ---------- squarified treemap (Bruls et al.), weights = sqrt(24 h volume), floored so thin stocks stay readable ---------- */
  function squarify(items, x, y, w, h) {
    const out = [], total = items.reduce((s, i) => s + i.w, 0) || 1, scale = (w * h) / total;
    let rest = items.map((i) => ({ ...i, a: i.w * scale })), rx = x, ry = y, rw = w, rh = h;
    const worst = (row, side) => { const s = row.reduce((t, r) => t + r.a, 0), mx = Math.max(...row.map((r) => r.a)), mn = Math.min(...row.map((r) => r.a)); return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn)); };
    while (rest.length) {
      const side = Math.min(rw, rh); let row = [rest[0]], i = 1;
      while (i < rest.length && worst(row.concat(rest[i]), side) <= worst(row, side)) { row.push(rest[i]); i++; }
      const s = row.reduce((t, r) => t + r.a, 0);
      if (rw >= rh) { const cw = s / rh; let cy = ry; row.forEach((r) => { const ch = r.a / cw; out.push({ ...r, x: rx, y: cy, w: cw, h: ch }); cy += ch; }); rx += cw; rw -= cw; }
      else { const ch = s / rw; let cx = rx; row.forEach((r) => { const cw = r.a / ch; out.push({ ...r, x: cx, y: ry, w: cw, h: ch }); cx += cw; }); ry += ch; rh -= ch; }
      rest = rest.slice(i);
    }
    return out;
  }
  function tileHtml(m, hl, o = {}) {
    const ids = hl.get(m.sym), big = o.big;
    return `<a class="gx-tile${big ? ' is-' + big : ''}${o.sel === m.sym ? ' is-sel' : ''}" href="${o.href ? o.href(m) : '/app#markets/' + m.sym}" data-sym="${esc(m.sym)}" style="${tint(m.chg)}${o.pos ? `;left:${o.pos.x}px;top:${o.pos.y}px;width:${o.pos.w}px;height:${o.pos.h}px` : ''}" aria-label="${esc(m.sym)} ${m.chg == null ? '' : pct(m.chg)} in 24 hours${ids ? ', held by ' + esc(ids.map((i) => agName(i)).join(', ')) : ''}">
      <span class="gx-tile__s">${esc(m.sym)}</span><span class="gx-tile__c ${m.chg == null ? '' : m.chg >= 0 ? 'up' : 'down'}">${m.chg == null ? '–' : pct(m.chg)}</span>
      ${big !== 'xs' ? `<span class="gx-tile__p">${price(m.last)}</span>` : ''}${big === 'lg' || big === 'md' ? `<span class="gx-tile__f">funding 8h ${fundTxt(m.fund)}</span>` : ''}${heldHtml(ids, big === 'xs' ? 1 : 3)}</a>`;
  }
  // the heatmap: absolute tiles on desktop, a grid on phones; re-lays itself on resize
  function map(el, data, hl, o = {}) {
    const ms = data.markets.filter((m) => m.listed);
    const draw = () => {
      const W = el.clientWidth || 800;
      if (W < 640) { el.className = 'gx-map is-grid'; el.style.height = ''; el.innerHTML = ms.slice().sort((a, b) => (b.vol || 0) - (a.vol || 0)).map((m) => tileHtml(m, hl, { big: 'sm', sel: o.sel })).join(''); return; }
      const H = Math.round(Math.min(620, Math.max(420, W * 0.48)));
      const vols = ms.map((m) => Math.sqrt(Math.max(0, m.vol || 0))).sort((a, b) => a - b), floor = (vols[Math.floor(vols.length * 0.5)] || 1) * 0.45;
      const items = ms.map((m) => ({ m, w: Math.max(floor, Math.sqrt(Math.max(0, m.vol || 0))) })).sort((a, b) => b.w - a.w);
      const tiles = squarify(items, 0, 0, W, H);
      el.className = 'gx-map'; el.style.height = H + 'px';
      el.innerHTML = tiles.map((t) => { const a = t.w * t.h, sz = a > 34000 ? 'lg' : a > 15000 ? 'md' : a > 6500 ? 'sm' : 'xs'; return tileHtml(t.m, hl, { big: sz, sel: o.sel, pos: { x: Math.round(t.x), y: Math.round(t.y), w: Math.round(t.x + t.w) - Math.round(t.x) - 3, h: Math.round(t.y + t.h) - Math.round(t.y) - 3 } }); }).join('');
    };
    draw();
    if (el._ro) el._ro.disconnect();
    let w = el.clientWidth; el._ro = new ResizeObserver(() => { if (Math.abs(el.clientWidth - w) > 12) { w = el.clientWidth; draw(); } }); el._ro.observe(el);
  }
  // compact strip for the home page: every listed market, small tiles, largest 24 h volume first
  function strip(el, data, hl) {
    const ms = data.markets.filter((m) => m.listed).sort((a, b) => (b.vol || 0) - (a.vol || 0));
    el.classList.add('gx-strip');
    el.innerHTML = ms.map((m) => tileHtml(m, hl, { big: 'xs' })).join('');
  }
  GL.mk = { load, held, map, strip, tileHtml, fundTxt, heldHtml, tint };
})();
