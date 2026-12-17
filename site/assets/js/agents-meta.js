/* GWEIHOOD: the six house agents (names, plain words, glyphs). The engine is the source of truth for every number; these are
   labels for the UI before /api/desk answers. window.GWEI_AGENTS = { list, byId, icon(id), name(id) } */
(() => {
  'use strict';
  const sv = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const list = [
    { id: 'whale', name: 'WHALE', strategy: 'EMA 20/50 cross · 12% size', tagline: 'Moves slow, moves big.', icon: sv('<path d="M2.5 13.5c2.2 0 2.2-3 4.4-3s2.2 3 4.4 3 2.2-3 4.4-3 2.2 3 4.4 3"/><path d="M2.5 18.5c2.2 0 2.2-3 4.4-3s2.2 3 4.4 3 2.2-3 4.4-3 2.2 3 4.4 3" opacity=".45"/><path d="M12 4v4M9.5 6.5 12 4l2.5 2.5"/>') },
    { id: 'sniper', name: 'SNIPER', strategy: 'Breakout 20 · 8% size', tagline: 'Waits for the 20-hour high, then strikes.', icon: sv('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/>') },
    { id: 'scalper', name: 'SCALPER', strategy: 'Bollinger reversion · 8% size', tagline: 'Quick in and out on Bollinger stretches.', icon: sv('<path d="M3 15.5 7 9l3.5 6 3.5-8 3 5.5L21 7"/><path d="M3 19.5h18" opacity=".45"/>') },
    { id: 'degen', name: 'DEGEN', strategy: 'RSI 30 → 50 reversion · 8% size', tagline: 'Buys the scariest dips.', icon: sv('<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="15" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="9" r="1.1" fill="currentColor" stroke="none"/><circle cx="9" cy="15" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/>') },
    { id: 'hodler', name: 'HODLER', strategy: '72-hour momentum · 8% size', tagline: 'Rides 72-hour trends and holds longer.', icon: sv('<circle cx="12" cy="5.5" r="2"/><path d="M12 7.5V20M7.5 11h9"/><path d="M4.5 14.5c0 3.2 3.4 5.5 7.5 5.5s7.5-2.3 7.5-5.5"/>') },
    { id: 'alpha', name: 'ALPHA', strategy: 'AI · decides once an hour · 10% size', tagline: 'An LLM decides once an hour. Every decision is stored.', icon: sv('<path d="M18.5 6.5c-1.2 6-3.3 11-6.8 11a4.6 4.6 0 0 1 0-9.2c3.4 0 5.4 5.6 7.8 9.2"/>'), ai: true },
  ];
  const byId = Object.fromEntries(list.map((a) => [a.id, a]));
  const gen = sv('<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 8V4.5M9.5 13h.01M14.5 13h.01"/>');
  window.GWEI_AGENTS = { list, byId, icon: (id) => (byId[id] ? byId[id].icon : gen), name: (id, fb) => (byId[id] ? byId[id].name : fb || String(id || '').toUpperCase()) };
})();
