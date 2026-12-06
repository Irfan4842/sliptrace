# SlipTrace live verification

Verified 2026-12-05 (UTC) with the registered CoinGecko Analyst connection
(`custom.coingecko`, pro-api.coingecko.com). The API key is never printed,
committed, or exposed; all reads go through the surrogate header.

## Endpoints

All four endpoints returned **HTTP 200**.

| Endpoint | Result |
|---|---|
| `GET /onchain/networks/solana/wallets/{address}/trades` | 100 trades returned for wallet `A8A9GoxfmcjY2QAQ8tYS98SqDBF6hUFDmxAKBsLw29sL`. Trade attributes include `block_timestamp`, `kind` (buy/sell), `pool_address`, `pool_dex`, `tx_hash`, `tx_from_address`, `from_token_amount`, `to_token_amount`, `price_from_in_usd`, `price_to_in_usd`, `volume_in_usd`. |
| `GET /onchain/networks/solana/pools/{pool}/trades` | 300 trades returned for BONK/USDC pool `31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777`. Same trade fields as wallet trades (no `pool_address`/`pool_dex`, since the pool is the path). |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/minute` | Candles returned as `data.attributes.ohlcv_list`, each `[timestampSeconds, open, high, low, close, volumeUsd]` in USD. `limit=5` honoured (5 candles). |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour` | Same shape as minute. `limit=5` honoured (5 candles). |

## Notes and limits observed

- The `limit` query parameter on the **trades** endpoints did not reduce the
  page: wallet trades returned 100 rows and pool trades 300 rows even with
  `limit=5`. Treat those as the effective page sizes; SlipTrace samples from
  the returned page and says so in the UI/README.
- OHLCV candles are returned newest-first; SlipTrace sorts them ascending
  before interpolating.
- OHLCV `limit` is honoured (5 returned for `limit=5`); up to 1000 requested
  for the sample capture.
- No `base_token_liquidity_usd` / `quote_token_liquidity_usd` fields are
  needed for this product and none were assumed.

## Real sample (the fallback was NOT needed)

Wallet trades worked for the test wallet, so no pool-trade fallback was
used. The bundled sample (`docs/live-sample-2026-12-05.json`) is real data
captured 2026-12-05T20:52:56Z:

- Wallet: `A8A9GoxfmcjY2QAQ8tYS98SqDBF6hUFDmxAKBsLw29sL`
- 10 most recent trades, across 9 pools, 2026-12-05T20:51:12Z to 20:52:36Z
- Minute OHLCV per pool covering each trade (26–121 candles per pool)
- Core math on this sample (`node scripts/verify-sample.mjs`):
  10/10 priced, total volume **$5,592.30**, total hidden cost **$20.50**,
  volume-weighted slippage **36.66 bps**, grade **C**. Worst fill: a buy at
  50.46 bps slippage costing $20.91.

## How to re-verify

```bash
python3 scripts/coingecko_live.py wallet-trades --address A8A9GoxfmcjY2QAQ8tYS98SqDBF6hUFDmxAKBsLw29sL --limit 5
python3 scripts/coingecko_live.py pool-trades --address 31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777 --limit 5
python3 scripts/coingecko_live.py pool-ohlcv --address 31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777 --timeframe minute --limit 5
python3 scripts/coingecko_live.py pool-ohlcv --address 31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777 --timeframe hour --limit 5
python3 scripts/capture-sample.py --wallet A8A9GoxfmcjY2QAQ8tYS98SqDBF6hUFDmxAKBsLw29sL --max-trades 10
node scripts/verify-sample.mjs
node scripts/verify-live-keyless.mjs
```

## Keyless live check (2026-12-05 21:20 UTC, no key)

Verified with `node scripts/verify-live-keyless.mjs` against
`api.geckoterminal.com/api/v2` (CORS `access-control-allow-origin: *`,
confirmed with an `Origin` header). Pool trades and minute OHLCV work
keyless; the trade shape matches the Pro endpoint (same `block_timestamp`,
`kind`, `tx_hash`, prices, `volume_in_usd`), except the pool trades carry
no `pool_address`/`pool_dex` in their attributes — the pool is the URL
path, so SlipTrace supplies it. The pool detail endpoint also carries no
DEX id, so live pool/token reports group DEX as "unknown".

Live result, BONK/USDC pool `31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777`,
10 most recent trades (21:19:13–21:20:14Z), 120 minute candles:

- 300 pool trades returned, 0 anomalous excluded
- 10/10 priced, total volume **$1,468.09**, total hidden cost **$0.05**,
  volume-weighted slippage **0.31 bps**, grade **A**
- Worst fill: a buy at 0.67 bps costing $0.01 (a very liquid pool in a
  one-minute window — all 10 trades landed within ~1 minute, so the
  slippages are near-identical; that is the real data, not a bug)

Token route: the keyless token-trades endpoint answers **401
Unauthorized**, so token mints are resolved to their top pools instead.
BONK mint `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` returned 3 top
pools via `?include=top_pools` (5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9,
31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777,
5Dp922oSaj9rdLHTxZzq1B7QV7KmwY7U7K1JNCRhc45J).

## Server (scripts/server.mjs) — checked 2026-12-05 ~21:21 UTC

Started locally with no key: `/api/health` → `{"ok":true}`, `/` and
`/app/main.js` and `/packages/core/src/index.js` → 200, `/api/report`
without a key → 503 with a plain message, bad wallet → 400,
`/scripts/server.mjs` → 404 (server files are not served). The keyed
`/api/report` path itself was not run end-to-end here (the key is never
passed through a shell); its fetch/OHLCV logic mirrors
`scripts/capture-sample.py`, which was verified live above.

## A-to-Z fix pass (2026-12-06 ~03:55 UTC)

- **Scroll bug — root cause found:** `renderReport()` called
  `els.reportCard.scrollIntoView()` on every render, including the
  auto-load of the bundled sample, so the page always opened scrolled
  to the middle (the report card). Fixed: `renderReport(sample,
  { scroll })` — auto-load passes `{ scroll: false }`, explicit button
  clicks keep scrolling; `history.scrollRestoration = "manual"` plus
  `scrollTo(0, 0)` on load.
- **Scroll verification (jsdom harness, `node scripts/verify-scroll.mjs`):**
  on load, `scrollIntoView` was called **0 times** and `scrollTo(0, 0)`
  was called; bundled sample still renders (grade C); header logo,
  favicon, Try-live-pool button and wallet deep-link box all present.
  Note: the Meta Chromium in this VM refuses to start ("Hatch WebGL
  domain policy is required"), so there was **no real 390px browser
  render** here — mobile was checked statically only (no fixed width
  >= 1000px, tables inside `overflow-x: auto`, `overflow-x: hidden`
  on html/body). Re-check on a real phone after the Vercel deploy.
- **Logo:** `app/logo.svg` + `docs/sliptrace-logo.svg` — interlocking
  folded-ribbon "S" in SlipTrace's own ink-navy + lime + teal (not the
  reference image's orange/dark "R"; the reference file was not
  modified). Header, loading screen and favicon (inline SVG data URI)
  all use it.
- **Live for any user:** "Try a live pool (BONK)" one-tap button fills
  pool `31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777` and runs the
  keyless live check; a status line says what works where (public
  link = live works; file preview = viewer may block it). Fallback
  host (CoinGecko keyless onchain) kept.
- **Wallet connect for any user:** no injected wallet no longer just
  fails — the UI shows steps + "Open in Phantom" / "Open in Solflare"
  deep links, enabled only on a public HTTPS URL (a wallet app cannot
  open a file/local preview); paste-address always works. UI states
  SlipTrace never asks for a seed phrase or private key.
- **Vercel-ready:** `vercel.json` (`/` -> `app/index.html`),
  `api/report.js` + `api/health.js` serverless functions (key from
  `COINGECKO_API_KEY` env only), `docs/VERCEL_DEPLOY.md` with the exact
  dashboard steps. Not deployed from here — no Vercel login was done.
- **Tests:** `npm test` — **29 passed, 0 failed** (22 existing +
  7 new UI regression tests in `packages/core/test/ui.test.js`).
- **Design reference:** arcxp.xyz opened 2026-12-06 — lessons taken
  only: clean hero, one clear CTA, wallet-first flow, trust line.
  No content or brand copied.

## 2026-12-06 — Wallet compare + worst-pool warning (local, no deploy)

- `npm test`: **37 passed, 0 failed** (29 existing + 7 new in
  `packages/core/test/compare.test.js` + 1 new UI regression test).
- Bundled sample totals unchanged: 10 swaps, $5,592.30 volume, $20.50
  hidden cost, 36.66 bps, grade C.
- Worst-pool warning on the bundled sample: the `byreal` pool
  (`23XoPQqG…`, 1 swap) — 50.46 bps weighted slippage, $20.91 hidden
  cost — is flagged on BOTH counts (over the 50 bps line, and 102% of
  the report total). All other 8 pools are unflagged. Verified in the
  built preview's DOM: "1 pool crossed the warning line in this report"
  and the byreal warning line render.
- Wallet compare: verified by tests only (synthetic reports) — a
  100 bps wallet beats a 1000 bps wallet by 900.00 bps; equal slippage
  is a tie; an unpriced wallet gets no winner; same-wallet comparison
  is refused. The preview's compare section shows the instruction and
  no fake comparison until a second sample file is loaded.
- Scroll still clean: `node scripts/verify-scroll.mjs` PASS (0
  scrollIntoView calls on load, grade C renders).
- Not done here: no deploy, no live wallet fetch from the browser,
  no push to GitHub.

## 2026-12-06 — three new features (commit 21ec032)
- Execution receipt card (section 13), best time to trade (section 11),
  pool health score (section 10). Tests 47/47 pass; scroll check PASS
  (0 scrollIntoView on load, grade C). Bundled sample totals unchanged:
  10 swaps, $5,592.30, $20.50, 36.66 bps, grade C.
- Best hour on the bundled sample: single-hour — all 10 swaps around
  20:00 UTC, so no time pattern is claimed.
- Pool health on the bundled sample: byreal 49.5 Risky (50.46 bps);
  all other pools 96.6-100 Healthy. Formula in the UI:
  score = 100 − slippage bps (capped 90) − 5 × unpriced swaps.

## 2026-12-06 — mobile + empty wallet input + dial labels
- Real 390px render (new `scripts/verify-mobile.mjs`, playwright-core +
  the VM's cached Chromium, `npm run verify:mobile`): PASS. Before the
  fix the render showed body scrollWidth 505 at a 390 viewport, the
  report meta's full wallet address clipped off the panel edge
  (meta scrollWidth 433 vs clientWidth 324), and the DEX/distribution
  bar rows squeezed the bar to ~40px with labels wrapping onto 3-4
  lines. After the fix: docScrollWidth = bodyScrollWidth = innerWidth
  = 390, scrollY 0, zero elements wider than the viewport outside
  tables, meta 324 = 324, full-page screenshot 390 wide.
- Wallet input now starts EMPTY (placeholder only). The bundled demo
  still loads, but its address is shown only truncated in a note:
  "Demo sample loaded (wallet A8A9…29sL, captured 2026-12-05) — paste
  your own wallet above to check yours." The report meta, receipt and
  status lines also use the truncated form. The only remaining
  walletInput assignment is the user's own connected wallet.
- Dial now explains itself: heading "Execution grade", grade letter
  plus meaning ("C — Noticeable cost, not extreme"), "36.66 bps
  weighted slippage", and an A–F legend (A ≤10, B ≤25, C ≤50, D ≤100,
  F >100 bps). New core `gradeMeaning()` with tests.
- Other mobile fixes found by the render: bar rows stack (label +
  value on line one, bar full-width below) under 720px; cap preset
  buttons are now 44px tap targets; long text (meta, code) wraps with
  overflow-wrap: anywhere; tables keep horizontal scroll inside
  .table-wrap.
- Tests 52/52 pass (was 47; +2 grade-meaning, +3 UI). Scroll check
  PASS. Bundled sample totals unchanged: 10 swaps, $5,592.30, $20.50,
  36.66 bps, grade C. All 5 unique features still present.
- Not done here: no deploy, no live wallet fetch from the browser,
  no push to GitHub.

## Clean-website redesign (2026-12-06, applied from docs/REDESIGN_PLAN.md)

- Sticky topbar with the ribbon-S logo + "Live check" / "How it works"
  links; brand link returns to the top. Compact one-line hero
  ("Every swap has a price. Find yours.") with the dial untouched
  (title, meaning, A–F legend).
- The 15 stacked report sections are now 4 collapsible `<details>`
  groups (Summary open by default; Fills / Pools / Compare & share
  closed) plus Methodology as a closed 5th group. No element id was
  renamed, removed, or duplicated; `app/main.js` is unchanged except
  the one allowed addition: tapping the topbar "How it works" link
  opens the closed Methodology details.
- Tool panels trimmed to one line each; the capture-sample.py command
  moved into the How-it-works details. Wallet/live inputs still start
  empty.
- Verification: `npm test` 56/56 pass (was 52; +4 new clean-website UI
  tests). `node scripts/verify-scroll.mjs` PASS (0 scrollIntoView on
  load, scrollTo(0,0), grade C). `npm run verify:mobile` PASS on a
  real 390px render (scrollY 0, no overflow, empty inputs, dial
  explained). New `scripts/verify-tapthrough.mjs`: every group opens
  on tap, cap slider recomputes ($16.77 saved at 10 bps), side filter
  narrows to 4 buy rows, copy receipt works, totals unchanged.
  Bundled sample totals unchanged: 10 swaps, $5,592.30, $20.50,
  36.66 bps, grade C. All features still reachable and working.
- One plan deviation, fixed in the test: the plan's group test asserted
  the open `<details>` tag itself matched /Summary/, but the tag
  contains no summary text — the test now checks the `<summary>` that
  follows the open tag.
- Not done here: no deploy, no data invented, no features deleted,
  no push to GitHub.

## 2026-12-06 — Compact Summary, short notes, short dates (parent's own 390px render review)
- Root cause of the still-document feel, from the parent's real render:
  the open Summary group itself was a wall (verdict + 4 stacked stat
  cards + full cap simulator + size section), plus long explanatory
  paragraphs and a raw ISO timestamp in the report meta.
- Fix: Summary now holds ONLY the verdict line and the stats grid, in a
  strict 2-column mobile grid (2x2 + 1) — 458px tall on an 844px screen.
  Cap simulator + size section moved into their own closed group
  ("What if you capped slippage? — cap simulator & size vs slippage"),
  still fully working. All other closed groups untouched.
- Every testing-panel note trimmed to one short line (max 140 chars,
  enforced by a test); the removed detail moved into the closed
  How-it-works group ("Live check, in short": token top-5-pools reason,
  wallet-app deep links, server-held key, no-score pools).
- Timestamps are short everywhere now: "5 Dec 2026, 20:52 UTC" in the
  report meta, receipt window and demo note; "5 Dec 20:51" in trade
  tables. New core formatters fmtShortDate/fmtShortTime/fmtShortDay
  (dates.test.js). No raw ISO with milliseconds is rendered anywhere.
- Verification: `npm test` 63/63 pass (was 56; +4 date tests, +3 compact
  Summary/note-length/stats-grid UI tests). `node
  scripts/verify-scroll.mjs` PASS (0 scrollIntoView, grade C, input
  empty, dial explained, demo note "captured 5 Dec 2026").
  `npm run verify:mobile` PASS on a real 390px render (scrollY 0,
  docScrollWidth 390, no overflow, Summary 458px, stats 2 columns, no
  raw ISO in meta). `npm run verify:tapthrough` all pass: new "What
  if" group opens on tap, cap slider recomputes ($16.77 saved at
  10 bps → $0.19 at 50 bps), side filter narrows to 4 buy rows, totals
  unchanged. Full-page 390px screenshot inspected by eye: topbar,
  compact hero, short notes, compact Summary, all other groups
  collapsed to one-line summaries — reads as a tool, not a document.
  Bundled sample totals unchanged: 10 swaps, $5,592.30, $20.50,
  36.66 bps, grade C. No deploy, no data invented, no features deleted.
