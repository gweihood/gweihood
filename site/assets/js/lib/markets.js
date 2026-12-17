/* COPY of gweihood-engine/src/lib/markets.js (build.py). Edit the source, not this file. */
/* gwei-lib · markets: the 32 Lighter perps the desk trades (Robinhood Chain's Lighter instance, api.rh.lighter.xyz).
   Order matters: agents walk markets in this order, so cash is shared out the same way every time. */
export const MARKETS = [
  { sym: 'BTC', id: 1, kind: 'crypto', name: 'Bitcoin' },
  { sym: 'ETH', id: 0, kind: 'crypto', name: 'Ether' },
  { sym: 'SOL', id: 3, kind: 'crypto', name: 'Solana' },
  { sym: 'HYPE', id: 2, kind: 'crypto', name: 'Hyperliquid' },
  { sym: 'ZEC', id: 4, kind: 'crypto', name: 'Zcash' },
  { sym: 'XRP', id: 6, kind: 'crypto', name: 'XRP' },
  { sym: 'LIT', id: 5, kind: 'crypto', name: 'Lighter' },
  { sym: 'NEAR', id: 7, kind: 'crypto', name: 'NEAR' },
  { sym: 'SPY', id: 26, kind: 'stock', name: 'S&P 500 ETF' },
  { sym: 'QQQ', id: 25, kind: 'stock', name: 'Nasdaq-100 ETF' },
  { sym: 'NVDA', id: 15, kind: 'stock', name: 'NVIDIA' },
  { sym: 'META', id: 13, kind: 'stock', name: 'Meta' },
  { sym: 'GOOGL', id: 12, kind: 'stock', name: 'Alphabet' },
  { sym: 'TSLA', id: 16, kind: 'stock', name: 'Tesla' },
  { sym: 'AAPL', id: 10, kind: 'stock', name: 'Apple' },
  { sym: 'MSFT', id: 14, kind: 'stock', name: 'Microsoft' },
  { sym: 'AMZN', id: 11, kind: 'stock', name: 'Amazon' },
  { sym: 'AMD', id: 29, kind: 'stock', name: 'AMD' },
  { sym: 'INTC', id: 30, kind: 'stock', name: 'Intel' },
  { sym: 'MU', id: 31, kind: 'stock', name: 'Micron' },
  { sym: 'PLTR', id: 34, kind: 'stock', name: 'Palantir' },
  { sym: 'COIN', id: 23, kind: 'stock', name: 'Coinbase' },
  { sym: 'CRCL', id: 24, kind: 'stock', name: 'Circle' },
  { sym: 'ORCL', id: 17, kind: 'stock', name: 'Oracle' },
  { sym: 'SPCX', id: 18, kind: 'stock', name: 'SPCX' },
  { sym: 'BABA', id: 19, kind: 'stock', name: 'Alibaba' },
  { sym: 'BE', id: 20, kind: 'stock', name: 'Bloom Energy' },
  { sym: 'USAR', id: 21, kind: 'stock', name: 'USA Rare Earth' },
  { sym: 'USO', id: 22, kind: 'stock', name: 'US Oil Fund' },
  { sym: 'SNDK', id: 32, kind: 'stock', name: 'Sandisk' },
  { sym: 'CRWV', id: 33, kind: 'stock', name: 'CoreWeave' },
  { sym: 'SOXL', id: 35, kind: 'stock', name: 'Semiconductor Bull 3x ETF' },
];
export const MARKET_BY_SYM = Object.fromEntries(MARKETS.map((m) => [m.sym, m]));
export const MARKET_BY_ID = Object.fromEntries(MARKETS.map((m) => [m.id, m]));
export const SYMS = MARKETS.map((m) => m.sym);
export const HOUR = 3600;
