/* GWEIHOOD: docs (+ docs/verify), the token page and the 404: section scroll-spy, mobile section menu, entrance, plans from
   /api/plans (config thresholds until it answers), supply from config. */
(() => {
  'use strict';
  const start = () => {
    const H = window.HD; if (!H) return setTimeout(start, 30);
    const R = window.HDR || null;
    const { $, $$ } = H;

    /* scroll-spy: highlight the section in view in the left nav and the mobile menu */
    const secs = $$('.art section[id]');
    const links = $$('.dside a[href^="#"], .dmenu a[href^="#"]');
    if (secs.length && links.length && 'IntersectionObserver' in window) {
      const vis = new Map();
      const paint = () => { const cur = secs.find((s) => vis.get(s.id)); if (cur) links.forEach((a) => a.classList.toggle('is-on', a.getAttribute('href') === '#' + cur.id)); };
      const io = new IntersectionObserver((es) => { es.forEach((e) => vis.set(e.target.id, e.isIntersecting)); paint(); }, { rootMargin: '-90px 0px -55% 0px' });
      secs.forEach((s) => io.observe(s));
    }
    /* entrance (token page, 404) */
    if (!H.REDUCE && window.gsap && $('[data-hero]')) window.gsap.from('[data-hero]', { y: 24, opacity: 0, duration: 1.1, ease: 'expo.out', stagger: 0.07, delay: 0.05, clearProps: 'transform,opacity' });
    /* the mobile section menu closes after a pick */
    const dm = $('.dmenu'); if (dm) dm.addEventListener('click', (e) => { if (e.target.closest('a')) dm.open = false; });
    /* supply from config */
    $$('[data-supply]').forEach((el) => { if (H.CFG.supply) el.textContent = H.CFG.supply; });
    if (!R) return;
    /* plans: config thresholds first, the engine's numbers when /api/plans answers */
    function paint(tiers) {
      tiers.forEach((t) => {
        const L = t.limits || { asks: t.questions, agents: t.agents, reviews: t.review ? 1 : 0 };
        $$(`[data-tier-min="${t.id}"]`).forEach((el) => { if (t.min) el.textContent = el.closest('td') ? R.compact(t.min) + '+' : `Hold ${R.compact(t.min)}+ $GWEI`; });
        const ul = $(`[data-tier-list="${t.id}"]`);
        if (ul && L.asks != null) {
          ul.innerHTML = [
            `${R.num(L.asks)} questions to the desk a day`,
            `${R.num(L.agents)} live agent${L.agents === 1 ? '' : 's'} on the desk`,
            L.exams != null ? `${R.num(L.exams)} exams a day in the Studio` : '',
            L.reviews ? `AI reviews of your entries${L.reviews > 1 ? ` (${R.num(L.reviews)} a day)` : ''}` : 'The full board, every trade explained',
          ].filter(Boolean).map((x) => `<li>${H.esc(x)}</li>`).join('');
        }
      });
      const rows = $('[data-plans-rows]');
      if (rows) rows.innerHTML = tiers.map((t) => { const L = t.limits || { asks: t.questions, agents: t.agents, reviews: t.review ? 1 : 0 }; return `<tr><td>${H.esc(t.id[0].toUpperCase() + t.id.slice(1))}</td><td>${t.min ? R.compact(t.min) + '+' : 'Nothing'}</td><td>${R.num(L.asks)}</td><td>${R.num(L.agents)}</td><td>${L.reviews ? 'Yes' : 'No'}</td></tr>`; }).join('');
    }
    paint(R.TIERS);
    H.api('/plans', { timeout: 10000, fallback: false }).then((j) => { if (j && Array.isArray(j.tiers)) paint(j.tiers); }).catch(() => {});
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
