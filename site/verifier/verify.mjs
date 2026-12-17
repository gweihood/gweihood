// Gweihood proof verifier (Node 18+). Checks a proof bundle (every fill of one agent + the chain seal) or one fill receipt.
//   npm i ethers            ethers is an independent library: none of Gweihood's code runs here
//   node verify.mjs alpha                fetch the bundle from gweihood.xyz and check it
//   node verify.mjs bundle.json | receipt.json [signer]
import { verifyMessage } from 'ethers';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const BASE = process.env.GWEIHOOD || 'https://gweihood.xyz', arg = process.argv[2] || 'alpha';
const SIGNER = (process.argv[3] || (await (await fetch(BASE + '/api/proof/key')).json()).address).toLowerCase();   // the published signer
const doc = arg.endsWith('.json') ? JSON.parse(readFileSync(arg, 'utf8')) : await (await fetch(BASE + '/api/proof/bundle/' + arg)).json();
const canon = (v) => (v === null || typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}');
const hash = (t) => createHash('sha256').update(JSON.stringify(['gwei1', t.prevHash, t.agent, t.seq, t.mode, t.sym, t.marketId, t.side, t.kind, t.hour, t.price, t.qty, t.value, t.fee, t.pnl, t.template])).digest('hex');
const done = (ok, text) => { console.log((ok ? 'VALID: ' : 'INVALID: ') + text); process.exit(ok ? 0 : 1); };
if (doc.type === 'gweihood/fill') {   // one receipt: the signature over the fill + the fill's own hash
  const who = verifyMessage('Gweihood fill receipt\n' + canon(doc.fill), doc.sig).toLowerCase();
  if (who !== SIGNER) done(false, `signed by ${who}, not by ${SIGNER}`);
  done(hash(doc.fill) === doc.fill.hash, `fill ${doc.fill.id} (${doc.fill.sym} ${doc.fill.side} ${doc.fill.price}) signed by ${who}, hash ${hash(doc.fill).slice(0, 12)}…`);
}
let prev = '0'.repeat(64), seq = 0;
for (const t of doc.fills) {   // the hash chain, fill by fill, from 64 zeros
  const h = hash(t);
  if (t.seq !== ++seq || t.prevHash !== prev || h !== t.hash) done(false, `the chain breaks at fill #${t.seq}`);
  prev = h;
}
const p = doc.seal.payload, who = verifyMessage('Gweihood chain seal\n' + canon(p), doc.seal.sig).toLowerCase();
const ok = who === SIGNER && p.head === prev && p.length === doc.fills.length && p.agent === doc.agent;
done(ok, `${doc.fills.length} fills of ${doc.agent}, chain head ${prev.slice(0, 12)}…, seal signed by ${who}`);
