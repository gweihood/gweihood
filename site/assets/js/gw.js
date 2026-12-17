/* GWEIHOOD shared UI (ES module) for home, /agents, /agents/<id>, /dashboard, /proof: number formats, sparklines, the desk
   (/api/desk, API.md v2), Follow / Fade votes, the in-browser fill check against Lighter's public candle, and demo fixtures
   (labelled DEMO by core.js when the engine is not reachable). */
const HD = window.HD;
const AG = window.GWEI_AGENTS || { list: [], byId: {}, icon: () => '', name: (id) => String(id || '').toUpperCase() };
export const CFG = window.GWEIHOOD || {};
export const fmt = HD.fmt;
export const esc = HD.esc;
export const $ = HD.$, $$ = HD.$$;
export const LIGHTER = 'https://api.rh.lighter.xyz/api/v1';
export const HOUSE = ['whale', 'sniper', 'scalper', 'degen', 'hodler', 'alpha'];
export { AG };

// demo data for previews without the engine (served from /fixtures, flagged DEMO on screen)
Object.assign(HD.fixtures, { '/desk': 'desk', '/trades': 'trades', '/curve': 'curve', '/backers': 'backers', '/votes': 'votes', '/record': 'record', '/proof/key': 'proof-key', '/plans': 'plans', '/stats': 'stats' });
HOUSE.forEach((id) => { HD.fixtures['/agents/' + id] = 'agent-' + id; HD.fixtures['/agents/' + id + '/record'] = 'record-' + id; HD.fixtures['/verify/chain/' + id] = 'chain-' + id; HD.fixtures['/agents/' + id + '/trades'] = 'trades-' + id; });

const MIN = '−';
export function price(v) {
  v = Number(v); if (!Number.isFinite(v)) return '–';
  const a = Math.abs(v);
  const dp = a >= 1000 ? 2 : a >= 10 ? 3 : a >= 1 ? 4 : a >= 0.01 ? 5 : 7;
  return v.toLocaleString('en-US', { minimumFractionDigits: Math.min(dp, 2), maximumFractionDigits: dp });
}
export function qty(v) { v = Number(v); if (!Number.isFinite(v)) return '–'; const a = Math.abs(v); return v.toLocaleString('en-US', { maximumFractionDigits: a >= 100 ? 2 : a >= 1 ? 4 : 6 }); }
export const signPct = (v, dp = 2) => fmt.pct(v, dp);
export const cls = (v) => (v == null || !Number.isFinite(Number(v)) || Math.abs(v) < 0.005 ? 'flat' : v > 0 ? 'up' : 'down');
export function money(v) { v = Number(v); if (!Number.isFinite(v)) return '–'; const s = '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return v < 0 ? MIN + s : (v > 0 ? '+' : '') + s; }
export function hm(sec) { const d = new Date(fmt.ts(sec)); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); }
export function dayHm(sec) { return fmt.day(sec) + ' ' + hm(sec); }
export const agName = (a) => (a && (a.name || AG.name(a.id))) || '';
export const agIcon = (id) => AG.icon(id);
export const agHref = (id) => (HOUSE.includes(id) ? '/agents/' + id : '/app#agent/' + encodeURIComponent(id));

/* ---------- sparkline (inline SVG, no library) ---------- */
let sid = 0;
export function sparkSvg(points, w = 120, h = 34) {
  const vals = (points || []).map((p) => (Array.isArray(p) ? Number(p[1]) : Number(p))).filter(Number.isFinite);
  if (vals.length < 2) return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="M0 ${h / 2}H${w}" stroke="rgba(226,232,255,.16)" stroke-dasharray="2 4"/></svg>`;
  const mn = Math.min(...vals), mx = Math.max(...vals), span = mx - mn || Math.abs(mx) * 0.01 || 1;
  const pts = vals.map((v, i) => [(i / (vals.length - 1)) * w, h - 3 - ((v - mn) / span) * (h - 6)]);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
  const up = vals[vals.length - 1] >= vals[0], col = up ? '#CCFF00' : '#FF4D6D', id = 'sg' + (++sid);
  const l = pts[pts.length - 1];
  return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".22"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs><path d="${d}L${w} ${h}L0 ${h}Z" fill="url(#${id})"/><path d="${d}" fill="none" stroke="${col}" stroke-width="1.5" stroke-linejoin="round"/><circle cx="${l[0].toFixed(1)}" cy="${l[1].toFixed(1)}" r="2.4" fill="${col}"/></svg>`;
}

/* ---------- the desk ---------- */
export async function desk() { return HD.api('/desk'); }
// 7-day paper PnL: the engine's d7 when present, else the record so far
export function pnl7(a) {
  if (a.d7 && Number.isFinite(Number(a.d7.pnlPct))) return { pct: Number(a.d7.pnlPct), usd: Number(a.d7.pnl), label: '7D', since: a.d7.from };
  const s = a.stats || {};
  return { pct: s.returnPct != null ? Number(s.returnPct) : null, usd: a.equity != null ? Number(a.equity) - 10000 : null, label: 'since start', since: a.recordFrom };
}
export function feedLine(f) {
  if (!f) return '';
  if (f.realtime) return 'Real time · holder feed';
  const m = Math.round((f.delaySec || 900) / 60);
  return `Shown ${m} min late · hold ${fmt.int(CFG.holderMin || 1000000)} $GWEI for real time`;
}

/* ---------- Follow / Fade ---------- */
const VKEY = 'gwei:votes';
const localVotes = () => { try { return JSON.parse(localStorage.getItem(VKEY) || '{}') || {}; } catch (e) { return {}; } };
export const votes = {
  mine: localVotes(), counts: {}, remote: false,
  async load() {
    try {
      const j = await HD.api('/votes', { auth: !!HD.session.get() });
      this.counts = j.agents || {}; this.remote = !j.__example && !HD.isExample();
      if (j.mine && this.remote) this.mine = { ...j.mine };
    } catch (e) { this.remote = false; }
    return this;
  },
  async cast(id, vote) {
    const prev = this.mine[id] || null; const next = prev === vote ? 'none' : vote;
    this.mine[id] = next === 'none' ? null : next;
    try { localStorage.setItem(VKEY, JSON.stringify(this.mine)); } catch (e) {}
    try {
      const j = await HD.api('/agents/' + encodeURIComponent(id) + '/vote', { method: 'POST', body: { vote: next }, auth: !!HD.session.get(), fallback: false });
      this.counts[id] = { follows: j.follows, fades: j.fades }; this.remote = true;
      this.mine[id] = j.mine || null;
      return { ok: true, remote: true };
    } catch (e) { this.remote = false; return { ok: true, remote: false, error: e }; }
  },
};
export function ffHtml(a) {
  const id = a.id, m = votes.mine[id], c = votes.counts[id] || a.votes || {};
  const n = (v) => (v == null ? '' : `<b>${fmt.int(v)}</b>`);
  return `<span class="ff" data-ff="${esc(id)}"><button class="btn btn--line btn--xs${m === 'follow' ? ' is-on' : ''}" type="button" data-vote="follow" aria-pressed="${m === 'follow'}">Follow ${n(c.follows)}</button><button class="btn btn--red btn--xs${m === 'fade' ? ' is-on' : ''}" type="button" data-vote="fade" aria-pressed="${m === 'fade'}">Fade ${n(c.fades)}</button></span>`;
}
// one delegated handler per page; onChange re-renders
export function wireVotes(root, onChange) {
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-vote]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const id = b.closest('[data-ff]').dataset.ff;
    b.classList.add('is-busy');
    const r = await votes.cast(id, b.dataset.vote);
    b.classList.remove('is-busy');
    if (!r.remote) HD.toast(votes.mine[id] ? `Saved in this browser: ${votes.mine[id]} ${AG.name(id)}. Public counts go live with the engine.` : 'Vote cleared in this browser.');
    else HD.toast(votes.mine[id] ? `You ${votes.mine[id]} ${AG.name(id)}.` : `Vote on ${AG.name(id)} cleared.`);
    if (onChange) onChange(id);
  });
}

/* ---------- in-browser fill check: Lighter's public 1h candle vs the fill (API.md fill rules) ---------- */
const ccache = new Map();
export async function lighterCandle(marketId, hour) {
  const k = marketId + ':' + hour; if (ccache.has(k)) return ccache.get(k);
  const url = `${LIGHTER}/candles?market_id=${marketId}&resolution=1h&start_timestamp=${hour - 3600}&end_timestamp=${hour + 7200}&count_back=4`;
  const p = (async () => {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
      if (r.status === 429) throw new Error('Lighter is rate limiting this browser. Try again in a minute.');
      if (!r.ok) throw new Error('Lighter answered ' + r.status + '.');
      const j = await r.json();
      const c = (j.c || []).map((x) => ({ t: Math.floor(Number(x.t) / 1000), o: +x.o, h: +x.h, l: +x.l, c: +x.c, v: +x.v })).find((x) => x.t === hour) || null;
      return { url, candle: c };
    } catch (e) { ccache.delete(k); throw e.name === 'AbortError' ? new Error('Lighter took too long to answer.') : e; }
    finally { clearTimeout(to); }
  })();
  ccache.set(k, p); return p;
}
export async function checkFill(t) {
  const hour = Number((t.candle && t.candle.t) || t.hour), mid = Number(t.marketId != null ? t.marketId : t.candle && t.candle.market_id);
  const field = (t.candle && t.candle.field) || (t.side === 'sell' && /stop|take/.test(t.kind) ? t.kind : 'c');
  const { url, candle } = await lighterCandle(mid, hour);
  if (!candle) return { ok: false, url, text: `Lighter has no ${t.sym} 1h candle at ${dayHm(hour)} UTC.`, candle: null };
  const ours = Number(t.price);
  const close = (a, b) => Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-9);
  if (field === 'stop' || field === 'take') {
    const inside = ours >= candle.l - 1e-12 && ours <= candle.h + 1e-12;
    return { ok: inside, url, candle, rule: field, ours, expected: null, text: inside ? `The ${field} level ${price(ours)} lies inside the candle's range ${price(candle.l)}–${price(candle.h)}.` : `The ${field} level ${price(ours)} is outside the candle's range ${price(candle.l)}–${price(candle.h)}.` };
  }
  const exp = field === 'o' ? candle.o : candle.c, word = field === 'o' ? 'open' : 'close';
  const ok = close(ours, exp);
  return { ok, url, candle, rule: word, ours, expected: exp, text: ok ? `The fill equals the ${word} of Lighter's ${t.sym} 1h candle that opened ${dayHm(hour)} UTC.` : `The fill ${price(ours)} differs from the candle's ${word} ${price(exp)} by ${price(Math.abs(ours - exp))}.` };
}
export function vboxHtml(r, t) {
  if (r.error) return `<div class="vbox vbox--bad"><div class="vbox__h">${HD.I.alert}Could not check</div><p>${esc(r.error)}</p></div>`;
  const c = r.candle || {};
  const hit = (k) => (r.rule === k ? ' class="hit"' : '');
  return `<div class="vbox ${r.ok ? 'vbox--ok' : 'vbox--bad'}"><div class="vbox__h">${r.ok ? HD.I.check : HD.I.x}${r.ok ? 'MATCHES LIGHTER' : 'MISMATCH'}</div>
    ${r.candle ? `<div class="vbox__g"><span${hit('open')}>open<b>${price(c.o)}</b></span><span>high<b>${price(c.h)}</b></span><span>low<b>${price(c.l)}</b></span><span${hit('close')}>close<b>${price(c.c)}</b></span></div>` : ''}
    <p>${esc(r.text)} <a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">Lighter's raw answer ↗</a>${t ? ` · <a href="/verify?q=${encodeURIComponent(t.id)}">full proof</a>` : ''}</p></div>`;
}

export function feedPillHtml(f) { if (!f) return ''; return f.realtime ? '<span class="pill pill--live"><i></i>Real time</span>' : `<span class="pill"><i></i>${Math.round((f.delaySec || 900) / 60)} min delay</span>`; }
