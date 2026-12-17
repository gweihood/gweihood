/* GWEIHOOD app — Account & plans (#account): linked wallets (link more, unlink), $GWEI balance and tier with the exact
   on-chain call (re-readable from this browser), today's quotas, the plans, and my agents (open, pause, resume, remove).
   Before launch the contract does not exist: everyone is Free. Holding is enough, no staking. */
(() => {
  'use strict';
  const X = window.BX, BD = window.BD, BV = window.BV, A = window.BA, W = window.BW, CH = window.BCH, APP = window.BAPP = window.BAPP || { views: {} }, { $, $$, esc, I } = X;
  const S = { me: null, err: null, plans: null, seq: 0, local: null, eth: null };
  let el = null;
  const TIER = { free: 'Free', holder: 'Holder', pro: 'Pro' };
  const LIM = [['asks', 'Questions to the desk'], ['parses', 'Ideas turned into rules'], ['exams', 'Server exams'], ['reviews', 'AI reviews of your agents']];

  function plansHtml(cur) {
    const p = S.plans; if (!p) return X.skeleton(4, 20);
    const t = p.tiers || [];
    const rows = [['Live agents on the desk', 'agents'], ...LIM.map(([k, l]) => [l + ' a day', k])];
    return `<div class="bx-tablewrap"><table class="bx-plans"><thead><tr><th></th>${t.map((x) => `<th class="${x.id === cur ? 'is-cur' : ''}"><b>${TIER[x.id] || x.id}</b><small>${x.min ? 'hold ' + X.num(x.min) + ' $GWEI' : 'everyone'}</small>${x.id === cur ? '<em>your plan</em>' : ''}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([l, k]) => `<tr><td>${esc(l)}</td>${t.map((x) => `<td class="${x.id === cur ? 'is-cur' : ''}">${x.limits && x.limits[k] != null ? (x.limits[k] === 0 ? '–' : X.num(x.limits[k])) : '–'}</td>`).join('')}</tr>`).join('')}
      ${p.visitor ? `<tr class="bx-plans__vis"><td>Without signing in</td><td colspan="${t.length}">${p.visitor.asks} questions, ${p.visitor.parses} idea readings and ${p.visitor.exams} server exams a day</td></tr>` : ''}</tbody></table></div>
      <p class="bx-fine">${I.info}<span>${!p.live ? '<b>The $GWEI contract does not exist yet, so everyone is on Free until launch.</b> Holding is enough, no staking.' : esc(p.note || 'Holding is enough, no staking.')}</span></p>`;
  }
  const bar = (used, lim) => { const p = lim ? Math.min(100, (used / lim) * 100) : 0; return `<span class="bx-qbar${p >= 100 ? ' is-out' : p >= 80 ? ' is-low' : ''}"><i style="width:${p}%"></i></span>`; };

  function guest() {
    return `<div class="bx-hero bx-hero--slim"><div class="bx-hero__t"><span class="bx-kicker">${I.user}Account</span><h1 class="bx-h1">Your account</h1><p class="bx-lead">Connect a wallet to see your plan, your quotas and your agents. Connecting shares your address only.</p></div></div>
      <div class="bx-two">
        <section class="bx-card bx-guest">${X.empty({ gem: true, title: 'Not connected', text: 'The desk, every ledger and the verify tools work without a wallet. Connect to ask more questions, deploy an agent and swap.', action: '<button class="bx-btn bx-btn--ember" type="button" data-connect>Connect wallet</button>' })}</section>
        <section class="bx-card"><div class="bx-card-h"><h3>${I.board}Plans</h3></div><div data-plans>${plansHtml(null)}</div></section>
      </div>`;
  }
  function shell() {
    return `<div class="bx-hero bx-hero--slim"><div class="bx-hero__t"><span class="bx-kicker">${I.user}Account</span><h1 class="bx-h1">Your account</h1><p class="bx-lead">Your plan follows the $GWEI held across every wallet you link, read on-chain. Holding is enough, no staking.</p></div><div data-acctbar></div></div>
      <div class="bx-acctgrid">
        <section class="bx-card bx-tiercard" data-tier>${X.skeleton(4, 20)}</section>
        <section class="bx-card" data-wallets>${X.skeleton(3, 20)}</section>
        <section class="bx-card" data-quotas>${X.skeleton(4, 16)}</section>
      </div>
      <section class="bx-card" data-mine>${X.skeleton(3, 30)}</section>
      <section class="bx-card"><div class="bx-card-h"><h3>${I.board}Plans</h3></div><div data-plans>${plansHtml(null)}</div></section>`;
  }

  /* ---------- signed out but connected: on-chain read from this browser ---------- */
  async function paintLocal() {
    const t = $('[data-tier]', el); if (!t) return;
    let r; try { r = await BV.tier([W.addr]); } catch (e) { t.innerHTML = X.errorBox(e, paintLocal); return; }
    t.innerHTML = `<div class="bx-card-h"><h3>${I.flame}$GWEI tier</h3><span class="bx-pill bx-pill--tier">${esc(r.tier)}</span></div>${BV.tierHtml(r)}`;
  }
  function signedOut() {
    const w = $('[data-wallets]', el), q = $('[data-quotas]', el), m = $('[data-mine]', el);
    w.innerHTML = `<div class="bx-card-h"><h3>${I.wallet}Wallet</h3></div><div class="bx-wrow"><span class="mono">${esc(W.addr)}</span><button class="bx-ib" type="button" data-copy="${esc(W.addr)}" aria-label="Copy address">${I.copy}</button><a class="bx-ib" href="${X.addrUrl(W.addr)}" target="_blank" rel="noopener" aria-label="Open in the explorer">${I.ext}</a></div><p class="bx-sub" data-eth>ETH for gas: …</p>`;
    q.innerHTML = `<div class="bx-card-h"><h3>${I.clock}Today</h3></div>${X.empty({ icon: I.lock, title: 'Sign in to see your quotas', text: 'One free signature (no transaction) opens your account: questions, readings, exams and agents are counted per account.', action: '<button class="bx-btn bx-btn--ember bx-btn--sm" type="button" data-signin>Sign in</button>' })}`;
    m.innerHTML = `<div class="bx-card-h"><h3>${I.agent}My agents</h3></div>${X.empty({ icon: I.agent, title: 'Sign in to see your agents', action: '<a class="bx-btn bx-btn--quiet bx-btn--sm" href="#studio">Open the Studio</a>' })}`;
    paintLocal(); ethBal();
  }
  async function ethBal() {
    const s = $('[data-eth]', el); if (!s || !W.addr) return;
    try { const v = await window.BC.rpc('eth_getBalance', [W.addr, 'latest']); s.innerHTML = `ETH for gas on Robinhood Chain: <b class="mono">${X.num(Number(X.units(window.BC.big(v), 18)))}</b>`; } catch (e) { s.textContent = 'ETH balance: could not read it right now.'; }
  }

  /* ---------- signed in: /api/me ---------- */
  function paintMe() {
    const me = S.me; if (!me || !el) return;
    const p = me.plan || {}, tier = String(p.tier || 'free');
    $('[data-acctbar]', el).innerHTML = `<div class="bx-acctbar"><span class="bx-pill bx-pill--tier">${esc(TIER[tier] || tier)} plan</span><span class="bx-sub">account <span class="mono">${esc(me.account.id)}</span></span><button class="bx-btn bx-btn--quiet bx-btn--sm" type="button" data-signout>${I.logout}Sign out everywhere</button></div>`;
    // tier
    const pw = p.perWallet || [];
    $('[data-tier]', el).innerHTML = `<div class="bx-card-h"><h3>${I.flame}$GWEI tier</h3><span class="bx-pill bx-pill--tier">${esc(TIER[tier] || tier)}</span></div>
      ${!p.live ? `<div class="bx-verdict bx-verdict--warn"><span>${I.info}</span><div><b>Everyone is Free until launch</b><p>${esc(p.note || 'The $GWEI contract does not exist yet, so every account is on Free.')}</p></div></div>`
        : `<div class="bx-tierbig"><b class="mono">${X.num(p.balance)}</b><span>$GWEI across ${pw.length} wallet${pw.length === 1 ? '' : 's'}</span>${tierBar(p)}</div>`}
      <h4 class="bx-eh">The exact call, per wallet</h4>
      ${pw.map((w) => { const data = (w.call && w.call.data) || '0x70a08231' + String(w.address).toLowerCase().replace(/^0x/, '').padStart(64, '0'); return `<div class="bx-callrow"><span class="mono">${esc(X.short(w.address, 6))}</span><b class="mono">${p.live ? X.num(w.balance) : '–'}</b></div><code class="bx-code">${esc((w.call && w.call.method) || 'eth_call')}({ to: "${esc(shortCa(w.call && w.call.to))}", data: "${esc(data)}" }, "latest")</code>`; }).join('')}
      <p class="bx-fine">${I.ext}<span>${p.live ? `Read at block ${esc(p.block)} via ${esc(p.rpc || 'a public node')} ${p.readAt ? X.ago(p.readAt) : ''}; refreshed every 10 min.` : 'Once the contract exists, the server makes this call for each linked wallet and sums the answers.'} <button type="button" class="bx-linkbtn bx-linkbtn--sm" data-reread>Re-read it from my browser</button></span></p><div data-reout></div>`;
    // wallets
    const ws = me.account.wallets || [];
    $('[data-wallets]', el).innerHTML = `<div class="bx-card-h"><h3>${I.wallet}Linked wallets</h3><span class="bx-sub">${ws.length}</span></div>
      <ul class="bx-wlist">${ws.map((w) => `<li><span class="bx-wlist__a"><span class="mono">${esc(X.short(w.address, 6))}</span>${w.address.toLowerCase() === (W.addr || '') ? '<em>signed in</em>' : ''}<small>linked ${esc(w.linkedAt ? X.day(w.linkedAt) + ' UTC' : '')}</small></span><span class="bx-row bx-row--tight"><button class="bx-ib" type="button" data-copy="${esc(w.address)}" aria-label="Copy">${I.copy}</button><a class="bx-ib" href="${X.addrUrl(w.address)}" target="_blank" rel="noopener" aria-label="Explorer">${I.ext}</a>${w.address.toLowerCase() !== (W.addr || '') ? `<button class="bx-ib" type="button" data-unlink="${esc(w.address)}" aria-label="Unlink">${I.x}</button>` : ''}</span></li>`).join('')}</ul>
      <button class="bx-btn bx-btn--quiet bx-btn--sm" type="button" data-link>${I.plus}Link another wallet</button>
      <p class="bx-fine">${I.lock}<span>Each wallet proves itself with a free signature. Nothing is sent and no funds move. A wallet can belong to one account only.</span></p>`;
    // quotas
    const u = me.usage || {}, l = me.limits || {}, live = (me.agents || []).filter((a) => a.status !== 'deleted').length;
    $('[data-quotas]', el).innerHTML = `<div class="bx-card-h"><h3>${I.clock}Today</h3><span class="bx-sub">resets ${u.resetsAt ? esc(X.hm(u.resetsAt)) : '00:00 UTC'}</span></div>
      <ul class="bx-quotas"><li><span>Live agents</span><b class="mono">${live}/${l.agents ?? '–'}</b>${bar(live, l.agents)}</li>${LIM.map(([k, t]) => `<li><span>${t}</span><b class="mono">${u[k] ?? 0}/${l[k] ?? '–'}</b>${bar(u[k] || 0, l[k])}</li>`).join('')}</ul>`;
    paintMine();
  }
  const shortCa = (to) => (X.ADDR.test(String(to || '')) ? X.short(to, 4) + ' ($GWEI, full address on the home page)' : to || '<$GWEI contract, set at launch>');
  function tierBar(p) {
    const b = Number(p.balance) || 0, h = Number(p.holderMin) || 1, pr = Number(p.proMin) || h * 5;
    const pct = Math.min(100, (b / pr) * 100), hp = (h / pr) * 100;
    return `<span class="bx-tbar"><i style="width:${pct}%"></i><em style="left:${hp}%" title="Holder">H</em><em style="left:100%" title="Pro">P</em></span><small>${b >= pr ? 'Pro reached' : b >= h ? X.num(pr - b) + ' more for Pro' : X.num(h - b) + ' more for Holder'}</small>`;
  }
  function paintMine() {
    const box = $('[data-mine]', el), ag = (S.me.agents || []).map(BD.normalize.agentRow);
    box.innerHTML = `<div class="bx-card-h"><h3>${I.agent}My agents</h3><a class="bx-btn bx-btn--ember bx-btn--sm" href="#studio">${I.plus}New agent</a></div>` + (!ag.length ? X.empty({ gem: true, title: 'No agent yet', text: 'Write one in plain words in the Studio. It goes live once it passes the Exam.', action: '<a class="bx-btn bx-btn--quiet bx-btn--sm" href="#studio">Open the Studio</a>' })
      : `<ul class="bx-mine">${ag.map((a) => `<li><a class="bx-mine__n" href="#agent/${encodeURIComponent(a.id)}"><span class="bx-agav" data-k="community">${I.agent}</span><span><b>${esc(a.name)}</b><small>${esc(a.style)} · ${a.markets.slice(0, 4).join(', ')}${a.markets.length > 4 ? '…' : ''}</small></span></a>
        <span class="bx-mine__s"><span class="bx-pill ${a.status === 'running' ? 'bx-pill--ok' : 'bx-pill--warn'}">${esc(a.status)}</span><b class="mono bx-${X.tone(a.ret)}">${X.pct(a.ret, 2)}</b>${CH.spark(a.spark, { w: 90, h: 28, base: 10000 })}</span>
        <span class="bx-row bx-row--tight">${a.status === 'paused' ? `<button class="bx-btn bx-btn--quiet bx-btn--xs" type="button" data-act="resume" data-id="${esc(a.id)}">Resume</button>` : a.status === 'running' ? `<button class="bx-btn bx-btn--quiet bx-btn--xs" type="button" data-act="pause" data-id="${esc(a.id)}">Pause</button>` : ''}${a.status !== 'deleted' ? `<button class="bx-btn bx-btn--out bx-btn--xs" type="button" data-act="delete" data-id="${esc(a.id)}">Remove</button>` : ''}</span></li>`).join('')}</ul>`);
  }

  async function load() {
    const my = ++S.seq;
    if (!S.plans) BD.plans().then((p) => { S.plans = p; const b = el && $('[data-plans]', el); if (b) b.innerHTML = plansHtml(S.me && S.me.plan && S.me.plan.tier); }).catch((e) => { const b = el && $('[data-plans]', el); if (b) b.innerHTML = X.errorBox(e, () => { S.plans = null; load(); }); });
    if (!W.addr) { el.innerHTML = guest(); return; }
    if (!el.querySelector('[data-tier]')) el.innerHTML = shell();
    if (S.plans) $('[data-plans]', el).innerHTML = plansHtml(S.me && S.me.plan && S.me.plan.tier);
    if (!A.session()) { $('[data-acctbar]', el).innerHTML = `<div class="bx-acctbar"><button class="bx-btn bx-btn--ember bx-btn--sm" type="button" data-signin>${I.lock}Sign in (free signature)</button></div>`; signedOut(); return; }
    try {
      let me;
      try { me = await BD.me(); } catch (e) { if (BD.PREVIEW && BD.OFFLINE(e)) { me = await BD.fixture('me'); } else throw e; }
      if (my !== S.seq) return; S.me = me; S.err = null; paintMe();
      if (S.plans) $('[data-plans]', el).innerHTML = plansHtml(me.plan && me.plan.tier);
    } catch (e) { if (my !== S.seq) return; S.err = e; $('[data-tier]', el).innerHTML = X.errorBox(e, load); }
  }

  function wire() {
    el.addEventListener('click', async (e) => {
      if (e.target.closest('[data-signin]')) { try { await A.ensure('Sign in to see your plan, quotas and agents.'); } catch (er) {} return; }
      if (e.target.closest('[data-signout]')) { await A.signOut(); X.toast('Signed out of every session of this account.'); load(); return; }
      if (e.target.closest('[data-link]')) { try { await A.link(); S.me = null; load(); } catch (er) {} return; }
      const ul = e.target.closest('[data-unlink]');
      if (ul) { if (!(await X.confirmBox({ title: 'Unlink this wallet?', text: `<span class="mono">${esc(ul.dataset.unlink)}</span> stops counting for your plan. You can link it again later.`, ok: 'Unlink' }))) return; try { await X.api('/wallets/unlink', { method: 'POST', body: { address: ul.dataset.unlink } }); X.toast('Wallet unlinked.'); load(); } catch (er) { X.toast(X.errText(er), 'warn'); } return; }
      if (e.target.closest('[data-reread]')) { const out = $('[data-reout]', el); out.innerHTML = X.skeleton(2, 16); try { const r = await BV.tier((S.me.account.wallets || []).map((w) => w.address)); out.innerHTML = BV.tierHtml(r); } catch (er) { out.innerHTML = X.errorBox(er); } return; }
      const act = e.target.closest('[data-act]');
      if (act) {
        const id = act.dataset.id, a = act.dataset.act;
        if (a === 'delete' && !(await X.confirmBox({ title: 'Remove this agent?', text: 'It leaves the board and stops trading. Its ledger stays public and readable.', ok: 'Remove', danger: true }))) return;
        act.disabled = true;
        try { await X.api(`/agents/${encodeURIComponent(id)}${a === 'delete' ? '' : '/' + a}`, { method: a === 'delete' ? 'DELETE' : 'POST', body: a === 'delete' ? undefined : {} }); X.toast(a === 'delete' ? 'Removed. Its ledger stays readable.' : 'Done.'); load(); }
        catch (er) { act.disabled = false; X.toast(X.errText(er), 'warn'); }
      }
    });
  }

  APP.views.account = {
    render(root) { el = root; el.innerHTML = ''; if (!root._wired) { root._wired = true; wire(); } load(); },
  };
  const again = () => { if (el && !el.hidden) { S.me = null; el.innerHTML = ''; load(); } };
  W.on(again); A.on(again);
})();
