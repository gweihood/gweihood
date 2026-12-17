// Run the built engine (dist/_worker.js) locally in Node 22, with a small D1 adapter over node:sqlite and live Lighter data.
// For testing changes when the remote D1 cannot be used (e.g. after hitting a Free-plan daily limit).
// Not a perfect copy of Cloudflare (no CPU/subrequest limits, Cache API is a no-op), but it runs the same code.
// usage: node node_engine.mjs [port=8799] [sqliteFile=:memory:]      then: ENGINE=http://127.0.0.1:8799 node e2e.mjs endpoints
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] || 8799);
const sqlite = new DatabaseSync(process.argv[3] || ':memory:');
const schema = readFileSync(path.join(here, '..', 'schema.sql'), 'utf8').split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
for (const st of schema.split(';').map((s) => s.trim()).filter(Boolean)) sqlite.exec(st);

// --- D1 adapter (the subset the engine uses) ---
const norm = (v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
class Stmt {
  constructor(sql, params = []) { this.statement = sql; this.params = params; }
  bind(...p) { return new Stmt(this.statement, p.map(norm)); }
  _exec(kind) {
    const s = sqlite.prepare(this.statement);
    const isRead = /^\s*(SELECT|WITH)/i.test(this.statement) || /RETURNING/i.test(this.statement);
    if (kind === 'first') { const r = s.get(...this.params); return r ? { ...r } : null; }
    if (isRead) { const rows = s.all(...this.params).map((r) => ({ ...r })); return { results: rows, success: true, meta: { rows_read: rows.length, rows_written: /^\s*SELECT/i.test(this.statement) ? 0 : rows.length, changes: rows.length } }; }
    const r = s.run(...this.params);
    return { results: [], success: true, meta: { changes: Number(r.changes), rows_written: Number(r.changes), rows_read: 0 } };
  }
  async all() { return this._exec('all'); }
  async first() { return this._exec('first'); }
  async run() { return this._exec('run'); }
}
const DB = {
  prepare: (sql) => new Stmt(sql),
  async batch(stmts) {
    sqlite.exec('BEGIN');
    try { const out = stmts.map((s) => s._exec('all')); sqlite.exec('COMMIT'); return out; }
    catch (e) { sqlite.exec('ROLLBACK'); throw e; }
  },
};
// this laptop's network resets many connections to api.rh.lighter.xyz: retry here (Cloudflare does not need it)
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  if (!String(u).includes('lighter.xyz')) return realFetch(u, o);
  let last; for (let i = 0; i < 10; i++) { try { const { signal, ...rest } = o || {}; return await realFetch(u, rest); } catch (e) { last = e; await new Promise((r) => setTimeout(r, 300 + i * 200)); } }
  throw last;
};
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };

// --- load the bundle as a module ---
const dir = mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'gwei-'));
const file = path.join(dir, 'worker.mjs');
writeFileSync(file, readFileSync(path.join(here, '..', 'dist', '_worker.js'), 'utf8'));
const worker = (await import(pathToFileURL(file).href)).default;
const env = { DEV: '1', DB, SESSION_SECRET: randomBytes(36).toString('base64url'), RECEIPT_KEY: randomBytes(32).toString('hex'),   // throwaway, in memory only
  CONFIG_URL: 'https://gweihood.pages.dev/config.js', SITE_DOMAIN: 'gweihood.xyz', ...Object.fromEntries(['CA_OVERRIDE', 'TOKEN_CA', 'FEED_DELAY_SEC', 'TG_BOT_TOKEN', 'TG_ALERT_CHAT', 'TG_ALERT_DELAY_SEC', 'X402_PAY_TO', 'X402_FACILITATOR', 'RECEIPT_KEY'].filter((k) => process.env[k] != null).map((k) => [k, process.env[k]])) };
export const sql = sqlite;

createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const request = new Request('http://127.0.0.1:' + port + req.url, { method: req.method, headers: req.headers, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body });
  const pending = [];
  const r = await worker.fetch(request, env, { waitUntil: (p) => pending.push(p), passThroughOnException() {} });
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
  await Promise.allSettled(pending);
}).listen(port, '127.0.0.1', () => console.log('node engine on http://127.0.0.1:' + port));
