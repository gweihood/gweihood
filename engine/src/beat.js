/* GWEIHOOD engine · Beat the desk + pulse.
   Beat the desk: every hour, call UP or DOWN on the next 1h candle of BTC, ETH, NVDA and TSLA. The desk makes its own call from the
   last closed candles (stored with the round, so it never changes). The candle settles from Lighter's public candles after it
   closes: close > open = UP, close < open = DOWN, equal = push. Points only: no prizes, nothing to claim, nothing paid out.
   Scoring: right = 10, right while the desk was wrong = +10 ("beat the desk"), streak bonus +2 per call in a row (max +10),
   then × the plan multiplier (Holder ×1.5, Pro ×2). A wrong call scores 0 and resets the streak. */

const BEAT_SYMS = ['BTC', 'ETH', 'NVDA', 'TSLA'];
const BEAT_LOCK = 60;                                  // calls close 60 s before the candle opens
const BEAT_MULT = { visitor: 1, free: 1, holder: 1.5, pro: 2 };
const BEAT_MID = Object.fromEntries(BEAT_SYMS.map((s) => [s, (GWEI.MARKETS.find((m) => m.sym === s) || {}).id]));
const dirName = (d) => (d > 0 ? 'up' : d < 0 ? 'down' : 'flat');

// the round that takes calls right now: the next candle, or the one after it in the last minute before the hour
function beatOpenHour(now) { const h = hourOf(now) + HR; return now < h - BEAT_LOCK ? h : h + HR; }

function rsi14(closes) {
  if (closes.length < 15) return null;
  let g = 0, l = 0;
  for (let i = 1; i <= 14; i++) { const d = closes[i] - closes[i - 1]; if (d > 0) g += d; else l -= d; }
  g /= 14; l /= 14;
  for (let i = 15; i < closes.length; i++) { const d = closes[i] - closes[i - 1]; g = (g * 13 + Math.max(d, 0)) / 14; l = (l * 13 + Math.max(-d, 0)) / 14; }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
// the desk's call from the latest closed candles: RSI extremes lean against the move, otherwise it follows 3-hour momentum
function deskRead(sym, candles) {
  const cs = candles.slice(-30), closes = cs.map((c) => c[4]);
  if (closes.length < 4) return { desk: 1, why: `Not enough closed hours on ${sym} yet, so the desk leans UP by default.`, ref: closes[closes.length - 1] || null, at: null };
  const last = closes[closes.length - 1], prev3 = closes[closes.length - 4], chg = (last / prev3 - 1) * 100, r = rsi14(closes);
  const at = cs[cs.length - 1][0] + HR, rs = r == null ? '' : ` RSI ${r.toFixed(0)}.`;
  const move = `${sym} ${chg >= 0 ? 'rose' : 'fell'} ${Math.abs(chg).toFixed(2)}% over the last 3 closed hours.`;
  if (r != null && r < 30) return { desk: 1, why: `${move}${rs} Stretched to the downside, so the desk calls a bounce: UP.`, ref: last, at };
  if (r != null && r > 70) return { desk: -1, why: `${move}${rs} Stretched to the upside, so the desk calls a cool-off: DOWN.`, ref: last, at };
  return chg >= 0 ? { desk: 1, why: `${move}${rs} The desk rides the move: UP.`, ref: last, at } : { desk: -1, why: `${move}${rs} The desk rides the move: DOWN.`, ref: last, at };
}

async function beatRound(env, h) {
  const DB = env.DB;
  let rows = (await DB.prepare('SELECT sym, desk, why, ref, o, c, res FROM beat_rounds WHERE h = ?').bind(h).all()).results || [];
  const missing = BEAT_SYMS.filter((s) => !rows.some((r) => r.sym === s));
  if (missing.length) {
    const io = { n: 0, max: 8 }, now = nowS(), lastClosed = hourOf(now) - HR, stmts = [];
    for (const sym of missing) {
      let cs = [];
      try { cs = await fetchCandles(io, BEAT_MID[sym], lastClosed - 29 * HR, lastClosed); } catch (e) { continue; }
      const r = deskRead(sym, cs);
      stmts.push(DB.prepare('INSERT OR IGNORE INTO beat_rounds (h, sym, desk, why, ref) VALUES (?, ?, ?, ?, ?)').bind(h, sym, r.desk, r.why, r.ref));
    }
    if (stmts.length) await DB.batch(stmts);
    rows = (await DB.prepare('SELECT sym, desk, why, ref, o, c, res FROM beat_rounds WHERE h = ?').bind(h).all()).results || [];
  }
  return BEAT_SYMS.map((s) => rows.find((r) => r.sym === s)).filter(Boolean);
}

// settles every round whose candle has closed (one settler at a time, lock in meta)
async function beatSettle(env) {
  const DB = env.DB, now = nowS();
  const due = (await DB.prepare('SELECT h, sym FROM beat_rounds WHERE res IS NULL AND h <= ? ORDER BY h LIMIT 12').bind(now - HR - GRACE).all()).results || [];
  if (!due.length) return { settled: 0 };
  await DB.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('beatlock', '0')").run();
  const got = await DB.prepare("UPDATE meta SET v = ? WHERE k = 'beatlock' AND CAST(v AS INTEGER) <= ?").bind(String(now + 60), now).run();
  if (!got.meta || !got.meta.changes) return { settled: 0, busy: true };
  const io = { n: 0, max: 14 };
  let settled = 0;
  try {
    for (const d of due) {
      let c = null;
      try { c = (await fetchCandles(io, BEAT_MID[d.sym], d.h, d.h))[0] || null; } catch (e) { if (io.n >= io.max) break; continue; }
      if (!c && now < d.h + HR + LATE_OK) continue;
      const res = c ? (c[4] > c[1] ? 1 : c[4] < c[1] ? -1 : 0) : 0;
      await DB.prepare('UPDATE beat_rounds SET o = ?, c = ?, res = ? WHERE h = ? AND sym = ? AND res IS NULL').bind(c ? c[1] : null, c ? c[4] : null, res, d.h, d.sym).run();
      await beatScore(env, d.h, d.sym, res);
      settled++;
    }
  } finally {
    await DB.prepare("UPDATE meta SET v = '0' WHERE k = 'beatlock'").run().catch(() => {});
  }
  if (settled) rmemoClear();
  return { settled };
}
async function beatScore(env, h, sym, res) {
  const DB = env.DB;
  const picks = (await DB.prepare('SELECT acct, pick, desk, tier FROM beat_picks WHERE h = ? AND sym = ? AND pts IS NULL').bind(h, sym).all()).results || [];
  if (!picks.length) return;
  const stmts = [];
  for (let i = 0; i < picks.length; i += 50) {
    const chunk = picks.slice(i, i + 50);
    const pl = (await DB.prepare(`SELECT acct, played, won, beat, streak, best FROM beat_players WHERE acct IN (${chunk.map(() => '?').join(',')})`).bind(...chunk.map((p) => p.acct)).all()).results || [];
    const by = new Map(pl.map((p) => [p.acct, p]));
    for (const p of chunk) {
      const q = by.get(p.acct) || { played: 0, won: 0, beat: 0, streak: 0, best: 0 };
      let pts = 0;
      if (res !== 0) {
        q.played++;
        if (p.pick === res) {
          q.won++; q.streak++; q.best = Math.max(q.best, q.streak);
          const beat = p.desk !== res;
          if (beat) q.beat++;
          pts = Math.round((10 + (beat ? 10 : 0) + 2 * Math.min(q.streak - 1, 5)) * (BEAT_MULT[p.tier] || 1));
        } else q.streak = 0;
      }
      stmts.push(DB.prepare('UPDATE beat_picks SET pts = ? WHERE acct = ? AND h = ? AND sym = ?').bind(pts, p.acct, h, sym));
      stmts.push(DB.prepare('UPDATE beat_players SET pts = pts + ?, played = ?, won = ?, beat = ?, streak = ?, best = ? WHERE acct = ?').bind(pts, q.played, q.won, q.beat, q.streak, q.best, p.acct));
    }
  }
  for (let i = 0; i < stmts.length; i += 80) await DB.batch(stmts.slice(i, i + 80));
}

const roundOut = (r, counts) => ({ sym: r.sym, desk: dirName(r.desk), why: r.why, ref: r.ref, open: r.o, close: r.c, result: r.res == null ? null : dirName(r.res),
  movePct: r.o && r.c ? rnd2((r.c / r.o - 1) * 100) : null, calls: counts ? counts[r.sym] || { up: 0, down: 0 } : undefined });
async function apiBeat(env, ctx) {
  ctx.waitUntil(beatSettle(env).catch(() => {}));
  return rcached('beat', 10, async () => {
    const DB = env.DB, now = nowS(), h = beatOpenHour(now);
    const round = await beatRound(env, h);
    const [cnt, lastH, board, tot] = await Promise.all([
      DB.prepare('SELECT sym, pick, COUNT(*) AS n FROM beat_picks WHERE h = ? GROUP BY sym, pick').bind(h).all(),
      DB.prepare('SELECT MAX(h) AS h FROM beat_rounds WHERE res IS NOT NULL').first(),
      DB.prepare('SELECT addr, pts, played, won, beat, streak, best, tier FROM beat_players WHERE played > 0 ORDER BY pts DESC, beat DESC, won DESC LIMIT 25').all(),
      DB.prepare('SELECT (SELECT COUNT(*) FROM beat_players) AS players, (SELECT COUNT(*) FROM beat_picks WHERE h >= ?) AS picks24h').bind(now - DAY).first(),
    ]);
    const counts = {};
    for (const r of cnt.results || []) { counts[r.sym] = counts[r.sym] || { up: 0, down: 0 }; counts[r.sym][r.pick > 0 ? 'up' : 'down'] = r.n; }
    let last = null;
    if (lastH && lastH.h) {
      const lr = (await DB.prepare('SELECT sym, desk, why, ref, o, c, res FROM beat_rounds WHERE h = ?').bind(lastH.h).all()).results || [];
      const ls = await DB.prepare('SELECT COUNT(DISTINCT acct) AS players, SUM(pts > 0) AS right, SUM(pts > 0 AND pick != desk) AS beat FROM beat_picks WHERE h = ?').bind(lastH.h).first();
      last = { hour: lastH.h, closedAt: lastH.h + HR, markets: BEAT_SYMS.map((s) => lr.find((r) => r.sym === s)).filter(Boolean).map((r) => roundOut(r)),
        players: (ls && ls.players) || 0, rightCalls: (ls && ls.right) || 0, beatCalls: (ls && ls.beat) || 0 };
    }
    return {
      now, round: { hour: h, callsCloseAt: h - BEAT_LOCK, candleOpensAt: h, settlesAt: h + HR + GRACE, markets: round.map((r) => roundOut(r, counts)) },
      last,
      board: (board.results || []).map((p, i) => ({ rank: i + 1, player: shortAddr(p.addr), pts: p.pts, played: p.played, won: p.won, beat: p.beat, streak: p.streak, best: p.best, tier: p.tier || 'free',
        winRate: p.played ? rnd2((p.won / p.played) * 100) : null })),
      totals: { players: (tot && tot.players) || 0, calls24h: (tot && tot.picks24h) || 0 },
      rules: { markets: BEAT_SYMS, points: { right: 10, beatTheDesk: 10, streakPerCall: 2, streakMax: 10 }, multiplier: { free: 1, holder: 1.5, pro: 2 },
        note: 'Points only. No prizes, nothing to claim, nothing paid out. Results come from Lighter\'s public 1h candles: close above open = UP, below = DOWN, equal = push.' },
    };
  });
}
async function apiBeatMe(env, request, ctx) {
  const s = await session(env, request);
  ctx.waitUntil(beatSettle(env).catch(() => {}));
  const DB = env.DB, h = beatOpenHour(nowS());
  const [me, open, recent] = await Promise.all([
    DB.prepare('SELECT pts, played, won, beat, streak, best, tier FROM beat_players WHERE acct = ?').bind(s.acct).first(),
    DB.prepare('SELECT sym, pick FROM beat_picks WHERE acct = ? AND h = ?').bind(s.acct, h).all(),
    DB.prepare('SELECT p.h, p.sym, p.pick, p.desk, p.pts, r.res, r.o, r.c FROM beat_picks p LEFT JOIN beat_rounds r ON r.h = p.h AND r.sym = p.sym WHERE p.acct = ? AND p.h < ? ORDER BY p.h DESC, p.sym LIMIT 24').bind(s.acct, h).all(),
  ]);
  let rank = null;
  if (me && me.played) { const r = await DB.prepare('SELECT COUNT(*) AS n FROM beat_players WHERE played > 0 AND pts > ?').bind(me.pts).first(); rank = (r ? r.n : 0) + 1; }
  const plan = await planOf(env, s.acct).catch(() => ({ tier: 'free' }));
  return {
    player: shortAddr(s.addr), tier: plan.tier, multiplier: BEAT_MULT[plan.tier] || 1, rank,
    stats: me ? { pts: me.pts, played: me.played, won: me.won, beat: me.beat, streak: me.streak, best: me.best } : { pts: 0, played: 0, won: 0, beat: 0, streak: 0, best: 0 },
    round: { hour: h, picks: Object.fromEntries((open.results || []).map((r) => [r.sym, dirName(r.pick)])) },
    recent: (recent.results || []).map((r) => ({ hour: r.h, sym: r.sym, pick: dirName(r.pick), desk: dirName(r.desk), result: r.res == null ? null : dirName(r.res), pts: r.pts,
      movePct: r.o && r.c ? rnd2((r.c / r.o - 1) * 100) : null })),
  };
}
async function apiBeatPick(env, request, body, ctx) {
  const s = await session(env, request);
  limit('beat|' + s.acct, 20, 60000);
  const sym = String((body && body.sym) || '').toUpperCase(), side = String((body && body.pick) || '').toLowerCase();
  if (!BEAT_SYMS.includes(sym)) throw new HErr(400, 'bad_market', 'Beat the desk runs on ' + BEAT_SYMS.join(', ') + '.');
  if (side !== 'up' && side !== 'down') throw new HErr(400, 'bad_pick', 'Call up or down.');
  const now = nowS(), h = beatOpenHour(now);
  const round = await beatRound(env, h), r = round.find((x) => x.sym === sym);
  if (!r) throw new HErr(503, 'round_unavailable', 'This round could not read Lighter right now. Try again in a moment.');
  const plan = await planOf(env, s.acct).catch(() => ({ tier: 'free' }));
  const pick = side === 'up' ? 1 : -1;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO beat_picks (acct, h, sym, pick, desk, tier, at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(acct, h, sym) DO UPDATE SET pick = excluded.pick, tier = excluded.tier, at = excluded.at WHERE beat_picks.pts IS NULL')
      .bind(s.acct, h, sym, pick, r.desk, plan.tier, now),
    env.DB.prepare('INSERT INTO beat_players (acct, addr, tier, last) VALUES (?, ?, ?, ?) ON CONFLICT(acct) DO UPDATE SET addr = excluded.addr, tier = excluded.tier, last = excluded.last')
      .bind(s.acct, s.addr, plan.tier, now),
  ]);
  rmemoClear();
  ctx.waitUntil(beatSettle(env).catch(() => {}));
  return { ok: true, hour: h, sym, pick: side, desk: dirName(r.desk), tier: plan.tier, multiplier: BEAT_MULT[plan.tier] || 1, callsCloseAt: h - BEAT_LOCK, settlesAt: h + HR + GRACE };
}

// pulse: what is happening on Gweihood right now (home page feed, Telegram); fills follow the feed delay
async function apiPulse(env, v) {
  v = v || PUBLIC_VIEW(env);
  const cut = cutOf(v);
  return rcached('pulse|' + (v.realtime ? 'rt' : 'pub'), 10, async () => {
    const DB = env.DB, now = nowS(), d0 = Math.floor(now / DAY) * DAY, day = utcDay(now);
    const [a, b, c, tr, ag] = await Promise.all([
      DB.prepare('SELECT COUNT(*) AS n FROM trades WHERE h >= ? AND rec <= ?').bind(d0 - HR, cut).first(),
      DB.prepare("SELECT COALESCE(SUM(n), 0) AS n FROM usage WHERE day = ? AND k LIKE 'q|asks|%'").bind(day).first(),
      DB.prepare('SELECT (SELECT COUNT(*) FROM beat_picks WHERE h >= ?) AS calls, (SELECT COUNT(*) FROM beat_players) AS players').bind(now - DAY).first(),
      DB.prepare('SELECT agent, seq, sym, side, kind, h, price, pnl_pct, reason, say, rec FROM trades WHERE rec <= ? ORDER BY h DESC, seq DESC LIMIT 10').bind(cut).all(),
      DB.prepare("SELECT id, name, house FROM agents WHERE status != 'deleted'").all(),
    ]);
    const names = new Map((ag.results || []).map((x) => [x.id, x]));
    return {
      now, paper: true, note: PAPER_NOTE, ...feedFlags(v),
      today: { fills: (a && a.n) || 0, asks: (b && b.n) || 0, beatCalls24h: (c && c.calls) || 0, beatPlayers: (c && c.players) || 0,
        userAgents: (ag.results || []).filter((x) => !x.house).length, houseAgents: (ag.results || []).filter((x) => x.house).length },
      latest: (tr.results || []).map((t) => ({ id: t.agent + '.' + t.seq, agent: t.agent, name: (names.get(t.agent) || {}).name || t.agent, house: !!(names.get(t.agent) || {}).house,
        sym: t.sym, side: t.side, kind: t.kind, hour: t.h, price: t.price, pnlPct: t.pnl_pct, reason: String(t.say || t.reason || '').slice(0, 220), at: t.rec || t.h + HR })),
    };
  });
}
