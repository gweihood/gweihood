// Saves ~1500 closed 1h candles for a few markets from Lighter into tests/fixtures/candles.json (used by the unit tests).
import { writeFileSync } from 'node:fs';
const B = 'https://api.rh.lighter.xyz/api/v1';
const want = { BTC: 1, ETH: 0, NVDA: 15, SOL: 3, TSLA: 16 };
const now = Math.floor(Date.now() / 1000), end = Math.floor(now / 3600) * 3600 - 3600;   // last closed candle
async function get(u) { for (let i = 0; i < 6; i++) { try { const r = await fetch(u); if (r.ok) return await r.json(); } catch (e) {} await new Promise((r) => setTimeout(r, 1500)); } throw new Error('fail ' + u); }
const out = { end, markets: {} };
for (const [sym, id] of Object.entries(want)) {
  const all = new Map();
  for (let k = 0; k < 3; k++) {
    const e = end - k * 500 * 3600, s = e - 499 * 3600;
    const j = await get(`${B}/candles?market_id=${id}&resolution=1h&start_timestamp=${s}&end_timestamp=${e + 3599}&count_back=500`);
    for (const c of j.c || []) { const t = c.t / 1000; if (t <= end) all.set(t, { t, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v }); }
  }
  out.markets[sym] = [...all.values()].sort((a, b) => a.t - b.t);
  console.log(sym, out.markets[sym].length, new Date(out.markets[sym][0].t * 1000).toISOString(), new Date(out.markets[sym].at(-1).t * 1000).toISOString());
}
writeFileSync(new URL('./fixtures/candles.json', import.meta.url), JSON.stringify(out));
