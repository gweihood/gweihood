/* GWEIHOOD app — the strategy lab bridge (window.BL).
   - Loads the shared strategy library /assets/js/lib/gwei.js (copied by the engine build from gweihood-engine/src/lib/), so the
     Exam in this browser gives the same numbers as the desk (API.md §8: validateRule, normalizeRule, rulePlain, exam, PLAYBOOK,
     tradeHash, verifyChain).
   - The rule grammar (API.md §4) for the Studio editor, with a plain-words fallback while the library loads.
   - The Exam result view shared by the Studio and Ask (pass/fail stamp, the 5 checks, equity vs hold, 1,000 random traders). */
(() => {
  'use strict';
  const X = window.BX, { esc, I } = X;
  const BL = window.BL = {};
  let lib = null, loading = null, tried = false;
  BL.load = () => {
    if (lib) return Promise.resolve(lib);
    if (tried && !loading) return Promise.resolve(null);
    if (loading) return loading;
    loading = (async () => {
      try { const m = await import('/assets/js/lib/gwei.js'); lib = m; X.emit('lib', m); return m; } catch (e) { return null; }
    })().finally(() => { loading = null; tried = true; });
    return loading;
  };
  BL.ready = () => !!lib;
  BL.lib = () => lib;
  BL.version = () => (lib && lib.LIB_VERSION) || null;

  /* ---------- grammar (API.md §4) ---------- */
  // EXPR kinds the editor offers. n = needs a length; k = band width; value = a number
  BL.EXPR = {
    close: { t: 'Close' }, open: { t: 'Open' }, high: { t: 'High' }, low: { t: 'Low' },
    ema: { t: 'EMA', n: 20, min: 2, max: 200 }, sma: { t: 'Average (SMA)', n: 20, min: 2, max: 200 }, rsi: { t: 'RSI', n: 14, min: 2, max: 200 },
    highest: { t: 'Highest high', n: 20, min: 2, max: 200 }, lowest: { t: 'Lowest low', n: 10, min: 2, max: 200 },
    change: { t: 'Change %', n: 24, min: 1, max: 200, pct: true }, zscore: { t: 'Z-score', n: 20, min: 5, max: 200 },
    bb_upper: { t: 'Bollinger upper', n: 20, min: 5, max: 200, k: 2 }, bb_middle: { t: 'Bollinger middle', n: 20, min: 5, max: 200, k: 2 }, bb_lower: { t: 'Bollinger lower', n: 20, min: 5, max: 200, k: 2 },
    atr_pct: { t: 'ATR % of price', n: 14, min: 2, max: 200, pct: true }, value: { t: 'Number' },
  };
  BL.OPS = { '>': 'is above', '<': 'is below', '>=': 'is at or above', '<=': 'is at or below', crosses_above: 'crosses above', crosses_below: 'crosses below' };
  BL.kindOf = (e) => (e && e.value !== undefined ? 'value' : (e && e.ind) || 'close');
  BL.expr = (kind, keep) => {
    if (kind === 'value') return { value: keep && keep.value !== undefined ? keep.value : 30 };
    const s = BL.EXPR[kind] || BL.EXPR.close, e = { ind: kind };
    if (s.n) e.n = keep && keep.n && keep.n >= s.min && keep.n <= s.max ? keep.n : s.n;
    if (s.k) e.k = keep && keep.k ? keep.k : s.k;
    return e;
  };
  const exprPlain = (e, other) => {
    if (!e) return '?';
    if (e.value !== undefined) { const o = other && BL.EXPR[other.ind]; return String(e.value) + (o && o.pct ? '%' : ''); }
    const n = e.n;
    switch (e.ind) {
      case 'close': return 'the close'; case 'open': return 'the open'; case 'high': return 'the high'; case 'low': return 'the low';
      case 'ema': return `the ${n}-hour EMA`; case 'sma': return `the ${n}-hour average`; case 'rsi': return `the ${n}-hour RSI`;
      case 'highest': return `the highest high of the ${n} hours before`; case 'lowest': return `the lowest low of the ${n} hours before`;
      case 'change': return `the ${n}-hour change`; case 'zscore': return `the ${n}-hour z-score`;
      case 'bb_upper': return `the upper Bollinger band (${n} h, ${e.k}×)`; case 'bb_middle': return `the middle Bollinger band (${n} h)`; case 'bb_lower': return `the lower Bollinger band (${n} h, ${e.k}×)`;
      case 'atr_pct': return `the ${n}-hour ATR as % of price`;
      default: return String(e.ind);
    }
  };
  BL.condPlain = (c) => { const s = `${exprPlain(c.a, c.b)} ${BL.OPS[c.op] || c.op} ${exprPlain(c.b, c.a)}`; return s.charAt(0).toUpperCase() + s.slice(1) + '.'; };
  const list = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  // → { summary, entry:[], exit:[], markets, size } (the engine's shape)
  BL.plain = (r) => {
    if (lib && lib.rulePlain) { try { const p = lib.rulePlain(r); if (p) return typeof p === 'string' ? { summary: p, entry: [], exit: [], markets: '', size: '' } : p; } catch (e) { /* invalid while editing → fallback */ } }
    if (!r) return { summary: '', entry: [], exit: [], markets: '', size: '' };
    const ent = ((r.entry && r.entry.all) || []).map(BL.condPlain);
    const x = r.exit || {}, ex = [];
    if (x.stopPct) ex.push(`Stop: the price falls ${x.stopPct}% under the entry.`);
    if (x.takePct) ex.push(`Take: the price rises ${x.takePct}% over the entry.`);
    if (x.maxHold) ex.push(`Time: ${X.hours(x.maxHold)} have passed since the entry.`);
    (x.any || []).forEach((c) => ex.push(BL.condPlain(c)));
    const mk = list(r.markets || []);
    return { summary: `On ${mk || 'no market yet'}, buy at the close of an hour when ${ent.length ? (ent.length === 1 ? ent[0].replace(/\.$/, '').toLowerCase() : 'all ' + ent.length + ' entry conditions hold') : 'nothing yet (add an entry)'}; sell on the first exit that happens.`,
      entry: ent, exit: ex, markets: mk, size: `${r.sizePct || 0}% of the book per position` };
  };
  BL.validate = (r) => {
    if (lib && lib.validateRule) { try { const v = lib.validateRule(r); if (v === true || (v && v.ok)) return { ok: true }; if (v && v.ok === false) return { ok: false, errors: v.errors || [v.error || v.message || 'Invalid rule'] }; if (Array.isArray(v)) return { ok: !v.length, errors: v }; if (typeof v === 'string') return { ok: false, errors: [v] }; } catch (e) { return { ok: false, errors: [e.message] }; } }
    const er = [];
    if (!r.markets || !r.markets.length) er.push('Pick at least one market.');
    const ent = (r.entry && r.entry.all) || [];
    if (!ent.length) er.push('Add at least one entry condition.'); if (ent.length > 4) er.push('At most 4 entry conditions.');
    const x = r.exit || {};
    if (!x.stopPct && !x.takePct && !x.maxHold && !(x.any || []).length) er.push('Add at least one way out: a stop, a take, a time limit or an exit condition.');
    if ((x.any || []).length > 3) er.push('At most 3 exit conditions.');
    if (!(r.sizePct >= 1 && r.sizePct <= 100)) er.push('Size must be 1–100% of the book.');
    return { ok: !er.length, errors: er };
  };
  BL.normalize = (r) => { if (lib && lib.normalizeRule) { try { return lib.normalizeRule(r); } catch (e) {} } return r; };
  BL.presets = async () => {
    await BL.load();
    let src = lib && lib.PLAYBOOK;
    if (!Array.isArray(src) || !src.length) { try { const j = await window.BD.playbook(); src = j.playbook; } catch (e) { src = null; } }
    return (src || []).map((p) => ({ id: p.id, name: p.name, short: p.short || (p.plain && p.plain.summary) || '', plain: p.plain || null, rule: p.rule, stopPct: p.stopPct ?? (p.rule && p.rule.exit && p.rule.exit.stopPct), takePct: p.takePct ?? (p.rule && p.rule.exit && p.rule.exit.takePct), maxHold: p.maxHold ?? (p.rule && p.rule.exit && p.rule.exit.maxHold) }));
  };

  /* ---------- Exam (API.md §3): normalise + view ---------- */
  const n0 = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  BL.normExam = (e) => {
    if (!e) return null;
    const t = e.test || {}, rnd = t.random || e.random || {}, w = e.window || {};
    return {
      pass: !!e.pass, verdict: e.verdict || (e.pass ? 'pass' : 'fail'), summary: e.summary || '', playbook: e.playbook || null,
      ret: n0(t.returnPct), hold: n0(t.holdMatchedPct ?? t.holdPct), holdFull: n0(t.holdPct), vsHold: n0(t.vsHoldPts), dd: n0(t.maxDDPct), win: n0(t.winRate), trades: n0(t.trades), exposure: n0(t.exposurePct),
      pctile: n0(t.percentile), random: { n: rnd.n || 1000, p5: n0(rnd.p5), p50: n0(rnd.p50), p95: n0(rnd.p95), seed: rnd.seed },
      checks: (e.checks || []).map((c) => ({ id: c.id, ok: !!c.ok, text: c.text })), window: w, train: e.train || null,
      curve: ((e.equity && e.equity.test) || []).map((p) => ({ t: X.ms(p[0]), equity: Number(p[1]), hold: p[2] == null ? null : Number(p[2]) })),
      tradeList: e.trades || [], rule: e.rule || null, plain: e.plain || null, lib: e.lib || null, ms: e.ms, raw: e,
    };
  };
  BL.examHtml = (x, o = {}) => {
    if (!x) return '';
    const tiles = [
      ['Unseen hours', x.ret == null ? '–' : `<span class="bx-${X.tone(x.ret)}">${X.pct(x.ret, 2)}</span>`, x.trades != null ? `${x.trades} trade${x.trades === 1 ? '' : 's'}${x.win != null ? ' · ' + x.win.toFixed(0) + '% won' : ''}` : 'the rule'],
      ['Holding', x.hold == null ? '–' : `<span class="bx-${X.tone(x.hold)}">${X.pct(x.hold, 2)}</span>`, x.exposure != null ? `same ${x.exposure.toFixed(0)}% invested` : 'same markets'],
      ['vs 1,000 random', x.pctile == null ? '–' : `${Math.round(x.pctile)}<small>th</small>`, x.pctile == null ? '' : `beat ${Math.round(x.pctile)}% of them`],
      ['Worst drop', x.dd == null ? '–' : (x.dd < 0.005 ? '0.0%' : '−' + x.dd.toFixed(1) + '%'), 'limit 20%'],
    ];
    const w = x.window || {};
    const when = w.testFrom ? `${w.trainFrom ? `Learned on ${esc(X.day(w.trainFrom))} → ${esc(X.day(w.trainTo))}, examined` : 'Examined'} on ${esc(X.day(w.testFrom))} → ${esc(X.day(w.testTo))} UTC${w.hours ? ` (${esc(w.hours)} closed hours in all)` : ''}. The rule never saw the exam hours.${(w.missing || []).length ? ' Skipped (not enough data): ' + esc(w.missing.join(', ')) + '.' : ''}` : '';
    return `<div class="bx-exam ${x.pass ? 'is-pass' : 'is-fail'}${o.compact ? ' is-compact' : ''}">
      <div class="bx-exam__v"><span class="bx-exam__stamp">${x.pass ? I.check : I.x}<b>${x.pass ? 'Passed' : 'Failed'}</b></span><p>${esc(x.summary || (x.pass ? 'On hours the rule never saw, it cleared every check.' : 'On hours the rule never saw, it did not clear every check. The desk would stay out.'))}</p></div>
      <div class="bx-exam__tiles">${tiles.map(([k, v, s]) => `<div><small>${k}</small><b>${v}</b><span>${s}</span></div>`).join('')}</div>
      ${x.checks.length ? `<ul class="bx-exam__why">${x.checks.map((r) => `<li class="${r.ok ? 'ok' : 'bad'}">${r.ok ? I.check : I.x}<span>${esc(r.text)}</span></li>`).join('')}</ul>` : ''}
      ${o.compact ? '' : `<div class="bx-exam__charts"><div><small class="bx-exam__cap">Equity on the exam hours: the rule vs holding</small><div class="bx-exam__curve" data-exam-curve></div></div><div><small class="bx-exam__cap">Where the rule lands among ${X.num(x.random.n)} random traders (same markets, same hours, random entries)</small><div data-exam-rand></div></div></div>`}
      ${when ? `<p class="bx-fine">${I.info}<span>${when}</span></p>` : ''}
    </div>`;
  };
  // random traders: p5–p95 band, median tick, the rule and holding as markers
  BL.randHtml = (x) => {
    const r = x.random; if (r.p5 == null || r.p95 == null || x.ret == null) return '<p class="bx-sub">The random-trader spread is not available for this exam.</p>';
    const vals = [r.p5, r.p95, x.ret].concat(x.hold != null ? [x.hold] : []);
    let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * 0.12 || 1; lo -= pad; hi += pad;
    const W = 520, y0 = 52, xp = (v) => 10 + ((v - lo) / (hi - lo)) * (W - 20);
    const mark = (v, cls, label, up) => `<g class="${cls}"><path d="M${xp(v)} ${y0 - 18}V${y0 + 18}"/><text x="${Math.min(W - 6, Math.max(6, xp(v)))}" y="${up ? y0 - 24 : y0 + 32}" text-anchor="${xp(v) > W * 0.82 ? 'end' : xp(v) < W * 0.18 ? 'start' : 'middle'}">${esc(label)}</text></g>`;
    return `<svg class="bx-rand" viewBox="0 0 ${W} 100" role="img" aria-label="Random traders spread">
      <path class="bx-rand__axis" d="M10 ${y0}H${W - 10}"/>
      <rect class="bx-rand__band" x="${xp(r.p5)}" y="${y0 - 10}" width="${Math.max(2, xp(r.p95) - xp(r.p5))}" height="20" rx="6"/>
      ${r.p50 != null ? `<path class="bx-rand__mid" d="M${xp(r.p50)} ${y0 - 10}V${y0 + 10}"/>` : ''}
      <text class="bx-rand__lab" x="${xp(r.p5)}" y="${y0 + 32}" text-anchor="middle">5%: ${esc(X.pct(r.p5, 1))}</text><text class="bx-rand__lab" x="${xp(r.p95)}" y="${y0 + 32}" text-anchor="middle">95%: ${esc(X.pct(r.p95, 1))}</text>
      ${x.hold != null ? mark(x.hold, 'bx-rand__hold', 'hold ' + X.pct(x.hold, 1), false) : ''}${mark(x.ret, 'bx-rand__rule', 'your rule ' + X.pct(x.ret, 1), true)}</svg>`;
  };
  BL.examCharts = (root, x) => {
    if (!root || !x) return;
    const CH = window.BCH, cv = root.querySelector('[data-exam-curve]');
    if (cv && x.curve.length > 1) CH.line(cv, [{ name: 'Rule', color: CH.COL.ember, area: true, values: x.curve.map((p) => ({ t: p.t, v: p.equity })) }, { name: 'Hold', color: CH.COL.muted, dash: true, values: x.curve.map((p) => ({ t: p.t, v: p.hold })) }], { h: 190, label: 'Exam equity curve', fmt: (v) => X.usd(v, 0) });
    else if (cv) cv.innerHTML = '<p class="bx-sub">No curve for this exam.</p>';
    const rd = root.querySelector('[data-exam-rand]'); if (rd) rd.innerHTML = BL.randHtml(x);
  };

  /* ---------- run the Exam in this browser (same lib, same candles as the server) ---------- */
  // returns the raw API.md-shaped exam object, or null when the library cannot run here (the caller then asks the server)
  BL.exam = async (rule, o = {}) => {
    await BL.load();
    if (!lib || typeof lib.exam !== 'function') return null;
    const syms = rule.markets || [];
    const n = o.n || 1500;
    const data = {};
    const pool = async (items, k, f) => { let i = 0; await Promise.all(Array.from({ length: Math.min(k, items.length) }, async () => { while (i < items.length) { const it = items[i++]; await f(it); } })); };
    await pool(syms, 6, async (s) => {
      let c = null;
      try { c = await window.BD.engineCandles(s, n); } catch (e) { if (!window.BD.PREVIEW) throw e; }
      if (!c) c = await window.BD.candles(s, Math.min(n, 1000), { ttl: 300000 }); // preview without the engine: Lighter directly
      data[s] = c.map((k) => ({ t: Math.floor(k.t / 1000), o: k.o, h: k.h, l: k.l, c: k.c, v: k.v }));
      if (o.onMarket) o.onMarket(Object.keys(data).length, syms.length);
    });
    if (o.onData) o.onData(data);
    return lib.exam(rule, data, { end: o.end });
  };
  BL.tradeHash = async (raw) => {
    // API.md: sha256(JSON.stringify(["gwei1", prevHash, agent, seq, mode, sym, marketId, side, kind, hour, price, qty, value, fee, pnl, template])) as lowercase hex
    const arr = ['gwei1', raw.prevHash, raw.agent, raw.seq, raw.mode, raw.sym, raw.marketId, raw.side, raw.kind, raw.hour, raw.price, raw.qty, raw.value, raw.fee, raw.pnl, raw.template];
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(arr)));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  };
  BL.HASH_SPEC = 'hash = sha256(JSON.stringify(["gwei1", prevHash, agent, seq, mode, sym, marketId, side, kind, hour, price, qty, value, fee, pnl, template])) as lowercase hex; the first row\'s prevHash is 64 zeros. The wording (reason) is not hashed; the rule facts (template) are.';
  BL.load();
})();
