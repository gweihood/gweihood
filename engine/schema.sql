-- GWEIHOOD engine, D1 database "gweihood". Applied by gweihood-tools/engine_deploy.py (idempotent).
-- D1 Free: 100k rows written / 5M rows read a day (account-wide). Few indexes; candles are stored one row per market-day.

CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
INSERT OR IGNORE INTO meta (k, v) VALUES ('lock', '0');

-- closed 1h Lighter candles: one row per (market_id, UTC day), j = JSON [[t, o, h, l, c, v], ...] (t = candle open, unix s)
CREATE TABLE IF NOT EXISTS cdays (m INTEGER NOT NULL, d INTEGER NOT NULL, j TEXT NOT NULL, PRIMARY KEY (m, d)) WITHOUT ROWID;

-- desk agents: 6 house agents (5 rules + ALPHA) + user agents from the Studio. st = book + running stats + equity curve; card = the board row.
CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, house INTEGER NOT NULL DEFAULT 0, owner TEXT, owner_addr TEXT, playbook TEXT,
  rule TEXT NOT NULL, status TEXT NOT NULL, created INTEGER, live_since INTEGER, start_h INTEGER, st TEXT, card TEXT, updated INTEGER
);
CREATE INDEX IF NOT EXISTS agents_owner ON agents (owner);

-- the ledger: one row per fill, append-only, hash-chained per agent (hash covers everything but `say` and `rec`)
CREATE TABLE IF NOT EXISTS trades (
  agent TEXT NOT NULL, seq INTEGER NOT NULL, mode TEXT NOT NULL, sym TEXT NOT NULL, mid INTEGER NOT NULL, side TEXT NOT NULL, kind TEXT NOT NULL,
  h INTEGER NOT NULL, price REAL NOT NULL, qty REAL NOT NULL, value REAL NOT NULL, fee REAL NOT NULL, pnl REAL, pnl_pct REAL, hold INTEGER,
  cash REAL, field TEXT, ent REAL, reason TEXT NOT NULL, say TEXT, prev TEXT NOT NULL, hash TEXT NOT NULL, rec INTEGER,
  PRIMARY KEY (agent, seq)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS trades_h ON trades (h);

-- accounts: wallet sign-in; sv = session version (logout bumps it); plan = cached on-chain tier read (10 min)
CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, created INTEGER, sv INTEGER NOT NULL DEFAULT 0, plan TEXT);
CREATE TABLE IF NOT EXISTS wallets (addr TEXT PRIMARY KEY, acct TEXT NOT NULL, linked INTEGER);
CREATE INDEX IF NOT EXISTS wallets_acct ON wallets (acct);
CREATE TABLE IF NOT EXISTS nonces (nonce TEXT PRIMARY KEY, address TEXT, purpose TEXT, acct TEXT, msg TEXT, issued INTEGER);

-- daily counters: plan quotas (asks, parses, exams, reviews), AI neurons, TTS. k includes the UTC day; old days are deleted.
CREATE TABLE IF NOT EXISTS usage (k TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0, day TEXT);

-- Beat the desk (points only): one row per (hour, market) with the desk's call and, once the candle closed, open/close/result
CREATE TABLE IF NOT EXISTS beat_rounds (h INTEGER NOT NULL, sym TEXT NOT NULL, desk INTEGER NOT NULL, why TEXT, ref REAL, o REAL, c REAL, res INTEGER, PRIMARY KEY (h, sym)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS beat_picks (acct TEXT NOT NULL, h INTEGER NOT NULL, sym TEXT NOT NULL, pick INTEGER NOT NULL, desk INTEGER NOT NULL, tier TEXT, at INTEGER, pts INTEGER, PRIMARY KEY (acct, h, sym)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS beat_picks_h ON beat_picks (h);
CREATE TABLE IF NOT EXISTS beat_players (acct TEXT PRIMARY KEY, addr TEXT, pts INTEGER NOT NULL DEFAULT 0, played INTEGER NOT NULL DEFAULT 0, won INTEGER NOT NULL DEFAULT 0, beat INTEGER NOT NULL DEFAULT 0, streak INTEGER NOT NULL DEFAULT 0, best INTEGER NOT NULL DEFAULT 0, tier TEXT, last INTEGER);
CREATE INDEX IF NOT EXISTS beat_players_pts ON beat_players (pts);

-- ALPHA, the AI agent: one model decision per hour (exact input, its sha256, model, parsed output, raw answer); public at /api/ai/calls
CREATE TABLE IF NOT EXISTS ai_calls (h INTEGER PRIMARY KEY, agent TEXT, model TEXT, sys TEXT, input TEXT, ihash TEXT, output TEXT, raw TEXT, at INTEGER);
CREATE INDEX IF NOT EXISTS trades_rec ON trades (rec);

-- the Record: every fill is a call, scored at +1h (c1/m1/r1) and +24h (c24/m24/r24) from the stored candles. r: 1 right, -1 wrong, 0 flat, 2 void, NULL pending
CREATE TABLE IF NOT EXISTS calls (
  agent TEXT NOT NULL, seq INTEGER NOT NULL, mode TEXT NOT NULL, sym TEXT NOT NULL, mid INTEGER NOT NULL, side TEXT NOT NULL, kind TEXT NOT NULL,
  h INTEGER NOT NULL, px REAL NOT NULL, rec INTEGER, c1 REAL, m1 REAL, r1 INTEGER, c24 REAL, m24 REAL, r24 INTEGER, PRIMARY KEY (agent, seq)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS calls_h ON calls (h);

-- Follow / Fade: one vote per (agent, voter); voter = 'a:<account>' or 'i:<keyed hash of the IP>'. v: 1 follow, -1 fade
CREATE TABLE IF NOT EXISTS votes (agent TEXT NOT NULL, voter TEXT NOT NULL, v INTEGER NOT NULL, at INTEGER, PRIMARY KEY (agent, voter)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS votes_voter ON votes (voter);
-- Back an agent: one row per wallet (EIP-191 message + signature kept so anyone can check it)
CREATE TABLE IF NOT EXISTS backs (addr TEXT PRIMARY KEY, agent TEXT NOT NULL, at INTEGER NOT NULL, msg TEXT NOT NULL, sig TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS backs_agent ON backs (agent);
CREATE INDEX IF NOT EXISTS backs_at ON backs (at);
-- counters for the board (recomputed from votes / backs on every change, so they never drift)
CREATE TABLE IF NOT EXISTS agent_social (agent TEXT PRIMARY KEY, follows INTEGER NOT NULL DEFAULT 0, fades INTEGER NOT NULL DEFAULT 0, backers INTEGER NOT NULL DEFAULT 0);
-- x402: every settled payment (tx from the facilitator's settle answer)
CREATE TABLE IF NOT EXISTS x402_payments (tx TEXT PRIMARY KEY, network TEXT, payer TEXT, amount TEXT, asset TEXT, path TEXT, at INTEGER);
-- Telegram DM fill alerts: one row per private chat with the bot (agents = comma list; acct = linked account for the Holder real-time tier)
CREATE TABLE IF NOT EXISTS tg_subs (chat INTEGER PRIMARY KEY, agents TEXT NOT NULL, acct TEXT, cur INTEGER NOT NULL, created INTEGER, fails INTEGER NOT NULL DEFAULT 0);
