/* GWEIHOOD engine · signed fill receipts and proof bundles (the "verify it yourself" layer on top of the hash chain).

   Key: the Pages secret RECEIPT_KEY (secp256k1, 32 bytes hex). It lives only in the Cloudflare project settings, never in a file.
   Its ADDRESS is public: GET /api/proof/key, config.js (receiptSigner) and /docs/verify.

   A receipt = one fill, signed with EIP-191 (personal_sign):
     message = "Gweihood fill receipt\n" + canon(fill)          canon = JSON, keys sorted, no spaces (JS number format)
     receipt = { v: 1, type: "gweihood/fill", signer, fill, sig }
   fill holds every field of the ledger row that the hash covers (so anyone can recompute fill.hash) plus the candle it names,
   the entry, the stop / take levels of the rule, and when it was recorded.
   Signatures are deterministic (RFC 6979): the same fill always gets the same signature. A receipt saved today must still
   verify tomorrow; if it ever does not, the history changed.

   A bundle = every fill of one agent + ONE chain seal over the head of its hash chain:
     message = "Gweihood chain seal\n" + canon({ type: "gweihood/chain", agent, length, head, genesis, through })
   The chain links every fill to the head, so one signature covers the whole ledger. */

const RCPT_PREFIX = 'Gweihood fill receipt\n', SEAL_PREFIX = 'Gweihood chain seal\n';
let rkMemo = null;
function receiptKey(env) {
  const raw = String(env.RECEIPT_KEY || '').trim().replace(/^0x/, '');
  if (!/^[0-9a-fA-F]{64}$/.test(raw)) return null;
  if (rkMemo && rkMemo.raw === raw) return rkMemo;
  const N = globalThis.QHNoble;
  try { N.secp256k1.ProjectivePoint.BASE._setWindowSize(4); } catch (e) { /* smaller precompute table: the first signature stays inside the CPU budget */ }
  const priv = N.hexToBytes(raw), pub = N.secp256k1.getPublicKey(priv, false);
  rkMemo = { raw, priv, address: '0x' + N.bytesToHex(N.keccak_256(pub.slice(1)).slice(-20)) };
  return rkMemo;
}
function needKey(env) {
  const k = receiptKey(env);
  if (!k) throw new HErr(503, 'not_configured', 'The receipt key is not set on the engine yet.');
  return k;
}
function canon(v) {
  if (v === null || typeof v !== 'object') { if (typeof v === 'number' && !Number.isFinite(v)) return 'null'; return JSON.stringify(v === undefined ? null : v); }
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
}
function signText(k, msg) {
  const N = globalThis.QHNoble, bytes = new TextEncoder().encode(msg);
  const h = N.keccak_256(N.concatBytes(new TextEncoder().encode('\x19Ethereum Signed Message:\n' + bytes.length), bytes));
  const s = N.secp256k1.sign(h, k.priv, { lowS: true });
  return '0x' + s.toCompactHex() + (27 + s.recovery).toString(16);
}
// the signed fields of one ledger row (names = the hash formula's names, so GWEI.tradeHash(fill) === fill.hash)
function fillOf(r, rule) {
  const ex = (rule && rule.exit) || {}, ent = r.side === 'buy' ? r.price : r.ent;
  const levels = ent != null && (ex.stopPct != null || ex.takePct != null)
    ? { stop: ex.stopPct != null ? GWEI.stopLevel(ent, ex.stopPct) : null, take: ex.takePct != null ? GWEI.takeLevel(ent, ex.takePct) : null, stopPct: ex.stopPct == null ? null : ex.stopPct, takePct: ex.takePct == null ? null : ex.takePct }
    : null;
  return { id: r.agent + '.' + r.seq, agent: r.agent, seq: r.seq, mode: r.mode, sym: r.sym, marketId: r.mid, side: r.side, kind: r.kind, hour: r.h,
    price: r.price, qty: r.qty, value: r.value, fee: r.fee, pnl: r.pnl == null ? null : r.pnl, holdHours: r.hold == null ? null : r.hold, entry: r.ent == null ? null : r.ent,
    levels, template: r.reason, prevHash: r.prev, hash: r.hash, candle: { market_id: r.mid, t: r.h, field: r.field || 'c' }, recordedAt: r.rec == null ? null : r.rec, paper: true };
}
const ruleMemo = new Map();
async function ruleOf(env, id) {
  const hit = ruleMemo.get(id); if (hit && Date.now() - hit.t < 300000) return hit.v;
  const a = await env.DB.prepare('SELECT rule FROM agents WHERE id = ?').bind(id).first();
  const v = a ? jp(a.rule, null) : null; ruleMemo.set(id, { t: Date.now(), v }); return v;
}
const PROOF_DOCS = 'https://gweihood.xyz/docs/verify';

function apiProofKey(env) {
  const k = needKey(env);
  return { address: k.address, scheme: 'EIP-191 personal_sign (secp256k1)', receipt: { prefix: RCPT_PREFIX, message: '"Gweihood fill receipt\\n" + canonical JSON of fill (keys sorted, no spaces)' },
    seal: { prefix: SEAL_PREFIX, message: '"Gweihood chain seal\\n" + canonical JSON of { type, agent, length, head, genesis, through }' },
    deterministic: true, note: 'Every fill of the desk can be fetched as a receipt signed by this address. Signatures are deterministic (RFC 6979): the same fill always gets the same signature.', docs: PROOF_DOCS };
}
async function apiReceipt(env, tid, v) {
  v = v || PUBLIC_VIEW(env);
  const m = String(tid).match(/^([a-z0-9-]{2,24})\.(\d{1,9})$/);
  if (!m) throw new HErr(400, 'bad_id', 'A trade id looks like sniper.42 (agent.seq).');
  const k = needKey(env);
  const [row, rule] = await Promise.all([env.DB.prepare(`SELECT ${TCOLS} FROM trades WHERE agent = ? AND seq = ?`).bind(m[1], Number(m[2])).first(), ruleOf(env, m[1])]);
  if (!row) throw new HErr(404, 'not_found', 'No trade with this id.');
  notYet(env, row, v);
  const fill = fillOf(row, rule);
  return { v: 1, type: 'gweihood/fill', signer: k.address, fill, sig: signText(k, RCPT_PREFIX + canon(fill)) };
}
async function apiBundle(env, id, v) {
  v = v || PUBLIC_VIEW(env);
  if (!AGENT_ID.test(id)) throw new HErr(400, 'bad_id', 'Not an agent id.');
  const k = needKey(env);
  const [r, rule, ag] = await Promise.all([
    env.DB.prepare(`SELECT ${TCOLS} FROM trades WHERE agent = ? AND rec <= ? ORDER BY seq`).bind(id, cutOf(v)).all(), ruleOf(env, id),
    env.DB.prepare('SELECT id, name, house FROM agents WHERE id = ?').bind(id).first(),
  ]);
  if (!ag) throw new HErr(404, 'not_found', 'No agent with this id.');
  const fills = (r.results || []).map((x) => fillOf(x, rule));
  const last = fills[fills.length - 1];
  const payload = { type: 'gweihood/chain', agent: id, length: fills.length, head: last ? last.hash : GWEI.GENESIS, genesis: GWEI.GENESIS, through: last ? last.hour : null };
  return {
    v: 1, type: 'gweihood/bundle', agent: id, name: ag.name, paper: true, signer: k.address, made: nowS(),
    seal: { payload, sig: signText(k, SEAL_PREFIX + canon(payload)) },
    hashFormula: 'sha256(JSON.stringify(["gwei1", prevHash, agent, seq, mode, sym, marketId, side, kind, hour, price, qty, value, fee, pnl, template])), lowercase hex; the first prevHash is 64 zeros',
    lighter: LIGHTER + '/candles?market_id={market_id}&resolution=1h&start_timestamp={t}&end_timestamp={t+3599}&count_back=1',
    rule: rule ? { stopPct: rule.exit && rule.exit.stopPct != null ? rule.exit.stopPct : null, takePct: rule.exit && rule.exit.takePct != null ? rule.exit.takePct : null, maxHold: rule.exit && rule.exit.maxHold != null ? rule.exit.maxHold : null, ai: !!rule.ai } : null,
    docs: PROOF_DOCS, fills,
  };
}
