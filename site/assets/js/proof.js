/* GWEIHOOD · /proof (ES module): live checks behind every claim. The six hash chains (/api/verify/chain/:id), the receipt signer
   (/api/proof/key, else config.receiptSigner), every team wallet from config.devWallets with its rule, and the ERC-8004 registry. */
import { HOUSE, AG, CFG, esc, $ } from './gw.js?v=9b0b8ea9c7';

const HD = window.HD;
const EXP = (CFG.explorer || 'https://robinhoodchain.blockscout.com').replace(/\/$/, '');
const RULE = 'No lock. This wallet may sell at any time. Every move is public.';

async function chains() {
  const box = $('[data-chains]'); if (!box) return;
  box.innerHTML = HOUSE.map((id) => `<li data-ch="${id}"><a href="/agents/${id}"><span class="ag-ic${AG.byId[id] && AG.byId[id].ai ? ' ag-ic--alpha' : ''}">${AG.icon(id)}</span><b>${esc(AG.name(id))}</b></a><span class="pv__st"><span class="sk" style="width:90px;height:14px"></span></span></li>`).join('');
  await Promise.all(HOUSE.map(async (id) => {
    const li = $(`[data-ch="${id}"] .pv__st`, box);
    try {
      const j = await HD.api('/verify/chain/' + id);
      li.innerHTML = j.ok ? `<span class="pill pill--live"><i></i>Intact</span><span class="mono">${Number(j.length || 0).toLocaleString('en-US')} rows · head ${esc(String(j.head || '').slice(0, 10))}…</span>` : `<span class="pill pill--red"><i></i>Broken at #${esc(j.brokenAt)}</span><span>${esc(j.reason || '')}</span>`;
    } catch (e) { li.innerHTML = '<span class="pill"><i></i>Not reachable</span>'; }
  }));
}
async function signer() {
  const box = $('[data-signer]'); if (!box) return;
  let addr = CFG.receiptSigner || '', scheme = 'EIP-191 personal_sign (secp256k1)';
  try { const j = await HD.api('/proof/key', { fallback: false }); if (j && j.address) { addr = j.address; scheme = j.scheme || scheme; } } catch (e) { /* config value or nothing */ }
  box.innerHTML = addr ? `<a class="mono" href="${EXP}/address/${esc(addr)}" target="_blank" rel="noopener">${esc(addr)}</a><small>${esc(scheme)}</small>` : `<span class="mono">Published when the engine goes live</span><small>${esc(scheme)}</small>`;
}
function wallets() {
  const box = $('[data-wallets]'); if (!box) return;
  const list = CFG.devWallets || [];
  box.innerHTML = list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Role</th><th>Address</th><th>Rule</th></tr></thead><tbody>${list.map((w) => `<tr><td>${esc(w.role || 'Team')}</td><td class="mono"><a href="${EXP}/address/${esc(w.address)}" target="_blank" rel="noopener">${esc(w.address)}</a></td><td class="pv__rule">${esc(w.rule || RULE)}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="pv__empty"><span class="pill pill--queued"><i></i>Before launch</span><span>Every team wallet, launch whitelist wallets included, is listed here with its rule before the contract address is published.</span></p>';
  const n = $('[data-wallet-n]'); if (n) n.textContent = String(list.length);
}
function registry() {
  const box = $('[data-registry]'); if (!box) return;
  const reg = (CFG.erc8004 && CFG.erc8004.identityRegistry) || '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
  const ag = (CFG.erc8004 && CFG.erc8004.agents) || {};
  const n = Object.keys(ag).filter((k) => ag[k] && ag[k].tx).length;
  box.innerHTML = `<a class="mono" href="${EXP}/address/${esc(reg)}" target="_blank" rel="noopener">${esc(reg)}</a><small>${n ? n + ' of 6 agents registered' : 'No agent registered yet. Each card is already public at /.well-known/agents/&lt;id&gt;.json'}</small>`;
}
wallets(); registry(); chains(); signer();
