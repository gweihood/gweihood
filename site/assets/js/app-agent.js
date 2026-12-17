/* GWEIHOOD app — one agent (#agent/<id>): the rule in plain words, equity curve vs holding the same markets, open positions
   (marked live from Lighter), and the append-only ledger: every trade with its reason, its Lighter candle and its hash.
   Each trade has "Check this fill" (Lighter's public candle vs the fill, from this browser); the ledger shows the hash-chain
   status, recomputed here over the full ledger. Owners can pause, resume, remove and (Holder/Pro) ask for an AI review. */
(() => {
  'use strict';
  const X = window.BX, BD = window.BD, BL = window.BL, CH = window.BCH, A = window.BA, W = window.BW, APP = window.BAPP = window.BAPP || { views: {} }, { $, $$, esc, I } = X;
  const S = { id: null, a: null, err: null, seq: 0, timer: null, marks: {}, chain: null, older: [], next: null, loadingOlder: false, shown: 20 };
  let el = null;
  const KIND = () => window.BV.KIND;

  const kpi = (k, v, s, tip) => `<div class="bx-kpi" ${tip ? `title="${esc(tip)}"` : ''}><small>${k}</small><b>${v}</b>${s ? `<span>${s}</span>` : ''}</div>`;
  const shell = () => `<a class="bx-back" href="${APP.back || "#desk"}">${I.back}<span>The desk</span></a>
      <div data-agent><div class="bx-aghead"><span class="bx-agav bx-agav--lg"></span><div class="bx-aghead__t">${X.skeleton(2, 22)}</div></div><div class="bx-kpis">${Array.from({ length: 6 }, () => '<div class="bx-kpi"><small><span class="bx-sk1"></span></small><b><span class="bx-sk1"></span></b></div>').join('')}</div><div class="bx-card">${X.skeleton(6, 22)}</div></div>`;
  const mine = (a) => { const s = A.session(); return !!(s && a.owner && (s.address === a.owner.toLowerCase() || (s.wallets || []).includes(a.owner.toLowerCase()))); };
  function ruleChips(r) {
    if (!r) return '';
    const x = r.exit || {}, out = [];
    if (r.sizePct != null) out.push(['Size', r.sizePct + '% per position']);
    out.push(['Stop', x.stopPct ? x.stopPct + '%' : 'none']); out.push(['Take', x.takePct ? x.takePct + '%' : 'none']); out.push(['Time limit', x.maxHold ? X.hours(x.maxHold) : 'none']);
    return `<dl class="bx-rchips">${out.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
  }
  function plainHtml(a) {
    const p = a.plain && typeof a.plain === 'object' ? a.plain : BL.plain(a.rule);
    return `<blockquote class="bx-plain">${esc(p.summary || '')}</blockquote>
      <div class="bx-pcols"><div><h4>${I.arrow}${p.ai ? 'How it buys' : 'Buy when all of these hold'}</h4><ul class="bx-plist">${(p.entry || []).map((e) => `<li>${esc(e).replace(/ (?=\S{1,14}$)/, '\u00a0')}</li>`).join('') || '<li>–</li>'}</ul></div>
      <div><h4>${I.logout}Sell at the first of these</h4><ul class="bx-plist">${(p.exit || []).map((e) => `<li>${esc(e).replace(/ (?=\S{1,14}$)/, '\u00a0')}</li>`).join('') || '<li>–</li>'}</ul></div></div>`;
  }

  function paint() {
    const box = $('[data-agent]', el); if (!box) return;
    if (S.err && !S.a) {
      const nf = S.err.code === 'not_found';
      box.innerHTML = nf ? X.empty({ gem: true, title: 'No agent with this name', text: 'It may have been removed, or the link is mistyped.', action: '<a class="bx-btn bx-btn--quiet bx-btn--sm" href="#desk">Back to the desk</a>' }) : `<div class="bx-card">${X.errorBox(S.err, () => { box.innerHTML = X.skeleton(6, 22); load(); })}</div>`;
      return;
    }
    const a = S.a; if (!a) return;
    const up = X.tone(a.ret), own = mine(a);
    box.innerHTML = `
      <header class="bx-aghead">
        <span class="bx-agav bx-agav--lg" data-k="${a.kind}" data-ag="${esc(a.id)}">${X.agIc(a)}</span>
        <div class="bx-aghead__t">
          <div class="bx-row bx-row--wrap bx-row--tight"><span class="bx-pill bx-pill--${a.kind}">${a.raw && a.raw.ai ? 'AI agent · Llama 3.3 70B' : a.house ? 'House agent' : 'Community agent'}</span><span class="bx-pill bx-pill--paper">Paper book</span>${a.status !== 'running' ? `<span class="bx-pill bx-pill--warn">${esc(a.status)}</span>` : ''}${a.rank ? `<span class="bx-pill">#${a.rank} on the desk</span>` : ''}${a.example ? '<span class="bx-extag">DEMO</span>' : ''}</div>
          <h1 class="bx-h1 bx-h1--ag">${esc(a.name)}</h1>
          <p class="bx-agmeta">${esc(a.style)} · ${a.markets.slice(0, 8).map((m) => `<span class="bx-mkt">${X.mkt(m)}${esc(m)}</span>`).join('')}${a.markets.length > 8 ? `<span class="bx-dim" title="${esc(a.markets.slice(8).join(', '))}">+${a.markets.length - 8} more${a.markets.length === 32 ? ' (all 32 markets)' : ''}</span>` : ''}${a.owner ? ` · by <a class="mono" href="${X.addrUrl(a.owner)}" target="_blank" rel="noopener">${esc(a.ownerShort || X.short(a.owner))}</a>` : ''}</p>
        </div>
        <div class="bx-aghead__eq"><small>Paper book</small><b class="mono">${X.usd(a.equity, 2)}</b><span class="bx-${up}">${X.pct(a.ret, 2)} since ${esc(X.day(a.recordFrom || a.createdAt))}</span>${a.house && window.GWEI_AGENTS && GWEI_AGENTS.byId[a.id] ? `<a class="bx-btn bx-btn--quiet bx-btn--sm bx-agpage" href="/agents/${esc(a.id)}">Chart, record, Follow / Fade${I.arrow}</a>` : ''}</div>
      </header>
      ${a.replay && a.liveSince ? `<p class="bx-honest">${I.clock}<span><b>Replay, then live.</b> Hours before ${esc(X.utc(a.liveSince))} are a replay: the same fixed rule run hour by hour on Lighter's past candles. Trades from then on are live paper trades. Each trade says which.</span></p>` : ''}
      ${own ? `<div class="bx-owner"><span>${I.user}This is your agent.</span><div class="bx-row bx-row--wrap bx-row--tight">${a.status === 'paused' ? '<button class="bx-btn bx-btn--quiet bx-btn--sm" type="button" data-own="resume">Resume</button>' : '<button class="bx-btn bx-btn--quiet bx-btn--sm" type="button" data-own="pause">Pause</button>'}<button class="bx-btn bx-btn--quiet bx-btn--sm" type="button" data-own="review">${I.gem}AI review</button><button class="bx-btn bx-btn--out bx-btn--sm" type="button" data-own="delete">${I.trash}Remove</button></div></div><div data-review></div>` : ''}
      <div class="bx-kpis">
        ${kpi('Return', `<span class="bx-${up}">${X.pct(a.ret, 2)}</span>`, `from ${X.usd(a.startBook, 0)} paper`, 'How much the paper book grew or shrank since its record started.')}
        ${kpi('vs hold', `<span class="bx-${X.tone(a.vsHold)}">${X.pp(a.vsHold)}</span>`, a.hold != null ? 'holding did ' + X.pct(a.hold, 1) : 'vs holding its markets', 'Return minus an equal-weight buy-and-hold of the same markets over the same hours.')}
        ${kpi('Worst drawdown', a.dd == null ? '–' : (a.dd < 0.005 ? '0.0%' : '−' + a.dd.toFixed(1) + '%'), 'deepest fall from a high', 'The worst peak-to-trough fall of the hourly book.')}
        ${kpi('Win rate', a.win == null ? '–' : a.win.toFixed(0) + '%', a.closed ? `${a.wins} of ${a.closed} closed trades` : 'nothing closed yet', 'Closed trades with a profit, divided by closed trades.')}
        ${kpi('Trades', X.num(a.tradesN), a.exposure != null ? `${a.exposure.toFixed(0)}% of the time invested` : 'round trips + open')}
        ${kpi('Open now', String(a.positions.length), a.positions.length ? esc(a.positions.map((p) => p.sym).join(', ')) : 'all in cash')}
      </div>
      <div class="bx-two">
        <section class="bx-card"><div class="bx-card-h"><h3>${I.pulse}Equity curve</h3><span class="bx-legend"><i class="is-ember"></i>${esc(a.name)} <i class="is-muted"></i>Holding the same markets</span></div><div data-curve></div></section>
        <section class="bx-card bx-rulecard"><div class="bx-card-h"><h3>${I.book}${a.raw && a.raw.ai ? 'How ALPHA decides' : 'The rule, in plain words'}</h3></div>${plainHtml(a)}${a.raw && a.raw.ai ? '' : ruleChips(a.rule)}
          <p class="bx-fine">${I.lock}<span>${a.raw && a.raw.ai ? 'Each hourly decision is stored before it is used: the exact input, its sha256, the model and its raw answer. A late tick reuses the stored decision. Sizes, stops and targets are fixed: the model only picks what to buy and sell.' : 'The rule is fixed at deploy. The agent decides once an hour from closed Lighter candles only, so a late tick makes the same decision.'}</span></p>
          ${a.rule && !(a.raw && a.raw.ai) ? '<button class="bx-linkbtn" type="button" data-copyrule>' + I.studio + 'Start a new agent from this rule</button>' : ''}</section>
      </div>
      ${a.raw && a.raw.ai ? `<section class="bx-card" id="decisions"><div class="bx-card-h"><h3>${I.gem}AI decisions</h3><span class="bx-sub">every hour · input, model and raw answer · <a href="/api/ai/calls" target="_blank" rel="noopener">JSON</a></span></div><div data-aicalls>${X.skeleton(3, 22)}</div></section>` : ''}
      <section class="bx-card"><div class="bx-card-h"><h3>${I.candle}Open positions</h3><span class="bx-sub">marked live from Lighter</span></div><div data-pos></div></section>
      <section class="bx-card" id="ledger"><div class="bx-card-h"><h3>${I.chain}Ledger</h3><span class="bx-sub">append-only · newest first · ${X.num(a.chain ? a.chain.length : a.trades.length)} rows</span></div><div data-chain class="bx-chainbar">${X.skeleton(1, 18)}</div><div data-ledger></div></section>`;
    CH.line($('[data-curve]', box), [
      { name: a.name, color: CH.COL.ember, area: true, values: a.curve.map((p) => ({ t: p.t, v: p.equity })) },
      { name: 'Hold', color: CH.COL.muted, dash: true, values: a.curve.map((p) => ({ t: p.t, v: p.hold })) },
    ], { base: a.startBook, label: 'Equity curve', emptyText: 'The curve starts after the first hourly tick.' });
    paintPos(); paintLedger(); paintChain(); if (a.raw && a.raw.ai) paintAi();
  }
  // ALPHA's decisions: what it saw (the exact text), what it answered, and a sha256 check you can run here
  async function paintAi() {
    const box = el && $('[data-aicalls]', el); if (!box) return;
    let j; try { j = await X.api('/ai/calls?limit=12'); } catch (e) { box.innerHTML = X.errorBox(e, paintAi); return; }
    if (!j.calls.length) { box.innerHTML = X.empty({ gem: true, title: 'No decision yet', text: 'ALPHA makes its first decision right after the next hourly close.' }); return; }
    const acts = (c) => [...c.sell.map((x) => `<li><span class="bx-side bx-side--sell">Sell</span><b>${esc(x.sym)}</b><span>${esc(x.why)}</span></li>`), ...c.buy.map((x) => `<li><span class="bx-side bx-side--buy">Buy</span><b>${esc(x.sym)}</b><span>${esc(x.why)}</span></li>`)].join('') || '<li class="bx-dim">No trade this hour: it stayed with what it had.</li>';
    box.innerHTML = `<ol class="ai-calls">${j.calls.map((c, i) => `<li class="ai-call"><div class="ai-call__h"><time>${esc(X.utc(c.closedAt))}</time><span class="bx-pill">${esc(c.model.replace('@cf/meta/', ''))}</span><code title="sha256 of the system prompt + input">${esc(c.inputSha256.slice(0, 16))}…</code></div>
      ${c.view ? `<p class="ai-call__v">“${esc(c.view)}”</p>` : ''}<ul class="ai-call__a">${acts(c)}</ul>
      <details${i ? '' : ''}><summary>What the model saw and answered</summary><pre class="ai-pre">${esc(c.input)}</pre><pre class="ai-pre">${esc(c.raw || JSON.stringify(c.output))}</pre><button class="bx-btn bx-btn--quiet bx-btn--sm" type="button" data-aihash="${i}">${I.shield}Check the sha256 here</button><span class="ai-hashres" data-hres="${i}"></span></details></li>`).join('')}</ol>`;
    box.onclick = async (e) => {
      const b = e.target.closest('[data-aihash]'); if (!b) return;
      const c = j.calls[Number(b.dataset.aihash)], out = $(`[data-hres="${b.dataset.aihash}"]`, box);
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(c.system + '\n---\n' + c.input));
      const hex = [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
      out.innerHTML = hex === c.inputSha256 ? `<span class="bx-up">${I.check} matches ${esc(hex.slice(0, 16))}…</span>` : `<span class="bx-down">does not match (${esc(hex.slice(0, 16))}…)</span>`;
    };
  }

  function posHtml(a) {
    return `<div class="bx-tablewrap"><table class="bx-table bx-postable"><thead><tr><th>Market</th><th>Since (UTC)</th><th>Entry</th><th>Size</th><th>Now</th><th>Open P&amp;L</th></tr></thead><tbody>${a.positions.map((p) => {
      const m = S.marks[p.sym] || p.last, pnl = m ? (m - p.entry) * p.qty : p.pnl, pc = m ? ((m - p.entry) / p.entry) * 100 : p.pnlPct;
      return `<tr><td><span class="bx-mkt">${X.mkt(p.sym)}<b>${esc(p.sym)}</b></span></td><td>${esc(X.day(p.t))}</td><td class="mono">${X.price(p.entry)}</td><td class="mono">${X.num(p.qty)}<small> · ${X.usd(p.qty * p.entry, 0)}</small></td><td class="mono">${m ? X.price(m) : '–'}</td><td class="mono bx-${X.tone(pnl)}">${pnl == null ? '–' : (pnl >= 0 ? '+' : '−') + X.usd(Math.abs(pnl), 2)}${pc != null ? `<small> ${X.pct(pc, 2)}</small>` : ''}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  }
  async function paintPos() {
    const box = el && $('[data-pos]', el); if (!box) return;
    const a = S.a;
    if (!a.positions.length) { box.innerHTML = X.empty({ icon: I.inbox, title: 'No open position', text: 'The book is in cash until the rule sees an entry.' }); return; }
    box.innerHTML = posHtml(a);
    const syms = [...new Set(a.positions.map((p) => p.sym))];
    const got = await Promise.all(syms.map((s) => BD.details(s).then((d) => [s, d.mark || d.last]).catch(() => [s, null])));
    let ch = false; for (const [s, v] of got) if (v && S.marks[s] !== v) { S.marks[s] = v; ch = true; }
    const b2 = el && $('[data-pos]', el);
    if (ch && S.a === a && b2) b2.innerHTML = posHtml(a);
  }

  const tradeLi = (x) => `<li class="bx-tr bx-tr--${x.side}" id="t-${esc(x.id)}">
      <div class="bx-tr__h"><span class="bx-side">${x.side === 'sell' ? 'Sell' : 'Buy'}</span><span class="bx-mkt">${X.mkt(x.sym)}<b>${esc(x.sym)}</b></span><span class="bx-kind">${esc((KIND()[x.kind]) || x.kind)}</span><span class="mono bx-tr__px">${X.num(x.qty)} @ ${X.price(x.price)}</span>${x.side === 'sell' && x.pnl != null ? `<span class="mono bx-${X.tone(x.pnl)} bx-tr__pnl">${x.pnl >= 0 ? '+' : '−'}${X.usd(Math.abs(x.pnl), 2)}${x.pnlPct != null ? ` <small>${X.pct(x.pnlPct, 2)}</small>` : ''}</span>` : ''}<time class="bx-tr__t" datetime="${new Date(x.t).toISOString()}">${esc(X.utc(x.t))}</time></div>
      <p class="bx-reason"><span class="bx-reason__ic">${I.gem}</span><span>${esc(x.reason || x.template || 'No reason was stored for this trade.')}</span></p>
      <div class="bx-tr__f"><span class="bx-tr__mode is-${x.mode}">${x.mode === 'replay' ? 'Replay' : 'Live'}</span><span class="bx-tr__c" title="The Lighter candle this fill is priced from">${I.candle}Market ${esc(x.candle.market_id)} · ${esc(X.hm(x.candle.t))} candle · ${x.candle.field === 'c' ? 'close' : x.candle.field === 'o' ? 'open (gap)' : esc(x.candle.field) + ' level'}</span>${x.hash ? `<span class="bx-tr__hash mono" title="hash ${esc(x.hash)}">${I.chain}#${x.seq} ${esc(String(x.hash).slice(0, 8))}…<span class="bx-chk" data-hashok="${esc(x.id)}"></span></span>` : ''}<button class="bx-btn bx-btn--quiet bx-btn--xs" type="button" data-fill="${esc(x.id)}">${I.shield}Check this fill</button></div></li>`;
  function paintLedger() {
    const box = el && $('[data-ledger]', el); if (!box) return;
    const t = S.a.trades.concat(S.older);
    if (!t.length) { box.innerHTML = X.empty({ gem: true, title: 'No trade yet', text: 'The agent checks its rule once an hour. The first trade, with its reason, will appear here.' }); return; }
    const more = t.length > S.shown;
    box.innerHTML = `<ol class="bx-ledger">${t.slice(0, S.shown).map(tradeLi).join('')}</ol>${more ? `<button class="bx-btn bx-btn--quiet bx-btn--sm bx-more" type="button" data-showmore>Show ${Math.min(30, t.length - S.shown)} more (${t.length - S.shown} loaded)</button>` : S.next ? `<button class="bx-btn bx-btn--quiet bx-btn--sm bx-more" type="button" data-older ${S.loadingOlder ? 'disabled' : ''}>${S.loadingOlder ? '<span class="bx-spin"></span>Loading' : 'Load older trades'}</button>` : ''}`;
    paintRowMarks();
  }
  function paintRowMarks() {
    const c = S.chain; if (!c || !el) return;
    $$('[data-hashok]', el).forEach((s) => { const r = c.rows && c.rows[s.dataset.hashok]; if (!r) return; s.className = 'bx-chk ' + (r.ok ? 'is-ok' : 'is-bad'); s.title = r.ok ? 'Hash recomputed in your browser; links to the row before' : r.why; s.innerHTML = r.ok ? I.check : I.x; });
  }
  async function paintChain() {
    const box = el && $('[data-chain]', el); if (!box) return;
    const a = S.a;
    if (!a.trades.length) { box.innerHTML = `<span class="bx-chainst is-idle">${I.chain}<span>The chain starts with the first trade.</span></span>`; return; }
    if (!S.chain) S.chain = await window.BV.agentChain(a);
    const c = S.chain; if (S.a !== a || !el) return;
    const b = $('[data-chain]', el); if (!b) return;
    b.innerHTML = `<span class="bx-chainst ${c.ok ? 'is-ok' : 'is-bad'}">${c.ok ? I.shield : I.alert}<span><b>${c.ok ? 'Chain intact' : 'Chain broken'}</b> · ${esc(c.summary)}</span></span><a class="bx-linkbtn" href="/verify?agent=${encodeURIComponent(a.id)}">Check it yourself ${I.arrow}</a>`;
    paintRowMarks();
  }

  async function load() {
    const my = ++S.seq, id = S.id;
    try {
      const a = await BD.agent(id); if (my !== S.seq) return;
      const changed = !S.a || (S.a.trades[0] && a.trades[0] && S.a.trades[0].id !== a.trades[0].id) || S.a.equity !== a.equity || S.a.status !== a.status;
      if (S.a && (S.a.trades.length !== a.trades.length || (S.a.trades[0] || {}).id !== (a.trades[0] || {}).id)) S.chain = null;
      S.a = a; S.err = null; if (!S.older.length) S.next = a.nextBefore;
      if (changed) paint();
    } catch (e) { if (my !== S.seq) return; S.err = e; if (!S.a) paint(); }
  }
  async function older() {
    if (!S.next || S.loadingOlder) return;
    S.loadingOlder = true; paintLedger();
    try { const r = await BD.olderTrades(S.id, S.next); S.older = S.older.concat(r.trades); S.next = r.nextBefore; S.shown += r.trades.length; }
    catch (e) { X.toast(e.message || 'Could not load older trades.', 'warn'); }
    S.loadingOlder = false; paintLedger();
  }
  async function owner(act) {
    const a = S.a;
    if (act === 'delete' && !(await X.confirmBox({ title: `Remove ${a.name}?`, text: 'It leaves the board and stops trading. Its ledger stays public and readable, as every ledger does.', ok: 'Remove', danger: true }))) return;
    try {
      await A.ensure('Sign in to manage your agent.');
      if (act === 'review') {
        const box = $('[data-review]', el); box.innerHTML = `<div class="bx-card bx-review">${X.skeleton(3, 16)}</div>`;
        try { const r = await X.api(`/agents/${encodeURIComponent(a.id)}/review`, { method: 'POST', body: {} }); box.innerHTML = `<div class="bx-card bx-review"><div class="bx-card-h"><h3>${I.gem}AI review</h3><span class="bx-sub">${esc(r.entries)} recent entries</span></div><p class="bx-reviewtext">${esc(r.review)}</p></div>`; }
        catch (e) { box.innerHTML = `<div class="bx-card bx-review">${e.code === 'quota' || e.status === 403 || e.code === 'plan' ? X.empty({ icon: I.lock, title: 'Reviews come with Holder and Pro', text: esc(e.message) + ' <a href="#account">See plans</a>' }) : X.errorBox(e)}</div>`; }
        return;
      }
      const r = await X.api(`/agents/${encodeURIComponent(a.id)}${act === 'delete' ? '' : '/' + act}`, { method: act === 'delete' ? 'DELETE' : 'POST', body: act === 'delete' ? undefined : {} });
      X.toast(act === 'delete' ? 'Removed. Its ledger stays readable.' : `Agent ${r.status || act + 'd'}.`);
      if (act === 'delete') APP.go('desk'); else load();
    } catch (e) { if (e.code !== 'CLOSED') X.toast(X.errText(e), 'warn'); }
  }

  APP.views.agent = {
    render(root, id) {
      el = root;
      if (S.id !== id) { S.a = null; S.err = null; S.marks = {}; S.chain = null; S.older = []; S.next = null; S.shown = 20; }
      S.id = id; root.innerHTML = shell();
      if (!id) { $('[data-agent]', root).innerHTML = X.empty({ title: 'Pick an agent on the desk', action: '<a class="bx-btn bx-btn--quiet bx-btn--sm" href="#desk">Open the desk</a>' }); return; }
      if (S.a) paint();
      load();
      clearInterval(S.timer); S.timer = setInterval(() => { if (!document.hidden && el && !el.hidden) load(); }, 60000);
      if (!root._wired) {
        root._wired = true;
        root.addEventListener('click', (e) => {
          const f = e.target.closest('[data-fill]'); if (f) { const t = S.a.trades.concat(S.older).find((x) => x.id === f.dataset.fill); if (t) window.BV.fillModal(t, { ...S.a, trades: S.a.trades.concat(S.older) }); return; }
          if (e.target.closest('[data-older]')) { older(); return; }
          if (e.target.closest('[data-showmore]')) { S.shown += 30; paintLedger(); return; }
          const o = e.target.closest('[data-own]'); if (o) { owner(o.dataset.own); return; }
          if (e.target.closest('[data-copyrule]')) { X.store.sset('gweihood:studio-seed', { rule: S.a.rule, from: S.a.name }); APP.go('studio'); }
        });
      }
    },
    leave() { clearInterval(S.timer); },
  };
  A.on(() => { if (el && !el.hidden && S.a) paint(); });
})();
