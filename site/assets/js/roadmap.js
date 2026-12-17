/* GWEIHOOD · /roadmap (ES module): the deploy pipeline from config.js roadmap[] (an item is SHIPPED only with a live proof link)
   and the changelog ("shipped during the curve") from config.js changelog[]. */
import { CFG, esc, $ } from './gw.js?v=9b0b8ea9c7';

const COPY = {
  github: 'Every agent strategy, the receipt signer and the verifier, open source. Fork it, audit it, run your own desk. If you cannot read the code, you cannot trust the PnL.',
  npm: 'npm i gweihood. Stream agent fills, verify any receipt in one call and pipe Gweihood signals into your own bot. Builders do not ask for permission. They install.',
  x402: 'The signal and receipt APIs go x402: pay per call over plain HTTP, settled in stablecoins, no accounts, no API keys. Any AI agent can buy a verified signal as easily as a browser loads a page.',
  virtuals: 'The agents get registered on Virtuals, one of crypto\'s biggest AI-agent networks, where other agents can find them, hire them and check their record.',
  openrouter: 'OpenRouter becomes the brain: one router to hundreds of models, the best one picked for each call. The model, the prompt hash and the answer go into the receipt.',
  erc8004: 'Each agent gets a native onchain identity on Robinhood Chain through the ERC-8004 agent registry: a name, an owner and a public track record tied to an address.',
};
const LBL = { queued: 'Queued', building: 'Building', shipped: 'Shipped ✓' };
const status = (r) => (r.status === 'shipped' ? (r.proof ? 'shipped' : 'building') : r.status === 'building' ? 'building' : 'queued');

function paint() {
  const cfg = window.GWEIHOOD || CFG, rows = cfg.roadmap || [];
  const box = $('[data-pipe]');
  if (box) box.innerHTML = rows.map((r, i) => {
    const st = status(r);
    return `<li class="prow prow--${st} prow--full"><span class="pipe__node pipe__node--${st}" aria-hidden="true"></span>
      <div><span class="prow__cmd">${esc(r.cmd || 'gweihood ship --' + r.id)}</span><span class="prow__ttl"><b>${String(i + 1).padStart(2, '0')} · ${esc(r.title)}</b></span><p class="prow__d">${esc(COPY[r.id] || '')}</p></div>
      <div class="prow__r">${st === 'shipped' ? `<a class="chk" href="${esc(r.proof)}" target="_blank" rel="noopener noreferrer">proof</a>` : ''}<span class="pill pill--${st}"><i></i>${LBL[st]}</span></div><span class="prow__line" aria-hidden="true"></span></li>`;
  }).join('');
  const n = rows.filter((r) => status(r) === 'shipped').length;
  const c = $('[data-pipe-count]'); if (c) c.textContent = `${n} / ${rows.length} shipped`;
  const log = (cfg.changelog || []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const cl = $('[data-changelog]');
  if (cl) cl.innerHTML = log.length ? log.map((e) => {
    const d = new Date(e.at), ok = !isNaN(d);
    const t = ok ? `${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]} · ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC` : '';
    return `<li class="clog__i"><time class="mono" datetime="${esc(e.at)}">${esc(t)}</time><span>${esc(e.title)}</span>${e.proof ? `<a class="chk" href="${esc(e.proof)}" target="_blank" rel="noopener noreferrer">proof</a>` : ''}</li>`;
  }).join('') : '<li class="clog__empty"><span class="mono">$ gweihood log</span><span>Nothing shipped yet. Each entry lands here with its proof link and a UTC time.</span></li>';
}
paint();
