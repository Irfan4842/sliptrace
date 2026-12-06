# SlipTrace — Solana execution-quality report

How much did your Solana swaps really cost you? SlipTrace compares each
swap's fill price with the pool's market price at that exact minute, using
live CoinGecko data, and totals the hidden cost of slippage.

Built for the **CoinGecko × Superteam Long Tail hackathon** (Dec 1–15, 2026),
**Trading & Financial Markets** track, official idea #4: *Execution-quality
report*. Theme: "Learn from CoinGecko data and execute on Solana."

**No trading, no signing, no real money, no mainnet transactions.** SlipTrace
is read-only: it reads a wallet's public trade history and prices it.

## What it does

1. Takes a Solana wallet address (paste it, connect Phantom/Solflare for the
   address only, or load the bundled real sample).
2. Fetches that wallet's recent swaps from CoinGecko
   (`/onchain/networks/solana/wallets/{address}/trades`).
3. Fetches each pool's minute OHLCV
   (`/onchain/networks/solana/pools/{pool}/ohlcv/minute`) and interpolates
   the market close to each swap's exact timestamp.
4. Reports, per swap: fill price vs market price, slippage in bps, hidden
   cost in USD — plus totals, worst and best fills, a simple execution grade,
   and the new sections below, all computed from the same priced swaps.

## Live check (new, 2026-12-06)

You can now test live in the browser — no captured file needed:

- **Pool live check (no key, no server).** Paste a Solana pool address,
  pick 10/25/50 trades, tap "Check live" — or tap **Try a live pool
  (BONK)** and it fills the BONK/USDC pool for you. The browser fetches
  live trades and minute OHLCV straight from GeckoTerminal
  (`api.geckoterminal.com/api/v2`, CORS open, no key) and builds the
  report on the spot. The report is labelled
  "LIVE — fetched just now from GeckoTerminal / CoinGecko". A status line
  above the check says whether live calls work from the page you opened:
  on the public demo link they work for any user; in a file preview the
  viewer may block them (the line says so in one line).
- **Token live check (no key, no server).** Paste a token mint. The
  keyless API has no token-trades endpoint (it answers 401), so SlipTrace
  resolves the mint to its top 5 pools
  (`/networks/solana/tokens/{mint}?include=top_pools`) and checks those
  pools' live trades instead — the cap and the reason are stated in the UI.
- **Wallet live check (needs the server).** The keyless API has no
  wallet-trades endpoint, so a whole wallet's live trades go through
  `GET /api/report?wallet=…&max_trades=N` — served by
  `scripts/server.mjs` locally or by the `api/report.js` serverless
  function on Vercel — which holds the CoinGecko key server-side. The
  browser shows this option only when the page is actually served by
  that server (it probes `/api/health`); in the static preview the
  option stays hidden and the page never calls a server that is not
  there. Deploy steps: [docs/VERCEL_DEPLOY.md](docs/VERCEL_DEPLOY.md).

Errors are plain language: a bad address (404), no trades, no OHLCV
(swaps shown unpriced, never guessed), and rate limits (429, with the
retry-after note when GeckoTerminal sends one).

## New in the redesign (2026-12-06)

- **Execution-grade dial.** A big semicircular gauge in the hero: the needle
  sits at the volume-weighted slippage (0–100+ bps) and the grade letter
  (A–F) is the headline number.
- **Cap simulator.** "What if you capped slippage?" — a slider (0–100 bps),
  presets (10 / 25 / 50 bps) and a custom-cap input recompute every fill's
  cost with positive slippage capped per trade. Market-beating fills keep
  their saving. On the real sample, a 10 bps cap would have saved **$16.77**
  (81.8% of the hidden cost); a 25 bps cap would have saved **$10.55**.
- **Hidden cost by DEX.** Cost grouped by `pool_dex`, highest first. On the
  sample, one `byreal` swap accounts for $20.91 of cost — more than the
  $20.50 total, because fills on other DEXes beat the market on balance.
- **Best fills.** The three fills that beat the market most (best: −13.26 bps).
- **Slippage distribution.** Six buckets (beat market, 0–10, 10–25, 25–50,
  50–100, 100+ bps) with counts and a bar chart. On the sample, 9 of 10
  swaps sit at 10 bps or better; the single 50–100 bps swap is the whole
  story.
- **Size vs slippage.** Largest-volume swap vs highest-slippage swap, with a
  plain-language verdict. On the sample they are the same swap: the $4,145.00
  swap was also the worst fill (50.46 bps, $20.91) — size and slippage hit
  together.
- **Buys vs sells.** The same priced swaps split by side: volume, hidden
  cost and weighted slippage for buys and for sells (both rows always shown).
- **Filter & sort the receipt.** Filter the swap table by buys/sells and sort
  by newest, hidden cost, slippage or volume. Every row carries a price
  confidence label — Interpolated, Edge · nearest candle, or No market
  price — and the CSV export includes the same `price_confidence` column.
  Costs are coloured red, savings green.
- **Share & export.** A copyable one-paragraph share summary, plus the full
  report as JSON and every swap as CSV, generated from the rendered report.
- **Pools to watch (2026-12-06).** Priced swaps grouped by pool, worst first.
  A pool is flagged red when its weighted slippage is over 50 bps or it
  alone accounts for more than half the report's hidden cost. On the sample
  the `byreal` pool (1 swap, 50.46 bps, $20.91) is flagged on both counts.
  When no pool crosses the line, the page says so — no warning is invented.
- **Wallet compare (2026-12-06).** Load a second captured sample JSON and
  the two wallets are compared side by side (grade, swaps, volume, hidden
  cost, weighted slippage, worst fill), the better number per row
  highlighted, and a verdict naming which wallet executed better and by how
  many bps. Comparing a wallet with itself is refused plainly.
- **New visual identity.** Solid ink-navy hero with a lime accent, monospace
  tabular numbers, numbered report sections, mobile-first layout. No purple
  gradients, no glowing orbs, no robot imagery.

Grade (volume-weighted average slippage): A ≤ 10 bps, B ≤ 25, C ≤ 50,
D ≤ 100, F > 100. No grade is given when nothing could be priced.

## Live result (real data, not a demo)

Sample captured 2026-12-05 from CoinGecko, wallet
`A8A9GoxfmcjY2QAQ8tYS98SqDBF6hUFDmxAKBsLw29sL` — 10 swaps, 9 pools:

- Total volume: **$5,592.30**
- Total hidden cost: **$20.50**
- Volume-weighted slippage: **36.66 bps**
- Grade: **C** (10 of 10 swaps priced)
- Worst fill: a buy at 50.46 bps, costing $20.91

Full endpoint results: [docs/LIVE_VERIFICATION.md](docs/LIVE_VERIFICATION.md).
Raw sample: [docs/live-sample-2026-12-05.json](docs/live-sample-2026-12-05.json).

## Try it

Open the single-file preview (no server, no key, no install beyond a browser):

- `dist/sliptrace-preview.html` — bundled with the real sample above; the
  report renders immediately, and the page opens at the top (the bundled
  sample no longer scrolls the page to the report on load).

For the real live demo, deploy on Vercel — see
[docs/VERCEL_DEPLOY.md](docs/VERCEL_DEPLOY.md). On the public link, any
user can run the live pool/token check and connect a wallet; the wallet
connect shows Phantom/Solflare deep links when no wallet is installed,
and pasting a public address always works as the fallback. The logo is
`app/logo.svg` (ribbon-S in ink-navy, lime and teal; the favicon is the
same mark).

Or run the multi-file app from the repo root with any static server:

```bash
npx serve app
# or: python3 -m http.server --directory app 8000
```

To check a different wallet, capture a fresh sample server-side and load the
JSON in the app (button: "Load a captured sample JSON"):

```bash
python3 scripts/capture-sample.py --wallet <solana-wallet-address> --max-trades 10
```

Or run the SlipTrace server, which serves the app and adds a live
wallet lookup (`GET /api/report`). It needs `COINGECKO_API_KEY` in the
environment — never in the repo, never in the browser:

```bash
COINGECKO_API_KEY=... npm start        # http://localhost:8080
# or: COINGECKO_API_KEY=... PORT=3000 node scripts/server.mjs
```

Deploy notes: run `scripts/server.mjs` as a long-lived Node process on
Render / Fly / a VPS (it is not a serverless function). Set
`COINGECKO_API_KEY` in the host's secret settings. One report costs one
wallet-trades call plus one OHLCV call per distinct pool (usually under
10); the Analyst plan is 500 RPM. If CoinGecko answers 429, `/api/report`
answers 429 and the UI tells the user to wait a minute.

## Setup

Requirements: Node 20+ and Python 3. The live scripts use the registered
Muse CoinGecko connection (`custom.coingecko`); no key is stored in this repo.

```bash
npm test            # core math tests (22)
npm run build:preview
node scripts/verify-sample.mjs   # core math on the real captured sample
node scripts/verify-live-keyless.mjs   # live keyless pool check, no key
```

`.env.example` documents that no key is committed. If you run the live
scripts outside Muse against `pro-api.coingecko.com` directly, set
`COINGECKO_API_KEY` in a local `.env` (never commit it).

## How CoinGecko API is used

CoinGecko data drives the whole product — without it there is no report:

- **Wallet trades** (`/onchain/networks/solana/wallets/{address}/trades`):
  each swap's time, side (buy/sell), pool, fill prices (`price_from_in_usd` /
  `price_to_in_usd`), and executed volume in USD.
- **Pool trades** (`/onchain/networks/solana/pools/{pool}/trades`): same trade
  shape per pool; used for verification and as the documented fallback if a
  wallet has no trades endpoint coverage.
- **Pool OHLCV** (`/onchain/networks/solana/pools/{pool}/ohlcv/minute` and
  `/hour`): the market price at each swap's time. Minute candles are the
  default; hour is verified and available for longer windows.

All four endpoints were verified live at HTTP 200 on 2026-12-05 — see
[docs/LIVE_VERIFICATION.md](docs/LIVE_VERIFICATION.md). Market data shown in
the app is attributed to CoinGecko wherever it appears.

## How Solana is used

- The user supplies (or connects) a real Solana wallet address; the report
  is about that wallet's real onchain swaps.
- Every trade links to its transaction on the public Solana explorer
  (Solscan).
- Wallet connect is address-only via injected Phantom/Solflare: it reads the
  public key and never requests a signature, a transaction, or any funds.
  The app works without connecting at all. When no wallet is installed,
  Connect shows Phantom/Solflare deep links (only on a public HTTPS link,
  because a wallet app cannot open a file preview) and pasting a public
  address always works as the fallback. SlipTrace never asks for a seed
  phrase or private key.
- No Solana transactions are created, signed, or broadcast by SlipTrace —
  mainnet or devnet. This is deliberate: an execution report must not move
  money.

## Methodology

- **Fill price:** buy = price of the token received (`price_to_in_usd`);
  sell = price of the token sold (`price_from_in_usd`).
- **Market price:** the pool's minute-candle close, linearly interpolated to
  the swap's timestamp. A swap outside the candle range uses the nearest
  candle and is flagged as lower-confidence.
- **Slippage (bps):** buy `(fill − market) / market × 10000`; sell
  `(market − fill) / market × 10000`. Positive is always a cost to the trader;
  negative means the fill beat the market ("saved").
- **Hidden cost:** volume × slippage, summed over priced swaps only.

## Honest limitations

- Minute candles approximate the market: prices can move inside a minute,
  and interpolation is not the exact price at the swap's second.
- Swaps with no OHLCV for their pool are reported as unpriced and excluded
  from totals — never guessed.
- CoinGecko trade pages are bounded (100 wallet trades / 300 pool trades per
  call); a report covers the sampled window only, not a wallet's full history.
- The keyless live check covers pools and token top-pools only: there is no
  keyless wallet-trades endpoint, so a whole wallet's live trades need the
  server (`scripts/server.mjs`) and its CoinGecko key.
- The keyless pool detail has no DEX id, so live pool/token reports group
  DEX as "unknown" — the cost math is unaffected, only the DEX label.
- The bundled sample is one wallet's 10 most recent swaps from 2026-12-05;
  it is labelled with its capture time and wallet in the UI.
- This is an execution report, not trading advice, and it never predicts
  prices or expected returns.

## Hackathon rules checklist

- [x] Built during the hackathon (Dec 5–6, 2026)
- [x] One project, one track: Trading & Financial Markets
- [x] CoinGecko API data is core — it supplies every trade and every market price
- [x] Solana used meaningfully: real wallet trade history, explorer-linked transactions, address-only wallet connect
- [x] Numbers are right: deterministic core math, 22 unit tests, verified against a real captured sample and a live keyless pool check
- [x] Risk/limits visible: methodology and limitations stated in the UI and README
- [x] CoinGecko attribution wherever its data is shown
- [x] No API keys committed (`.env.example` only; live reads use the registered connector)
- [x] No fabricated results: every number in the sample traces to a CoinGecko response
- [ ] Public GitHub repo — not yet published (do not publish without instruction)
- [ ] Live demo URL — not yet deployed (preview is local only)
- [ ] Demo video (≤ 3 min) — not yet recorded

## Project structure

```text
sliptrace/
├── README.md
├── .env.example
├── package.json
├── vercel.json           # / -> app/index.html; /api/* -> serverless functions
├── api/
│   ├── report.js         # serverless wallet lookup (COINGECKO_API_KEY env only)
│   └── health.js         # /api/health probe
├── app/                  # static UI (index.html, main.js, styles.css, logo.svg)
├── dist/                 # single-file preview with the real sample embedded
├── docs/
│   ├── LIVE_VERIFICATION.md
│   ├── VERCEL_DEPLOY.md
│   ├── HACKATHON_RULES.md
│   ├── sliptrace-logo.svg
│   └── live-sample-2026-12-05.json
├── packages/core/        # deterministic fill/slippage math + tests
│   ├── src/index.js
│   └── test/             # core.test.js, live.test.js, ui.test.js
└── scripts/
    ├── coingecko_live.py     # live CoinGecko reads (server-side, connector key)
    ├── capture-sample.py     # capture a real wallet sample to JSON
    ├── verify-sample.mjs     # run core math on the captured sample
    ├── verify-live-keyless.mjs  # live keyless pool check, no key
    ├── verify-scroll.mjs     # jsdom harness: page opens at top, no scroll on load
    ├── server.mjs            # static app + /api/report wallet lookup
    └── build-preview.mjs     # build dist/sliptrace-preview.html
```

## License

MIT
