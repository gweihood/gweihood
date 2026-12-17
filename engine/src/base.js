/* GWEIHOOD engine · base: constants, helpers, Lighter client, site config, chain reads, auth, quotas, Workers AI.
   Bundled by build.py after noble.js and the gwei-lib (available here as GWEI.*). See API.md for the contract. */

const LIGHTER = 'https://api.rh.lighter.xyz/api/v1';
const RPCS = ['https://robinhood-rpc.publicnode.com', 'https://robinhood.drpc.org'];
const ENGINE_ORIGIN = 'https://gweihood-engine.pages.dev';
const ADDR = /^0x[0-9a-fA-F]{40}$/;
const HR = 3600, DAY = 86400;
const REPLAY_HOURS = 168;                  // the desk replays its rules on the last 7 days before it went live
const HISTORY_DAYS = 75;                   // candles kept for exams (45-day window + warm-up)
const SYNC_CHUNK_DAYS = 20;                // Lighter returns at most 500 candles a call
const GRACE = 90;                          // seconds after an hourly close before the candle is read as final
const LATE_OK = 600;                       // a market with no candle 10 min after the close is treated as "no trade that hour"
const FETCH_BUDGET = 40;                   // Lighter fetches per tick (Workers Free: 50 subrequests per invocation)
const MAX_HOURS_PER_TICK = 24;
const SESSION_SEC = 7 * DAY;
const MAX_USER_AGENTS = 150;               // running user agents across everyone (D1 Free write budget)
const WRITE_BUDGET = 80000;                // D1 rows written a day before the engine pauses history backfill
const LIMITS = {
  free: { asks: 5, agents: 1, parses: 10, exams: 20, reviews: 0 },
  holder: { asks: 40, agents: 3, parses: 50, exams: 100, reviews: 5 },
  pro: { asks: 150, agents: 10, parses: 200, exams: 300, reviews: 30 },
};
const VISITOR = { asks: 3, parses: 3, exams: 10, reviews: 0 };
const AI_BIG = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const AI_SMALL = '@cf/meta/llama-3.1-8b-instruct-fast';
// neurons per million tokens (Workers AI price list ÷ $0.011 per 1k neurons) to keep the account inside 10k neurons a day
const NEURONS = { [AI_BIG]: [26668, 204805], [AI_SMALL]: [4119, 34868] };
const AI_DAY_BUDGET = 9000, AI_BIG_UNTIL = 6500;
// MeloTTS ≈ 18 neurons per audio minute. Deepgram Aura works too but costs ≈ 1.4 neurons per character (a 600-char answer ≈ 800 of the
// 10k free daily neurons), so it is not in the chain; the browser's speechSynthesis is the fallback.
// MeloTTS was deprecated on Workers AI on 2026-11-20 (error 5028), so voice is Deepgram Aura-1 (~1.4 neurons per character), kept on a
// tight budget of its own: at most 300 characters per clip, TTS_DAY_NEURONS a day, and never past the shared AI budget. Clips are edge-cached.
const TTS_MODELS = ['@cf/deepgram/aura-1', '@cf/myshell-ai/melotts'], TTS_MAX_CHARS = 300, TTS_DAY_NEURONS = 2500;
const ttsCost = (model, chars) => (model.includes('aura-2') ? 2.8 : model.includes('aura') ? 1.4 : 0.02) * chars;
// the five rule-based house agents (ALPHA, the AI agent, lives in ai.js). Names must match what the playbook really does.
const HOUSE = [
  { id: 'whale', name: 'WHALE', playbook: 'ema_cross', sizePct: 12, tagline: 'Moves slow, moves big: EMA 20/50 cross with a bigger slice of the book.' },
  { id: 'sniper', name: 'SNIPER', playbook: 'breakout20', sizePct: 8, tagline: 'Waits for the 20-hour high, then strikes.' },
  { id: 'scalper', name: 'SCALPER', playbook: 'bb_revert', sizePct: 8, tagline: 'Quick in and out on Bollinger stretches.' },
  { id: 'degen', name: 'DEGEN', playbook: 'rsi_revert', sizePct: 8, tagline: 'Buys the scariest dips: RSI under 30, out at RSI 50.' },
  { id: 'hodler', name: 'HODLER', playbook: 'momentum72', sizePct: 8, tagline: 'Rides 72-hour trends and holds longer.' },
];
const HOUSE_IDS = new Set(HOUSE.map((h) => h.id));
const ORIGINS = [/^https:\/\/(www\.)?gweihood\.xyz$/, /^https:\/\/([a-z0-9-]+\.)?gweihood\.pages\.dev$/, /^https:\/\/([a-z0-9-]+\.)?gweihood-engine\.pages\.dev$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
const SITE_WORKERS = /^((www\.)?gweihood\.xyz|([a-z0-9-]+\.)?gweihood\.pages\.dev)$/;
const PAPER_NOTE = 'Paper money. Real prices. Every fill signed. No real money is traded.';
const FEED_DELAY_DEFAULT = 900;          // non-holders see fills 15 min after they are recorded (env FEED_DELAY_SEC)
const REGISTRY_8004 = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';   // ERC-8004 IdentityRegistry on Robinhood Chain
const SITE_URL = 'https://gweihood.xyz';

const nowS = () => Math.floor(Date.now() / 1000);
const isoOf = (t) => (t ? new Date(t * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z') : null);
const utcDay = (t = nowS()) => new Date(t * 1000).toISOString().slice(0, 10);
const nextMidnight = (t = nowS()) => (Math.floor(t / DAY) + 1) * DAY;
const lowAddr = (a) => (typeof a === 'string' && ADDR.test(a) ? a.toLowerCase() : null);
const shortAddr = (a) => (a ? a.slice(0, 6) + '…' + a.slice(-4) : null);
const rnd2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
const jp = (s, d) => { try { return s ? JSON.parse(s) : d; } catch (e) { return d; } };
const randHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const hourOf = (t) => Math.floor(t / HR) * HR;
const lastClosedHour = (now) => hourOf(now - GRACE) - HR;     // open time of the newest candle that closed ≥ GRACE ago
const fmtUtc = (t) => new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

class HErr extends Error { constructor(status, code, message, extra) { super(message); this.status = status; this.code = code; this.extra = extra || {}; } }
const J = (obj, status = 200, headers = {}) => new Response(JSON.stringify(obj), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...headers },
});
const ERR = (status, code, message, extra = {}) => J({ error: { code, message, ...extra } }, status, extra.retryAfter ? { 'retry-after': String(extra.retryAfter) } : {});

// ---------------- rate limits (per isolate, in memory) ----------------
const buckets = new Map();
function limit(key, n, ms) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now > b.reset) { b = { n: 0, reset: now + ms }; buckets.set(key, b); }
  if (++b.n > n) throw new HErr(429, 'rate_limited', 'Too many requests. Wait a moment and try again.', { retryAfter: Math.max(1, Math.ceil((b.reset - now) / 1000)) });
  if (buckets.size > 5000) for (const [k, v] of buckets) if (now > v.reset) buckets.delete(k);
}
function clientIp(request) {
  const fwd = request.headers.get('x-ow-ip');
  if (fwd && SITE_WORKERS.test(request.headers.get('cf-worker') || '')) return fwd.slice(0, 64);
  return request.headers.get('cf-connecting-ip') || 'local';
}

// ---------------- Lighter (public API) ----------------
const lmemo = new Map();
const lstate = { fails: 0, until: 0 };
async function lighter(io, path, params, ttl = 0) {
  const url = LIGHTER + path + (params ? '?' + new URLSearchParams(params).toString() : '');
  if (ttl) { const hit = lmemo.get(url); if (hit && Date.now() - hit.t < ttl * 1000) return hit.v; }
  if (Date.now() < lstate.until) throw new HErr(502, 'upstream', 'Lighter is not answering right now. Trying again shortly.', { retryAfter: Math.ceil((lstate.until - Date.now()) / 1000) });
  if (io.n >= io.max) throw new HErr(503, 'budget', 'Fetch budget for this run is used.');
  let r;
  for (let attempt = 0; ; attempt++) {
    io.n++;
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 9000);
    try { r = await fetch(url, { headers: { accept: 'application/json' }, signal: ctl.signal }); break; }
    catch (e) { if (attempt >= 1 || io.n >= io.max) { lfail(); throw new HErr(502, 'upstream', 'Lighter did not answer.'); } await new Promise((ok) => setTimeout(ok, 400)); }
    finally { clearTimeout(timer); }
  }
  if (!r.ok) { if (r.status === 429 || r.status >= 500) lfail(); throw new HErr(502, 'upstream', 'Lighter answered with HTTP ' + r.status + '.'); }
  const v = await r.json();
  lstate.fails = 0;
  if (ttl) { lmemo.set(url, { t: Date.now(), v }); if (lmemo.size > 300) for (const k of [...lmemo.keys()].slice(0, 100)) lmemo.delete(k); }
  return v;
}
function lfail() { lstate.fails++; if (lstate.fails >= 3) lstate.until = Date.now() + Math.min(60, 2 * 2 ** Math.min(5, lstate.fails - 3)) * 1000; }
const candleUrl = (mid, s, e, n) => `${LIGHTER}/candles?market_id=${mid}&resolution=1h&start_timestamp=${s}&end_timestamp=${e}&count_back=${n}`;
// closed 1h candles in [s, e] (open times, unix s) → [[t, o, h, l, c, v]]
async function fetchCandles(io, mid, s, e) {
  const n = Math.min(500, Math.round((e - s) / HR) + 1);
  const j = await lighter(io, '/candles', { market_id: mid, resolution: '1h', start_timestamp: s, end_timestamp: e + HR - 1, count_back: n });
  const out = [];
  for (const c of (j && j.c) || []) {
    const t = Math.round(c.t / 1000);
    if (t < s || t > e || t % HR) continue;
    if (![c.o, c.h, c.l, c.c].every((x) => typeof x === 'number' && isFinite(x) && x > 0)) continue;
    out.push([t, c.o, c.h, c.l, c.c, typeof c.v === 'number' ? c.v : 0]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out;
}

// ---------------- site config.js: CA + tier thresholds (cached 60 s) ----------------
let cfgMemo = { t: 0, v: null };
async function siteCfg(env, io) {
  if (cfgMemo.v && Date.now() - cfgMemo.t < 60000) return cfgMemo.v;
  const urls = String(env.CONFIG_URL || 'https://gweihood.pages.dev/config.js').split(',').map((s) => s.trim()).filter(Boolean);
  let v = null;
  for (const u of urls) {
    try {
      if (io) io.n++;
      const r = await fetch(u, { headers: { accept: 'text/javascript' }, cf: { cacheTtl: 30 } });
      if (!r.ok) continue;
      const s = await r.text();
      const str = (k) => { const m = s.match(new RegExp(k + "\\s*:\\s*['\"`]([^'\"`]*)['\"`]")); return m ? m[1] : ''; };
      const numv = (k, d) => { const m = s.match(new RegExp(k + '\\s*:\\s*([0-9_e.]+)')); const n = m ? Number(m[1].replace(/_/g, '')) : NaN; return isFinite(n) && n > 0 ? n : d; };
      v = { ca: lowAddr(str('contractAddress')) || '', holderMin: numv('holderMin', 1e6), proMin: numv('proMin', 5e6), src: u };
      break;
    } catch (e) {}
  }
  if (!v) v = cfgMemo.v || { ca: '', holderMin: 1e6, proMin: 5e6, src: null };
  // the token address: env TOKEN_CA wins ('none' = not live yet), then the older CA_OVERRIDE, then config.js contractAddress
  const envCa = env.TOKEN_CA || env.CA_OVERRIDE;
  if (envCa) v = { ...v, ca: envCa === 'none' ? '' : lowAddr(envCa) || '' };
  cfgMemo = { t: Date.now(), v };
  return v;
}

// ---------------- Robinhood Chain RPC ----------------
async function rpcBatch(io, calls) {
  for (const u of RPCS) {
    if (io) io.n++;
    try {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctl.signal, body: JSON.stringify(calls.map((c, i) => ({ jsonrpc: '2.0', id: i, method: c.method, params: c.params }))) });
      clearTimeout(timer);
      const j = await r.json();
      if (Array.isArray(j)) { const out = new Array(calls.length).fill(null); for (const x of j) if (x && x.id != null && x.result != null) out[x.id] = x.result; if (out.every((x) => x != null)) return { out, rpc: u }; }
    } catch (e) {}
  }
  throw new HErr(502, 'upstream', 'Robinhood Chain RPC did not answer. Try again in a minute.');
}
const pad32 = (a) => a.toLowerCase().replace(/^0x/, '').padStart(64, '0');
const bigOf = (h) => { try { return h && h !== '0x' ? BigInt(h) : 0n; } catch (e) { return 0n; } };
function units(raw, dec) { const d = 10n ** BigInt(dec); const whole = raw / d, frac = (raw % d).toString().padStart(dec, '0').slice(0, 4).replace(/0+$/, ''); return Number(whole.toString() + (frac ? '.' + frac : '')); }
// sums balanceOf over wallets → plan. Cached in the account row for 10 min.
async function readPlan(env, io, wallets) {
  const cfg = await siteCfg(env, io);
  const base = { holderMin: cfg.holderMin, proMin: cfg.proMin, ca: cfg.ca, readAt: nowS(), refreshAfter: nowS() + 600 };
  if (!cfg.ca) return { ...base, tier: 'free', balance: 0, live: false, perWallet: wallets.map((a) => ({ address: a, balance: 0, call: null })), block: null, rpc: null, note: 'The $GWEI contract does not exist yet, so every account is on Free.' };
  const calls = wallets.map((a) => ({ method: 'eth_call', params: [{ to: cfg.ca, data: '0x70a08231' + pad32(a) }, 'latest'] }));
  calls.push({ method: 'eth_call', params: [{ to: cfg.ca, data: '0x313ce567' }, 'latest'] }, { method: 'eth_blockNumber', params: [] });
  const { out, rpc } = await rpcBatch(io, calls);
  const dec = Number(bigOf(out[wallets.length])) || 18, block = Number(bigOf(out[wallets.length + 1]));
  let sum = 0n;
  const perWallet = wallets.map((a, i) => { const raw = bigOf(out[i]); sum += raw; return { address: a, balance: units(raw, dec), call: { method: 'eth_call', to: cfg.ca, data: calls[i].params[0].data, block: 'latest' } }; });
  const bal = units(sum, dec);
  const tier = bal >= cfg.proMin ? 'pro' : bal >= cfg.holderMin ? 'holder' : 'free';
  return { ...base, tier, balance: bal, live: true, perWallet, block, rpc, decimals: dec, note: 'Balance of $GWEI summed over your linked wallets, read on-chain with balanceOf.' };
}

// ---------------- auth: personal_sign + HMAC session ----------------
function recoverSigner(msg, sig) {
  const N = globalThis.QHNoble;
  const bytes = new TextEncoder().encode(msg);
  const prefix = new TextEncoder().encode('\x19Ethereum Signed Message:\n' + bytes.length);
  const hash = N.keccak_256(N.concatBytes(prefix, bytes));
  const s = String(sig).replace(/^0x/, '');
  if (!/^[0-9a-fA-F]{130}$/.test(s)) throw new HErr(400, 'bad_signature', 'The signature must be 65 bytes of hex.');
  let v = parseInt(s.slice(128, 130), 16); if (v >= 27) v -= 27;
  if (v !== 0 && v !== 1) throw new HErr(400, 'bad_signature', 'The signature recovery byte is not valid.');
  const pub = N.secp256k1.Signature.fromCompact(s.slice(0, 128)).addRecoveryBit(v).recoverPublicKey(hash).toRawBytes(false);
  return '0x' + N.bytesToHex(N.keccak_256(pub.slice(1)).slice(-20));
}
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ub64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function hmacKey(env) {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) throw new HErr(503, 'auth_not_configured', 'Sign-in is not configured on the engine yet.');
  return crypto.subtle.importKey('raw', new TextEncoder().encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function issueToken(env, acct, addr, sv) {
  const now = nowS(), body = b64u(new TextEncoder().encode(JSON.stringify({ a: acct, w: addr, v: sv, iat: now, exp: now + SESSION_SEC })));
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(env), new TextEncoder().encode('ow1.' + body)));
  return { token: 'ow1.' + body + '.' + b64u(mac), exp: now + SESSION_SEC };
}
// → { acct, addr, exp } or throws 401. optional=true returns null when no token is sent.
async function session(env, request, optional) {
  const h = request.headers.get('authorization') || '';
  if (!h && optional) return null;
  const m = h.match(/^Bearer\s+(ow1\.[A-Za-z0-9_-]{10,600}\.[A-Za-z0-9_-]{20,80})$/);
  if (!m) throw new HErr(401, 'unauthorized', 'Sign in with your wallet first.');
  const [, body, mac] = m[1].split('.');
  let ok = false;
  try { ok = await crypto.subtle.verify('HMAC', await hmacKey(env), ub64u(mac), new TextEncoder().encode('ow1.' + body)); } catch (e) { if (e instanceof HErr) throw e; }
  if (!ok) throw new HErr(401, 'unauthorized', 'This session is not valid. Sign in again.');
  const p = jp(new TextDecoder().decode(ub64u(body)), null);
  if (!p || !p.a || !lowAddr(p.w) || !(p.exp > nowS())) throw new HErr(401, 'session_expired', 'Your session has expired. Sign in again.');
  const row = await env.DB.prepare('SELECT sv FROM accounts WHERE id = ?').bind(p.a).first();
  if (!row || row.sv !== p.v) throw new HErr(401, 'session_expired', 'You signed out. Sign in again.');
  return { acct: p.a, addr: p.w, exp: p.exp };
}
async function walletsOf(env, acct) {
  return ((await env.DB.prepare('SELECT addr, linked FROM wallets WHERE acct = ? ORDER BY linked').bind(acct).all()).results || []);
}
// plan of an account (cached 10 min in accounts.plan; force = read now)
async function planOf(env, acct, force) {
  const row = await env.DB.prepare('SELECT plan FROM accounts WHERE id = ?').bind(acct).first();
  const cached = row && jp(row.plan, null);
  const cfg = await siteCfg(env, null);
  if (!force && cached && cached.refreshAfter > nowS() && cached.ca === cfg.ca && cached.holderMin === cfg.holderMin && cached.proMin === cfg.proMin) return cached;
  const ws = (await walletsOf(env, acct)).map((w) => w.addr);
  let p;
  try { p = await readPlan(env, { n: 0, max: 6 }, ws); }
  catch (e) { if (cached) return { ...cached, stale: true }; throw e; }
  await env.DB.prepare('UPDATE accounts SET plan = ? WHERE id = ?').bind(JSON.stringify(p), acct).run();
  return p;
}

// ---------------- quotas (D1, per UTC day) ----------------
async function visitorKey(env, request) {
  const ip = clientIp(request);
  const h = await GWEI.sha256hex(ip + '|' + utcDay() + '|' + (env.SESSION_SECRET || 'gwei'));
  return 'v:' + h.slice(0, 16);
}
// who is asking: { key, plan, limits }; quota(kind) checks and counts one use
async function whoFor(env, request) {
  const s = await session(env, request, true);
  if (s) { const p = await planOf(env, s.acct).catch(() => ({ tier: 'free' })); return { s, key: 'a:' + s.acct, plan: p.tier, limits: LIMITS[p.tier] }; }
  return { s: null, key: await visitorKey(env, request), plan: 'visitor', limits: VISITOR };
}
async function useQuota(env, who, kind) {
  const lim = who.limits[kind] || 0, day = utcDay();
  if (!lim) throw new HErr(403, 'plan_required', kind === 'reviews' ? 'The desk reviews agents for Holder and Pro accounts.' : 'Sign in to use this.', { plan: who.plan });
  const k = `q|${kind}|${who.key}|${day}`;
  const r = await env.DB.prepare('INSERT INTO usage (k, n, day) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = n + 1 RETURNING n').bind(k, day).first();
  const used = r ? r.n : 1;
  const quota = { plan: who.plan, used: Math.min(used, lim), limit: lim, resetsAt: nextMidnight() };
  if (used > lim) throw new HErr(429, 'quota', who.plan === 'visitor' ? `That is today's ${lim} for visitors. Sign in for more, or come back after 00:00 UTC.` : `That is today's ${lim} on the ${who.plan} plan. It resets at 00:00 UTC.`, { limit: lim, plan: who.plan, resetsAt: quota.resetsAt, retryAfter: nextMidnight() - nowS() });
  return quota;
}
async function usageOf(env, key) {
  const day = utcDay(), kinds = ['asks', 'parses', 'exams', 'reviews'];
  const rows = (await env.DB.prepare(`SELECT k, n FROM usage WHERE k IN (${kinds.map(() => '?').join(',')})`).bind(...kinds.map((k) => `q|${k}|${key}|${day}`)).all()).results || [];
  const out = { asks: 0, parses: 0, exams: 0, reviews: 0, day, resetsAt: nextMidnight() };
  for (const r of rows) out[r.k.split('|')[1]] = r.n;
  return out;
}

// ---------------- Workers AI (budgeted) ----------------
async function aiSpent(env) { const r = await env.DB.prepare('SELECT n FROM usage WHERE k = ?').bind('ai|' + utcDay()).first(); return r ? r.n : 0; }
async function aiAdd(env, n) { const day = utcDay(); await env.DB.prepare('INSERT INTO usage (k, n, day) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET n = n + excluded.n').bind('ai|' + day, Math.max(1, Math.round(n)), day).run().catch(() => {}); }
// runs a chat model; prefers the 70B while the day's budget allows. → { text, model } or null
// OpenRouter (ALPHA only, fallback when Workers AI gives no answer): free models, tried in order. The stored model name is the one that really answered.
const OR_MODELS = ['z-ai/glm-5.3:free', 'nvidia/nemotron-3-ultra-550b-a55b:free', 'google/gemma-4-31b-it:free'];
async function orChat(env, messages, o = {}) {
  if (!env.OPENROUTER_KEY) return null;
  try {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(55000),
      headers: { authorization: 'Bearer ' + env.OPENROUTER_KEY, 'content-type': 'application/json', 'HTTP-Referer': 'https://gweihood.xyz', 'X-Title': 'Gweihood' },
      body: JSON.stringify({ models: OR_MODELS, messages, max_tokens: Math.max(1500, o.maxTokens || 400), temperature: o.temperature == null ? 0.4 : o.temperature, reasoning: { effort: 'low', exclude: true } }),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const text = (j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
    if (text.trim()) return { text: text.trim(), model: 'openrouter/' + String(j.model || OR_MODELS[0]) };
  } catch (e) { /* no answer */ }
  return null;
}
async function aiChat(env, messages, o = {}) {
  const r = await waiChat(env, messages, o);
  if (r || !o.openrouter) return r;
  return orChat(env, messages, o);   // ALPHA only: Workers AI unavailable (e.g. daily quota) → OpenRouter
}
async function waiChat(env, messages, o = {}) {
  if (!env.AI) return null;
  const spent = await aiSpent(env);
  if (spent >= AI_DAY_BUDGET) return null;
  const models = o.small || spent >= AI_BIG_UNTIL ? [AI_SMALL] : [AI_BIG, AI_SMALL];
  for (const model of models) {
    try {
      const input = { messages, max_tokens: o.maxTokens || 400, temperature: o.temperature == null ? 0.4 : o.temperature };
      if (o.schema) input.response_format = { type: 'json_schema', json_schema: o.schema };
      const r = await env.AI.run(model, input);
      let text = r && (typeof r.response === 'string' ? r.response : r.response != null ? JSON.stringify(r.response) : '');
      const u = (r && r.usage) || {}, [pi, po] = NEURONS[model];
      await aiAdd(env, ((u.prompt_tokens || 800) * pi + (u.completion_tokens || 200) * po) / 1e6);
      if (text && text.trim()) return { text: text.trim(), model };
    } catch (e) { /* try the next model */ }
  }
  return null;
}
const DESK_VOICE = `You are the Gweihood desk: six AI agents (WHALE, SNIPER, SCALPER, DEGEN, HODLER and ALPHA) that trade Lighter perps (crypto and US stock perps) on Robinhood Chain with PAPER money at real prices. Every fill is signed and hash-chained. No real money is traded.
Voice: English, terse, trader-desk, a bit of crypto slang (size, chop, bid, rekt, bags) used sparingly, always honest. Say paper money plainly when you talk about results. Never hype. Never promise profit. Never tell anyone to buy or sell with real money; never present leverage as a good idea. "Stay out" is a respectable answer. Use only the numbers you are given; never invent prices, dates or results. No emojis, no hashtags, no exclamation marks.`;
