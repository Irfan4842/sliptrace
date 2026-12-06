# Deploy SlipTrace on Vercel (user does these dashboard steps)

No Vercel login or deploy has been done from here — the repo is
deploy-ready and the steps below are the only ones left, all in the
Vercel dashboard.

## What is already in the repo

- `vercel.json` — serves the app: `/` rewrites to `app/index.html`,
  `/logo.svg` to `app/logo.svg`. Everything else in the repo is served
  statically at its own path (including `packages/core/src/index.js`,
  which `app/main.js` imports).
- `api/report.js` — serverless function, `GET /api/report?wallet=…`,
  the wallet-level live lookup. It uses `COINGECKO_API_KEY` from the
  environment only; the key is never logged, never sent to the browser,
  and never committed.
- `api/health.js` — `GET /api/health` → `{"ok": true}`. The browser
  probes this to decide whether to show the live-wallet box.
- No build step is needed. Framework preset: **Other**. Node version:
  Vercel's default (18+) is fine.

## Steps

1. **Push the repo to GitHub first.** The repo must be the public
   `sliptrace` repo under `Irfan4842` (create it empty on GitHub if it
   does not exist yet, then push this project to it). Vercel imports
   from GitHub.
2. Open https://vercel.com/new and click **Import** next to the
   `sliptrace` repository.
3. **Framework Preset:** choose **Other**. Leave the build command and
   output directory empty — the app is static files plus `api/` functions.
4. **Environment variable (required for live wallet lookup):**
   - Go to the project → **Settings → Environment Variables**.
   - Name: `COINGECKO_API_KEY`
   - Value: your CoinGecko Analyst API key (the one you already have —
     never paste it in chat, only in this Vercel field).
   - Tick **Production** (and Preview if you want it on preview
     deploys too), then **Save**.
   - Without this variable the site still works: the keyless live
     pool/token check runs in the browser, but `/api/report` answers
     503 and the live-wallet box tells the user the key is missing.
5. Click **Deploy**.
6. Open the URL Vercel gives you (something like
   `https://sliptrace-….vercel.app`) and check, in order:
   - The page opens at the **top** (hero + logo), not scrolled down.
   - **Try a live pool (BONK)** fills the BONK pool and returns a live
     report with the LIVE badge.
   - Paste any Solana wallet address, tap **Connect wallet**: if no
     wallet is installed it shows the Phantom/Solflare deep-link
     buttons; on the public link those buttons open the page inside
     the wallet app.
   - Paste a wallet address in the **live wallet** box and tap
     **Check live wallet** — it should return a live wallet report
     (this is the check that proves `COINGECKO_API_KEY` is set).
7. **Custom domain (optional):** Project → **Settings → Domains** →
   add your domain and follow Vercel's DNS instructions. Not required
   for the hackathon — the `vercel.app` URL is a valid live demo link.

## Redeploying after changes

Push a new commit to the GitHub repo — Vercel redeploys automatically.
To change the key later, edit the `COINGECKO_API_KEY` variable in
Settings → Environment Variables and redeploy (Deployments → ⋯ →
Redeploy).

## Cost / limits

- Vercel Hobby (free) covers this site: static files + two small
  serverless functions. One wallet report costs one wallet-trades call
  plus one OHLCV call per distinct pool (usually under 10 calls) against
  the CoinGecko Analyst plan (500 RPM). If CoinGecko answers 429,
  `/api/report` answers 429 and the UI tells the user to wait a minute.
