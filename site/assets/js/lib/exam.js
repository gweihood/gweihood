/* COPY of gweihood-engine/src/lib/exam.js (build.py). Edit the source, not this file. */
/* gwei-lib · the Exam. Out-of-sample test of a rule on hours it never saw.
   Window: the last `hours` closed hourly candles (default 1080 = 45 days) ending at `end`. The first 2/3 is TRAIN, the last 1/3 is TEST;
   indicators may read candles before the window (warm-up). The rule is judged on TEST only, against
   - holding the same markets (equal weight), raw and matched to the rule's average exposure;
   - 1,000 random traders with a seeded PRNG: same markets, same number of trades, same holding times, same size,
     random entry hours. Score of a trade = size × (exit / entry − 1 − 2 × fee); percentile = share of random traders the rule beats.
   Pass = all five checks: ≥5 trades, return > 0, return > exposure-matched hold, percentile ≥ 70, max drawdown ≤ 20 %. */
import { HOUR } from './markets.js?v=255cbd1594';
import { normalizeRule, rulePlain, ruleLookback, makeData } from './rules.js?v=16e2f4630c';
import { backtest, START_EQUITY } from './backtest.js?v=0403f8bec6';

export const LIB_VERSION = 'gwei-lib 1';
export const EXAM = { hours: 1080, minHours: 240, trainFrac: 2 / 3, randomN: 1000, minTrades: 5, minPercentile: 70, maxDD: 20 };

export function fnv1a(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }
export function mulberry32(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;
const fmtPct = (x) => (x >= 0 ? '+' : '') + r2(x).toFixed(2) + '%';

// which hours the exam uses; markets without enough history before the window are left out (and listed)
export function examWindow(rule, candlesBySym, o = {}) {
  const hours = o.hours || EXAM.hours, lb = ruleLookback(rule);
  const have = rule.markets.filter((s) => candlesBySym[s] && candlesBySym[s].length);
  if (!have.length) return { error: 'No candles for these markets yet.' };
  const end = o.end || Math.min(...have.map((s) => candlesBySym[s][candlesBySym[s].length - 1].t));
  let from = end - (hours - 1) * HOUR;
  let ok = have.filter((s) => candlesBySym[s][0].t <= from - lb * HOUR);
  if (!ok.length) {   // nobody has the full window: shrink to what the best-covered market allows
    const earliest = Math.min(...have.map((s) => candlesBySym[s][0].t)) + lb * HOUR;
    from = Math.ceil(earliest / HOUR) * HOUR;
    if ((end - from) / HOUR + 1 < EXAM.minHours) return { error: `Not enough history yet: the exam needs ${EXAM.minHours} hours after a ${lb}-hour warm-up.` };
    ok = have.filter((s) => candlesBySym[s][0].t <= from - lb * HOUR);
  }
  const n = Math.round((end - from) / HOUR) + 1, trainN = Math.round(n * EXAM.trainFrac);
  return { from, to: end, hours: n, trainFrom: from, trainTo: from + (trainN - 1) * HOUR, testFrom: from + trainN * HOUR, testTo: end, markets: ok, missing: rule.markets.filter((s) => !ok.includes(s)), lookback: lb };
}

// dense close-by-hour arrays for the test window (carry the last close over missing hours)
function closeGrid(D, syms, from, to) {
  const n = Math.round((to - from) / HOUR) + 1, g = {};
  for (const s of syms) {
    const cs = D.cs[s], arr = new Float64Array(n); let j = 0, last = NaN;
    while (j < cs.length && cs[j].t < from) { last = cs[j].c; j++; }
    for (let k = 0; k < n; k++) { const t = from + k * HOUR; while (j < cs.length && cs[j].t <= t) { last = cs[j].c; j++; } arr[k] = last; }
    g[s] = arr;
  }
  return { n, g };
}
export function randomTraders(rule, D, win, trades, o = {}) {
  const N = o.randomN || EXAM.randomN, fee = o.feeRate || 0, size = rule.sizePct / 100;
  const holds = trades.map((t) => Math.max(1, t.holdHours || 1));
  const score = trades.reduce((a, t) => a + size * (t.exit / t.entry - 1 - 2 * fee), 0);
  const seed = fnv1a(JSON.stringify(rule) + '|' + win.testFrom + '|' + win.testTo);
  if (!holds.length) return { n: N, seed, score: 0, percentile: null, p5: null, p50: null, p95: null };
  const { n, g } = closeGrid(D, win.markets, win.testFrom, win.testTo);
  const rnd = mulberry32(seed), out = new Float64Array(N), M = win.markets.length;
  for (let r = 0; r < N; r++) {
    let s = 0;
    for (const L0 of holds) {
      const L = Math.min(L0, n - 1), sym = win.markets[Math.floor(rnd() * M)], k = Math.floor(rnd() * (n - L));
      const a = g[sym][k], b = g[sym][k + L];
      if (a > 0 && b > 0) s += size * (b / a - 1 - 2 * fee);
    }
    out[r] = s;
  }
  let below = 0, eq = 0; for (const x of out) { if (x < score - 1e-12) below++; else if (Math.abs(x - score) <= 1e-12) eq++; }
  const sorted = Array.from(out).sort((x, y) => x - y), q = (p) => r2(sorted[Math.min(N - 1, Math.floor(p * N))] * 100);
  return { n: N, seed, score: r2(score * 100), percentile: r1(((below + eq / 2) / N) * 100), p5: q(0.05), p50: q(0.5), p95: q(0.95) };
}
function thin(curve, max) { if (curve.length <= max) return curve; const step = curve.length / max, out = []; for (let i = 0; i < max; i++) out.push(curve[Math.floor(i * step)]); out.push(curve[curve.length - 1]); return out; }

export function exam(ruleIn, candlesBySym, o = {}) {
  const t0 = Date.now();
  const rule = normalizeRule(ruleIn);
  const win = examWindow(rule, candlesBySym, o);
  if (win.error) return { pass: false, verdict: 'fail', error: win.error, summary: win.error, checks: [], rule, plain: rulePlain(rule), lib: LIB_VERSION };
  const r = { ...rule, markets: win.markets };
  const D = makeData(Object.fromEntries(win.markets.map((s) => [s, candlesBySym[s]])), HOUR);
  const bo = { feeRate: o.feeRate || 0, startEquity: START_EQUITY, reasons: false };
  const train = backtest(r, D, { ...bo, from: win.trainFrom, to: win.trainTo });
  const test = backtest(r, D, { ...bo, from: win.testFrom, to: win.testTo });
  const rnd = randomTraders(r, D, win, test.trades, o);
  const s = test.stats;
  const checks = [
    { id: 'trades', ok: s.trades >= EXAM.minTrades, text: s.trades >= EXAM.minTrades ? `${s.trades} trades on the unseen hours, enough to judge.` : `Only ${s.trades} trade${s.trades === 1 ? '' : 's'} on the unseen hours. The exam needs at least ${EXAM.minTrades} to judge.` },
    { id: 'profit', ok: s.returnPct > 0, text: s.returnPct > 0 ? `Made ${fmtPct(s.returnPct)} on hours it never saw.` : `Made ${fmtPct(s.returnPct)} on hours it never saw. It has to make money there.` },
    { id: 'hold', ok: s.returnPct > s.holdMatchedPct, text: `Holding the same markets with the same ${r1(s.exposurePct)}% of the book invested would have made ${fmtPct(s.holdMatchedPct)}` + (s.returnPct > s.holdMatchedPct ? '. The rule did better.' : '. The rule did not beat that.') + ` (Fully invested: ${fmtPct(s.holdPct)}.)` },
    { id: 'random', ok: rnd.percentile != null && rnd.percentile >= EXAM.minPercentile, text: rnd.percentile == null ? 'No trades to compare with the 1,000 random traders.' : `Beat ${r1(rnd.percentile)}% of 1,000 random traders with the same markets, trade count and holding times` + (rnd.percentile >= EXAM.minPercentile ? '.' : `. It needs ${EXAM.minPercentile}%.`) },
    { id: 'drawdown', ok: s.maxDDPct <= EXAM.maxDD, text: `Worst drop ${r2(s.maxDDPct).toFixed(2)}%` + (s.maxDDPct <= EXAM.maxDD ? `, under the ${EXAM.maxDD}% limit.` : `, over the ${EXAM.maxDD}% limit.`) },
  ];
  const pass = checks.every((c) => c.ok);
  const failed = checks.filter((c) => !c.ok).map((c) => c.id);
  const summary = pass ? `Passed: on ${win.hours - Math.round(win.hours * EXAM.trainFrac)} unseen hours it made ${fmtPct(s.returnPct)} and beat ${r1(rnd.percentile)}% of random traders.`
    : `Failed on ${failed.length} of 5 checks (${failed.join(', ')}). Paper only, nothing was risked.`;
  return {
    pass, verdict: pass ? 'pass' : 'fail', summary, checks,
    window: { from: win.from, to: win.to, hours: win.hours, trainFrom: win.trainFrom, trainTo: win.trainTo, testFrom: win.testFrom, testTo: win.testTo, markets: win.markets, missing: win.missing, lookback: win.lookback },
    train: train.stats, test: { ...s, percentile: rnd.percentile, random: { n: rnd.n, p5: rnd.p5, p50: rnd.p50, p95: rnd.p95, seed: rnd.seed, scorePct: rnd.score } },
    equity: { test: thin(test.curve, 240) },
    trades: test.trades.slice(-200).map((t) => ({ sym: t.sym, entryHour: t.entryHour, entry: t.entry, exitHour: t.exitHour, exit: t.exit, kind: t.kind, pnlPct: t.pnlPct, holdHours: t.holdHours })),
    rule, plain: rulePlain(rule), lib: LIB_VERSION, ms: Date.now() - t0,
  };
}
