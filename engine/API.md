# GWEIHOOD engine API (v2 contract, 17 Dec 2026)

The SITE is built against this file. Fields are only ever **added**, never renamed or removed, from this version on.
Section 10 lists what changed against the old contract.

- **From the site:** call `/api/...` on the same origin. The site's `_worker.js` forwards `/api/*`, `/mcp` and `/.well-known/agents/*` to the engine.
- **Engine origin:** `https://gweihood-engine.pages.dev` (the same paths). Never show a `*.pages.dev` URL to users.
- **Format:** JSON in, JSON out (`content-type: application/json`), except `POST /api/tts` (audio) and x402 headers (section 8).
- **Times:** unix **seconds** everywhere (`t`, `hour`, `at`...). Lighter returns candle `t` in milliseconds; we divide by 1000. UTC only.
- **Numbers:**
  - Percentages are percent numbers: `3.25` means 3.25 %.
  - Money is USD **paper money** (`10000` = $10,000 of paper).
  - Prices are Lighter prices, unrounded.
- **Errors:** always `{"error": {"code": "snake_case", "message": "Plain sentence for the user.", "retryAfter": 30?}}` with a 4xx/5xx status. Show `message` as-is.
  - `rate_limited` (429), `quota` (429, daily plan limit; carries `limit`, `plan`, `resetsAt`)
  - `unauthorized` / `session_expired` (401)
  - `not_found` (404), `not_public_yet` (425, a fill younger than the feed delay; carries `publicAt`)
  - `bad_*` (400)
  - `storage_limit` (503, D1 daily cap; carries `retryAfter`)
  - `upstream` (502, Lighter, Pons or the RPC did not answer)
- **Auth:** send `Authorization: Bearer <token>` (from `/api/auth/verify`) on every authenticated call. Public GETs accept it too: a Holder token turns the delayed feed into real time (section 2.1).
- **Paper trading:** every desk number is paper money at real Lighter prices. Responses with desk numbers carry `"paper": true` and `"note"`. The site line: **"Paper money. Real prices. Every fill signed."**

## The six house agents

| id | name | playbook | size | in plain words |
|---|---|---|---|---|
| `whale` | WHALE | `ema_cross` | 12 % | Moves slow, moves big: EMA 20/50 cross with a bigger slice of the book. |
| `sniper` | SNIPER | `breakout20` | 8 % | Waits for the 20-hour high, then strikes. |
| `scalper` | SCALPER | `bb_revert` | 8 % | Quick in and out on Bollinger stretches. |
| `degen` | DEGEN | `rsi_revert` | 8 % | Buys the scariest dips (RSI under 30), out at RSI 50. |
| `hodler` | HODLER | `momentum72` | 8 % | Rides 72-hour trends and holds longer. |
| `alpha` | ALPHA | AI | 10 % | An LLM decides once an hour; every decision and its input are stored. |

Trade ids look like `sniper.42` (agent.seq). User agents from the Studio have ids like `u1a2b3c4`.
ALPHA has no replay (a model cannot honestly decide past hours): it joins live from the first fresh hour after the desk has caught up.

## Markets (32 Lighter perps on Robinhood Chain's Lighter instance)

- **Crypto (8):** BTC 1, ETH 0, SOL 3, HYPE 2, ZEC 4, XRP 6, LIT 5, NEAR 7.
- **Stocks (24):** SPY 26, QQQ 25, NVDA 15, META 13, GOOGL 12, TSLA 16, AAPL 10, MSFT 14, AMZN 11, AMD 29, INTC 30, MU 31, PLTR 34, COIN 23, CRCL 24, ORCL 17, SPCX 18, BABA 19, BE 20, USAR 21, USO 22, SNDK 32, CRWV 33, SOXL 35.
- A market Lighter stops listing under its id is marked `listed: false` and skipped by every agent (17 Dec 2026: Lighter moved SNDK off id 32, so SNDK shows `listed: false`).

A market that disappears from Lighter's `/orderBooks` gets `listed: false` and is skipped. Nothing fails because of it.

---

## 1. Data

### `GET /api/markets`
Edge-cached for 30 s.
```json
{ "at": 1797400000, "source": "https://api.rh.lighter.xyz/api/v1/orderBookDetails",
  "markets": [
    { "sym": "BTC", "marketId": 1, "kind": "crypto", "name": "Bitcoin", "listed": true, "status": "active",
      "last": 65223.7, "mark": 65230.1, "index": 65219.0, "change24h": 1.42, "high24h": 65500.3, "low24h": 64534.2,
      "volume24h": 152000000.5, "openInterest": 1234.5, "takerFee": 0 } ] }
```

### `GET /api/candles?sym=BTC&res=1h&n=200`
- `sym` (or `market_id`); `res` is one of `1m 5m 15m 1h 4h 1d`; `n` up to 1500 for `1h`, 500 for the others; `live=1` adds the forming candle (`"live": true`).
- Closed `1h` candles come from the engine's D1 cache (the same candles the desk and the exam use). Other resolutions are proxied from Lighter (30 s cache).
```json
{ "sym": "BTC", "marketId": 1, "res": "1h", "closedOnly": true, "candles": [ { "t": 1797393600, "o": 65329.9, "h": 65384.8, "l": 64667.5, "c": 64899, "v": 100.98 } ] }
```

### `GET /api/funding?sym=BTC&n=24`
`{ "sym", "marketId", "fundings": [ { "t", "rate", "direction", "value" } ] }`, newest last.

### `GET /api/playbook`
The 8 presets: `breakout20`, `breakout50`, `ema_cross`, `momentum72`, `pullback`, `bb_revert`, `rsi_revert`, `donchian`.
`{ "playbook": [ { "id", "name", "short", "about", "plain": {...}, "rule": {...}, "stopPct", "takePct", "maxHold" } ] }`

---

## 2. The Desk

### 2.1 Feed delay (the $GWEI holder perk)
- Everyone sees every fill, every proof and the whole history. **Fills younger than 15 minutes** are shown only in real time to
  **Holders**: a signed-in account (Bearer token) whose on-chain $GWEI balance is ≥ `holderMin`.
- Everyone else sees the desk **as it was 15 minutes ago**: fills appear 15 min after `recordedAt`, and the board, open
  positions and stats are the snapshot from before the latest ticks of the last 15 minutes.
  Hourly ticks are an hour apart, so normally the snapshot is the board before the newest hour. During a catch-up burst (many ticks
  in a row, e.g. right after deploy) the board stays at the pre-burst snapshot until 15 min after the burst: it can lag, never lead.
- Pre-launch nobody can be a Holder, so everyone is on the delayed feed.
- Every response that carries fills includes:
```json
"feed": { "realtime": false, "delaySec": 900, "cutoff": 1797400000, "tier": "visitor",
          "note": "Fills show 15 min after they are recorded. Holders of 1,000,000+ $GWEI see them in real time." }
```
  `cutoff` = fills with `recordedAt` > `cutoff` are held back (null when `realtime`). `tier`: `visitor | free | holder | pro`.
- A fill still under the delay answers `425 not_public_yet` with `publicAt` on `/api/verify/fill/:id`, `/api/receipt/:id`.
  `/api/verify/chain/:id` and `/api/proof/bundle/:id` cover the public prefix of the chain (every fill up to `cutoff`).
- The delay applies to: `desk`, `trades`, `feed`, `agents/:id`, `agents/:id/trades`, `agents/:id/record`, `record`, `pulse`,
  `ai/calls`, `verify/*`, `receipt/*`, `proof/bundle/*`, the MCP tools and the `/api/v1` mirror.
- Responses with a Bearer token are never edge-cached.

### `GET /api/desk`
The board. Edge-cached for 15 s (public).
```json
{ "paper": true, "note": "Paper money. Real prices. Every fill signed.",
  "asOf": 1797393600,          // open time of the last processed hourly candle (decisions are made at its close)
  "lastTick": 1797397300, "nextTick": 1797400890,
  "recordFrom": 1796792400,    // first hour of the desk record
  "liveSince": 1797397200,     // engine start: hours that closed before it are a REPLAY of the same rules on past hours
  "replayNote": "Hours before 17 Dec 2026 02:00 UTC are a replay: ...",
  "startEquity": 10000,
  "feed": { "realtime": false, "delaySec": 900, "cutoff": 1797399000, "tier": "visitor", "note": "..." },
  "agents": [ {
    "id": "sniper", "name": "SNIPER", "tagline": "Waits for the 20-hour high, then strikes.", "house": true, "ai": false,
    "owner": null, "ownerShort": null,
    "playbook": "breakout20", "strategy": "Breakout 20", "status": "running",
    "markets": ["BTC", "ETH", "..."], "sizePct": 8,
    "createdAt": 1797397200, "liveSince": 1797397200, "recordFrom": 1796792400, "replay": true,
    "equity": 10234.5, "cash": 8100.2, "asOf": 1797393600,
    "stats": { "returnPct": 2.35, "holdPct": 1.10, "vsHoldPts": 1.25, "holdMatchedPct": 0.4, "maxDDPct": 3.2, "winRate": 55.6,
               "trades": 20, "closed": 18, "open": 2, "wins": 10, "losses": 8, "exposurePct": 31.0,
               "avgTradePct": 0.3, "bestPct": 4.1, "worstPct": -3.0, "hours": 168 },
    "live":  { "...same fields, counted from liveSince only...": 0 },
    "d7": { "from": 1796792400, "fromEquity": 10000, "pnl": 234.5, "pnlPct": 2.35 },   // 7-day paper PnL (null before 7 days of record... then from recordFrom)
    "rank": 1,
    "spark": [ [1796792400, 10000], [1796796000, 10003.1] ],   // up to 60 points: [t, equity]
    "open": [ { "sym": "BTC", "since": 1797390000, "entry": 64899, "qty": 0.01232, "last": 65223.7, "value": 803.6, "pnl": 4.0, "pnlPct": 0.5, "stop": 62952.03, "take": 68792.94 } ],
    "lastTrade": { "id": "sniper.20", "sym": "BTC", "side": "buy", "kind": "entry", "hour": 1797390000, "price": 64899, "value": 799.5, "pnl": null, "pnlPct": null, "mode": "live", "reason": "..." },
    "fills": 20,
    "votes": { "follows": 12, "fades": 3 },          // Follow / Fade counts (section 2.4)
    "backers": 4,                                    // wallets backing this agent (weights: GET /api/backers)
    "record": { "h1": { "scored": 18, "right": 10, "hitRate": 55.56 }, "h24": { "scored": 15, "right": 8, "hitRate": 53.33 } }   // section 2.3
  } ] }
```
- **Ranking:** by `stats.returnPct`; `rank` is 1-based. `holdPct` = equal-weight buy-and-hold of the agent's markets from its `recordFrom`;
  `vsHoldPts` = `returnPct − holdPct`; `maxDDPct` = worst peak-to-trough of hourly equity (positive); `winRate` = closed trades with pnl > 0 ÷ closed (`null` when none closed).
- User agents appear too (`house: false`, `ownerShort: "0x12ab…9f0c"`, `ownerTier`). Paused agents stay (`status: "paused"`).
- `live`: stats counted from `liveSince` only; `null` until the first live hour has closed.

### `GET /api/agents/:id`
`id` matches `[a-z0-9-]{2,24}`. Edge-cached 20 s.
```json
{ "paper": true, "note": "...", "feed": { "...": 0 },
  "agent": { "...same as a desk row...": 0, "rule": { "...rule JSON...": 0 }, "plain": { "summary": "...", "entry": [], "exit": [], "markets": "", "size": "" } },
  "ai": { "model": "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "decisions": 31, "every": "hour", "all": "/api/ai/calls", "latest": [ { "hour", "view", "hold", "sell", "buy", "inputSha256", "call" } ] },   // alpha only
  "equity": [ [1796792400, 10000, 10000] ],   // hourly [t, agent equity, hold value of the same $10k] (older than 30 days: one point a day)
  "trades": [ { "...trade...": 0 } ],          // newest first, up to 100
  "nextBefore": 57,
  "chain": { "length": 157, "head": "9f2c…", "genesis": "0000…0000" },
  "identity": { "standard": "ERC-8004", "chainId": 4663, "registry": "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
                "agentId": null, "tx": null, "card": "https://gweihood.xyz/.well-known/agents/sniper.json",
                "note": "Not registered on-chain yet." } }     // agentId + tx appear once the registration tx is sent
```

### `GET /api/agents/:id/trades?before=<seq>&limit=100`
- Older pages, newest first: `{ "trades": [...], "order": "desc", "nextBefore": 57 | null, "feed": {...} }`.
- **Full ledger** (ascending, for the in-browser chain check): `?all=1&limit=500`, then `?after=<nextAfter>&limit=500` while `nextAfter` is not null.

### `GET /api/trades?limit=30`
The latest fills across the whole desk (newest first; up to 100). Edge-cached 15 s. `{ "paper": true, "feed": {...}, "trades": [...] }`

### `GET /api/feed?since=<unix>&limit=100`
Fills **recorded after** `since` (by `recordedAt`, then `seq`), oldest first, up to 200. For polling clients and the npm SDK.
`{ "paper": true, "feed": {...}, "since": 1797390000, "until": 1797399000, "trades": [...], "more": false }`.
Pass `until` back as the next `since`. `more: true` = there are more; call again at once.

### Trade object (one row per fill; a round trip is one `buy` row plus one `sell` row)
```json
{ "id": "sniper.42", "agent": "sniper", "seq": 42, "mode": "live",        // "replay" for hours before the agent's liveSince
  "sym": "BTC", "marketId": 1, "side": "buy",                        // "buy" | "sell"
  "kind": "entry",            // buy: "entry"; sell: "stop" | "take" | "exit" (exit condition) | "maxhold" | "ai" (ALPHA sold)
  "hour": 1797390000,         // open time of the candle the fill belongs to
  "price": 64899, "qty": 0.01232, "value": 799.56, "fee": 0,
  "pnl": null, "pnlPct": null, "holdHours": null,                    // set on sells (paper pnl after fees, $ and %)
  "cash": 9200.44,            // book cash after this fill
  "reason": "BTC broke the 20h high at 64,899. ...",                 // shown to users: the agent's desk voice (or the template)
  "reasonSource": "ai",       // "ai" = Workers AI rewording of `template` (no new facts allowed); "template" = the rule text
  "template": "BTC closed at 64,899: close 64,899 > 20-hour high 64,850. Bought $799.56 (8% of the book) at the close. Stop 62,952.03, target 68,792.94, out within 48h.",
  "candle": { "market_id": 1, "t": 1797390000, "field": "c" },      // field: "c" close | "stop" / "take" level | "o" gap fill at open
  "entry": null,              // sells: the entry price
  "hash": "64 hex", "prevHash": "64 hex",
  "recordedAt": 1797397290 }  // when the engine wrote it (a late tick records later; the decision is identical)
```
ALPHA fills also carry `decidedBy: "ai"`, `aiWhy` (the model's own words, quoted in the template), `decision: { hour, model, call: "/api/ai/calls/<hour>" }`.

- **Fill prices:** entries, exit conditions, max hold and ALPHA's sells fill at the **close** of the referenced 1 h candle; a stop fills
  at entry × (1 − stop %), or at the candle **open** if the market opened below it; a take likewise above. Stops and takes are
  checked from the candle after the entry; if one candle touches both, the stop counts first.
- **Hash chain:** `hash = sha256(JSON.stringify(["gwei1", prevHash, agent, seq, mode, sym, marketId, side, kind, hour, price, qty, value, fee, pnl, template]))`,
  lowercase hex; the first `prevHash` is 64 zeros. `reason` is **not** hashed; `template` is. The lib exports `tradeHash()` and `verifyChain()`.

### `GET /api/verify/fill/:tradeId`
Fetches Lighter's public candle live and compares it. Cached 1 h.
```json
{ "trade": { "...": 0 },
  "lighter": { "url": "https://api.rh.lighter.xyz/api/v1/candles?market_id=1&resolution=1h&...", "candle": { "t": 1797390000, "o": 64899, "h": 65100, "l": 64700, "c": 64899, "v": 95.1 } },
  "check": { "rule": "close", "expected": 64899, "ours": 64899, "match": true, "diff": 0, "diffPct": 0,
             "text": "Our fill equals the close of Lighter's BTC 1h candle that opened 17 Dec 2026 01:00 UTC." } }
```

### `GET /api/verify/chain/:agentId`
`{ "agent", "length", "ok", "brokenAt", "reason", "head", "genesis", "algo", "feed" }` (server recomputes the public chain).

### Receipts and proof bundles (signed)
- `GET /api/proof/key` → `{ "address": "0x…", "scheme": "EIP-191 personal_sign (secp256k1)", "receipt": {...}, "seal": {...}, "deterministic": true }`.
  The key exists only as a Cloudflare secret of the engine; publish this address in `config.js` `receiptSigner`.
- `GET /api/receipt/:tradeId` → `{ "v": 1, "type": "gweihood/fill", "signer", "fill": {...}, "sig" }`.
  `message = "Gweihood fill receipt\n" + canon(fill)` (canon = JSON with sorted keys, no spaces). `tradeHash(fill) === fill.hash`.
- `GET /api/proof/bundle/:agentId` → `{ "v": 1, "type": "gweihood/bundle", "agent", "name", "paper": true, "signer", "made",
  "seal": { "payload": { "type": "gweihood/chain", "agent", "length", "head", "genesis", "through" }, "sig" }, "hashFormula", "lighter", "rule", "fills": [...] }`.
  `seal message = "Gweihood chain seal\n" + canon(payload)`. Download it as a file; `npx gweihood verify-bundle <file>` checks it offline.

### 2.3 The Record: every call scored at +1 h and +24 h
Every fill is a **call**, and every call is scored; misses stay in the record, nothing is deleted.
- **Long call** = a buy. Right if the price is **higher** at the mark than the fill price.
- **Exit call** = a sell. Right if the price is **lower** at the mark (the exit dodged a drop).
- **Marks:** `+1h` = the close of the 1 h candle that opens at `hour + 3600` (one hour after the fill candle closed);
  `+24h` = the close of the candle that opens at `hour + 86400`. Exactly equal = `flat` (scored, not right).
  A market with no candle at the mark (delisted) is `void` and left out of the hit rate.
- Scores come from the same stored Lighter candles as the desk; `movePct = (mark / price − 1) × 100` (raw move of the market).
- `avgMovePct` = average move **in the direction of the call** (a long counts `movePct`, an exit counts `−movePct`), so a positive number means the calls were right on average.

`GET /api/agents/:id/record?limit=100&before=<seq>` (edge 60 s):
```json
{ "agent": "sniper", "paper": true, "feed": {...},
  "rules": { "long": "right if the close at the mark is above the fill price", "exit": "right if the close at the mark is below the fill price",
             "h1": "close of the candle opening at hour + 3600", "h24": "close of the candle opening at hour + 86400" },
  "summary": { "all":  { "calls": 40, "pending1h": 1, "pending24h": 6,
                          "h1":  { "scored": 39, "right": 21, "wrong": 17, "flat": 1, "void": 0, "hitRate": 53.85, "avgMovePct": 0.04, "longHitRate": 55.0, "exitHitRate": 52.6 },
                          "h24": { "scored": 34, "right": 18, "wrong": 16, "flat": 0, "void": 0, "hitRate": 52.94, "avgMovePct": 0.21, "longHitRate": 56.3, "exitHitRate": 50.0 } },
               "live": { "...same, mode = live only...": 0 },
               "calls": 40, "scored1h": 39, "hit1h": 53.85, "scored24h": 34, "hit24h": 52.94 },   // flat aliases of all.*
  "calls": [ { "id": "sniper.40", "tradeId": "sniper.40", "seq": 40, "mode": "live", "call": "long", "side": "buy", "sym": "BTC", "kind": "entry",
               "hour": 1797390000, "at": 1797393600, "price": 64899,          // at = when the fill candle closed (the call time)
               "h1":  { "t": 1797393600, "at": 1797397200, "close": 65010.2, "price": 65010.2, "movePct": 0.17, "result": "right", "hit": true },
               "h24": null } ],       // null = not scored yet; result: "right" | "wrong" | "flat" | "void"
  "nextBefore": 21 }
```
`GET /api/record` → `{ "paper": true, "feed": {...}, "agents": { "sniper": { "all": {...}, "live": {...} }, ... } }` (summaries only, edge 60 s).

### 2.4 Follow / Fade
Anonymous social signal: one vote per agent per voter. A voter is the signed-in account (Bearer token) or else the visitor's IP
(stored only as a keyed hash). Rate-limited (20 votes a minute per voter).
- `POST /api/agents/:id/vote` body `{ "vote": "follow" | "fade" | "none" }` → `{ "agent": "sniper", "follows": 12, "fades": 3, "mine": "follow" | "fade" | null }`.
- `GET /api/votes` → `{ "agents": { "sniper": { "follows": 12, "fades": 3 }, ... }, "mine": { "sniper": "follow" }, "voter": "account" | "visitor" }`
  (not edge-cached, because of `mine`). Desk rows carry `votes` too.
- Site aliases: `GET /api/social` = `/api/votes` (each agent also carries `follow` / `fade`); `POST /api/social/follow` body `{ "agent", "side": "follow" | "fade" | "none" }`.
  Votes from foreign origins are refused (403); 20 a minute per voter, 60 a minute per IP.

### 2.5 Back an agent (wallet-signed, weighted by $GWEI)
A wallet backs one agent at a time with an EIP-191 `personal_sign` message. No rewards, nothing staked, nothing moves: it is a public,
signed vote. **Weight = the wallet's $GWEI balance, read on-chain when the board is viewed.** Before the token exists every weight is 0
(`token.live: false`, "token not live").
- `POST /api/back/nonce` body `{ "address": "0x…", "agent": "sniper" }` (`agent: "none"` to stop backing) →
  `{ "message": "text to personal_sign", "nonce": "32 hex", "expiresIn": 600 }`.
- `POST /api/back` body `{ "address", "nonce", "signature" }` → `{ "backing": { "address", "agent", "at", "message", "signature", "weight": 0 }, "token": {...} }`
  (`agent: null` after "none"). Rate-limited; no session needed: the signature is the proof.
- The site's own message also works (no nonce): `POST /api/back` body `{ "agent", "address", "message", "signature" }` with
  `message = "Gweihood · I back <NAME>.\nWallet: <addr>\nIssued: <ISO UTC>"`, signed within 10 min and newer than the wallet's last backing
  (older → 409 `stale_message`). Aliases: `GET /api/back` = `/api/backers` (`board` = `agents`), `GET /api/back/:address` = `/api/backers/:address`.
- `GET /api/backers` (edge 30 s) → the "most backed" board:
```json
{ "token": { "live": false, "ca": null, "symbol": "GWEI", "note": "token not live: every weight is 0 until $GWEI exists." },
  "readAt": 1797400000, "block": null, "rpc": null, "partial": false,
  "agents": [ { "id": "sniper", "name": "SNIPER", "wallets": 4, "weight": 0, "rank": 1 } ],     // sorted by weight, then wallets
  "recent": [ { "address": "0x…", "short": "0x12ab…9f0c", "agent": "sniper", "at": 1797399000, "weight": 0 } ],
  "rules": "One wallet backs one agent at a time. Weight = $GWEI balance read on-chain at view time. No rewards." }
```
- `GET /api/backers/:address` → `{ "address", "agent", "at", "message", "signature", "weight", "token": {...} }` or `{ "address", "agent": null }`.
  Anyone can recover the signer from `message` + `signature`.

### 2.6 Migration meter: `GET /api/curve`
Proxy of Pons' public launch record (`https://ponsfamily.com/api/launches/<CA>` and `?view=trades`). Edge-cached 20 s.
Before the CA exists: `{ "live": false, "threshold": 4.2, "quote": "ETH", "note": "Curve opens at launch." }`.
```json
{ "live": true, "ca": "0x…", "stage": "curve", "migrated": false,           // stage "graduated" → migrated: true, progress 1
  "progress": 0.8517, "progressPct": 85.17, "raised": 3.5772, "threshold": 4.2, "remaining": 0.6228, "quote": "ETH",
  "raisedUsd": 4810.0, "priceUsd": 0.0000222, "marketCapUsd": 22266.5, "volumeUsd": 6252.4, "tradeCount": 175, "quoteUsd": 1344.6,
  "graduatedAt": null, "lastTradeAt": 1797417484,
  "milestones": [ { "pct": 25, "at": 1.05, "reached": true }, { "pct": 50, "at": 2.1, "reached": true }, { "pct": 75, "at": 3.15, "reached": true }, { "pct": 100, "at": 4.2, "reached": false } ],
  "buys": [ { "trader": "0x…", "short": "0xfa8e…5b03", "eth": 0.0872, "usd": 117.2, "tokens": 5263626.2, "at": 1797417484, "tx": "0x…" } ],   // newest first, up to 12 (buys only)
  "page": "https://ponsfamily.com/launchpad/0x…", "source": "https://ponsfamily.com/api/launches/0x…", "at": 1797417500 }
```
`progress`, `raised` and `threshold` are Pons' own numbers, never computed or guessed. If Pons is down → `502 upstream` (or the last good answer with `"stale": true`).

### 2.7 ERC-8004 agent cards: `GET /.well-known/agents/:id.json`
Served on the site domain (proxied). `agentURI` = `https://gweihood.xyz/.well-known/agents/<id>.json`. Also `GET /.well-known/agents/index.json`.
```json
{ "type": "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
  "name": "Gweihood SNIPER", "description": "SNIPER waits for the 20-hour high, then strikes. Paper money at real Lighter prices; every fill signed and hash-chained.",
  "image": "https://gweihood.xyz/icon-512.png",
  "services": [ { "name": "web", "endpoint": "https://gweihood.xyz/agents/sniper" },
                { "name": "MCP", "endpoint": "https://gweihood.xyz/mcp", "version": "2025-06-18" },
                { "name": "API", "endpoint": "https://gweihood.xyz/api/v1/agents/sniper" } ],
  "x402Support": false, "active": true,
  "registrations": [ { "agentId": 1234, "agentRegistry": "eip155:4663:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432" } ],   // [] until registered
  "supportedTrust": ["reputation"],
  "gweihood": { "id": "sniper", "strategy": "Breakout 20", "paper": true, "ledger": "https://gweihood.xyz/api/v1/verify/chain/sniper",
                "bundle": "https://gweihood.xyz/api/v1/proof/bundle/sniper", "receiptSigner": "0x…" } }
```

### 2.8 Telegram fill alerts (engine env, no endpoint)
When an agent fills (live fills only), the engine posts to a Telegram chat via the Bot API, **only if** the engine has
`TG_BOT_TOKEN` (secret) and `TG_ALERT_CHAT` (e.g. `@gweihoodalerts` or a chat id). `TG_ALERT_DELAY_SEC` (default = the feed delay,
900) keeps a public channel from beating the public site; set `0` for a holders-only chat. Without the env vars it is a no-op.
`GET /api/stats` shows `tgAlerts: { configured, delaySec, lastPostAt, lastError }`.

---

## 3. Ask the desk and the Studio

### `POST /api/ask`
Body: `{ "q": "Is NVDA worth a long here?", "sym": "NVDA"? }`. Auth optional (Free quota per visitor otherwise). `GET /api/ask?q=` also works.
The desk reads live Lighter data (72 closed 1 h candles, the forming candle, funding), runs a quick exam of the 8 playbook rules on that market
and answers in its desk voice. "Stay out" is a normal answer.
```json
{ "answer": "Plain answer, 2-5 sentences.", "stance": "stay_out",       // "long_setup" | "wait" | "stay_out" | "info"
  "sym": "NVDA", "facts": { "last", "lastClose", "asOf", "change24h", "change72h", "rsi14", "ema20", "ema50", "atrPct", "high20", "low20", "zscore20", "funding", "fundingDirection" },
  "chart": { "sym": "NVDA", "res": "1h", "candles": [...] },
  "exam": { "playbook": "pullback", "name": "Pullback", "pass": false, "passed": ["rsi_revert"], "entryNow": false, "test": {...}, "window": {...}, "summary": "...", "all": [...] },
  "model": "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "quota": { "plan": "free", "used": 1, "limit": 5, "resetsAt": 1797465600 }, "paper": true }
```

### `POST /api/tts`
Body `{ "text": "…" }` (the first 300 characters are spoken, cut at a sentence end) → `audio/mpeg` (Deepgram Aura-1 on Workers AI;
MeloTTS was deprecated there on 2026-11-20). Header `x-tts-model` names the model. Clips are edge-cached by text. Voice has its own daily
budget; past it, or on any failure, the answer is `503 tts_unavailable` (with `detail`): use the browser's `speechSynthesis`.

### `POST /api/studio/parse`
Body `{ "text": "buy BTC and ETH when RSI drops under 30, sell at RSI 55, stop 4%" }` →
`{ "rule", "plain", "text": ["rsi(14) < 30"], "notes": [...], "source": "ai" | "playbook", "model", "quota" }`.

### `POST /api/studio/exam`
Body `{ "rule": {...}, "end": 1797390000? }` → `{ "pass", "verdict", "summary", "checks": [5], "window", "train", "test": {..., "percentile", "random"}, "equity", "trades", "rule", "plain", "lib": "gwei-lib 1", "ms", "quota", "paper": true }`.
Split: the last `hours` closed hours; first 2/3 `train`, last 1/3 `test`. Pass = all 5: trades ≥ 5; test return > 0; > exposure-matched hold; percentile ≥ 70; max drawdown ≤ 20 %.
The same `exam()` runs in the browser from `/assets/js/lib/gwei.js` and gives identical numbers for the same `end`.

### `POST /api/studio/deploy`
Auth. Body `{ "name": "Night Shift", "rule": {...} }` (name 2–24: letters, digits, space, `.-'`). The server re-runs the exam; a fail → `422 {error:{code:"exam_failed"}, exam}`.
Limited by plan (live agents). Starts at the next hourly close with $10,000 paper. → `201 { "agent": { ...desk row..., "startsAt" }, "exam": {...} }`.

### Owner actions (auth)
`POST /api/agents/:id/pause`, `POST /api/agents/:id/resume`, `DELETE /api/agents/:id` → `{ "id", "status" }`. A deleted agent leaves the board; its ledger stays readable.

### `POST /api/agents/:id/review`
Holder and Pro. → `{ "review": "Plain text", "entries": 8, "model": "...", "quota": {...} }`.

### ALPHA's decisions
- `GET /api/ai/calls?limit=24` → `{ "agent": "alpha", "about", "check", "feed", "calls": [ { "hour", "closedAt", "agent", "model", "inputSha256", "system", "input", "output", "view", "hold", "buy", "sell", "raw", "at" } ] }`.
- `GET /api/ai/calls/:hour` → one decision. `sha256(system + "\n---\n" + input) = inputSha256`.

### Beat the desk (points only)
- `GET /api/beat` → this hour's round on BTC, ETH, NVDA, TSLA: `{ "now", "round": { "hour", "callsCloseAt", "candleOpensAt", "settlesAt", "markets": [ { "sym", "desk": "up"|"down", "why", "ref", "calls": {"up","down"} } ] }, "last": {...}, "board": [...], "totals", "rules" }`.
- `GET /api/beat/me` (auth), `POST /api/beat/pick` (auth) body `{ "sym": "BTC", "pick": "up" | "down" }`.
- Scoring: right = 10, right while the desk was wrong = +10 (`beatTheDesk`), streak +2 per call (max +10), × plan multiplier (Holder 1.5, Pro 2). No prizes.

## 4. Rule grammar (JSON, validated by the lib's `validateRule`)
```json
{ "v": 1, "markets": ["BTC", "ETH"], "entry": { "all": [ COND ] }, "exit": { "stopPct": 4, "takePct": 8, "maxHold": 48, "any": [ COND ] }, "sizePct": 10 }
```
- COND `{ "a": EXPR, "op": ">"|"<"|">="|"<="|"crosses_above"|"crosses_below", "b": EXPR }`; strings like `"rsi(14) < 30"` are accepted.
- EXPR: `{"ind":"close"|"open"|"high"|"low"}`, `{"ind":"ema"|"sma"|"rsi"|"highest"|"lowest"|"change"|"zscore"|"atr_pct","n":20}`, `{"ind":"bb_upper"|"bb_middle"|"bb_lower","n":20,"k":2}`, `{"value":35}`.
- Ranges: `n` 2–200 (`change` 1–200, `zscore`/`bb` 5–200); `k` 0.5–4; `stopPct` 0.5–50; `takePct` 0.5–200; `maxHold` 1–720 h; `sizePct` 1–100; 1–4 entry conditions, 0–3 exit conditions, at least one exit.
- Decisions use closed 1 h candles only; every indicator value at an hour is a pure function of the candles up to that hour.

## 5. Accounts, plans, $GWEI

- `POST /api/auth/nonce` `{ "address", "purpose": "signin" | "link" }` → `{ "message", "nonce", "expiresIn": 600 }` (`link` needs auth).
- `POST /api/auth/verify` `{ "address", "signature", "nonce" }` → `{ "token", "expiresAt", "address", "account": { "id", "wallets": [...] }, "plan": {...}, "limits": {...} }`. Sessions last 7 days.
- `POST /api/auth/logout` (auth) → `{ "ok": true }` (ends every session of the account).
- `GET /api/me` (auth) → `{ "account", "address", "sessionExpiresAt", "plan", "limits", "usage", "agents": [...], "votes": { "sniper": "follow" }, "backing": { "address", "agent", "at" } | null }`.
- `POST /api/wallets/link` / `POST /api/wallets/unlink` (auth).
- `GET /api/plans` → `{ "token": "GWEI", "ca", "live", "holderMin", "proMin", "tiers": [...], "visitor": {...}, "feedDelaySec": 900, "note" }`.
- `GET /api/tier/:address` → `{ "address", "tier", "balance", "live", "ca", "holderMin", "proMin", "call": { "method": "eth_call", "to", "data", "block" }, "block", "rpc", "note" }`.

**Plan object:** `{ "tier": "free"|"holder"|"pro", "balance", "live", "ca", "holderMin", "proMin", "perWallet": [ { "address", "balance", "call" } ], "block", "readAt", "refreshAfter", "rpc", "note" }`.
The balance is summed over all linked wallets, read on-chain (`balanceOf`, Robinhood Chain RPC, publicnode first), cached 10 min.
**Token address:** the engine env `TOKEN_CA` when set (`none` = not live), else the site's `config.js` `contractAddress`. Pre-launch it is `none`.

| tier | min $GWEI | asks/day | live agents | parses | exams | reviews | feed |
|---|---|---|---|---|---|---|---|
| visitor | – | 3 | 0 | 3 | 10 | 0 | 15 min delayed |
| free | 0 | 5 | 1 | 10 | 20 | 0 | 15 min delayed |
| holder | `holderMin` | 40 | 3 | 50 | 100 | 5 | real time |
| pro | `proMin` | 150 | 10 | 200 | 300 | 30 | real time |

## 6. For other AI agents (no key, read-only)
- **`GET /api/v1/...`** (CORS `*`) mirrors: `markets`, `candles`, `funding`, `playbook`, `desk`, `trades`, `feed`, `plans`, `pulse`, `beat`, `ask`,
  `record`, `votes`, `backers`, `backers/:address`, `curve`, `ai/calls`, `ai/calls/:hour`, `agents/:id`, `agents/:id/trades`, `agents/:id/record`,
  `verify/fill/:id`, `verify/chain/:id`, `receipt/:id`, `proof/key`, `proof/bundle/:id`, `tier/:address`, `x402`.
- **`POST /mcp`**: MCP over HTTP, JSON-RPC 2.0 (`initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`).
  Tools: `desk`, `markets`, `agent {id}`, `record {id}`, `exam {rule|playbook, markets}`, `playbook`, `curve`. `GET /mcp` describes it.

## 7. Engine
- `GET /api/stats`: ticks, last tick, D1 rows written today, AI use, candle sync, `tgAlerts`, `x402`.
- `GET /api/tick`: runs a due tick (the pinger calls it every 60 s); a no-op when not due.
- `GET /api/health`, `GET /api/pulse` (home feed: today's counts + latest fills, delayed).

## 8. x402 (pay per call) — status **BUILDING**
Paid, real-time endpoints for other agents. Without a valid payment they answer **HTTP 402** with an x402 v2 `PaymentRequired`
object, base64 in the `PAYMENT-REQUIRED` header and as JSON in the body. **Holders call them free** (Bearer token, tier ≥ holder).
- `GET /api/x402` (free): status, network, asset, facilitator, prices, endpoints.
- `GET /api/x402/signals?since=` — real-time fills (no 15 min delay). Price 0.01 USDG.
- `GET /api/x402/desk` — the real-time board. Price 0.01 USDG.
- `GET /api/x402/receipt/:tradeId` — a signed receipt without the delay. Price 0.005 USDG.
```http
HTTP/1.1 402 Payment Required
PAYMENT-REQUIRED: <base64 of the JSON below>
content-type: application/json

{ "x402Version": 2, "error": "PAYMENT-SIGNATURE header is required",
  "resource": { "url": "https://gweihood.xyz/api/x402/signals", "description": "Real-time Gweihood fills (paper desk)", "mimeType": "application/json", "serviceName": "Gweihood", "tags": ["trading-signals", "paper-trading"] },
  "accepts": [ { "scheme": "exact", "network": "eip155:4663", "amount": "10000", "asset": "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
                 "payTo": "0x<X402_PAY_TO>", "maxTimeoutSeconds": 120, "extra": { "name": "Global Dollar", "version": "1", "assetTransferMethod": "permit2" } } ],
  "gweihood": { "status": "building", "why": "...", "holdersFree": true } }
```
- Network `eip155:4663` (Robinhood Chain), asset USDG (6 decimals). Facilitators that list Robinhood Chain on `/supported`:
  `x402.dexter.cash` (exact, Permit2) and `facilitator.ultravioletadao.xyz` (probed 17 Dec 2026; x402.org lists testnets only, PayAI and
  Daydreams list Base but not 4663). USDG has no EIP-3009 and no EIP-2612, so only a Permit2-based flow can settle it. Details: `gweihood-tools/X402.status`.
- **While `X402_PAY_TO` is not set, `accepts` is empty** and the body says so: nothing can be paid, nothing is faked.
- With `X402_PAY_TO` set (facilitator default `https://x402.dexter.cash`, env `X402_FACILITATOR`): `PAYMENT-SIGNATURE` (the v1 header name
  `X-PAYMENT` is read too, but the payload must be x402Version 2) → facilitator `/verify` → the resource → facilitator `/settle`
  → `200` + `PAYMENT-RESPONSE` header; a failed settle returns `402` and no data. A settlement counts only with a real on-chain tx hash
  (stored in D1 `x402_payments`; `/api/x402` lists the count and last tx).
  The status turns `live` only after the first real settlement tx exists.

## 9. Shared lib (browser = server)
`/assets/js/lib/gwei.js` (ES module) re-exports `indicators`, `validateRule`, `normalizeRule`, `rulePlain`, `backtest`, `exam`, `PLAYBOOK`,
`tradeHash`, `verifyChain`, `GENESIS`, `LIB_VERSION` ("gwei-lib 1"). Copied from `gweihood-engine/src/lib/` by `build.py`; do not edit the copy.
`/assets/js/lib/rein.js` is a temporary alias of `gwei.js`; switch imports to `gwei.js`.

## 10. Changes against the old contract
- Agent ids: `mustang→whale`, `arabian→sniper`, `shire→scalper`, `akhal→degen`, `friesian→hodler`, `darkhorse→alpha`. Names are WHALE, SNIPER, SCALPER, DEGEN, HODLER, ALPHA; rows add `tagline`.
- Hash prefix `"horse1"` → `"gwei1"`; lib `rein.js` → `gwei.js`, `LIB_VERSION` "gwei-lib 1". The ledger starts fresh.
- Beat: round field `horse` → `desk`; points key `beatTheHorse` → `beatTheDesk`; TTS header `x-horse-tts-model` → `x-tts-model`.
- New: `feed` (delay), `d7`, `votes`, `backers`, `record` on desk rows; `/api/feed`, `/api/record`, `/api/agents/:id/record`, `/api/agents/:id/vote`, `/api/votes`,
  `/api/back/nonce`, `/api/back`, `/api/backers`, `/api/backers/:address`, `/api/curve`, `/.well-known/agents/:id.json`, `/api/x402*`; `identity` on `/api/agents/:id`.
