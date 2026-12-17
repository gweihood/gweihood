/* GWEIHOOD $GWEI trade pops (every page). Classic script, after core.js.
   REAL Pons trades only: /api/pons/trades (site worker, 15 s cache). Nothing runs before the CA is set (config.js
   contractAddress, watched live by core.js), and there is no demo mode: no trade, no pop. Buys and sells both show (honest);
   a WHALE tag from config.whaleEth (default 0.1 ETH). Small, dismissible, rate-limited, never over the /app tab bar; the mute
   choice is remembered (localStorage gwei:pops). Each new batch also fires "gwei:pons-trades" so migration meters refresh. */
(() => {
  'use strict';
  const D = document, HD = window.HD, CFG = window.GWEIHOOD || {};
  const KEY = 'gwei:pops';
  const WHALE = Number(CFG.whaleEth) > 0 ? Number(CFG.whaleEth) : 0.1;
  const EXP = (CFG.explorer || 'https://robinhoodchain.blockscout.com').replace(/\/$/, '');
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const muted = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'true') === false; } catch (e) { return false; } };
  const setMuted = (m) => { try { localStorage.setItem(KEY, JSON.stringify(!m)); } catch (e) {} };
  const ADDR = /^0x[0-9a-fA-F]{40}$/;
  const S = { timer: 0, seen: new Set(), primed: false, queue: [], last: 0, box: null, live: false };
  const keyOf = (t) => [t.tx, t.side, t.wallet, t.eth].join(':');
  // the live config CA only: a ?ca= preview address never starts pops
  const caNow = () => { const q = new URLSearchParams(location.search).get('ca'); const c = q ? (CFG.contractAddress || '') : ((HD && HD.state && HD.state.ca) || ''); return ADDR.test(c) ? c : ''; };

  async function poll() {
    clearTimeout(S.timer);
    if (!caNow()) { S.live = false; return; }   // before the CA: no request, no pop
    if (!D.hidden) {
      try {
        const r = await fetch('/api/pons/trades?limit=12', { cache: 'no-store', headers: { accept: 'application/json' } });
        const j = r.ok ? await r.json() : null;
        if (j && j.live && Array.isArray(j.items)) {
          S.live = true;
          const items = j.items.filter((t) => t && (t.side === 'buy' || t.side === 'sell') && Number(t.eth) > 0);
          const fresh = items.filter((t) => !S.seen.has(keyOf(t)));
          fresh.forEach((t) => S.seen.add(keyOf(t)));
          if (S.primed && fresh.length) {
            D.dispatchEvent(new CustomEvent('gwei:pons-trades', { detail: fresh }));
            if (!muted()) { fresh.slice().reverse().forEach((t) => S.queue.push(t)); pump(); }
          }
          S.primed = true;   // the first read only marks what already happened: a page load never replays old trades
        }
      } catch (e) { /* offline: try again later */ }
    }
    S.timer = setTimeout(poll, 15000);
  }
  function host() {
    if (S.box) return S.box;
    S.box = D.createElement('div'); S.box.className = 'gx-pops'; S.box.setAttribute('role', 'status'); S.box.setAttribute('aria-live', 'polite'); S.box.setAttribute('aria-label', '$GWEI trades on Pons');
    D.body.appendChild(S.box);
    S.box.addEventListener('click', (e) => {
      const x = e.target.closest('[data-pop-x]'); if (x) { drop(x.closest('.gx-pop')); return; }
      if (e.target.closest('[data-pop-mute]')) { setMuted(true); S.queue.length = 0; S.box.querySelectorAll('.gx-pop').forEach(drop); if (HD && HD.toast) HD.toast('Trade pops muted. Turn them back on in search (Ctrl K or ⌘K).'); }
    });
    return S.box;
  }
  // at most one new pop every 2.5 s and three on screen; a backlog folds into one honest "+N more" line
  function pump() {
    if (!S.queue.length) return;
    const wait = 2500 - (Date.now() - S.last);
    if (wait > 0) { setTimeout(pump, wait); return; }
    const box = host();
    // make room first (older pops leave before the new one lands, so nothing slides): phones one at a time, else three
    const max = matchMedia('(max-width: 760px)').matches ? 1 : 3, live = [...box.children].filter((x) => !x._gone), extra = live.length - (max - 1);
    if (extra > 0) live.slice(0, extra).forEach((x) => drop(x, true));
    if (S.queue.length > 4) { const n = S.queue.length - 1; const t = S.queue.pop(); S.queue.length = 0; show(t, n); }
    else show(S.queue.shift());
    S.last = Date.now();
    if (S.queue.length) setTimeout(pump, 2500);
  }
  function show(t, more) {
    const sell = t.side === 'sell', eth = Number(t.eth), whale = eth >= WHALE;
    const who = t.wallet && ADDR.test(t.wallet) ? t.wallet.slice(0, 6) + '…' + t.wallet.slice(-4) : 'A wallet';
    const el = D.createElement('div'); el.className = `gx-pop gx-pop--${sell ? 'sell' : 'buy'}${whale ? ' is-whale' : ''}`;
    el.innerHTML = `<span class="gx-pop__s">${sell ? 'SELL' : 'BUY'}</span>
      <div class="gx-pop__b"><p><b class="mono">${esc(who)}</b> ${sell ? 'sold' : 'bought'} <b class="mono">${eth.toFixed(eth >= 1 ? 3 : 4)} ETH</b>${whale ? '<span class="gx-pop__w">Whale</span>' : ''}</p>
        <small>${t.tokens ? Math.round(Number(t.tokens)).toLocaleString('en-US') + ' $GWEI · ' : ''}on Pons${t.tx ? ` · <a href="${EXP}/tx/${esc(t.tx)}" target="_blank" rel="noopener noreferrer">tx ↗</a>` : ''}${more ? ` · +${more} more just now` : ''}</small></div>
      <div class="gx-pop__a"><button type="button" data-pop-x aria-label="Dismiss"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button><button type="button" class="gx-pop__m" data-pop-mute>Mute</button></div>`;
    host().appendChild(el);
    requestAnimationFrame(() => el.classList.add('on'));
    let left = 6500, t0 = Date.now(), tm = setTimeout(() => drop(el), left);
    el.addEventListener('mouseenter', () => { clearTimeout(tm); left -= Date.now() - t0; });
    el.addEventListener('mouseleave', () => { t0 = Date.now(); tm = setTimeout(() => drop(el), Math.max(1500, left)); });
  }
  function drop(el, now) {
    if (!el || el._gone) return; el._gone = true;
    el.classList.remove('on');
    setTimeout(() => el.remove(), now ? 0 : 260);
  }
  D.addEventListener('hd:ca', () => { S.primed = false; S.seen.clear(); poll(); });
  D.addEventListener('visibilitychange', () => { if (!D.hidden && caNow()) poll(); });
  D.addEventListener('gwei:pops', (e) => { if (!e.detail) { S.queue.length = 0; if (S.box) S.box.querySelectorAll('.gx-pop').forEach(drop); } });
  const start = () => setTimeout(poll, 1200);
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start); else start();
  window.GWPOPS = { get live() { return S.live; }, muted, setMuted };
})();
