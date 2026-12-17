/* GWEIHOOD · /dashboard (ES module). Wallet connect (wallet.js + auth.js: logos, EIP-6963 "Detected", install links, phone deep links),
   switch to Robinhood Chain (4663), Logout always visible while connected. Shows the $GWEI balance read on-chain and the tier
   (config holderMin / proMin), the agent this wallet backs (POST /api/back/nonce → personal_sign → POST /api/back), its Follow /
   Fade votes and the Telegram fill alerts. Nothing here moves funds: backing is one signed message, no transaction. */
import { AG, CFG, esc, fmt, votes, ffHtml, wireVotes } from './gw.js?v=9b0b8ea9c7';

const D = document, X = window.BX, W = window.BW, A = window.BA, BC = window.BC, HD = window.HD;
const $ = (s, r = D) => r.querySelector(s), $$ = (s, r = D) => [...r.querySelectorAll(s)];
const S = { bal: null, balErr: null, backing: undefined, board: null, busy: false };
let CA = (window.GWEIHOOD && window.GWEIHOOD.contractAddress) || '';
const ca = () => (/^0x[0-9a-fA-F]{40}$/.test(CA) ? CA : '');
D.addEventListener('hd:ca', (e) => { CA = e.detail || ''; loadBal(); });   // core.js re-reads config.js: the CA appears without a reload
const short = (a) => (a ? a.slice(0, 6) + '…' + a.slice(-4) : '');

/* ---------- wallet panel ---------- */
function paintWallet() {
  const box = $('[data-wallet]'); if (!box) return;
  const on = !!W.addr;
  D.body.classList.toggle('is-conn', on);
  if (!on) {
    box.innerHTML = `<span class="hud__t">wallet · not connected</span>
      <p class="db-w__t">Connect a wallet to see your tier, back an agent and keep your follows.</p>
      <div class="db-wl">${W.options().slice(0, 5).map((w) => `<button class="db-wl__i${w.detected ? ' is-det' : ''}" type="button" data-connect><img src="${esc(w.icon)}" alt="" width="28" height="28"><b>${esc(w.name)}</b><small>${w.detected ? 'Detected' : W.mobile && w.known && w.known.deep ? 'Open app' : 'Install'}</small></button>`).join('')}</div>
      <p class="fine">Connecting shares your address only. It is not a signature and sends nothing. Gweihood never asks for a seed phrase.</p>`;
    return;
  }
  const net = W.provider && W.chainId != null && !W.onChain();
  box.innerHTML = `<span class="hud__t">wallet · connected</span>
    <div class="db-w__row"><img src="${esc((W.wallet && W.wallet.icon) || '/assets/wallets/wallet-connect.svg?v=eef5dee075')}" alt="" width="40" height="40"><div><b class="mono">${esc(short(W.addr))}</b><small>${esc((W.wallet && W.wallet.name) || 'Wallet')} · ${W.onChain() ? 'Robinhood Chain' : W.provider ? 'other network' : 'not attached'}</small></div>
    <button class="btn btn--red btn--sm db-out" type="button" data-logout><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/></svg>Logout</button></div>
    ${net ? '<div class="db-net"><span>Your wallet is on another network.</span><button class="btn btn--pri btn--xs" type="button" data-switch>Switch to Robinhood Chain</button></div>' : ''}
    ${!W.provider ? '<div class="db-net"><span>We remember the address, but the wallet is locked or not sharing it.</span><button class="btn btn--gh btn--xs" type="button" data-connect>Reconnect</button></div>' : ''}
    <a class="link fine" href="${esc((CFG.explorer || 'https://robinhoodchain.blockscout.com').replace(/\/$/, ''))}/address/${esc(W.addr)}" target="_blank" rel="noopener">See this address on the explorer →</a>`;
}

/* ---------- balance + tier ---------- */
async function loadBal() {
  S.bal = null; S.balErr = null;
  const token = ca();
  if (W.addr && token && BC) {
    try { const r = await BC.balances([W.addr], [token]); const row = r[W.addr.toLowerCase()] || { t: {} }; const raw = row.t[token] || 0n; S.bal = Number(raw / 10n ** 12n) / 1e6; }
    catch (e) { S.balErr = e; }
  }
  paintTier();
}
function paintTier() {
  const box = $('[data-tier]'); if (!box) return;
  const hm = Number(CFG.holderMin) || 1000000, pm = Number(CFG.proMin) || 5000000, token = ca();
  const b = S.bal, tier = b == null ? null : b >= pm ? 'Pro' : b >= hm ? 'Holder' : 'Free';
  const pct = b == null ? 0 : Math.min(100, (b / pm) * 100);
  box.innerHTML = `<div class="db-big"><small class="lbl">$GWEI balance</small><b class="mono">${!W.addr ? '–' : !token ? 'not live yet' : b == null ? (S.balErr ? 'RPC busy' : '…') : fmt.int(Math.floor(b))}</b><span class="pill ${tier === 'Pro' || tier === 'Holder' ? 'pill--live' : ''}"><i></i>${tier || (W.addr ? 'Visitor' : 'Connect')}</span></div>
    <div class="db-bar" role="img" aria-label="Progress to Pro"><i style="width:${pct}%"></i><span style="left:${(hm / pm) * 100}%"></span></div>
    <dl class="db-tiers"><div><dt>Holder</dt><dd>${fmt.int(hm)}+</dd><p>Real-time fills and alerts. More Ask and Studio a day.</p></div><div><dt>Pro</dt><dd>${fmt.int(pm)}+</dd><p>Everything in Holder, with the biggest daily limits.</p></div></dl>
    <p class="fine">${token ? 'Read on-chain from Robinhood Chain when you open this page. Nothing to stake, nothing to lock.' : 'The token is not live yet. Tiers switch on by themselves once $GWEI exists; until then everyone sees the 15 min delayed feed.'}</p>`;
}

/* ---------- back an agent ---------- */
async function loadBacking() {
  try { S.board = await HD.api('/backers'); } catch (e) { S.board = null; }
  if (W.addr) { try { const j = await HD.api('/backers/' + W.addr.toLowerCase(), { fallback: false }); S.backing = j.agent || null; } catch (e) { S.backing = undefined; } }
  else S.backing = undefined;
  paintBack();
}
function paintBack() {
  const box = $('[data-back]'); if (!box) return;
  const live = S.board && S.board.token && S.board.token.live;
  const w = Object.fromEntries(((S.board && S.board.agents) || []).map((a) => [a.id, a]));
  box.innerHTML = `<div class="db-ags">${AG.list.map((a) => `<button class="db-ag${S.backing === a.id ? ' is-on' : ''}" type="button" data-back-id="${a.id}" ${!W.addr || S.busy ? 'disabled' : ''} aria-pressed="${S.backing === a.id}"><span class="ag-ic${a.ai ? ' ag-ic--alpha' : ''}">${a.icon}</span><b>${esc(a.name)}</b><small>${w[a.id] ? fmt.int(w[a.id].wallets) + ' wallet' + (w[a.id].wallets === 1 ? '' : 's') : '0 wallets'}</small></button>`).join('')}</div>
    <p class="db-backline">${!W.addr ? 'Connect a wallet to back an agent.' : S.backing ? `You back <b>${esc(AG.name(S.backing))}</b>. <button class="link" type="button" data-back-id="none">Stop backing</button>` : S.backing === null ? 'You do not back an agent yet. Pick one above and sign once.' : 'Your backing could not be read right now.'}</p>
    <p class="fine">One signed message, no transaction, no fee. Weight = your $GWEI balance, read on-chain when the board is viewed${live ? '' : ' (every weight is 0 until the token is live)'}. No rewards.</p>`;
}
async function back(agent) {
  if (!W.addr || S.busy) return;
  if (!W.provider) { await A.openConnect(); if (!W.provider) return; }
  S.busy = true; paintBack();
  try {
    const n = await HD.api('/back/nonce', { method: 'POST', body: { address: W.addr, agent }, fallback: false });
    const signature = await W.provider.request({ method: 'personal_sign', params: [n.message, W.addr] });
    await HD.api('/back', { method: 'POST', body: { address: W.addr, nonce: n.nonce, signature }, fallback: false });
    HD.toast(agent === 'none' ? 'You stopped backing.' : `Signed. You back ${AG.name(agent)}.`);
    S.backing = agent === 'none' ? null : agent;
  } catch (e) {
    const m = e && (e.code === 4001 || /reject|denied/i.test(e.message || '')) ? 'Signature cancelled. Nothing was sent.' : e && (e.code === 'ENGINE_OFFLINE' || e.status === 503 || e.status === 0) ? 'Backing opens when the engine is live.' : (e && e.message) || 'Could not back right now.';
    HD.toast(m);
  }
  S.busy = false; loadBacking();
}

/* ---------- follows + alerts ---------- */
function paintFollows() {
  const box = $('[data-follows]'); if (!box) return;
  const alerts = (HD.linkFor && HD.linkFor('alerts')) || (CFG.links && CFG.links.alerts) || '';
  box.innerHTML = `<ul class="db-fl">${AG.list.map((a) => `<li><a class="db-fl__a" href="/agents/${a.id}"><span class="ag-ic${a.ai ? ' ag-ic--alpha' : ''}">${a.icon}</span><b>${esc(a.name)}</b></a>${ffHtml({ id: a.id })}${alerts ? `<a class="btn btn--gh btn--xs" href="${esc(alerts + (/\?/.test(alerts) ? '&' : '?') + 'start=' + a.id)}" target="_blank" rel="noopener">Alerts</a>` : '<a class="btn btn--gh btn--xs" href="#" data-link="alerts" data-soon="1">Alerts</a>'}</li>`).join('')}</ul>
    <p class="fine">${votes.remote ? 'Votes count on the public board.' : 'Votes are kept in this browser until the engine counts them.'} ${alerts ? 'Alerts arrive in a private chat with the Gweihood bot, 15 min after each fill. Holders get them the moment a fill is signed: link the chat to this account.' : 'Alerts open once the Gweihood bot is live.'}</p>
    ${alerts ? `<div class="db-tg" data-tgbox>${S.tg ? `<a class="btn btn--line btn--xs" href="${esc(alerts + (/\?/.test(alerts) ? '&' : '?') + 'start=' + S.tg)}" target="_blank" rel="noopener">Open the bot to finish</a><span class="fine">One tap in Telegram. The code works for 15 min.</span>` : '<button class="btn btn--gh btn--xs" type="button" data-tglink>Link Telegram</button><span class="fine">One signed message to sign in, no transaction.</span>'}</div>` : ''}`;
}
async function tgLink(btn) {
  if (S.busy) return; S.busy = true; btn.disabled = true;
  try {
    await A.ensure('Sign in to link your Telegram alerts to this account.');
    const j = await X.api('/tg/link', { method: 'POST', body: {}, auth: true, fallback: false });
    S.tg = j && j.start; paintFollows();
  } catch (e) {
    const m = e && (e.code === 4001 || e.code === 'CLOSED' || /reject|denied/i.test(e.message || '')) ? 'Cancelled. Nothing was sent.' : (e && e.message) || 'Could not link right now.';
    HD.toast(m); btn.disabled = false;
  }
  S.busy = false;
}

function boot() {
  wireVotes(D.body, paintFollows);
  D.addEventListener('click', async (e) => {
    const tl = e.target.closest('[data-tglink]'); if (tl && !tl.disabled) { e.preventDefault(); tgLink(tl); return; }
    if (e.target.closest('[data-connect]')) { e.preventDefault(); await A.openConnect(); return; }
    if (e.target.closest('[data-logout]')) { e.preventDefault(); await W.logout(); HD.toast('Logged out. Your wallet is disconnected from Gweihood.'); return; }
    if (e.target.closest('[data-switch]')) { e.preventDefault(); const ok = await W.switchChain(); if (!ok) HD.toast('Your wallet did not switch. Open it and pick Robinhood Chain.'); paintWallet(); return; }
    const b = e.target.closest('[data-back-id]'); if (b && !b.disabled) { e.preventDefault(); const id = b.dataset.backId; back(id === S.backing ? 'none' : id); }
  });
  W.on(() => { paintWallet(); loadBal(); loadBacking(); });
  paintWallet(); paintTier(); paintBack(); paintFollows();
  W.restore().then(() => { paintWallet(); loadBal(); loadBacking(); });
  votes.load().then(paintFollows);
  if (window.GWEI && window.GWEI.reveals) window.GWEI.reveals();
}
if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();
