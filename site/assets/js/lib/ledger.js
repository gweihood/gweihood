/* COPY of gweihood-engine/src/lib/ledger.js (build.py). Edit the source, not this file. */
/* gwei-lib · the ledger hash chain. Each fill row stores prevHash and
   hash = sha256( JSON.stringify(["gwei1", prevHash, agent, seq, mode, sym, marketId, side, kind, hour, price, qty, value, fee, pnl, template]) )
   in lowercase hex. The first row's prevHash is 64 zeros. Editing any earlier row changes its hash and breaks every link after it.
   Works in browsers and Workers (crypto.subtle). The AI rewording (`reason`) is not hashed; `template` (the rule facts) is. */
export const GENESIS = '0'.repeat(64);
export function canonicalTrade(t) {
  return JSON.stringify(['gwei1', t.prevHash, t.agent, t.seq, t.mode, t.sym, t.marketId, t.side, t.kind, t.hour, t.price, t.qty, t.value, t.fee, t.pnl == null ? null : t.pnl, t.template]);
}
export async function sha256hex(str) {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)));
  let h = ''; for (const x of b) h += x.toString(16).padStart(2, '0');
  return h;
}
export async function tradeHash(t) { return sha256hex(canonicalTrade(t)); }
// trades in any order; checks seq 1..n, every prevHash link and every hash
export async function verifyChain(trades) {
  const list = trades.slice().sort((a, b) => a.seq - b.seq);
  let prev = GENESIS;
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (t.seq !== i + 1) return { ok: false, length: list.length, brokenAt: t.seq, reason: `Row ${i + 1} is missing (found seq ${t.seq}).` };
    if (t.prevHash !== prev) return { ok: false, length: list.length, brokenAt: t.seq, reason: `Row ${t.seq} does not point to the hash of row ${t.seq - 1}.` };
    const h = await tradeHash(t);
    if (h !== t.hash) return { ok: false, length: list.length, brokenAt: t.seq, reason: `Row ${t.seq} was changed: its content no longer gives its hash.` };
    prev = h;
  }
  return { ok: true, length: list.length, brokenAt: null, head: prev, reason: null };
}
