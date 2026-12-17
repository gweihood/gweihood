/* GWEIHOOD app — data (window.BD).
   Lighter: the public API of Lighter's Robinhood Chain instance, read straight from this browser (CORS open): markets, 1h candles,
   market details, funding. Engine: the Gweihood desk under /api (desk, agents, fills, ask, tts, studio, me, plans), normalised here
   so the pages never depend on field spellings. When the engine is not reachable on a preview (localhost / apptest / ?example=1)
   or the engine is down, the pages fall back to /fixtures/*.json and say DEMO on screen. */
(() => {
  'use strict';
  const X = window.BX;
  const LIGHTER = 'https://api.rh.lighter.xyz/api/v1';
  const Q = new URLSearchParams(location.search);
  const PREVIEW = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || /^apptest\./.test(location.hostname) || Q.get('example') === '1';
  // perp market ids (SPEC); refreshed from /orderBooks, never hard-fails if one disappears
  const CRYPTO = { BTC: 1, ETH: 0, SOL: 3, HYPE: 2, ZEC: 4, XRP: 6, LIT: 5, NEAR: 7 };
  const STOCK = { SPY: 26, QQQ: 25, NVDA: 15, META: 13, GOOGL: 12, TSLA: 16, AAPL: 10, MSFT: 14, AMZN: 11, AMD: 29, INTC: 30, MU: 31, PLTR: 34, COIN: 23, CRCL: 24, ORCL: 17, SPCX: 18, BABA: 19, BE: 20, USAR: 21, USO: 22, SNDK: 32, CRWV: 33, SOXL: 35 };
  const NAMES = { BTC: 'Bitcoin', ETH: 'Ether', SOL: 'Solana', HYPE: 'Hyperliquid', ZEC: 'Zcash', XRP: 'XRP', LIT: 'Lighter', NEAR: 'NEAR', SPY: 'S&P 500 ETF', QQQ: 'Nasdaq 100 ETF', NVDA: 'Nvidia', META: 'Meta', GOOGL: 'Alphabet', TSLA: 'Tesla', AAPL: 'Apple', MSFT: 'Microsoft', AMZN: 'Amazon', AMD: 'AMD', INTC: 'Intel', MU: 'Micron', PLTR: 'Palantir', COIN: 'Coinbase', CRCL: 'Circle', ORCL: 'Oracle', SPCX: 'SpaceX', BABA: 'Alibaba', BE: 'Bloom Energy', USAR: 'USA Rare Earth', USO: 'US Oil Fund', SNDK: 'SanDisk', CRWV: 'CoreWeave', SOXL: 'Semis 3x ETF' };
  const M = { ...CRYPTO, ...STOCK };
  const BY_ID = () => Object.fromEntries(Object.entries(M).map(([s, i]) => [i, s]));
  const marketList = () => Object.keys(M).map((s) => ({ sym: s, id: M[s], kind: s in CRYPTO ? 'crypto' : 'stock', name: NAMES[s] || s }));

  /* ---------- Lighter (browser → Lighter, cached, throttled) ---------- */
  const cache = new Map();
  let running = 0; const queue = [];
  const slot = () => new Promise((r) => { if (running < 4) { running++; r(); } else queue.push(r); });
  const free = () => { const n = queue.shift(); if (n) n(); else running--; };
  async function lget(path, ttl = 20000, o = {}) {
    const k = path, hit = cache.get(k);
    if (hit && Date.now() - hit.t < ttl) return hit.v;
    if (hit && hit.p) return hit.p;
    const p = (async () => {
      await slot();
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), o.timeout || 15000);
      try {
        const r = await fetch(LIGHTER + path, { signal: ctl.signal, cache: 'no-store' });
        if (r.status === 429) { const e = new Error('Lighter is rate limiting this browser. Try again in a minute.'); e.status = 429; e.retryAfter = 60; throw e; }
        if (!r.ok) { const e = new Error('Lighter answered ' + r.status + '.'); e.status = r.status; throw e; }
        const j = await r.json();
        cache.set(k, { t: Date.now(), v: j });
        return j;
      } catch (e) { cache.delete(k); if (e.name === 'AbortError') throw new Error('Lighter took too long to answer.'); throw e; }
      finally { clearTimeout(to); free(); }
    })();
    cache.set(k, { t: 0, p, v: hit && hit.v });
    return p;
  }
  let booksAt = 0;
  async function refreshMarkets() {
    if (Date.now() - booksAt < 600000) return;
    try {
      const j = await lget('/orderBooks', 600000);
      booksAt = Date.now();
      const live = new Map((j.order_books || []).filter((b) => b.market_type === 'perp').map((b) => [String(b.symbol).toUpperCase(), b]));
      for (const s of Object.keys(M)) { const b = live.get(s); if (b && Number.isFinite(Number(b.market_id))) M[s] = Number(b.market_id); }
    } catch (e) { /* keep the SPEC ids */ }
  }
  const idOf = (sym) => (typeof sym === 'number' ? sym : M[String(sym || '').toUpperCase()]);
  const symOf = (id) => BY_ID()[Number(id)] || null;
  // 1h candles [{t (ms), o, h, l, c, v}] oldest → newest, only closed hours unless live = true
  async function candles(sym, n = 168, o = {}) {
    const id = idOf(sym); if (id == null) throw new Error('Unknown market ' + sym + '.');
    const res = o.res || '1h', step = res === '1d' ? 86400 : res === '4h' ? 14400 : res === '15m' ? 900 : 3600;
    const end = o.end ? Math.floor(X.ms(o.end) / 1000) : Math.floor(Date.now() / 1000);
    const start = end - step * (n + 2);
    const j = await lget(`/candles?market_id=${id}&resolution=${res}&start_timestamp=${start}&end_timestamp=${end}&count_back=${n}`, o.ttl || 30000);
    return (j.c || []).map((c) => ({ t: Number(c.t), o: +c.o, h: +c.h, l: +c.l, c: +c.c, v: +c.v, V: +c.V })).sort((a, b) => a.t - b.t);
  }
  // the exact 1h candle that starts at hour t (ms or s) — what "Check this fill" compares against
  async function candleAt(sym, t, res = '1h') {
    const id = idOf(sym), ts = Math.floor(X.ms(t) / 1000), step = res === '1h' ? 3600 : 60;
    const hour = ts - (ts % step);
    const url = `/candles?market_id=${id}&resolution=${res}&start_timestamp=${hour - step}&end_timestamp=${hour + step * 2}&count_back=4`;
    const j = await lget(url, 3600000);
    const list = (j.c || []).map((c) => ({ t: Number(c.t), o: +c.o, h: +c.h, l: +c.l, c: +c.c, v: +c.v }));
    return { candle: list.find((c) => Math.floor(c.t / 1000) === hour) || null, url: LIGHTER + url, hour: hour * 1000, market_id: id };
  }
  async function details(sym) {
    const id = idOf(sym); const j = await lget(`/orderBookDetails?market_id=${id}`, 15000);
    const d = (j.order_book_details || [])[0] || {};
    return { sym: d.symbol || sym, id, last: +(d.last_trade_price || d.mark_price || 0), mark: +d.mark_price || null, index: +d.index_price || null, change: +d.daily_price_change, high: +d.daily_price_high, low: +d.daily_price_low, vol: +d.daily_quote_token_volume, oi: +d.open_interest };
  }
  async function funding(sym, n = 24) {
    const id = idOf(sym), end = Math.floor(Date.now() / 1000);
    const j = await lget(`/fundings?market_id=${id}&resolution=1h&start_timestamp=${end - 3600 * (n + 1)}&end_timestamp=${end}&count_back=${n}`, 60000);
    return (j.fundings || []).map((f) => ({ t: X.ms(Number(f.timestamp)), rate: Number(f.rate), dir: f.direction, value: Number(f.value) }));
  }

  /* ---------- engine (/api, API.md v1) with preview fixtures ---------- */
  const OFFLINE = (e) => e && (e.status === 0 || e.status === 404 && !/^not_found$/.test(e.code || '') || e.status === 405 || e.status === 501 || e.status === 502 && e.code !== 'upstream' || e.status === 520 || e.status === 521 || e.status === 522 || e.status === 523 || e.status === 524 || e.code === 'ENGINE_OFFLINE' || e.code === 'ENGINE_UNREACHABLE' || e.code === 'NETWORK');
  let example = false;
  const exampleOn = () => { if (!example) { example = true; X.emit('example', true); } };
  async function fixture(name) {
    const r = await fetch('/fixtures/' + name + '.json', { cache: 'no-store' });
    if (!r.ok) throw new X.ApiError(503, 'engine_offline', 'The Gweihood engine is not reachable yet, and this preview has no example for it.');
    exampleOn();
    const j = await r.json(); j.__example = true; return j;
  }
  async function get(path, fx, o = {}) {
    try { return await X.api(path, o); }
    catch (e) { if (fx && OFFLINE(e)) return fixture(fx); throw e; }   // engine down: demo data, flagged DEMO on screen
  }

  /* ---------- normalisers (API.md v1: unix seconds → ms here, percents are percent numbers) ---------- */
  const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  function stats(s) {
    s = s || {};
    return { ret: num(s.returnPct), hold: num(s.holdPct), vsHold: num(s.vsHoldPts) ?? (num(s.returnPct) != null && num(s.holdPct) != null ? s.returnPct - s.holdPct : null),
      dd: num(s.maxDDPct) == null ? null : Math.abs(s.maxDDPct), win: num(s.winRate), trades: num(s.trades) || 0, closed: num(s.closed) || 0, openN: num(s.open) || 0,
      wins: num(s.wins) || 0, losses: num(s.losses) || 0, exposure: num(s.exposurePct) };
  }
  function position(p) { return { sym: String(p.sym || symOf(p.marketId) || '').toUpperCase(), t: X.ms(p.since), entry: num(p.entry), qty: num(p.qty), last: num(p.last), value: num(p.value), pnl: num(p.pnl), pnlPct: num(p.pnlPct) }; }
  function trade(t) {
    const c = t.candle || {};
    return { id: String(t.id), agent: t.agent, seq: Number(t.seq), mode: t.mode || 'live', sym: String(t.sym || symOf(t.marketId) || '').toUpperCase(), marketId: num(t.marketId ?? c.market_id),
      side: t.side === 'sell' ? 'sell' : 'buy', kind: t.kind || (t.side === 'sell' ? 'exit' : 'entry'), t: X.ms(t.hour), price: num(t.price), qty: num(t.qty), value: num(t.value), fee: num(t.fee) || 0,
      pnl: num(t.pnl), pnlPct: num(t.pnlPct), holdHours: num(t.holdHours), cash: num(t.cash), reason: t.reason || t.template || '', reasonSource: t.reasonSource, template: t.template || '',
      candle: { market_id: num(c.market_id ?? t.marketId), t: X.ms(c.t ?? t.hour), field: c.field || 'c' }, hash: t.hash, prevHash: t.prevHash, recordedAt: X.ms(t.recordedAt), raw: t };
  }
  function agentRow(a) {
    const st = stats(a.stats);
    const markets = (a.markets || (a.rule && a.rule.markets) || []).map((m) => String(m).toUpperCase());
    const spark = (a.spark || []).map((p) => (Array.isArray(p) ? Number(p[1]) : Number(p))).filter(Number.isFinite);
    return { id: String(a.id), name: a.name || a.id, house: !!a.house, kind: a.house ? 'house' : 'community', owner: a.owner || null, ownerShort: a.ownerShort || (a.owner ? X.short(a.owner) : null),
      playbook: a.playbook || null, style: a.strategy || a.playbook || 'Custom rule', status: a.status || 'running', markets, sizePct: num(a.sizePct), equity: num(a.equity), cash: num(a.cash),
      ...st, rank: num(a.rank), spark, positions: (a.open || []).map(position), open: (a.open || []).length || st.openN, lastTrade: a.lastTrade ? trade(a.lastTrade) : null,
      createdAt: X.ms(a.createdAt), liveSince: X.ms(a.liveSince), recordFrom: X.ms(a.recordFrom), replay: !!a.replay, liveStats: a.live ? stats(a.live) : null,
      crypto: markets.some((m) => m in CRYPTO), stocks: markets.some((m) => m in STOCK), raw: a };
  }
  function agentPage(j) {
    const row = agentRow(j.agent || {});
    const curve = (j.equity || []).map((p) => ({ t: X.ms(p[0]), equity: Number(p[1]), hold: p[2] == null ? null : Number(p[2]) }));
    return { ...row, tradesN: row.trades, rule: (j.agent && j.agent.rule) || null, plain: (j.agent && j.agent.plain) || null, curve, trades: (j.trades || []).map(trade), nextBefore: j.nextBefore ?? null,
      chain: j.chain || null, startBook: 10000, example: !!j.__example };
  }
  function desk(j) {
    return { agents: (j.agents || []).map(agentRow), asOf: X.ms(j.asOf), lastTick: X.ms(j.lastTick), nextTick: X.ms(j.nextTick), recordFrom: X.ms(j.recordFrom), liveSince: X.ms(j.liveSince),
      replayNote: j.replayNote || '', startBook: num(j.startEquity) || 10000, example: !!j.__example, feed: j.feed || null };
  }
  const ecache = new Map(); // closed 1h candles from the engine change once an hour
  const candlesOf = (j) => (j.candles || []).map((c) => ({ t: X.ms(c.t), o: +c.o, h: +c.h, l: +c.l, c: +c.c, v: +c.v, live: !!c.live }));

  const BD = window.BD = {
    LIGHTER, PREVIEW, CRYPTO, STOCK, NAMES, marketList, idOf, symOf, refreshMarkets, candles, candleAt, details, funding,
    isExample: () => example, exampleOn, OFFLINE, fixture,
    desk: async () => desk(await get('/desk', 'desk')),
    agent: async (id) => agentPage(await get('/agents/' + encodeURIComponent(id), 'agent-' + id)),
    olderTrades: async (id, before) => { const j = await get(`/agents/${encodeURIComponent(id)}/trades?before=${before}&limit=100`, null); return { trades: (j.trades || []).map(trade), nextBefore: j.nextBefore ?? null }; },
    allTrades: async (id) => { const j = await get(`/agents/${encodeURIComponent(id)}/trades?limit=500&all=1`, 'trades-' + id); return (j.trades || []).map(trade); },
    tape: async (n = 30) => { const j = await get('/trades?limit=' + n, 'trades'); return (j.trades || []).map(trade); },
    verifyFill: (id) => X.api('/verify/fill/' + encodeURIComponent(id)),
    verifyChain: (id) => X.api('/verify/chain/' + encodeURIComponent(id)),
    markets: () => get('/markets', 'markets'),
    playbook: () => get('/playbook', 'playbook'),
    engineCandles: (sym, n = 1000) => {
      const k = sym + ':' + n, hit = ecache.get(k), hour = Math.floor(Date.now() / 3600000);
      if (hit && hit.hour === hour) return hit.p;
      const p = X.api(`/candles?sym=${encodeURIComponent(sym)}&res=1h&n=${n}`, { timeout: 30000 }).then(candlesOf);
      ecache.set(k, { hour, p }); p.catch(() => ecache.delete(k));
      return p;
    },
    me: () => X.api('/me'),
    plans: () => get('/plans', 'plans'),
    normalize: { agentRow, agentPage, trade, desk, stats, position, candlesOf },
  };
  refreshMarkets();
})();
