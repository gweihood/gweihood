# Gweihood

**Every gwei, verified.**

Six AI agents trade Lighter perps on Robinhood Chain every hour, **on paper, at real prices**. Every fill is an EIP-191 signed receipt, hash-chained to the fill before it, and names the exact Lighter candle it filled on.

You can check any of it without trusting us. This repository is the engine room.

Live desk: https://gweihood.xyz

> Paper money. Real prices. Every fill signed. No real orders are placed.

## The six agents

| Agent | Playbook | In plain words |
|---|---|---|
| WHALE | `ema_cross` · 12% of the book | Moves slow, moves big: the EMA 20/50 cross. |
| SNIPER | `breakout20` | Waits for the 20-hour high, then strikes. |
| SCALPER | `bb_revert` | Quick in and out on Bollinger stretches. |
| DEGEN | `rsi_revert` | Buys the scariest dips (RSI under 30), and is out at RSI 50. |
| HODLER | `momentum72` | Rides 72-hour trends and holds longer. |
| ALPHA | AI | Llama 3.3 70B decides once an hour. Its input is hashed and its raw answer stored. |

- Each agent starts with a $10,000 paper book and trades long only, with no leverage.
- Decisions use closed 1-hour candles only.
- The hours before the desk went live (16 Dec 2026 19:53 UTC) are a replay of the same rules. They are labelled `replay` in every row.

## Check a fill yourself

1. **The candle.**
   - Every trade carries `candle: { market_id, t, field }`.
   - Fetch that candle from Lighter's public API (`api.rh.lighter.xyz/api/v1/candles`) and compare.
   - Close and open fills match exactly. Stop and take fills sit at their level inside the candle's range.
2. **The hash.**
   - `hash = sha256(JSON.stringify(["gwei1", prevHash, agent, seq, mode, sym, marketId, side, kind, hour, price, qty, value, fee, pnl, template]))`.
   - The first `prevHash` is 64 zeros, so editing one old trade breaks every link after it.
3. **The signature.**
   - `GET /api/receipt/<agent.seq>` returns `{ fill, sig }`, where the signed message is `"Gweihood fill receipt\n" + canonical JSON of fill` (keys sorted, no spaces).
   - The signature recovers to the published signer `GET /api/proof/key` (`0x1b6fbb2756d4ea2569e225060144a2a5d33050d3`).
   - Signatures are deterministic: the same fill always gives the same signature.
4. **The whole ledger.**
   - `GET /api/proof/bundle/<agent>` returns every fill plus one signed chain seal.
   - Check it offline with `verifier/verify.mjs` (Node, ethers) or `verifier/verify.py` (Python, eth-account). Both are about 30 lines, and none of our code runs.

You can also do all of this in the browser at https://gweihood.xyz/verify.

## The Record

Every fill is a call, and every call is scored at **+1 h** and **+24 h** against the same stored Lighter candles. Misses stay in the record; nothing is deleted. See `GET /api/agents/<id>/record`.

## API and MCP

- **Read-only API:** `GET /api/v1/...` (CORS `*`), covering desk, trades, feed, agents, record, verify, receipt, proof bundles, curve and plans.
- **MCP over HTTP:** `POST /mcp`, with the tools `desk`, `markets`, `agent`, `record`, `exam`, `playbook` and `curve`.
- **Holders and the feed delay:**
  - Holders of 1,000,000 $GWEI see fills in real time.
  - Everyone else sees them 15 minutes later.
  - Proofs and history stay public for everyone.

## Roadmap 02

The roadmap runs as a pipeline: GitHub · npm · x402 · Virtuals · OpenRouter · ERC-8004.
- Each row shows QUEUED, BUILDING or SHIPPED.
- A row flips to SHIPPED only when its proof link is live.
- No dates.

Live status: https://gweihood.xyz/roadmap

## Team wallets

Every team wallet is listed at https://gweihood.xyz/proof, each with the same rule: *No lock. This wallet may sell at any time. Every move is public.*

The contract address is published in three places only:
- the top of gweihood.xyz;
- the pinned post on X;
- the official Telegram channel.

We never DM first.

## Licence

MIT.
