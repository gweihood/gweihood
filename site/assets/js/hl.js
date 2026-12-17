/* GWEIHOOD highlights + badges (window.GL.hl). Classic script, after live.js.
   Cards: Best call today (the Record, scored at +1 h), Hot streak (consecutive winning closed trades), Biggest win (stats.bestPct),
   Most followed / Most backed (votes, signed backings). Each card shares as a PNG via BSHARE (honest "paper" wording).
   Data: /api/desk, /api/trades?limit=100, /api/agents/:id/record (6 house agents, lazy), /api/backers. Cached 5 min per tab. */
(() => {
  'use strict';
  const D = document, GL = window.GL; if (!GL) return;
  const { esc, pct, hm, price, agName, agIcon, num } = GL.fmt;
  const HOUSE = GL.HOUSE, TTL = 300000;
  const day0 = (t) => Math.floor(t / 86400) * 86400;
  const sv = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = {
    call: sv('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
    streak: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4.1 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5Z"/></svg>',
    win: sv('<path d="M8 4h8v4a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 3M16 6h3a3 3 0 0 1-3 3M12 12v4M8.5 20h7M10 16h4"/>'),
    follow: sv('<path d="M4 18c1.3-3 4-4.5 8-4.5s6.7 1.5 8 4.5"/><circle cx="12" cy="8" r="3.5"/>'),
    back: sv('<path d="M12 3l7 3v5c0 4.4-3 8-7 10-4-2-7-5.6-7-10V6z"/><path d="M9 12l2 2 4-4"/>'),
    share: sv('<path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>'),
  };
  const S = { data: null, busy: null, subs: new Set() };

  async function compute(desk) {
    const now = Date.now() / 1000;
    if (!desk) desk = await GL.api('/desk');
    const rows = (desk.agents || []).map((a) => a.raw || a).filter((a) => a.house !== false);
    const out = { at: Date.now(), day: day0(now), streaks: {}, best: null, bestScope: 'today', win: null, follow: null, back: null, paper: true };
    // Biggest win: the largest closed trade (stats.bestPct) on the desk
    rows.forEach((a) => { const b = num(a.stats && a.stats.bestPct); if (b != null && b > 0 && (!out.win || b > out.win.pct)) out.win = { agent: a.id, pct: b, closed: num(a.stats.closed) }; });
    // Most followed (votes) / most backed (signed backings, wallets then $GWEI weight)
    rows.forEach((a) => { const f = num(a.votes && a.votes.follows) || 0; if (f > 0 && (!out.follow || f > out.follow.n)) out.follow = { agent: a.id, n: f, fades: num(a.votes.fades) || 0 }; });
    try {
      const b = await GL.api('/backers', { fallback: false });
      const top = (b.agents || []).filter((x) => (x.wallets || 0) > 0).sort((x, y) => (y.weight || 0) - (x.weight || 0) || (y.wallets || 0) - (x.wallets || 0))[0];
      if (top) out.back = { agent: top.id, wallets: top.wallets, weight: num(top.weight) || 0, live: !!(b.token && b.token.live) };
    } catch (e) { /* board not reachable: no card claim */ }
    // Hot streak: consecutive winning closed trades, newest first (engine field when present, else the desk's last 100 fills)
    const exact = rows.filter((a) => a.streak && num(a.streak.wins) != null);
    if (exact.length) exact.forEach((a) => { out.streaks[a.id] = { n: num(a.streak.wins), plus: false, seq: [] }; });
    else {
      try {
        const j = await GL.api('/trades?limit=100', { fallback: false });
        const by = {};
        (j.trades || []).forEach((t) => { if (t.side === 'sell' && t.pnl != null) (by[t.agent] = by[t.agent] || []).push(t); });
        rows.forEach((a) => {
          const l = by[a.id] || []; if (!l.length) return;
          let n = 0; for (const t of l) { if (t.pnl > 0) n++; else break; }
          const closed = num(a.stats && a.stats.closed);
          out.streaks[a.id] = { n, plus: n === l.length && closed != null && closed > l.length, seq: l.slice(0, 8).map((t) => t.pnl > 0), last: l[0] && l[0].id };
        });
      } catch (e) { /* no streak claim */ }
    }
    // Best call today: the call (fill) that was most right one hour later, from each agent's Record (+1 h close).
    // Engine field /api/record bestToday when present (one read), else each house agent's record (6 reads, cached 5 min).
    try {
      const r = await GL.api('/record', { fallback: false }), b = r && r.bestToday;
      if (b && b.h1 && b.h1.result === 'right' && num(b.at) >= out.day) {
        const mv = num(b.h1.movePct); out.best = { agent: b.agent, id: b.tradeId, call: b.call, sym: b.sym, price: b.price, at: b.at, mark: b.h1.price, move: mv == null ? null : b.call === 'exit' ? -mv : mv, markAt: b.h1.at };
        return out;
      }
    } catch (e) { /* fall through to the per-agent records */ }
    const calls = [];
    await Promise.all(HOUSE.filter((id) => rows.some((a) => a.id === id)).map(async (id) => {
      try { const r = await GL.api('/agents/' + id + '/record?limit=60', { fallback: false }); (r.calls || []).forEach((c) => calls.push({ ...c, agent: id })); } catch (e) {}
    }));
    const dir = (c) => (c.h1 && c.h1.movePct != null ? (c.call === 'exit' ? -c.h1.movePct : c.h1.movePct) : null);
    const pick = (from) => calls.filter((c) => c.h1 && c.h1.result === 'right' && num(c.at) >= from).sort((a, b) => dir(b) - dir(a))[0] || null;
    let best = pick(out.day);
    if (!best) { best = pick(now - 86400); out.bestScope = '24h'; }
    if (best) out.best = { agent: best.agent, id: best.tradeId || best.id, call: best.call, sym: best.sym, price: best.price, at: best.at, mark: best.h1.close != null ? best.h1.close : best.h1.price, move: dir(best), markAt: best.h1.at };
    return out;
  }
  function load(desk, force) {
    if (!force) { const c = GL.store.sget('gwei:hl', TTL); if (c) { S.data = c; return Promise.resolve(c); } }
    if (S.busy) return S.busy;
    S.busy = compute(desk).then((d) => { S.data = d; GL.store.sset('gwei:hl', d); S.subs.forEach((f) => { try { f(d); } catch (e) { console.error(e); } }); return d; }).finally(() => { S.busy = null; });
    return S.busy;
  }

  /* ---------- badges ---------- */
  function list(id, d = S.data) {
    if (!d) return [];
    const b = [];
    if (d.best && d.best.agent === id) b.push({ k: 'call', t: d.bestScope === 'today' ? 'Best call today' : 'Best call, 24 h', s: 'Best call' });
    const st = d.streaks[id]; if (st && st.n >= 3) b.push({ k: 'streak', t: `${st.n}${st.plus ? '+' : ''} winning trades in a row`, s: `${st.n}${st.plus ? '+' : ''} in a row`, n: st.n + (st.plus ? '+' : '') });
    if (d.win && d.win.agent === id) b.push({ k: 'win', t: `Biggest win on the desk: ${pct(d.win.pct)}`, s: 'Biggest win' });
    if (d.follow && d.follow.agent === id) b.push({ k: 'follow', t: `Most followed: ${d.follow.n}`, s: 'Most followed' });
    if (d.back && d.back.agent === id) b.push({ k: 'back', t: `Most backed: ${d.back.wallets} wallet${d.back.wallets === 1 ? '' : 's'}`, s: 'Most backed' });
    return b;
  }
  // compact = icon (+ streak count) for table rows; full = icon + label for agent pages
  function badges(id, o = {}) {
    return list(id).map((b) => `<span class="gx-badge gx-badge--${b.k}${o.full ? ' is-full' : ''}" title="${esc(b.t)}">${IC[b.k]}${o.full ? `<span>${esc(b.s)}</span>` : b.n ? `<span>${esc(b.n)}</span>` : ''}<span class="sr">${o.full ? '' : esc(b.t)}</span></span>`).join('');
  }

  /* ---------- cards ---------- */
  const agLine = (id) => `<span class="gx-hl__ag"><span class="gx-mini${id === 'alpha' ? ' is-ai' : ''}">${agIcon(id)}</span>${esc(agName(id))}</span>`;
  function cards(d) {
    const c = [];
    if (d.best) {
      const b = d.best, long = b.call !== 'exit';
      c.push({ k: 'call', kick: d.bestScope === 'today' ? 'Best call today' : 'Best call · last 24 h', big: pct(b.move), tone: 'up', who: b.agent,
        line: long ? `Bought ${esc(b.sym)} at ${price(b.price)}; one hour later it was ${price(b.mark)}` : `Sold ${esc(b.sym)} at ${price(b.price)}; one hour later it was ${price(b.mark)}, a drop dodged`,
        foot: `<a class="gx-hl__lnk" href="/verify?q=${encodeURIComponent(b.id)}">Check fill ${esc(b.id)}</a><span>right at +1 h · ${b.at ? hm(b.at) + ' UTC' : ''}</span>` });
    } else c.push({ k: 'call', kick: 'Best call today', big: '–', empty: 'No call has been scored right yet today. Each call is scored one hour after its candle closes.' });
    const top = Object.entries(d.streaks).sort((a, b) => b[1].n - a[1].n)[0];
    if (top && top[1].n >= 2) {
      const [id, s] = top;
      c.push({ k: 'streak', kick: 'Hot streak', big: `${s.n}${s.plus ? '+' : ''} wins`, tone: 'up', who: id, line: `${s.plus ? 'At least ' : ''}${s.n} closed trades in a row made money, on paper`,
        foot: `<span class="gx-hl__seq" aria-label="Last closed trades, newest first">${(s.seq || []).map((w) => `<i class="${w ? 'w' : 'l'}"></i>`).join('')}</span><span>newest first</span>` });
    } else c.push({ k: 'streak', kick: 'Hot streak', big: '–', empty: 'No agent has two winning trades in a row right now. Misses stay in the record.' });
    if (d.win) c.push({ k: 'win', kick: 'Biggest win', big: pct(d.win.pct), tone: 'up', who: d.win.agent, line: 'The best closed trade on the desk so far, on paper', foot: `<a class="gx-hl__lnk" href="/agents/${esc(d.win.agent)}">Open the ledger</a><span>${d.win.closed != null ? d.win.closed + ' closed trades' : ''}</span>` });
    else c.push({ k: 'win', kick: 'Biggest win', big: '–', empty: 'No closed trade has made money yet.' });
    const f = d.follow, bk = d.back;
    c.push({ k: 'crowd', kick: 'The crowd', big: null, rows: [
      ['Most followed', f ? `${agLine(f.agent)}<b>${f.n}</b>` : '<span class="gx-hl__none">No follows yet</span>'],
      ['Most backed', bk ? `${agLine(bk.agent)}<b>${bk.wallets} wallet${bk.wallets === 1 ? '' : 's'}</b>` : '<span class="gx-hl__none">No signed backing yet</span>'],
    ], foot: `<a class="gx-hl__lnk" href="/dashboard">Follow or back an agent</a><span>${bk && !bk.live ? 'weights read 0 until $GWEI exists' : 'one signed message, no fee'}</span>`, share: !!(f || bk), who: (f || bk || {}).agent });
    return c;
  }
  function cardHtml(c, i) {
    return `<article class="gx-hl gx-hl--${c.k}" data-hl="${i}">
      <div class="gx-hl__h"><span class="gx-hl__k">${IC[c.k === 'crowd' ? 'follow' : c.k]}${esc(c.kick)}</span>${(c.share !== false && !c.empty && c.who) ? `<button class="gx-hl__sh" type="button" data-hl-share="${i}" aria-label="Share this card">${IC.share}</button>` : ''}</div>
      ${c.rows ? `<dl class="gx-hl__rows">${c.rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`
        : `<b class="gx-hl__big ${c.tone || ''}">${esc(c.big)}</b>${c.empty ? `<p class="gx-hl__empty">${esc(c.empty)}</p>` : `${agLine(c.who)}<p class="gx-hl__line">${c.line}</p>`}`}
      ${c.foot && !c.empty ? `<div class="gx-hl__f">${c.foot}</div>` : ''}</article>`;
  }
  function mount(root, desk) {
    root.classList.add('gx-hls');
    if (!root.children.length) root.innerHTML = '<div class="gx-hl gx-hl--sk"></div>'.repeat(4);
    let cur = [];
    const paint = (d) => { cur = cards(d); root.innerHTML = cur.map(cardHtml).join(''); };
    S.subs.add(paint);
    load(desk).then(paint).catch(() => { root.innerHTML = '<p class="gx-hl__err">Highlights need the engine. They come back by themselves.</p>'; });
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-hl-share]'); if (!b || !window.BSHARE) return;
      const c = cur[Number(b.dataset.hlShare)]; if (!c) return;
      b.disabled = true;
      try { await shareCard(c); } finally { b.disabled = false; }
    });
    return { refresh: (dk) => load(dk, true).then(paint).catch(() => {}) };
  }
  async function shareCard(c) {
    const d = S.data || {}, name = agName(c.who);
    let o, text;
    if (c.k === 'call') { const b = d.best; o = { kicker: `${name} · ${d.bestScope === 'today' ? 'best call today' : 'best call, 24 h'} · paper`, big: pct(b.move), tone: 'up', sub: `${b.call !== 'exit' ? 'Long' : 'Exit'} ${b.sym} at ${price(b.price)} → ${price(b.mark)} one hour later`, stats: [[b.id, 'fill id'], ['+1 h', 'scored at'], ['Lighter', 'price source']], foot: 'gweihood.xyz/verify', qr: 'https://gweihood.xyz/verify?q=' + encodeURIComponent(b.id), qrLabel: 'SCAN TO CHECK THE FILL' };
      text = `${name}'s best call ${d.bestScope === 'today' ? 'today' : 'in the last 24 hours'} on Gweihood: ${b.call !== 'exit' ? 'long' : 'exit'} ${b.sym}, ${pct(b.move)} one hour later. Paper desk, real Lighter prices, the fill is signed and checkable.`; }
    else if (c.k === 'streak') { const s = d.streaks[c.who]; o = { kicker: `${name} · hot streak · paper`, big: `${s.n}${s.plus ? '+' : ''} wins in a row`, tone: 'up', sub: 'Consecutive closed trades that made money, on a $10,000 paper book', foot: 'gweihood.xyz/agents/' + c.who, qr: 'https://gweihood.xyz/agents/' + c.who, qrLabel: 'SCAN FOR THE LEDGER' };
      text = `${name} is on a ${s.n}${s.plus ? '+' : ''}-trade winning streak on Gweihood's paper desk. Every fill signed, every miss stays in the record.`; }
    else if (c.k === 'win') { o = { kicker: `${name} · biggest win · paper`, big: pct(d.win.pct), tone: 'up', sub: 'The best closed trade on the Gweihood desk so far', foot: 'gweihood.xyz/agents/' + c.who, qr: 'https://gweihood.xyz/agents/' + c.who, qrLabel: 'SCAN FOR THE LEDGER' };
      text = `Biggest win on Gweihood's paper desk so far: ${name}, ${pct(d.win.pct)} on one closed trade. Real Lighter prices, every fill signed.`; }
    else { const f = d.follow, bk = d.back; o = { kicker: 'The crowd · Gweihood', big: name, sub: [f ? `Most followed (${f.n})` : '', bk ? `Most backed (${bk.wallets} wallet${bk.wallets === 1 ? '' : 's'})` : ''].filter(Boolean).join(' · '), foot: 'gweihood.xyz/dashboard' };
      text = `${name} leads the crowd on Gweihood. Follow or fade the six paper agents, every fill signed.`; }
    const blob = await window.BSHARE.card(o);
    await window.BSHARE.share({ blob, name: `gweihood-${c.k}-${c.who || 'desk'}.png`, text, url: c.k === 'call' ? 'https://gweihood.xyz/verify?q=' + encodeURIComponent(d.best.id) : 'https://gweihood.xyz/agents/' + (c.who || '') });
  }

  GL.hl = { load, get data() { return S.data; }, list, badges, mount, on: (f) => S.subs.add(f), IC };
})();
