/* COPY of gweihood-engine/src/lib/indicators.js (build.py). Edit the source, not this file. */
/* gwei-lib · indicators. Pure functions over candles [{t (unix s), o, h, l, c, v}], sorted by t, one per `step` seconds.
   Every value is a pure function of the candles up to that candle, so it never depends on where an array starts:
   - window indicators (sma, stdev, bollinger, zscore, highest, lowest, change) read exactly the last n candles;
   - recursive ones (ema, rsi, atr) restart from a FIXED anchor: for the candle at absolute index H = t/step the anchor is
     A = floor((H - L) / ANCHOR_BLOCK) * ANCHOR_BLOCK with a look-back L = 3n. The recursion runs from the first candle at or
     after A. If the data does not reach back to A, the value is NaN (unknown) instead of a different number.
   Missing values are NaN. Arrays returned are plain Arrays of numbers aligned with the input. */
export const ANCHOR_BLOCK = 24;
export const recLookback = (kind, n) => (kind === 'rsi' ? 3 * n + 1 : 3 * n);

function firstAtOrAfter(cs, t) {
  let lo = 0, hi = cs.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (cs[mid].t < t) lo = mid + 1; else hi = mid; }
  return lo;
}
// runs `rec(s, e, out, from)` once per anchor block: recursion over candles s..e (inclusive), writing out[j] for j >= from
function anchored(cs, L, step, rec) {
  const N = cs.length, out = new Array(N).fill(NaN);
  let i = 0;
  while (i < N) {
    const H = Math.round(cs[i].t / step);
    const A = Math.floor((H - L) / ANCHOR_BLOCK) * ANCHOR_BLOCK;
    const blockEnd = (A + L + ANCHOR_BLOCK) * step;        // candles with t < blockEnd share anchor A
    let e = i; while (e + 1 < N && cs[e + 1].t < blockEnd) e++;
    if (cs[0].t <= A * step) rec(firstAtOrAfter(cs, A * step), e, out, i);
    i = e + 1;
  }
  return out;
}
const pick = (src) => (src === 'o' ? (x) => x.o : src === 'h' ? (x) => x.h : src === 'l' ? (x) => x.l : (x) => x.c);

export function ema(cs, n, step = 3600, src = 'c') {
  const g = pick(src), a = 2 / (n + 1);
  return anchored(cs, recLookback('ema', n), step, (s, e, out, from) => {
    if (e - s + 1 < n) return;
    let sum = 0; for (let j = s; j < s + n; j++) sum += g(cs[j]);
    let v = sum / n;
    if (s + n - 1 >= from) out[s + n - 1] = v;
    for (let j = s + n; j <= e; j++) { v = a * g(cs[j]) + (1 - a) * v; if (j >= from) out[j] = v; }
  });
}
export function rsi(cs, n = 14, step = 3600) {
  return anchored(cs, recLookback('rsi', n), step, (s, e, out, from) => {
    if (e - s < n) return;
    let ag = 0, al = 0;
    for (let j = s + 1; j <= s + n; j++) { const d = cs[j].c - cs[j - 1].c; if (d > 0) ag += d; else al -= d; }
    ag /= n; al /= n;
    const val = () => (al === 0 ? (ag === 0 ? 50 : 100) : 100 - 100 / (1 + ag / al));
    if (s + n >= from) out[s + n] = val();
    for (let j = s + n + 1; j <= e; j++) {
      const d = cs[j].c - cs[j - 1].c;
      ag = (ag * (n - 1) + (d > 0 ? d : 0)) / n; al = (al * (n - 1) + (d < 0 ? -d : 0)) / n;
      if (j >= from) out[j] = val();
    }
  });
}
export function atr(cs, n = 14, step = 3600) {
  const tr = (j, s) => (j === s ? cs[j].h - cs[j].l : Math.max(cs[j].h - cs[j].l, Math.abs(cs[j].h - cs[j - 1].c), Math.abs(cs[j].l - cs[j - 1].c)));
  return anchored(cs, recLookback('atr', n), step, (s, e, out, from) => {
    if (e - s + 1 < n) return;
    let v = 0; for (let j = s; j < s + n; j++) v += tr(j, s);
    v /= n;
    if (s + n - 1 >= from) out[s + n - 1] = v;
    for (let j = s + n; j <= e; j++) { v = (v * (n - 1) + tr(j, s)) / n; if (j >= from) out[j] = v; }
  });
}
export function atrPct(cs, n = 14, step = 3600) { const a = atr(cs, n, step); return a.map((x, i) => (isNaN(x) ? NaN : (x / cs[i].c) * 100)); }

export function sma(cs, n, src = 'c') {
  const g = pick(src), out = new Array(cs.length).fill(NaN);
  for (let i = n - 1; i < cs.length; i++) { let s = 0; for (let j = i - n + 1; j <= i; j++) s += g(cs[j]); out[i] = s / n; }
  return out;
}
export function stdev(cs, n, src = 'c') {     // population standard deviation of the last n values
  const g = pick(src), out = new Array(cs.length).fill(NaN);
  for (let i = n - 1; i < cs.length; i++) {
    let s = 0; for (let j = i - n + 1; j <= i; j++) s += g(cs[j]);
    const m = s / n; let q = 0; for (let j = i - n + 1; j <= i; j++) { const d = g(cs[j]) - m; q += d * d; }
    out[i] = Math.sqrt(q / n);
  }
  return out;
}
export function bollinger(cs, n = 20, k = 2) {
  const m = sma(cs, n), sd = stdev(cs, n);
  return { upper: m.map((x, i) => x + k * sd[i]), middle: m, lower: m.map((x, i) => x - k * sd[i]) };
}
export function zscore(cs, n = 20) {
  const m = sma(cs, n), sd = stdev(cs, n);
  return cs.map((x, i) => (isNaN(m[i]) ? NaN : sd[i] === 0 ? 0 : (x.c - m[i]) / sd[i]));
}
export function highest(cs, n) {    // highest high of the n candles BEFORE this one
  const out = new Array(cs.length).fill(NaN);
  for (let i = n; i < cs.length; i++) { let v = -Infinity; for (let j = i - n; j < i; j++) if (cs[j].h > v) v = cs[j].h; out[i] = v; }
  return out;
}
export function lowest(cs, n) {     // lowest low of the n candles BEFORE this one
  const out = new Array(cs.length).fill(NaN);
  for (let i = n; i < cs.length; i++) { let v = Infinity; for (let j = i - n; j < i; j++) if (cs[j].l < v) v = cs[j].l; out[i] = v; }
  return out;
}
export function change(cs, n) {     // % change of the close over n candles
  const out = new Array(cs.length).fill(NaN);
  for (let i = n; i < cs.length; i++) out[i] = (cs[i].c / cs[i - n].c - 1) * 100;
  return out;
}
