# Gweihood proof verifier (Python 3.9+). Checks a proof bundle (every fill of one agent + the chain seal) or one fill receipt.
#   pip install eth-account          eth-account is an independent library: none of Gweihood's code runs here
#   python3 verify.py alpha          fetch the bundle from gweihood.xyz and check it
#   python3 verify.py bundle.json | receipt.json [signer]
import hashlib, json, os, sys, urllib.request
from decimal import Decimal
from eth_account import Account
from eth_account.messages import encode_defunct
BASE = os.environ.get('GWEIHOOD', 'https://gweihood.xyz')
get = lambda path: json.load(urllib.request.urlopen(urllib.request.Request(BASE + path, headers={'user-agent': 'gweihood-verify'})))
SIGNER = (sys.argv[2] if len(sys.argv) > 2 else get('/api/proof/key')['address']).lower()  # the published signer
arg = sys.argv[1] if len(sys.argv) > 1 else 'alpha'
doc = json.load(open(arg)) if arg.endswith('.json') else get('/api/proof/bundle/' + arg)
def js(v):  # JSON exactly as JavaScript writes it (JSON.stringify; keys sorted for objects)
    if isinstance(v, float) and v.is_integer() and abs(v) < 1e21: return str(int(v))
    if isinstance(v, float):
        r = repr(v)
        if 'e' not in r: return r
        if 1e-6 <= abs(v) < 1e21: return format(Decimal(r), 'f')
        m, e = r.split('e'); return m + 'e' + ('+' if int(e) > 0 else '-') + str(abs(int(e)))
    if isinstance(v, list): return '[' + ','.join(js(x) for x in v) + ']'
    if isinstance(v, dict): return '{' + ','.join(json.dumps(k, ensure_ascii=False) + ':' + js(v[k]) for k in sorted(v)) + '}'
    return json.dumps(v, ensure_ascii=False)
H = lambda t: hashlib.sha256(js(['gwei1', t['prevHash'], t['agent'], t['seq'], t['mode'], t['sym'], t['marketId'], t['side'], t['kind'], t['hour'], t['price'], t['qty'], t['value'], t['fee'], t['pnl'], t['template']]).encode()).hexdigest()
who = lambda msg, sig: Account.recover_message(encode_defunct(text=msg), signature=sig).lower()
def done(ok, text): print(('VALID: ' if ok else 'INVALID: ') + text); sys.exit(0 if ok else 1)
if doc.get('type') == 'gweihood/fill':  # one receipt: the signature over the fill + the fill's own hash
    w = who('Gweihood fill receipt\n' + js(doc['fill']), doc['sig'])
    done(w == SIGNER and H(doc['fill']) == doc['fill']['hash'], f"fill {doc['fill']['id']} signed by {w}, hash {H(doc['fill'])[:12]}...")
prev = '0' * 64
for i, t in enumerate(doc['fills'], 1):  # the hash chain, fill by fill, from 64 zeros
    if t['seq'] != i or t['prevHash'] != prev or H(t) != t['hash']: done(False, f"the chain breaks at fill #{t['seq']}")
    prev = t['hash']
p = doc['seal']['payload']; w = who('Gweihood chain seal\n' + js(p), doc['seal']['sig'])
done(w == SIGNER and p['head'] == prev and p['length'] == len(doc['fills']) and p['agent'] == doc['agent'], f"{len(doc['fills'])} fills of {doc['agent']}, chain head {prev[:12]}..., seal signed by {w}")
