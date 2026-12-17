/* GWEIHOOD · receipt + proof bundle checks (window.REINPROOF). Pure checks, no fetch, no key. Browser and Node 22 (tests).
   Lives in assets/js/proof/ (NOT assets/js/lib/: gweihood-engine/build.py mirrors src/lib there and deletes anything else).
   Needs window.QHNoble (/vendor/noble.js: @noble/curves secp256k1 + keccak, MIT) for the EIP-191 signature recovery.

   Receipt (GET /api/receipt/<agent.seq>): { v: 1, type: "gweihood/fill", signer, fill, sig }
     message = "Gweihood fill receipt\n" + canon(fill)      canon = JSON with keys sorted, no spaces
     fill.hash = sha256(JSON.stringify(["gwei1", prevHash, agent, seq, mode, sym, marketId, side, kind, hour, price, qty, value, fee, pnl, template]))
   Bundle (GET /api/proof/bundle/<agent>): { v: 1, type: "gweihood/bundle", agent, signer, fills: [fill…], seal: { payload, sig } }
     seal message = "Gweihood chain seal\n" + canon(seal.payload); payload = { type: "gweihood/chain", agent, length, head, genesis, through }

   API
     REINPROOF.read(text|object) → { kind: 'id'|'receipt'|'bundle', id?, value? }   (throws { code: 'BAD_INPUT' } with a plain reason)
     REINPROOF.checkReceipt(r, { expected }) → Promise<{ ok, sigOk, hashOk, signer, matchesKey, hash, reason }>
     REINPROOF.checkBundle(b, { expected, onProgress }) → Promise<{ ok, sealOk, chainOk, signer, matchesKey, length, head, brokenAt, reason }>
     REINPROOF.tradeHash(fill) → Promise<hex> · canon(v) · recover(message, sig) → address · GENESIS · RCPT_PREFIX · SEAL_PREFIX */
(function (G) {
  'use strict';
  const RCPT_PREFIX = 'Gweihood fill receipt\n', SEAL_PREFIX = 'Gweihood chain seal\n', GENESIS = '0'.repeat(64);
  const ADDR = /^0x[0-9a-fA-F]{40}$/, HEX64 = /^[0-9a-f]{64}$/, SIG = /^0x[0-9a-fA-F]{130}$/, TID = /^([a-z0-9-]{2,24})\.(\d{1,9})$/;
  const bad = (m) => Object.assign(new Error(m), { code: 'BAD_INPUT' });
  function canon(v) {
    if (v === null || typeof v !== 'object') { if (typeof v === 'number' && !Number.isFinite(v)) return 'null'; return JSON.stringify(v === undefined ? null : v); }
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  }
  const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  async function sha256(s) { return hex(new Uint8Array(await G.crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))); }
  const tradeHash = (t) => sha256(JSON.stringify(['gwei1', t.prevHash, t.agent, t.seq, t.mode, t.sym, t.marketId, t.side, t.kind, t.hour, t.price, t.qty, t.value, t.fee, t.pnl == null ? null : t.pnl, t.template]));
  function recover(msg, sig) {
    const N = G.QHNoble; if (!N) throw new Error('The signature library (noble) is not loaded.');
    const bytes = new TextEncoder().encode(msg);
    const h = N.keccak_256(N.concatBytes(new TextEncoder().encode('\x19Ethereum Signed Message:\n' + bytes.length), bytes));
    const s = String(sig).replace(/^0x/, '');
    let v = parseInt(s.slice(128, 130), 16); if (v >= 27) v -= 27;
    if (v !== 0 && v !== 1) throw new Error('The recovery byte of the signature is not valid.');
    const pub = N.secp256k1.Signature.fromCompact(s.slice(0, 128)).addRecoveryBit(v).recoverPublicKey(h).toRawBytes(false);
    return '0x' + N.bytesToHex(N.keccak_256(pub.slice(1)).slice(-20));
  }
  const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
  // what the visitor pasted: a trade id, a receipt (JSON), a bundle (JSON), or a /verify link carrying an id
  function read(x) {
    if (x && typeof x === 'object') return { kind: x.type === 'gweihood/bundle' || Array.isArray(x.fills) ? 'bundle' : 'receipt', value: x };
    const s = String(x == null ? '' : x).trim();
    if (!s) throw bad('Paste a trade id, a receipt or a proof bundle first.');
    const link = s.match(/(?:[#?&/](?:id|fill|receipt)[=/])([a-z0-9-]{2,24}\.\d{1,9})\b/); if (link) return { kind: 'id', id: link[1] };
    if (TID.test(s)) return { kind: 'id', id: s };
    if (s[0] === '{') {
      let j; try { j = JSON.parse(s); } catch (e) { throw bad('This is not valid JSON. One character was probably lost when copying (' + String(e.message || '').slice(0, 80) + ').'); }
      if (!j || typeof j !== 'object' || Array.isArray(j)) throw bad('This JSON is not a receipt or a bundle.');
      return read(j);
    }
    throw bad('That is not a trade id (like sniper.42), a receipt or a bundle.');
  }
  async function checkReceipt(r, o) {
    o = o || {};
    const out = { ok: false, sigOk: false, hashOk: false, signer: null, matchesKey: false, hash: null, reason: '' };
    if (!r || typeof r !== 'object') return { ...out, reason: 'This is not a receipt.' };
    if (r.type !== 'gweihood/fill' || !r.fill || typeof r.fill !== 'object') return { ...out, reason: 'A receipt has type "gweihood/fill" and a fill object.' };
    if (!SIG.test(String(r.sig || ''))) return { ...out, reason: 'The signature must be 0x followed by 130 hex characters.' };
    let signer; try { signer = recover(RCPT_PREFIX + canon(r.fill), r.sig); } catch (e) { return { ...out, reason: 'The signature could not be read: ' + String((e && e.message) || e).slice(0, 120) }; }
    out.signer = signer;
    out.sigOk = !r.signer || same(r.signer, signer);
    out.matchesKey = !!(o.expected && ADDR.test(o.expected) && same(o.expected, signer));
    const f = r.fill;
    try { out.hash = await tradeHash(f); } catch (e) { out.hash = null; }
    out.hashOk = !!out.hash && out.hash === f.hash && HEX64.test(String(f.prevHash || ''));
    if (!out.sigOk) out.reason = 'The signature recovers to ' + signer + ', not to the signer this receipt names. The fill was changed after signing.';
    else if (o.expected && !out.matchesKey) out.reason = 'Signed by ' + signer + ', which is not the published Gweihood receipt key (' + o.expected + ').';
    else if (!out.hashOk) out.reason = 'The fields of this fill no longer give its hash: it was edited.';
    out.ok = out.sigOk && out.hashOk && (!o.expected || out.matchesKey);
    return out;
  }
  async function checkBundle(b, o) {
    o = o || {};
    const out = { ok: false, sealOk: false, chainOk: false, signer: null, matchesKey: false, length: 0, head: null, brokenAt: null, reason: '' };
    if (!b || typeof b !== 'object' || !Array.isArray(b.fills)) return { ...out, reason: 'A bundle has a list of fills.' };
    const p = b.seal && b.seal.payload;
    if (!p || typeof p !== 'object' || !SIG.test(String(b.seal.sig || ''))) return { ...out, reason: 'The bundle has no chain seal (payload + sig).' };
    let signer; try { signer = recover(SEAL_PREFIX + canon(p), b.seal.sig); } catch (e) { return { ...out, reason: 'The seal signature could not be read.' }; }
    out.signer = signer;
    out.matchesKey = !!(o.expected && ADDR.test(o.expected) && same(o.expected, signer));
    out.sealOk = (!b.signer || same(b.signer, signer)) && (!o.expected || out.matchesKey);
    const list = b.fills.slice().sort((x, y) => x.seq - y.seq);
    out.length = list.length;
    let prev = GENESIS;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t.seq !== i + 1) { out.brokenAt = t.seq; out.reason = 'Fill #' + (i + 1) + ' is missing.'; break; }
      if (t.agent !== p.agent) { out.brokenAt = t.seq; out.reason = 'Fill #' + t.seq + ' belongs to another agent.'; break; }
      if (t.prevHash !== prev) { out.brokenAt = t.seq; out.reason = 'Fill #' + t.seq + ' does not point to the hash of fill #' + (t.seq - 1) + '.'; break; }
      const h = await tradeHash(t);
      if (h !== t.hash) { out.brokenAt = t.seq; out.reason = 'Fill #' + t.seq + ' was changed: its fields no longer give its hash.'; break; }
      prev = h;
      if (o.onProgress && (i % 25 === 24 || i === list.length - 1)) { try { o.onProgress((i + 1) / list.length, i + 1); } catch (e) { /* ignore */ } }
    }
    out.head = out.brokenAt == null ? prev : null;
    out.chainOk = out.brokenAt == null && p.length === list.length && p.head === prev && p.genesis === GENESIS;
    if (!out.reason) {
      if (!out.sealOk) out.reason = o.expected && !out.matchesKey ? 'The seal was signed by ' + signer + ', not by the published Gweihood receipt key.' : 'The seal was made by another key than the signer this bundle names.';
      else if (!out.chainOk) out.reason = p.length !== list.length ? 'The seal covers ' + p.length + ' fills but the bundle holds ' + list.length + '.' : 'The last hash of the chain is not the head the seal signed.';
    }
    out.ok = out.sealOk && out.chainOk;
    return out;
  }
  G.REINPROOF = { RCPT_PREFIX, SEAL_PREFIX, GENESIS, canon, sha256, tradeHash, recover, read, checkReceipt, checkBundle };
})(typeof window !== 'undefined' ? window : globalThis);
