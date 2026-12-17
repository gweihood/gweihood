// End-to-end tests against the deployed engine (or ENGINE=http://127.0.0.1:8995 for the local harness).
// usage: node e2e.mjs [endpoints|verify|ask|studio|auth|mcp|tts|all]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as L from '../src/lib/gwei.js';

const here = path.dirname(fileURLToPath(import.meta.url));
globalThis.window = globalThis;
(0, eval)(readFileSync(path.join(here, '..', 'src', 'noble.js'), 'utf8'));
const N = globalThis.QHNoble;
const B = process.env.ENGINE || 'https://gweihood-engine.pages.dev';
const ORIGIN = 'https://gweihood.pages.dev';
const results = [];
const check = (name, cond, info) => { results.push({ name, ok: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, p, body, token, headers = {}) {
  const h = { accept: 'application/json', origin: ORIGIN, ...headers };
  if (body !== undefined) h['content-type'] = 'application/json';
  if (token) h.authorization = 'Bearer ' + token;
  const t0 = Date.now();
  let r;
  for (let i = 0; ; i++) { try { r = await fetch(B + p, { method, headers: h, body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined }); break; } catch (e) { if (i >= 3) throw e; await sleep(1500); } }
  const buf = Buffer.from(await r.arrayBuffer());
  let json; try { json = JSON.parse(buf.toString('utf8')); } catch (e) { json = null; }
  return { status: r.status, json, buf, headers: r.headers, ms: Date.now() - t0 };
}
const get = (p, t, h) => call('GET', p, undefined, t, h);
const post = (p, b, t, h) => call('POST', p, b, t, h);
function wallet() {
  const priv = N.secp256k1.utils.randomPrivateKey();
  const address = '0x' + N.bytesToHex(N.keccak_256(N.secp256k1.getPublicKey(priv, false).slice(1)).slice(-20));
  const sign = (msg) => {
    const bytes = new TextEncoder().encode(msg);
    const sig = N.secp256k1.sign(N.keccak_256(N.concatBytes(new TextEncoder().encode('\x19Ethereum Signed Message:\n' + bytes.length), bytes)), priv);
    return '0x' + sig.toCompactHex() + (27 + sig.recovery).toString(16);
  };
  return { address, sign };
}
async function signIn(w) {
  const n = await post('/api/auth/nonce', { address: w.address });
  const v = await post('/api/auth/verify', { address: w.address, signature: w.sign(n.json.message), nonce: n.json.nonce });
  return { n, v, token: v.json && v.json.token };
}


// Ask the desk about markets other than the one selected in the app, as a signed-in burner wallet (the way LarpCheck tested it).
const w = wallet(); const { token } = await signIn(w);
const qs = [
  ['What about ETH right now?', 'ETH'],
  ['Compare NVDA and TSLA for me.', 'NVDA'],
  ['Which of the 32 markets is strongest today, and which is weakest?', 'BTC'],
];
for (const [q, want] of qs) {
  const a = await post('/api/ask', { q, sym: 'BTC' }, token);
  const ans = (a.json && a.json.answer) || '';
  check(`ask "${q}" → sym ${want}, no "not given data"`, a.status === 200 && a.json.sym === want && !/not (been )?given|don't have|do not have|only (have|given)/i.test(ans), { sym: a.json && a.json.sym, model: a.json && a.json.model });
  console.log('   ' + ans);
}
process.exit(results.every((r) => r.ok) ? 0 : 1);
