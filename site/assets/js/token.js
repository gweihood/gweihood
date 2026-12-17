/* GWEIHOOD · /token (ES module): tier limits from /api/plans (config holderMin / proMin), the Fee Flow from config.feeFlow with
   config.buybackPct ("set at launch" while null, never guessed) and the "most backed" board from /api/backers. No CA here: the
   contract address lives only in the home hero. */
import { AG, CFG, esc, fmt, $ } from './gw.js?v=9b0b8ea9c7';

const HD = window.HD;
const EXP = (CFG.explorer || 'https://robinhoodchain.blockscout.com').replace(/\/$/, '');
const n = (v) => fmt.int(v);

function tiers(p) {
  const hm = Number((p && p.holderMin) || CFG.holderMin || 1000000), pm = Number((p && p.proMin) || CFG.proMin || 5000000);
  const T = Object.fromEntries(((p && p.tiers) || []).map((t) => [t.id, t.limits || {}]));
  const set = (k, v) => { const el = $(`[data-t="${k}"]`); if (el) el.innerHTML = v; };
  set('hmin', n(hm) + '+'); set('pmin', n(pm) + '+');
  const li = (L, d) => [
    L.asks != null ? `${n(L.asks)} questions to the desk a day` : null,
    L.agents != null ? `${n(L.agents)} live Studio agent${L.agents === 1 ? '' : 's'}` : null,
    L.exams != null ? `${n(L.exams)} server Exams a day` : null,
    L.reviews ? `${n(L.reviews)} AI reviews of your entries a day` : null,
  ].filter(Boolean).concat(d).map((x) => `<li>${x}</li>`).join('');
  const delay = Math.round(((p && p.feedDelaySec) || 900) / 60);
  set('free', li(T.free || {}, [`Fills shown ${delay} min late`, 'Every proof, receipt and ledger, in full']));
  set('holder', li(T.holder || {}, ['<b>Real-time fills</b> the moment they are signed']));
  set('pro', li(T.pro || {}, ['<b>Real-time fills</b> the moment they are signed', 'The biggest daily limits']));
}
function feeFlow() {
  const box = $('[data-fees]'); if (!box) return;
  const rows = (CFG.feeFlow || []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const pct = CFG.buybackPct;
  const p = $('[data-buyback]'); if (p) p.innerHTML = pct == null ? '<span class="tk-tbd">set at launch</span>' : pct === 0 ? 'none promised' : esc(pct) + '%';
  const claimed = rows.filter((r) => r.kind === 'claim').reduce((s, r) => s + (Number(r.eth) || 0), 0);
  const bought = rows.filter((r) => r.kind === 'buyback').reduce((s, r) => s + (Number(r.eth) || 0), 0);
  const c = $('[data-claimed]'); if (c) c.textContent = claimed ? claimed.toFixed(4) + ' ETH' : '0 ETH';
  const b = $('[data-bought]'); if (b) b.textContent = bought ? bought.toFixed(4) + ' ETH' : '0 ETH';
  box.innerHTML = rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>When (UTC)</th><th>What</th><th class="num">ETH</th><th class="num">$GWEI</th><th>Tx</th></tr></thead><tbody>${rows.map((r) => {
    const d = new Date(r.at), t = isNaN(d) ? esc(r.at) : `${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
    return `<tr><td class="mono">${t}</td><td><span class="pill ${r.kind === 'buyback' ? 'pill--live' : ''}"><i></i>${r.kind === 'buyback' ? 'Buyback' : 'Fee claim'}</span></td><td class="num">${r.eth != null ? Number(r.eth).toFixed(4) : '–'}</td><td class="num">${r.tokens ? n(r.tokens) : '–'}</td><td class="mono">${r.tx ? `<a href="${EXP}/tx/${esc(r.tx)}" target="_blank" rel="noopener">${esc(String(r.tx).slice(0, 10))}…</a>` : '–'}</td></tr>`;
  }).join('')}</tbody></table></div>`
    : '<p class="tk-empty"><span class="mono">$ gweihood fees --list</span><span>No claim and no buyback yet. Each one is listed here with its transaction the day it happens.</span></p>';
}
async function backers() {
  const box = $('[data-backers]'); if (!box) return;
  try {
    const j = await HD.api('/backers');
    const live = j.token && j.token.live, rows = (j.agents || []).slice(0, 6);
    const byId = Object.fromEntries(rows.map((a) => [a.id, a]));
    box.innerHTML = `<ol class="tk-bk">${AG.list.map((a) => byId[a.id] || { id: a.id, name: a.name, wallets: 0, weight: 0 }).sort((x, y) => (y.weight || 0) - (x.weight || 0) || (y.wallets || 0) - (x.wallets || 0)).map((a, i) => `<li><span class="mono tk-bk__r">${String(i + 1).padStart(2, '0')}</span><a href="/agents/${esc(a.id)}"><span class="ag-ic${AG.byId[a.id] && AG.byId[a.id].ai ? ' ag-ic--alpha' : ''}">${AG.icon(a.id)}</span><b>${esc(AG.name(a.id, a.name))}</b></a><span class="mono">${n(a.wallets || 0)} wallet${a.wallets === 1 ? '' : 's'}</span><span class="mono tk-bk__w">${live ? n(Math.round(a.weight || 0)) + ' $GWEI' : 'weight 0'}</span></li>`).join('')}</ol>
      <p class="fine">${live ? 'Weight = each backer\'s $GWEI balance, read on-chain when you open this page.' : 'Token not live: every weight is 0 until $GWEI exists.'} <a class="link" href="/dashboard">Back an agent</a></p>`;
  } catch (e) { box.innerHTML = '<p class="fine">The board is not reachable right now.</p>'; }
}
async function plans() { let p = null; try { p = await HD.api('/plans'); } catch (e) { /* config values */ } tiers(p); }
plans(); feeFlow(); backers();
