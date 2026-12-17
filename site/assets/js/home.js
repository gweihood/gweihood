/* GWEIHOOD home: the crystal hero (live chain heartbeat + the desk's real latest fills as beams), the leaderboard with Follow / Fade,
   the live fills terminal with in-place Lighter checks, the Pons migration meter, the token loop, the roadmap pipeline from
   config.js, the proof strip and the official links. Every number is live; demo data is labelled DEMO by core.js. */
import { CFG, fmt, esc, $, $$, HOUSE, AG, price, qty, cls, money, hm, dayHm, agName, agIcon, agHref, sparkSvg, desk as getDesk, pnl7, feedLine, votes, ffHtml, wireVotes, checkFill, vboxHtml } from './gw.js?v=9b0b8ea9c7';

const HD = window.HD, G = window.GWEI || {}, GL = window.GL;
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hero = $('[data-hero-root]');
let crystal = null;
const S = { desk: null, fills: [], fireI: 0, prev: new Map(), demo: false, last: new Map() };

/* ---------------- hero ---------------- */
function intro() { requestAnimationFrame(() => hero.classList.add('is-in')); }
if (document.fonts && document.fonts.ready) document.fonts.ready.then(intro); else intro();
setTimeout(intro, 900);

async function mountHero() {
  try {
    const { mountCrystal } = await import('./crystal.js?v=0fa80c723a');
    const q = HD.quality();
    if (q === 'off') { hero.classList.add('no-gl'); return; }
    crystal = mountCrystal(hero, { mode: 'hero', avoid: $('[data-hero-copy]'), quality: q === 'high' ? 'high' : 'low' });
    if (!crystal.ok) crystal = null;
  } catch (e) { hero.classList.add('no-gl'); }
}
mountHero();

const gasFmt = (g) => (g < 0.1 ? g.toFixed(4) : g < 10 ? g.toFixed(3) : g.toFixed(1));
function spark() {
  const c = $('[data-gas-spark]'); if (!c) return;
  const x = c.getContext('2d'), W = c.width, H = c.height, hist = G.chain.hist; x.clearRect(0, 0, W, H);
  if (hist.length < 2) return;
  const mn = Math.min(...hist), mx = Math.max(...hist), span = (mx - mn) || mx * 0.02 || 1;
  const pts = hist.map((v, i) => [i / (hist.length - 1) * W, H - 8 - ((v - mn) / span) * (H - 20)]);
  const gr = x.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(204,255,0,.28)'); gr.addColorStop(1, 'rgba(204,255,0,0)');
  x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); x.lineTo(W, H); x.lineTo(0, H); x.fillStyle = gr; x.fill();
  x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); x.strokeStyle = '#CCFF00'; x.lineWidth = 2.4; x.stroke();
  const l = pts[pts.length - 1]; x.beginPath(); x.arc(l[0] - 3, l[1], 5, 0, 7); x.fillStyle = '#CCFF00'; x.fill();
}
function tapeAdd(n, tx, g) {
  const row = $('[data-tape]'); if (!row) return;
  const it = document.createElement('div'); it.className = 'tape__it';
  it.innerHTML = `<b>#${fmt.int(n)}</b> · ${tx} tx · <em>${gasFmt(g)}</em> gwei`;
  row.prepend(it); while (row.children.length > 14) row.lastChild.remove();
}
function flash(el) { if (!el) return; el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 500); }
let firstBlock = true;
G.chain.on((c) => {
  const live = c.live;
  $('[data-gas-live]').textContent = live ? 'LIVE' : 'OFFLINE'; $('[data-gas-live]').classList.toggle('off', !live);
  $('[data-hud-t]').textContent = live ? 'Heartbeat · live' : 'Heartbeat · offline';
  if (!c.n) return;
  $('[data-h-gas]').innerHTML = `${gasFmt(c.gas)}<small>gwei</small>`;
  $('[data-gas-big]').innerHTML = `${gasFmt(c.gas)}<small>gwei</small>`;
  $('[data-h-block]').textContent = fmt.int(c.n);
  $('[data-h-tx]').textContent = c.tx;
  if (crystal) crystal.setHeat(c.gas);
  if (c.fresh) {
    tapeAdd(c.n, c.tx, c.gas);
    if (!firstBlock) { flash($('[data-h-block]')); if (crystal) { crystal.pulse(); fireNext(); } }
    firstBlock = false;
  }
  spark();
});

// beams = the desk's REAL latest fills, one per block, in rotation (agents fill hourly; the beam replays the newest ones)
function fireNext() {
  if (!crystal || !S.fills.length) return;
  const t = S.fills[S.fireI++ % Math.min(S.fills.length, 12)];
  const i = crystal.agentIndex(AG.name(t.agent));
  if (i < 0) return;
  crystal.fire(i, t.side, `${t.side === 'sell' ? 'SELL' : 'BUY'} ${t.sym}`);
  if (Math.random() < 0.35 && S.fills.length > 1) setTimeout(() => { const u = S.fills[S.fireI++ % Math.min(S.fills.length, 12)]; const j = crystal.agentIndex(AG.name(u.agent)); if (j >= 0) crystal.fire(j, u.side, `${u.side === 'sell' ? 'SELL' : 'BUY'} ${u.sym}`); }, 420);
}
function heroNote() {
  const n = $('[data-hero-note]'); if (!n) return;
  if (S.demo) { n.textContent = 'Chain data live · agent fills are DEMO (engine offline)'; n.classList.add('is-demo'); }
  else if (S.fills.length) { n.textContent = 'Chain data live · beams = the desk\'s latest real fills'; n.classList.remove('is-demo'); }
  else { n.textContent = 'Chain data live · beams start with the first fill'; n.classList.remove('is-demo'); }
}

/* ---------------- 01 the desk ---------------- */
function rowHtml(a) {
  const p = pnl7(a), st = a.stats || {}, rec = a.record && a.record.h1;
  return `<tr data-id="${esc(a.id)}">
    <td class="num rk" data-a="rk">${String(a.rank || '').padStart(2, '0')}</td>
    <td data-a="ag"><a class="agcell" href="${agHref(a.id)}"><span class="ag-ic${a.ai || a.id === 'alpha' ? ' ag-ic--alpha' : ''}">${agIcon(a.id)}</span><span><b>${esc(agName(a))}${a.ai || a.id === 'alpha' ? '<span class="pill pill--vio">AI</span>' : ''}${GL && GL.hl ? `<span class="gx-badges">${GL.hl.badges(a.id)}</span>` : ''}</b><small>${esc(a.tagline || (AG.byId[a.id] || {}).tagline || a.strategy || '')}</small></span></a></td>
    <td class="num" data-a="pnl"><span class="pnl ${cls(p.pct)}" data-k="pnl">${fmt.pct(p.pct, 2)}<small>${p.usd != null && Number.isFinite(p.usd) ? money(p.usd) + '<i class="pnl__dot">\u00a0· </i>' : ''}<i class="pnl__lbl">${p.label.replace(/ /g, '\u00a0')}</i></small></span></td>
    <td class="spk" data-a="spk">${sparkSvg(a.spark)}</td>
    <td class="num" data-a="wr" data-l="Win rate">${st.winRate == null ? '–' : fmt.pct(st.winRate, 0).replace('+', '')}</td>
    <td class="num${st.maxDDPct != null && Math.abs(st.maxDDPct) >= 0.05 ? ' down' : ''}" data-a="dd" data-l="Max DD">${st.maxDDPct == null ? '–' : Math.abs(st.maxDDPct) < 0.05 ? '0.0%' : MINUS + Math.abs(st.maxDDPct).toFixed(1) + '%'}</td>
    <td class="num ${st.vsHoldPts > 0 ? 'up' : st.vsHoldPts < 0 ? 'down' : ''}" data-a="op" data-l="vs Hold" title="Points ahead of simply holding the same markets">${st.vsHoldPts == null ? '–' : (st.vsHoldPts > 0 ? '+' : st.vsHoldPts < 0 ? MINUS : '') + Math.abs(st.vsHoldPts).toFixed(1) + '\u00a0pt'}</td>
    <td class="num" data-a="hr" data-l="Right +1h">${rec && rec.scored ? `${(rec.hitRate ?? 0).toFixed(0)}%<small class="fine"> /${rec.scored}</small>` : '–'}</td>
    <td data-a="ff">${ffHtml(a)}</td></tr>`;
}
const MINUS = '−';
function paintDesk() {
  const d = S.desk, body = $('[data-desk-rows]'); if (!d) return;
  const rows = (d.agents || []).filter((a) => a.house !== false).sort((x, y) => (x.rank || 99) - (y.rank || 99));
  if (!rows.length) { body.innerHTML = '<tr class="is-err"><td colspan="9">The desk starts with the first hourly tick.</td></tr>'; return; }
  body.innerHTML = rows.map(rowHtml).join('');
  rows.forEach((a) => {   // flash changed PnL
    const v = pnl7(a).pct, was = S.prev.get(a.id);
    if (was != null && v != null && Math.abs(v - was) > 1e-9) { const tr = body.querySelector(`tr[data-id="${a.id}"]`); if (tr) tr.classList.add(v > was ? 'flash-up' : 'flash-down'); }
    S.prev.set(a.id, v);
    const lt = a.lastTrade && a.lastTrade.id, had = S.last.get(a.id);
    if (had !== undefined && lt && lt !== had) { const tr = body.querySelector(`tr[data-id="${a.id}"]`); if (tr) tr.classList.add('gx-new'); }
    S.last.set(a.id, lt || null);
  });
  $('[data-desk-feed]').textContent = feedLine(d.feed) || 'Paper desk · UTC';
}
function agentOfWeek() {   // the best 7-day paper return among the house agents (real numbers from /api/desk)
  const el = $('[data-aow]'); if (!el || !S.desk || S.demo) return;
  const rows = (S.desk.agents || []).filter((a) => a.house !== false).map((a) => ({ a, p: pnl7(a) })).filter((x) => x.p && x.p.pct != null && Number.isFinite(x.p.pct));
  if (!rows.length) return;
  rows.sort((x, y) => y.p.pct - x.p.pct);
  const { a, p } = rows[0], st = a.stats || {};
  el.href = agHref(a.id);
  $('[data-aow-n]', el).textContent = agName(a);
  const v = $('[data-aow-v]', el); v.textContent = fmt.pct(p.pct, 2); v.className = 'aow__v mono ' + cls(p.pct);
  $('[data-aow-s]', el).textContent = [a.strategy || (a.ai ? 'AI decisions' : ''), (st.trades != null ? st.trades + ' fills' : ''), p.label === '7D' ? '' : 'since start', a.replay ? 'incl. replay hours' : ''].filter(Boolean).join(' · ');
  el.hidden = false;
}
async function loadDesk() {
  try {
    S.desk = await getDesk(); S.demo = !!S.desk.__example || HD.isExample();
    paintDesk(); proofStrip(); heroNote(); trader(); agentOfWeek();
    if (crystal) crystal.setAgents((S.desk.agents || []).filter((a) => a.house !== false).map((a) => agName(a)).slice(0, 6).sort((a, b) => HOUSE.indexOf(a.toLowerCase()) - HOUSE.indexOf(b.toLowerCase())));
  } catch (e) {
    $('[data-desk-rows]').innerHTML = `<tr class="is-err"><td colspan="9">${esc(e.message || 'The desk is not reachable right now.')} It retries by itself.</td></tr>`;
  }
}
$('[data-desk-rows]').addEventListener('click', (e) => { if (e.target.closest('a, button')) return; const tr = e.target.closest('tr[data-id]'); if (tr) location.href = agHref(tr.dataset.id); });
wireVotes($('[data-desk-rows]'), () => paintDesk());

/* ---------------- 02 live fills ---------------- */
function fillHtml(t) {
  const sell = t.side === 'sell';
  const pn = sell && t.pnlPct != null ? `<span class="pnl-i ${cls(t.pnlPct)}">${fmt.pct(t.pnlPct, 2)}</span>` : '';
  return `<li class="fill" data-fill="${esc(t.id)}">
    <div class="fill__row"><span class="fill__t">${hm(t.hour + 3600)}</span><a class="fill__ag" href="${agHref(t.agent)}">${esc(AG.name(t.agent))}</a><span class="fill__s sd sd--${sell ? 'sell' : 'buy'}">${sell ? 'SELL' : 'BUY'}</span>
      <span class="fill__x"><b>${esc(t.sym)}</b> @ ${price(t.price)} · ${qty(t.qty)} · ${money(t.value).replace('+', '')}${pn}</span>
      <button class="btn btn--line btn--xs" type="button" data-verify>Verify</button></div>
    <p class="fill__why">${esc(String(t.reason || t.template || '').slice(0, 180))}${String(t.reason || '').length > 180 ? '…' : ''}</p>
    <div class="fill__v" data-v hidden></div></li>`;
}
async function loadFills() {
  try {
    const j = await HD.api('/trades?limit=14');
    S.fills = (j.trades || []).filter((t) => t && t.id); S.demo = S.demo || !!j.__example || HD.isExample();
    const box = $('[data-fills]');
    const open = new Set($$('.fill__v:not([hidden])', box).map((v) => v.closest('[data-fill]').dataset.fill));
    box.innerHTML = S.fills.length ? S.fills.map(fillHtml).join('') : '<li class="term__wait">No fill yet. The agents decide at every hourly close; the first fill appears here.</li>';
    if (GL) GL.newFills(S.fills.map((t) => t.id)).forEach((id) => { const li = box.querySelector(`[data-fill="${CSS.escape(id)}"]`); if (li) li.classList.add('gx-new'); });
    $('[data-fills-feed]').textContent = j.feed ? (j.feed.realtime ? 'real time' : `${Math.round((j.feed.delaySec || 900) / 60)} min delay`) : 'UTC';
    open.forEach((id) => { const b = box.querySelector(`[data-fill="${CSS.escape(id)}"] [data-verify]`); if (b) b.click(); });
    heroNote();
  } catch (e) { $('[data-fills]').innerHTML = `<li class="term__wait">${esc(e.message || 'Fills are not reachable right now.')}</li>`; }
}
$('[data-fills]').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-verify]'); if (!b) return;
  const li = b.closest('[data-fill]'), v = $('[data-v]', li), t = S.fills.find((x) => x.id === li.dataset.fill); if (!t) return;
  if (!v.hidden && !b.dataset.re) { v.hidden = true; b.textContent = 'Verify'; return; }
  v.hidden = false; v.innerHTML = '<div class="vbox"><span class="sk" style="height:14px;width:60%"></span></div>'; b.textContent = 'Checking…';
  let r; try { r = await checkFill(t); } catch (er) { r = { error: er.message }; }
  v.innerHTML = vboxHtml(r, t); b.textContent = r.ok ? 'Verified ✓' : 'Hide';
});

/* ---------------- trader layer: countdown, ALPHA, open positions, market strip, highlights ---------------- */
let pos = null, hlOn = false;
function trader() {
  if (!GL || !S.desk) return;
  GL.tick.mount($('[data-desk-cd]'), () => S.desk && S.desk.nextTick);
  if (!pos && $('[data-positions]')) pos = GL.pos.mount($('[data-positions]'));
  if (pos) pos.set(S.desk);
  strip();
  if (!hlOn && $('[data-hl]')) {   // highlights read 6 Records: only once the section is near the screen
    hlOn = true;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); GL.hl.mount($('[data-hl]'), S.desk); } }, { rootMargin: '600px 0px' });
    io.observe($('[data-hl]'));
  }
}
let stripAt = 0;
async function strip() {
  const el = $('[data-mstrip]'); if (!el || !GL.mk || Date.now() - stripAt < 55000) return;
  stripAt = Date.now();
  try { const d = await GL.mk.load(); GL.mk.strip(el, d, GL.mk.held(S.desk)); } catch (e) { stripAt = 0; if (!el.children.length) el.innerHTML = '<p class="fine">Markets are not reachable right now. They come back by themselves.</p>'; }
}
if (GL) {
  GL.alpha.mount($('[data-alpha]'));
  if (GL.hl) GL.hl.on(() => paintDesk());   // badges land on the leaderboard once highlights are read
}
document.addEventListener('gwei:pons-trades', () => loadCurve());   // real Pons trades: refresh the meter at once

/* ---------------- 05 migration meter ---------------- */
async function loadCurve() {
  const box = $('[data-curve]');
  let j = null;
  try { j = await HD.api('/curve'); } catch (e) { j = { live: false, threshold: CFG.migrationEth || 4.2, note: 'Curve opens at launch.' }; }
  const th = Number(j.threshold) || CFG.migrationEth || 4.2;
  $('[data-c-th]', box).textContent = th.toFixed(1);
  const state = $('[data-c-state]', box);
  if (!j.live) {
    state.className = 'pill'; state.innerHTML = '<i></i>' + esc(j.note || 'Curve opens at launch');
    $('[data-c-raised]', box).textContent = '0.000'; $('[data-c-pct]', box).textContent = '0.00%';
    return;
  }
  const raised = Number(j.raised) || 0, pct = j.migrated ? 100 : Number(j.progressPct) || 0;
  $('[data-c-raised]', box).textContent = raised.toFixed(3);
  $('[data-c-pct]', box).textContent = pct.toFixed(2) + '%';
  const bar = $('[data-c-bar]', box); bar.setAttribute('aria-valuenow', pct.toFixed(1));
  $('[data-c-fill]', box).style.width = Math.min(100, pct) + '%';
  $$('.meter__tick', box).forEach((tk, i) => tk.classList.toggle('is-hit', pct >= [25, 50, 75, 100][i]));
  state.className = 'pill ' + (j.migrated ? 'pill--live' : 'pill--vio'); state.innerHTML = '<i></i>' + (j.migrated ? 'Migrated' : j.stale ? 'Curve live · last good read' : 'Curve live');
  $('[data-c-mc]', box).textContent = j.marketCapUsd != null ? fmt.usd(j.marketCapUsd) : '—';
  $('[data-c-trades]', box).textContent = j.tradeCount != null ? fmt.int(j.tradeCount) : '—';
  const src = $('[data-c-src]', box); if (j.page) src.href = j.page;
  const buys = j.buys || [];
  const exp = (CFG.explorer || 'https://robinhoodchain.blockscout.com').replace(/\/$/, '');
  $('[data-c-buys]', box).innerHTML = buys.length ? buys.slice(0, 6).map((b) => `<li><span class="up">+${Number(b.eth).toFixed(4)} ETH</span><span>${esc(b.short || fmt.short(b.trader))}</span><a href="${b.tx ? exp + '/tx/' + esc(b.tx) : '#'}" target="_blank" rel="noopener noreferrer">${esc(fmt.ago(b.at))} ↗</a></li>`).join('') : '<li class="meter__empty">No buys yet.</li>';
}

/* ---------------- 04 token loop ---------------- */
function tokenLoop() {
  $$('[data-holder-min]').forEach((el) => { el.textContent = fmt.int(CFG.holderMin || 1000000); });
  $$('[data-delay-min]').forEach((el) => { el.textContent = CFG.feedDelayMin || 15; });
  $('[data-buyback-pct]').textContent = CFG.buybackPct == null ? 'set at launch' : CFG.buybackPct === 0 ? 'none promised' : CFG.buybackPct + '% of claimed creator fees';
  const exp = (CFG.explorer || 'https://robinhoodchain.blockscout.com').replace(/\/$/, '');
  const ff = (CFG.feeFlow || []).slice().sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  if (ff.length) $('[data-fees]').innerHTML = ff.slice(0, 4).map((f) => `<li><span>${esc(f.kind === 'buyback' ? 'BUYBACK' : 'CLAIM')}</span><span>${f.eth != null ? Number(f.eth).toFixed(4) + ' ETH' : ''}${f.tokens ? ' → ' + fmt.int(f.tokens) + ' $GWEI' : ''}</span><a href="${exp}/tx/${esc(f.tx)}" target="_blank" rel="noopener noreferrer">${esc(fmt.day(f.at))} ↗</a></li>`).join('');
}
async function loadBackers() {
  const box = $('[data-backed]');
  try {
    const j = await HD.api('/backers');
    const list = (j.agents || []).slice(0, 3);
    if (!list.length) { box.innerHTML = '<li class="meter__empty">No wallet has backed an agent yet. Be the first signature.</li>'; return; }
    const live = j.token && j.token.live;
    box.innerHTML = list.map((a, i) => `<li><span>${i + 1}</span><span>${esc(AG.name(a.id, a.name))}</span><span>${a.wallets} wallet${a.wallets === 1 ? '' : 's'}${live ? ' · ' + fmt.int(a.weight) + ' $GWEI' : ''}</span></li>`).join('') + (live ? '' : '<li class="meter__empty">Weights read 0 until $GWEI exists.</li>');
  } catch (e) { box.innerHTML = '<li class="meter__empty">The "most backed" board opens with the engine.</li>'; }
}

/* ---------------- 05 roadmap pipeline (config.js roadmap[]) ---------------- */
function pipeline() {
  const rows = CFG.roadmap || [];
  const lbl = { queued: 'Queued', building: 'Building', shipped: 'Shipped ✓' };
  $('[data-pipe]').innerHTML = rows.map((r, i) => {
    const st = ['queued', 'building', 'shipped'].includes(r.status) && !(r.status === 'shipped' && !r.proof) ? r.status : (r.status === 'shipped' ? 'building' : 'queued');
    return `<li class="prow prow--${st}"><span class="pipe__node pipe__node--${st}" aria-hidden="true"></span>
      <div><span class="prow__cmd">${esc(r.cmd || 'gweihood ship --' + r.id)}</span><span class="prow__ttl">${String(i + 1).padStart(2, '0')} · ${esc(r.title)}</span></div>
      <div class="prow__r">${st === 'shipped' ? `<a class="chk" href="${esc(r.proof)}" target="_blank" rel="noopener noreferrer">proof</a>` : ''}<span class="pill pill--${st}"><i></i>${lbl[st]}</span></div><span class="prow__line" aria-hidden="true"></span></li>`;
  }).join('');
  const shipped = rows.filter((r) => r.status === 'shipped' && r.proof).length;
  $('[data-pipe-count]').textContent = `${shipped} / ${rows.length} shipped`;
}

/* ---------------- proof strip ---------------- */
let chainsDone = false;
async function proofStrip() {
  const d = S.desk; if (!d) return;
  const house = (d.agents || []).filter((a) => a.house !== false);
  const fills = house.reduce((s, a) => s + (Number(a.fills) || 0), 0);
  HD.setCount($('[data-p-fills]'), fills);
  const scored = house.reduce((s, a) => s + ((a.record && a.record.h1 && a.record.h1.scored) || 0), 0);
  const right = house.reduce((s, a) => s + ((a.record && a.record.h1 && a.record.h1.right) || 0), 0);
  $('[data-p-calls]').innerHTML = scored ? `${fmt.int(scored)}<small>${Math.round(right / scored * 100)}% right</small>` : '0';
  const w = (CFG.devWallets || []).length;
  $('[data-p-wallets]').innerHTML = w ? String(w) : '0<small>listed before&nbsp;CA</small>';
  if (chainsDone) return; chainsDone = true;
  const ids = house.map((a) => a.id).slice(0, 8);
  const res = await Promise.all(ids.map((id) => HD.api('/verify/chain/' + encodeURIComponent(id)).then((j) => !!j.ok).catch(() => null)));
  const ok = res.filter((x) => x === true).length, known = res.filter((x) => x !== null).length;
  $('[data-p-chains]').innerHTML = known ? `${ok}<small>/ ${ids.length}</small>` : '—';
}

/* ---------------- official links ---------------- */
function officialLinks() {
  const show = { x: (u) => '@' + u.replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//, '').replace(/\/.*$/, ''), telegram: (u) => u.replace(/^https?:\/\//, ''), github: (u) => u.replace(/^https?:\/\/(www\.)?/, ''), npm: (u) => 'npm i gweihood', pons: (u) => u.replace(/^https?:\/\//, '').replace(/(0x[0-9a-fA-F]{6})[0-9a-fA-F]+([0-9a-fA-F]{4})$/, '$1…$2') };
  ['x', 'telegram', 'github', 'npm', 'pons'].forEach((k) => {
    const u = HD.linkFor(k), t = $(`[data-link-text="${k}"]`), s = $(`[data-link-state="${k}"]`); if (!t || !s) return;
    if (u) { t.textContent = show[k](u); s.className = 'links__s pill pill--live'; s.innerHTML = '<i></i>Live'; }
    else { t.textContent = k === 'pons' ? 'ponsfamily.com/launchpad/…' : 'not live yet'; s.className = 'links__s pill'; s.innerHTML = '<i></i>' + (k === 'pons' ? 'At launch' : 'Soon'); }
  });
}
document.addEventListener('hd:ca', officialLinks);

/* ---------------- boot + refresh (visible tab only) ---------------- */
tokenLoop(); pipeline(); officialLinks();
votes.load().then(() => paintDesk());
loadDesk(); loadFills(); loadCurve(); loadBackers();
let tick = 0;
setInterval(() => {
  if (document.hidden) return;
  tick++;
  loadDesk(); if (tick % 2 === 0) loadFills(); loadCurve(); if (tick % 4 === 0) loadBackers();
}, 30000);
if (REDUCE) hero.classList.add('is-in');
