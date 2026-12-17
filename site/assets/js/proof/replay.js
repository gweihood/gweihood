/* GWEIHOOD · Trade Replay (window.REINREPLAY). A fill (from a signed receipt or a bundle) replayed against Lighter's OWN 1h candles,
   fetched in this browser straight from api.rh.lighter.xyz (CORS-open), never from us. Browser and Node 22 (tests).
     candles(marketId, fromH, toH) → Promise<{ url, candles: [{ t, o, h, l, c }] }>      t = candle open, unix seconds
     window(fill) → { from, to, entryH }        the hours worth showing: entry − 4 h … exit + 2 h (≤ 72 candles)
     judge(fill, candles) → { verdict: 'match'|'mismatch'|'nocandle', checks: [{ id, ok, label, text }], entryH }
       checks: entry = the close of the entry candle · fill = the rule of its field (close / open on a gap / the stop or take level,
       inside that hour's low–high) · path = between entry and exit no candle touched the stop or the target first.
     svg(fill, candles, j) → SVG string (candles, entry and exit marks, stop and take lines) · px(v) number format
     card(receipt, j, o) → Promise<Blob> a 1200×630 PNG share card of a verified fill (browser only)
     checkAll(fills, onStep) → { n, ok, bad: [fill ids], miss } every fill judged, one Lighter request per market */
(function (G) {
  'use strict';
  const LIGHTER = 'https://api.rh.lighter.xyz/api/v1', HR = 3600;
  const px = (v) => { v = Number(v); if (!Number.isFinite(v)) return '–'; const a = Math.abs(v); return v.toLocaleString('en-US', { maximumFractionDigits: a >= 1000 ? 2 : a >= 1 ? 4 : 6, minimumFractionDigits: a >= 1000 ? 2 : 0 }); };
  const eq = (a, b) => Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-9);
  const utc = (s) => new Date(s * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const cache = new Map();
  async function candles(mid, fromH, toH) {
    const n = Math.max(1, Math.round((toH - fromH) / HR) + 1);
    const url = `${LIGHTER}/candles?market_id=${mid}&resolution=1h&start_timestamp=${fromH}&end_timestamp=${toH + HR - 1}&count_back=${n}`;
    if (cache.has(url)) return cache.get(url);
    const p = (async () => {
      let last;
      for (let i = 0; i < 3; i++) {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 10000);
        try {
          const r = await G.fetch(url, { signal: ctl.signal, headers: { accept: 'application/json' }, cache: 'no-store' });
          clearTimeout(to);
          if (r.ok) { const j = await r.json(); const list = ((j && j.c) || []).map((c) => ({ t: Math.round(c.t / 1000), o: +c.o, h: +c.h, l: +c.l, c: +c.c })).filter((c) => c.t >= fromH && c.t <= toH).sort((a, b) => a.t - b.t); return { url, candles: list }; }
          last = new Error('Lighter answered ' + r.status); if (r.status >= 400 && r.status < 500 && r.status !== 429) break;
        } catch (e) { clearTimeout(to); last = e; }
        await sleep(500 * (i + 1));
      }
      throw last || new Error('Lighter did not answer');
    })();
    cache.set(url, p); p.catch(() => cache.delete(url));
    return p;
  }
  function span(f) {
    const exit = f.side === 'sell', entryH = exit && f.holdHours != null ? f.hour - f.holdHours * HR : f.hour;
    const nowH = Math.floor(Date.now() / 1000 / HR) * HR - HR;
    let from = entryH - 4 * HR, to = Math.min(nowH, f.hour + (exit ? 2 : 10) * HR);
    if ((to - from) / HR > 71) from = to - 71 * HR;
    return { from: Math.min(from, f.hour), to: Math.max(to, f.hour), entryH };
  }
  function judge(f, cs) {
    const by = new Map(cs.map((c) => [c.t, c])), { entryH } = span(f), checks = [];
    const own = by.get(f.hour), field = (f.candle && f.candle.field) || 'c', exit = f.side === 'sell';
    if (!own) return { verdict: 'nocandle', checks: [{ id: 'fill', ok: false, label: 'No candle', text: `Lighter returned no ${f.sym} 1h candle for ${utc(f.hour)}.` }], entryH };
    // 1 · the entry: an entry fills at the close of its decision candle
    const entryPx = exit ? f.entry : f.price, ec = by.get(entryH);
    if (entryPx != null && ec) checks.push({ id: 'entry', ok: eq(entryPx, ec.c), label: 'Entry = Lighter close', text: eq(entryPx, ec.c) ? `Entry ${px(entryPx)} equals the close of Lighter's ${f.sym} candle of ${utc(entryH)}.` : `Entry ${px(entryPx)}, but Lighter's close for ${utc(entryH)} is ${px(ec.c)}.` });
    // 2 · this fill, by the rule of its field
    const L = f.levels || {};
    if (field === 'c') {
      if (exit || f.kind !== 'entry' || !checks.length) checks.push({ id: 'fill', ok: eq(f.price, own.c), label: (exit ? 'Exit' : 'Fill') + ' = Lighter close', text: eq(f.price, own.c) ? `${px(f.price)} equals the close of the ${utc(f.hour)} candle.` : `${px(f.price)}, but Lighter's close is ${px(own.c)}.` });
    } else if (field === 'o') {
      const lvl = f.kind === 'take' ? L.take : L.stop, gapped = lvl != null && (f.kind === 'take' ? own.o >= lvl : own.o <= lvl);
      const ok = eq(f.price, own.o) && (lvl == null || gapped);
      checks.push({ id: 'fill', ok, label: 'Gap = Lighter open', text: ok ? `${f.sym} opened at ${px(own.o)}, already past the ${f.kind === 'take' ? 'target' : 'stop'}${lvl != null ? ' (' + px(lvl) + ')' : ''}: the fill is the open.` : `Fill ${px(f.price)} vs Lighter's open ${px(own.o)}${lvl != null ? ', level ' + px(lvl) : ''}.` });
    } else {
      const lvl = field === 'take' ? L.take : L.stop, inside = f.price >= own.l - 1e-9 && f.price <= own.h + 1e-9;
      const ok = inside && (lvl == null || eq(f.price, lvl));
      checks.push({ id: 'fill', ok, label: (field === 'take' ? 'Target' : 'Stop') + ' hit inside the hour', text: ok ? `${field === 'take' ? 'Target' : 'Stop'} ${px(f.price)} lies inside Lighter's ${utc(f.hour)} range ${px(own.l)} – ${px(own.h)}.` : `${px(f.price)} vs Lighter's range ${px(own.l)} – ${px(own.h)}${lvl != null ? ' and the level ' + px(lvl) : ''}.` });
    }
    // 3 · the path: no candle between entry and exit reached the stop or the target before this fill
    if (exit && (L.stop != null || L.take != null)) {
      const early = cs.filter((c) => c.t > entryH && c.t < f.hour).find((c) => (L.stop != null && c.l <= L.stop) || (L.take != null && c.h >= L.take));
      checks.push({ id: 'path', ok: !early, label: 'No level touched earlier', text: early ? `The ${utc(early.t)} candle (${px(early.l)} – ${px(early.h)}) already reached ${L.stop != null && early.l <= L.stop ? 'the stop ' + px(L.stop) : 'the target ' + px(L.take)}.` : `Between entry and exit no Lighter candle reached the stop${L.stop != null ? ' ' + px(L.stop) : ''} or the target${L.take != null ? ' ' + px(L.take) : ''} first.` });
    }
    return { verdict: checks.every((c) => c.ok) ? 'match' : 'mismatch', checks, entryH };
  }
  // Candles scaled to their own high–low (+ the fill and entry prices); a stop or target outside that range becomes an edge tag
  // with an arrow and its distance, so the candles keep their real shape.
  function svg(f, cs, j) {
    const W = 720, H = 300, P = { l: 10, r: 84, t: 24, b: 34 };
    if (!cs.length) return '';
    const L = f.levels || {}, vals = [];
    cs.forEach((c) => vals.push(c.l, c.h)); if (Number.isFinite(f.price)) vals.push(f.price); if (f.entry != null && Number.isFinite(f.entry)) vals.push(f.entry);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const near = (v) => v != null && v >= lo - (hi - lo) * 0.2 && v <= hi + (hi - lo) * 0.2;   // a level just outside still fits
    if (near(L.stop)) { lo = Math.min(lo, L.stop); hi = Math.max(hi, L.stop); }
    if (near(L.take)) { lo = Math.min(lo, L.take); hi = Math.max(hi, L.take); }
    const pad = (hi - lo) * 0.1 || hi * 0.002; lo -= pad; hi += pad;
    const n = cs.length, cw = (W - P.l - P.r) / n, X = (t) => P.l + (cs.findIndex((c) => c.t === t) + 0.5) * cw, Y = (v) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
    const ref = f.entry != null ? f.entry : f.price, dist = (v) => (ref ? ((v / ref - 1) * 100).toFixed(1) + '%' : '');
    const level = (v, cls, label) => {
      if (v == null) return '';
      if (v >= lo && v <= hi) { const y = Y(v).toFixed(1); return `<line class="rp-lv ${cls}" x1="${P.l}" x2="${W - P.r}" y1="${y}" y2="${y}"/><text class="rp-lt ${cls}" x="${W - P.r + 6}" y="${(Y(v) + 4).toFixed(1)}">${label} ${px(v)}</text>`; }
      const up = v > hi, y = up ? P.t - 9 : H - P.b + 13;
      return `<g class="rp-edge ${cls}"><text class="rp-lt ${cls}" x="${W - P.r}" y="${y}" text-anchor="end">${up ? '▲' : '▼'} ${label} ${px(v)} · ${dist(v)} · off chart</text></g>`;
    };
    const grid = [0.25, 0.5, 0.75].map((k) => { const v = lo + (hi - lo) * (1 - k), y = Y(v).toFixed(1); return `<line class="rp-grid" x1="${P.l}" x2="${W - P.r}" y1="${y}" y2="${y}"/><text class="rp-ax" x="${W - P.r + 6}" y="${(Y(v) + 3).toFixed(1)}">${px(v)}</text>`; }).join('');
    const bw = Math.max(2, Math.min(18, cw * 0.62));
    const body = cs.map((c) => { const x = X(c.t), up = c.c >= c.o, yo = Y(c.o), yc = Y(c.c), y1 = Math.min(yo, yc), h = Math.max(1.5, Math.abs(yc - yo));
      return `<g class="rp-c ${up ? 'up' : 'dn'}${c.t === f.hour ? ' is-fill' : ''}${c.t === j.entryH ? ' is-entry' : ''}"><line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${Y(c.h).toFixed(1)}" y2="${Y(c.l).toFixed(1)}"/><rect x="${(x - bw / 2).toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="0.5"/></g>`; }).join('');
    const mark = (t, v, cls, label) => (cs.some((c) => c.t === t) && v != null ? `<g class="rp-m ${cls}"><circle cx="${X(t).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="5.5"/><text x="${X(t).toFixed(1)}" y="${(Y(v) - 11).toFixed(1)}" text-anchor="middle">${label}</text></g>` : '');
    const t0 = cs[0].t, t1 = cs[n - 1].t;
    return `<svg class="rp-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Lighter ${f.sym} 1h candles with the entry, the exit and the stop and target levels">
      ${grid}${level(L.take, 'take', 'TARGET')}${level(L.stop, 'stop', 'STOP')}${body}
      ${f.side === 'sell' ? mark(j.entryH, f.entry, 'in', 'IN') : ''}${mark(f.hour, f.price, f.side === 'sell' ? 'out' : 'in', f.side === 'sell' ? 'OUT' : 'IN')}
      <text class="rp-ax" x="${P.l}" y="${H - 3}">${utc(t0)}</text><text class="rp-ax" x="${W - P.r}" y="${H - 3}" text-anchor="end">${utc(t1)}</text></svg>`;
  }
  // a 1200×630 PNG of a verified fill (colours read from the page's tokens)
  async function card(r, j, o) {
    o = o || {};
    const D = G.document, f = r.fill, cs = getComputedStyle(D.documentElement), tok = (k, d) => (cs.getPropertyValue(k) || '').trim() || d;
    const C = { bg: tok('--rd-bg', '#000'), bg2: tok('--rd-bg-2', '#111'), ivory: tok('--rd-ivory', '#fff'), muted: tok('--rd-muted', '#999'), orange: tok('--rd-orange', '#f60'), brass: tok('--rd-brass', '#ca4'), up: tok('--rd-up', '#2d8'), down: tok('--rd-down', '#f44'), silk: tok('--silk-' + f.agent, tok('--rd-orange', '#f60')) };
    const disp = tok('--rd-display', 'sans-serif'), mono = tok('--rd-mono', 'monospace');
    if (D.fonts && D.fonts.load) { try { await Promise.all([D.fonts.load('900 120px ' + disp), D.fonts.load('500 28px ' + mono)]); } catch (e) { /* system fonts */ } }
    const c = D.createElement('canvas'); c.width = 1200; c.height = 630; const g = c.getContext('2d');
    g.fillStyle = C.bg; g.fillRect(0, 0, 1200, 630);
    g.fillStyle = C.silk; g.fillRect(0, 0, 18, 630);
    g.strokeStyle = C.brass; g.globalAlpha = .5; g.lineWidth = 1; g.strokeRect(48.5, 48.5, 1103, 533); g.globalAlpha = 1;
    const ok = j && j.verdict === 'match' && o.sigOk !== false;
    g.font = '500 24px ' + mono; g.fillStyle = C.brass; g.fillText('GWEIHOOD · VERIFIED FILL · ' + (o.name || f.agent).toUpperCase() + ' · #' + f.seq, 84, 108);
    g.font = '900 128px ' + disp; g.fillStyle = C.ivory; g.fillText(`${f.sym} ${f.side === 'sell' ? 'SOLD' : 'BOUGHT'}`.toUpperCase(), 80, 238);
    g.font = '900 96px ' + disp; g.fillStyle = C.orange; g.fillText(px(f.price), 80, 340);
    if (f.pnl != null) { g.font = '700 44px ' + mono; g.fillStyle = f.pnl >= 0 ? C.up : C.down; g.fillText((f.pnl >= 0 ? '+' : '−') + '$' + Math.abs(f.pnl).toFixed(2) + ' paper', 80 + g.measureText('').width, 400); }
    g.font = '900 64px ' + disp; g.fillStyle = ok ? C.up : C.down; g.fillText(ok ? 'MATCHES LIGHTER ✓' : 'DOES NOT MATCH ✗', 80, 488);
    g.font = '500 22px ' + mono; g.fillStyle = C.muted;
    g.fillText(`${utc(f.hour)} · signed by ${String(r.signer || '').slice(0, 10)}…${String(r.signer || '').slice(-4)} · hash ${String(f.hash).slice(0, 12)}…`, 84, 540);
    g.fillStyle = C.ivory; g.fillText('gweihood.xyz/verify#id=' + f.id, 84, 572);
    g.font = '500 20px ' + mono; g.fillStyle = C.muted; g.textAlign = 'right'; g.fillText('PAPER TRADE · CHECK IT YOURSELF', 1116, 108);
    return new Promise((res) => c.toBlob((b) => res(b), 'image/png'));
  }
  // every fill of a bundle against Lighter: one request per market (chunks of 480 h), two markets in flight
  async function checkAll(fills, onStep) {
    const byMk = new Map(); fills.forEach((f) => { if (!byMk.has(f.marketId)) byMk.set(f.marketId, []); byMk.get(f.marketId).push(f); });
    const res = { n: fills.length, ok: 0, bad: [], miss: 0 }, jobs = [...byMk.entries()]; let k = 0, done = 0;
    const worker = async () => { while (k < jobs.length) { const [mid, fs] = jobs[k++];
      const ws = fs.map(span), from = Math.min(...ws.map((w) => w.from)), to = Math.max(...ws.map((w) => w.to));
      let cs = [];
      try { for (let s = from; s <= to; s += 480 * HR) cs = cs.concat((await candles(mid, s, Math.min(to, s + 479 * HR))).candles); }
      catch (e) { res.miss += fs.length; done += fs.length; if (onStep) onStep(res, done); continue; }
      fs.forEach((f) => { const j = judge(f, cs); if (j.verdict === 'match') res.ok++; else if (j.verdict === 'nocandle') res.miss++; else res.bad.push(f.id); });
      done += fs.length; if (onStep) onStep(res, done); } };
    await Promise.all([worker(), worker()]);
    return res;
  }
  G.REINREPLAY = { LIGHTER, candles, window: span, judge, svg, card, checkAll, px, utc };
})(typeof window !== 'undefined' ? window : globalThis);
