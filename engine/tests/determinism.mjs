// Recomputes every agent's ledger in ONE pass from the stored candles (all history, a different array start than the ticks used)
// and compares fill by fill + hash by hash with what the chunked ticks wrote. usage: node determinism.mjs <sqlite file>
import { DatabaseSync } from 'node:sqlite';
import * as L from '../src/lib/gwei.js';
const db = new DatabaseSync(process.argv[2]);
const H = 3600;
const bySym = {};
for (const m of L.MARKETS) {
  const rows = db.prepare('SELECT d, j FROM cdays WHERE m = ? ORDER BY d').all(m.id);
  bySym[m.sym] = rows.flatMap((r) => JSON.parse(r.j)).map((x) => ({ t: x[0], o: x[1], h: x[2], l: x[3], c: x[4], v: x[5] }));
}
const data = L.makeData(bySym);
const state = JSON.parse(db.prepare("SELECT v FROM meta WHERE k = 'state'").get().v);
let bad = 0, total = 0;
for (const a of db.prepare('SELECT id, rule, start_h, live_since FROM agents').all()) {
  const rule = JSON.parse(a.rule), book = L.newBook(); let seq = 0, prev = L.GENESIS;
  const stored = db.prepare('SELECT * FROM trades WHERE agent = ? ORDER BY seq').all(a.id);
  if (rule.ai) {   // ALPHA's entries come from stored model decisions, not from a rule: check its chain only
    const rows = stored.map((r) => ({ agent: r.agent, seq: r.seq, mode: r.mode, sym: r.sym, marketId: r.mid, side: r.side, kind: r.kind, hour: r.h, price: r.price, qty: r.qty, value: r.value, fee: r.fee, pnl: r.pnl, template: r.reason, prevHash: r.prev, hash: r.hash }));
    const v = await L.verifyChain(rows); if (!v.ok) bad++;
    console.log(a.id.padEnd(8), 'fills', String(stored.length).padStart(4), 'chain', v.ok ? 'ok' : 'BROKEN ' + v.reason, '(AI agent: chain only)');
    continue;
  }
  for (let h = a.start_h; h <= state.last; h += H) {
    const mode = h + H <= a.live_since ? 'replay' : 'live';
    for (const f of L.stepHour(book, rule, data, h, { reasons: true }).fills) {
      seq++;
      const t = { agent: a.id, seq, mode, sym: f.sym, marketId: L.MARKET_BY_SYM[f.sym].id, side: f.side, kind: f.kind, hour: f.h, price: f.price, qty: f.qty, value: f.value, fee: f.fee, pnl: f.pnl, template: f.template, prevHash: prev };
      t.hash = await L.tradeHash(t); prev = t.hash;
      const s = stored[seq - 1]; total++;
      if (!s || s.hash !== t.hash) { bad++; if (bad < 5) console.log('MISMATCH', a.id, seq, s && { h: s.h, sym: s.sym, side: s.side, price: s.price, hash: s.hash.slice(0, 12) }, { h: t.hour, sym: t.sym, side: t.side, price: t.price, hash: t.hash.slice(0, 12) }); }
    }
  }
  if (seq !== stored.length) { bad++; console.log('COUNT', a.id, 'recomputed', seq, 'stored', stored.length); }
  const rows = stored.map((r) => ({ agent: r.agent, seq: r.seq, mode: r.mode, sym: r.sym, marketId: r.mid, side: r.side, kind: r.kind, hour: r.h, price: r.price, qty: r.qty, value: r.value, fee: r.fee, pnl: r.pnl, template: r.reason, prevHash: r.prev, hash: r.hash }));
  const v = await L.verifyChain(rows);
  console.log(a.id.padEnd(8), 'fills', String(stored.length).padStart(4), 'chain', v.ok ? 'ok' : 'BROKEN ' + v.reason, 'cash', book.cash);
}
console.log(`\n${total - bad}/${total} fills identical (one pass from ${new Date(bySym.BTC[0].t * 1000).toISOString().slice(0, 10)} vs chunked ticks)`);
process.exit(bad ? 1 : 0);
