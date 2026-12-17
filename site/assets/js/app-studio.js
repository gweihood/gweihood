/* GWEIHOOD app — Studio (#studio): write an idea in plain words (POST /api/studio/parse) or pick one of the 8 playbook rules,
   see the rule back in plain words and adjust it with simple controls (API.md §4 grammar), run the Exam in this browser with
   the shared library (same numbers as the server; the server runs it when the library is not available here), then deploy it
   to the live paper desk (sign-in + plan limit). */
(() => {
  'use strict';
  const X = window.BX, BD = window.BD, BL = window.BL, A = window.BA, APP = window.BAPP = window.BAPP || { views: {} }, { $, $$, esc, I } = X;
  const S = { rule: X.store.sget('gweihood:studio-rule', null), notes: [], source: null, exam: null, examRule: null, examSrc: null, running: false, presets: null, me: null, parseBusy: false, idea: X.store.sget('gweihood:studio-idea', '') };
  const IDEAS = ['Buy BTC and ETH when RSI drops under 30, sell at RSI 55, stop 4%', 'Buy NVDA when it breaks its 50-hour high, take 8%, give up after 3 days', 'Buy SOL when the 20-hour EMA crosses above the 50-hour EMA, stop 5%'];
  let el = null;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const saveRule = () => X.store.sset('gweihood:studio-rule', S.rule);

  function shell() {
    return `<div class="bx-hero bx-hero--studio"><div class="bx-hero__t"><span class="bx-kicker"><i class="bx-live"></i>Studio</span><h1 class="bx-h1">Write an agent in plain words.</h1>
      <p class="bx-lead">Describe a trading idea. The desk turns it into a fixed rule, you check it in plain words, then <b>the Exam</b> tests it on hours it never saw, against holding and against 1,000 random traders. Pass, and it can trade a $10,000 paper book on the public desk.</p></div>
      <ol class="bx-steps4" data-steps><li data-s="1"><i>1</i>Idea</li><li data-s="2"><i>2</i>Rule</li><li data-s="3"><i>3</i>Exam</li><li data-s="4"><i>4</i>Deploy</li></ol></div>
      <section class="bx-card bx-idea"><div class="bx-card-h"><h3>${I.chat}Your idea</h3><span class="bx-sub" data-pquota></span></div>
        <form data-pform class="bx-idea__f"><textarea class="bx-in bx-ta" rows="3" maxlength="600" placeholder="e.g. Buy ETH when it is up 3% over a day and RSI is under 70. Stop 4%, take 10%." aria-label="Your idea in plain words" data-idea></textarea>
          <div class="bx-row bx-row--wrap bx-idea__go"><button class="bx-btn bx-btn--ember" type="submit" data-parse>${I.spark}Turn it into a rule</button><div class="bx-sugg">${IDEAS.map((s) => `<button type="button" class="bx-chip" data-idea-s="${esc(s)}">${esc(s.length > 46 ? s.slice(0, 44) + '…' : s)}</button>`).join('')}</div></div>
          <div data-pout></div></form>
        <div class="bx-or">or start from the playbook</div>
        <div class="bx-presets" data-presets>${Array.from({ length: 8 }, () => `<div class="bx-preset is-sk">${X.skeleton(3, 14)}</div>`).join('')}</div>
      </section>
      <div data-rulezone></div>`;
  }

  /* ---------- presets ---------- */
  async function paintPresets() {
    const box = $('[data-presets]', el); if (!box) return;
    try { S.presets = S.presets || await BL.presets(); } catch (e) { box.innerHTML = X.errorBox(e, paintPresets); return; }
    if (!S.presets.length) { box.innerHTML = X.empty({ title: 'The playbook is not reachable', text: 'Write your idea above instead.' }); return; }
    box.innerHTML = S.presets.map((p) => `<button type="button" class="bx-preset" data-preset="${esc(p.id)}"><span class="bx-preset__ic">${presetIcon(p.id)}</span><b>${esc(p.name)}</b><small>${esc(p.short)}</small><span class="bx-preset__st">${p.stopPct ? `<em>stop ${p.stopPct}%</em>` : ''}${p.takePct ? `<em>take ${p.takePct}%</em>` : ''}${p.maxHold ? `<em>max ${X.hours(p.maxHold)}</em>` : ''}${!p.stopPct && !p.takePct && !p.maxHold ? '<em>exit on signal</em>' : ''}</span></button>`).join('');
  }
  const presetIcon = (id) => {
    const p = { breakout20: '<path d="M3 17l5-5 4 3 8-9"/><path d="M15 6h5v5"/>', breakout50: '<path d="M3 19h18M5 15l4-4 3 2 7-8"/>', ema_cross: '<path d="M3 16c4 0 6-8 9-8s5 6 9 6"/><path d="M3 8c4 0 6 8 9 8s5-6 9-6" opacity=".5"/>', momentum72: '<path d="M4 18l6-6 3 3 7-7M14 8h6v6"/>',
      pullback: '<path d="M3 15l5-6 4 6 3-3 6 5"/>', bb_revert: '<path d="M3 7c6 0 12 3 18 0M3 17c6 0 12-3 18 0M3 12h18" opacity=".7"/>', rsi_revert: '<path d="M3 6h18M3 18h18" opacity=".4"/><path d="M3 15l4 2 4-8 4 5 6-6"/>', donchian: '<path d="M3 6h18M3 18h18"/><path d="M5 14l4-3 3 2 4-5 3 2"/>' }[id];
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p || '<circle cx="12" cy="12" r="8"/>'}</svg>`;
  };
  function usePreset(id, sym) {
    const p = (S.presets || []).find((x) => x.id === id); if (!p) return;
    const r = clone(p.rule); if (sym && BD.idOf(sym) != null) r.markets = [sym];
    setRule(r, { source: 'playbook', notes: [`Loaded the ${p.name} rule from the playbook${sym ? ' on ' + sym : ''}. Change anything below.`] });
  }

  /* ---------- parse ---------- */
  async function parse(text) {
    text = String(text || '').trim(); if (!text || S.parseBusy) return;
    S.idea = text; X.store.sset('gweihood:studio-idea', text);
    const out = $('[data-pout]', el), btn = $('[data-parse]', el);
    S.parseBusy = true; btn.disabled = true; btn.innerHTML = '<span class="bx-spin"></span>Reading your idea'; out.innerHTML = '';
    try {
      let r;
      try { r = await X.api('/studio/parse', { method: 'POST', body: { text }, timeout: 40000 }); }
      catch (e) { if (BD.PREVIEW && BD.OFFLINE(e)) { const pb = await BL.presets(); const p = pb.find((x) => /rsi/i.test(text) ? x.id === 'rsi_revert' : /break|high/i.test(text) ? x.id === 'breakout20' : /ema|cross/i.test(text) ? x.id === 'ema_cross' : x.id === 'momentum72') || pb[0]; BD.exampleOn(); r = { rule: clone(p.rule), source: 'playbook', notes: ['DEMO: the engine is not connected to this preview, so this is the closest playbook rule, not a parse of your words.'] }; } else throw e; }
      setRule(r.rule, { source: r.source, notes: r.notes || [] });
      if (r.quota) paintPQuota(r.quota);
    } catch (e) {
      out.innerHTML = e.code === 'quota' ? `<p class="bx-warnline">${I.clock}<span>${esc(e.message)} <a href="#account">See plans</a> or pick a playbook rule below; those cost nothing.</span></p>` : `<p class="bx-err">${esc(X.errText(e))}</p>`;
    } finally { S.parseBusy = false; btn.disabled = false; btn.innerHTML = `${I.spark}Turn it into a rule`; }
  }
  function paintPQuota(q) { const s = el && $('[data-pquota]', el); if (s && q) s.textContent = `${q.used}/${q.limit} readings today`; }

  /* ---------- rule editor ---------- */
  function setRule(r, o = {}) {
    S.rule = r; S.notes = o.notes || []; S.source = o.source || null; S.exam = null; saveRule();
    paintRule(); steps();
    const z = $('[data-rulezone]', el); if (z) setTimeout(() => z.scrollIntoView({ behavior: X.REDUCE ? 'auto' : 'smooth', block: 'start' }), 60);
  }
  const exprPicker = (e, path) => {
    const kind = BL.kindOf(e), spec = BL.EXPR[kind] || {};
    const groups = [['Price', ['close', 'open', 'high', 'low']], ['Trend', ['ema', 'sma']], ['Momentum', ['rsi', 'change', 'zscore']], ['Range', ['highest', 'lowest', 'bb_upper', 'bb_middle', 'bb_lower', 'atr_pct']], ['Number', ['value']]];
    return `<span class="bx-expr" data-path="${path}"><span class="bx-selwrap"><select class="bx-in bx-in--sm" data-k="kind" aria-label="Value">${groups.map(([g, ks]) => `<optgroup label="${g}">${ks.map((k) => `<option value="${k}" ${k === kind ? 'selected' : ''}>${esc(BL.EXPR[k].t)}</option>`).join('')}</optgroup>`).join('')}</select>${I.down}</span>${spec.n ? `<label class="bx-num"><input class="bx-in bx-in--sm" type="number" inputmode="numeric" min="${spec.min}" max="${spec.max}" value="${esc(e.n)}" data-k="n" aria-label="Hours"><span>h</span></label>` : ''}${spec.k ? `<label class="bx-num"><input class="bx-in bx-in--sm" type="number" inputmode="decimal" min="0.5" max="4" step="0.5" value="${esc(e.k)}" data-k="k" aria-label="Band width"><span>×</span></label>` : ''}${kind === 'value' ? `<label class="bx-num bx-num--v"><input class="bx-in bx-in--sm" type="number" inputmode="decimal" step="any" value="${esc(e.value)}" data-k="value" aria-label="Number"></label>` : ''}</span>`;
  };
  const condRow = (c, list, i) => `<li class="bx-cond" data-list="${list}" data-i="${i}">${exprPicker(c.a, 'a')}<span class="bx-selwrap bx-op"><select class="bx-in bx-in--sm" data-k="op" aria-label="Comparison">${Object.entries(BL.OPS).map(([k, v]) => `<option value="${k}" ${k === c.op ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>${I.down}</span>${exprPicker(c.b, 'b')}<button class="bx-ib" type="button" data-del aria-label="Remove this condition">${I.x}</button></li>`;
  function paintRule() {
    const z = $('[data-rulezone]', el); if (!z) return;
    const r = S.rule;
    if (!r) { z.innerHTML = ''; return; }
    r.entry = r.entry || { all: [] }; r.entry.all = r.entry.all || []; r.exit = r.exit || {}; r.exit.any = r.exit.any || []; r.markets = r.markets || [];
    const mk = (k) => BD.marketList().filter((m) => m.kind === k).map((m) => `<button type="button" class="bx-mchip ${r.markets.includes(m.sym) ? 'is-on' : ''}" data-mk="${m.sym}" aria-pressed="${r.markets.includes(m.sym)}">${X.mkt(m.sym)}<b>${m.sym}</b></button>`).join('');
    const x = r.exit;
    z.innerHTML = `<div class="bx-rulegrid">
      <section class="bx-card bx-editor"><div class="bx-card-h"><h3>${I.sliders}The rule</h3><span class="bx-sub">${S.source === 'ai' ? 'read from your words by the AI' : S.source === 'playbook' ? 'from the playbook' : 'edited by you'}</span></div>
        ${S.notes.length ? `<ul class="bx-notes">${S.notes.map((n) => `<li>${I.info}<span>${esc(n)}</span></li>`).join('')}</ul>` : ''}
        <h4 class="bx-eh">Markets <small>${r.markets.length} of 32</small></h4>
        <div class="bx-mgroup"><div class="bx-mgroup__h"><span>Crypto</span><button type="button" class="bx-linkbtn bx-linkbtn--sm" data-mall="crypto">all</button></div><div class="bx-mchips">${mk('crypto')}</div></div>
        <div class="bx-mgroup"><div class="bx-mgroup__h"><span>Stocks</span><button type="button" class="bx-linkbtn bx-linkbtn--sm" data-mall="stock">all</button><button type="button" class="bx-linkbtn bx-linkbtn--sm" data-mnone>none</button></div><div class="bx-mchips">${mk('stock')}</div></div>
        <h4 class="bx-eh">Buy when all of these hold <small>${r.entry.all.length}/4 · at an hour's close</small></h4>
        <ol class="bx-conds">${r.entry.all.map((c, i) => condRow(c, 'entry', i)).join('')}</ol>
        ${r.entry.all.length < 4 ? `<button type="button" class="bx-btn bx-btn--quiet bx-btn--xs" data-add="entry">${I.plus}Add an entry condition</button>` : ''}
        <h4 class="bx-eh">Sell at the first of these</h4>
        <div class="bx-exits">
          ${[['stopPct', 'Stop', '% under the entry', 0.5, 50, 0.5], ['takePct', 'Take', '% over the entry', 0.5, 200, 0.5], ['maxHold', 'Time limit', 'hours in a trade', 1, 720, 1]].map(([k, t, u, mn, mxv, st]) => `<label class="bx-exit ${x[k] ? 'is-on' : ''}"><input type="checkbox" data-xon="${k}" ${x[k] ? 'checked' : ''}><span class="bx-exit__t">${t}</span><span class="bx-num"><input class="bx-in bx-in--sm" type="number" inputmode="decimal" min="${mn}" max="${mxv}" step="${st}" value="${esc(x[k] || (k === 'stopPct' ? 4 : k === 'takePct' ? 8 : 48))}" data-x="${k}" ${x[k] ? '' : 'disabled'} aria-label="${t}"><span>${u}</span></span></label>`).join('')}
        </div>
        <ol class="bx-conds">${x.any.map((c, i) => condRow(c, 'exit', i)).join('')}</ol>
        ${x.any.length < 3 ? `<button type="button" class="bx-btn bx-btn--quiet bx-btn--xs" data-add="exit">${I.plus}Add an exit condition</button>` : ''}
        <h4 class="bx-eh">Size <small>share of the book per position</small></h4>
        <div class="bx-size"><input type="range" min="1" max="100" step="1" value="${esc(r.sizePct || 10)}" data-size aria-label="Size per position"><span class="bx-num"><input class="bx-in bx-in--sm" type="number" min="1" max="100" value="${esc(r.sizePct || 10)}" data-sizen aria-label="Size per position, percent"><span>%</span></span></div>
        <p class="bx-fine">${I.info}<span>Long only, no leverage, decided once an hour from closed Lighter candles. Several positions can be open at once, one per market.</span></p>
      </section>
      <aside class="bx-sside">
        <section class="bx-card bx-plaincard"><div class="bx-card-h"><h3>${I.book}In plain words</h3><span class="bx-sub" data-libv></span></div><div data-plain></div><div data-verr></div></section>
        <section class="bx-card bx-examcard" id="exam"><div class="bx-card-h"><h3>${I.flask}The Exam</h3><span class="bx-sub">out of sample</span></div>
          <p class="bx-sub bx-examintro">Uses the last 1,080 closed hours (45 days): it learns on the first two thirds, then trades the last third it never saw. Passing needs all five: at least 5 trades, a profit, more than holding with the same money invested, better than 70% of 1,000 random traders, and a worst drop under 20%.</p>
          <button class="bx-btn bx-btn--ember bx-btn--lg bx-btn--block" type="button" data-run>${I.flask}Run the Exam</button>
          <div data-exam></div></section>
        <section class="bx-card bx-deploycard" data-deploy></section>
      </aside></div>`;
    paintPlain(); paintExam(); paintDeploy();
  }
  function paintPlain() {
    const box = el && $('[data-plain]', el); if (!box || !S.rule) return;
    const p = BL.plain(S.rule), v = BL.validate(S.rule);
    box.innerHTML = `<blockquote class="bx-plain">${esc(p.summary)}</blockquote><div class="bx-pcols bx-pcols--one"><div><h4>${I.arrow}Buy when</h4><ul class="bx-plist">${(p.entry || []).map((e) => `<li>${esc(e).replace(/ (?=\S{1,14}$)/, '\u00a0')}</li>`).join('') || '<li>–</li>'}</ul></div><div><h4>${I.logout}Sell when</h4><ul class="bx-plist">${(p.exit || []).map((e) => `<li>${esc(e).replace(/ (?=\S{1,14}$)/, '\u00a0')}</li>`).join('') || '<li>–</li>'}</ul></div></div><dl class="bx-rchips"><div><dt>Markets</dt><dd>${esc(p.markets || '–')}</dd></div><div><dt>Size</dt><dd>${esc(p.size || '–')}</dd></div></dl>`;
    const er = $('[data-verr]', el); er.innerHTML = v.ok ? '' : `<ul class="bx-verr">${v.errors.map((e) => `<li>${I.alert}<span>${esc(e)}</span></li>`).join('')}</ul>`;
    const run = $('[data-run]', el); if (run) run.disabled = !v.ok || S.running;
    const lv = $('[data-libv]', el); if (lv) lv.textContent = BL.ready() ? 'by ' + (BL.version() || 'the shared library') : '';
  }
  function changed(structural) {
    saveRule(); S.source = S.source === 'ai' || S.source === 'playbook' ? 'edited' : S.source;
    if (S.exam) { S.exam = null; paintExam(); paintDeploy(); }
    if (structural) paintRule(); else paintPlain();
    steps();
  }
  function wireEditor() {
    el.addEventListener('click', (e) => {
      const r = S.rule;
      const m = e.target.closest('[data-mk]'); if (m && r) { const s = m.dataset.mk, i = r.markets.indexOf(s); if (i >= 0) r.markets.splice(i, 1); else r.markets.push(s); m.classList.toggle('is-on', i < 0); m.setAttribute('aria-pressed', i < 0); $('.bx-eh small', el).textContent = r.markets.length + ' of 32'; changed(false); return; }
      const ma = e.target.closest('[data-mall]'); if (ma && r) { const k = ma.dataset.mall; BD.marketList().filter((x) => x.kind === k).forEach((x) => { if (!r.markets.includes(x.sym)) r.markets.push(x.sym); }); changed(true); return; }
      if (e.target.closest('[data-mnone]') && r) { r.markets = []; changed(true); return; }
      const ad = e.target.closest('[data-add]'); if (ad && r) { const c = ad.dataset.add === 'entry' ? { a: { ind: 'close' }, op: '>', b: { ind: 'ema', n: 50 } } : { a: { ind: 'rsi', n: 14 }, op: '>', b: { value: 60 } }; if (ad.dataset.add === 'entry') r.entry.all.push(c); else r.exit.any.push(c); changed(true); return; }
      const dl = e.target.closest('[data-del]'); if (dl && r) { const li = dl.closest('[data-list]'); const arr = li.dataset.list === 'entry' ? r.entry.all : r.exit.any; arr.splice(Number(li.dataset.i), 1); changed(true); return; }
      const pr = e.target.closest('[data-preset]'); if (pr) { usePreset(pr.dataset.preset); return; }
      const is = e.target.closest('[data-idea-s]'); if (is) { const t = $('[data-idea]', el); t.value = is.dataset.ideaS; parse(t.value); return; }
      if (e.target.closest('[data-run]')) { runExam(); return; }
      if (e.target.closest('[data-xcheck]')) { crossCheck(); return; }
      if (e.target.closest('[data-deploy-go]')) { deploy(); return; }
      if (e.target.closest('[data-signin]')) { A.ensure('Sign in to deploy your agent.').then(() => paintDeploy()).catch(() => {}); }
    });
    el.addEventListener('change', (e) => {
      const r = S.rule; if (!r) return;
      const xo = e.target.closest('[data-xon]'); if (xo) { const k = xo.dataset.xon, inp = $(`[data-x="${k}"]`, el); if (xo.checked) { r.exit[k] = Number(inp.value) || (k === 'maxHold' ? 48 : 4); } else delete r.exit[k]; changed(true); return; }
      const ex = e.target.closest('.bx-expr [data-k="kind"]'); if (ex) { const li = ex.closest('[data-list]'), path = ex.closest('[data-path]').dataset.path, arr = li.dataset.list === 'entry' ? r.entry.all : r.exit.any, c = arr[Number(li.dataset.i)]; c[path] = BL.expr(ex.value, c[path]); changed(true); }
    });
    el.addEventListener('input', (e) => {
      const r = S.rule; if (!r) return;
      const li = e.target.closest('[data-list]');
      if (li) {
        const arr = li.dataset.list === 'entry' ? r.entry.all : r.exit.any, c = arr[Number(li.dataset.i)], k = e.target.dataset.k;
        if (k === 'op') c.op = e.target.value;
        else if (k === 'n' || k === 'k' || k === 'value') { const path = e.target.closest('[data-path]').dataset.path, v = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(v)) c[path][k] = k === 'n' ? Math.round(v) : v; }
        changed(false); return;
      }
      const x = e.target.closest('[data-x]'); if (x) { const v = Number(x.value); if (x.value !== '' && Number.isFinite(v)) r.exit[x.dataset.x] = x.dataset.x === 'maxHold' ? Math.round(v) : v; changed(false); return; }
      if (e.target.matches('[data-size]') || e.target.matches('[data-sizen]')) { const v = Math.max(1, Math.min(100, Math.round(Number(e.target.value) || 1))); r.sizePct = v; if (e.target.matches('[data-size]')) $('[data-sizen]', el).value = v; else $('[data-size]', el).value = v; changed(false); }
    });
    el.addEventListener('change', (e) => { if (e.target.matches('[data-k="op"]')) { const li = e.target.closest('[data-list]'); const arr = li.dataset.list === 'entry' ? S.rule.entry.all : S.rule.exit.any; arr[Number(li.dataset.i)].op = e.target.value; changed(false); } });
  }
  function wireForm() {
    $('[data-pform]', el).addEventListener('submit', (e) => { e.preventDefault(); parse($('[data-idea]', el).value); });
    $('[data-idea]', el).addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); parse(e.target.value); } });
  }

  /* ---------- the Exam ---------- */
  function paintExam() {
    const box = el && $('[data-exam]', el); if (!box) return;
    const run = $('[data-run]', el);
    if (run) { run.disabled = S.running || !BL.validate(S.rule).ok; run.innerHTML = S.running ? '<span class="bx-spin"></span>Running the Exam' : S.exam ? `${I.refresh}Run it again` : `${I.flask}Run the Exam`; }
    if (S.running) { box.innerHTML = `<ol class="bx-prog" data-prog><li class="run"><span class="bx-spin"></span>Getting 45 days of closed hours (plus warm-up) for ${S.rule.markets.length} market${S.rule.markets.length === 1 ? '' : 's'}</li><li>Learning on the first two thirds</li><li>Trading the unseen third</li><li>Racing 1,000 random traders</li></ol>`; return; }
    if (S.examErr) { box.innerHTML = X.errorBox(S.examErr, () => { S.examErr = null; runExam(); }); return; }
    if (!S.exam) { box.innerHTML = ''; return; }
    const x = BL.normExam(S.exam);
    box.innerHTML = `${BL.examHtml(x)}<p class="bx-fine bx-examsrc">${I.info}<span>${S.examSrc === 'browser' ? `Ran in your browser with ${esc(x.lib || BL.version() || 'the shared library')} in ${esc(x.ms ?? '–')} ms. <button type="button" class="bx-linkbtn bx-linkbtn--sm" data-xcheck>Cross-check on the server</button>` : `Ran on the Gweihood engine with ${esc(x.lib || 'the shared library')}${S.exam.__example ? ' (DEMO)' : ''}.`}</span></p><div data-xout></div><p class="bx-fine">${I.alert}<span>The Exam is a backtest on past candles. Passing it does not mean the rule keeps working.</span></p>`;
    BL.examCharts(box, x);
  }
  async function runExam() {
    if (S.running || !S.rule) return;
    const v = BL.validate(S.rule); if (!v.ok) { paintPlain(); return; }
    S.running = true; S.examErr = null; S.exam = null; paintExam(); paintDeploy(); steps();
    const prog = (k) => { const li = $$('[data-prog] li', el); li.forEach((x, i) => { x.className = i < k ? 'ok' : i === k ? 'run' : ''; x.querySelector('.bx-spin') && i !== k && x.querySelector('.bx-spin').remove(); if (i === k && !x.querySelector('.bx-spin')) x.insertAdjacentHTML('afterbegin', '<span class="bx-spin"></span>'); }); };
    const rule = clone(S.rule);
    try {
      let res = null, src = 'browser';
      try { res = await BL.exam(rule, { onData: () => prog(1) }); } catch (e) { res = null; }
      if (res) { prog(3); await X.sleep(150); }
      else {
        src = 'server'; prog(1);
        try { res = await X.api('/studio/exam', { method: 'POST', body: { rule }, timeout: 60000 }); }
        catch (e) { if (BD.PREVIEW && BD.OFFLINE(e)) res = await BD.fixture('exam'); else throw e; }
      }
      S.exam = res; S.examRule = JSON.stringify(rule); S.examSrc = src;
    } catch (e) { S.examErr = e; }
    S.running = false; paintExam(); paintDeploy(); steps();
    const c = $('#exam', el); if (c && S.exam) c.scrollIntoView({ behavior: X.REDUCE ? 'auto' : 'smooth', block: 'start' });
  }
  async function crossCheck() {
    const out = $('[data-xout]', el); if (!out || !S.exam) return;
    out.innerHTML = X.skeleton(2, 16);
    try {
      const w = S.exam.window || {};
      const srv = await X.api('/studio/exam', { method: 'POST', body: { rule: JSON.parse(S.examRule), end: w.to }, timeout: 60000 });
      const a = BL.normExam(S.exam), b = BL.normExam(srv);
      const same = a.ret === b.ret && a.pctile === b.pctile && a.trades === b.trades && a.pass === b.pass;
      out.innerHTML = `<p class="${same ? 'bx-okline' : 'bx-warnline'}">${same ? I.check : I.alert}<span>${same ? `The server got the same numbers: ${X.pct(b.ret, 2)}, ${b.trades} trades, ${Math.round(b.pctile)}th percentile.` : `The server got ${X.pct(b.ret, 2)}, ${b.trades} trades, ${Math.round(b.pctile)}th percentile (the browser: ${X.pct(a.ret, 2)}, ${a.trades}, ${Math.round(a.pctile)}th). A new hour may have closed in between; run both again.`}</span></p>`;
    } catch (e) { out.innerHTML = `<p class="bx-err">${esc(X.errText(e))}</p>`; }
  }

  /* ---------- deploy ---------- */
  async function paintDeploy() {
    const box = el && $('[data-deploy]', el); if (!box) return;
    const x = S.exam ? BL.normExam(S.exam) : null, s = A.session();
    if (s && !S.me) { try { S.me = await BD.me(); } catch (e) { S.me = null; } }
    const me = S.me, lim = me && me.limits ? me.limits.agents : null, live = me && me.agents ? me.agents.filter((a) => a.status !== 'deleted').length : 0;
    const head = `<div class="bx-card-h"><h3>${I.rocket}Deploy to the desk</h3>${lim != null ? `<span class="bx-quota${live >= lim ? ' is-out' : ''}"><b>${live}/${lim}</b> live agents · ${esc((me.plan && me.plan.tier) || 'free')}</span>` : ''}</div>`;
    if (!x) { box.innerHTML = head + `<p class="bx-sub">Only a rule that passes the Exam can go live. It then trades a $10,000 paper book on the public desk, hourly, starting at the next close.</p>`; return; }
    if (!x.pass) { box.innerHTML = head + `<p class="bx-warnline">${I.x}<span>This rule failed the Exam, so it cannot go live. Change it (markets, exits, size) and run the Exam again. The desk would stay out too.</span></p>`; return; }
    if (!s) { box.innerHTML = head + `<p class="bx-okline">${I.check}<span>It passed. Sign in with your wallet to put it on the desk (free, no transaction).</span></p><button class="bx-btn bx-btn--ember bx-btn--block" type="button" data-signin>${I.wallet}Sign in to deploy</button>`; return; }
    const full = lim != null && live >= lim;
    box.innerHTML = head + `<p class="bx-okline">${I.check}<span>It passed. Name it and put it on the desk. The server runs the Exam once more before it goes live.</span></p>
      <label class="bx-lbl" for="agName">Agent name</label><input class="bx-in" id="agName" maxlength="24" placeholder="e.g. Night Owl" autocomplete="off" data-name value="${esc(S.name || '')}">
      <p class="bx-fine">2–24 characters: letters, digits, spaces and . - '</p>
      ${full ? `<p class="bx-warnline">${I.lock}<span>Your plan has ${lim} live agent${lim === 1 ? '' : 's'}, all in use. Remove one in <a href="#account">your account</a>, or hold more $GWEI for more slots.</span></p>` : ''}
      <button class="bx-btn bx-btn--ember bx-btn--lg bx-btn--block" type="button" data-deploy-go ${full ? 'disabled' : ''}>${I.rocket}Deploy to the paper desk</button><p class="bx-err" data-derr hidden></p>
      <p class="bx-fine">${I.info}<span>Public: the rule, every trade and its reason. Paper only: no money moves. You can pause or remove it any time.</span></p>`;
    const n = $('[data-name]', box); n.addEventListener('input', () => { S.name = n.value; });
  }
  async function deploy() {
    const box = $('[data-deploy]', el), name = String(S.name || '').trim(), er = $('[data-derr]', box), btn = $('[data-deploy-go]', box);
    if (!/^[A-Za-z0-9 .'\-]{2,24}$/.test(name)) { er.textContent = 'Use 2–24 characters: letters, digits, spaces and . - \''; er.hidden = false; return; }
    if (S.examRule !== JSON.stringify(S.rule)) { er.textContent = 'The rule changed after the Exam. Run the Exam again first.'; er.hidden = false; return; }
    er.hidden = true; btn.disabled = true; btn.innerHTML = '<span class="bx-spin"></span>The server is re-running the Exam';
    try {
      await A.ensure('Sign in to deploy your agent.');
      const r = await X.api('/studio/deploy', { method: 'POST', body: { name, rule: S.rule }, timeout: 60000 });
      X.toast(`${name} is on the desk. It starts at the next hourly close.`);
      S.me = null; X.store.sset('gweihood:studio-rule', null);
      APP.go('agent', r.agent && r.agent.id);
    } catch (e) {
      btn.disabled = false; btn.innerHTML = `${I.rocket}Deploy to the paper desk`;
      if (e.code === 'exam_failed' && e.extra && e.extra.exam) { S.exam = e.extra.exam; S.examSrc = 'server'; paintExam(); }
      er.textContent = X.errText(e); er.hidden = false;
    }
  }

  function steps() {
    const st = $('[data-steps]', el); if (!st) return;
    const at = !S.rule ? 1 : !S.exam ? (S.running ? 3 : 2) : BL.normExam(S.exam).pass ? 4 : 3;
    $$('li', st).forEach((li) => { const n = Number(li.dataset.s); li.className = n < at ? 'is-done' : n === at ? 'is-on' : ''; });
  }

  APP.views.studio = {
    async render(root, arg) {
      el = root; root.innerHTML = shell();
      $('[data-idea]', root).value = S.idea || '';
      if (!root._wired) { root._wired = true; wireEditor(); }
      wireForm();
      const seed = X.store.sget('gweihood:studio-seed', null); X.store.sset('gweihood:studio-seed', null);
      paintPresets().then(() => { if (seed && seed.preset) usePreset(seed.preset, seed.sym); });
      if (seed && seed.rule) setRule(clone(seed.rule), { source: 'edited', notes: [`Copied from ${seed.from || 'an agent'} on the desk. Change it, run the Exam, deploy it as your own.`] });
      else if (S.rule) paintRule();
      steps();
      BL.load().then(() => { if (el === root) paintPlain(); });
      if (!A.session()) { try { const p = await BD.plans(); const s = $('[data-pquota]', root); if (s && p.visitor) s.textContent = `${p.visitor.parses} readings a day without sign-in`; } catch (e) {} }
    },
  };
  A.on(() => { S.me = null; if (el && !el.hidden && S.rule) paintDeploy(); });
})();
