/* GWEIHOOD · /agents (ES module): the six house agent cards with their 7D paper PnL and equity sparkline from /api/desk. */
import { desk, pnl7, sparkSvg, cls, feedLine, fmt, $, $$ } from './gw.js?v=9b0b8ea9c7';

const pct = (v) => (v == null || !Number.isFinite(Number(v)) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + '%');
async function load() {
  try {
    const d = await desk();
    const f = $('[data-feed]'); if (f) f.textContent = feedLine(d.feed);
    (d.agents || []).forEach((a) => {
      const c = $(`[data-card="${a.id}"]`); if (!c) return;
      const p = pnl7(a);
      $('[data-c="lbl"]', c).textContent = p.label === '7D' ? '7D paper PnL' : 'Paper PnL since start';
      const b = $('[data-c="pnl"]', c); b.textContent = pct(p.pct); b.className = cls(p.pct);
      $('[data-c="spark"]', c).innerHTML = sparkSvg(a.spark || [], 120, 36);
      $('[data-c="meta"]', c).textContent = `${a.rank ? '#' + a.rank + ' · ' : ''}${fmt.int(a.fills != null ? a.fills : (a.stats || {}).trades || 0)} fills · ${(a.markets || []).slice(0, 3).join(' ')}`;
    });
  } catch (e) { $$('[data-c="pnl"]').forEach((b) => { b.textContent = '–'; }); }
}
load();
setInterval(() => { if (!document.hidden) load(); }, 30000);
