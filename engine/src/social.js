/* GWEIHOOD engine · the token loop and the social layer (API.md sections 2.1 to 2.8):
   - the feed delay: visitors and Free accounts see fills FEED_DELAY_SEC (default 900 s) after they are recorded; Holders see them live;
   - the Record and the fill feed;
   - Follow / Fade (one vote per account or per visitor IP hash) and Back an agent (EIP-191 signed by a wallet, weighted by the
     $GWEI balance read on-chain when the board is viewed; 0 while the token does not exist);
   - the Pons migration meter (/api/curve), the ERC-8004 agent cards (/.well-known/agents/<id>.json);
   - Telegram fill alerts (only with env TG_BOT_TOKEN + TG_ALERT_CHAT). */

// ---------------- feed delay ----------------
function feedDelay(env) { const n = Number(env && env.FEED_DELAY_SEC); return env && env.FEED_DELAY_SEC != null && env.FEED_DELAY_SEC !== '' && Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n), DAY) : FEED_DELAY_DEFAULT; }
const fmtInt = (x) => Math.round(x).toLocaleString('en-US');
// who reads: Holder / Pro sessions get real time; everyone else the delayed view. A bad token never fails a public read.
async function feedView(env, request) {
  const delay = feedDelay(env), now = nowS();
  let tier = 'visitor', bad = false;
  if (request && request.headers.get('authorization')) {
    try {
      const s = await session(env, request, true);
      if (s) { const p = await planOf(env, s.acct).catch(() => ({ tier: 'free' })); tier = p.tier || 'free'; }
    } catch (e) { bad = true; }
  }
  const realtime = delay === 0 || tier === 'holder' || tier === 'pro';
  const cfg = cfgMemo.v || { holderMin: 1e6 };
  const note = realtime ? (delay === 0 ? 'Real time for everyone.' : 'Real time: Holder feed.')
    : `Fills show ${Math.round(delay / 60)} min after they are recorded. Holders of ${fmtInt(cfg.holderMin)}+ $GWEI see them in real time.` + (bad ? ' (Your session is not valid, so this is the public feed.)' : '');
  return { realtime, delaySec: delay, cutoff: realtime ? null : now - delay, tier, now, note };
}
const PUBLIC_VIEW = (env) => ({ realtime: feedDelay(env) === 0, delaySec: feedDelay(env), cutoff: feedDelay(env) === 0 ? null : nowS() - feedDelay(env), tier: 'visitor', now: nowS(), note: `Fills show ${Math.round(feedDelay(env) / 60)} min after they are recorded.` });
const feedOut = (v) => ({ realtime: v.realtime, delaySec: v.delaySec, cutoff: v.cutoff, tier: v.tier, note: v.note });
const feedFlags = (v) => ({ feed: feedOut(v), delayed: !v.realtime, delayMin: v.realtime ? 0 : Math.round(v.delaySec / 60) });
const cutOf = (v) => (v && !v.realtime ? v.cutoff : 4e9);     // rec <= cutOf(view)
function notYet(env, row, v) {
  if (v.realtime || row.rec == null || row.rec <= v.cutoff) return;
  throw new HErr(425, 'not_public_yet', `This fill is ${Math.round(v.delaySec / 60)} minutes from public. Holders see it now; everyone sees it at ${fmtUtc(row.rec + v.delaySec)}.`, { publicAt: row.rec + v.delaySec, retryAfter: Math.max(1, row.rec + v.delaySec - nowS()) });
}

// ---------------- the fill feed ----------------
async function apiFeed(env, url, v) {
  const since = Math.max(0, Number(url.searchParams.get('since')) || nowS() - DAY), lim = Math.max(1, Math.min(200, Number(url.searchParams.get('limit')) || 100));
  const cut = cutOf(v);
  let rows = ((await env.DB.prepare(`SELECT ${TCOLS} FROM trades WHERE rec > ? AND rec <= ? ORDER BY rec, agent, seq LIMIT ?`).bind(since, cut, lim).all()).results) || [];
  let more = false;
  if (rows.length === lim) {   // never cut one tick's fills in half: drop the last group, or read it whole when it is the only one
    more = true;
    const last = rows[rows.length - 1].rec, keep = rows.filter((r) => r.rec !== last);
    rows = keep.length ? keep : ((await env.DB.prepare(`SELECT ${TCOLS} FROM trades WHERE rec = ? ORDER BY agent, seq LIMIT 1000`).bind(last).all()).results || []);
  }
  const until = rows.length ? rows[rows.length - 1].rec : Math.min(Math.max(since, v.realtime ? nowS() : v.cutoff), nowS());
  return { paper: true, note: PAPER_NOTE, ...feedFlags(v), since, until, trades: rows.map(tradeOut), more };
}

// ---------------- the Record ----------------
const RECORD_RULES = { long: 'a buy is right if the close at the mark is above the fill price', exit: 'a sell is right if the close at the mark is below the fill price (it dodged a drop)',
  h1: 'close of the 1h candle that opens at hour + 3600', h24: 'close of the 1h candle that opens at hour + 86400', flat: 'equal close: scored, not right', void: 'no candle at the mark: left out of the hit rate',
  avgMovePct: 'average move in the direction of the call, in %', nothingDeleted: true };
async function apiRecord(env, id, url, v) {
  if (!AGENT_ID.test(id)) throw new HErr(400, 'bad_id', 'Not an agent id.');
  const lim = Math.max(1, Math.min(500, Number(url.searchParams.get('limit')) || 100)), before = Number(url.searchParams.get('before')) || 1e12;
  const [meta, ag, r] = await Promise.all([loadMeta(env.DB), env.DB.prepare('SELECT id, name FROM agents WHERE id = ?').bind(id).first(),
    env.DB.prepare('SELECT agent, seq, mode, sym, kind, side, h, px, rec, c1, m1, r1, c24, m24, r24 FROM calls WHERE agent = ? AND seq < ? AND rec <= ? ORDER BY seq DESC LIMIT ?').bind(id, before, cutOf(v), lim).all()]);
  if (!ag) throw new HErr(404, 'not_found', 'No agent with this id.');
  const rec = (meta.S && meta.S.rec && meta.S.rec[id]) || null;
  const mark = (t, c, m, res) => (res == null ? null : { t, at: t + HR, close: c, price: c, movePct: m, result: resName(res), hit: res === 1 });
  const calls = (r.results || []).map((x) => ({ id: x.agent + '.' + x.seq, tradeId: x.agent + '.' + x.seq, seq: x.seq, mode: x.mode, call: x.side === 'buy' ? 'long' : 'exit', side: x.side, sym: x.sym, kind: x.kind,
    hour: x.h, at: x.h + HR, price: x.px, h1: mark(x.h + HR, x.c1, x.m1, x.r1), h24: mark(x.h + DAY, x.c24, x.m24, x.r24) }));
  const minSeq = calls.length ? calls[calls.length - 1].seq : null;
  const all = recOut(rec && rec.all), live = recOut(rec && rec.live);
  return { agent: id, name: ag.name, paper: true, ...feedFlags(v), rules: RECORD_RULES, summary: { ...all, all, live }, calls, nextBefore: minSeq && minSeq > 1 && calls.length === lim ? minSeq : null };
}
async function apiRecordAll(env, v) {
  const [meta, ag] = await Promise.all([loadMeta(env.DB), env.DB.prepare("SELECT id, name FROM agents WHERE status != 'deleted'").all()]);
  const R = (meta.S && meta.S.rec) || {}, agents = {};
  for (const a of ag.results || []) { const x = R[a.id]; agents[a.id] = { name: a.name, all: recOut(x && x.all), live: recOut(x && x.live) }; }
  return { paper: true, ...feedFlags(v), rules: RECORD_RULES, agents };
}

// ---------------- Follow / Fade + backers counters ----------------
async function socialCounts(env) {
  return rcached('social', 10, async () => {
    const r = await env.DB.prepare('SELECT agent, follows, fades, backers FROM agent_social').all();
    return new Map((r.results || []).map((x) => [x.agent, x]));
  });
}
async function voterOf(env, request) {
  const s = await session(env, request, true).catch(() => null);
  if (s) return { key: 'a:' + s.acct, kind: 'account', s };
  const h = await GWEI.sha256hex('voter|' + clientIp(request) + '|' + (env.SESSION_SECRET || 'gwei'));
  return { key: 'i:' + h.slice(0, 24), kind: 'visitor', s: null };
}
const VOTE = { follow: 1, fade: -1, none: 0 };
async function apiVote(env, request, id, body) {
  if (!AGENT_ID.test(id)) throw new HErr(400, 'bad_id', 'Not an agent id.');
  const want = String((body && (body.vote || body.side)) || '').toLowerCase();
  if (!(want in VOTE)) throw new HErr(400, 'bad_vote', 'vote must be follow, fade or none.');
  const voter = await voterOf(env, request);
  limit('vote|' + voter.key, 20, 60000); limit('voteip|' + clientIp(request), 60, 60000);
  const a = await env.DB.prepare("SELECT id FROM agents WHERE id = ? AND status != 'deleted'").bind(id).first();
  if (!a) throw new HErr(404, 'not_found', 'No agent with this id.');
  const DB = env.DB, now = nowS(), v = VOTE[want];
  await DB.batch([
    v ? DB.prepare('INSERT INTO votes (agent, voter, v, at) VALUES (?, ?, ?, ?) ON CONFLICT(agent, voter) DO UPDATE SET v = excluded.v, at = excluded.at').bind(id, voter.key, v, now)
      : DB.prepare('DELETE FROM votes WHERE agent = ? AND voter = ?').bind(id, voter.key),
    DB.prepare('INSERT INTO agent_social (agent) VALUES (?) ON CONFLICT(agent) DO NOTHING').bind(id),
    DB.prepare('UPDATE agent_social SET follows = (SELECT COUNT(*) FROM votes WHERE agent = ?1 AND v = 1), fades = (SELECT COUNT(*) FROM votes WHERE agent = ?1 AND v = -1) WHERE agent = ?1').bind(id),
  ]);
  rmemoClear();
  const c = await DB.prepare('SELECT follows, fades FROM agent_social WHERE agent = ?').bind(id).first();
  return { agent: id, follows: (c && c.follows) || 0, fades: (c && c.fades) || 0, mine: v === 1 ? 'follow' : v === -1 ? 'fade' : null, voter: voter.kind };
}
async function votesMine(env, key) {
  const r = await env.DB.prepare('SELECT agent, v FROM votes WHERE voter = ?').bind(key).all();
  return Object.fromEntries((r.results || []).map((x) => [x.agent, x.v > 0 ? 'follow' : 'fade']));
}
async function apiVotes(env, request) {
  const voter = await voterOf(env, request);
  const [soc, mine] = await Promise.all([socialCounts(env), votesMine(env, voter.key)]);
  const agents = {};
  for (const [k, x] of soc) agents[k] = { follows: x.follows, fades: x.fades, follow: x.follows, fade: x.fades };
  return { agents, mine, voter: voter.kind };
}

// ---------------- Back an agent ----------------
async function tokenInfo(env) {
  const cfg = await siteCfg(env, null);
  return cfg.ca ? { live: true, ca: cfg.ca, symbol: 'GWEI', note: 'Weight = $GWEI balance read on-chain (balanceOf) when the board is viewed.' }
    : { live: false, ca: null, symbol: 'GWEI', note: 'token not live: every weight is 0 until $GWEI exists.' };
}
// balances of many wallets (chunks of 50 per RPC batch), → { map: addr → balance, block, rpc, partial }
async function balancesOf(env, addrs) {
  const cfg = await siteCfg(env, null);
  const out = { map: new Map(), block: null, rpc: null, partial: false };
  if (!cfg.ca || !addrs.length) { for (const a of addrs) out.map.set(a, 0); return out; }
  const list = addrs.slice(0, 300); out.partial = addrs.length > list.length;
  let dec = 18;
  for (let i = 0; i < list.length; i += 50) {
    const chunk = list.slice(i, i + 50);
    const calls = chunk.map((a) => ({ method: 'eth_call', params: [{ to: cfg.ca, data: '0x70a08231' + pad32(a) }, 'latest'] }));
    if (!i) calls.push({ method: 'eth_call', params: [{ to: cfg.ca, data: '0x313ce567' }, 'latest'] }, { method: 'eth_blockNumber', params: [] });
    const { out: res, rpc } = await rpcBatch({ n: 0, max: 4 }, calls);
    if (!i) { dec = Number(bigOf(res[chunk.length])) || 18; out.block = Number(bigOf(res[chunk.length + 1])); out.rpc = rpc; }
    chunk.forEach((a, k) => out.map.set(a, units(bigOf(res[k]), dec)));
  }
  for (const a of addrs) if (!out.map.has(a)) out.map.set(a, 0);
  return out;
}
const backMessage = (name, id, addr, nonce, now) => (id === 'none'
  ? `Gweihood: I stop backing an agent.\n\nWallet: ${addr}\nNonce: ${nonce}\nIssued at: ${isoOf(now)}\n\nSigning costs nothing and moves nothing.`
  : `Gweihood: I back ${name}.\n\nAgent: ${id}\nWallet: ${addr}\nNonce: ${nonce}\nIssued at: ${isoOf(now)}\n\nBacking is a public, signed vote. No rewards, nothing staked, nothing moves. Weight = my $GWEI balance, read on-chain when the board is viewed.`);
async function apiBackNonce(env, request, body) {
  limit('bnonce|' + clientIp(request), 12, 60000);
  const addr = lowAddr(body && body.address), id = String((body && body.agent) || '').toLowerCase();
  if (!addr) throw new HErr(400, 'bad_address', 'address must be 0x followed by 40 hex characters.');
  let name = null;
  if (id !== 'none') {
    if (!AGENT_ID.test(id)) throw new HErr(400, 'bad_id', 'agent must be an agent id (or "none").');
    const a = await env.DB.prepare("SELECT id, name FROM agents WHERE id = ? AND status != 'deleted'").bind(id).first();
    if (!a) throw new HErr(404, 'not_found', 'No agent with this id.');
    name = a.name;
  }
  const nonce = randHex(16), now = nowS(), message = backMessage(name, id, addr, nonce, now);
  await env.DB.prepare('INSERT INTO nonces (nonce, address, purpose, acct, msg, issued) VALUES (?, ?, ?, ?, ?, ?)').bind(nonce, addr, 'back', id, message, now).run();
  return { message, nonce, expiresIn: 600 };
}
// the site's own message (no nonce): "Gweihood · I back <NAME>.\nWallet: <addr>\nIssued: <ISO UTC>" signed within 10 min, newer than the last backing
const SITE_BACK = /^Gweihood · I back ([A-Za-z0-9 .'-]{2,24})\.\nWallet: (0x[0-9a-fA-F]{40})\nIssued: (\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?Z)$/;
async function apiBack(env, request, body) {
  limit('back|' + clientIp(request), 12, 60000);
  const DB = env.DB, now = nowS();
  let addr, id, msg, sig = String((body && body.signature) || '');
  if (body && body.nonce) {
    const u = await useNonce(env, body, 'back');   // checks the signature against the message the engine issued
    addr = u.addr; id = u.acct; msg = u.msg;
  } else {
    msg = String((body && body.message) || '');
    const m = SITE_BACK.exec(msg);
    addr = lowAddr(body && body.address); id = String((body && body.agent) || '').toLowerCase();
    if (!m || !addr || m[2].toLowerCase() !== addr) throw new HErr(400, 'bad_message', 'Sign the backing message exactly as given (or ask /api/back/nonce for one).');
    const t = Math.floor(Date.parse(m[3]) / 1000);
    if (!(Math.abs(now - t) <= 600)) throw new HErr(400, 'nonce_expired', 'This backing message is older than 10 minutes. Sign a fresh one.');
    const a = await DB.prepare("SELECT id, name FROM agents WHERE id = ? AND status != 'deleted'").bind(id).first();
    if (!a || (m[1].toLowerCase() !== a.name.toLowerCase() && m[1].toLowerCase() !== a.id)) throw new HErr(400, 'bad_message', 'The message names another agent.');
    const old = await DB.prepare('SELECT at FROM backs WHERE addr = ?').bind(addr).first();
    if (old && t <= old.at) throw new HErr(409, 'stale_message', 'This wallet signed a newer backing already.');
    let signer; try { signer = recoverSigner(msg, sig); } catch (e) { if (e instanceof HErr) throw e; throw new HErr(400, 'bad_signature', 'The signature could not be read.'); }
    if (signer.toLowerCase() !== addr) throw new HErr(401, 'signature_mismatch', 'The signature was made by another wallet.');
  }
  const prev = await DB.prepare('SELECT agent FROM backs WHERE addr = ?').bind(addr).first();
  const touched = [...new Set([prev && prev.agent, id !== 'none' ? id : null].filter(Boolean))];
  const st = [];
  if (id === 'none') st.push(DB.prepare('DELETE FROM backs WHERE addr = ?').bind(addr));
  else st.push(DB.prepare('INSERT INTO backs (addr, agent, at, msg, sig) VALUES (?, ?, ?, ?, ?) ON CONFLICT(addr) DO UPDATE SET agent = excluded.agent, at = excluded.at, msg = excluded.msg, sig = excluded.sig').bind(addr, id, now, msg || '', sig));
  for (const t of touched) st.push(DB.prepare('INSERT INTO agent_social (agent) VALUES (?) ON CONFLICT(agent) DO NOTHING').bind(t), DB.prepare('UPDATE agent_social SET backers = (SELECT COUNT(*) FROM backs WHERE agent = ?1) WHERE agent = ?1').bind(t));
  await DB.batch(st);
  rmemoClear();
  const tok = await tokenInfo(env);
  let weight = 0;
  if (tok.live && id !== 'none') { try { weight = (await balancesOf(env, [addr])).map.get(addr) || 0; } catch (e) { weight = null; } }
  return { backing: { address: addr, agent: id === 'none' ? null : id, at: now, message: msg, signature: sig, weight }, token: tok };
}
async function apiBackers(env) {
  return rcached('backers', 30, async () => {
    const [r, ag, tok] = await Promise.all([env.DB.prepare('SELECT addr, agent, at FROM backs ORDER BY at DESC LIMIT 1000').all(),
      env.DB.prepare("SELECT id, name, house FROM agents WHERE status != 'deleted'").all(), tokenInfo(env)]);
    const rows = r.results || [], names = new Map((ag.results || []).map((a) => [a.id, a]));
    let bal = { map: new Map(), block: null, rpc: null, partial: false };
    if (tok.live) { try { bal = await balancesOf(env, rows.map((x) => x.addr)); } catch (e) { bal.error = 'The chain did not answer; weights show 0 for now.'; } }
    const by = new Map();
    for (const x of rows) {
      const a = by.get(x.agent) || { id: x.agent, name: (names.get(x.agent) || {}).name || x.agent, house: !!(names.get(x.agent) || {}).house, wallets: 0, weight: 0 };
      a.wallets++; a.weight = GWEI.r4(a.weight + (bal.map.get(x.addr) || 0)); by.set(x.agent, a);
    }
    for (const [id, a] of names) if (!by.has(id) && a.house) by.set(id, { id, name: a.name, house: true, wallets: 0, weight: 0 });
    const agents = [...by.values()].sort((x, y) => (y.weight - x.weight) || (y.wallets - x.wallets) || (x.id < y.id ? -1 : 1));
    agents.forEach((a, i) => { a.rank = i + 1; a.backers = a.wallets; });
    return { token: tok, readAt: nowS(), block: bal.block, rpc: bal.rpc, partial: bal.partial, error: bal.error || null, agents, board: agents,
      recent: rows.slice(0, 20).map((x) => ({ address: x.addr, short: shortAddr(x.addr), agent: x.agent, at: x.at, weight: bal.map.get(x.addr) || 0 })),
      rules: 'One wallet backs one agent at a time. Weight = $GWEI balance read on-chain at view time. No rewards, nothing staked.' };
  });
}
async function apiBacker(env, addr) {
  const [r, tok] = await Promise.all([env.DB.prepare('SELECT addr, agent, at, msg, sig FROM backs WHERE addr = ?').bind(addr).first(), tokenInfo(env)]);
  if (!r) return { address: addr, agent: null, token: tok };
  let weight = 0;
  if (tok.live) { try { weight = (await balancesOf(env, [addr])).map.get(addr) || 0; } catch (e) { weight = null; } }
  return { address: addr, agent: r.agent, at: r.at, message: r.msg, signature: r.sig, weight, token: tok };
}

// ---------------- Pons migration meter ----------------
const PONS_API = 'https://ponsfamily.com/api/launches/';
let curveMemo = { t: 0, ca: null, v: null };
async function ponsGet(url) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
  try { const r = await fetch(url, { headers: { accept: 'application/json' }, signal: ctl.signal }); if (!r.ok) return { status: r.status, j: null }; return { status: 200, j: await r.json() }; }
  finally { clearTimeout(timer); }
}
async function apiCurve(env) {
  const cfg = await siteCfg(env, null);
  if (!cfg.ca) return { live: false, threshold: 4.2, quote: 'ETH', note: 'Curve opens at launch.' };
  if (curveMemo.ca === cfg.ca && Date.now() - curveMemo.t < 15000) return curveMemo.v;
  let L, T;
  try { [L, T] = await Promise.all([ponsGet(PONS_API + cfg.ca), ponsGet(PONS_API + cfg.ca + '?view=trades')]); }
  catch (e) { L = { status: 0, j: null }; T = { status: 0, j: null }; }
  if (!L.j) {
    if (curveMemo.ca === cfg.ca && curveMemo.v) return { ...curveMemo.v, stale: true };
    if (L.status === 404) return { live: false, ca: cfg.ca, threshold: 4.2, quote: 'ETH', note: 'Pons has no launch record for this CA yet.', page: 'https://ponsfamily.com/launchpad/' + cfg.ca };
    throw new HErr(502, 'upstream', 'Pons did not answer. Trying again shortly.', { retryAfter: 20 });
  }
  const x = L.j, grad = x.stage === 'graduated' || !!x.graduatedAt;
  const thr = x.thresholdQuote != null ? Number(x.thresholdQuote) : 4.2, raised = x.raisedQuote != null ? Number(x.raisedQuote) : grad ? thr : 0;
  const progress = grad ? 1 : x.progress != null ? Number(x.progress) : thr ? raised / thr : 0, qusd = Number(x.quoteUsd) || null;
  const buys = (((T && T.j && T.j.items) || []).filter((t) => t.side === 'buy').slice(0, 12)).map((t) => ({ trader: t.trader, short: shortAddr(t.trader), eth: Number(t.quoteAmount), usd: qusd ? rnd2(Number(t.quoteAmount) * qusd) : null,
    tokens: Number(t.tokenAmount), at: t.timestamp, tx: t.txHash, venue: t.venue,
    side: 'buy', wallet: t.trader }));   // side + wallet: aliases for the site
  const v = { live: true, ca: cfg.ca, stage: x.stage, migrated: grad, progress: Math.min(1, progress), progressPct: rnd2(Math.min(1, progress) * 100),
    raised: GWEI.r4(raised), threshold: thr, remaining: GWEI.r4(Math.max(0, thr - raised)), quote: (x.quote && x.quote.symbol) || 'ETH',
    raisedUsd: x.raisedUsd != null ? rnd2(x.raisedUsd) : null, priceUsd: x.priceUsd != null ? Number(x.priceUsd) : null, marketCapUsd: x.marketCapUsd != null ? rnd2(x.marketCapUsd) : null,
    volumeUsd: x.volumeUsd != null ? rnd2(x.volumeUsd) : null, tradeCount: x.tradeCount != null ? x.tradeCount : null, quoteUsd: qusd, graduatedAt: x.graduatedAt || null, lastTradeAt: x.lastTradeAt || null,
    milestones: [25, 50, 75, 100].map((p) => ({ pct: p, at: GWEI.r4((thr * p) / 100), reached: grad || progress * 100 >= p })),
    buys, page: 'https://ponsfamily.com/launchpad/' + cfg.ca, source: PONS_API + cfg.ca, at: nowS() };
  curveMemo = { t: Date.now(), ca: cfg.ca, v };
  return v;
}

// ---------------- ERC-8004 agent cards ----------------
const CARD_IDS = ['whale', 'sniper', 'scalper', 'degen', 'hodler', 'alpha'];
async function erc8004Of(env) {
  return rcached('erc8004', 60, async () => { const r = await env.DB.prepare("SELECT v FROM meta WHERE k = 'erc8004'").first(); return (r && jp(r.v, {})) || {}; });
}
function identityOf(reg, id) {
  const x = reg[id] || null;
  return { standard: 'ERC-8004', chainId: 4663, registry: REGISTRY_8004, agentId: x ? x.agentId : null, tx: x ? x.tx || null : null,
    card: `${SITE_URL}/.well-known/agents/${id}.json`, note: x ? 'Registered on Robinhood Chain.' : 'Not registered on-chain yet.' };
}
async function apiCard(env, id) {
  if (!CARD_IDS.includes(id)) throw new HErr(404, 'not_found', 'No agent card with this id.');
  const [reg, a] = await Promise.all([erc8004Of(env), env.DB.prepare('SELECT id, name, playbook, rule FROM agents WHERE id = ?').bind(id).first()]);
  const h = HOUSE.find((x) => x.id === id), ai = id === AI_AGENT.id, name = a ? a.name : h ? h.name : AI_AGENT.name;
  const pb = h && GWEI.PLAYBOOK_BY_ID[h.playbook], k = receiptKey(env), x = reg[id];
  return {
    type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
    name: 'Gweihood ' + name,
    description: `${name}: ${taglineOf(id)} ${ai ? 'An LLM (Llama 3.3 70B) makes one decision an hour; every input and answer is stored.' : 'Rule: ' + (pb ? pb.name : '') + '.'} Paper money at real Lighter prices on Robinhood Chain; every fill is signed and hash-chained.`,
    image: `${SITE_URL}/icon-512.png`,
    services: [{ name: 'web', endpoint: `${SITE_URL}/agents/${id}` }, { name: 'MCP', endpoint: `${SITE_URL}/mcp`, version: '2025-06-18' }, { name: 'API', endpoint: `${SITE_URL}/api/v1/agents/${id}` }],
    x402Support: false,
    active: true,
    registrations: x ? [{ agentId: x.agentId, agentRegistry: 'eip155:4663:' + REGISTRY_8004 }] : [],
    supportedTrust: ['reputation'],
    gweihood: { id, strategy: ai ? 'AI agent' : pb ? pb.name : null, paper: true, ledger: `${SITE_URL}/api/v1/verify/chain/${id}`, bundle: `${SITE_URL}/api/v1/proof/bundle/${id}`,
      record: `${SITE_URL}/api/v1/agents/${id}/record`, receiptSigner: k ? k.address : null },
  };
}
async function apiCardIndex(env) {
  const reg = await erc8004Of(env);
  return { registry: REGISTRY_8004, chainId: 4663, agents: CARD_IDS.map((id) => ({ id, agentURI: `${SITE_URL}/.well-known/agents/${id}.json`, agentId: reg[id] ? reg[id].agentId : null, tx: reg[id] ? reg[id].tx || null : null })) };
}

// ---------------- Telegram fill alerts (no-op without TG_BOT_TOKEN + TG_ALERT_CHAT) ----------------
const tgOn = (env) => !!(env.TG_BOT_TOKEN && env.TG_ALERT_CHAT);
function tgDelay(env) { const n = Number(env.TG_ALERT_DELAY_SEC); return env.TG_ALERT_DELAY_SEC != null && env.TG_ALERT_DELAY_SEC !== '' && Number.isFinite(n) && n >= 0 ? Math.min(n, DAY) : feedDelay(env); }
const tesc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function tgLine(t, name) {
  const P = (x) => GWEI.fmtNum(x), usd = (x) => (x < 0 ? '-$' : '$') + GWEI.fmtNum(Math.abs(x), 2);
  const head = t.side === 'buy' ? `<b>${tesc(name)}</b> bought <b>${t.sym}</b> at ${P(t.price)} · ${usd(t.value)} paper`
    : `<b>${tesc(name)}</b> sold <b>${t.sym}</b> at ${P(t.price)} · ${t.pnl >= 0 ? '+' : ''}${usd(t.pnl)} (${t.pnlPct >= 0 ? '+' : ''}${GWEI.fmtNum(t.pnlPct, 2)}%) paper after ${t.hold}h`;
  const why = String(t.say || t.reason || '').replace(/\s+/g, ' ').slice(0, 220);
  return `${head}\n<i>${tesc(why)}</i>\nverify: ${SITE_URL}/verify?id=${t.agent}.${t.seq}`;
}
async function tgFlush(env) {
  if (!tgOn(env) || !env.DB) return { ok: false, reason: 'not configured' };
  const DB = env.DB, now = nowS();
  await DB.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('tgalert', ?)").bind(JSON.stringify({ cur: now, lock: 0 })).run();   // first run: start now, never flood the history
  const got = await DB.prepare("UPDATE meta SET v = json_set(v, '$.lock', ?) WHERE k = 'tgalert' AND CAST(json_extract(v, '$.lock') AS INTEGER) <= ?").bind(now + 60, now).run();
  if (!got.meta || !got.meta.changes) return { ok: true, ran: false };
  const st = jp((await DB.prepare("SELECT v FROM meta WHERE k = 'tgalert'").first() || {}).v, {}) || {};
  const out = { ok: true, ran: true, posted: 0 };
  try {
    const rows = ((await DB.prepare("SELECT agent, seq, sym, side, kind, price, value, pnl, pnl_pct, hold, reason, say, rec FROM trades WHERE rec > ? AND rec <= ? AND mode = 'live' ORDER BY rec, agent, seq LIMIT 40").bind(st.cur || now, now - tgDelay(env)).all()).results) || [];
    if (rows.length) {
      const ids = [...new Set(rows.map((r) => r.agent))];
      const nm = new Map(((await DB.prepare(`SELECT id, name FROM agents WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results || []).map((a) => [a.id, a.name]));
      const lines = rows.map((r) => tgLine({ ...r, pnlPct: r.pnl_pct }, nm.get(r.agent) || r.agent));
      const msgs = [];
      for (let i = 0; i < lines.length && msgs.length < 4; i += 5) msgs.push(lines.slice(i, i + 5).join('\n\n'));
      if (lines.length > 20) msgs[msgs.length - 1] += `\n\n+${lines.length - 20} more fills: ${SITE_URL}/app`;
      for (const m of msgs) {
        const r = await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ chat_id: env.TG_ALERT_CHAT, text: m + '\n\nPaper money. Real prices. Every fill signed.', parse_mode: 'HTML', disable_web_page_preview: true }) });
        const j = await r.json().catch(() => null);
        if (!j || !j.ok) { st.lastError = ((j && j.description) || 'HTTP ' + r.status).slice(0, 160); break; }
        out.posted++; st.lastPostAt = now; st.lastError = null;
      }
      if (out.posted) st.cur = rows[rows.length - 1].rec;
    }
  } finally {
    st.lock = 0;
    await DB.prepare("UPDATE meta SET v = ? WHERE k = 'tgalert'").bind(JSON.stringify(st)).run().catch(() => {});
  }
  return out;
}

// ---------------- Telegram DM alerts per agent ----------------
// People pick agents in a private chat with the bot (/start <agent>, /alerts, /stop); the site worker writes tg_subs.
// Every chat gets each live fill after the public feed delay. A chat linked to an account (POST /api/tg/link → /start l<code>)
// whose wallets hold holderMin+ $GWEI (balanceOf, the same plan read as the site) gets it the moment it is recorded.
// GET /api/tg/fanout runs at most once per 50 s (lock in D1 meta 'tgfan') and sends at most 40 messages a run.
async function apiTgLink(env, request) {
  const s = await session(env, request), now = nowS();
  const code = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare("DELETE FROM nonces WHERE purpose = 'tglink' AND (acct = ? OR issued < ?)").bind(s.acct, now - 900).run();
  await env.DB.prepare("INSERT INTO nonces (nonce, address, purpose, acct, msg, issued) VALUES (?, ?, 'tglink', ?, '', ?)").bind('tg' + code, s.addr, s.acct, now).run();
  return { start: 'l' + code, expiresIn: 900, note: 'Open the Gweihood bot with this start code within 15 minutes. It links that Telegram chat to your account. Nothing is signed or sent.' };
}
async function tgFanout(env) {
  if (!env.TG_BOT_TOKEN || !env.DB) return { ok: false, reason: 'not configured' };
  const DB = env.DB, now = nowS();
  await DB.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('tgfan', ?)").bind(JSON.stringify({ lock: 0 })).run();
  const got = await DB.prepare("UPDATE meta SET v = json_set(v, '$.lock', ?) WHERE k = 'tgfan' AND CAST(json_extract(v, '$.lock') AS INTEGER) <= ?").bind(now + 50, now).run();
  if (!got.meta || !got.meta.changes) return { ok: true, ran: false };
  const out = { ok: true, ran: true, subs: 0, sent: 0, failed: 0 };
  try {
    const subs = ((await DB.prepare('SELECT chat, agents, acct, cur FROM tg_subs WHERE fails < 5 ORDER BY cur LIMIT 300').all()).results) || [];
    out.subs = subs.length;
    if (!subs.length) return out;
    const delay = feedDelay(env), from = Math.min(...subs.map((x) => x.cur || now));
    const rows = ((await DB.prepare("SELECT agent, seq, sym, side, kind, price, value, pnl, pnl_pct, hold, reason, say, rec FROM trades WHERE rec > ? AND rec <= ? AND mode = 'live' ORDER BY rec, agent, seq LIMIT 400").bind(from, now).all()).results) || [];
    if (!rows.length) return out;
    const nm = new Map((((await DB.prepare('SELECT id, name FROM agents').all()).results) || []).map((a) => [a.id, a.name]));
    const tiers = new Map();
    let budget = 40, reads = 15;
    const tierOf = async (acct) => {
      if (tiers.has(acct)) return tiers.get(acct);
      let t = 'free';
      try {
        if (reads-- > 0) t = (await planOf(env, acct)).tier;
        else { const r = await DB.prepare('SELECT plan FROM accounts WHERE id = ?').bind(acct).first(); t = ((r && jp(r.plan, null)) || {}).tier || 'free'; }
      } catch (e) {}
      tiers.set(acct, t); return t;
    };
    for (const s of subs) {
      if (budget <= 0) break;
      const rt = s.acct ? ['holder', 'pro'].includes(await tierOf(s.acct)) : false;
      const upto = rt ? now : now - delay, want = new Set(String(s.agents || '').split(','));
      const due = rows.filter((r) => r.rec > s.cur && r.rec <= upto);
      if (!due.length) continue;
      const cur = due[due.length - 1].rec, mine = due.filter((r) => want.has(r.agent));
      if (!mine.length) { await DB.prepare('UPDATE tg_subs SET cur = ? WHERE chat = ?').bind(cur, s.chat).run(); continue; }
      const text = mine.slice(0, 6).map((r) => tgLine({ ...r, pnlPct: r.pnl_pct }, nm.get(r.agent) || r.agent)).join('\n\n') +
        (mine.length > 6 ? `\n\n+${mine.length - 6} more fills: ${SITE_URL}/app` : '') +
        '\n\n' + (rt ? 'Real time: your linked wallets hold the Holder tier.' : `Sent ${Math.round(delay / 60)} min after each fill (the public delay). Holders get them at once: link Telegram on ${SITE_URL.replace('https://', '')}/dashboard`) +
        '\nPaper money. Real prices. Every fill signed. /stop turns alerts off.';
      budget--;
      const r = await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: s.chat, text: text.slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true }) }).catch(() => null);
      const j = r ? await r.json().catch(() => null) : null;
      if (j && j.ok) { out.sent++; await DB.prepare('UPDATE tg_subs SET cur = ?, fails = 0 WHERE chat = ?').bind(cur, s.chat).run(); continue; }
      out.failed++;
      if (j && j.error_code === 429) break;   // Telegram asks to slow down: the next run continues where this one stopped
      await DB.prepare('UPDATE tg_subs SET fails = ' + (j && j.error_code === 403 ? '5' : 'fails + 1') + ' WHERE chat = ?').bind(s.chat).run();   // 403 = the person blocked the bot
    }
  } finally {
    await DB.prepare("UPDATE meta SET v = json_set(v, '$.lock', 0, '$.at', ?) WHERE k = 'tgfan'").bind(now).run().catch(() => {});
  }
  return out;
}
async function tgStatus(env) {
  const r = await env.DB.prepare("SELECT v FROM meta WHERE k = 'tgalert'").first().catch(() => null), st = (r && jp(r.v, {})) || {};
  return { configured: tgOn(env), delaySec: tgDelay(env), lastPostAt: st.lastPostAt || null, lastError: st.lastError || null };
}
