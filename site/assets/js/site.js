/* GWEIHOOD site runtime (every page, after core.js): the chain heartbeat (one Robinhood Chain poll shared by the page: block,
   gas, tx; the header chip and every live mark pulse on each new block), the live particle mark, reveals (IntersectionObserver +
   CSS, no layout shift), a subtle cursor ring on desktop, and page transitions. Public: window.GWEI.chain.on(fn) → fn({n, gas, tx, live, fresh}). */
(() => {
  'use strict';
  const D = document, CFG = window.GWEIHOOD || {};
  const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FINE = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const $$ = (s, r = D) => [...r.querySelectorAll(s)];
  const G = window.GWEI = window.GWEI || {};

  /* ---------- chain heartbeat ---------- */
  const RPC = (CFG.rpc && CFG.rpc.length ? CFG.rpc : ['https://robinhood-rpc.publicnode.com', 'https://rpc.mainnet.chain.robinhood.com']).slice(0, 3);
  const subs = new Set();
  const chain = G.chain = { last: null, hist: [], on(fn) { subs.add(fn); if (chain.last) fn(chain.last); return () => subs.delete(fn); }, every: 2200 };
  let rpcI = 0, lastN = 0, timer = 0, fails = 0;
  async function rpc(batch) {
    for (let k = 0; k < RPC.length; k++) {
      const url = RPC[(rpcI + k) % RPC.length];
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 6000);
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(batch), signal: ctl.signal });
        if (!r.ok) throw new Error('rpc ' + r.status);
        const j = await r.json(); rpcI = (rpcI + k) % RPC.length;
        return (Array.isArray(j) ? j : [j]).sort((a, b) => a.id - b.id);
      } catch (e) { /* next node */ } finally { clearTimeout(to); }
    }
    throw new Error('rpc');
  }
  async function poll() {
    timer = 0;
    try {
      const [bn, gp, blk] = await rpc([{ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }, { jsonrpc: '2.0', id: 2, method: 'eth_gasPrice', params: [] }, { jsonrpc: '2.0', id: 3, method: 'eth_getBlockByNumber', params: ['latest', false] }]);
      const n = parseInt(bn.result, 16), gas = parseInt(gp.result, 16) / 1e9, tx = blk && blk.result ? blk.result.transactions.length : 0;
      if (!Number.isFinite(n)) throw new Error('bad block');
      const fresh = n !== lastN; lastN = n; fails = 0;
      chain.last = { n, gas, tx, live: true, fresh, at: Date.now() };
      chain.hist.push(gas); if (chain.hist.length > 48) chain.hist.shift();
      paintChip(); subs.forEach((fn) => { try { fn(chain.last); } catch (e) { console.error(e); } });
      if (fresh) pulseMarks();
    } catch (e) {
      fails++;
      chain.last = { ...(chain.last || { n: 0, gas: 0, tx: 0 }), live: false, fresh: false, at: Date.now() };
      paintChip(); subs.forEach((fn) => { try { fn(chain.last); } catch (er) { console.error(er); } });
    }
    if (!D.hidden) timer = setTimeout(poll, fails ? Math.min(30000, chain.every * (1 + fails)) : chain.every);
  }
  const fmtN = (v) => Number(v).toLocaleString('en-US');
  function paintChip() {
    const c = chain.last; if (!c) return;
    $$('[data-chain-block]').forEach((el) => { el.textContent = c.n ? '#' + fmtN(c.n) : '#—'; });
    $$('[data-chain-dot]').forEach((el) => { el.classList.toggle('dot--off', !c.live); });
  }
  D.addEventListener('visibilitychange', () => { if (!D.hidden && !timer) poll(); });

  /* ---------- live mark ---------- */
  const marks = [];
  function pulseMarks() { marks.forEach((m) => m.pulse && m.pulse()); }
  function mountMarks() {
    const els = $$('canvas[data-mark]:not([data-mk])'); if (!els.length) return;
    import('/assets/js/mark.js').then(({ mountMark }) => {
      els.forEach((c) => {
        c.dataset.mk = '1';
        try {
          const big = c.clientWidth > 80;
          const m = mountMark(c, { density: Number(c.dataset.markDensity) || (big ? 1.4 : 0.8), pulseEvery: 0 });
          marks.push(m);
          const b = c.closest('.brand'); if (b) b.classList.add('is-live');
        } catch (e) { /* the static SVG stays */ }
      });
    }).catch(() => {});
  }
  G.mountMarks = mountMarks;

  /* ---------- reveals (CSS transitions; stagger within a group) ---------- */
  function reveals(scope = D) {
    const els = $$('[data-reveal]:not([data-rv])', scope);
    els.forEach((el) => { el.dataset.rv = '1'; });
    if (REDUCE || !('IntersectionObserver' in window)) { els.forEach((el) => el.classList.add('is-in')); return; }
    const io = new IntersectionObserver((es) => {
      const batch = es.filter((e) => e.isIntersecting).map((e) => e.target);
      batch.forEach((el, i) => { el.style.setProperty('--d', (Math.min(i, 6) * 0.07).toFixed(2) + 's'); el.classList.add('is-in'); io.unobserve(el); });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.01 });
    els.forEach((el) => io.observe(el));
  }
  G.reveals = reveals;

  /* ---------- cursor ring (desktop only) ---------- */
  function cursor() {
    if (!FINE || REDUCE) return;
    const c = D.createElement('div'); c.className = 'cur'; c.setAttribute('aria-hidden', 'true'); D.body.appendChild(c);
    let x = -100, y = -100, cx = -100, cy = -100, raf = 0;
    const loop = () => { cx += (x - cx) * 0.22; cy += (y - cy) * 0.22; c.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0)`; raf = Math.abs(x - cx) + Math.abs(y - cy) > 0.3 ? requestAnimationFrame(loop) : 0; };
    addEventListener('pointermove', (e) => {
      x = e.clientX; y = e.clientY; c.classList.add('on');
      const t = e.target.closest && e.target.closest('a, button, [role="tab"], summary, label, select, .ca-copy');
      c.classList.toggle('is-link', !!t);
      if (!raf) raf = requestAnimationFrame(loop);
    }, { passive: true });
    D.addEventListener('pointerleave', () => c.classList.remove('on'));
    addEventListener('pointerdown', () => c.classList.add('is-down'));
    addEventListener('pointerup', () => c.classList.remove('is-down'));
  }

  /* ---------- page transitions ---------- */
  function transitions() {
    if (REDUCE) return;
    D.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest('a[href]'); if (!a || a.target || a.hasAttribute('download') || a.dataset.link || a.dataset.noPt != null) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname.startsWith('/api/') || /\.(json|txt|xml|png|svg|mjs|py)$/.test(url.pathname)) return;
      if (url.pathname === location.pathname && url.search === location.search) return;   // same page (hash links stay instant)
      e.preventDefault();
      D.documentElement.classList.add('pt-out');
      setTimeout(() => { location.href = url.href; }, 260);
    });
    addEventListener('pageshow', (e) => { if (e.persisted) D.documentElement.classList.remove('pt-out'); });
  }

  function boot() {
    mountMarks(); reveals(); cursor(); transitions();
    $$('[data-year]').forEach((el) => { el.textContent = new Date().getUTCFullYear(); });
    poll();
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();
})();
