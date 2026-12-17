/* COPY of gweihood-engine/src/lib/rules.js (build.py). Edit the source, not this file. */
/* gwei-lib · the rule grammar (fixed), validation, plain words, and the evaluator.
   RULE = { v: 1, markets: [sym...], entry: { all: [COND 1-4] }, exit: { stopPct?, takePct?, maxHold?, any?: [COND 0-3] }, sizePct }
   COND = { a: EXPR, op: '>'|'<'|'>='|'<='|'crosses_above'|'crosses_below', b: EXPR }
   EXPR = { ind: 'close'|'open'|'high'|'low' } | { ind: 'ema'|'sma'|'rsi'|'highest'|'lowest'|'change'|'zscore'|'atr_pct', n }
        | { ind: 'bb_upper'|'bb_middle'|'bb_lower', n, k } | { value: number }
   Strings are accepted on input too ("rsi(14) < 30", "close crosses above ema(20)") and normalised to the JSON form. */
import { MARKETS, MARKET_BY_SYM, SYMS } from './markets.js?v=255cbd1594';
import { ANCHOR_BLOCK, recLookback, ema, sma, rsi, highest, lowest, change, zscore, bollinger, atrPct } from './indicators.js?v=f166ded399';

export const OPS = ['>', '<', '>=', '<=', 'crosses_above', 'crosses_below'];
const PRICE = ['close', 'open', 'high', 'low'];
const NRANGE = { ema: [2, 200], sma: [2, 200], rsi: [2, 200], highest: [2, 200], lowest: [2, 200], change: [1, 200], zscore: [5, 200], atr_pct: [2, 200], bb_upper: [5, 200], bb_middle: [5, 200], bb_lower: [5, 200] };
const NDEF = { ema: 20, sma: 20, rsi: 14, highest: 20, lowest: 20, change: 24, zscore: 20, atr_pct: 14, bb_upper: 20, bb_middle: 20, bb_lower: 20 };
export const INDICATORS = [...PRICE, ...Object.keys(NRANGE)];
export const LIMITS = { conds: 4, exitConds: 3, stop: [0.5, 50], take: [0.5, 200], maxHold: [1, 720], size: [1, 100] };

class RuleError extends Error {}
const fail = (m) => { throw new RuleError(m); };
const isNum = (x) => typeof x === 'number' && isFinite(x);
const clampInt = (x, lo, hi, what) => { const n = Number(x); if (!isFinite(n) || Math.round(n) !== n) fail(`${what} must be a whole number.`); if (n < lo || n > hi) fail(`${what} must be between ${lo} and ${hi}.`); return n; };

// ---- string form ----
function parseExprStr(s) {
  s = s.trim().toLowerCase().replace(/\s+/g, '');
  if (/^-?\d+(\.\d+)?%?$/.test(s)) return { value: Number(s.replace('%', '')) };
  const m = s.match(/^([a-z_]+)(?:\(([^)]*)\))?$/);
  if (!m) fail(`I can't read "${s}".`);
  const alias = { price: 'close', bbupper: 'bb_upper', bbmiddle: 'bb_middle', bblower: 'bb_lower', bb_mid: 'bb_middle', upper_band: 'bb_upper', lower_band: 'bb_lower', atr: 'atr_pct', atrpct: 'atr_pct', high_n: 'highest', low_n: 'lowest', roc: 'change', z: 'zscore' };
  let ind = alias[m[1]] || m[1];
  const args = m[2] ? m[2].split(',').filter(Boolean).map(Number) : [];
  if (ind === 'high' && args.length) ind = 'highest';
  if (ind === 'low' && args.length) ind = 'lowest';
  const e = { ind };
  if (args.length) e.n = args[0];
  if (args.length > 1) e.k = args[1];
  return e;
}
export function parseCond(str) {
  const s = String(str).trim().replace(/crosses\s+above/i, ' crosses_above ').replace(/crosses\s+below/i, ' crosses_below ');
  const m = s.match(/^(.+?)\s*(crosses_above|crosses_below|>=|<=|>|<)\s*(.+)$/i);
  if (!m) fail(`I can't read the condition "${str}".`);
  return { a: parseExprStr(m[1]), op: m[2].toLowerCase(), b: parseExprStr(m[3]) };
}

// ---- normalisation ----
function normExpr(e) {
  if (typeof e === 'number') return { value: e };
  if (typeof e === 'string') return normExpr(parseExprStr(e));
  if (!e || typeof e !== 'object') fail('A condition side is missing.');
  if ('value' in e) { if (!isNum(Number(e.value))) fail('A value must be a number.'); return { value: Number(e.value) }; }
  const ind = String(e.ind || e.indicator || '').toLowerCase();
  if (PRICE.includes(ind)) return { ind };
  if (!NRANGE[ind]) fail(`Unknown indicator "${ind}". Use: ${INDICATORS.join(', ')}.`);
  const [lo, hi] = NRANGE[ind];
  const out = { ind, n: clampInt(e.n == null ? NDEF[ind] : e.n, lo, hi, `${ind} length`) };
  if (ind.startsWith('bb_')) { const k = e.k == null ? 2 : Number(e.k); if (!isNum(k) || k < 0.5 || k > 4) fail('Bollinger width k must be between 0.5 and 4.'); out.k = k; }
  return out;
}
function normCond(c) {
  if (typeof c === 'string') c = parseCond(c);
  if (!c || typeof c !== 'object') fail('A condition is missing.');
  const op = String(c.op || '').toLowerCase().replace(/\s+/g, '_');
  if (!OPS.includes(op)) fail(`Unknown comparison "${c.op}". Use: ${OPS.join(' ')}.`);
  const a = normExpr(c.a), b = normExpr(c.b);
  if ('value' in a && 'value' in b) fail('A condition must compare at least one indicator.');
  if ('value' in a) return { a: b, op: { '>': '<', '<': '>', '>=': '<=', '<=': '>=', crosses_above: 'crosses_below', crosses_below: 'crosses_above' }[op], b: a };
  return { a, op, b };
}
function normMarkets(m) {
  if (m == null || m === 'all' || (Array.isArray(m) && m.length === 1 && /^all$/i.test(m[0]))) return SYMS.slice();
  let list = Array.isArray(m) ? m : String(m).split(/[\s,]+/);
  const want = new Set();
  for (const x of list) {
    const s = String(x).trim().toUpperCase().replace(/^\$/, '').replace(/-?PERP$|\/USD.*$/, '');
    if (!s) continue;
    if (s === 'ALL') SYMS.forEach((y) => want.add(y));
    else if (s === 'CRYPTO') MARKETS.filter((y) => y.kind === 'crypto').forEach((y) => want.add(y.sym));
    else if (s === 'STOCKS' || s === 'STOCK') MARKETS.filter((y) => y.kind === 'stock').forEach((y) => want.add(y.sym));
    else if (MARKET_BY_SYM[s]) want.add(s);
    else fail(`"${x}" is not one of the 32 markets.`);
  }
  if (!want.size) fail('Pick at least one market.');
  return SYMS.filter((s) => want.has(s));      // canonical order
}
export function normalizeRule(r) {
  if (!r || typeof r !== 'object') fail('The rule must be an object.');
  const entryIn = r.entry && (r.entry.all || r.entry.conditions || (Array.isArray(r.entry) ? r.entry : null));
  if (!Array.isArray(entryIn) || !entryIn.length) fail('The rule needs at least one entry condition.');
  if (entryIn.length > LIMITS.conds) fail(`At most ${LIMITS.conds} entry conditions.`);
  const ex = r.exit || {};
  const exitIn = ex.any || ex.conditions || [];
  if (!Array.isArray(exitIn) || exitIn.length > LIMITS.exitConds) fail(`At most ${LIMITS.exitConds} exit conditions.`);
  const optNum = (x, [lo, hi], what, int) => {
    if (x == null || x === '' || x === 0 || x === false) return null;
    const n = Number(x); if (!isFinite(n)) fail(`${what} must be a number.`);
    if (int && Math.round(n) !== n) fail(`${what} must be a whole number of hours.`);
    if (n < lo || n > hi) fail(`${what} must be between ${lo} and ${hi}.`);
    return n;
  };
  const exit = { stopPct: optNum(ex.stopPct, LIMITS.stop, 'Stop %'), takePct: optNum(ex.takePct, LIMITS.take, 'Take %'), maxHold: optNum(ex.maxHold, LIMITS.maxHold, 'Max hold', true), any: exitIn.map(normCond) };
  if (exit.stopPct == null && exit.takePct == null && exit.maxHold == null && !exit.any.length) fail('The rule needs a way out: a stop, a target, a max hold or an exit condition.');
  const size = r.sizePct == null ? 10 : Number(r.sizePct);
  if (!isFinite(size) || size < LIMITS.size[0] || size > LIMITS.size[1]) fail('Size must be 1 to 100 % of the book.');
  return { v: 1, markets: normMarkets(r.markets), entry: { all: entryIn.map(normCond) }, exit, sizePct: Math.round(size * 100) / 100 };
}
export function validateRule(r) {
  try { return { ok: true, rule: normalizeRule(r) }; }
  catch (e) { if (e instanceof RuleError) return { ok: false, error: e.message }; throw e; }
}

// ---- look-back: candles needed before the first decision ----
export function exprLookback(e) {
  if (!e || 'value' in e || PRICE.includes(e.ind)) return 1;
  if (e.ind === 'ema' || e.ind === 'rsi' || e.ind === 'atr_pct') return recLookback(e.ind === 'atr_pct' ? 'atr' : e.ind, e.n) + ANCHOR_BLOCK + 1;
  return e.n + 2;
}
export function ruleLookback(rule) {
  let m = 2;
  for (const c of [...rule.entry.all, ...rule.exit.any]) m = Math.max(m, exprLookback(c.a), exprLookback(c.b));
  return m;
}

// ---- words ----
// deterministic number text (no Intl): thousands separators, up to `dp` decimals, trailing zeros dropped
export function fmtNum(x, dp) {
  if (x == null || !isFinite(x)) return String(x);
  if (dp == null) dp = Math.abs(x) >= 1000 ? 2 : Math.abs(x) >= 1 ? 4 : 6;
  const neg = x < 0, f = Math.pow(10, dp), r = Math.round(Math.abs(x) * f) / f;
  let [i, d] = String(r.toFixed(dp)).split('.');
  i = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  d = (d || '').replace(/0+$/, '');
  return (neg && r !== 0 ? '-' : '') + i + (d ? '.' + d : '');
}
const fmtN = (x) => fmtNum(x);
export function exprKey(e) { return 'value' in e ? 'v:' + e.value : e.ind + (e.n != null ? ':' + e.n : '') + (e.k != null ? ':' + e.k : ''); }
export function exprStr(e) { return 'value' in e ? String(e.value) : e.n == null ? e.ind : `${e.ind}(${e.n}${e.k != null ? ',' + e.k : ''})`; }
export function condStr(c) { return `${exprStr(c.a)} ${c.op.replace('_', ' ')} ${exprStr(c.b)}`; }
const PCT_IND = new Set(['change', 'atr_pct']);
export function exprWords(e, other) {
  if ('value' in e) return other && PCT_IND.has(other.ind) ? `${e.value}%` : fmtN(e.value);
  switch (e.ind) {
    case 'close': return 'the close'; case 'open': return 'the open'; case 'high': return "the hour's high"; case 'low': return "the hour's low";
    case 'ema': return `the ${e.n}-hour EMA`; case 'sma': return `the ${e.n}-hour average`; case 'rsi': return `RSI(${e.n})`;
    case 'highest': return `the highest high of the previous ${e.n} hours`; case 'lowest': return `the lowest low of the previous ${e.n} hours`;
    case 'change': return `the ${e.n}-hour change`; case 'zscore': return `the ${e.n}-hour z-score`; case 'atr_pct': return `ATR(${e.n}) as % of price`;
    case 'bb_upper': return `the upper Bollinger band (${e.n}h, ${e.k}σ)`; case 'bb_middle': return `the Bollinger middle (${e.n}h average)`; case 'bb_lower': return `the lower Bollinger band (${e.n}h, ${e.k}σ)`;
  }
  return exprStr(e);
}
const OPW = { '>': 'is above', '<': 'is below', '>=': 'is at or above', '<=': 'is at or below', crosses_above: 'crosses above', crosses_below: 'crosses below' };
export function condWords(c) { return `${exprWords(c.a, c.b)} ${OPW[c.op]} ${exprWords(c.b, c.a)}`; }
export function marketsWords(ms) {
  if (ms.length === SYMS.length) return 'all 32 markets (8 crypto, 24 stocks)';
  const crypto = MARKETS.filter((m) => m.kind === 'crypto').map((m) => m.sym), stocks = MARKETS.filter((m) => m.kind === 'stock').map((m) => m.sym);
  if (ms.length === crypto.length && crypto.every((s) => ms.includes(s))) return 'the 8 crypto markets';
  if (ms.length === stocks.length && stocks.every((s) => ms.includes(s))) return 'the 24 stock markets';
  return ms.join(', ');
}
export function rulePlain(rule) {
  const entry = rule.entry.all.map((c) => cap(condWords(c)) + '.');
  const exit = [];
  if (rule.exit.stopPct != null) exit.push(`Stop loss ${rule.exit.stopPct}% under the entry price.`);
  if (rule.exit.takePct != null) exit.push(`Take profit ${rule.exit.takePct}% over the entry price.`);
  for (const c of rule.exit.any) exit.push(`Sell at a close when ${condWords(c)}.`);
  if (rule.exit.maxHold != null) exit.push(`Sell after ${rule.exit.maxHold} hours at the latest.`);
  const summary = `Buy at an hourly close when ${rule.entry.all.map(condWords).join(' and ')}; ` +
    (exit.length ? exit.map((x) => x.replace(/\.$/, '').replace(/^./, (ch) => ch.toLowerCase())).join('; ') : '') + '.';
  return { summary: cap(summary), entry, exit, markets: marketsWords(rule.markets), size: `${rule.sizePct}% of the book per position, long only, no leverage.` };
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---- evaluator ----
function computeExpr(cs, e, step) {
  if ('value' in e) return null;
  switch (e.ind) {
    case 'close': return cs.map((x) => x.c); case 'open': return cs.map((x) => x.o); case 'high': return cs.map((x) => x.h); case 'low': return cs.map((x) => x.l);
    case 'ema': return ema(cs, e.n, step); case 'sma': return sma(cs, e.n); case 'rsi': return rsi(cs, e.n, step);
    case 'highest': return highest(cs, e.n); case 'lowest': return lowest(cs, e.n); case 'change': return change(cs, e.n);
    case 'zscore': return zscore(cs, e.n); case 'atr_pct': return atrPct(cs, e.n, step);
    case 'bb_upper': return bollinger(cs, e.n, e.k).upper; case 'bb_middle': return sma(cs, e.n); case 'bb_lower': return bollinger(cs, e.n, e.k).lower;
  }
  throw new Error('unknown indicator ' + e.ind);
}
// market data holder: candles per sym + index by time + memoised indicator series (shared by every rule using it)
export function makeData(candlesBySym, step = 3600) {
  const D = { step, cs: {}, idx: {}, memo: {}, ser: new Map() };
  for (const [sym, cs] of Object.entries(candlesBySym || {})) {
    if (!cs || !cs.length) continue;
    D.cs[sym] = cs;
    const m = new Map(); for (let i = 0; i < cs.length; i++) m.set(cs[i].t, i);
    D.idx[sym] = m;
  }
  return D;
}
// index of the candle that opened at t (fast path for gap-free arrays), or undefined
export function idxOf(D, sym, t) {
  const cs = D.cs[sym]; if (!cs) return undefined;
  const k = (t - cs[0].t) / D.step;
  if (k >= 0 && k < cs.length && cs[k].t === t) return k;
  return D.idx[sym].get(t);
}
export function seriesOf(D, sym, e) {
  if ('value' in e) return null;
  let bySym = D.ser.get(e);
  if (!bySym) { bySym = {}; D.ser.set(e, bySym); }
  let s = bySym[sym];
  if (!s) {
    const key = sym + '|' + exprKey(e);
    s = D.memo[key];
    if (!s) { s = computeExpr(D.cs[sym], e, D.step); D.memo[key] = s; }
    bySym[sym] = s;
  }
  return s;
}
const valAt = (D, sym, e, i) => ('value' in e ? e.value : seriesOf(D, sym, e)[i]);
// evaluates one condition at candle i → { ok, a, b }
const FALSE = { ok: false, a: NaN, b: NaN };
export function evalCond(D, sym, c, i) {
  const a = valAt(D, sym, c.a, i);
  if (!(a === a)) return FALSE;
  const b = valAt(D, sym, c.b, i);
  if (!(a === a) || !(b === b) || a == null || b == null) return { ok: false, a, b };
  let ok;
  switch (c.op) {
    case '>': ok = a > b; break; case '<': ok = a < b; break; case '>=': ok = a >= b; break; case '<=': ok = a <= b; break;
    case 'crosses_above': case 'crosses_below': {
      if (i < 1) { ok = false; break; }
      const pa = valAt(D, sym, c.a, i - 1), pb = valAt(D, sym, c.b, i - 1);
      if (!(pa === pa) || !(pb === pb)) { ok = false; break; }
      ok = c.op === 'crosses_above' ? a > b && pa <= pb : a < b && pa >= pb;
      break;
    }
  }
  return { ok, a, b };
}
const NO = { ok: false, vals: null };
export function evalAll(D, sym, conds, i) {      // all true → { ok, vals } (values are collected only when every condition holds)
  for (let k = 0; k < conds.length; k++) if (!evalCond(D, sym, conds[k], i).ok) return NO;
  return { ok: true, vals: conds.map((c) => evalCond(D, sym, c, i)) };
}
export function evalAny(D, sym, conds, i) {      // first true → { ok, cond, val }
  for (const c of conds) { const r = evalCond(D, sym, c, i); if (r.ok) return { ok: true, cond: c, val: r }; }
  return { ok: false };
}
