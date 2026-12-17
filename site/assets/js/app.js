/* GWEIHOOD — /app shell: hash router (#desk · #agent/<id> · #ask[/SYM] · #studio[/preset] · #swap · #account), header with
   account chip + Logout always visible while connected, wrong-network banner, EXAMPLE banner on previews, first-visit connect
   modal (dismissable: the desk is public), reload-safe session. Views register on window.BAPP.views. */
(() => {
  'use strict';
  const X = window.BX, W = window.BW, A = window.BA, BD = window.BD, { $, $$, esc } = X;
  const APP = window.BAPP = window.BAPP || { views: {} };
  const VIEWS = ['desk', 'markets', 'arena', 'agent', 'ask', 'studio', 'swap', 'account'];
  let cur = null;

  function parse() {
    const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    const q = new URLSearchParams(location.search);
    if (!h && q.get('agent')) return { view: 'agent', arg: q.get('agent') };
    const [v, ...rest] = h.split('/');
    return { view: VIEWS.includes(v) ? v : 'desk', arg: rest.join('/') || null };
  }
  APP.go = (view, arg) => { const h = '#' + view + (arg ? '/' + encodeURIComponent(arg) : ''); if (location.hash === h) route(); else location.hash = h; };

  function route() {
    const r = parse();
    const same = cur && cur.view === r.view && cur.arg === r.arg;
    if (cur && !same) { const v = APP.views[cur.view]; if (v && v.leave) try { v.leave(); } catch (e) { console.error(e); } }
    document.body.dataset.view = r.view;
    $$('[data-v]').forEach((s) => { s.hidden = s.dataset.v !== r.view; });
    $$('[data-nav]').forEach((a) => { const on = a.dataset.nav === r.view || (r.view === 'agent' && a.dataset.nav === 'desk'); a.classList.toggle('is-on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const titles = { desk: 'The desk', markets: 'Markets', arena: 'Arena · Beat the desk', agent: 'Agent', ask: 'Ask the desk', studio: 'Studio', swap: 'Swap', account: 'Account' };
    document.title = (titles[r.view] || 'App') + ' · Gweihood';
    const el = $('#v-' + r.view), v = APP.views[r.view];
    if (!same) { if (v) { try { v.render(el, r.arg); } catch (e) { console.error(e); el.innerHTML = X.errorBox(e, () => route()); } } window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' }); }
    cur = r;
  }
  addEventListener('hashchange', route);

  /* ---------- header + banners ---------- */
  function paintHeader() {
    const on = !!W.addr;
    $$('[data-connect]').forEach((b) => { b.hidden = on; });
    $('[data-acct]').hidden = !on;
    if (on) {
      $('[data-short]').textContent = X.short(W.addr);
      const s = A.session();
      $('[data-acct-sub]').textContent = s ? 'Signed in' : W.provider ? 'Connected' : 'Not attached';
      const ic = $('[data-wicon]'); if (W.wallet && W.wallet.icon) ic.src = W.wallet.icon;
    }
    $('[data-wrongnet]').hidden = !(on && W.provider && W.chainId != null && !W.onChain());
    $('[data-noprov]').hidden = !(on && !W.provider);
  }
  X.on('example', (v) => { $('[data-example]').hidden = !v; });
  document.addEventListener('click', async (e) => {
    if (e.target.closest('[data-connect]')) { e.preventDefault(); await A.openConnect(); }
    else if (e.target.closest('[data-logout]')) { e.preventDefault(); await W.logout(); X.toast('Logged out. Your wallet is disconnected from Gweihood.'); }
    else if (e.target.closest('[data-switch]')) { e.preventDefault(); const ok = await W.switchChain(); if (!ok) X.toast('Your wallet did not switch. Open it and pick Robinhood Chain.', 'warn'); paintHeader(); }
    else if (e.target.closest('[data-reconnect]')) { e.preventDefault(); await A.openConnect(); }
  });
  W.on((t) => { paintHeader(); X.emit('wallet', t); });
  A.on(() => { paintHeader(); X.emit('session'); });

  /* ---------- next tick in the header ---------- */
  let tickAt = null;
  X.on('tick', (d) => { tickAt = d && d.nextTick ? X.ms(d.nextTick) : null; paintTick(); });
  function paintTick() {
    const el = $('[data-tick]'); if (!el) return;
    if (!tickAt) { el.hidden = true; return; }
    el.hidden = false; const left = tickAt - Date.now();
    el.innerHTML = `<i></i>Next tick ${left > 0 ? 'in ' : ''}<b class="mono">${left > 0 ? X.until(tickAt).replace('in ', '') : 'due'}</b>`;
  }
  setInterval(paintTick, 1000);

  /* ---------- boot ---------- */
  async function boot() {
    paintHeader();
    const had = await W.restore();
    paintHeader();
    route();
    // first visit: offer to connect (the desk stays public; the modal can be dismissed)
    if (!had && !X.store.sget('gweihood:asked') && !/[?&]noconnect=1/.test(location.search)) {
      X.store.sset('gweihood:asked', 1);
      setTimeout(() => { if (!W.addr) A.openConnect({ browse: true, title: 'Connect wallet', text: 'Connect to ask the desk, deploy your own agent and swap. Connecting shares your address only. The desk is public: you can also look around first.' }); }, 500);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) X.emit('visible'); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
