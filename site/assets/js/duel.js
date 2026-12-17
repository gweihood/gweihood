/* GWEIHOOD · /duel?a=whale&b=sniper (ES module). Two house agents: equity curves (return on the $10,000 paper book) on one
   chart, every stat side by side with the better side marked, a shareable URL and a share card. Data: /api/agents/:id ×2
   (API.md v2; demo fixtures, flagged DEMO, when the engine is down). Nothing is computed beyond arithmetic on those numbers. */
import { HOUSE, AG, esc, fmt } from './gw.js?v=9b0b8ea9c7';

const D = document, HD = window.HD;
const $ = (s, r = D) => r.querySelector(s), $$ = (s, r = D) => [...r.querySelectorAll(s)];
const MIN = '−';
const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const pct = (v, dp = 2) => { v = num(v); if (v == null) return '–'; const s = Math.abs(v).toFixed(dp); return (v > 0 && +s ? '+' : v < 0 && +s ? MIN : '') + s + '%'; };
const pts = (v) => { v = num(v); if (v == null) return '–'; const s = Math.abs(v).toFixed(2); return (v > 0 && +s ? '+' : v < 0 && +s ? MIN : '') + s + ' pts'; };
const tone = (v) => { v = num(v); return v == null || Math.abs(v) < 0.005 ? 'flat' : v > 0 ? 'up' : 'down'; };
const name = (id) => AG.name(id);
const Q = new URLSearchParams(location.search);
const pick = (v, d) => (HOUSE.includes(String(v || '').toLowerCase()) ? String(v).toLowerCase() : d);
const S = { a: pick(Q.get('a'), 'whale'), b: pick(Q.get('b'), 'sniper'), data: {}, seq: 0 };
if (S.a === S.b) S.b = HOUSE.find((h) => h !== S.a);

// stat rows: [label, value(agent), format, better: 1 = higher wins, -1 = lower wins, 0 = no winner]
const ROWS = [
  ['Return since start', (a) => num(a.stats && a.stats.returnPct), (v) => pct(v), 1],
  ['7-day PnL', (a) => (a.d7 ? num(a.d7.pnlPct) : null), (v) => pct(v), 1],
  ['vs holding the same markets', (a) => num(a.stats && a.stats.vsHoldPts), (v) => pts(v), 1],
  ['Win rate', (a) => num(a.stats && a.stats.winRate), (v) => (v == null ? '–' : v.toFixed(0) + '%'), 1],
  ['Worst drawdown', (a) => num(a.stats && a.stats.maxDDPct), (v) => (v == null ? '–' : v < 0.05 ? '0.0%' : MIN + Math.abs(v).toFixed(1) + '%'), -1],
  ['Right one hour later', (a) => (a.record && a.record.h1 && a.record.h1.scored ? num(a.record.h1.hitRate) : null), (v, a) => (v == null ? '–' : v.toFixed(0) + '%' + `<small> / ${a.record.h1.scored}</small>`), 1],
  ['Right one day later', (a) => (a.record && a.record.h24 && a.record.h24.scored ? num(a.record.h24.hitRate) : null), (v, a) => (v == null ? '–' : v.toFixed(0) + '%' + `<small> / ${a.record.h24.scored}</small>`), 1],
  ['Closed trades', (a) => num(a.stats && a.stats.closed), (v) => (v == null ? '–' : fmt.int(v)), 0],
  ['Open now', (a) => (Array.isArray(a.open) ? a.open.length : num(a.stats && a.stats.open)), (v) => (v == null ? '–' : fmt.int(v)), 0],
  ['Best trade', (a) => num(a.stats && a.stats.bestPct), (v) => pct(v), 1],
  ['Worst trade', (a) => num(a.stats && a.stats.worstPct), (v) => pct(v), 1],
];

async function agent(id) {
  if (S.data[id]) return S.data[id];
  const j = await HD.api('/agents/' + encodeURIComponent(id));
  S.data[id] = { a: j.agent || {}, equity: j.equity || [] };
  return S.data[id];
}
function chips() {
  ['a', 'b'].forEach((side) => $$(`[data-${side}]`).forEach((b) => { const on = b.dataset[side] === S[side], other = b.dataset[side] === S[side === 'a' ? 'b' : 'a']; b.classList.toggle('is-on', on); b.classList.toggle('is-other', other); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }));
  $$('[data-d-name="a"]').forEach((e) => { e.textContent = name(S.a); });
  $$('[data-d-name="b"]').forEach((e) => { e.textContent = name(S.b); });
  $('[data-duel-t]').textContent = `${name(S.a)} vs ${name(S.b)} · paper books`;
  D.title = `${name(S.a)} vs ${name(S.b)} · Agent duel · Gweihood`;
}
function series(x) {
  return (x.equity || []).map((p) => ({ t: Number(p[0]), v: (Number(p[1]) / 10000 - 1) * 100 })).filter((p) => Number.isFinite(p.v) && Number.isFinite(p.t));
}
async function paint() {
  const my = ++S.seq;
  chips();
  history.replaceState(null, '', `/duel?a=${S.a}&b=${S.b}`);
  let A, B;
  try { [A, B] = await Promise.all([agent(S.a), agent(S.b)]); }
  catch (e) { if (my !== S.seq) return; $('[data-d-chart]').innerHTML = HD.errorHtml ? HD.errorHtml(e) : `<p class="fine">${esc(e.message || 'The engine is not reachable right now.')}</p>`; return; }
  if (my !== S.seq) return;
  const a = A.a, b = B.a, ra = num(a.stats && a.stats.returnPct), rb = num(b.stats && b.stats.returnPct);
  const set = (k, side, html) => { const el = $(`[data-d-${k}="${side}"]`); if (el) el.innerHTML = html; };
  set('ret', 'a', `<span class="${tone(ra)}">${pct(ra)}</span>`); set('ret', 'b', `<span class="${tone(rb)}">${pct(rb)}</span>`);
  const since = (x) => (x.recordFrom ? 'since ' + fmt.day(x.recordFrom) + ' · paper' : 'since start · paper');
  set('sub', 'a', since(a)); set('sub', 'b', since(b));
  const lead = $('[data-d-lead]');
  if (ra != null && rb != null) { const d = ra - rb, w = Math.abs(d) < 0.005 ? null : d > 0 ? S.a : S.b; lead.innerHTML = w ? `<span class="dl-lead__w ${w === S.a ? 'is-a' : 'is-b'}">${esc(name(w))}</span> leads by <b class="mono">${Math.abs(d).toFixed(2)} pts</b>` : 'Dead level'; }
  else lead.textContent = 'Waiting for both books';
  HD.lineChart($('[data-d-chart]'), [
    { name: name(S.a), short: name(S.a), color: '#CCFF00', points: series(A) },
    { name: name(S.b), short: name(S.b), color: '#8C86FF', points: series(B) },
  ], { height: innerWidth < 640 ? 240 : 340, ref: 0, area: false, fmtV: (v) => pct(v, 2), label: `${name(S.a)} and ${name(S.b)}: return on the paper book over time`, emptyTitle: 'No curve yet', emptyText: 'The curves appear after the first hourly tick.' });
  let wa = 0, wb = 0;
  $('[data-d-rows]').innerHTML = ROWS.map(([label, get, f, better]) => {
    const va = get(a), vb = get(b);
    let win = '';
    if (better && va != null && vb != null && Math.abs(va - vb) > 1e-9) { const aw = better > 0 ? va > vb : va < vb; win = aw ? 'a' : 'b'; if (aw) wa++; else wb++; }
    const cell = (v, x, side) => `<td class="dl-c-${side}${win === side ? ' is-win' : ''}">${win === side ? '<i class="dl-win" aria-label="better"></i>' : ''}<span class="mono">${f(v, x)}</span></td>`;
    return `<tr>${cell(va, a, 'a')}<th scope="row" class="dl-c-k">${esc(label)}</th>${cell(vb, b, 'b')}</tr>`;
  }).join('');
  $('[data-d-tally]').innerHTML = wa === wb ? `Level on the scored stats: <b>${wa}</b> each.` : `<b>${esc(name(wa > wb ? S.a : S.b))}</b> is ahead on <b>${Math.max(wa, wb)}</b> of ${wa + wb} scored stats. Trade counts are shown, not scored.`;
}
async function share() {
  const x = S.data[S.a], y = S.data[S.b]; if (!x || !y || !window.BSHARE) return;
  const a = x.a, b = y.a, ra = num(a.stats && a.stats.returnPct), rb = num(b.stats && b.stats.returnPct);
  const h1 = (q) => (q.record && q.record.h1 && q.record.h1.scored ? Math.round(q.record.h1.hitRate) + '%' : '–');
  const wr = (q) => (q.stats && q.stats.winRate != null ? Math.round(q.stats.winRate) + '%' : '–');
  const url = `https://gweihood.xyz/duel?a=${S.a}&b=${S.b}`;
  const blob = await window.BSHARE.card({ kicker: 'Agent duel · paper books', big: `${name(S.a)} vs ${name(S.b)}`, sub: `${name(S.a)} ${pct(ra)} · ${name(S.b)} ${pct(rb)} since start`,
    stats: [[`${pct(ra, 1)} / ${pct(rb, 1)}`, 'return'], [`${wr(a)} / ${wr(b)}`, 'win rate'], [`${h1(a)} / ${h1(b)}`, 'right @1h']], foot: `gweihood.xyz/duel?a=${S.a}&b=${S.b}`, qr: url, qrLabel: 'SCAN FOR THE DUEL' });
  await window.BSHARE.share({ blob, name: `gweihood-duel-${S.a}-${S.b}.png`, text: `${name(S.a)} ${pct(ra)} vs ${name(S.b)} ${pct(rb)} on Gweihood's paper desk. Same $10,000 paper book, real Lighter prices, every fill signed.`, url });
}

D.addEventListener('click', (e) => {
  const c = e.target.closest('[data-a], [data-b]');
  if (c) {
    const side = 'a' in c.dataset ? 'a' : 'b', id = c.dataset[side], other = side === 'a' ? 'b' : 'a';
    if (id === S[side]) return;
    if (id === S[other]) S[other] = S[side];   // picking the other corner's agent swaps the corners
    S[side] = id; paint(); return;
  }
  const sh = e.target.closest('[data-duel-share]'); if (sh) { sh.disabled = true; share().finally(() => { sh.disabled = false; }); }
});
// radio groups: arrow keys move the pick (focus follows)
D.addEventListener('keydown', (e) => {
  const c = e.target.closest('[data-a], [data-b]'); if (!c || !/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
  const side = 'a' in c.dataset ? 'a' : 'b', bs = $$(`[data-${side}]`), i = bs.indexOf(c), n = bs[(i + (/Right|Down/.test(e.key) ? 1 : bs.length - 1)) % bs.length];
  e.preventDefault(); n.focus(); n.click();
});
paint();
setInterval(() => { if (!D.hidden) { S.data = {}; paint(); } }, 120000);
