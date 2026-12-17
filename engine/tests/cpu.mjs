// CPU cost of the engine's heavy paths, measured with process.cpuUsage() on the same code + data (local sqlite copy of D1).
// Workers do not advance the clock during compute, so this is how we size them. This Intel Mac is slower than Cloudflare's servers.
// usage: node cpu.mjs <sqlite file>
import { DatabaseSync } from 'node:sqlite';
import * as L from '../src/lib/gwei.js';
const db = new DatabaseSync(process.argv[2]);
const H = 3600, DAY = 86400;
const cpu = (f) => { const a = process.cpuUsage(); const r = f(); const b = process.cpuUsage(a); return [r, (b.user + b.system) / 1000]; };
const cpuA = async (f) => { const a = process.cpuUsage(); const r = await f(); const b = process.cpuUsage(a); return [r, (b.user + b.system) / 1000]; };
const st = JSON.parse(db.prepare("SELECT v FROM meta WHERE k='state'").get().v);
const raw = db.prepare('SELECT m, d, j FROM cdays').all();
const houses = db.prepare('SELECT id, rule FROM agents WHERE house = 1').all().map((a) => ({ id: a.id, rule: JSON.parse(a.rule) }));
const LB = Math.max(...houses.map((a) => L.ruleLookback(a.rule))) + 2;
function tickCompute(hours) {
  const firstH = st.last - (hours - 1) * H, d0 = Math.floor((firstH - LB * H) / DAY), d1 = Math.floor(st.last / DAY);
  const rows = raw.filter((r) => r.d >= d0 && r.d <= d1);
  const bySym = {};
  for (const m of L.MARKETS) bySym[m.sym] = rows.filter((r) => r.m === m.id).sort((a, b) => a.d - b.d).flatMap((r) => JSON.parse(r.j)).map((x) => ({ t: x[0], o: x[1], h: x[2], l: x[3], c: x[4], v: x[5] }));
  const data = L.makeData(bySym);
  let fills = [];
  for (const a of houses) { const book = L.newBook(); for (let h = firstH - 72 * H; h <= st.last; h += H) { const r = L.stepHour(book, a.rule, data, h, { reasons: true }); if (h >= firstH) fills = fills.concat(r.fills.map((f) => ({ ...f, agent: a.id }))); } }
  return { rows: rows.length, fills };
}
const runs = {};
for (const [name, hours] of [['steady tick (1 hour)', 1], ['replay tick (24 hours)', 24]]) {
  tickCompute(hours);   // warm
  const [r, ms] = cpu(() => tickCompute(hours));
  const [, hms] = await cpuA(async () => { let p = L.GENESIS; for (const f of r.fills) p = await L.tradeHash({ ...f, prevHash: p, seq: 1, mode: 'live', marketId: 1, hour: f.h }); });
  runs[name] = { cpuMs: Math.round(ms + hms), d1RowsRead: r.rows, fills: r.fills.length };
}
const bySym = {}; for (const m of L.MARKETS) bySym[m.sym] = raw.filter((r) => r.m === m.id).sort((a, b) => a.d - b.d).flatMap((r) => JSON.parse(r.j)).map((x) => ({ t: x[0], o: x[1], h: x[2], l: x[3], c: x[4], v: x[5] }));
for (const id of ['breakout20', 'bb_revert']) {
  const rule = L.PLAYBOOK_BY_ID[id].rule;
  const [, cold] = cpu(() => L.exam(rule, bySym)); const [, warm] = cpu(() => L.exam(rule, bySym));
  runs['exam ' + id + ' on 32 markets'] = { cpuMsFirst: Math.round(cold), cpuMsWarm: Math.round(warm) };
}
const [, ask] = cpu(() => { for (const p of L.PLAYBOOK) L.exam({ ...p.rule, markets: ['NVDA'] }, { NVDA: bySym.NVDA }); });
runs['ask: 8 quick exams on 1 market'] = { cpuMs: Math.round(ask) };
const [, parse] = cpu(() => { for (const m of L.MARKETS) raw.filter((r) => r.m === m.id).map((r) => JSON.parse(r.j)); });
runs['JSON.parse of all ' + raw.length + ' candle day rows'] = { cpuMs: Math.round(parse) };
console.table(runs);
