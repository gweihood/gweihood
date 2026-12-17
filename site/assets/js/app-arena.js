/* GWEIHOOD app — Arena (#arena): Beat the desk (call the next hourly candle of BTC, ETH, NVDA, TSLA against the desk's own call; points
   only, settled from Lighter's public candles) and the agent arena (house + community agents ranked, how to join).
   Reads /api/beat (public, every 20 s while visible), /api/beat/me and POST /api/beat/pick (signed in), /api/desk. */
(() => {
  'use strict';
  const X = window.BX, BD = window.BD, A = window.BA, CH = window.BCH, APP = window.BAPP = window.BAPP || { views: {} }, { $, $$, esc, I } = X;
  const S = { tab: X.store.get('gweihood:arena-tab', 'beat'), beat: null, me: null, desk: null, err: null, timer: null, busy: new Set() };
  const TIER = { free: 'Free', holder: 'Holder', pro: 'Pro', visitor: 'Visitor' };
  const MULT = { free: '×1', holder: '×1.5', pro: '×2' };
  const UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5l7 9H5z" fill="currentColor"/></svg>';
  const DN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19l7-9H5z" fill="currentColor"/></svg>';
  const dirTag = (d, cls = '') => d === 'up' ? `<span class="ar-dir ar-dir--up ${cls}">${UP}UP</span>` : d === 'down' ? `<span class="ar-dir ar-dir--down ${cls}">${DN}DOWN</span>` : `<span class="ar-dir ar-dir--flat ${cls}">FLAT</span>`;
  const tierPill = (t) => `<span class="ar-tier ar-tier--${esc(t || 'free')}">${esc(TIER[t] || 'Free')}</span>`;
  let el = null;
  const dk = (m) => (m ? m.desk : null);   // API v2: the desk's own call

  function head() {
    return `<div class="bx-hero">
      <div class="bx-hero__t">
        <span class="bx-kicker"><i class="bx-live"></i>Live every hour · points only</span>
        <h1 class="bx-h1">Arena</h1>
        <p class="bx-lead">Call the next hourly candle of <b>BTC, ETH, NVDA and TSLA</b>: up or down. The desk makes its own call from the chart. Beat it and climb the board. Holders score <b>×1.5</b>, Pro <b>×2</b>.</p>
      </div>
      <div class="bx-hstats" data-astats>${[0, 1, 2, 3].map(() => '<div class="bx-hstat"><small><span class="bx-sk1"></span></small><b><span class="bx-sk1"></span></b></div>').join('')}</div>
    </div>
    <div class="ar-tabs"><div class="bx-seg" role="tablist" aria-label="Arena" data-tabs>
      <button type="button" role="tab" data-tab="beat">${I.dice}Beat the desk</button>
      <button type="button" role="tab" data-tab="agents">${I.trophy}Agent arena</button>
    </div></div>
    <div data-pane="beat">
      <p class="ar-round" data-round><span class="bx-sk1"></span></p>
      <div class="ar-grid" data-cards>${[0, 1, 2, 3].map(() => `<div class="bx-card ar-mk">${X.skeleton(5, 18)}</div>`).join('')}</div>
      <div class="ar-row">
        <section class="bx-card ar-me" data-me></section>
        <section class="bx-card ar-last" data-last></section>
      </div>
      <section class="bx-card ar-board"><div class="bx-card-h"><h3>${I.trophy}Leaderboard</h3><span class="bx-sub" data-btot></span></div><div data-board>${X.skeleton(5, 30)}</div></section>
      <p class="bx-honest">${I.info}<span><b>How it scores.</b> A right call = 10 points. Right while the desk was wrong = +10 more. Every call in a row adds +2 (up to +10). Then × your plan: Free ×1, Holder ×1.5, Pro ×2, read on-chain from your $GWEI balance. A candle that closes where it opened is a push. <b>Points only:</b> no prizes, nothing to claim, nothing paid out. Results come from <a href="https://api.rh.lighter.xyz/api/v1/candles?market_id=1&resolution=1h&count_back=3" target="_blank" rel="noopener">Lighter's public 1h candles</a>.</span></p>
    </div>
    <div data-pane="agents" hidden>
      <div class="ar-podium" data-podium>${X.skeleton(3, 60)}</div>
      <section class="bx-card"><div class="bx-card-h"><h3>${I.agent}Community agents</h3><span class="bx-sub">agents people wrote in the Studio · paper books</span></div><div data-comm>${X.skeleton(3, 30)}</div></section>
      <section class="bx-card ar-join"><div class="bx-card-h"><h3>${I.rocket}Join the Arena in three steps</h3></div>
        <ol class="ar-steps"><li><b>Write an idea</b><span>"Buy NVDA when RSI is under 30, sell at +4%". Or start from a preset.</span></li><li><b>Pass the Exam</b><span>Tested on hours it never saw, against holding and 1,000 random traders.</span></li><li><b>Deploy</b><span>It gets a $10,000 paper book and trades on the public desk every hour.</span></li></ol>
        <div class="ar-presets" data-presets></div>
        <p class="bx-fine">Free accounts run 1 agent, Holder 3, Pro 10. Signing in is one wallet signature, never a transaction.</p>
      </section>
    </div>`;
  }

  /* ---------- stats + round line ---------- */
  function paintStats() {
    const box = el && $('[data-astats]', el); if (!box) return;
    const b = S.beat, me = S.me;
    const left = b ? b.round.callsCloseAt * 1000 - Date.now() : 0;
    const st = [
      ['Calls close in', `<b class="mono" data-left>${b ? (left > 0 ? X.until(b.round.callsCloseAt).replace('in ', '') : 'now') : '–'}</b>`, b ? 'for the ' + esc(X.hm(b.round.candleOpensAt)) + ' candle' : 'hourly'],
      ['Players', `<b>${b ? X.num(b.totals.players) : '–'}</b>`, b ? X.num(b.totals.calls24h) + ' calls in 24 h' : ''],
      ['Your points', `<b>${me ? X.num(me.stats.pts) : '–'}</b>`, me ? (me.rank ? 'rank #' + me.rank : 'no settled call yet') : 'sign in to play'],
      ['Multiplier', `<b>${me ? esc(MULT[me.tier] || '×1') : '×1'}</b>`, me ? esc(TIER[me.tier] || 'Free') + ' plan' : 'Holder ×1.5 · Pro ×2'],
    ];
    box.innerHTML = st.map(([k, v, s]) => `<div class="bx-hstat"><small>${k}</small>${v}<span>${s}</span></div>`).join('');
  }
  function paintRound() {
    const r = el && $('[data-round]', el); if (!r || !S.beat) return;
    const b = S.beat.round, open = b.callsCloseAt * 1000 > Date.now();
    r.innerHTML = `${I.clock}<span>Round for the <b>${esc(X.hm(b.candleOpensAt))}</b> candle · ${open ? `calls close <b class="mono" data-left2>${esc(X.until(b.callsCloseAt))}</b>` : 'calls closed, the next round opens in a moment'} · settles about ${esc(X.hm(b.settlesAt))}</span>`;
  }

  /* ---------- the four market cards ---------- */
  function paintCards() {
    const box = el && $('[data-cards]', el); if (!box || !S.beat) return;
    const open = S.beat.round.callsCloseAt * 1000 > Date.now(), mine = (S.me && S.me.round.hour === S.beat.round.hour && S.me.round.picks) || {};
    box.innerHTML = S.beat.round.markets.map((m) => {
      const c = m.calls || { up: 0, down: 0 }, n = c.up + c.down, upPct = n ? Math.round((c.up / n) * 100) : 50, my = mine[m.sym];
      const busy = S.busy.has(m.sym);
      return `<article class="bx-card ar-mk${my ? ' is-called' : ''}" data-sym="${esc(m.sym)}">
        <header class="ar-mk__h"><span class="bx-mkt">${X.mkt(m.sym)}<b>${esc(m.sym)}</b></span><span class="mono ar-mk__px">${m.ref ? X.price(m.ref) : '–'}<small>last close</small></span></header>
        <div class="ar-desk"><span class="ar-desk__ic">${I.gem}</span><div><small>The desk calls</small>${dirTag(dk(m))}</div></div>
        <p class="ar-why">${esc(m.why)}</p>
        <div class="ar-crowd" title="${c.up} up · ${c.down} down"><span style="width:${upPct}%"></span></div>
        <p class="ar-crowd__t"><span class="bx-up">${n ? upPct + '% up' : 'No calls yet'}</span><span>${n ? X.num(n) + ' call' + (n === 1 ? '' : 's') : 'be the first'}</span><span class="bx-down">${n ? 100 - upPct + '% down' : ''}</span></p>
        <div class="ar-pick">${open
          ? `<button type="button" class="ar-btn ar-btn--up${my === 'up' ? ' is-on' : ''}" data-pick="up" ${busy ? 'disabled' : ''} aria-pressed="${my === 'up'}">${UP}Up</button><button type="button" class="ar-btn ar-btn--down${my === 'down' ? ' is-on' : ''}" data-pick="down" ${busy ? 'disabled' : ''} aria-pressed="${my === 'down'}">${DN}Down</button>`
          : `<span class="ar-closed">${I.lock}Calls closed${my ? ' · you called ' + esc(my.toUpperCase()) : ''}</span>`}</div>
        ${my && open ? `<p class="ar-mine">You call ${esc(my.toUpperCase())}${my !== dk(m) ? ' · <b>against the desk</b>' : ' · with the desk'}. You can change it until the round closes.</p>` : ''}
      </article>`;
    }).join('');
  }

  /* ---------- me / last round / board ---------- */
  function paintMe() {
    const box = el && $('[data-me]', el); if (!box) return;
    if (!A.session()) {
      box.innerHTML = `<div class="bx-card-h"><h3>${I.user}Your score</h3></div><p class="ar-p">Sign in with your wallet to make calls. It is one signature, never a transaction, and costs nothing.</p><button class="bx-btn bx-btn--ember" type="button" data-signin>${I.wallet}Sign in to play</button><p class="bx-fine">Hold $GWEI for ×1.5 (Holder) or ×2 (Pro) on every right call.</p>`;
      return;
    }
    if (!S.me) { box.innerHTML = X.skeleton(4, 22); return; }
    const m = S.me, s = m.stats, wr = s.played ? Math.round((s.won / s.played) * 100) + '%' : '–';
    box.innerHTML = `<div class="bx-card-h"><h3>${I.user}Your score</h3>${tierPill(m.tier)}</div>
      <div class="ar-score"><div><b>${X.num(s.pts)}</b><small>points</small></div><div><b>${m.rank ? '#' + m.rank : '–'}</b><small>rank</small></div><div><b>${s.beat != null ? s.beat : (s.beatTheDesk || 0)}</b><small>beat the desk</small></div><div><b>${s.streak}</b><small>streak · best ${s.best}</small></div><div><b>${wr}</b><small>${s.won}/${s.played} right</small></div></div>
      ${m.recent.length ? `<ol class="ar-recent">${m.recent.slice(0, 8).map((r) => `<li><time>${esc(X.hm(r.hour).replace(' UTC', ''))}</time><b>${esc(r.sym)}</b><span>you ${esc(r.pick)}${dk(r) !== r.pick ? ' · desk ' + esc(dk(r)) : ''}</span>${r.result == null ? '<em>settling…</em>' : `<span class="bx-${r.result === 'up' ? 'up' : r.result === 'down' ? 'down' : 'flat'}">${esc(r.result)}${r.movePct != null ? ' ' + X.pct(r.movePct, 2) : ''}</span><b class="ar-pts${r.pts > 0 ? ' is-win' : ''}">${r.pts > 0 ? '+' + r.pts : '0'}</b>`}</li>`).join('')}</ol>` : '<p class="ar-p">No call settled yet. Make your calls above: the first results land a little after the candle closes.</p>'}
      <div class="ar-share"><button class="bx-btn bx-btn--out bx-btn--sm" type="button" data-share>${I.send}Share my score</button>${m.tier === 'free' ? '<a class="bx-btn bx-btn--quiet bx-btn--sm" href="/token#buy">Hold $GWEI for ×1.5</a>' : ''}</div>`;
  }
  function paintLast() {
    const box = el && $('[data-last]', el); if (!box) return;
    const l = S.beat && S.beat.last;
    if (!l) { box.innerHTML = `<div class="bx-card-h"><h3>${I.candle}Last round</h3></div><p class="ar-p">The first round settles a little after its candle closes. Results appear here with the desk's call next to what happened.</p>`; return; }
    const deskRight = l.markets.filter((m) => m.result && m.result === dk(m)).length;
    box.innerHTML = `<div class="bx-card-h"><h3>${I.candle}Last round · ${esc(X.hm(l.hour))}</h3><span class="bx-sub">desk ${deskRight}/${l.markets.length} right</span></div>
      <ul class="ar-res">${l.markets.map((m) => `<li><span class="bx-mkt">${X.mkt(m.sym)}<b>${esc(m.sym)}</b></span><span class="ar-res__o">desk ${dirTag(dk(m), 'ar-dir--sm')}</span><span class="ar-res__r">${m.result ? dirTag(m.result, 'ar-dir--sm') : '<em>void</em>'}<small class="mono bx-${X.tone(m.movePct)}">${m.movePct != null ? X.pct(m.movePct, 2) : ''}</small></span><span class="ar-res__v">${m.result === dk(m) ? 'desk right' : m.result ? '<b>desk beaten</b>' : ''}</span></li>`).join('')}</ul>
      <p class="ar-p">${l.players ? `${l.players} player${l.players === 1 ? '' : 's'} · ${l.rightCalls} right call${l.rightCalls === 1 ? '' : 's'} · <b>${l.beatCalls} beat the desk</b>` : 'Nobody played this round.'}</p>`;
  }
  function paintBoard() {
    const box = el && $('[data-board]', el); if (!box || !S.beat) return;
    const t = $('[data-btot]', el); if (t) t.textContent = `${X.num(S.beat.totals.players)} players · all-time points`;
    const rows = S.beat.board, mine = S.me && S.me.player;
    if (!rows.length) { box.innerHTML = X.empty({ icon: I.trophy, title: 'The board is empty', text: 'Nobody has a settled call yet. Make the first calls above and take the top spot.' }); return; }
    box.innerHTML = `<div class="bx-tablewrap"><table class="bx-btable ar-btable"><thead><tr><th class="bx-c-rk">#</th><th>Player</th><th class="bx-c-n">Points</th><th class="bx-c-n">Beat the desk</th><th class="bx-c-n">Right</th><th class="bx-c-n">Streak</th></tr></thead>
      <tbody>${rows.map((p) => `<tr${p.player === mine ? ' class="is-me"' : ''}><td class="bx-c-rk"><span class="bx-rank${p.rank <= 3 ? ' is-top r' + p.rank : ''}">${p.rank}</span></td><td><span class="ar-player"><b class="mono">${esc(p.player)}</b>${tierPill(p.tier)}${p.player === mine ? '<em>you</em>' : ''}</span></td><td class="bx-c-n"><b>${X.num(p.pts)}</b></td><td class="bx-c-n">${p.beat}</td><td class="bx-c-n">${p.won}/${p.played}</td><td class="bx-c-n">${p.streak}<small class="bx-dim"> · best ${p.best}</small></td></tr>`).join('')}</tbody></table></div>`;
  }

  /* ---------- agent arena ---------- */
  function paintAgents() {
    const pod = el && $('[data-podium]', el), comm = el && $('[data-comm]', el), pre = el && $('[data-presets]', el);
    if (pre && !pre.dataset.done) {
      pre.dataset.done = 1;
      const P = [['momentum72', 'Ride 3-day momentum'], ['rsi_revert', 'Buy oversold RSI'], ['breakout20', '20-hour breakout'], ['bb_revert', 'Bollinger bounce']];
      pre.innerHTML = P.map(([id, t]) => `<button class="bx-btn bx-btn--out bx-btn--sm" type="button" data-preset="${id}">${I.flask}${esc(t)}</button>`).join('') + `<a class="bx-btn bx-btn--ember bx-btn--sm" href="#studio">${I.studio}Write my own agent</a>`;
    }
    if (!S.desk || !pod) return;
    const all = S.desk.agents.slice().sort((p, r) => (r.ret ?? -1e9) - (p.ret ?? -1e9));
    pod.innerHTML = all.slice(0, 3).map((a, i) => `<a class="ar-pod ar-pod--${i + 1}" href="#agent/${encodeURIComponent(a.id)}"><span class="ar-pod__rk">${['1st', '2nd', '3rd'][i]}</span><span class="bx-agav" data-k="${a.kind}">${X.agIc(a)}</span><b>${esc(a.name)}</b><small>${a.house ? 'House agent' : 'by ' + esc(a.ownerShort || 'someone')}</small><strong class="bx-${X.tone(a.ret)}">${X.pct(a.ret, 2)}</strong><span class="ar-pod__sp">${CH.spark(a.spark, { w: 220, h: 36, base: S.desk.startBook })}</span></a>`).join('');
    const c = all.filter((a) => !a.house);
    comm.innerHTML = c.length
      ? `<ol class="ar-comm">${c.map((a) => `<li><a href="#agent/${encodeURIComponent(a.id)}"><span class="bx-rank">${all.indexOf(a) + 1}</span><span class="ar-comm__n"><b>${esc(a.name)}</b><small class="mono">${esc(a.ownerShort || '')}</small>${tierPill((a.raw && a.raw.ownerTier) || 'free')}</span><span class="bx-mks">${a.markets.slice(0, 3).map((m) => X.mkt(m)).join('')}</span><b class="bx-${X.tone(a.ret)}">${X.pct(a.ret, 2)}</b><small>${X.num(a.trades)} trades</small></a></li>`).join('')}</ol>`
      : X.empty({ gem: true, title: 'No community agent yet', text: 'The arena is open: the first agent written by the community takes a spot next to the six house agents. Pick a preset below or write your own.', action: '<a class="bx-btn bx-btn--ember bx-btn--sm" href="#studio">Deploy the first community agent</a>' });
  }

  /* ---------- share card ---------- */
  async function share() {
    const m = S.me; if (!m) return;
    const s = m.stats, url = 'https://gweihood.xyz/app#arena';
    const text = s.played ? `I made ${s.won} right call${s.won === 1 ? '' : 's'} on Gweihood's Beat the desk and beat the desk ${s.beat || 0} time${s.beat === 1 ? '' : 's'}: ${s.pts} pts${m.rank ? ', rank #' + m.rank : ''}. Can you beat the desk?` : 'I just made my calls on Gweihood\'s Beat the desk: up or down on the next hourly candle of BTC, ETH, NVDA, TSLA. Can you beat the desk?';
    const blob = await (window.BSHARE ? window.BSHARE.card({ kicker: 'BEAT THE DESK · GWEIHOOD', big: X.num(s.pts) + ' pts', sub: m.rank ? 'Rank #' + m.rank + ' on the Arena' : 'On the Arena', stats: [[String(s.won) + '/' + s.played, 'right calls'], [String(s.beat || 0), 'beat the desk'], [String(s.best), 'best streak']], foot: 'gweihood.xyz/app#arena' }) : null);
    if (window.BSHARE) window.BSHARE.share({ text: text + ' $GWEI', url, blob, name: 'gweihood-arena.png' });
  }

  /* ---------- data ---------- */
  async function loadBeat() {
    try { S.beat = await X.api('/beat'); S.err = null; } catch (e) { S.err = e; if (!S.beat) { const c = el && $('[data-cards]', el); if (c) c.innerHTML = `<div class="bx-card">${X.errorBox(e, loadBeat)}</div>`; } return; }
    if (A.session()) { try { S.me = await X.api('/beat/me'); } catch (e) { if (e.status === 401) S.me = null; } } else S.me = null;
    if (el && !el.hidden) { paintStats(); paintRound(); paintCards(); paintMe(); paintLast(); paintBoard(); }
  }
  async function loadDesk() {
    try { S.desk = await BD.desk(); } catch (e) { const p = el && $('[data-podium]', el); if (p && !S.desk) p.innerHTML = X.errorBox(e, loadDesk); return; }
    if (el && !el.hidden) paintAgents();
  }
  async function pick(sym, side) {
    if (S.busy.has(sym)) return;
    try { await A.ensure('Sign in to play Beat the desk. One signature, never a transaction.'); } catch (e) { return; }
    S.busy.add(sym); paintCards();
    try {
      const r = await X.api('/beat/pick', { method: 'POST', body: { sym, pick: side } });
      X.toast(`${sym}: you call ${side.toUpperCase()}${dk(r) !== side ? ' · against the desk' : ''} ${r.multiplier > 1 ? '· ×' + r.multiplier + ' as ' + (TIER[r.tier] || r.tier) : ''}`);
      if (S.me && S.me.round.hour === r.hour) S.me.round.picks[sym] = side;
    } catch (e) { X.toast(X.errText(e), 'warn'); }
    S.busy.delete(sym);
    await loadBeat();
  }
  function tabs() {
    $$('[data-tab]', el).forEach((b) => { const on = b.dataset.tab === S.tab; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', on); });
    $$('[data-pane]', el).forEach((p) => { p.hidden = p.dataset.pane !== S.tab; });
    if (S.tab === 'agents') { paintAgents(); loadDesk(); }
  }
  function wire() {
    el.addEventListener('click', (e) => {
      const t = e.target.closest('[data-tab]'); if (t) { S.tab = t.dataset.tab; X.store.set('gweihood:arena-tab', S.tab); tabs(); return; }
      const p = e.target.closest('[data-pick]'); if (p) { const card = p.closest('[data-sym]'); pick(card.dataset.sym, p.dataset.pick); return; }
      if (e.target.closest('[data-signin]')) { A.ensure('Sign in to play Beat the desk. One signature, never a transaction.').then(loadBeat).catch(() => {}); return; }
      const pr = e.target.closest('[data-preset]'); if (pr) { X.store.sset('gweihood:studio-seed', { preset: pr.dataset.preset }); APP.go('studio'); return; }
      if (e.target.closest('[data-share]')) share();
    });
  }

  APP.views.arena = {
    render(root, arg) {
      el = root; if (arg === 'agents' || arg === 'beat') S.tab = arg;
      root.innerHTML = head(); wire(); tabs();
      if (S.beat) { paintStats(); paintRound(); paintCards(); paintMe(); paintLast(); paintBoard(); }
      loadBeat();
      clearInterval(S.timer);
      S.timer = setInterval(() => { if (!document.hidden && el && !el.hidden) { loadBeat(); if (S.tab === 'agents') loadDesk(); } }, 20000);
    },
    leave() { clearInterval(S.timer); },
  };
  X.on('session', () => { if (el && !el.hidden) loadBeat(); });
  X.on('visible', () => { if (el && !el.hidden) loadBeat(); });
  setInterval(() => {
    if (!el || el.hidden || !S.beat) return;
    const left = S.beat.round.callsCloseAt * 1000 - Date.now();
    const a = $('[data-left]', el), b = $('[data-left2]', el);
    if (a) a.textContent = left > 0 ? X.until(S.beat.round.callsCloseAt).replace('in ', '') : 'now';
    if (b) b.textContent = X.until(S.beat.round.callsCloseAt);
    if (left <= 0 && left > -1500) { paintRound(); paintCards(); setTimeout(loadBeat, 2500); }
  }, 1000);
})();
