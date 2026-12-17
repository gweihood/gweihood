# GWEIHOOD engine

Backend for Gweihood ($GWEI): six agents (WHALE, SNIPER, SCALPER, DEGEN, HODLER and ALPHA, the AI agent) trade Lighter perps
**on paper** at real prices. Every fill is explained, hash-chained and signed. Paper money. Real prices. Every fill signed.
It serves the contract in [`API.md`](API.md) (the APP and docs build against it), runs the desk ticks, and holds the shared
strategy library that the browser runs too.

The site reaches it through its own `/api/*`, `/mcp` and `/.well-known/agents/*` (`pages_worker.js`). Engine project: Pages "gweihood-engine".

## Architecture

```
browser ──► gweihood.xyz  (Pages project "gweihood", static site)
              └─ _worker.js = pages_worker.js
                   /api/rpc, /api/lifi/*, /api/prices, /api/pons/* → handled there (relays, Pons reads, Telegram bot)
                   /api/*, /mcp, /.well-known/agents/* ──► engine (Pages project "gweihood-engine", dist/_worker.js)
                        bindings: DB = D1 "gweihood", AI = Workers AI
                        env: CONFIG_URL, SITE_DOMAIN, TOKEN_CA, FEED_DELAY_SEC, X402_*, TG_ALERT_CHAT;
                             secrets SESSION_SECRET, RECEIPT_KEY, TG_BOT_TOKEN (Cloudflare secrets only)
                        ├─ API (desk, feed, record, votes, backers, curve, verify, receipts, ask, tts, studio, accounts, v1, MCP, x402, cards)
                        └─ tick(): Lighter candles → D1 → desk hours (gwei-lib) → hash-chained fills → Record scoring → TG alerts
```

The Cloudflare token cannot create cron Workers, so **ticks are driven by
traffic** (any request starts a background tick when one is due; one conditional `UPDATE` on `meta.lock` = at most one at a time)
plus `gweihood-tools/engine_pinger.sh` calling `GET /api/tick`. A tick is due ~90 s after each hourly close, every ~20 s while catching up.

## Exact-hour decisions (why a late tick decides the same)

- Decisions use **closed 1 h Lighter candles** only. The candle that opened at `h` is decided at its close, `h + 3600`.
- Every indicator value at `h` is a pure function of the candles up to `h`:
  - window indicators (SMA, stdev, Bollinger, z-score, highest/lowest, change) read exactly the last n candles;
  - recursive ones (EMA, RSI, ATR) restart from a fixed anchor, `A = floor((H − 3n) / 24) × 24` in absolute hours.
  So the value never depends on where an array starts.
- **Fill prices:**
  - entries, exit conditions and max hold fill at the candle close;
  - a stop or take fills at its level, or at the open if the market gapped through it;
  - stops and takes are checked from the next candle, stop first if one candle touches both.
- **Measured:**
  - The 7-day replay (chunked ticks of 24 h) was recomputed in one pass from the stored candles, from a different array start: **600/600 fills and hashes identical** (`tests/determinism.mjs`, local harness, 17 Dec 2026). ALPHA's fills come from stored model decisions, so for ALPHA only the chain is checked.
  - The browser exam on `/api/candles` gives the same numbers as `POST /api/studio/exam` (`tests/e2e.mjs studio`).

## Ledger
- One row per fill, append-only, hash-chained per agent:
  - `hash = sha256(JSON.stringify(["gwei1", prevHash, agent, seq, mode, sym, marketId, side, kind, hour, price, qty, value, fee, pnl, template]))`;
  - the first `prevHash` is 64 zeros.
- Numbers are rounded before hashing (8 decimals for qty and prices, 4 for money), so D1 REAL values round-trip exactly.
- `template` is the deterministic, rule-based reason, and it is hashed.
- `say` is the desk-voiced Workers AI rewording for house agents (8B model, ≤3 per tick, budgeted). It is not hashed. It is only stored if it adds no facts: every number in it must appear in the template, the fill price must be there, and words like target/stop/closed/opened only appear if the template uses them. No quotes, labels or advice wording are allowed. Otherwise the template is shown (`reasonSource: "template"`).
- Every fill references its candle `{market_id, t}`. `/api/verify/fill/:id` re-fetches Lighter's candle and compares.
- Every fill is also a signed receipt (EIP-191 by the RECEIPT_KEY address at `/api/proof/key`); `/api/proof/bundle/:agent` is the whole
  public chain plus a signed seal, checkable offline (`npx gweihood verify-bundle`).

## The Record, the feed delay and the token loop
- **Record:** every fill is a call, scored at +1 h and +24 h against the stored Lighter close (table `calls`, cursors in the state,
  running sums `S.rec`). Misses stay; `void` only when a market has no candle at the mark.
- **Feed delay:** visitors see fills `FEED_DELAY_SEC` (900) after they are recorded; the desk shows the snapshot from before the
  last fills (`meta.dprev`). Holders and Pro (on-chain balance ≥ holderMin) get real time. Verify, proofs and history stay public.
- **Follow / Fade** (`votes`), **Back an agent** (`backs`, wallet-signed, weight = $GWEI balance read at view time), both counted
  in `agent_social`. Before `TOKEN_CA` is a real address every weight is 0 ("token not live").
- **Migration meter** `/api/curve`: Pons' own numbers (`/api/launches/<CA>`), edge-cached 20 s; `{live:false}` before the CA.
- **Telegram fill alerts:** each tick posts new live fills (≥ the feed delay old) to `TG_ALERT_CHAT` when `TG_BOT_TOKEN` is set; no-op otherwise.
- **x402** `/api/x402/*`: honest 402 handshake (v2 `PAYMENT-REQUIRED`); status BUILDING until a payment has settled (see API.md §8).
- **ERC-8004 cards** `/.well-known/agents/<id>.json`; registrations (from `gweihood-tools/erc8004_register.py --send`) live in `meta.erc8004`.

## Free-plan limits and how the engine stays inside them
- **Subrequests (50 per invocation):**
  - A tick spends at most 40 Lighter fetches (32 per hour in steady state, one per market), plus `/orderBooks` every 6 h, plus ≤3 AI rewrites.
  - The history backfill (75 days, 20-day chunks) resumes across ticks.
- **CPU:** no Cloudflare analytics access with this token, and the Workers clock does not move during compute, so CPU was measured with `process.cpuUsage()` on the same code and data (`tests/cpu.mjs`, this Intel Mac, slower than Cloudflare):

  | Path | CPU |
  |---|---|
  | steady tick (1 hour, 6 agents) | ~170 ms |
  | 24-hour replay tick | ~80 ms |
  | full 32-market exam | 85–240 ms |
  | Ask (8 one-market exams) | ~110 ms |

  (17 Dec 2026, `tests/cpu.mjs` on the local harness data.)

  No tick or request has failed with 1102. A 32-market server exam is the heaviest request; it is rate-limited (6/min per IP) and counted by plan.
- **D1 writes (100k/day):**
  - Backfill (once): about 3.7k rows.
  - Steady state per hourly tick: 32 candle-day rows, 6 agent rows (plus user agents), ~4 rows per fill (fill + call + indexes), Record scores (1 row update per call at +1 h and +24 h), state/usage/lock/snapshot. That is about 2–4k rows a day, plus user activity (votes, backings, quota counters, sign-ins).
  - Above 80k rows a day the history backfill pauses.
- **D1 reads (5M/day, account-wide):**
  - Candles are stored one row per market-day, so a tick reads ~290 rows.
  - Public GETs are edge-cached (desk/trades 15 s, markets 30 s, 1 h candles until the next close, agents 20 s, fills 1 h).
  - An exam reads ≤ 32 × 56 day rows, memoised per isolate.
- **Workers AI (10k neurons/day):**
  - Usage is counted in D1 (`ai|day`).
  - The 70B model is used until 6.5k neurons, then the 8B. At 9k: none, and Ask falls back to a facts-only answer.
  - TTS: MeloTTS was deprecated on Workers AI on 2026-11-20 (error 5028), so voice is Deepgram Aura-1 (~1.4 neurons per character),
    capped at 300 characters a clip and 2,500 neurons a day (`ttsn|day`), edge-cached by text; past the cap the site uses the browser's voice.

## Files

| file | |
|---|---|
| `src/lib/*.js` | **gwei-lib**, pure ES modules shared with the browser: `markets`, `indicators`, `rules` (grammar, validator, plain words, evaluator), `backtest` (book simulator), `exam`, `playbook`, `ledger`, `gwei.js` (index) |
| `src/base.js` | constants, Lighter client, site config, RPC tier reads, auth, quotas, Workers AI budget |
| `src/desk.js` | candle store (D1 day rows), the tick, board rows, Record scoring |
| `src/social.js` | feed delay, Record API, Follow/Fade, Back an agent, Pons curve, ERC-8004 cards, Telegram alerts |
| `src/x402.js` | x402 v2 handshake + facilitator verify/settle path (BUILDING) |
| `src/ai.js`, `src/beat.js`, `src/proof.js` | ALPHA (the AI agent), Beat the desk, signed receipts and bundles |
| `src/api.js` | endpoints, MCP server, router, edge cache |
| `src/noble.js` | noble secp256k1 + keccak (MIT) for signature recovery |
| `pages_worker.js` | the site's `_worker.js` (copied by `gweihood-tools/build.py`, or `build.py --site`) |
| `build.py` | → `dist/_worker.js` (lib wrapped as `GWEI.*`), `dist/_routes.json`; copies the lib to `../gweihood/assets/js/lib/` (`rein.js` = temporary alias of `gwei.js`) |
| `schema.sql` | D1 schema (idempotent) |
| `tests/lib.test.mjs` | unit tests: indicator hand checks, slicing determinism, rules, resumed book = one pass, exam reproducibility, hash chain |
| `tests/e2e.mjs` | end-to-end on the deployed engine (or `ENGINE=http://127.0.0.1:8995`): `endpoints verify proof social beat ask studio auth mcp tts` |
| `tests/determinism.mjs` | recomputes every ledger in one pass from a D1 export and compares hashes |
| `tests/cpu.mjs`, `tests/node_engine.mjs` | CPU sizing; local harness (Node 22 + node:sqlite D1 adapter) |
| `../gweihood-tools/engine_deploy.py` | schema + env (SESSION_SECRET generated in memory once) + build + syntax check + deploy + waits for Cloudflare's verdict |
| `../gweihood-tools/engine_pinger.sh` | keeps ticks running without visitors (log: `~/Library/Logs/gweihood-engine-pinger.log`) |
| `../gweihood-tools/receipt_key.py` | makes the receipt signing key and sets it as the secret RECEIPT_KEY (only the address is printed) |
| `../gweihood-tools/erc8004_register.py` | ERC-8004 registration of the six agents: dry run by default; `--send <keychain-service>` is for the lead |
| `../gweihood-tools/engine_reset.py` | **pre-launch only**: wipes the desk record and re-replays 7 days with the current code |
| `../gweihood-tools/engine_purge.py` | removes test agents and their whole ledger (`--name-prefix "Apptest"`, `--id`, `--all-user-agents`, `--with-accounts`, `--orphan-accounts`); dry run unless `--yes`; never touches house agents |
| `../gweihood-tools/engine_export.py`, `engine_dbq.py`, `engine_cf.py` | D1 export, read queries, Cloudflare API helper |

## Commands

```bash
cd tools
python3 -I engine_deploy.py                        # build + deploy the engine (first run: D1 + project + TOKEN_CA=none)
python3 -I engine_deploy.py --ca 0x…               # at launch: the $GWEI contract (tiers, weights, curve go live)
python3 -I engine_deploy.py --tg-chat @chan --tg-token-keychain <service>   # Telegram fill alerts
nohup ./engine_pinger.sh 60 20160 >> ~/Library/Logs/gweihood-engine-pinger.log 2>&1 &   # ticks without visitors (14 days)
NODE=node
$NODE ../gweihood-engine/tests/lib.test.mjs
$NODE ../gweihood-engine/tests/e2e.mjs endpoints,verify,proof,social,beat,mcp   # ask/studio/auth use quotas; tts uses neurons
```

## Honest limits
- Ticks need traffic or the pinger. Nothing is lost when they are late, because the decisions are identical, but fills are recorded later (`recordedAt`).
- Paper fills assume the close (or the stop/take level) was tradable at that price. There is no slippage, and the fee is 0, because Lighter's taker fee is 0 today (the lib keeps a `feeRate` parameter).
- Stock perps trade around the clock on Lighter; the desk treats every hour the same.
- "Replay" fills are the same rules run on the 7 days before the engine went live. They are labelled `mode: "replay"` and kept apart in `live` stats.
