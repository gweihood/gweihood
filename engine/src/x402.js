/* GWEIHOOD engine · x402 (pay per call), API.md section 8. Status: BUILDING until a real payment has settled.
   Spec: github.com/coinbase/x402 (v2): 402 + base64 PaymentRequired in the PAYMENT-REQUIRED header; the client pays with a
   PAYMENT-SIGNATURE header; the server asks a facilitator to /verify, serves, asks it to /settle, and answers 200 with PAYMENT-RESPONSE.
   Network: Robinhood Chain (eip155:4663), asset USDG (6 decimals). USDG there has no EIP-3009, so the exact scheme uses Permit2;
   facilitators that list eip155:4663 on /supported (checked 17 Dec 2026): x402.dexter.cash (exact/permit2, min 0.0044 USD) and
   facilitator.ultravioletadao.xyz. Nothing settles until env X402_PAY_TO names the wallet that receives the payments: before that,
   `accepts` is empty, so nobody can pay and nothing is charged. Holders (Bearer token, tier holder/pro) call the endpoints free. */

const X402_USDG = '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168';
const X402_EP = {
  signals: { path: '/api/x402/signals', amount: '10000', description: 'Real-time Gweihood fills: every fill of the paper desk the moment it is recorded (no 15 min delay).' },
  desk: { path: '/api/x402/desk', amount: '10000', description: 'The real-time Gweihood board: six AI agents paper-trading Lighter perps.' },
  receipt: { path: '/api/x402/receipt/:tradeId', amount: '5000', description: 'A signed receipt of one fill, without the 15 min delay.' },
};
function x402Cfg(env) {
  const payTo = ADDR.test(String(env.X402_PAY_TO || '')) ? String(env.X402_PAY_TO) : null;
  return { payTo, network: env.X402_NETWORK || 'eip155:4663', asset: env.X402_ASSET || X402_USDG, decimals: 6, symbol: 'USDG',
    facilitator: String(env.X402_FACILITATOR || 'https://x402.dexter.cash').replace(/\/+$/, ''),
    extra: jp(env.X402_EXTRA, null) || { name: 'Global Dollar', version: '1', assetTransferMethod: 'permit2' } };
}
const utf8b64 = (s) => { const b = new TextEncoder().encode(s); let bin = ''; for (const x of b) bin += String.fromCharCode(x); return btoa(bin); };
const b64utf8 = (s) => new TextDecoder().decode(Uint8Array.from(atob(String(s).trim()), (c) => c.charCodeAt(0)));
function x402Req(c, kind) { return { scheme: 'exact', network: c.network, amount: X402_EP[kind].amount, asset: c.asset, payTo: c.payTo, maxTimeoutSeconds: 120, extra: c.extra }; }
async function x402Settled(env) {
  return rcached('x402n', 30, async () => {
    const r = await env.DB.prepare('SELECT COUNT(*) AS n, MAX(at) AS last FROM x402_payments').first().catch(() => null);
    const t = r && r.n ? await env.DB.prepare('SELECT tx, network FROM x402_payments ORDER BY at DESC LIMIT 1').first().catch(() => null) : null;
    return { n: (r && r.n) || 0, lastAt: (r && r.last) || null, lastTx: t ? t.tx : null };
  });
}
const X402_WHY = 'Robinhood Chain USDG has no EIP-3009, so an x402 payment goes through Permit2 and a third-party facilitator (x402.dexter.cash and facilitator.ultravioletadao.xyz list eip155:4663). '
  + 'No payment has settled end to end yet. Until one has, the status stays BUILDING; while no payTo wallet is set, every call answers 402 with nothing to pay and nothing is charged.';
async function x402Status(env) {
  const c = x402Cfg(env), s = await x402Settled(env);
  const live = !!c.payTo && s.n > 0;
  return { status: live ? 'live' : 'building', live, open: !!c.payTo, settled: s.n, lastTx: s.lastTx, lastAt: s.lastAt };
}
async function apiX402Index(env) {
  const c = x402Cfg(env), st = await x402Status(env);
  return {
    ...st, x402Version: 2, scheme: 'exact', network: c.network, asset: c.asset, assetSymbol: c.symbol, decimals: c.decimals, assetTransferMethod: c.extra.assetTransferMethod || 'eip3009',
    facilitator: c.facilitator, payTo: c.payTo, holdersFree: true, why: st.live ? null : X402_WHY,
    endpoints: Object.entries(X402_EP).map(([k, e]) => ({ id: k, path: e.path, amount: e.amount, price: Number(e.amount) / 10 ** c.decimals, priceUsd: Number(e.amount) / 10 ** c.decimals, asset: c.asset, network: c.network, description: e.description })),
    facilitatorsSeen: [{ url: 'https://x402.dexter.cash', networks: 'eip155:4663 exact (Permit2, USDG), also Base and others' }, { url: 'https://facilitator.ultravioletadao.xyz', networks: 'eip155:4663 exact (USDG), also Base and others' },
      { url: 'https://facilitator.payai.network', networks: 'Base, Polygon, Arbitrum, Avalanche, Solana... (no Robinhood Chain)' }, { url: 'https://www.x402.org/facilitator', networks: 'testnets only (Base Sepolia, Solana devnet...)' }],
    spec: 'https://github.com/coinbase/x402', docs: SITE_URL + '/docs#x402',
  };
}
function x402Resource(kind, url) {
  return { url: SITE_URL + url.pathname + url.search, description: X402_EP[kind].description, mimeType: 'application/json', serviceName: 'Gweihood', tags: ['trading-signals', 'paper-trading', 'robinhood-chain'] };
}
async function paymentRequired(env, url, kind, error, settle) {
  const c = x402Cfg(env), st = await x402Status(env);
  const pr = { x402Version: 2, error, resource: x402Resource(kind, url), accepts: c.payTo ? [x402Req(c, kind)] : [] };
  const body = { ...pr, gweihood: { status: st.status, open: st.open, holdersFree: true, why: st.live ? null : X402_WHY, index: SITE_URL + '/api/x402', docs: SITE_URL + '/docs#x402' } };
  const h = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'payment-required': utf8b64(JSON.stringify(pr)), 'access-control-expose-headers': 'PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-PAYMENT-RESPONSE' };
  if (settle) { h['payment-response'] = utf8b64(JSON.stringify(settle)); h['x-payment-response'] = h['payment-response']; }
  return new Response(JSON.stringify(body), { status: 402, headers: h });
}
async function facilitator(c, path, body) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(c.facilitator + path, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    return await r.json().catch(() => null);
  } catch (e) { return null; } finally { clearTimeout(timer); }
}
// serves a paid endpoint: holders free; otherwise verify → produce → settle (no data without a settled payment)
async function x402Serve(env, request, url, kind, produce) {
  const v = await feedView(env, request);
  const rt = { ...v, realtime: true, cutoff: null, note: 'Real time (x402).' };
  if (v.tier === 'holder' || v.tier === 'pro') return J(await produce(rt), 200, { 'x-gweihood-access': 'holder' });
  const hdr = request.headers.get('payment-signature') || request.headers.get('x-payment');
  if (!hdr) return paymentRequired(env, url, kind, 'PAYMENT-SIGNATURE header is required');
  const c = x402Cfg(env);
  if (!c.payTo) return paymentRequired(env, url, kind, 'x402 payments are not open yet (status BUILDING). Nothing was charged.');
  let payload;
  try { payload = JSON.parse(b64utf8(hdr)); } catch (e) { return ERR(400, 'bad_payment', 'The payment header is not base64 JSON.'); }
  if (!payload || payload.x402Version !== 2) return ERR(400, 'bad_payment', 'Use x402 version 2 (PAYMENT-SIGNATURE with x402Version 2).');
  const req = x402Req(c, kind);
  const acc = payload.accepted || {};
  if (acc.network !== req.network || String(acc.asset).toLowerCase() !== req.asset.toLowerCase() || String(acc.payTo).toLowerCase() !== req.payTo.toLowerCase() || String(acc.amount) !== req.amount || acc.scheme !== 'exact')
    return paymentRequired(env, url, kind, 'The payment does not match these requirements.');
  limit('x402|' + clientIp(request), 30, 60000);
  const ver = await facilitator(c, '/verify', { x402Version: 2, paymentPayload: payload, paymentRequirements: req });
  if (!ver || ver.isValid !== true) return paymentRequired(env, url, kind, 'Payment not valid: ' + String((ver && (ver.invalidReason || ver.error)) || 'the facilitator did not answer').slice(0, 120));
  const data = await produce(rt);
  const st = await facilitator(c, '/settle', { x402Version: 2, paymentPayload: payload, paymentRequirements: req });
  if (!st || st.success !== true) return paymentRequired(env, url, kind, 'Settlement failed: ' + String((st && st.errorReason) || 'the facilitator did not answer').slice(0, 120), st || { success: false, errorReason: 'facilitator_unreachable', transaction: '', network: req.network });
  // only a real on-chain tx hash counts as settled (and can flip the status to live)
  if (/^0x[0-9a-fA-F]{64}$/.test(String(st.transaction || ''))) await env.DB.prepare('INSERT OR IGNORE INTO x402_payments (tx, network, payer, amount, asset, path, at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(String(st.transaction), st.network || req.network, st.payer || ver.payer || null, req.amount, req.asset, url.pathname, nowS()).run().catch(() => {});
  const pr = utf8b64(JSON.stringify(st));
  return J(data, 200, { 'payment-response': pr, 'x-payment-response': pr, 'access-control-expose-headers': 'PAYMENT-RESPONSE, X-PAYMENT-RESPONSE' });
}
