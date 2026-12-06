# SlipTrace — hackathon rules checklist

CoinGecko × Superteam Long Tail hackathon, **Trading & Financial Markets**
track, official idea #4: *Execution-quality report*. Build window
2026-12-01 to 2026-12-15; submission deadline **2026-12-15 23:59 UTC**.
Results 2026-12-22. Official hackathon page:
https://superteam.fun/earn/hackathon/long-tail

## Checked

- [x] Built during the hackathon (Dec 5–6, 2026)
- [x] One project, one track: Trading & Financial Markets
- [x] CoinGecko API data is core — it supplies every trade and every
      market price (wallet trades, pool trades, pool OHLCV); without it
      there is no report. See "How CoinGecko API is used" in README.md.
- [x] Solana used meaningfully: real wallet trade history, every trade
      linked to its transaction on Solscan, address-only wallet connect
      (Phantom/Solflare, plus deep links and paste-address fallback).
      No transactions are created or signed — an execution report must
      not move money.
- [x] Numbers are right: deterministic core math, 29 unit tests
      (`npm test`), verified against a real captured sample and a live
      keyless pool check — see docs/LIVE_VERIFICATION.md.
- [x] Risk/limits visible: methodology and honest limitations stated in
      the UI and README (minute-candle approximation, unpriced swaps
      excluded never guessed, bounded trade pages, not trading advice).
- [x] CoinGecko attribution wherever its data is shown (UI footer,
      methodology section, live badge, README).
- [x] No API keys committed (`.env.example` only; live reads use the
      registered connector or a host env var).
- [x] No fabricated results: every number in the sample traces to a
      CoinGecko response; the bundled sample is one wallet's 10 most
      recent swaps captured 2026-12-05, labelled with its capture time
      and wallet in the UI.
- [x] README includes setup steps, `.env.example`, "How CoinGecko API
      is used", "How Solana is used", and the live results.

## Still open (needs the user / a public deploy)

- [ ] Public GitHub repo — repo creation is the user's step; do not
      assume it exists. Check `Irfan4842/sliptrace` before pushing.
- [ ] Live demo URL — Vercel-ready (`vercel.json`, `api/report.js`,
      `api/health.js`, `docs/VERCEL_DEPLOY.md`), not yet deployed.
- [ ] Demo video (≤ 3 min) — not yet recorded or published.
- [ ] Submission on Superteam Earn — not yet submitted.

## Non-goals (deliberate)

- No price prediction, no expected returns, no financial advice.
- No mainnet/devnet transactions, no signing, no funds.
- No API key in the browser, ever.
