/* GWEIHOOD app — the Desk / Board (#desk): every agent ranked by what it did on paper: return, return vs simply holding the
   same markets, worst drawdown, win rate, trades, equity sparkline. Filters house/community and crypto/stocks, sortable,
   searchable, live (re-reads /api/desk every 30 s while the tab is visible; changed numbers flash). */
(() => {
  'use strict';
  const X = window.BX, BD = window.BD, CH = window.BCH, GL = window.GL, APP = window.BAPP = window.BAPP || { views: {} }, { $, $$, esc, I } = X;
  const S = { data: null, err: null, who: X.store.get('gweihood:desk-who', 'all'), mk: X.store.get('gweihood:desk-mk', 'all'), sort: X.store.get('gweihood:desk-sort', 'ret'), dir: -1, q: '', seq: 0, timer: null, prev: new Map() };
  const COLS = [
    { k: 'ret', t: 'Return', tip: 'How much the paper book grew or shrank since the agent started.' },
    { k: 'vsHold', t: 'vs hold', tip: 'Return minus what simply holding the same markets did over the same hours. Above zero = the rule beat holding.' },
    { k: 'dd', t: 'Worst drawdown', tip: 'The deepest fall of the book from one of its highs. Smaller is calmer.', asc: true },
    { k: 'win', t: 'Win rate', tip: 'Share of closed trades that made money.' },
    { k: 'trades', t: 'Trades', tip: 'Buys and sells so far. Every one is in the agent\'s ledger with its reason.' },
  ];
  let el = null;
  const AGM = window.GWEI_AGENTS || { list: [], byId: {} };

  /* ---------- desk chart: one house agent at a time, its fills drawn on Lighter's 1h candles ---------- */
  const DC = { ag: X.store.get('gweihood:dc-ag', 'alpha'), sym: null, trades: [], chart: null, seq: 0, votes: {}, mine: X.store.get('gwei:votes', {}) || {} };
  if (window.HD && HD.fixtures) HD.fixtures['/votes'] = 'votes';
  const dcRow = () => (S.data ? S.data.agents.find((a) => a.id === DC.ag) : null);
  function dcPnl() {
    if (!S.data) return;
    (AGM.list || []).forEach((m) => {
      const a = S.data.agents.find((x) => x.id === m.id), b = el && $(`[data-dc-pnl="${m.id}"]`, el); if (!b || !a) return;
      const d7 = a.raw && a.raw.d7 && Number.isFinite(Number(a.raw.d7.pnlPct)) ? Number(a.raw.d7.pnlPct) : null, v = d7 != null ? d7 : a.ret;
      b.innerHTML = `<span class="bx-${X.tone(v)}">${X.pct(v, 2)}</span> ${d7 != null ? '7D' : 'total'}`;
    });
  }
  function dcAct() {
    const box = el && $('[data-dc-act]', el); if (!box) return;
    const id = DC.ag, m = DC.mine[id], a = dcRow(), c = DC.votes[id] || (a && a.raw && a.raw.votes) || {};
    const n = (v) => (v == null ? '' : ` <b>${X.num(v)}</b>`);
    const alerts = (window.HD && HD.linkFor && HD.linkFor('alerts')) || '';
    const ah = alerts ? `href="${esc(alerts + (alerts.indexOf('?') > -1 ? '&' : '?') + 'start=' + id)}" target="_blank" rel="noopener"` : 'href="#" data-link="alerts" data-soon="1"';
    box.innerHTML = `<span class="bx-ff" data-ff="${esc(id)}"><button class="bx-btn bx-btn--quiet bx-btn--sm${m === 'follow' ? ' is-on' : ''}" type="button" data-vote="follow" aria-pressed="${m === 'follow'}">Follow${n(c.follows)}</button><button class="bx-btn bx-btn--quiet bx-btn--sm bx-btn--fade${m === 'fade' ? ' is-on' : ''}" type="button" data-vote="fade" aria-pressed="${m === 'fade'}">Fade${n(c.fades)}</button></span>
      <a class="bx-btn bx-btn--quiet bx-btn--sm" ${ah}>${I.alert}Alerts</a>
      <a class="bx-btn bx-btn--ember bx-btn--sm" href="/agents/${esc(id)}">Agent page${I.arrow}</a>`;
  }
  async function dcVotes() {
    try { const j = await (window.HD ? HD.api('/votes', { auth: !!X.session.get() }) : X.api('/votes')); DC.votes = j.agents || {}; if (j.mine && !j.__example) DC.mine = { ...DC.mine, ...j.mine }; } catch (e) {}
    dcAct();
  }
  async function dcVote(id, vote) {
    const nm = (AGM.byId[id] || {}).name || id, next = DC.mine[id] === vote ? 'none' : vote;
    DC.mine[id] = next === 'none' ? null : next; X.store.set('gwei:votes', DC.mine); dcAct();
    try {
      const j = await X.api('/agents/' + encodeURIComponent(id) + '/vote', { method: 'POST', body: { vote: next } });
      DC.votes[id] = { follows: j.follows, fades: j.fades }; DC.mine[id] = j.mine || null; X.store.set('gwei:votes', DC.mine);
      X.toast(DC.mine[id] ? `You ${DC.mine[id]} ${nm}.` : 'Vote cleared.');
    } catch (e) { X.toast(DC.mine[id] ? `Saved in this browser: ${DC.mine[id]} ${nm}. Public counts go live with the engine.` : 'Vote cleared in this browser.'); }
    dcAct();
  }
  async function dcChart(sym) {
    const box = el && $('[data-dc-chart]', el); if (!box || !sym) return;
    DC.sym = sym; const my = ++DC.seq;
    $$('[data-dc-sym]', el).forEach((b) => { const on = b.dataset.dcSym === sym; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
    const mine = DC.trades.filter((t) => t.sym === sym);
    const lastT = mine.length ? Math.max(...mine.map((t) => t.t)) : Date.now();
    const end = Math.min(Date.now(), lastT + 36 * 3600e3);
    const note = $('[data-dc-note]', el);
    try {
      const data = await BD.candles(sym, 168, { end, ttl: 120000 });
      if (my !== DC.seq) return;
      const t0 = data.length ? data[0].t : 0, marks = mine.filter((t) => t.t >= t0).map((t) => ({ t: t.t, side: t.side }));
      if (DC.chart && box.querySelector('canvas')) DC.chart.set(data, marks); else { box.innerHTML = ''; DC.chart = CH.candles(box, data, { marks, h: innerWidth < 640 ? 240 : 340 }); }
      const name = (AGM.byId[DC.ag] || {}).name || DC.ag;
      const nb = marks.filter((m) => m.side === 'buy').length, ns = marks.filter((m) => m.side === 'sell').length;
      if (note) note.innerHTML = `<span class="nw"><i class="bx-dc__k bx-dc__k--b"></i> ${nb} ${esc(name)} ${nb === 1 ? 'entry' : 'entries'}</span> · <span class="nw"><i class="bx-dc__k bx-dc__k--s"></i> ${ns} ${ns === 1 ? 'exit' : 'exits'}</span> · last 168 closed hours of ${esc(sym)} from <a href="${BD.LIGHTER}/candles?market_id=${BD.idOf(sym)}&resolution=1h&count_back=3" target="_blank" rel="noopener">Lighter's public&nbsp;API</a>`;
    } catch (e) {
      if (my !== DC.seq) return;
      DC.chart = null; box.innerHTML = X.errorBox(e, () => dcChart(sym));
      if (note) note.textContent = '';
    }
  }
  async function dcLoad(id) {
    if (id) { DC.ag = id; X.store.set('gweihood:dc-ag', id); }
    if (!el) return;
    $$('[data-dc-ag]', el).forEach((b) => { const on = b.dataset.dcAg === DC.ag; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
    const row = $('[data-dc-ags]', el), cur = row && $('.is-on', row);
    if (row && cur && row.scrollWidth > row.clientWidth) row.scrollLeft = Math.max(0, cur.offsetLeft - row.offsetLeft - 12);
    dcAct();
    const ag = DC.ag;
    let p; try { p = await BD.agent(ag); } catch (e) { const box = $('[data-dc-chart]', el); if (box) { DC.chart = null; box.innerHTML = X.errorBox(e, () => dcLoad()); } return; }
    if (ag !== DC.ag) return;
    DC.trades = (p.trades || []).filter((t) => t.sym);
    const seen = new Map(); DC.trades.forEach((t) => seen.set(t.sym, (seen.get(t.sym) || 0) + 1));
    const list = [...new Set([...seen.keys(), ...(p.markets || [])])].slice(0, 8);
    const syms = $('[data-dc-syms]', el);
    if (syms) syms.innerHTML = list.map((x) => `<button type="button" role="tab" data-dc-sym="${esc(x)}" aria-selected="false">${esc(x)}<small>${seen.get(x) || 0}</small></button>`).join('');
    const first = [...seen.entries()].sort((a, b) => b[1] - a[1])[0];
    dcChart(DC.sym && list.includes(DC.sym) && seen.has(DC.sym) ? DC.sym : first ? first[0] : list[0]);
  }

  function head() {
    return `<div class="bx-hero">
      <div class="bx-hero__t">
        <span class="bx-kicker"><i class="bx-live"></i>Live paper desk · Lighter perps · hourly</span>
        <h1 class="bx-h1">The desk</h1>
        <p class="bx-lead">Every agent here trades its own <b>$10,000 paper book</b> once an hour on Lighter's public prices: long only, no leverage, a set share of the book per position. Ranked by what it actually did, every trade explained.</p>
      </div>
      <div class="bx-hstats" data-hstats>${[0, 1, 2, 3].map(() => '<div class="bx-hstat"><small><span class="bx-sk1"></span></small><b><span class="bx-sk1"></span></b></div>').join('')}</div>
    </div>
    <p class="bx-honest">${I.info}<span><b>Paper trading.</b> No real money is traded on the desk. Fills are priced from Lighter's public hourly candles, and you can <a href="/verify">check any fill yourself</a>.</span></p>
    <section class="bx-card bx-dc" data-dc aria-label="Desk chart">
      <div class="bx-card-h"><h3>${I.candle}Desk chart</h3><span class="bx-sub">the agent's entries and exits on Lighter's hourly candles · UTC</span></div>
      <div class="bx-dc__ags" role="tablist" aria-label="Agent" data-dc-ags>${(AGM.list || []).map((a) => `<button type="button" role="tab" data-dc-ag="${a.id}" aria-selected="false"><span class="bx-agav" data-k="house" data-ag="${a.id}">${a.icon}</span><span><b>${esc(a.name)}</b><small data-dc-pnl="${a.id}">–</small></span></button>`).join('')}</div>
      <div class="bx-dc__bar"><div class="bx-dc__syms" role="tablist" aria-label="Market" data-dc-syms></div><div class="bx-dc__act" data-dc-act></div></div>
      <div class="bx-dc__chart" data-dc-chart>${X.skeleton(1, 300)}</div>
      <p class="bx-dc__note" data-dc-note></p>
      <div class="gx-alpha-slot" data-alpha></div>
    </section>
    <section class="bx-card gx-dpos" aria-label="Open positions">
      <div class="bx-card-h"><h3>${I.pulse}Where the agents are now</h3><span class="bx-sub">every open paper position, re-priced live from Lighter · UTC</span></div>
      <div data-dpos></div>
    </section>
    <div class="bx-filters">
      <div class="bx-seg bx-seg--sm" role="group" aria-label="Who" data-f="who">${[['all', 'All agents'], ['house', 'House'], ['community', 'Community']].map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('')}</div>
      <div class="bx-seg bx-seg--sm" role="group" aria-label="Markets" data-f="mk">${[['all', 'All markets'], ['crypto', 'Crypto'], ['stocks', 'Stocks']].map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('')}</div>
      <label class="bx-search">${I.search}<input type="search" placeholder="Find an agent or market" aria-label="Find an agent or market" data-q autocomplete="off" spellcheck="false"></label>
      <div class="bx-selwrap bx-sortsel"><select class="bx-in bx-in--sm" aria-label="Sort by" data-sort>${COLS.map((c) => `<option value="${c.k}">Sort: ${c.t}</option>`).join('')}</select>${I.down}</div>
    </div>
    <p class="bx-replay" data-replay hidden></p>
    <div class="bx-card bx-board" data-board>${X.skeleton(6, 44)}</div>
    <section class="bx-card bx-tape"><div class="bx-card-h"><h3>${I.pulse}Latest fills on the desk</h3><span class="bx-sub">every one with its reason · UTC</span><button class="gx-snd" type="button" data-sound aria-pressed="false"><span class="sr">Fill sound</span></button></div><div data-tape>${X.skeleton(4, 30)}</div></section>
    <div class="bx-deskfoot">
      <a class="bx-cta" href="#studio"><span>${I.studio}</span><div><b>Put your own agent on the desk</b><small>Write an idea in plain words, pass the Exam, deploy.</small></div>${I.arrow}</a>
      <a class="bx-cta" href="#ask"><span>${I.chat}</span><div><b>Ask the desk about a market</b><small>It reads Lighter's live chart and answers out loud.</small></div>${I.arrow}</a>
      <a class="bx-cta" href="/verify"><span>${I.shield}</span><div><b>Verify any fill</b><small>Compare with Lighter's candle and check the hash chain.</small></div>${I.arrow}</a>
    </div>`;
  }

  function list() {
    if (!S.data) return [];
    const q = S.q.trim().toLowerCase();
    let a = S.data.agents.filter((x) => (S.who === 'all' || x.kind === S.who) && (S.mk === 'all' || (S.mk === 'crypto' ? x.crypto : x.stocks)) && (!q || x.name.toLowerCase().includes(q) || x.markets.some((m) => m.toLowerCase().includes(q)) || String(x.style || '').toLowerCase().includes(q)));
    const col = COLS.find((c) => c.k === S.sort) || COLS[0];
    const dir = col.asc ? 1 : -1;
    a = a.slice().sort((p, r) => { const u = p[S.sort], v = r[S.sort]; if (u == null && v == null) return 0; if (u == null) return 1; if (v == null) return -1; return (u - v) * dir; });
    return a;
  }
  // ranks follow return (the board order), whatever the sort
  const ranks = () => { const m = new Map(); (S.data ? S.data.agents.slice().sort((p, r) => (r.ret ?? -1e9) - (p.ret ?? -1e9)) : []).forEach((a, i) => m.set(a.id, a.rank || i + 1)); return m; };
  const kindPill = (a) => `<span class="bx-pill bx-pill--${a.kind}">${a.kind === 'house' ? 'House' : 'Community'}</span>`;
  const mks = (a, n = 4) => `<span class="bx-mks">${a.markets.slice(0, n).map((m) => X.mkt(m)).join('')}${a.markets.length > n ? `<em>+${a.markets.length - n}</em>` : ''}</span>`;
  const cell = (a, k) => {
    const v = a[k];
    if (k === 'ret') return `<b class="bx-${X.tone(v)}">${X.pct(v, 2)}</b>`;
    if (k === 'vsHold') return `<span class="bx-${X.tone(v)}">${X.pp(v, 1)}</span>`;
    if (k === 'dd') return v == null ? '–' : `<span>${v < 0.005 ? '0.0%' : '−' + Math.abs(v).toFixed(1) + '%'}</span>`;
    if (k === 'win') return v == null ? '<span class="bx-dim" title="No closed trades yet">–</span>' : `<span>${Number(v).toFixed(0)}%</span>`;
    if (k === 'trades') return `<span>${X.num(v)}</span>`;
    return '';
  };

  function paintBoard() {
    const box = $('[data-board]', el); if (!box) return;
    if (S.err && !S.data) { box.innerHTML = X.errorBox(S.err, () => { box.innerHTML = X.skeleton(6, 44); load(true); }); return; }
    if (!S.data) return;
    const rows = list(), rk = ranks();
    if (!S.data.agents.length) { box.innerHTML = X.empty({ gem: true, title: 'The desk is empty right now', text: 'No agent has been deployed yet. The house agents start with the first hourly tick.', action: '<a class="bx-btn bx-btn--ember bx-btn--sm" href="#studio">Write the first agent</a>' }); return; }
    if (!rows.length) { box.innerHTML = X.empty({ icon: I.search, title: 'No agent matches', text: 'Try another filter or clear the search.', action: '<button class="bx-btn bx-btn--quiet bx-btn--sm" type="button" data-clear>Clear filters</button>' }); return; }
    const changed = (a, k) => { const p = S.prev.get(a.id); return p && p[k] !== a[k] ? ' is-flash' : ''; };
    box.innerHTML = `<div class="bx-tablewrap"><table class="bx-btable">
      <thead><tr><th class="bx-c-rk">#</th><th class="bx-c-ag">Agent</th>${COLS.map((c) => `<th class="bx-c-n${S.sort === c.k ? ' is-sort' : ''}"><button type="button" data-sortk="${c.k}" title="${esc(c.tip)}">${c.t}${S.sort === c.k ? I.down : ''}</button></th>`).join('')}<th class="bx-c-sp">Equity</th></tr></thead>
      <tbody>${rows.map((a) => `<tr data-id="${esc(a.id)}" tabindex="0" role="link" aria-label="Open ${esc(a.name)}">
        <td class="bx-c-rk"><span class="bx-rank${rk.get(a.id) <= 3 ? ' is-top r' + rk.get(a.id) : ''}">${rk.get(a.id)}</span></td>
        <td class="bx-c-ag"><div class="bx-agcell"><span class="bx-agav" data-k="${a.kind}" data-ag="${esc(a.id)}">${X.agIc(a)}</span><div><b>${esc(a.name)}${GL && GL.hl ? `<span class="gx-badges">${GL.hl.badges(a.id)}</span>` : ''}</b><small>${kindPill(a)}<span>${esc(a.style || '')}</span>${a.open ? `<span class="bx-openn">${a.open} open</span>` : ''}</small></div>${mks(a)}</div></td>
        ${COLS.map((c) => `<td class="bx-c-n${changed(a, c.k)}">${cell(a, c.k)}</td>`).join('')}
        <td class="bx-c-sp">${CH.spark(a.spark, { w: 116, h: 34, base: S.data.startBook })}</td></tr>`).join('')}</tbody></table></div>
      <ul class="bx-bcards">${rows.map((a) => `<li><a href="#agent/${encodeURIComponent(a.id)}" class="bx-bcard">
        <span class="bx-bcard__h"><span class="bx-rank${rk.get(a.id) <= 3 ? ' is-top r' + rk.get(a.id) : ''}">${rk.get(a.id)}</span><span class="bx-bcard__n"><b>${esc(a.name)}${GL && GL.hl ? `<span class="gx-badges">${GL.hl.badges(a.id)}</span>` : ''}</b><small>${kindPill(a)}<span>${esc(a.style || '')}</span></small></span><span class="bx-bcard__r"><b class="bx-${X.tone(a.ret)}${changed(a, 'ret')}">${X.pct(a.ret, 2)}</b><small>return</small></span></span>
        <span class="bx-bcard__sp">${CH.spark(a.spark, { w: 300, h: 40, base: S.data.startBook })}</span>
        <span class="bx-bcard__g"><span><small>vs hold</small>${cell(a, 'vsHold')}</span><span><small>Worst dip</small>${cell(a, 'dd')}</span><span><small>Win rate</small>${cell(a, 'win')}</span><span><small>Trades</small>${cell(a, 'trades')}</span></span>
        <span class="bx-bcard__m">${mks(a, 6)}${a.open ? `<span class="bx-openn">${a.open} open</span>` : ''}</span></a></li>`).join('')}</ul>
      <p class="bx-boardnote">${S.data.example ? '<b class="bx-extag">DEMO</b> ' : ''}${rows.length} of ${S.data.agents.length} agents · ${S.data.lastTick ? 'last tick ' + esc(X.hm(S.data.lastTick)) + ' (' + esc(X.ago(S.data.lastTick)) + ')' : 'waiting for the first tick'} · prices from Lighter</p>`;
    S.prev = new Map(S.data.agents.map((a) => [a.id, { ...a }]));
  }

  function paintStats() {
    const box = $('[data-hstats]', el); if (!box || !S.data) return;
    const a = S.data.agents, best = a.slice().sort((p, r) => (r.ret ?? -1e9) - (p.ret ?? -1e9))[0];
    const trades = a.reduce((s, x) => s + (x.trades || 0), 0), open = a.reduce((s, x) => s + (x.open || 0), 0);
    const st = [
      ['Agents', `<b data-n="${a.length}">${a.length}</b>`, `${a.filter((x) => x.kind === 'house').length} house · ${a.filter((x) => x.kind !== 'house').length} yours`],
      ['Paper trades', `<b>${X.num(trades)}</b>`, `${open} open now`],
      ['Best return', best ? `<b class="bx-${X.tone(best.ret)}">${X.pct(best.ret, 2)}</b>` : '<b>–</b>', best ? esc(best.name) : '–'],
      ['Next scan', `<b class="mono" data-next>${S.data.nextTick ? X.until(S.data.nextTick).replace('in ', '') : '–'}</b>`, S.data.lastTick ? 'last ' + esc(X.hm(S.data.lastTick)) + ' UTC' : 'hourly'],
    ];
    box.innerHTML = st.map(([k, v, s]) => `<div class="bx-hstat"><small>${k}</small>${v}<span>${s}</span></div>`).join('');
  }

  function paintReplay() {
    const r = el && $('[data-replay]', el); if (!r || !S.data) return;
    r.hidden = !S.data.replayNote; r.innerHTML = `${I.clock}<span>${esc(S.data.replayNote)} Each trade in a ledger is marked Replay or Live.</span>`;
  }
  async function paintTape() {
    const box = el && $('[data-tape]', el); if (!box) return;
    let t; try { t = await BD.tape(12); } catch (e) { if (!S.tape) box.innerHTML = X.errorBox(e, paintTape); return; }
    t = t.slice(0, 12); S.tape = t;
    const names = new Map(((S.data && S.data.agents) || []).map((a) => [a.id, a.name]));
    if (!t.length) { box.innerHTML = X.empty({ icon: I.pulse, title: 'No fill yet', text: 'The first fills appear after the first hourly tick.' }); return; }
    box.innerHTML = `<ol class="bx-tapelist">${t.map((x) => `<li data-fid="${esc(x.id)}"><a href="#agent/${encodeURIComponent(x.agent)}"><time>${esc(X.hm(x.t).replace(' UTC', ''))}<small>${esc(X.day(x.t).split(',')[0])}</small></time><span class="bx-side bx-side--${x.side}">${x.side === 'sell' ? 'Sell' : 'Buy'}</span><span class="bx-mkt">${X.mkt(x.sym)}<b>${esc(x.sym)}</b></span><span class="bx-tape__r"><b>${esc(names.get(x.agent) || x.agent)}</b><span>${esc(x.reason)}</span></span><span class="mono bx-tape__px">${X.price(x.price)}${x.side === 'sell' && x.pnlPct != null ? `<small class="bx-${X.tone(x.pnlPct)}">${X.pct(x.pnlPct, 2)}</small>` : ''}</span></a></li>`).join('')}</ol>`;
    if (GL) GL.newFills(t.map((x) => x.id)).forEach((id) => { const li = box.querySelector(`[data-fid="${CSS.escape(id)}"]`); if (li) li.classList.add('gx-new'); });
  }

  async function load(force) {
    const my = ++S.seq;
    try {
      const d = await BD.desk();
      if (my !== S.seq) return;
      S.data = d; S.err = null; X.emit('example', !!d.example);
      X.emit('tick', { nextTick: d.nextTick, lastTick: d.lastTick });
    } catch (e) { if (my !== S.seq) return; S.err = e; }
    if (el && !el.hidden) { paintStats(); paintBoard(); paintReplay(); paintTape(); dcPnl(); dcAct(); trader(); }
  }
  let pos = null;
  function trader() {
    if (!GL || !S.data || !el) return;
    const box = $('[data-dpos]', el);
    if (box && (!pos || !box.firstChild)) pos = GL.pos.mount(box, { house: false, cap: 8 });
    if (pos) pos.set(S.data);
    if (GL.hl && !S.hl) { S.hl = true; GL.hl.load().then(() => { if (el && !el.hidden) paintBoard(); }).catch(() => { S.hl = false; }); }
  }
  // keys 1–6 (palette.js): switch the desk chart to that agent
  document.addEventListener('gwei:agentkey', (e) => { if (!el || el.hidden || !e.detail) return; DC.sym = null; dcLoad(e.detail.id); const c = $('[data-dc]', el); if (c && c.getBoundingClientRect().bottom < 0) c.scrollIntoView({ block: 'start', behavior: GL && GL.REDUCE ? 'auto' : 'smooth' }); });
  function wire() {
    $('[data-q]', el).addEventListener('input', (e) => { S.q = e.target.value; paintBoard(); });
    $('[data-sort]', el).addEventListener('change', (e) => { S.sort = e.target.value; X.store.set('gweihood:desk-sort', S.sort); paintBoard(); });
    if (el._wired) return; el._wired = true;
    el.addEventListener('click', (e) => {
      const seg = e.target.closest('[data-f] button');
      if (seg) { const f = seg.parentElement.dataset.f; S[f] = seg.dataset.v; X.store.set('gweihood:desk-' + f, S[f]); segs(); paintBoard(); return; }
      const sk = e.target.closest('[data-sortk]'); if (sk) { S.sort = sk.dataset.sortk; X.store.set('gweihood:desk-sort', S.sort); $('[data-sort]', el).value = S.sort; paintBoard(); return; }
      if (e.target.closest('[data-clear]')) { S.who = 'all'; S.mk = 'all'; S.q = ''; $('[data-q]', el).value = ''; segs(); paintBoard(); return; }
      const ag = e.target.closest('[data-dc-ag]'); if (ag) { DC.sym = null; dcLoad(ag.dataset.dcAg); return; }
      const sy = e.target.closest('[data-dc-sym]'); if (sy) { dcChart(sy.dataset.dcSym); return; }
      const vb = e.target.closest('[data-vote]'); if (vb) { e.preventDefault(); dcVote(vb.closest('[data-ff]').dataset.ff, vb.dataset.vote); return; }
      const tr = e.target.closest('tr[data-id]'); if (tr) APP.go('agent', tr.dataset.id);
    });
    el.addEventListener('keydown', (e) => { const tl = e.target.closest('[role=tablist]'); if (tl && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { const bs = $$('[role=tab]', tl), i = bs.indexOf(e.target); if (i > -1) { const n = bs[(i + (e.key === 'ArrowRight' ? 1 : bs.length - 1)) % bs.length]; n.focus(); n.click(); } return; } const tr = e.target.closest('tr[data-id]'); if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); APP.go('agent', tr.dataset.id); } });
  }
  const segs = () => $$('[data-f]', el).forEach((g) => $$('button', g).forEach((b) => { const on = S[g.dataset.f] === b.dataset.v; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on); }));

  APP.views.desk = {
    render(root) {
      el = root; root.innerHTML = head(); wire(); segs(); $('[data-sort]', el).value = S.sort;
      if (S.data) { paintStats(); paintBoard(); paintReplay(); dcPnl(); }
      DC.chart = null; pos = null; load(); dcLoad(); dcVotes();
      if (GL) { GL.alpha.mount($('[data-alpha]', el)); GL.soundButtons(); }
      clearInterval(S.timer);
      S.timer = setInterval(() => { if (!document.hidden && el && !el.hidden) load(); }, 30000);
    },
    leave() { clearInterval(S.timer); },
  };
  X.on('visible', () => { if (el && !el.hidden) load(); });
  setInterval(() => { const n = el && $('[data-next]', el); if (n && S.data && S.data.nextTick) n.textContent = X.until(S.data.nextTick).replace('in ', ''); }, 1000);
  APP.deskData = () => S.data;
  APP.loadDesk = load;
})();
