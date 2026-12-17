/* GWEIHOOD · /verify proof desk ([data-rv]). Paste a fill id (sniper.3), a signed receipt or a whole proof bundle; everything is
   checked in THIS browser with REINPROOF (signature + hash, EIP-191, the published signer) and REINREPLAY (Lighter's own candles,
   fetched straight from api.rh.lighter.xyz). Links: #id=<fill> · #agent=<agent> (its bundle) · #paste (handed over by the home
   X-ray through sessionStorage) · ?q=<anything the hero box got>. Share card PNG + receipt / bundle downloads. */
(() => {
  'use strict';
  const D = document, W = window;
  const $ = (s, r = D) => r.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const P = () => W.REINPROOF, R = () => W.REINREPLAY;
  const SIGNER = () => String((W.GWEIHOOD && W.GWEIHOOD.receiptSigner) || '').toLowerCase();
  const EXP = () => String((W.GWEIHOOD && W.GWEIHOOD.explorer) || 'https://robinhoodchain.blockscout.com').replace(/\/$/, '');
  const AGENT = /^[a-z][a-z0-9-]{1,23}$/;
  const short = (a, n = 6) => (a ? a.slice(0, n) + '…' + a.slice(-4) : '');
  const usdS = (v) => (v == null ? '–' : (v < 0 ? '−$' : '+$') + Math.abs(v).toFixed(2));
  const getJ = async (u) => { const r = await fetch(u, { cache: 'no-store', headers: { accept: 'application/json' } });
    if (!r.ok) { let m = ''; try { m = (await r.json()).error || ''; } catch (e) { /* not JSON */ } throw Object.assign(new Error(r.status === 404 ? 'Not found on the desk.' : m || 'HTTP ' + r.status), { status: r.status }); } return r.json(); };
  const save = (name, data, type = 'application/json') => { const b = data instanceof Blob ? data : new Blob([data], { type }); const a = D.createElement('a');
    a.href = URL.createObjectURL(b); a.download = name; D.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800); };
  const verdictHtml = (ok, big, small) => `<div class="rv-verdict ${ok ? 'is-ok' : 'is-bad'}"><b>${esc(big)}</b><span>${small}</span></div>`;
  const row = (k, v, cls = '') => `<div class="rv-kv__r"><dt>${esc(k)}</dt><dd class="${cls}">${v}</dd></div>`;

  function boot() {
    const root = $('[data-rv]'); if (!root || !P() || !R()) return;
    const form = $('[data-rv-form]', root), input = $('#rv-in', root), out = $('[data-rv-out]', root), err = $('[data-rv-err]', root), fileIn = $('[data-rv-filein]', root);
    let run = 0, cur = null;   // cur = { kind, receipt?, bundle?, j? }
    const fail = (m) => { err.textContent = m; err.hidden = !m; };

    /* ---------- one receipt (from an id or pasted) ---------- */
    async function showReceipt(rc, mine) {
      const v = await P().checkReceipt(rc, { expected: SIGNER() }); if (mine !== run) return;
      const f = rc.fill || {};
      cur = { kind: 'receipt', receipt: rc, v, j: null };
      out.innerHTML = `<div class="rv-card">
        <div class="rv-card__top"><span>Receipt · ${esc(f.id || '?')}</span><span>${esc(f.paper === false ? '' : 'paper trade')}</span></div>
        ${verdictHtml(v.ok, v.ok ? 'Valid receipt' : 'Does not verify', v.ok ? `The signature recovers to <code>${esc(short(v.signer, 8))}</code>${v.matchesKey ? ', the published Gweihood receipt key' : ' — <b class="is-bad">not the published Gweihood key</b>'}, and the fill's fields still give its hash.` : esc(v.reason || 'The signature or the hash does not match.'))}
        <dl class="rv-kv">
          ${row('Agent · fill', `${esc(f.agent)} · #${esc(f.seq)}`)}
          ${row('Trade', `${esc(f.sym)} ${f.side === 'sell' ? 'sold' : 'bought'} at ${esc(R().px(f.price))} · ${esc(f.kind || '')}`)}
          ${row('Hour', esc(f.hour ? R().utc(f.hour) : '–'))}
          ${f.pnl != null ? row('Paper PnL', esc(usdS(f.pnl)), f.pnl >= 0 ? 'is-ok' : 'is-bad') : ''}
          ${row('Hash', `<code>${esc(f.hash || '')}</code>`, v.hashOk ? 'is-ok' : 'is-bad')}
          ${row('Signer', `<code>${esc(v.signer || '–')}</code> <a href="${esc(EXP() + '/address/' + (v.signer || ''))}" target="_blank" rel="noopener">explorer ↗</a>`, v.matchesKey ? 'is-ok' : 'is-bad')}
        </dl>
        <div class="rv-replay"><div class="rv-replay__bar"><span>Trade replay · Lighter 1h</span><span class="rt-ph__verdict" data-rv-verdict>Replaying…</span></div><div class="rt-ph__chart" data-rv-chart><p>Asking Lighter for the candles of this trade…</p></div><ul class="rt-ph__checks" data-rv-checks></ul></div>
        <div class="rt-acts rv-acts"><button class="rt-btn" type="button" data-rv-card${v.ok ? '' : ' disabled'}>Share card (PNG)</button><button class="rt-btn rt-btn--line" type="button" data-rv-dl-rcpt>Download receipt</button>${AGENT.test(f.agent || '') ? `<a class="rt-btn rt-btn--line" href="#agent=${esc(f.agent)}">Check ${esc(f.agent)}'s whole chain</a>` : ''}</div>
      </div>`;
      if (!f.candle || f.marketId == null) { $('[data-rv-chart]', out).innerHTML = '<p>This receipt names no Lighter candle.</p>'; $('[data-rv-verdict]', out).textContent = '–'; return; }
      try {
        const w = R().window(f), cs = await R().candles(f.marketId, w.from, w.to); if (mine !== run) return;
        const j = R().judge(f, cs.candles); cur.j = j;
        $('[data-rv-chart]', out).innerHTML = R().svg(f, cs.candles, j) + `<a class="rt-ph__src" href="${esc(cs.url)}" target="_blank" rel="noopener">Lighter's candles: api.rh.lighter.xyz ↗</a>`;
        $('[data-rv-checks]', out).innerHTML = j.checks.map((c) => `<li class="${c.ok ? 'is-ok' : 'is-bad'}"><b>${c.ok ? '✓' : '✗'} ${esc(c.label)}</b><span>${esc(c.text)}</span></li>`).join('');
        const vd = $('[data-rv-verdict]', out); vd.className = 'rt-ph__verdict ' + (j.verdict === 'match' ? 'is-ok' : 'is-bad');
        vd.textContent = j.verdict === 'match' ? 'MATCHES LIGHTER ✓' : j.verdict === 'nocandle' ? 'NO CANDLE FROM LIGHTER' : 'DOES NOT MATCH ✗';
      } catch (e) { if (mine !== run) return; $('[data-rv-chart]', out).innerHTML = '<p>Lighter did not answer. Some networks drop its connections now and then. Try again.</p>'; $('[data-rv-verdict]', out).textContent = 'Try again'; }
    }

    /* ---------- a whole bundle ---------- */
    async function showBundle(b, mine) {
      cur = { kind: 'bundle', bundle: b };
      out.innerHTML = `<div class="rv-card"><div class="rv-card__top"><span>Bundle · ${esc(b.name || b.agent || '?')}</span><span>${esc((b.fills || []).length)} fills</span></div><div class="rt-scan"><div class="rt-scan__bar" data-rv-bar style="--p:.02"><i></i></div><ul class="rt-scan__log"><li data-rv-step>Re-hashing every fill in your browser…</li></ul></div></div>`;
      const n = (b.fills || []).length;
      const c = await P().checkBundle(b, { expected: SIGNER(), onProgress: (p, k) => { const bar = $('[data-rv-bar]', out); if (bar) bar.style.setProperty('--p', Math.min(1, p)); const st = $('[data-rv-step]', out); if (st) st.textContent = `Re-hashing fill ${k} of ${n}…`; } });
      if (mine !== run) return;
      cur.c = c;
      const closes = (b.fills || []).filter((f) => f.side === 'sell'), wins = closes.filter((f) => f.pnl > 0).length, real = closes.reduce((t, f) => t + (f.pnl || 0), 0);
      const last = (b.fills || []).slice(-39).reverse();
      out.innerHTML = `<div class="rv-card">
        <div class="rv-card__top"><span>Bundle · ${esc(b.name || b.agent || '?')}</span><span>${esc(n)} fills · paper</span></div>
        ${verdictHtml(c.ok, c.ok ? 'Chain intact' : 'Does not verify', c.ok ? `${esc(c.length)} fills re-hashed and linked in your browser, the head sealed by <code>${esc(short(c.signer, 8))}</code>${c.matchesKey ? ', the published Gweihood receipt key' : ' — <b class="is-bad">not the published Gweihood key</b>'}.` : esc(c.reason || 'The chain or the seal does not match.') + (c.brokenAt != null ? ` <a href="#id=${esc(b.agent)}.${esc(c.brokenAt)}">Open fill #${esc(c.brokenAt)}</a>` : ''))}
        <dl class="rv-kv">
          ${row('Seal', c.sealOk ? 'signature ✓' : 'signature ✗', c.sealOk ? 'is-ok' : 'is-bad')}
          ${row('Chain', c.chainOk ? `${esc(c.length)} links ✓` : `breaks at fill #${esc(c.brokenAt == null ? '?' : c.brokenAt)}`, c.chainOk ? 'is-ok' : 'is-bad')}
          ${row('Head', `<code>${esc(c.head || '–')}</code>`)}
          ${row('Closed trades', `${closes.length} · ${wins} ended above their entry · realized ${esc(usdS(real))} paper`)}
          ${row('Signer', `<code>${esc(c.signer || '–')}</code>`, c.matchesKey ? 'is-ok' : 'is-bad')}
        </dl>
        <div class="rv-light" data-rv-light><button class="rt-btn rt-btn--line" type="button" data-rv-lighter>Check every fill on Lighter</button><span>One request per market, straight from Lighter to your browser.</span></div>
        <ol class="rt-pad__fills rv-fills">${last.map((f) => `<li><a href="#id=${esc(f.id)}"><span>#${f.seq}</span><b>${esc(f.sym)} ${f.side === 'sell' ? 'SELL' : 'BUY'}</b><span>${esc(R().px(f.price))}</span><span></span>${f.pnl != null ? `<span class="${f.pnl >= 0 ? 'is-ok' : 'is-bad'}">${esc(usdS(f.pnl))}</span>` : '<span>entry</span>'}<span>replay →</span></a></li>`).join('')}</ol>
        ${n > 39 ? `<p class="rt-fine">The last 39 of ${n} fills. Every one of them was re-hashed above.</p>` : ''}
        <div class="rt-acts rv-acts"><button class="rt-btn" type="button" data-rv-dl-bundle>Download bundle</button><a class="rt-btn rt-btn--line" href="/docs/verify#yourself">Check it offline (30 lines)</a></div>
      </div>`;
    }

    /* ---------- routing ---------- */
    async function check(x, { quiet } = {}) {
      const mine = ++run; fail('');
      let r; try { r = P().read(x); } catch (e) { if (!quiet) fail(e.message || 'That is not a fill id, a receipt or a bundle.'); out.innerHTML = ''; return; }
      out.innerHTML = '<div class="rv-card"><div class="rt-scan"><ul class="rt-scan__log"><li>Reading…</li></ul></div></div>';
      try {
        if (r.kind === 'id') { const rc = await getJ('/api/receipt/' + encodeURIComponent(r.id)); if (mine === run) await showReceipt(rc, mine); }
        else if (r.kind === 'receipt') await showReceipt(r.value, mine);
        else await showBundle(r.value, mine);
      } catch (e) { if (mine === run) { out.innerHTML = ''; fail(e.status === 404 ? 'No fill with that id on the desk. Ids look like sniper.3 (agent.number).' : 'Could not read it: ' + (e.message || e)); } }
    }
    async function agent(id) {
      const mine = ++run; fail(''); input.value = '';
      out.innerHTML = '<div class="rv-card"><div class="rt-scan"><ul class="rt-scan__log"><li>Fetching ' + esc(id) + '’s proof bundle…</li></ul></div></div>';
      try { const b = await getJ('/api/proof/bundle/' + encodeURIComponent(id)); if (mine === run) await showBundle(b, mine); }
      catch (e) { if (mine === run) { out.innerHTML = ''; fail(e.status === 404 ? 'No agent called ' + id + '.' : 'The bundle could not be read just now: ' + (e.message || e)); } }
    }
    function route() {
      const h = location.hash, sp = new URLSearchParams(location.search), q = sp.get('q') || sp.get('id');
      let m = h.match(/^#(?:id|fill)=([a-z0-9-]{2,24}\.\d{1,9})$/i);
      if (m) { input.value = m[1]; check(m[1]); return true; }
      m = h.match(/^#agent=([a-z0-9-]{2,24})$/i); if (m && AGENT.test(m[1].toLowerCase())) { agent(m[1].toLowerCase()); return true; }
      if (h === '#paste') { let t = ''; try { t = sessionStorage.getItem('gweihood:verify:paste') || ''; sessionStorage.removeItem('gweihood:verify:paste'); } catch (e) { /* private mode */ }
        if (t) { input.value = t.length > 4000 ? '' : t; check(t); return true; } }
      if (q) { const s = q.trim(); input.value = s;
        if (/^0x[0-9a-fA-F]{40}$/.test(s)) { out.innerHTML = `<div class="rv-card rv-card--note"><p>That is an address, not a fill. <a class="rt-btn" href="/app#xray/${esc(s)}">X-ray it in the app</a></p></div>`; return true; }
        check(s); return true; }
      return false;
    }

    form.addEventListener('submit', (e) => { e.preventDefault(); const v = input.value.trim(); if (!v) { fail('Paste a fill id, a receipt or a bundle first.'); input.focus(); return; }
      const m = v.match(/^[a-z][a-z0-9-]{1,23}\.\d{1,9}$/i); if (m) { if (location.hash !== '#id=' + v) history.replaceState(null, '', '#id=' + v); } check(v); });
    root.addEventListener('click', async (e) => {
      const t = e.target.closest('button, a'); if (!t) return;
      if (t.matches('[data-rv-try]')) { const k = t.getAttribute('data-rv-try'); if (k.startsWith('agent:')) { location.hash = 'agent=' + k.slice(6); } else { input.value = k; form.requestSubmit(); } return; }
      if (t.matches('[data-rv-file]')) { fileIn.click(); return; }
      if (t.matches('[data-rv-dl-rcpt]') && cur && cur.receipt) { save(`gweihood-${cur.receipt.fill.id}-receipt.json`, JSON.stringify(cur.receipt, null, 2)); return; }
      if (t.matches('[data-rv-dl-bundle]') && cur && cur.bundle) { save(`gweihood-${cur.bundle.agent}-bundle.json`, JSON.stringify(cur.bundle, null, 1)); return; }
      if (t.matches('[data-rv-card]') && cur && cur.receipt && cur.v && cur.v.ok) { t.disabled = true; try { const blob = await R().card(cur.receipt, cur.j, { sigOk: true, name: cur.receipt.fill.agent }); if (blob) save(`gweihood-${cur.receipt.fill.id}.png`, blob, 'image/png'); } finally { t.disabled = false; } return; }
      if (t.matches('[data-rv-lighter]') && cur && cur.bundle) { const box = $('[data-rv-light]', out); const fills = cur.bundle.fills || [];
        box.innerHTML = `<span class="rt-mono">Asking Lighter… 0 of ${fills.length}</span>`;
        try { const L = await R().checkAll(fills, (res, done) => { box.innerHTML = `<span class="rt-mono">Asking Lighter… ${done} of ${res.n}</span>`; });
          box.innerHTML = L.bad.length ? `<b class="is-bad">${L.bad.length} of ${L.n} fills do not match Lighter</b> <span>${L.bad.slice(0, 8).map((x) => `<a href="#id=${esc(x)}">${esc(x)}</a>`).join(' · ')}</span>`
            : `<b class="is-ok">${L.ok} of ${L.n - L.miss} fills match Lighter's own candles ✓</b>${L.miss ? ` <span>${L.miss} candles not returned by Lighter</span>` : ''}`;
        } catch (x) { box.innerHTML = '<span class="is-bad">Lighter did not answer. Try again.</span>'; }
      }
    });
    fileIn.addEventListener('change', async () => { const f = fileIn.files && fileIn.files[0]; if (!f) return; if (f.size > 8e6) { fail('That file is too big for a bundle.'); return; }
      const t = await f.text(); input.value = t.length > 4000 ? '' : t; input.placeholder = f.name + ' loaded'; check(t); fileIn.value = ''; });
    input.addEventListener('paste', (e) => { const t = (e.clipboardData || W.clipboardData).getData('text'); if (t && t.length > 4000) { e.preventDefault(); input.value = ''; input.placeholder = 'Pasted ' + Math.round(t.length / 1024) + ' KB'; check(t); } });
    /* ---------- $GWEI tier read for any wallet: the exact eth_call and its raw answer ---------- */
    const tf = $('[data-rv-tier-form]', root);
    if (tf) tf.addEventListener('submit', async (e) => {
      e.preventDefault(); const a = $('#rv-tier-in', root).value.trim(), o = $('[data-rv-tier-out]', root), CFG = W.GWEIHOOD || {};
      if (!/^0x[0-9a-fA-F]{40}$/.test(a)) { o.innerHTML = '<p class="rt-err">That is not a wallet address. It starts with 0x and has 40 more characters.</p>'; return; }
      const ca = String(CFG.contractAddress || '').trim(), data = '0x70a08231' + a.slice(2).toLowerCase().padStart(64, '0');
      const call = `eth_call  to: ${ca || '<$GWEI contract, set at launch>'}\n          data: ${data}   (balanceOf ${a})`;
      const hold = Number(CFG.holderMin) || 0, pro = Number(CFG.proMin) || 0, n = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 2 });
      if (!/^0x[0-9a-fA-F]{40}$/.test(ca)) { o.innerHTML = `<p><b>Everyone is Free until launch.</b> The $GWEI contract does not exist yet, so there is no balance to read. Once it does, this is the exact call:</p><pre class="rv-code">${esc(call)}</pre>`; return; }
      o.innerHTML = '<p class="rt-mono">Reading Robinhood Chain…</p>';
      try {
        const q = [{ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }, { jsonrpc: '2.0', id: 2, method: 'eth_call', params: [{ to: ca, data: '0x313ce567' }, 'latest'] }, { jsonrpc: '2.0', id: 3, method: 'eth_call', params: [{ to: ca, data }, 'latest'] }];
        const r = await (await fetch('/api/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(q) })).json();
        const by = (i) => (Array.isArray(r) && r.find((x) => x && x.id === i)) || {}, raw = by(3).result;
        if (raw == null) throw new Error((by(3).error && by(3).error.message) || 'no answer');
        const dec = by(2).result && by(2).result !== '0x' ? Number(BigInt(by(2).result)) : 18;
        const bal = raw === '0x' ? 0 : Number(BigInt(raw.slice(0, 66))) / 10 ** dec, tier = pro && bal >= pro ? 'Pro' : hold && bal >= hold ? 'Holder' : 'Free';
        o.innerHTML = `<p><b>${tier} · ${n(bal)} $GWEI</b> at block ${esc(parseInt(by(1).result, 16))}. Holder from ${n(hold)}, Pro from ${n(pro)} $GWEI.</p><pre class="rv-code">${esc(call)}\n→ ${esc(raw)}</pre>`;
      } catch (x) { o.innerHTML = `<p class="rt-err">The chain did not answer just now (${esc(x.message || x)}). Try again.</p>`; }
    });
    W.addEventListener('hashchange', route);
    route();
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();
})();
