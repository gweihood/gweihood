/* COPY of gweihood-engine/src/lib/backtest.js (build.py). Edit the source, not this file. */
/* gwei-lib · the book simulator shared by the live desk, the backtest and the exam.
   One call of stepHour() = one closed hourly candle for every market of the rule:
     1. open positions: stop / take inside the candle (from the candle after the entry; both touched → stop first),
        then exit conditions at the close, then max hold at the close;
     2. entries at the close, in the fixed market order, sized as sizePct of the book (cash + positions at this close),
        never more than the cash (long only, no leverage); no re-entry in the hour a market was sold.
   Fills: entry / exit / maxhold at the candle close; stop / take at their level, or at the open when the market gapped past it.
   Numbers are rounded the same way everywhere (qty and prices 8 decimals, money 4), so a stored book continues exactly. */
import { HOUR } from './markets.js?v=255cbd1594';
import { makeData, evalAll, evalAny, fmtNum, idxOf } from './rules.js?v=93171b0fc6';

export const START_EQUITY = 10000;
export const MIN_ORDER = 10;
export const r4 = (x) => Math.round(x * 1e4) / 1e4;
export const r8 = (x) => Math.round(x * 1e8) / 1e8;
const r2 = (x) => Math.round(x * 100) / 100;

export function newBook(startEquity = START_EQUITY) { return { cash: startEquity, pos: {}, last: {}, cool: {} }; }
export function stopLevel(entry, pct) { return r8(entry * (1 - pct / 100)); }
export function takeLevel(entry, pct) { return r8(entry * (1 + pct / 100)); }

// ---- template reasons (deterministic; hashed into the ledger) ----
const px = (x) => fmtNum(x, x >= 1000 ? 2 : x >= 1 ? 4 : 6);
const usd = (x) => (x < 0 ? '-$' : '$') + fmtNum(Math.abs(x), 2);
const sgnUsd = (x) => (x >= 0 ? '+' : '-') + '$' + fmtNum(Math.abs(x), 2);
const sgnPct = (x) => (x >= 0 ? '+' : '') + fmtNum(x, 2) + '%';
function shortName(e) {
  if ('value' in e) return '';
  switch (e.ind) {
    case 'close': return 'close'; case 'open': return 'open'; case 'high': return 'high'; case 'low': return 'low';
    case 'ema': return 'EMA' + e.n; case 'sma': return 'SMA' + e.n; case 'rsi': return 'RSI' + e.n;
    case 'highest': return e.n + '-hour high'; case 'lowest': return e.n + '-hour low'; case 'change': return e.n + '-hour change';
    case 'zscore': return 'z-score(' + e.n + ')'; case 'atr_pct': return 'ATR%(' + e.n + ')';
    case 'bb_upper': return 'upper band(' + e.n + ')'; case 'bb_middle': return 'band middle(' + e.n + ')'; case 'bb_lower': return 'lower band(' + e.n + ')';
  }
  return e.ind;
}
function valText(e, v, other) {
  if ('value' in e) return other && (other.ind === 'change' || other.ind === 'atr_pct') ? fmtNum(v, 2) + '%' : fmtNum(v, 2);
  if (e.ind === 'rsi' || e.ind === 'zscore') return fmtNum(v, 2);
  if (e.ind === 'change' || e.ind === 'atr_pct') return fmtNum(v, 2) + '%';
  return px(v);
}
const OPS = { '>': '>', '<': '<', '>=': '≥', '<=': '≤', crosses_above: 'crossed above', crosses_below: 'crossed below' };
export function condFact(c, r) {
  const a = shortName(c.a) + ' ' + valText(c.a, r.a, c.b);
  const b = 'value' in c.b ? valText(c.b, r.b, c.a) : shortName(c.b) + ' ' + valText(c.b, r.b, c.a);
  return `${a} ${OPS[c.op]} ${b}`;
}
function entryTemplate(rule, sym, cd, vals, value, stop, take, capped) {
  const parts = [`${sym} closed at ${px(cd.c)}: ${vals.map((r, k) => condFact(rule.entry.all[k], r)).join(', ')}.`];
  parts.push(capped ? `Bought ${usd(value)} at the close: all the cash left (the rule sizes ${fmtNum(rule.sizePct, 2)}% of the book).` : `Bought ${usd(value)} (${fmtNum(rule.sizePct, 2)}% of the book) at the close.`);
  const exits = [];
  if (stop != null) exits.push(`stop ${px(stop)}`);
  if (take != null) exits.push(`target ${px(take)}`);
  if (rule.exit.maxHold != null) exits.push(`out within ${rule.exit.maxHold}h`);
  if (exits.length) parts.push(exits.join(', ').replace(/^./, (x) => x.toUpperCase()) + '.');
  return parts.join(' ');
}
// ALPHA (the AI agent): the model's own short reason (quoted, as it answered) + the same sizing and exits as every agent
function aiEntryTemplate(rule, sym, cd, value, stop, take, capped, ai) {
  const parts = [`${sym} closed at ${px(cd.c)}. ALPHA bought: "${ai.buy[sym]}"`];
  parts.push(capped ? `Bought ${usd(value)} at the close: all the cash left.` : `Bought ${usd(value)} (${fmtNum(rule.sizePct, 2)}% of the book) at the close.`);
  const exits = [];
  if (stop != null) exits.push(`stop ${px(stop)}`);
  if (take != null) exits.push(`target ${px(take)}`);
  if (rule.exit.maxHold != null) exits.push(`out within ${rule.exit.maxHold}h`);
  if (exits.length) parts.push(exits.join(', ').replace(/^./, (x) => x.toUpperCase()) + '.');
  if (ai.ref) parts.push(`Decision ${ai.ref}.`);
  return parts.join(' ');
}
function exitTemplate(rule, sym, kind, cd, price, gap, pnl, pct, held, hit) {
  const res = `Sold for ${sgnUsd(pnl)} (${sgnPct(pct)}) after ${held}h.`;
  if (kind === 'stop') return gap ? `${sym} opened at ${px(cd.o)}, under the ${fmtNum(rule.exit.stopPct, 2)}% stop. Sold at the open. ${res}` : `${sym} touched the ${fmtNum(rule.exit.stopPct, 2)}% stop at ${px(price)}. ${res}`;
  if (kind === 'take') return gap ? `${sym} opened at ${px(cd.o)}, above the ${fmtNum(rule.exit.takePct, 2)}% target. Sold at the open. ${res}` : `${sym} reached the ${fmtNum(rule.exit.takePct, 2)}% target at ${px(price)}. ${res}`;
  if (kind === 'exit') return `${sym} closed at ${px(cd.c)}: ${condFact(hit.cond, hit.val)}. Exit rule met. ${res}`;
  if (kind === 'ai') return `${sym} closed at ${px(cd.c)}. ALPHA sold: "${hit.why}" ${res}${hit.ref ? ` Decision ${hit.ref}.` : ''}`;
  return `${sym} held ${held}h, the ${rule.exit.maxHold}h limit. Sold at the close, ${px(cd.c)}. ${res}`;
}

// ---- one hour ----
// D = makeData(...); h = candle open time (unix s). Returns { fills, eq, inv }.
export function stepHour(book, rule, D, h, o = {}) {
  const fee = o.feeRate || 0, words = o.reasons !== false, fills = [];
  const ms = rule.markets;
  // 1. exits
  for (const sym of ms) {
    const p = book.pos[sym]; if (!p) continue;
    const i = idxOf(D, sym, h); if (i == null) continue;
    const cd = D.cs[sym][i];
    let kind = null, price = 0, field = 'c', gap = false, hit = null;
    if (h > p.h) {
      if (p.stop != null && cd.l <= p.stop) { kind = 'stop'; gap = cd.o <= p.stop; price = gap ? cd.o : p.stop; field = gap ? 'o' : 'stop'; }
      else if (p.take != null && cd.h >= p.take) { kind = 'take'; gap = cd.o >= p.take; price = gap ? cd.o : p.take; field = gap ? 'o' : 'take'; }
      else {
        if (rule.exit.any.length) { const r = evalAny(D, sym, rule.exit.any, i); if (r.ok) { kind = 'exit'; hit = r; price = cd.c; } }
        if (!kind && rule.exit.maxHold != null && (h - p.h) / HOUR >= rule.exit.maxHold) { kind = 'maxhold'; price = cd.c; }
        if (!kind && o.ai && o.ai.sell && o.ai.sell[sym]) { kind = 'ai'; price = cd.c; hit = { why: o.ai.sell[sym], ref: o.ai.ref }; }
      }
    }
    if (!kind) continue;
    const proceeds = r4(p.q * price), f = r4(proceeds * fee);
    const pnl = r4(proceeds - f - p.v - p.f), pct = r4((pnl / (p.v + p.f)) * 100), held = Math.round((h - p.h) / HOUR);
    book.cash = r4(book.cash + proceeds - f);
    delete book.pos[sym]; book.cool[sym] = h;
    fills.push({ sym, side: 'sell', kind, h, price, qty: p.q, value: proceeds, fee: f, pnl, pnlPct: pct, hold: held, cash: book.cash, field, entry: p.p, entryH: p.h,
      template: words ? exitTemplate(rule, sym, kind, cd, price, gap, pnl, pct, held, hit) : '' });
  }
  // 2. book value at this close (after exits): sizes every entry of this hour
  for (const sym of ms) { const i = idxOf(D, sym, h); if (i != null) book.last[sym] = D.cs[sym][i].c; }
  let inv = 0; for (const s in book.pos) { const p = book.pos[s]; inv += p.q * (book.last[s] != null ? book.last[s] : p.p); }
  const eqNow = book.cash + inv;
  // 3. entries (none while an agent is paused: its open positions still follow their exits)
  for (const sym of (o.noEntries ? [] : o.ai ? ms.filter((x) => o.ai.buy && o.ai.buy[x]) : ms)) {
    if (book.pos[sym] || book.cool[sym] === h) continue;
    const i = idxOf(D, sym, h); if (i == null) continue;
    const r = o.ai ? { ok: true, vals: [] } : evalAll(D, sym, rule.entry.all, i); if (!r.ok) continue;
    const cd = D.cs[sym][i], price = cd.c;
    const full = eqNow * rule.sizePct / 100;
    let want = Math.min(full, book.cash / (1 + fee));
    if (want < MIN_ORDER || !(price > 0)) continue;
    const qty = Math.floor((want / price) * 1e8) / 1e8; if (!(qty > 0)) continue;
    const value = r4(qty * price), f = r4(value * fee);
    if (value + f > book.cash + 1e-9) continue;
    book.cash = r4(book.cash - value - f);
    const stop = rule.exit.stopPct != null ? stopLevel(price, rule.exit.stopPct) : null, take = rule.exit.takePct != null ? takeLevel(price, rule.exit.takePct) : null;
    book.pos[sym] = { q: qty, p: price, h, v: value, f, stop, take };
    inv += value;
    fills.push({ sym, side: 'buy', kind: 'entry', h, price, qty, value, fee: f, pnl: null, pnlPct: null, hold: null, cash: book.cash, field: 'c',
      vals: r.vals.map((x) => [x.a, x.b]), template: words ? (o.ai ? aiEntryTemplate(rule, sym, cd, value, stop, take, value < full * 0.999, o.ai) : entryTemplate(rule, sym, cd, r.vals, value, stop, take, value < full * 0.999)) : '' });
  }
  inv = 0; for (const s in book.pos) { const p = book.pos[s]; inv += p.q * (book.last[s] != null ? book.last[s] : p.p); }
  return { fills, eq: r4(book.cash + inv), inv: r4(inv) };
}

// ---- running stats (desk keeps one for the whole record and one since live) ----
export function newAcc(eq0, h0) { return { h0, eq0, hb: null, peak: eq0, mdd: 0, expSum: 0, expN: 0, closed: 0, wins: 0, losses: 0, sumPct: 0, best: null, worst: null, eq: eq0, hold: eq0 }; }
export function accHour(acc, book, eq, inv, markets) {
  if (!acc.hb) { acc.hb = {}; }
  let n = 0, sum = 0;
  for (let k = 0; k < markets.length; k++) {
    const s = markets[k], last = book.last[s];
    if (last == null) continue;
    let b = acc.hb[s]; if (b == null) { b = last; acc.hb[s] = b; }
    if (b > 0) { sum += last / b; n++; }
  }
  acc.hold = r4(n ? acc.eq0 * (sum / n) : acc.eq0);
  acc.eq = eq;
  if (eq > acc.peak) acc.peak = eq;
  const dd = acc.peak > 0 ? (1 - eq / acc.peak) * 100 : 0; if (dd > acc.mdd) acc.mdd = r4(dd);
  acc.expSum = r4(acc.expSum + (eq > 0 ? inv / eq : 0)); acc.expN++;
}
export function accFill(acc, f) {
  if (f.side !== 'sell') return;
  acc.closed++; if (f.pnl > 0) acc.wins++; else acc.losses++;
  acc.sumPct = r4(acc.sumPct + f.pnlPct);
  if (acc.best == null || f.pnlPct > acc.best) acc.best = f.pnlPct;
  if (acc.worst == null || f.pnlPct < acc.worst) acc.worst = f.pnlPct;
}
export function accStats(acc, openCount = 0) {
  const ret = (acc.eq / acc.eq0 - 1) * 100, hold = (acc.hold / acc.eq0 - 1) * 100, exposure = acc.expN ? (acc.expSum / acc.expN) * 100 : 0;
  return {
    returnPct: r2(ret), holdPct: r2(hold), vsHoldPts: r2(ret - hold), holdMatchedPct: r2(hold * exposure / 100), maxDDPct: r2(acc.mdd),
    winRate: acc.closed ? r2((acc.wins / acc.closed) * 100) : null, trades: acc.closed + openCount, closed: acc.closed, open: openCount,
    wins: acc.wins, losses: acc.losses, exposurePct: r2(exposure), avgTradePct: acc.closed ? r2(acc.sumPct / acc.closed) : null,
    bestPct: acc.best == null ? null : r2(acc.best), worstPct: acc.worst == null ? null : r2(acc.worst), hours: acc.expN,
  };
}

// ---- backtest over [from, to] (candle open times, inclusive) ----
export function backtest(rule, data, o = {}) {
  const D = data && data.idx ? data : makeData(data, o.step || HOUR);
  const book = newBook(o.startEquity || START_EQUITY), acc = newAcc(o.startEquity || START_EQUITY, o.from);
  const fills = [], curve = [], trades = [];
  const openT = {};
  for (let h = o.from; h <= o.to; h += HOUR) {
    const r = stepHour(book, rule, D, h, o);
    for (const f of r.fills) {
      fills.push(f); accFill(acc, f);
      if (f.side === 'buy') openT[f.sym] = { sym: f.sym, entryHour: f.h, entry: f.price, value: f.value };
      else { const t = openT[f.sym]; delete openT[f.sym]; trades.push({ ...t, exitHour: f.h, exit: f.price, kind: f.kind, pnl: f.pnl, pnlPct: f.pnlPct, holdHours: f.hold }); }
    }
    accHour(acc, book, r.eq, r.inv, rule.markets);
    curve.push([h, r.eq, acc.hold]);
  }
  // positions still open at the end are marked at the last close (not sold)
  for (const t of Object.values(openT)) {
    const last = book.last[t.sym] != null ? book.last[t.sym] : t.entry, p = book.pos[t.sym];
    trades.push({ ...t, exitHour: null, exit: last, kind: 'open', pnl: r4(p.q * last - p.v - p.f), pnlPct: r4(((p.q * last - p.v - p.f) / (p.v + p.f)) * 100), holdHours: Math.round((o.to - t.entryHour) / HOUR) });
  }
  return { book, fills, trades, curve, stats: accStats(acc, Object.keys(book.pos).length), acc };
}
