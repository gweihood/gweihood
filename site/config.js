/* =========================================================
   GWEIHOOD — the ONE file with token + link data. Every page reads window.GWEIHOOD
   and re-reads this file every ~15 s, so a new CA or link shows up without a reload.
   Empty ('') = "CA coming soon" in the home hero / COMING SOON dialog for links.
   launch.py edits this file at launch. Only TRUE data: no launch time, no invented numbers.
   ========================================================= */
window.GWEIHOOD = {
  name: 'Gweihood',
  ticker: 'GWEI',
  website: 'https://gweihood.xyz',
  redirectToDomain: true,   // *.pages.dev visitors go to gweihood.xyz once it serves
  chain: 'Robinhood Chain',
  chainId: 4663,
  launchpad: 'Pons',

  // Contract address (CA): written by launch.py AFTER the token exists. Shown ONLY in the home hero (full 42 characters + COPY).
  contractAddress: '',

  supply: '1000000000',

  // Pons migration: the bonding curve fills at this much ETH (the home "migration meter" reads the live number from Pons).
  migrationEth: 4.2,

  // Trade pops (real Pons trades only, after the CA exists): a trade of at least this much ETH gets the WHALE tag.
  whaleEth: 0.1,

  // Disclosure (binding project rule): EVERY wallet owned by the dev or team, including launch whitelist wallets.
  // Listed on /proof and /token. launch.py refuses to publish a CA while this list is empty.
  //   { address: '0x…', role: 'Creator' | 'Whitelist' | 'Team', rule: 'when it may sell, in plain words' }
  //   default rule text: 'No lock. This wallet may sell at any time. Every move is public.'
  devWallets: [],
  keepOnlineDays: 30,   // site, X and Telegram stay up at least this long after launch

  // Holder tiers (balance of $GWEI on Robinhood Chain, read on-chain at the moment of use)
  holderMin: 1000000,  // Holder: real-time fills + alerts, more Ask / Studio
  proMin: 5000000,     // Pro
  feedDelayMin: 15,    // non-holders see the live feed this many minutes late (verify, proofs and history stay public)

  // Fee Flow: creator-fee claims and buybacks, done by hand by the team. List EVERY one with its tx.
  //   { kind: 'claim' | 'buyback', at: '2026-12-20T14:00:00Z', eth: 0.12, tokens: 0, tx: '0x…' }
  // buybackPct: the share of claimed creator fees used for buybacks. null = "set at launch". Never guessed.
  feeFlow: [],
  buybackPct: 0,   // 0 = no fixed share promised (dev decision 17 Dec); any manual buyback is still listed in feeFlow with its tx

  // Roadmap 02: one row per item. status: 'queued' | 'building' | 'shipped'. An item is 'shipped' ONLY when its proof link is live.
  roadmap: [
    { id: 'github', title: 'GitHub: open the engine room', cmd: 'gweihood ship --github', status: 'shipped', proof: 'https://github.com/gweihood/gweihood' },
    { id: 'npm', title: 'npm: one line to plug in', cmd: 'gweihood ship --npm', status: 'queued', proof: '' },
    { id: 'x402', title: 'x402: agents that pay agents', cmd: 'gweihood ship --x402', status: 'building', proof: '' },
    { id: 'virtuals', title: 'Virtuals: a seat in the agent economy', cmd: 'gweihood ship --virtuals', status: 'queued', proof: '' },
    { id: 'openrouter', title: 'OpenRouter: a bigger brain', cmd: 'gweihood ship --openrouter', status: 'queued', proof: '' },
    { id: 'erc8004', title: 'Robinhood Chain: born onchain', cmd: 'gweihood ship --erc8004', status: 'queued', proof: '' },
  ],

  // Changelog: what shipped while the curve was filling. Newest first. Times in UTC.
  //   { at: '2026-12-17T10:00:00Z', title: 'Short line', proof: 'https://…' }
  changelog: [
    { at: '2026-12-17T05:39:00Z', title: 'GitHub: the engine room is open. Site + engine source, public.', proof: 'https://github.com/gweihood/gweihood' },
  ],

  // ERC-8004 identity on Robinhood Chain. Each agent card is served at /.well-known/agents/<id>.json.
  // agents.<id> = { agentId: 12, tx: '0x…' } once the registration tx exists (empty = "not registered yet").
  erc8004: {
    identityRegistry: '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432',
    agents: {},
  },

  links: {
    x: 'https://x.com/gweihood',          // https://x.com/<handle> — set by launch.py x=
    telegram: 'https://t.me/gweihood',   // the official channel (chat: t.me/gweihoodchat)
    github: 'https://github.com/gweihood/gweihood',     // public since 17 Dec
    npm: '',        // https://www.npmjs.com/package/gweihood once published
    alerts: 'https://t.me/gweihood_bot',     // the Gweihood bot for fill alerts (pages add ?start=<agent>)
    pons: '',       // empty = automatic: https://ponsfamily.com/launchpad/<CA>
  },

  // Robinhood Chain (public). publicnode first: the official host is DNS-blocked by some ISPs.
  rpc: ['https://robinhood-rpc.publicnode.com', 'https://robinhood.drpc.org', 'https://rpc.mainnet.chain.robinhood.com'],
  explorer: 'https://robinhoodchain.blockscout.com',

  // The engine's receipt signer (EIP-191, secp256k1). /api/proof/key returns the live address; the site shows that one first.
  receiptSigner: '0x1b6fbb2756d4ea2569e225060144a2a5d33050d3',
};
