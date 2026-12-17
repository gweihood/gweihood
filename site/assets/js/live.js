/* GWEIHOOD live layer (window.GL), shared by home, /app and the agent pages. Classic script, after core.js.
   - GL.prices: ONE shared poller of live Lighter prices (/exchangeStats: every market in one ~20 KB call), every 5 s while a
     watched block is on screen and the tab is visible; the engine's /api/markets (edge-cached) is the fallback.
   - GL.pos: "Where the agents are now": every open paper position from the desk, unrealized PnL re-priced live.
   - GL.tick: "Agents scanning… mm:ss" to desk.nextTick (UTC) · GL.sound: an optional fill blip (OFF by default)
   - GL.type: typewriter reveal (instant with reduced motion) · GL.alpha: ALPHA's latest decision in its own words.
   Nothing here invents a number: positions, entries and sizes are the engine's; prices are Lighter's; PnL is the arithmetic. */
(() => {
  'use strict';
  const D = document, HD = window.HD, CFG = window.GWEIHOOD || {};
  const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const LIGHTER = 'https://api.rh.lighter.xyz/api/v1';
  const HOUSE = ['whale', 'sniper', 'scalper', 'degen', 'hodler', 'alpha'];
  const MIN = '−';
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const AGM = () => window.GWEI_AGENTS || { list: [], byId: {}, icon: () => '', name: (id) => String(id || '').toUpperCase() };
  const agName = (id, fb) => (AGM().byId[id] || {}).name || fb || String(id || '').toUpperCase();
  const agIcon = (id) => { const m = AGM(); return m.byId[id] ? m.icon(id) : ''; };

  /* ---------- small formats (UTC, tabular) ---------- */
  const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const price = (v) => { v = num(v); if (v == null) return '–'; const a = Math.abs(v), dp = a >= 1000 ? 2 : a >= 10 ? 3 : a >= 1 ? 4 : a >= 0.01 ? 5 : 7; return v.toLocaleString('en-US', { minimumFractionDigits: Math.min(dp, 2), maximumFractionDigits: dp }); };
  const usd = (v, sign = true) => { v = num(v); if (v == null) return '–'; const s = '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return v < 0 && Math.abs(v) >= 0.005 ? MIN + s : (sign && v >= 0.005 ? '+' : '') + s; };
  const usd0 = (v) => { v = num(v); if (v == null) return '–'; return '$' + Math.round(Math.abs(v)).toLocaleString('en-US'); };
  const pct = (v, dp = 2) => { v = num(v); if (v == null) return '–'; const s = Math.abs(v).toFixed(dp); return (v > 0 && +s ? '+' : v < 0 && +s ? MIN : '') + s + '%'; };
  const tone = (v, eps = 0.005) => { v = num(v); return v == null || Math.abs(v) < eps ? 'flat' : v > 0 ? 'up' : 'down'; };
  const pad = (n) => String(n).padStart(2, '0');
  const hm = (sec) => { const d = new Date(sec * 1000); return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); };
  const hms = (ms) => { const d = new Date(ms); return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds()); };
  const held = (sec) => { sec = Math.max(0, Math.floor(sec)); const m = Math.floor(sec / 60), h = Math.floor(m / 60), d = Math.floor(h / 24); return d >= 1 ? `${d}d ${h % 24}h` : h >= 1 ? `${h}h ${pad(m % 60)}m` : `${m}m`; };
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    sget(k, ttl) { try { const v = JSON.parse(sessionStorage.getItem(k) || 'null'); return v && Date.now() - v.t < ttl ? v.v : null; } catch (e) { return null; } },
    sset(k, v) { try { sessionStorage.setItem(k, JSON.stringify({ t: Date.now(), v })); } catch (e) {} },
  };
  const api = (path, o) => (HD && HD.api ? HD.api(path, o) : fetch('/api' + path).then((r) => r.json()));
  const fmt = { num, price, usd, usd0, pct, tone, hm, hms, held, esc, agName, agIcon };

  /* ---------- live prices: one poller for the whole page ---------- */
  const PX = { map: new Map(), at: 0, src: '', fails: 0, busy: null, timer: 0, subs: new Set(), seen: new Set(), io: null };
  async function fetchLighter() {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 9000);
    try {
      const r = await fetch(LIGHTER + '/exchangeStats', { signal: ctl.signal, cache: 'no-store' });
      if (!r.ok) throw new Error('lighter ' + r.status);
      const j = await r.json(), m = new Map();
      for (const s of j.order_book_stats || []) {
        const sym = String(s.symbol || ''); if (!sym || sym.includes('/')) continue;   // perps only (spot pairs carry a slash)
        const p = Number(s.last_trade_price); if (p > 0) m.set(sym.toUpperCase(), { last: p, chg: num(s.daily_price_change) });
      }
      if (!m.size) throw new Error('empty');
      return m;
    } finally { clearTimeout(to); }
  }
  async function fetchEngine() {
    const j = await api('/markets', { fallback: false, timeout: 12000 });
    const m = new Map();
    for (const k of j.markets || []) { const p = Number(k.last || k.mark); if (p > 0) m.set(String(k.sym).toUpperCase(), { last: p, chg: num(k.change24h) }); }
    return m;
  }
  async function pull() {
    if (PX.busy) return PX.busy;
    PX.busy = (async () => {
      let m = null, src = 'lighter';
      PX.n = (PX.n || 0) + 1;
      // after 3 misses in a row, Lighter is tried again on every 4th read (the engine fills in meanwhile)
      if (PX.fails < 3 || PX.n % 4 === 0) { try { m = await fetchLighter(); PX.fails = 0; } catch (e) { PX.fails++; } }
      if (!m) { try { m = await fetchEngine(); src = 'engine'; } catch (e) { m = null; } }
      if (m) { PX.map = m; PX.at = Date.now(); PX.src = src; PX.subs.forEach((s) => { try { s.fn(PX); } catch (e) { console.error(e); } }); }
      PX.busy = null;
    })();
    return PX.busy;
  }
  const anyVisible = () => [...PX.subs].some((s) => s.vis);
  function schedule() {
    clearTimeout(PX.timer);
    if (!PX.subs.size) return;
    PX.timer = setTimeout(async () => { if (!D.hidden && anyVisible()) await pull(); schedule(); }, PX.fails >= 3 ? 20000 : 5000);
  }
  D.addEventListener('visibilitychange', () => { if (!D.hidden && anyVisible() && Date.now() - PX.at > 5000) pull(); });
  const prices = {
    get: (sym) => PX.map.get(String(sym || '').toUpperCase()) || null,
    get at() { return PX.at; }, get src() { return PX.src; },
    // fn(PX) runs on every fresh read while el is (near) the viewport; returns an unwatch function
    watch(el, fn) {
      const s = { el, fn, vis: false }; PX.subs.add(s);
      if (!PX.io) PX.io = new IntersectionObserver((es) => es.forEach((e) => { PX.subs.forEach((x) => { if (x.el === e.target) x.vis = e.isIntersecting; }); if (e.isIntersecting && Date.now() - PX.at > 4000) pull(); }), { rootMargin: '240px 0px' });
      PX.io.observe(el);
      if (PX.at) fn(PX);
      schedule();
      return () => { PX.subs.delete(s); try { PX.io.unobserve(el); } catch (e) {} if (!PX.subs.size) clearTimeout(PX.timer); };
    },
    pull,
  };

  /* ---------- open positions from the desk ---------- */
  function openList(desk, o = {}) {
    const rows = [];
    for (const a of (desk && desk.agents) || []) {
      const r = a.raw || a;   // /app rows are normalised, the raw API row rides along
      if (o.house !== false && r.house === false) continue;
      for (const p of r.open || []) {
        const entry = num(p.entry), q = num(p.qty); if (entry == null || q == null) continue;
        rows.push({ key: `${r.id}:${p.sym}:${p.since}`, agent: r.id, name: r.name || agName(r.id), ai: !!(r.ai || r.id === 'alpha'), house: r.house !== false, sym: String(p.sym).toUpperCase(), entry, qty: q,
          since: num(p.since), snap: num(p.last), stop: num(p.stop), take: num(p.take), sizePct: num(r.sizePct), rank: num(r.rank) || 99 });
      }
    }
    return rows;
  }
  // entry fills at the CLOSE of the candle `since` opens (API.md fill rules), so the position is open from since + 1 h
  const openedAt = (p) => (p.since != null ? p.since + 3600 : null);
  function mark(p) {
    const lp = prices.get(p.sym), last = lp ? lp.last : p.snap, live = !!lp;
    const pnl = last != null ? p.qty * (last - p.entry) : null, pp = last != null ? (last / p.entry - 1) * 100 : null;
    return { last, live, pnl, pp, size: p.qty * p.entry, toStop: p.stop != null && last ? (p.stop / last - 1) * 100 : null, toTake: p.take != null && last ? (p.take / last - 1) * 100 : null };
  }

  /* "Where the agents are now": agent rail (count + live unrealized) + the positions table / cards */
  function posMount(root, o = {}) {
    const S = { rows: [], sel: o.sel || 'all', more: false, desk: null, unwatch: null, prev: new Map(), feed: null };
    root.classList.add('gx-pos');
    root.innerHTML = `<div class="gx-pos__bar"><span class="gx-pos__sum" data-p-sum><span class="gx-sk" style="width:260px"></span></span><span class="gx-pos__src" data-p-src><i class="gx-dot gx-dot--off"></i>Reading Lighter…</span></div>
      <div class="gx-pos__grid"><div class="gx-rail" role="tablist" aria-label="Agent" data-p-rail></div><div class="gx-pos__main" data-p-main>${'<div class="gx-sk-row"></div>'.repeat(6)}</div></div>
      <p class="gx-pos__note" data-p-note></p>`;
    const $ = (s) => root.querySelector(s);
    const agents = () => { const ids = [...new Set(S.rows.map((r) => r.agent))]; const order = (S.desk && S.desk.agents || []).map((a) => (a.raw || a).id); return [...new Set([...HOUSE.filter((h) => order.includes(h)), ...order])].filter((id) => o.house === false || HOUSE.includes(id) || ids.includes(id)); };
    function totals(list) { let pnl = 0, size = 0, n = 0, live = 0; list.forEach((p) => { const m = mark(p); if (m.pnl != null) { pnl += m.pnl; size += m.size; n++; if (m.live) live++; } }); return { pnl, size, n, live, pp: size ? pnl / size * 100 : null }; }
    function rail() {
      const box = $('[data-p-rail]'); const ids = agents();
      const item = (id, label, list, icon) => { const t = totals(list); return `<button type="button" role="tab" class="gx-rail__i${S.sel === id ? ' is-on' : ''}" data-p-ag="${esc(id)}" aria-selected="${S.sel === id}">
        <span class="gx-rail__ic${id === 'alpha' ? ' is-ai' : ''}">${icon}</span><span class="gx-rail__n"><b>${esc(label)}</b><small>${list.length} open</small></span>
        <span class="gx-rail__v ${tone(t.pnl)}" data-p-tot="${esc(id)}">${list.length ? usd(t.pnl) : '–'}</span></button>`; };
      box.innerHTML = item('all', 'All agents', S.rows, '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/></svg>')
        + ids.map((id) => item(id, agName(id, (S.rows.find((r) => r.agent === id) || {}).name), S.rows.filter((r) => r.agent === id), agIcon(id) || '<i></i>')).join('');
    }
    function list() {
      let l = S.sel === 'all' ? S.rows.slice() : S.rows.filter((r) => r.agent === S.sel);
      l.sort((a, b) => (mark(b).pnl ?? -1e12) - (mark(a).pnl ?? -1e12));   // ordered once per render, never on a tick (rows must not jump)
      return l;
    }
    // phones show the top 5 (each position is a card there), wider screens the top 10; the button reveals the rest
    function main() {
      const CAP = matchMedia('(max-width: 760px)').matches ? Math.min(5, o.cap || 10) : (o.cap || 10);
      const box = $('[data-p-main]'), l = list();
      if (!S.rows.length) {
        box.innerHTML = `<div class="gx-empty"><span class="gx-empty__ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/></svg></span><b>Nobody is in a trade right&nbsp;now.</b><p>The agents scan every market at each hourly close. <span data-p-next></span></p></div>`;
        return;
      }
      const shown = S.more || S.sel !== 'all' ? l : l.slice(0, CAP), now = Date.now() / 1000;
      const row = (p) => { const m = mark(p), oa = openedAt(p); return `<tr data-k="${esc(p.key)}">
        <td class="gx-c-ag"><a href="${HOUSE.includes(p.agent) ? '/agents/' + p.agent : '/app#agent/' + encodeURIComponent(p.agent)}"><span class="gx-mini${p.ai ? ' is-ai' : ''}">${agIcon(p.agent)}</span>${esc(p.name)}</a></td>
        <td class="gx-c-mk"><b>${esc(p.sym)}</b><span class="gx-side">Long</span></td>
        <td class="num">${price(p.entry)}<small>${oa ? hm(oa) + ' UTC' : ''}</small></td>
        <td class="num gx-live" data-f="last">${price(m.last)}<small data-f="risk">${risk(m)}</small></td>
        <td class="num">${usd0(m.size)}<small>${p.sizePct != null ? p.sizePct + '% of book' : 'paper'}</small></td>
        <td class="num" data-f="held">${oa ? held(now - oa) : '–'}</td>
        <td class="num gx-c-pnl"><b class="${tone(m.pnl)}" data-f="pnl">${usd(m.pnl)}</b><small class="${tone(m.pp)}" data-f="pp">${pct(m.pp)}</small></td></tr>`; };
      const card = (p) => { const m = mark(p), oa = openedAt(p); return `<li data-k="${esc(p.key)}"><div class="gx-pc__h"><span class="gx-mini${p.ai ? ' is-ai' : ''}">${agIcon(p.agent)}</span><b>${esc(p.sym)}</b><span class="gx-side">Long</span><span class="gx-pc__ag">${esc(p.name)}</span></div>
        <div class="gx-pc__pnl"><b class="${tone(m.pnl)}" data-f="pnl">${usd(m.pnl)}</b><small class="${tone(m.pp)}" data-f="pp">${pct(m.pp)}</small></div>
        <dl class="gx-pc__g"><div><dt>Entry</dt><dd>${price(p.entry)}</dd></div><div><dt>Live</dt><dd data-f="last">${price(m.last)}</dd></div><div><dt>Size</dt><dd>${usd0(m.size)}</dd></div><div><dt>Held</dt><dd data-f="held">${oa ? held(now - oa) : '–'}</dd></div></dl>
        <p class="gx-pc__r" data-f="risk">${risk(m)}</p></li>`; };
      box.innerHTML = `<div class="gx-ptbl-wrap"><table class="gx-ptbl"><thead><tr><th scope="col">Agent</th><th scope="col">Market</th><th scope="col" class="num">Entry</th><th scope="col" class="num">Live price</th><th scope="col" class="num">Size</th><th scope="col" class="num">Held</th><th scope="col" class="num">Unrealized</th></tr></thead>
        <tbody>${shown.map(row).join('')}</tbody></table></div><ul class="gx-pcards">${shown.map(card).join('')}</ul>
        ${S.sel === 'all' && l.length > CAP ? `<button class="gx-more" type="button" data-p-more>${S.more ? 'Show the top ' + CAP : `Show all ${l.length} positions`}</button>` : ''}`;
    }
    function risk(m) {
      const s = m.toStop != null ? `stop ${pct(m.toStop, 1)}` : '', t = m.toTake != null ? `target ${pct(m.toTake, 1)}` : '';
      return [s, t].filter(Boolean).join(' · ') || 'exit by rule';
    }
    function summary() {
      const t = totals(S.rows), mk = new Set(S.rows.map((r) => r.sym)).size;
      $('[data-p-sum]').innerHTML = S.rows.length ? `<b>${S.rows.length}</b> open ${S.rows.length === 1 ? 'position' : 'positions'} <span>·</span> <b>${mk}</b> ${mk === 1 ? 'market' : 'markets'} <span>·</span> unrealized <b class="${tone(t.pnl)}" data-p-all>${usd(t.pnl)}</b> <small class="${tone(t.pp)}" data-p-allp>${pct(t.pp)}</small>` : '<b>0</b> open positions';
      const src = $('[data-p-src]');
      if (!PX.at) { src.innerHTML = '<i class="gx-dot gx-dot--off"></i>Reading Lighter…'; return; }
      src.innerHTML = PX.src === 'lighter' ? `<i class="gx-dot"></i>Live Lighter prices · ${hms(PX.at)} UTC` : `<i class="gx-dot gx-dot--vio"></i>Engine prices (30 s cache) · ${hms(PX.at)} UTC`;
    }
    function note() {
      const f = S.feed, d = f && !f.realtime ? Math.round((f.delaySec || 900) / 60) : 0;
      $('[data-p-note]').innerHTML = `Positions are the desk's own book${d ? `, as visitors see it (${d} min late)` : ''}. Prices are re-read from Lighter every few seconds; unrealized PnL = size × move since entry, on paper, before the exit fill. Long only, no&nbsp;leverage.`;
    }
    // tick: update numbers in place (no re-render, no layout shift); flash a cell when its price moves
    function tick() {
      if (!S.rows.length) { summary(); return; }
      const now = Date.now() / 1000, byKey = new Map(S.rows.map((r) => [r.key, r]));
      root.querySelectorAll('[data-k]').forEach((el) => {
        const p = byKey.get(el.dataset.k); if (!p) return;
        const m = mark(p), oa = openedAt(p);
        const set = (f, html, cls) => el.querySelectorAll(`[data-f="${f}"]`).forEach((n) => { if (n.innerHTML !== html) n.innerHTML = html; if (cls != null) n.className = cls; });
        const lastEl = el.querySelector('[data-f="last"]'), was = S.prev.get(p.key);
        if (lastEl) { const t = lastEl.firstChild; const txt = price(m.last); if (t && t.nodeType === 3) { if (t.nodeValue !== txt) t.nodeValue = txt; } else lastEl.textContent = txt; }
        set('risk', risk(m)); set('pnl', usd(m.pnl), tone(m.pnl)); set('pp', pct(m.pp), tone(m.pp)); if (oa) set('held', held(now - oa));
        if (was != null && m.last != null && m.last !== was && !REDUCE) { el.classList.remove('gx-up', 'gx-down'); void el.offsetWidth; el.classList.add(m.last > was ? 'gx-up' : 'gx-down'); }
        if (m.last != null) S.prev.set(p.key, m.last);
      });
      agents().concat('all').forEach((id) => { const n = root.querySelector(`[data-p-tot="${id}"]`); if (!n) return; const l = id === 'all' ? S.rows : S.rows.filter((r) => r.agent === id); const t = totals(l); n.textContent = l.length ? usd(t.pnl) : '–'; n.className = 'gx-rail__v ' + tone(t.pnl); });
      summary();
    }
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-p-ag]'); if (b) { S.sel = b.dataset.pAg; S.more = false; rail(); main(); return; }
      if (e.target.closest('[data-p-more]')) { S.more = !S.more; main(); }
    });
    root.addEventListener('keydown', (e) => { const t = e.target.closest('[data-p-ag]'); if (!t || !/^Arrow(Up|Down|Left|Right)$/.test(e.key)) return; const bs = [...root.querySelectorAll('[data-p-ag]')], i = bs.indexOf(t), n = bs[(i + (/Down|Right/.test(e.key) ? 1 : bs.length - 1)) % bs.length]; e.preventDefault(); n.focus(); n.click(); });
    S.unwatch = prices.watch(root, tick);
    setInterval(() => { if (!D.hidden && S.rows.length) root.querySelectorAll('[data-k]').forEach((el) => { const p = S.rows.find((r) => r.key === el.dataset.k); const oa = p && openedAt(p); if (oa) el.querySelectorAll('[data-f="held"]').forEach((n) => { const t = held(Date.now() / 1000 - oa); if (n.textContent !== t) n.textContent = t; }); }); }, 30000);
    return {
      set(desk) {
        S.desk = desk; S.feed = desk && desk.feed; S.rows = openList(desk, o);
        if (S.sel !== 'all' && !agents().includes(S.sel)) S.sel = 'all';
        rail(); main(); summary(); note(); tick();
        const nx = root.querySelector('[data-p-next]'); if (nx && desk && desk.nextTick) countdown(nx, () => desk.nextTick, { short: true });
      },
      select(id) { S.sel = id; S.more = false; rail(); main(); tick(); },
    };
  }

  /* ---------- next tick: "Agents scanning… mm:ss" ---------- */
  const cds = new Set();
  function countdown(el, getNext, o = {}) {
    if (!el) return;
    for (const c of cds) if (c.el === el) cds.delete(c);
    cds.add({ el, getNext, o }); paintCd();
  }
  function paintCd() {
    const now = Date.now();
    cds.forEach((c) => {
      if (!c.el.isConnected) { cds.delete(c); return; }
      const nt = num(c.getNext()); let html;
      if (nt == null) html = c.o.short ? '' : '<i class="gx-dot gx-dot--off"></i>Waiting for the desk';
      else {
        const left = Math.round(nt - now / 1000);
        if (left > 0) { const m = Math.floor(left / 60), s = left % 60, t = m >= 60 ? `${Math.floor(m / 60)}:${pad(m % 60)}:${pad(s)}` : `${pad(m)}:${pad(s)}`; html = c.o.short ? `Next scan in <b class="mono">${t}</b>.` : `<i class="gx-dot gx-dot--scan"></i>Agents scanning… <b class="mono">${t}</b>`; }
        else html = c.o.short ? 'Deciding now.' : '<i class="gx-dot gx-dot--scan"></i>Agents deciding <b class="mono">now</b>';
      }
      if (c.el.innerHTML !== html) c.el.innerHTML = html;
    });
  }
  setInterval(paintCd, 1000);

  /* ---------- fill sound: OFF by default, a soft WebAudio blip; the toggle is remembered ---------- */
  const SKEY = 'gwei:sound';
  let actx = null;
  const sound = {
    get on() { return store.get(SKEY, false) === true; },
    set(v) { store.set(SKEY, !!v); D.querySelectorAll('[data-sound]').forEach(paintSound); if (v) this.blip(true); D.dispatchEvent(new CustomEvent('gwei:sound', { detail: !!v })); },
    toggle() { this.set(!this.on); return this.on; },
    blip(force) {
      if (!force && !this.on) return;
      try {
        actx = actx || new (window.AudioContext || window.webkitAudioContext)();
        if (actx.state === 'suspended') actx.resume();
        const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(1320, t + 0.07);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.18);
      } catch (e) { /* no audio: silent */ }
    },
  };
  function paintSound(b) {
    const on = sound.on;
    b.setAttribute('aria-pressed', String(on)); b.classList.toggle('is-on', on);
    b.title = on ? 'Fill sound on (click to mute)' : 'Fill sound off (click for a soft blip on each new fill)';
    b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/>${on ? '<path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>' : '<path d="M16 9.5l5 5M21 9.5l-5 5"/>'}</svg><span class="sr">Fill sound ${on ? 'on' : 'off'}</span>`;
  }
  D.addEventListener('click', (e) => { const b = e.target.closest('[data-sound]'); if (b) { e.preventDefault(); sound.toggle(); } });
  const soundButtons = () => D.querySelectorAll('[data-sound]').forEach(paintSound);

  /* ---------- typewriter (instant with reduced motion; the full text is always in the DOM for screen readers) ---------- */
  function type(el, text) {
    if (!el) return;
    text = String(text || '');
    if (el.dataset.tw === text) return;
    el.dataset.tw = text;
    // the full text sits invisibly under the typed copy, so the block has its final height from the first frame (no shift)
    el.innerHTML = `<span class="sr">${esc(text)}</span><span class="gx-tw-box" aria-hidden="true"><span class="gx-tw-ghost">${esc(text)}</span><span class="gx-tw"></span></span>`;
    const out = el.querySelector('.gx-tw');
    if (REDUCE || !text) { out.textContent = text; return; }
    const step = Math.max(8, Math.min(26, 1500 / Math.max(1, text.length)));
    let i = 0; out.classList.add('is-typing');
    const run = () => { if (el.dataset.tw !== text) return; i = Math.min(text.length, i + (text.length > 160 ? 2 : 1)); out.textContent = text.slice(0, i); if (i < text.length) setTimeout(run, step); else out.classList.remove('is-typing'); };
    run();
  }

  /* ---------- ALPHA's latest decision (/api/ai/calls?limit=1): the model's own view + its calls ---------- */
  function alphaMount(el) {
    if (!el) return;
    el.classList.add('gx-alpha');
    el.innerHTML = `<span class="gx-alpha__ic">${agIcon('alpha') || ''}</span><div class="gx-alpha__b"><span class="gx-alpha__k">ALPHA · latest decision <span data-a-when></span></span><p class="gx-alpha__t" data-a-view><span class="gx-sk" style="width:70%"></span></p><span class="gx-alpha__calls" data-a-calls></span></div><a class="gx-alpha__go" href="/agents/alpha">Input + raw answer<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>`;
    const arr = (v) => { if (Array.isArray(v)) return v; try { return JSON.parse(v || '[]'); } catch (e) { return []; } };
    async function load() {
      let c = null;
      try { const j = await api('/ai/calls?limit=1', { fallback: false }); c = (j.calls || [])[0] || null; } catch (e) { c = null; }
      const v = el.querySelector('[data-a-view]'), w = el.querySelector('[data-a-when]'), k = el.querySelector('[data-a-calls]');
      if (!c) { v.textContent = 'ALPHA joins live from the first fresh hour; its first decision shows up here.'; w.textContent = ''; k.innerHTML = ''; return; }
      const hour = num(c.hour), closed = num(c.closedAt) || (hour != null ? hour + 3600 : null);
      w.textContent = closed ? `· hour closed ${hm(closed)} UTC` : '';
      type(v, '“' + String(c.view || 'No view given.').trim() + '”');
      const buy = arr(c.buy).map((x) => x && x.sym).filter(Boolean), sell = arr(c.sell).map((x) => x && x.sym).filter(Boolean);
      k.innerHTML = [buy.length ? `<span class="gx-call gx-call--b">Buy ${buy.map(esc).join(', ')}</span>` : '', sell.length ? `<span class="gx-call gx-call--s">Sell ${sell.map(esc).join(', ')}</span>` : '', !buy.length && !sell.length ? '<span class="gx-call">Hold</span>' : ''].join('') + '<small>the model’s calls · the fills are the record</small>';
    }
    load(); setInterval(() => { if (!D.hidden) load(); }, 300000);
  }

  /* ---------- new fills: flash + optional blip ---------- */
  const seenFills = new Set(); let primed = false;
  // returns the ids that are new since the last call (none on the first call, so a page load never "rings")
  function newFills(ids) {
    const fresh = ids.filter((id) => id && !seenFills.has(id));
    fresh.forEach((id) => seenFills.add(id));
    if (!primed) { primed = true; return []; }
    if (fresh.length) sound.blip();
    return fresh;
  }

  window.GL = { fmt, store, api, HOUSE, prices, openList, mark, pos: { mount: posMount }, tick: { mount: countdown }, sound, soundButtons, type, alpha: { mount: alphaMount }, newFills, REDUCE };
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', soundButtons); else soundButtons();
})();
