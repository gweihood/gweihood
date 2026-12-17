// Unit tests for gwei-lib (run: node tests/lib.test.mjs). Hand checks, determinism, exam reproducibility, hash chain.
import { readFileSync } from 'node:fs';
import * as L from '../src/lib/gwei.js';
let pass = 0, failN = 0;
const ok = (c, m) => { if (c) pass++; else { failN++; console.log('FAIL', m); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));
const H = 3600;
const mk = (closes, t0 = 0) => closes.map((c, i) => ({ t: t0 + i * H, o: c, h: c + 1, l: c - 1, c, v: 1 }));

// ---- indicators, hand checks ----
{
  const cs = mk([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  ok(L.sma(cs, 3)[4] === 4 && isNaN(L.sma(cs, 3)[1]), 'sma');
  ok(near(L.stdev(cs, 3)[4], Math.sqrt(2 / 3)), 'stdev population');
  ok(L.highest(cs, 3)[5] === 6 && isNaN(L.highest(cs, 3)[2]), 'highest = max high of the 3 previous candles (4,5,6 → highs 4+1..)');
  ok(L.lowest(cs, 3)[5] === 2, 'lowest = min low of the 3 previous candles (lows 2,3,4)');
  ok(near(L.change(cs, 2)[4], (5 / 3 - 1) * 100), 'change');
  const z = L.zscore(cs, 3)[4]; ok(near(z, (5 - 4) / Math.sqrt(2 / 3)), 'zscore');
  const bb = L.bollinger(cs, 3, 2); ok(near(bb.upper[4], 4 + 2 * Math.sqrt(2 / 3)) && near(bb.lower[4], 4 - 2 * Math.sqrt(2 / 3)), 'bollinger');
}
// recursive indicators against an independent straightforward implementation from the anchor
{
  const closes = []; let x = 100; for (let i = 0; i < 300; i++) { x = x * (1 + Math.sin(i * 0.7) * 0.01); closes.push(x); }
  const cs = mk(closes, 1000 * H);   // absolute hour index starts at 1000
  const n = 5, Lb = 15, K = 24, a = 2 / (n + 1);
  const e = L.ema(cs, n);
  for (const i of [60, 61, 100, 299]) {
    const Hh = 1000 + i, A = Math.floor((Hh - Lb) / K) * K, s = A - 1000;
    let v = 0; for (let j = s; j < s + n; j++) v += closes[j]; v /= n;
    for (let j = s + n; j <= i; j++) v = a * closes[j] + (1 - a) * v;
    ok(e[i] === v, 'ema anchored hand check at ' + i);
  }
  // RSI: all-up series = 100, flat = 50
  ok(L.rsi(mk(Array.from({ length: 80 }, (_, i) => 10 + i)), 14).filter((v) => !isNaN(v)).every((v) => v === 100), 'rsi up = 100');
  ok(L.rsi(mk(Array(80).fill(10)), 14).filter((v) => !isNaN(v)).every((v) => v === 50), 'rsi flat = 50');
  // Wilder RSI from the anchor, independent code
  const r = L.rsi(cs, 14), Lr = 43;
  for (const i of [100, 250]) {
    const Hh = 1000 + i, A = Math.floor((Hh - Lr) / K) * K, s = A - 1000;
    let ag = 0, al = 0; for (let j = s + 1; j <= s + 14; j++) { const d = closes[j] - closes[j - 1]; if (d > 0) ag += d; else al -= d; }
    ag /= 14; al /= 14;
    for (let j = s + 15; j <= i; j++) { const d = closes[j] - closes[j - 1]; ag = (ag * 13 + (d > 0 ? d : 0)) / 14; al = (al * 13 + (d < 0 ? -d : 0)) / 14; }
    ok(r[i] === 100 - 100 / (1 + ag / al), 'rsi hand check at ' + i);
  }
  // ATR of constant-range candles = range (h - l = 2, no gaps)
  ok(L.atr(mk(Array(100).fill(10)), 14).filter((v) => !isNaN(v)).every((v) => v === 2), 'atr constant range');
}
// ---- determinism: values do not depend on where the array starts ----
const fx = JSON.parse(readFileSync(new URL('./fixtures/candles.json', import.meta.url)));
{
  const btc = fx.markets.BTC, cut = btc.slice(400);
  for (const [name, f] of [['ema50', (c) => L.ema(c, 50)], ['ema200', (c) => L.ema(c, 200)], ['rsi14', (c) => L.rsi(c, 14)], ['atr14', (c) => L.atr(c, 14)], ['sma20', (c) => L.sma(c, 20)], ['hh20', (c) => L.highest(c, 20)], ['bbl', (c) => L.bollinger(c, 20, 2).lower]]) {
    const full = f(btc), part = f(cut); let same = 0, defined = 0, bad = 0;
    for (let i = 0; i < cut.length; i++) { if (isNaN(part[i])) continue; defined++; if (part[i] === full[i + 400]) same++; else bad++; }
    ok(bad === 0 && defined > 400, `${name}: ${same}/${defined} identical after slicing the input (bad ${bad})`);
  }
}
// ---- rules ----
{
  const v = L.validateRule({ markets: ['btc', '$ETH', 'nvda-perp'], entry: { all: ['rsi(14) < 30', 'close > ema(50)'] }, exit: { stopPct: 4, any: ['rsi(14) > 55'] }, sizePct: 10 });
  ok(v.ok && v.rule.markets.join() === 'BTC,ETH,NVDA' && v.rule.entry.all[0].a.ind === 'rsi' && v.rule.entry.all[0].b.value === 30, 'validate + string conditions');
  ok(!L.validateRule({ markets: ['DOGE'], entry: { all: ['close > ema(20)'] }, exit: { stopPct: 3 } }).ok, 'unknown market rejected');
  ok(!L.validateRule({ markets: 'all', entry: { all: ['close > ema(500)'] }, exit: { stopPct: 3 } }).ok, 'n out of range rejected');
  ok(!L.validateRule({ markets: 'all', entry: { all: ['close > ema(20)'] }, exit: {} }).ok, 'no exit rejected');
  ok(L.validateRule({ markets: 'all', entry: { all: ['30 > rsi(14)'] }, exit: { maxHold: 10 } }).rule.entry.all[0].op === '<', 'constant on the left is flipped');
  ok(L.PLAYBOOK.length === 8 && L.PLAYBOOK.every((p) => p.rule.markets.length === 32), '8 presets on 32 markets');
  const p = L.rulePlain(L.PLAYBOOK_BY_ID.pullback.rule); ok(/RSI\(14\) is below 35/.test(p.summary), 'plain words: ' + p.summary);
  ok(L.fmtNum(64899.123) === '64,899.12' && L.fmtNum(-0.000123456) === '-0.000123' && L.fmtNum(1234567) === '1,234,567', 'fmtNum');
}
// ---- book: one pass vs resumed from JSON every hour gives identical fills ----
{
  const data = L.makeData(fx.markets);
  for (const pb of L.PLAYBOOK) {
    const rule = { ...pb.rule, markets: Object.keys(fx.markets), sizePct: 20 };
    const from = fx.end - 700 * H, to = fx.end;
    const a = L.backtest(rule, data, { from, to, reasons: true });
    let book = L.newBook(); const fills = [];
    let D2 = L.makeData(fx.markets);
    for (let h = from; h <= to; h += H) { if ((h - from) % (50 * H) === 0) D2 = L.makeData(fx.markets); const r = L.stepHour(book, rule, D2, h, { reasons: true }); fills.push(...r.fills); book = JSON.parse(JSON.stringify(book)); }
    ok(JSON.stringify(a.fills) === JSON.stringify(fills), `${pb.id}: resumed book = one pass (${a.fills.length} fills)`);
    ok(a.book.cash >= 0 && a.fills.every((f) => f.side === 'sell' || f.value <= 10000 * 1.5), `${pb.id}: no leverage`);
  }
  // fills are at real candle prices
  const rule = { ...L.PLAYBOOK_BY_ID.breakout20.rule, markets: ['BTC', 'ETH'], sizePct: 10 };
  const bt = L.backtest(rule, data, { from: fx.end - 1000 * H, to: fx.end, reasons: true });
  let good = 0; for (const f of bt.fills) { const c = fx.markets[f.sym].find((x) => x.t === f.h); if ((f.field === 'c' && f.price === c.c) || (f.field === 'o' && f.price === c.o) || ((f.field === 'stop' || f.field === 'take') && f.price >= c.l && f.price <= c.h)) good++; }
  ok(good === bt.fills.length && bt.fills.length > 10, `fills match candles ${good}/${bt.fills.length}`);
  console.log('  example entry:', bt.fills.find((f) => f.side === 'buy').template);
  console.log('  example exit :', bt.fills.find((f) => f.side === 'sell').template);
}
// ---- exam ----
{
  const t = Date.now();
  const e1 = L.exam(L.PLAYBOOK_BY_ID.pullback.rule, fx.markets), e2 = L.exam(L.PLAYBOOK_BY_ID.pullback.rule, fx.markets);
  delete e1.ms; delete e2.ms;
  ok(JSON.stringify(e1) === JSON.stringify(e2), 'exam is reproducible');
  ok(e1.window.markets.length === 5 && e1.window.missing.length === 27, 'exam leaves out markets with no data');
  console.log('  exam pullback (5 mkts):', e1.verdict, e1.summary, JSON.stringify(e1.test).slice(0, 300), (Date.now() - t) / 2, 'ms each');
  for (const pb of L.PLAYBOOK) { const t1 = Date.now(); const e = L.exam(pb.rule, fx.markets); console.log(`  ${pb.id.padEnd(11)} ${e.verdict} test ${e.test.returnPct}% hold ${e.test.holdPct}% matched ${e.test.holdMatchedPct}% pct ${e.test.percentile} dd ${e.test.maxDDPct} trades ${e.test.trades} · ${Date.now() - t1}ms`); }
  const e3 = L.exam(L.PLAYBOOK_BY_ID.breakout20.rule, fx.markets, { end: fx.end - 24 * H });
  ok(e3.window.to === fx.end - 24 * H, 'exam end parameter');
}
// ---- ledger ----
{
  let prev = L.GENESIS; const rows = [];
  for (let i = 1; i <= 6; i++) { const t = { agent: 'sniper', seq: i, mode: 'replay', sym: 'BTC', marketId: 1, side: i % 2 ? 'buy' : 'sell', kind: i % 2 ? 'entry' : 'take', hour: 1794787200 + i * H, price: 64899.5 + i, qty: 0.0123, value: 798.26, fee: 0, pnl: i % 2 ? null : 12.5, template: 'x' + i, prevHash: prev }; t.hash = await L.tradeHash(t); prev = t.hash; rows.push(t); }
  const v = await L.verifyChain(rows); ok(v.ok && v.length === 6 && v.head === prev, 'chain verifies');
  const bad = rows.map((r) => ({ ...r })); bad[2].price = 1; const v2 = await L.verifyChain(bad); ok(!v2.ok && v2.brokenAt === 3, 'edited row 3 breaks the chain at 3');
  const gone = rows.filter((r) => r.seq !== 4); ok(!(await L.verifyChain(gone)).ok, 'deleted row breaks the chain');
  ok((await L.sha256hex('abc')) === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'sha256 test vector');
}
console.log(`\n${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
