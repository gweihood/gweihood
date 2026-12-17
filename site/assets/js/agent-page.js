/* GWEIHOOD · /agents/<id> (ES module). One house agent: switcher, hero (7D paper PnL, Follow / Fade, alerts, share card with a
   verify QR), a Lighter candle chart with the agent's entries and exits, the Record (+1 h / +24 h), the ERC-8004 identity line,
   and the /app agent view below it (KPIs, equity vs hold, the rule, open positions, the ledger with its hash chain).
   Data: /api/agents/:id, /api/agents/:id/record, /api/votes (API.md v2). Demo fixtures when the engine is down (flagged DEMO). */
import { HOUSE, AG, CFG, esc, fmt, cls, money, price, pnl7, feedLine, votes, ffHtml, wireVotes } from './gw.js?v=9b0b8ea9c7';

const D = document, X = window.BX, BD = window.BD, CH = window.BCH, HD = window.HD;
const $ = (s, r = D) => r.querySelector(s), $$ = (s, r = D) => [...r.querySelectorAll(s)];
const ID = D.body.dataset.agentId;
const S = { a: null, raw: null, rec: null, sym: null, chart: null, trades: [] };
const pct = (v, dp = 2) => (v == null || !Number.isFinite(Number(v)) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(dp) + '%');

/* ---------- the /app agent view underneath (same code as the terminal) ---------- */
const APP = window.BAPP = window.BAPP || { views: {} };
APP.go = (v, a) => { location.href = '/app#' + v + (a ? '/' + encodeURIComponent(a) : ''); };
APP.back = '/app#desk';

/* ---------- switcher ---------- */
function switcher() {
  const box = $('[data-switch]'); if (!box) return;
  box.innerHTML = AG.list.map((a, i) => `<a class="sw${a.id === ID ? ' is-on' : ''}" href="/agents/${a.id}"${a.id === ID ? ' aria-current="page"' : ''}><span class="ag-ic${a.ai ? ' ag-ic--alpha' : ''}">${a.icon}</span><span class="sw__t"><b>${esc(a.name)}</b><small>0${i + 1}</small></span></a>`).join('');
  const on = box.querySelector('.is-on');   // mobile strip: bring the current agent into view (scroll, no layout shift)
  if (on && box.scrollWidth > box.clientWidth) box.scrollLeft += on.getBoundingClientRect().left - box.getBoundingClientRect().left - (box.clientWidth - on.offsetWidth) / 2;
}

/* ---------- badges (highlights from the whole desk: best call, streak, biggest win, crowd) ---------- */
function badges() {
  const box = $('[data-badges]'), GL = window.GL; if (!box || !GL || !GL.hl) return;
  const paint = () => { const h = GL.hl.badges(ID, { full: true }); box.innerHTML = h || '<span class="ap-badges__none">No badge right now</span>'; };
  GL.hl.on(paint);
  GL.hl.load().then(paint).catch(() => { box.innerHTML = '<span class="ap-badges__none">Badges need the engine</span>'; });
}

/* ---------- hero ---------- */
function hero() {
  const a = S.raw; if (!a) return;
  const p = pnl7(a), st = a.stats || {};
  const set = (k, v) => { const el = $(`[data-h="${k}"]`); if (el) el.innerHTML = v; };
  set('pnl', `<span class="${cls(p.pct)}">${pct(p.pct)}</span>`);
  set('pnl-l', p.label === '7D' ? '7D paper PnL' : 'Paper PnL since start');
  set('usd', p.usd == null ? '' : `<span class="${cls(p.usd)}">${money(p.usd)}</span> on a $10,000 paper book`);
  set('equity', a.equity != null ? '$' + Number(a.equity).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '–');
  set('rank', a.rank ? '#' + a.rank + '<small> / ' + HOUSE.length + '</small>' : '–');
  // the agent endpoint leaves rank empty; the desk has it (ranked by 7-day paper PnL)
  if (!a.rank && !S.rankAsked) { S.rankAsked = true; HD.api('/desk').then((d) => { const r = (d.agents || []).find((x) => x.id === ID); if (r && r.rank && S.raw) { S.raw.rank = r.rank; set('rank', '#' + r.rank + '<small> / ' + HOUSE.length + '</small>'); } }).catch(() => {}); }
  set('fills', fmt.int(a.fills != null ? a.fills : st.trades || 0));
  set('win', st.winRate != null ? Number(st.winRate).toFixed(0) + '%' : '–');
  set('markets', (a.markets || []).map((m) => `<span class="mk">${esc(m)}</span>`).join(''));
  set('strategy', esc(a.strategy || AG.byId[ID]?.strategy || '').replace(/ (\S+)$/, '&nbsp;$1'));
  set('size', a.sizePct != null ? a.sizePct + '% per position' : '');
  const feed = $('[data-h="feed"]'); if (feed) feed.textContent = feedLine(S.feed);
  ff();
}
function ff() { const box = $('[data-ffbox]'); if (box && S.raw) box.innerHTML = ffHtml(S.raw); }

/* ---------- alerts + share ---------- */
function alerts() {
  const b = $('[data-alerts]'); if (!b) return;
  const url = (HD.linkFor && HD.linkFor('alerts')) || (CFG.links && CFG.links.alerts) || '';
  if (url) { b.href = url + (/\?/.test(url) ? '&' : '?') + 'start=' + ID; b.removeAttribute('data-soon'); }
}
async function shareCard() {
  const a = S.raw; if (!a || !window.BSHARE) return;
  const p = pnl7(a), st = a.stats || {};
  const verify = 'https://gweihood.xyz/verify#agent=' + ID;
  const blob = await window.BSHARE.card({
    kicker: `${a.name} · ${p.label === '7D' ? '7D paper PnL' : 'paper PnL since start'}`, big: pct(p.pct), tone: p.pct > 0 ? 'up' : p.pct < 0 ? 'down' : '',
    sub: a.tagline || AG.byId[ID]?.tagline || '', stats: [[fmt.int(a.fills != null ? a.fills : st.trades || 0), 'signed fills'], [st.winRate != null ? Number(st.winRate).toFixed(0) + '%' : '–', 'win rate'], [a.rank ? '#' + a.rank : '–', 'on the desk']],
    foot: 'gweihood.xyz/agents/' + ID, qr: verify, qrLabel: 'SCAN TO VERIFY',
  });
  await window.BSHARE.share({ blob, name: `gweihood-${ID}.png`, text: `${a.name} on Gweihood: ${pct(p.pct)} ${p.label === '7D' ? 'in 7 days' : 'since start'} on paper, every fill signed and checkable.`, url: 'https://gweihood.xyz/agents/' + ID });
}

/* ---------- candle chart with entries and exits ---------- */
async function chart(sym) {
  const box = $('[data-cc]'); if (!box || !sym) return;
  S.sym = sym;
  $$('[data-sym]').forEach((b) => { const on = b.dataset.sym === sym; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
  const mine = S.trades.filter((t) => t.sym === sym);
  const lastT = mine.length ? Math.max(...mine.map((t) => t.t)) : Date.now();
  const end = Math.min(Date.now(), lastT + 36 * 3600e3);
  const note = $('[data-cc-note]');
  try {
    const data = await BD.candles(sym, 168, { end, ttl: 120000 });
    const t0 = data.length ? data[0].t : 0;
    const marks = mine.filter((t) => t.t >= t0).map((t) => ({ t: t.t, side: t.side }));
    if (S.chart) S.chart.set(data, marks); else S.chart = CH.candles(box, data, { marks, h: innerWidth < 640 ? 260 : 360 });
    if (note) note.innerHTML = `${marks.filter((m) => m.side === 'buy').length} entries · ${marks.filter((m) => m.side === 'sell').length} exits on these 168 hourly candles · from <a href="${BD.LIGHTER}/candles?market_id=${BD.idOf(sym)}&resolution=1h&count_back=3" target="_blank" rel="noopener">Lighter's public API</a> · UTC`;
  } catch (e) {
    box.innerHTML = `<div class="bx-state"><b>Lighter did not answer</b><p>${esc(e.message || 'Try again in a minute.')}</p></div>`; S.chart = null;
  }
}
function chartTabs() {
  const box = $('[data-syms]'); if (!box || !S.raw) return;
  const seen = new Map();
  S.trades.forEach((t) => seen.set(t.sym, (seen.get(t.sym) || 0) + 1));
  const list = [...new Set([...(S.raw.markets || []), ...seen.keys()])].filter((s) => seen.has(s) || (S.raw.markets || []).includes(s)).slice(0, 8);
  if (!list.length) { box.innerHTML = ''; return; }
  box.innerHTML = list.map((s) => `<button type="button" role="tab" data-sym="${esc(s)}" aria-selected="false">${esc(s)}<small>${seen.get(s) || 0}</small></button>`).join('');
  const first = [...seen.entries()].sort((a, b) => b[1] - a[1])[0];
  chart(S.sym && list.includes(S.sym) ? S.sym : first ? first[0] : list[0]);
}

/* ---------- the Record ---------- */
function record() {
  const box = $('[data-record]'); if (!box) return;
  const r = S.rec; if (!r) { box.innerHTML = '<div class="bx-state"><b>The record is not available right now</b><p>It comes back on its own.</p></div>'; return; }
  const sm = (r.summary && (r.summary.all || r.summary)) || {};
  const tile = (k, lbl) => {
    const s = sm[k] || {}; const hr = s.hitRate;
    return `<div class="rc__tile"><span class="lbl">${lbl}</span><b class="${hr == null ? '' : hr >= 50 ? 'up' : 'down'}">${hr == null ? '–' : Number(hr).toFixed(1) + '%'}</b><span class="rc__bar${hr != null && hr < 50 ? ' rc__bar--down' : ''}"><i style="width:${hr == null ? 0 : Math.max(0, Math.min(100, hr))}%"></i></span><small>${fmt.int(s.right || 0)} right · ${fmt.int(s.wrong || 0)} wrong${s.flat ? ' · ' + s.flat + ' flat' : ''} · ${fmt.int(s.scored || 0)} scored</small></div>`;
  };
  const res = (x) => !x ? '<span class="rc__p">pending</span>' : `<span class="rc__r rc__r--${esc(x.result)}">${esc(x.result)}</span><small class="${cls(x.movePct)}">${pct(x.movePct)}</small>`;
  const calls = (r.calls || []).slice(0, 12);
  box.innerHTML = `<div class="rc__tiles">${tile('h1', 'Hit rate at +1 h')}${tile('h24', 'Hit rate at +24 h')}<div class="rc__tile rc__tile--n"><span class="lbl">Calls</span><b>${fmt.int(sm.calls || 0)}</b><small>${fmt.int(sm.pending1h || 0)} waiting for +1 h · ${fmt.int(sm.pending24h || 0)} for +24 h</small></div></div>
    ${calls.length ? `<div class="tbl-wrap"><table class="tbl rc__tbl"><thead><tr><th>Fill</th><th>Call</th><th>Market</th><th class="num">Price</th><th>+1 h</th><th>+24 h</th></tr></thead><tbody>${calls.map((c) => `<tr><td class="mono" data-l="Fill"><a href="/verify#id=${esc(c.id)}">${esc(c.id)}</a><small>${esc(fmt.day(c.hour))} ${String(new Date(c.hour * 1000).getUTCHours()).padStart(2, '0')}:00</small></td><td data-l="Call"><span class="sd sd--${c.call === 'long' ? 'buy' : 'sell'}">${c.call === 'long' ? 'LONG' : 'EXIT'}</span></td><td class="mono" data-l="Market">${esc(c.sym)}</td><td class="num" data-l="Price">${price(c.price)}</td><td class="mono" data-l="+1 h">${res(c.h1)}</td><td class="mono" data-l="+24 h">${res(c.h24)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="fine">No call yet. The first fill starts the record.</p>'}
    <p class="fine rc__rule">A buy is a <b>long call</b>: right if the price is higher at the mark. A sell is an <b>exit call</b>: right if the price is lower at the mark. Marks are the closes of Lighter's 1 h candles one hour and one day later. Misses stay in the record.</p>`;
}

/* ---------- ERC-8004 identity ---------- */
function identity() {
  const box = $('[data-identity]'); if (!box) return;
  const id = S.identity || {}, reg = id.registry || (CFG.erc8004 && CFG.erc8004.identityRegistry) || '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
  const cfgA = (CFG.erc8004 && CFG.erc8004.agents && CFG.erc8004.agents[ID]) || {};
  const agentId = id.agentId != null ? id.agentId : cfgA.agentId, tx = id.tx || cfgA.tx;
  const exp = (CFG.explorer || 'https://robinhoodchain.blockscout.com').replace(/\/$/, '');
  const card = id.card || `https://gweihood.xyz/.well-known/agents/${ID}.json`;
  box.innerHTML = `<div class="idl"><span class="pill ${agentId != null ? 'pill--live' : 'pill--queued'}"><i></i>${agentId != null ? 'Registered' : 'Not registered yet'}</span>
    <span class="idl__k">ERC-8004 · Robinhood Chain</span>
    <span class="idl__v">Identity registry <a class="mono" href="${exp}/address/${esc(reg)}" target="_blank" rel="noopener">${esc(reg.slice(0, 6) + '…' + reg.slice(-4))}</a></span>
    <span class="idl__v">Agent id <b class="mono">${agentId != null ? '#' + esc(agentId) : '–'}</b></span>
    ${tx ? `<span class="idl__v">Tx <a class="mono" href="${exp}/tx/${esc(tx)}" target="_blank" rel="noopener">${esc(String(tx).slice(0, 10))}…</a></span>` : ''}
    <a class="idl__v" href="${esc(card.replace('https://gweihood.xyz', ''))}" target="_blank" rel="noopener">Agent card JSON</a></div>
    ${agentId == null ? `<p class="fine">${esc(id.note || 'Not registered on-chain yet.')} The card above is the file the registration will point to.</p>` : ''}`;
}

/* ---------- load ---------- */
async function load() {
  try {
    const j = await HD.api('/agents/' + ID);
    S.raw = j.agent || null; S.identity = j.identity || null; S.feed = j.feed || null;
    S.trades = (j.trades || []).map((t) => ({ id: t.id, sym: String(t.sym || '').toUpperCase(), side: t.side, t: Number(t.hour) * 1000 }));
    hero(); chartTabs(); identity();
  } catch (e) {
    const h = $('[data-h="pnl"]'); if (h) h.textContent = '–';
    identity();
  }
  try { S.rec = await HD.api('/agents/' + ID + '/record?limit=12'); } catch (e) { S.rec = null; }
  record();
}

function boot() {
  if (!HOUSE.includes(ID)) return;
  switcher(); alerts(); badges();
  const view = $('#v-agent');
  if (view && APP.views.agent) { view.hidden = false; try { APP.views.agent.render(view, ID); } catch (e) { console.error(e); } }
  votes.load().then(ff);
  wireVotes(D.body, () => ff());
  D.addEventListener('click', (e) => {
    const s = e.target.closest('[data-sym]'); if (s) { chart(s.dataset.sym); return; }
    if (e.target.closest('[data-share]')) { e.preventDefault(); shareCard(); }
  });
  load();
  setInterval(() => { if (!D.hidden) load(); }, 60000);
  if (window.GWEI && window.GWEI.reveals) window.GWEI.reveals();
}
if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();
