/* GWEIHOOD app — Ask the desk (#ask[/SYM]): a chat with the desk (POST /api/ask), a live Lighter chart of the market being
   discussed (candles straight from Lighter in this browser, refreshed every 30 s), the answer read aloud (POST /api/tts, falling
   back to the browser's own speech) with a mute switch, the quick Exam the desk runs, and today's question count for your plan. */
(() => {
  'use strict';
  const X = window.BX, BD = window.BD, BL = window.BL, CH = window.BCH, A = window.BA, W = window.BW, APP = window.BAPP = window.BAPP || { views: {} }, { $, $$, esc, I } = X;
  const S = { sym: X.store.get('gweihood:ask-sym', 'BTC'), res: '1h', ema: X.store.get('gweihood:ask-ema', true), msgs: X.store.sget('gweihood:ask-msgs', []) || [], busy: false, quota: null, muted: X.store.get('gweihood:mute', false),
    chart: null, timer: null, seq: 0, audio: null, speaking: null };
  const SUGG = ['Is NVDA in an uptrend right now?', 'Would a 20-hour breakout on BTC have worked lately?', 'What is funding doing on ETH?', 'Should I stay out of TSLA this week?', 'How did SPY move today?'];
  const STANCE = { long_setup: ['Long setup', 'up'], wait: ['Wait', 'amber'], stay_out: ['Stay out', 'down'], info: ['Info', 'muted'] };
  let el = null;

  function shell() {
    const opts = (k) => BD.marketList().filter((m) => m.kind === k).map((m) => `<option value="${m.sym}">${m.sym} · ${esc(m.name)}</option>`).join('');
    return `<div class="bx-askgrid">
      <section class="bx-card bx-chat" aria-label="Chat with the desk">
        <header class="bx-chat__h">
          <span class="bx-deskbox" data-deskav>${I.gem}</span>
          <div class="bx-chat__t"><h1 class="bx-h2">Ask the desk</h1><span class="bx-sub" data-status>Reads Lighter's live chart. Answers out loud. "Stay out" is a real answer.</span></div>
          <div class="bx-chat__tools"><span class="bx-quota" data-quota title="Questions you can ask today"></span><button class="bx-ib bx-ib--lg" type="button" data-mute aria-pressed="false"></button></div>
        </header>
        <div class="bx-msgs" data-msgs aria-live="polite"></div>
        <form class="bx-compose" data-form>
          <div class="bx-compose__box"><textarea class="bx-compose__in" rows="1" maxlength="500" placeholder="Ask about any market or idea…" aria-label="Your question" data-q></textarea>
            <button class="bx-btn bx-btn--ember bx-compose__go" type="submit" aria-label="Ask" data-send>${I.send}</button></div>
          <div class="bx-compose__meta"><span>About <button type="button" class="bx-chip bx-chip--mk" data-about>${X.mkt(S.sym)}<b data-aboutsym>${S.sym}</b></button> unless you name another market.</span><span class="bx-dim">Enter to send · Shift+Enter for a new line</span></div>
        </form>
      </section>
      <aside class="bx-card bx-chartcard" aria-label="Live chart">
        <div class="bx-chartcard__h">
          <div class="bx-selwrap bx-mksel"><select class="bx-in bx-in--sm" aria-label="Market" data-mk><optgroup label="Crypto">${opts('crypto')}</optgroup><optgroup label="Stocks">${opts('stock')}</optgroup></select>${I.down}</div>
          <div class="bx-seg bx-seg--xs" role="group" aria-label="Candle size" data-res>${['1h', '4h', '1d'].map((r) => `<button type="button" data-v="${r}">${r}</button>`).join('')}</div>
          <button class="bx-chip" type="button" data-ema aria-pressed="false">EMA 20/50</button>
        </div>
        <div class="bx-quote" data-quoteline>${X.skeleton(1, 30)}</div>
        <div class="bx-cchart" data-chart></div>
        <div class="bx-facts" data-facts></div>
        <p class="bx-fine bx-livefrom"><i class="bx-live"></i><span>Live from Lighter's public API · <span data-upd>loading</span> · times in UTC</span></p>
      </aside></div>`;
  }

  /* ---------- the desk's status light (thinking / speaking) ---------- */
  const deskDo = (move) => { const b = el && $('[data-deskav]', el); if (b) b.classList.toggle('is-busy', move === 'think' || move === 'explain'); };

  /* ---------- chart ---------- */
  async function loadChart(force) {
    const my = ++S.seq, sym = S.sym;
    const box = $('[data-chart]', el); if (!box) return;
    if (!S.chart) { box.innerHTML = '<div class="bx-cchart__sk"></div>'; }
    try {
      const n = S.res === '1h' ? 120 : S.res === '4h' ? 120 : 90;
      const [c, d] = await Promise.all([BD.candles(sym, n, { res: S.res, ttl: force ? 0 : 25000 }), BD.details(sym).catch(() => null)]);
      if (my !== S.seq || !el) return;
      if (!c.length) { box.innerHTML = X.empty({ icon: I.candle, title: 'No candles', text: `Lighter has no ${S.res} candles for ${sym} right now.` }); S.chart = null; return; }
      if (!S.chart) { box.innerHTML = ''; S.chart = CH.candles(box, c, { ema: S.ema ? [20, 50] : [] }); } else S.chart.set(c);
      const q = $('[data-quoteline]', el), last = d && d.last ? d.last : c[c.length - 1].c;
      q.innerHTML = `<span class="bx-quote__s">${X.mkt(sym, 'bx-tl--lg')}<span><b>${esc(sym)}</b><small>${esc(BD.NAMES[sym] || '')} · perp</small></span></span><span class="bx-quote__p"><b class="mono">${X.price(last)}</b>${d && Number.isFinite(d.change) ? `<span class="bx-${X.tone(d.change)}">${X.pct(d.change, 2)} 24h</span>` : ''}</span>`;
      $('[data-upd]', el).textContent = 'updated ' + X.hm(Date.now());
      facts(sym, d, c);
    } catch (e) { if (my !== S.seq) return; box.innerHTML = X.errorBox(e, () => loadChart(true)); S.chart = null; }
  }
  async function facts(sym, d, c) {
    const box = $('[data-facts]', el); if (!box) return;
    let f = null; try { const fu = await BD.funding(sym, 8); f = fu.length ? fu[fu.length - 1] : null; } catch (e) {}
    if (!el || sym !== S.sym) return;
    const hi = d && d.high, lo = d && d.low;
    box.innerHTML = [
      ['24h high', hi ? X.price(hi) : '–'], ['24h low', lo ? X.price(lo) : '–'],
      ['24h volume', d && d.vol ? X.usd(d.vol, 0) : '–'],
      ['Funding (1h)', f ? `<span title="Lighter's hourly funding rate (already in percent); ${esc(f.dir || '')} side pays">${Number(f.rate).toFixed(4)}%</span>` : '–'],
    ].map(([k, v]) => `<div><small>${k}</small><b class="mono">${v}</b></div>`).join('');
  }
  function setSym(sym, fromAnswer) {
    sym = String(sym || '').toUpperCase(); if (!BD.idOf(sym) && BD.idOf(sym) !== 0) return;
    if (sym === S.sym && !fromAnswer) return;
    S.sym = sym; X.store.set('gweihood:ask-sym', sym);
    if (!el) return;
    $('[data-mk]', el).value = sym; $('[data-aboutsym]', el).textContent = sym; $('[data-about]', el).querySelector('.bx-tl').outerHTML = X.mkt(sym);
    if (S.chart) { S.chart.dispose(); S.chart = null; }
    loadChart(true);
    if (location.hash !== '#ask/' + sym) history.replaceState(null, '', '#ask/' + sym);
  }

  /* ---------- quota ---------- */
  function paintQuota() {
    const q = $('[data-quota]', el); if (!q) return;
    const z = S.quota;
    if (!z) { q.innerHTML = ''; q.hidden = true; return; }
    q.hidden = false;
    const left = Math.max(0, z.limit - z.used);
    q.className = 'bx-quota' + (left === 0 ? ' is-out' : left <= 1 ? ' is-low' : '');
    q.innerHTML = `<b>${z.used}/${z.limit}</b> today · ${esc(z.planName)}`;
    q.title = `${left} question${left === 1 ? '' : 's'} left today on ${z.planName}. Resets ${z.resetsAt ? X.utc(z.resetsAt) : 'at 00:00 UTC'}.`;
  }
  const planName = (p) => ({ free: 'Free', holder: 'Holder', pro: 'Pro', visitor: 'Visitor' }[p] || (p ? p[0].toUpperCase() + p.slice(1) : 'Free'));
  async function initQuota() {
    if (A.session()) { try { const me = await BD.me(); S.quota = { used: me.usage.asks, limit: me.limits.asks, planName: planName(me.plan.tier), resetsAt: me.usage.resetsAt }; paintQuota(); return; } catch (e) {} }
    try { const p = await BD.plans(); if (!S.quota) { S.quota = { used: X.store.get('gweihood:asks-' + new Date().toISOString().slice(0, 10), 0), limit: p.visitor.asks, planName: 'Visitor' }; paintQuota(); } } catch (e) {}
  }

  /* ---------- messages ---------- */
  function msgHtml(m, i) {
    if (m.role === 'user') return `<div class="bx-msg bx-msg--me"><p>${esc(m.text)}</p></div>`;
    if (m.role === 'sys') return `<div class="bx-msg bx-msg--sys">${m.html}</div>`;
    const st = STANCE[m.stance] || null, f = m.facts || {};
    const facts = [
      f.last != null && ['Last', X.price(f.last)], f.change24h != null && ['24h', `<span class="bx-${X.tone(f.change24h)}">${X.pct(f.change24h, 1)}</span>`], f.change72h != null && ['72h', `<span class="bx-${X.tone(f.change72h)}">${X.pct(f.change72h, 1)}</span>`],
      f.rsi14 != null && ['RSI 14', Number(f.rsi14).toFixed(0)], f.ema20 != null && f.ema50 != null && ['EMA 20 / 50', `${X.price(f.ema20)} / ${X.price(f.ema50)}`], f.funding != null && ['Funding 1h', Number(f.funding).toFixed(4) + '%'],
    ].filter(Boolean);
    const ex = m.exam ? BL.normExam(m.exam) : null;
    const pb = m.exam && m.exam.playbook;
    return `<div class="bx-msg bx-msg--desk" data-i="${i}">
      <span class="bx-msg__av">${I.gem}</span>
      <div class="bx-msg__b">
        <div class="bx-msg__top">${st ? `<span class="bx-stance bx-stance--${st[1]}">${st[0]}</span>` : ''}${m.sym ? `<button type="button" class="bx-chip bx-chip--mk" data-show="${esc(m.sym)}">${X.mkt(m.sym)}<b>${esc(m.sym)}</b></button>` : ''}${m.example ? '<span class="bx-extag">DEMO</span>' : ''}</div>
        <p class="bx-msg__a" data-text>${esc(m.text)}</p>
        ${facts.length ? `<div class="bx-msg__facts">${facts.map(([k, v]) => `<span><small>${k}</small><b class="mono">${v}</b></span>`).join('')}</div>` : ''}
        ${ex ? `<div class="bx-msg__exam"><div class="bx-msg__examh">${I.flask}<b>Quick exam: ${esc(pbName(pb))}${m.sym ? ' on ' + esc(m.sym) : ''}</b></div>${BL.examHtml(ex, { compact: true })}<button type="button" class="bx-linkbtn" data-tostudio="${esc(pb || '')}" data-sym="${esc(m.sym || '')}">${I.studio}Take this rule to the Studio</button></div>` : ''}
        <div class="bx-msg__act"><button class="bx-ib" type="button" data-say="${i}" aria-label="Read aloud" title="Read aloud">${S.speaking === i ? I.stop : I.vol}</button><button class="bx-ib" type="button" data-copy="${esc(m.text)}" aria-label="Copy" title="Copy">${I.copy}</button>${m.at ? `<time class="bx-dim">${esc(X.hm(m.at))}</time>` : ''}${m.model === 'none' ? '<span class="bx-dim">facts only (AI unavailable)</span>' : ''}</div>
      </div></div>`;
  }
  const PB = { breakout20: 'Breakout 20', breakout50: 'Breakout 50', ema_cross: 'EMA 20/50 cross', momentum72: '72-hour momentum', pullback: 'Pullback', bb_revert: 'Bollinger reversion', rsi_revert: 'RSI 30 → 50', donchian: 'Donchian 20/10' };
  const pbName = (id) => PB[id] || id || 'playbook rule';
  function paintMsgs(scroll = true) {
    const box = $('[data-msgs]', el); if (!box) return;
    if (!S.msgs.length) {
      box.innerHTML = `<div class="bx-chatempty"><b>What are we looking at?</b><p>Ask about any of the 32 Lighter markets: a trend, a level, a rule idea. The desk reads the live candles and funding, runs a quick exam when it helps, and says so when the evidence isn't there.</p><div class="bx-sugg">${SUGG.map((s) => `<button type="button" class="bx-chip" data-sugg="${esc(s)}">${esc(s)}</button>`).join('')}</div><p class="bx-fine">${I.info}<span>Answers describe paper trading and past candles.</span></p></div>`;
      return;
    }
    box.innerHTML = S.msgs.map(msgHtml).join('') + (S.busy ? `<div class="bx-msg bx-msg--desk is-think"><span class="bx-msg__av">${I.gem}</span><div class="bx-msg__b"><p class="bx-think"><i></i><i></i><i></i><span>Reading the ${esc(S.sym)} candles…</span></p></div></div>` : '');
    if (scroll) box.scrollTop = box.scrollHeight;
  }
  function typeIn(i) {
    if (X.REDUCE) return;
    const p = $(`[data-i="${i}"] [data-text]`, el); if (!p) return;
    const full = S.msgs[i].text, words = full.split(/(\s+)/); let k = 0;
    p.textContent = '';
    const step = () => { if (!el || !p.isConnected) return; k += 2; p.textContent = words.slice(0, k).join(''); const box = $('[data-msgs]', el); if (box) box.scrollTop = box.scrollHeight; if (k < words.length) setTimeout(step, 28); };
    step();
  }
  const save = () => X.store.sset('gweihood:ask-msgs', S.msgs.slice(-30));

  async function ask(q) {
    q = String(q || '').trim(); if (!q || S.busy) return;
    stopSpeech();
    S.msgs.push({ role: 'user', text: q }); S.busy = true; paintMsgs(); setStatus('Thinking…'); deskDo('think');
    $('[data-send]', el).disabled = true;
    try {
      let r;
      try { r = await X.api('/ask', { method: 'POST', body: { q, sym: S.sym }, timeout: 45000 }); }
      catch (e) { if (BD.PREVIEW && BD.OFFLINE(e)) r = await BD.fixture('ask'); else throw e; }
      const m = { role: 'desk', text: r.answer || '…', stance: r.stance, sym: r.sym, facts: r.facts, exam: r.exam, model: r.model, at: Date.now(), example: !!r.__example };
      S.msgs.push(m);
      if (r.quota) { S.quota = { used: r.quota.used, limit: r.quota.limit, planName: planName(r.quota.plan), resetsAt: r.quota.resetsAt }; paintQuota(); }
      else if (S.quota && S.quota.planName === 'Visitor') { S.quota.used++; X.store.set('gweihood:asks-' + new Date().toISOString().slice(0, 10), S.quota.used); paintQuota(); }
      S.busy = false; paintMsgs(); typeIn(S.msgs.length - 1); save();
      if (r.sym && r.sym !== S.sym) setSym(r.sym, true);
      setStatus(r.stance === 'stay_out' ? 'Stay out is a real answer.' : 'Answered from live Lighter data.');
      if (!S.muted) speak(S.msgs.length - 1); else deskDo('idle');
    } catch (e) {
      S.busy = false;
      let html;
      if (e.code === 'quota') html = `<b>${I.clock}That's today's questions.</b><p>${esc(e.message)}</p><p>${A.session() ? 'Holding $GWEI raises the daily limit.' : 'Sign in to get the Free plan\'s questions, or hold $GWEI for more.'} <a href="#account">See plans</a></p>`;
      else if (e.code === 'rate_limited') html = `<b>${I.clock}Busy for a moment.</b><p>${esc(e.message)}</p>`;
      else html = `<b>${I.alert}The desk could not answer.</b><p>${esc(X.errText(e))}</p><button type="button" class="bx-btn bx-btn--quiet bx-btn--xs" data-retry-q="${esc(q)}">${I.retry}Ask again</button>`;
      S.msgs.push({ role: 'sys', html }); paintMsgs(); setStatus('Ready.'); deskDo('idle'); save();
    } finally { const b = el && $('[data-send]', el); if (b) b.disabled = false; }
  }
  const setStatus = (t) => { const s = el && $('[data-status]', el); if (s) s.textContent = t; };

  /* ---------- voice ---------- */
  function stopSpeech() {
    if (S.audio) { try { S.audio.pause(); URL.revokeObjectURL(S.audio.src); } catch (e) {} S.audio = null; }
    try { speechSynthesis.cancel(); } catch (e) {}
    if (S.speaking != null) { S.speaking = null; if (el) paintMsgs(false); }
  }
  async function speak(i) {
    const m = S.msgs[i]; if (!m || m.role !== 'desk') return;
    stopSpeech(); S.speaking = i; paintMsgs(false); deskDo('explain'); setStatus('Speaking…');
    const done = () => { if (S.speaking === i) { S.speaking = null; deskDo('idle'); if (el) { paintMsgs(false); setStatus('Ready.'); } } };
    const text = m.text.slice(0, 600);
    try {
      const r = await X.api('/tts', { method: 'POST', body: { text }, raw: true, timeout: 20000 });
      const ct = r.headers.get('content-type') || '';
      if (!/audio/.test(ct)) throw new Error('no audio');
      const blob = await r.blob(); if (S.speaking !== i) return;
      const a = new Audio(URL.createObjectURL(blob)); S.audio = a;
      a.onended = done; a.onerror = () => { browserSpeak(text, i, done); };
      await a.play();
    } catch (e) { if (S.speaking === i) browserSpeak(text, i, done); }
  }
  function browserSpeak(text, i, done) {
    try {
      if (!('speechSynthesis' in window)) { done(); return; }
      const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = 1; u.pitch = 0.95;
      const vs = speechSynthesis.getVoices(); const v = vs.find((x) => /en[-_](US|GB)/i.test(x.lang) && /natural|samantha|daniel|google/i.test(x.name)) || vs.find((x) => /^en/i.test(x.lang)); if (v) u.voice = v;
      u.onend = done; u.onerror = done; speechSynthesis.speak(u);
    } catch (e) { done(); }
  }
  function paintMute() { const b = el && $('[data-mute]', el); if (!b) return; b.innerHTML = S.muted ? I.mute : I.vol; b.setAttribute('aria-pressed', S.muted); b.setAttribute('aria-label', S.muted ? 'Voice off: turn on' : 'Voice on: mute'); b.title = S.muted ? 'Voice is off' : 'Answers are read aloud'; b.classList.toggle('is-off', S.muted); }

  /* ---------- wiring ---------- */
  function wire() {
    const form = $('[data-form]', el), ta = $('[data-q]', el);
    const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; };
    ta.addEventListener('input', grow);
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
    form.addEventListener('submit', (e) => { e.preventDefault(); const q = ta.value; ta.value = ''; grow(); ask(q); });
    $('[data-mk]', el).addEventListener('change', (e) => setSym(e.target.value));
    $('[data-about]', el).addEventListener('click', () => $('[data-mk]', el).focus());
    $('[data-res]', el).addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (!b) return; S.res = b.dataset.v; segs(); if (S.chart) { S.chart.dispose(); S.chart = null; } loadChart(true); });
    $('[data-ema]', el).addEventListener('click', () => { S.ema = !S.ema; X.store.set('gweihood:ask-ema', S.ema); segs(); if (S.chart) S.chart.ema(S.ema ? [20, 50] : []); });
    $('[data-mute]', el).addEventListener('click', () => { S.muted = !S.muted; X.store.set('gweihood:mute', S.muted); if (S.muted) stopSpeech(); paintMute(); });
    if (el._wired) return; el._wired = true;
    el.addEventListener('click', (e) => {
      const s = e.target.closest('[data-sugg]'); if (s) { ask(s.dataset.sugg); return; }
      const sh = e.target.closest('[data-show]'); if (sh) { setSym(sh.dataset.show, true); return; }
      const sy = e.target.closest('[data-say]'); if (sy) { const i = Number(sy.dataset.say); if (S.speaking === i) stopSpeech(); else speak(i); return; }
      const rq = e.target.closest('[data-retry-q]'); if (rq) { S.msgs = S.msgs.filter((m) => m.role !== 'sys'); S.msgs.pop(); ask(rq.dataset.retryQ); return; }
      const ts = e.target.closest('[data-tostudio]'); if (ts) { X.store.sset('gweihood:studio-seed', { preset: ts.dataset.tostudio, sym: ts.dataset.sym }); APP.go('studio'); }
    });
  }
  const segs = () => { $$('[data-res] button', el).forEach((b) => b.classList.toggle('is-on', b.dataset.v === S.res)); const e = $('[data-ema]', el); e.classList.toggle('is-on', S.ema); e.setAttribute('aria-pressed', S.ema); };

  APP.views.ask = {
    render(root, arg) {
      el = root; S.chart = null;
      if (arg && BD.idOf(arg.toUpperCase()) != null) { S.sym = arg.toUpperCase(); X.store.set('gweihood:ask-sym', S.sym); }
      root.innerHTML = shell(); $('[data-mk]', root).value = S.sym;
      wire(); segs(); paintMute(); paintMsgs(); paintQuota(); initQuota(); loadChart(true);
      clearInterval(S.timer); S.timer = setInterval(() => { if (!document.hidden && el && !el.hidden) loadChart(); }, 30000);
      setTimeout(() => { const t = $('[data-q]', root); if (t && matchMedia('(hover: hover)').matches) t.focus({ preventScroll: true }); }, 120);
    },
    leave() { clearInterval(S.timer); stopSpeech(); if (S.chart) { S.chart.dispose(); S.chart = null; } },
  };
  A.on(() => { if (el && !el.hidden) initQuota(); });
})();
