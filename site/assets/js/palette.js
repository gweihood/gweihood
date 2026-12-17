/* GWEIHOOD command palette + keys (every page). Classic script, after core.js.
   ⌘K / Ctrl+K / "/" opens a palette: agents, markets, pages, a fill id (→ /verify), "whale vs sniper" (→ /duel), sound and
   trade-pop toggles. "?" shows the shortcut sheet. 1–6 jump between the six agents on agent pages and on the /app desk.
   Plain keys are never taken while someone types in a field. The header search button opens the same palette on phones. */
(() => {
  'use strict';
  const D = document, CFG = window.GWEIHOOD || {};
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const HOUSE = [['whale', 'WHALE', 'EMA 20/50 cross · moves slow, moves big'], ['sniper', 'SNIPER', 'Breakout 20 · waits for the 20-hour high'], ['scalper', 'SCALPER', 'Bollinger reversion · quick in and out'],
    ['degen', 'DEGEN', 'RSI 30 → 50 · buys the scariest dips'], ['hodler', 'HODLER', '72-hour momentum · holds longer'], ['alpha', 'ALPHA', 'AI · an LLM decides once an hour']];
  const MARKETS = [['BTC', 'Bitcoin'], ['ETH', 'Ether'], ['SOL', 'Solana'], ['HYPE', 'Hyperliquid'], ['ZEC', 'Zcash'], ['XRP', 'XRP'], ['LIT', 'Lighter'], ['NEAR', 'NEAR'],
    ['SPY', 'S&P 500 ETF'], ['QQQ', 'Nasdaq-100 ETF'], ['NVDA', 'NVIDIA'], ['META', 'Meta'], ['GOOGL', 'Alphabet'], ['TSLA', 'Tesla'], ['AAPL', 'Apple'], ['MSFT', 'Microsoft'], ['AMZN', 'Amazon'], ['AMD', 'AMD'],
    ['INTC', 'Intel'], ['MU', 'Micron'], ['PLTR', 'Palantir'], ['COIN', 'Coinbase'], ['CRCL', 'Circle'], ['ORCL', 'Oracle'], ['SPCX', 'SPCX'], ['BABA', 'Alibaba'], ['BE', 'Bloom Energy'], ['USAR', 'USA Rare Earth'],
    ['USO', 'US Oil Fund'], ['SNDK', 'Sandisk'], ['CRWV', 'CoreWeave'], ['SOXL', 'Semiconductor Bull 3x ETF']];
  const PAGES = [['Home', '/', 'Every gwei, verified'], ['Terminal · the desk', '/app#desk', 'Board, desk chart, open positions'], ['Markets heatmap', '/app#markets', 'Every Lighter market · 24 h · funding'],
    ['Arena · beat the desk', '/app#arena', 'Call the next hourly candle'], ['Ask the desk', '/app#ask', 'A market question, answered from live data'], ['Studio', '/app#studio', 'Write your own agent and pass the Exam'],
    ['Swap', '/app#swap', 'Into Robinhood Chain'], ['Account', '/app#account', 'Wallet, tier, plan'], ['The six agents', '/agents', 'Every agent, every proof'], ['Agent duel', '/duel', 'Two agents, one chart'],
    ['Verify a fill', '/verify', 'Signature, hash chain, Lighter candle'], ['Proof', '/proof', 'Every claim and where to check it'], ['Roadmap', '/roadmap', 'Shipped only with a proof link'], ['Dashboard', '/dashboard', 'Your tier, follows and backing'],
    ['$GWEI', '/token', 'Tiers, team wallets, fees'], ['Docs', '/docs', 'REST API, MCP, npm SDK'], ['Check by hand', '/docs/verify', 'Recompute a fill yourself'], ['Engine stats', '/stats', 'Ticks, storage, AI use']];
  const POPS = 'gwei:pops', SND = 'gwei:sound';
  const lget = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const lset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const FILL = /^[a-z0-9-]{2,24}\.\d{1,7}$/i;
  const sv = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = { page: sv('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>'), market: sv('<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>'), fill: sv('<path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>'),
    duel: sv('<path d="M5 4l9 9M4 9l5 5M14.5 13.5 19 18M15 4l-9 9M20 9l-5 5M9.5 13.5 5 18"/>'), act: sv('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>'), key: sv('<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>') };
  const agIcon = (id) => { const m = window.GWEI_AGENTS; return m && m.byId && m.byId[id] ? m.icon(id) : sv('<circle cx="12" cy="9" r="3.5"/><path d="M5 20c1.2-3.6 3.8-5.5 7-5.5s5.8 1.9 7 5.5"/>'); };

  function items(q) {
    q = q.trim();
    const out = [], ql = q.toLowerCase();
    const score = (hay, extra = '') => {
      if (!ql) return 1;
      const h = hay.toLowerCase(), e = extra.toLowerCase();
      if (h === ql) return 120; if (h.startsWith(ql)) return 100; if (h.split(/[\s·/$-]+/).some((w) => w.startsWith(ql))) return 80; if (h.includes(ql)) return 60; if (e.includes(ql)) return 40;
      let i = 0; for (const ch of h) if (ch === ql[i]) i++; return i === ql.length ? 20 : 0;
    };
    if (FILL.test(q)) out.push({ g: 'Fill', t: `Verify fill ${q}`, s: 'Lighter candle, signature and hash chain', href: '/verify?q=' + encodeURIComponent(q.toLowerCase()), ic: IC.fill, sc: 200 });
    const vs = ql.match(/^([a-z]+)\s*(?:vs\.?|v|x|\/)\s*([a-z]+)$/);
    if (vs) { const a = HOUSE.find((h) => h[0].startsWith(vs[1])), b = HOUSE.find((h) => h[0].startsWith(vs[2])); if (a && b && a !== b) out.push({ g: 'Duel', t: `Duel ${a[1]} vs ${b[1]}`, s: 'Equity curves and stats side by side', href: `/duel?a=${a[0]}&b=${b[0]}`, ic: IC.duel, sc: 190 }); }
    HOUSE.forEach(([id, n, s], i) => { const sc = score(n, s + ' agent ' + id); if (sc) out.push({ g: 'Agents', t: n, s, href: '/agents/' + id, ic: agIcon(id), sc: sc + 6, kbd: String(i + 1), ai: id === 'alpha' }); });
    MARKETS.forEach(([sym, name]) => { const sc = score(sym, name + ' market'); if (sc && (ql || ['BTC', 'ETH', 'SOL', 'NVDA', 'TSLA', 'SPY'].includes(sym))) out.push({ g: 'Markets', t: sym, s: name + ' · heatmap, funding, who holds it', href: '/app#markets/' + sym, ic: IC.market, sc: sc + (sym.length <= ql.length + 1 ? 8 : 0), alt: { t: 'Ask', href: '/app#ask/' + sym } }); });
    PAGES.forEach(([t, href, s]) => { const sc = score(t, s); if (sc) out.push({ g: 'Pages', t, s, href, ic: IC.page, sc }); });
    const pops = lget(POPS, true) !== false, snd = lget(SND, false) === true;
    [['Fill sound: ' + (snd ? 'on' : 'off'), snd ? 'Mute the blip on new fills' : 'A soft blip on each new fill', 'sound'], ['$GWEI trade pops: ' + (pops ? 'on' : 'muted'), pops ? 'Mute the buy and sell pops' : 'Show real Pons trades as small pops', 'pops'], ['Keyboard shortcuts', 'Press ? anywhere', 'keys']]
      .forEach(([t, s, act]) => { const sc = score(t, s + ' settings toggle'); if (sc) out.push({ g: 'Settings', t, s, act, ic: act === 'keys' ? IC.key : IC.act, sc: sc - 4 }); });
    out.sort((a, b) => b.sc - a.sc);
    if (!ql) { const order = ['Agents', 'Pages', 'Markets', 'Settings']; return order.flatMap((g) => out.filter((x) => x.g === g).slice(0, g === 'Pages' ? 6 : 8)); }
    return out.slice(0, 14);
  }

  let box = null, sel = 0, cur = [], back = null;
  function build() {
    if (box) return box;
    box = D.createElement('div'); box.className = 'gx-pal'; box.hidden = true;
    box.innerHTML = `<div class="gx-pal__bg" data-pal-x></div><div class="gx-pal__box" role="dialog" aria-modal="true" aria-label="Search Gweihood">
      <div class="gx-pal__in">${sv('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>')}<input type="text" role="combobox" aria-expanded="true" aria-controls="gx-pal-l" aria-autocomplete="list" placeholder="Agents, markets, pages, a fill id like sniper.42" autocomplete="off" spellcheck="false" data-pal-q><kbd>esc</kbd></div>
      <ul class="gx-pal__l" id="gx-pal-l" role="listbox" aria-label="Results" data-pal-l></ul>
      <div class="gx-pal__f"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> open</span><span><kbd>?</kbd> shortcuts</span><span class="gx-pal__hint">Try “whale vs sniper”</span></div></div>`;
    D.body.appendChild(box);
    const q = box.querySelector('[data-pal-q]');
    q.addEventListener('input', () => { sel = 0; paint(q.value); });
    q.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!cur.length) return; sel = (sel + (e.key === 'ArrowDown' ? 1 : cur.length - 1)) % cur.length; mark(); }
      else if (e.key === 'Enter') { e.preventDefault(); go(cur[sel], e.metaKey || e.ctrlKey); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'Tab') { e.preventDefault(); }
    });
    box.addEventListener('click', (e) => {
      if (e.target.closest('[data-pal-x]')) { close(); return; }
      const alt = e.target.closest('[data-alt]'); if (alt) { e.preventDefault(); location.href = alt.dataset.alt; close(); return; }
      const li = e.target.closest('[data-i]'); if (li) { e.preventDefault(); go(cur[Number(li.dataset.i)], e.metaKey || e.ctrlKey); }
    });
    box.addEventListener('mousemove', (e) => { const li = e.target.closest('[data-i]'); if (li && Number(li.dataset.i) !== sel) { sel = Number(li.dataset.i); mark(); } });
    return box;
  }
  function paint(q) {
    cur = items(q || '');
    const l = box.querySelector('[data-pal-l]');
    if (!cur.length) { l.innerHTML = `<li class="gx-pal__none" role="presentation">Nothing matches “${esc(q)}”. Try an agent, a ticker or a fill id.</li>`; return; }
    let g = '';
    l.innerHTML = cur.map((it, i) => { const head = it.g !== g ? `<li class="gx-pal__g" role="presentation">${esc(it.g)}</li>` : ''; g = it.g;
      return `${head}<li role="option" id="gx-pal-o${i}" data-i="${i}" aria-selected="${i === sel}" class="${i === sel ? 'is-on' : ''}"><span class="gx-pal__ic${it.ai ? ' is-ai' : ''}">${it.ic}</span><span class="gx-pal__t"><b>${esc(it.t)}</b><small>${esc(it.s || '')}</small></span>${it.alt ? `<a class="gx-pal__alt" href="${esc(it.alt.href)}" data-alt="${esc(it.alt.href)}" tabindex="-1">${esc(it.alt.t)}</a>` : ''}${it.kbd ? `<kbd>${esc(it.kbd)}</kbd>` : '<span class="gx-pal__go">↵</span>'}</li>`; }).join('');
    mark();
  }
  function mark() {
    box.querySelectorAll('[data-i]').forEach((li) => { const on = Number(li.dataset.i) === sel; li.classList.toggle('is-on', on); li.setAttribute('aria-selected', String(on)); if (on) li.scrollIntoView({ block: 'nearest' }); });
    box.querySelector('[data-pal-q]').setAttribute('aria-activedescendant', 'gx-pal-o' + sel);
  }
  function go(it, newTab) {
    if (!it) return;
    if (it.act) { act(it.act); return; }
    close();
    if (newTab) { window.open(it.href, '_blank', 'noopener'); return; }
    const u = new URL(it.href, location.href);
    if (u.pathname === location.pathname && u.hash && u.hash !== location.hash) { location.hash = u.hash; return; }
    location.href = it.href;
  }
  function act(a) {
    if (a === 'keys') { close(); sheet(); return; }
    if (a === 'sound') { if (window.GL && window.GL.sound) window.GL.sound.toggle(); else lset(SND, !(lget(SND, false) === true)); }
    if (a === 'pops') { const on = lget(POPS, true) !== false; lset(POPS, !on); D.dispatchEvent(new CustomEvent('gwei:pops', { detail: !on })); }
    paint(box.querySelector('[data-pal-q]').value);
  }
  function open(seed) {
    build(); if (!box.hidden) return;
    back = D.activeElement; box.hidden = false; D.documentElement.classList.add('gx-pal-open');
    const q = box.querySelector('[data-pal-q]'); q.value = seed || ''; sel = 0; paint(q.value);
    requestAnimationFrame(() => q.focus());
  }
  function close() { if (!box || box.hidden) return; box.hidden = true; D.documentElement.classList.remove('gx-pal-open'); if (back && back.focus) try { back.focus(); } catch (e) {} }

  /* ---------- shortcut sheet ---------- */
  let sh = null;
  function sheet() {
    if (!sh) {
      sh = D.createElement('div'); sh.className = 'gx-pal gx-keys'; sh.hidden = true;
      const k = MAC ? '⌘' : 'Ctrl';
      const rows = [[[k, 'K'], 'Search: agents, markets, pages, fill ids'], [['/'], 'Search too'], [['1', '–', '6'], 'Jump between the six agents (agent pages and the terminal desk)'], [['←', '→'], 'Switch tabs where tabs are focused'], [['?'], 'This sheet'], [['esc'], 'Close']];
      sh.innerHTML = `<div class="gx-pal__bg" data-k-x></div><div class="gx-pal__box gx-keys__box" role="dialog" aria-modal="true" aria-labelledby="gx-keys-t"><div class="gx-keys__h"><b id="gx-keys-t">Keyboard shortcuts</b><button type="button" class="gx-keys__x" data-k-x aria-label="Close">${sv('<path d="M6 6l12 12M18 6L6 18"/>')}</button></div>
        <dl>${rows.map(([ks, t]) => `<div><dt>${ks.map((x) => (x === '–' ? '<span>–</span>' : `<kbd>${esc(x)}</kbd>`)).join('')}</dt><dd>${esc(t)}</dd></div>`).join('')}</dl><p>Plain keys never fire while you type in a field.</p></div>`;
      D.body.appendChild(sh);
      sh.addEventListener('click', (e) => { if (e.target.closest('[data-k-x]')) closeSheet(); });
      sh.addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); if (e.key === 'Escape') closeSheet(); } });
    }
    back = D.activeElement; sh.hidden = false; D.documentElement.classList.add('gx-pal-open');
    requestAnimationFrame(() => sh.querySelector('.gx-keys__x').focus());
  }
  function closeSheet() { if (!sh || sh.hidden) return; sh.hidden = true; D.documentElement.classList.remove('gx-pal-open'); if (back && back.focus) try { back.focus(); } catch (e) {} }

  /* ---------- keys ---------- */
  const typing = (t) => !!(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.closest('[contenteditable="true"],[role="textbox"]')));
  D.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); if (box && !box.hidden) close(); else { closeSheet(); open(); } return; }
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
    if ((box && !box.hidden) || (sh && !sh.hidden)) return;
    if (D.querySelector('.modal:not([hidden]), .bx-modal:not([hidden]), [role="dialog"][aria-modal="true"]:not([hidden]):not(.gx-pal__box)')) return;
    if (e.key === '/') { e.preventDefault(); open(); return; }
    if (e.key === '?') { e.preventDefault(); sheet(); return; }
    if (/^[1-6]$/.test(e.key)) {
      const id = HOUSE[Number(e.key) - 1][0], body = D.body;
      if (body.dataset.agentId) { if (body.dataset.agentId !== id) location.href = '/agents/' + id; e.preventDefault(); return; }
      if (body.classList.contains('bx') && (body.dataset.view === 'desk' || !body.dataset.view)) { e.preventDefault(); D.dispatchEvent(new CustomEvent('gwei:agentkey', { detail: { id, i: Number(e.key) - 1 } })); }
    }
  });
  D.addEventListener('click', (e) => { const b = e.target.closest('[data-palette]'); if (b) { e.preventDefault(); open(); } });
  window.GWP = { open, close, sheet };
  // the hint in the header button title follows the platform
  const hint = () => D.querySelectorAll('[data-palette]').forEach((b) => { b.title = `Search (${MAC ? '⌘K' : 'Ctrl K'})`; });
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', hint); else hint();
})();
