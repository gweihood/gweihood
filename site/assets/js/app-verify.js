/* GWEIHOOD — verification (window.BV), on agent pages and on /verify. It all runs in YOUR browser:
   - fill check: fetches Lighter's public 1h candle for the trade's market + hour straight from Lighter and compares it with the
     fill rule of API.md (entry / exit condition / max hold = the candle's close; stop / take = the level, inside the candle's
     low–high; a gap = the candle's open). The engine's own answer (/api/verify/fill) is shown next to it;
   - hash chain: every ledger row is re-hashed here with the published formula (SHA-256 in the browser) and every link to the
     row before is checked, over the whole ledger;
   - $GWEI tier: balanceOf read from a public Robinhood Chain node, with the exact call, block and raw answer. */
(() => {
  'use strict';
  const X = window.BX, BD = window.BD, BL = window.BL, CFG = X.CFG, { $, esc, I } = X;
  const BV = window.BV = {};
  const ZERO = '0'.repeat(64);
  const KIND = { entry: 'Entry', exit: 'Exit condition', stop: 'Stop', take: 'Take', maxhold: 'Time limit', ai: 'AI decision' };
  BV.KIND = KIND;

  /* ---------- fill ---------- */
  // what the fill price must equal, per API.md
  function expected(t, c, ctx) {
    const f = t.candle.field || 'c';
    if (f === 'c') return { label: 'the candle\'s close', v: c.c, exact: true };
    if (f === 'o') return { label: 'the candle\'s open (the market gapped past the level)', v: c.o, exact: true };
    // stop / take: the level must be inside the candle's low–high; with the entry and the rule we can compute it exactly
    let lvl = null;
    if (ctx && ctx.entry && ctx.rule && ctx.rule.exit) { const p = f === 'stop' ? ctx.rule.exit.stopPct : ctx.rule.exit.takePct; if (p) lvl = ctx.entry * (1 + (f === 'stop' ? -p : p) / 100); }
    return { label: f === 'stop' ? 'the stop level' : 'the take level', v: lvl, range: true };
  }
  BV.checkFill = async (t, ctx = {}) => {
    const [lc, eng] = await Promise.all([
      BD.candleAt(t.marketId != null ? t.marketId : t.sym, t.candle.t).catch((e) => ({ error: e })),
      BD.verifyFill(t.id).catch((e) => ({ error: e })),
    ]);
    const out = { trade: t, lighter: lc, engine: eng };
    const c = lc && lc.candle;
    if (!c) { out.verdict = lc && lc.error ? 'error' : 'nocandle'; return out; }
    const ex = out.expected = expected(t, c, ctx);
    const inRange = t.price >= c.l * (1 - 1e-9) && t.price <= c.h * (1 + 1e-9);
    if (ex.v != null) {
      out.diff = t.price - ex.v; out.diffPct = (out.diff / ex.v) * 100;
      const same = Math.abs(out.diffPct) < 1e-6 || Math.abs(out.diff) < 1e-9;
      out.verdict = same && (!ex.range || inRange) ? 'match' : Math.abs(out.diffPct) <= 0.01 && inRange ? 'close' : 'mismatch';
    } else out.verdict = inRange ? 'inrange' : 'mismatch';
    return out;
  };
  function candleSvg(c, px) {
    const W = 132, H = 176, mn = Math.min(c.l, px), mx = Math.max(c.h, px), pad = (mx - mn) * 0.14 || mx * 0.002;
    const y = (v) => 12 + (1 - (v - (mn - pad)) / (mx - mn + pad * 2)) * (H - 24);
    const up = c.c >= c.o, col = up ? '#CCFF00' : '#FF4D6D';
    return `<svg class="bx-fillsvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Lighter's candle and the fill price">
      <path d="M46 ${y(c.h)}V${y(c.l)}" stroke="${col}" stroke-width="2"/><rect x="32" y="${Math.min(y(c.o), y(c.c))}" width="28" height="${Math.max(2, Math.abs(y(c.o) - y(c.c)))}" rx="3" fill="${col}"/>
      <path d="M6 ${y(px)}H88" stroke="#CCFF00" stroke-width="2" stroke-dasharray="4 3"/><circle cx="88" cy="${y(px)}" r="4.5" fill="#CCFF00"/>
      <text x="96" y="${y(px) + 4}" class="bx-ax" style="fill:#CCFF00">fill</text></svg>`;
  }
  BV.fillHtml = (r) => {
    const t = r.trade, c = r.lighter && r.lighter.candle, ex = r.expected;
    const V = {
      match: ['ok', 'The fill matches Lighter', `${KIND[t.kind] || 'This fill'} fills at ${ex && ex.label}. Lighter's ${t.sym} candle of ${X.utc(t.candle.t)} agrees to the last digit.`],
      close: ['ok', 'The fill matches Lighter', `Equal to ${ex && ex.label} within ${Math.abs(r.diffPct).toFixed(4)}% (rounding).`],
      inrange: ['ok', 'Inside that hour\'s range', `${KIND[t.kind] || 'This fill'} fills at ${ex && ex.label}; the price lies between the candle's low and high, as it must.`],
      mismatch: ['bad', 'Does not match', ex && ex.v != null ? `${KIND[t.kind] || 'This fill'} should fill at ${ex.label} (${X.price(ex.v)}), but the ledger says ${X.price(t.price)}.` : 'The fill price is outside that hour\'s low–high range on Lighter.'],
      nocandle: ['warn', 'No candle for that hour', 'Lighter returned no 1h candle that opens at this hour. The market may have been paused.'],
      error: ['bad', 'Could not reach Lighter', (r.lighter && r.lighter.error && r.lighter.error.message) || 'Try again in a moment.'],
    }[r.verdict];
    const e = r.engine || {}, ck = e.check;
    const engLine = e.error ? `<span class="bx-dim">The engine's own check is not available right now (${esc(e.error.message || 'offline')}). The check above does not need it.</span>`
      : ck ? `<span>The engine checked it too: <b class="${ck.match ? 'bx-up' : 'bx-down'}">${ck.match ? 'match' : 'no match'}</b>. ${esc(ck.text || '')}</span>` : '<span>The engine answered without a check.</span>';
    return `<div class="bx-verdict bx-verdict--${V[0]}"><span>${V[0] === 'ok' ? I.check : V[0] === 'bad' ? I.x : I.info}</span><div><b>${V[1]}</b><p>${esc(V[2])}</p></div></div>
      ${c ? `<div class="bx-fillgrid">${candleSvg(c, t.price)}<dl class="bx-fees">
        <div><dt>Trade</dt><dd>#${esc(t.seq)} · ${t.side === 'sell' ? 'Sell' : 'Buy'} ${X.num(t.qty)} ${esc(t.sym)} · ${esc(KIND[t.kind] || t.kind)}</dd></div>
        <div><dt>Ledger fill</dt><dd class="mono" style="color:var(--amber)">${X.price(t.price)}</dd></div>
        ${ex && ex.v != null ? `<div><dt>Expected (${esc(ex.label.replace(/ \(.*/, ''))})</dt><dd class="mono">${X.price(ex.v)}</dd></div>` : ''}
        <div><dt>Candle (UTC)</dt><dd>${esc(X.utc(c.t))} · market ${esc(r.lighter.market_id)}</dd></div>
        <div><dt>Open · High</dt><dd class="mono">${X.price(c.o)} · ${X.price(c.h)}</dd></div>
        <div><dt>Low · Close</dt><dd class="mono">${X.price(c.l)} · ${X.price(c.c)}</dd></div></dl></div>` : ''}
      <p class="bx-fine">${I.ext}<span>Read by your browser from Lighter: <a href="${esc((r.lighter && r.lighter.url) || BD.LIGHTER)}" target="_blank" rel="noopener" class="bx-break">${esc((r.lighter && r.lighter.url) || BD.LIGHTER)}</a></span></p>
      <p class="bx-fine">${I.shield}${engLine}</p>`;
  };
  BV.fillModal = async (t, a) => {
    const m = X.modal('bx-fill', `<span class="bx-mic">${I.shield}</span><h2>Check this fill</h2><p class="bx-modal__p">${esc(a ? a.name + ' · ' : '')}${t.side === 'sell' ? 'Sell' : 'Buy'} ${esc(t.sym)} at ${X.price(t.price)} · ${esc(X.utc(t.t))}. Your browser now asks Lighter for that hour's candle.</p><div data-out>${X.skeleton(4, 20)}</div>`, { wide: true });
    const ctx = { rule: a && a.rule };
    if (t.side === 'sell' && a) { const buy = (a.trades || []).filter((x) => x.sym === t.sym && x.side === 'buy' && x.seq < t.seq).sort((p, q) => q.seq - p.seq)[0]; if (buy) ctx.entry = buy.price; }
    const r = await BV.checkFill(t, ctx);
    const out = $('[data-out]', m); if (out) out.innerHTML = BV.fillHtml(r);
    return r;
  };

  /* ---------- hash chain (recomputed here) ---------- */
  BV.chain = async (trades) => {
    const rows = trades.slice().sort((p, q) => p.seq - q.seq);
    const res = {}; let brokenAt = null, why = '', recomputed = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], prev = rows[i - 1]; let ok = true, w = '';
      const want = i === 0 ? ZERO : prev.hash;
      if (i === 0 && r.seq !== 1) { /* a partial ledger: we can only check links inside it */ }
      else if (String(r.prevHash).toLowerCase() !== String(want).toLowerCase()) { ok = false; w = i === 0 ? 'The first row must point to 64 zeros.' : `Row ${r.seq} does not point to row ${prev.seq}.`; }
      if (ok) {
        try { const h = await BL.tradeHash(r.raw || r); if (h === String(r.hash).toLowerCase()) recomputed++; else { ok = false; w = `Row ${r.seq}'s content does not hash to its stored hash: it was changed after it was written.`; } }
        catch (e) { ok = false; w = 'This browser cannot compute SHA-256 here (needs https).'; }
      }
      if (!ok && brokenAt == null) { brokenAt = r.seq; why = w; }
      res[r.id] = { ok, why: w };
    }
    const n = rows.length, ok = brokenAt == null;
    const full = n && rows[0].seq === 1;
    return { ok, rows: res, n, recomputed, brokenAt, full, head: n ? rows[n - 1].hash : null,
      summary: ok ? `${n} row${n === 1 ? '' : 's'}${full ? ' from the first' : ''}, every hash recomputed in your browser and every row linked to the one before.` : `${why} Every row after it is no longer trustworthy.` };
  };
  // the whole ledger of an agent (ascending), then the chain check
  BV.agentChain = async (a) => {
    let rows;
    try { rows = await BD.allTrades(a.id); } catch (e) { rows = a.trades; }
    return BV.chain(rows);
  };

  /* ---------- $GWEI tier (public node, exact call) ---------- */
  BV.tier = async (addresses) => {
    const ca = String(CFG.contractAddress || '').trim();
    const addrs = (addresses || []).filter((a) => X.ADDR.test(a));
    const calls = addrs.map((a) => ({ method: 'eth_call', to: ca || '<$GWEI contract, set at launch>', data: '0x70a08231' + a.toLowerCase().replace(/^0x/, '').padStart(64, '0') }));
    if (!X.ADDR.test(ca)) return { live: false, calls, tier: 'Free', total: 0, each: addrs.map((a) => ({ address: a, bal: 0 })) };
    const C = window.BC;
    const r = await C.rpcBatch([{ method: 'eth_blockNumber' }, { method: 'eth_call', params: [{ to: ca, data: '0x313ce567' }, 'latest'] }, ...calls.map((c) => ({ method: 'eth_call', params: [{ to: c.to, data: c.data }, 'latest'] }))]);
    const block = r[0] && r[0].result ? parseInt(r[0].result, 16) : null;
    const dec = r[1] && r[1].result && r[1].result !== '0x' ? Number(BigInt(r[1].result)) : 18;
    const each = addrs.map((a, i) => { const x = r[i + 2]; const raw = x && x.result ? x.result : null; return { address: a, raw, bal: raw && raw.length >= 66 ? Number(X.units(C.big(raw.slice(0, 66)), dec)) : raw === '0x' ? 0 : null, error: x && x.error && x.error.message }; });
    const total = each.reduce((s, e) => s + (e.bal || 0), 0);
    const holder = Number(CFG.holderMin) || 0, pro = Number(CFG.proMin) || 0;
    return { live: true, ca, calls, each, total, block, decimals: dec, node: C.node(), tier: pro && total >= pro ? 'Pro' : holder && total >= holder ? 'Holder' : 'Free' };
  };
  // the CA itself is shown in full only in the home hero (house rule): here it is shortened, the rest of the call is exact
  const shortCa = (to) => (X.ADDR.test(String(to || '')) ? X.short(to, 4) + ' ($GWEI, full address on the home page)' : to);
  const callCode = (c) => `<code class="bx-code">eth_call({ to: "${esc(shortCa(c.to))}", data: "${esc(c.data)}" }, "latest")</code>`;
  BV.tierHtml = (r) => {
    if (!r.live) return `<div class="bx-verdict bx-verdict--warn"><span>${I.info}</span><div><b>Everyone is Free until launch</b><p>The $GWEI contract does not exist yet, so there is no balance to read. Once it does, this is the exact call made for each wallet:</p></div></div>${r.calls.map(callCode).join('')}`;
    return `<div class="bx-verdict bx-verdict--ok"><span>${I.check}</span><div><b>${esc(r.tier)} · ${X.num(r.total)} $GWEI</b><p>Summed across ${r.each.length} wallet${r.each.length === 1 ? '' : 's'} at block ${esc(r.block)}. Holder from ${X.num(CFG.holderMin)}, Pro from ${X.num(CFG.proMin)}. Holding is enough, no staking.</p></div></div>
      ${r.each.map((e, i) => `<div class="bx-callrow"><span class="mono">${esc(X.short(e.address, 6))}</span><b class="mono">${e.bal == null ? esc(e.error || '–') : X.num(e.bal)}</b></div>${callCode(r.calls[i])}<code class="bx-code bx-code--dim">→ ${esc(e.raw || e.error || 'no answer')}</code>`).join('')}
      <p class="bx-fine">${I.ext}<span>Read from ${esc(r.node || 'a public Robinhood Chain node')}, not through Gweihood.</span></p>`;
  };

  /* ---------- /verify page ---------- */
  BV.page = async (root) => {
    const Q = new URLSearchParams(location.search);
    root.innerHTML = `
      <div class="bx-vhero"><span class="bx-kicker"><i class="bx-live"></i>Verification</span><h1 class="bx-h1">Don't take our word for it.</h1>
        <p class="bx-lead">Every paper fill names the exact Lighter candle it was priced from, and every agent's ledger is a hash chain. Anyone can check both, here in the browser or by hand.</p></div>
      <div class="bx-vgrid">
        <section class="bx-card bx-vcheck"><div class="bx-card-h"><h3>${I.shield}Live checker</h3><span class="bx-sub">runs in your browser</span></div>
          <label class="bx-lbl" for="vAgent">Agent</label><div class="bx-selwrap"><select class="bx-in" id="vAgent" data-va><option value="">Loading the desk…</option></select>${I.down}</div>
          <div data-vbody></div></section>
        <aside class="bx-card bx-vhow"><div class="bx-card-h"><h3>${I.book}By hand</h3></div>
          <ol class="bx-num">
            <li><b>Find the candle.</b> Each trade lists its Lighter market id and the hour (UTC) of its candle.</li>
            <li><b>Ask Lighter.</b> Open <code class="bx-icode">${esc(BD.LIGHTER)}/candles?market_id=&lt;id&gt;&amp;resolution=1h&amp;start_timestamp=&lt;hour−3600&gt;&amp;end_timestamp=&lt;hour+7200&gt;&amp;count_back=4</code> and take the candle whose <code class="bx-icode">t</code> is the hour × 1000.</li>
            <li><b>Compare.</b> Entries, exit conditions and time limits fill at that candle's close <code class="bx-icode">c</code>. A stop or take fills at its level (entry × (1 ∓ %)), which must lie between <code class="bx-icode">l</code> and <code class="bx-icode">h</code>; if the market opened past the level, at the open <code class="bx-icode">o</code>.</li>
            <li><b>Walk the chain.</b> Get the full ledger from <code class="bx-icode">/api/v1/agents/&lt;id&gt;/trades?limit=500&amp;all=1</code>. For each row, <code class="bx-icode">${esc(BL.HASH_SPEC.split(';')[0])}</code> must equal its <code class="bx-icode">hash</code>, and its <code class="bx-icode">prevHash</code> must equal the row before's hash (64 zeros for the first).</li>
          </ol>
          <details class="bx-snip"><summary>${I.book}JavaScript you can paste in any console</summary><pre class="bx-code">const rows = (await (await fetch('${esc(location.origin)}/api/v1/agents/AGENT_ID/trades?limit=500&amp;all=1')).json()).trades;
let prev = '0'.repeat(64);
for (const r of rows) {
  const a = ['gwei1', r.prevHash, r.agent, r.seq, r.mode, r.sym, r.marketId, r.side, r.kind, r.hour, r.price, r.qty, r.value, r.fee, r.pnl, r.template];
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(a))))].map(b => b.toString(16).padStart(2, '0')).join('');
  if (r.prevHash !== prev || h !== r.hash) { console.log('broken at', r.seq); break; }
  prev = r.hash;
}
console.log('checked', rows.length, 'rows');</pre></details>
          <p class="bx-fine">${I.info}<span>The read-only API needs no key. Details on the <a href="/docs">docs page</a>.</span></p></aside>
      </div>
      <section class="bx-card bx-vtier"><div class="bx-card-h"><h3>${I.wallet}$GWEI tier read</h3><span class="bx-sub">public Robinhood Chain node</span></div>
        <p class="bx-sub bx-vtier__p">Plans follow the $GWEI held across linked wallets. Paste any address to see the exact on-chain call and its raw answer.</p>
        <form class="bx-row bx-row--wrap bx-tform" data-tf><input class="bx-in" placeholder="0x… any wallet address" aria-label="Wallet address" data-ta autocomplete="off" spellcheck="false"><button class="bx-btn bx-btn--ember" type="submit">Read tier</button></form>
        <div data-tout class="bx-tout"></div></section>`;
    const sel = $('[data-va]', root), body = $('[data-vbody]', root);
    let desk = null;
    try { desk = await BD.desk(); } catch (e) { sel.innerHTML = '<option value="">The desk is not reachable</option>'; body.innerHTML = X.errorBox(e, () => BV.page(root)); }
    if (desk) {
      if (!desk.agents.length) { sel.innerHTML = '<option value="">No agent yet</option>'; body.innerHTML = X.empty({ title: 'Nothing to verify yet', text: 'Agents appear after the first hourly tick.' }); }
      else {
        sel.innerHTML = desk.agents.map((a) => `<option value="${esc(a.id)}">${esc(a.name)} · ${a.trades} trade${a.trades === 1 ? '' : 's'}</option>`).join('');
        const want = Q.get('agent'); if (want && desk.agents.some((a) => a.id === want)) sel.value = want;
        else { const best = desk.agents.find((a) => a.trades > 0); if (best) sel.value = best.id; }
        let seq = 0;
        const show = async () => {
          const my = ++seq; body.innerHTML = X.skeleton(4, 20);
          let a; try { a = await BD.agent(sel.value); } catch (e) { if (my === seq) body.innerHTML = X.errorBox(e, show); return; }
          if (my !== seq) return;
          if (!a.trades.length) { body.innerHTML = X.empty({ title: 'No trade yet', text: 'This agent has not traded, so there is nothing to check.' }); return; }
          body.innerHTML = `<div data-vchain class="bx-chainbar">${X.skeleton(1, 18)}</div>
            <label class="bx-lbl" for="vTrade">Trade</label><div class="bx-selwrap"><select class="bx-in" id="vTrade" data-vt>${a.trades.map((t) => `<option value="${esc(t.id)}">#${t.seq} · ${t.side === 'sell' ? 'Sell' : 'Buy'} ${esc(t.sym)} @ ${X.price(t.price)} · ${esc(KIND[t.kind] || t.kind)} · ${esc(X.utc(t.t))}</option>`).join('')}</select>${I.down}</div>
            <button class="bx-btn bx-btn--ember bx-btn--block bx-vgo" type="button" data-vgo>${I.shield}Check this fill</button><div data-vout class="bx-vout"></div>`;
          BV.agentChain(a).then((c) => { const b = $('[data-vchain]', body); if (b && my === seq) b.innerHTML = `<span class="bx-chainst ${c.ok ? 'is-ok' : 'is-bad'}">${c.ok ? I.shield : I.alert}<span><b>${c.ok ? 'Chain intact' : 'Chain broken'}</b> · ${esc(c.summary)}</span></span>`; });
          $('[data-vgo]', body).addEventListener('click', async () => {
            const t = a.trades.find((x) => x.id === $('[data-vt]', body).value); const out = $('[data-vout]', body);
            out.innerHTML = X.skeleton(4, 20);
            const ctx = { rule: a.rule }; if (t.side === 'sell') { const buy = a.trades.filter((x) => x.sym === t.sym && x.side === 'buy' && x.seq < t.seq).sort((p, q) => q.seq - p.seq)[0]; if (buy) ctx.entry = buy.price; }
            out.innerHTML = BV.fillHtml(await BV.checkFill(t, ctx));
          });
          const wantT = Q.get('trade'); if (wantT && a.trades.some((x) => x.id === wantT)) { $('[data-vt]', body).value = wantT; $('[data-vgo]', body).click(); }
        };
        sel.addEventListener('change', show); show();
      }
    }
    $('[data-tf]', root).addEventListener('submit', async (e) => {
      e.preventDefault(); const v = $('[data-ta]', root).value.trim(), out = $('[data-tout]', root);
      if (!X.ADDR.test(v)) { out.innerHTML = '<p class="bx-err">That is not a wallet address. It starts with 0x and has 40 more characters.</p>'; return; }
      if (window.BC && !window.BC.validChecksum(v)) { out.innerHTML = '<p class="bx-err">The capital letters in this address do not match its checksum. Copy it again.</p>'; return; }
      out.innerHTML = X.skeleton(3, 18);
      try { out.innerHTML = BV.tierHtml(await BV.tier([v])); } catch (er) { out.innerHTML = X.errorBox(er); }
    });
  };
})();
