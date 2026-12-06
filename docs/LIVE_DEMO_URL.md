# SlipTrace — temporary public live demo link

> **Temporary link — expires 60 minutes after the tunnel started.**
> The permanent link is still Vercel (see `docs/VERCEL_DEPLOY.md`).
> This page exists so RR can test the live site TODAY from his phone
> before Vercel is set up.

## The link

- **https://xpjzy-2606-54c1-1-230--3d5-6a.run.pinggy-free.link**
- Mirror: https://fnmgz-2606-54c1-1-230--3d5-6a.free.pinggy.net
- Started: 2026-12-06 ~06:14 UTC (12:14 Asia/Dhaka) — unauthenticated
  Pinggy free tunnel, expires after 60 minutes. If it is dead, restart
  it (see "How this runs" below) and update this file.

## What RR should tap on it

1. **Paste his wallet** (`4SXbTzULofyCnTwxpeojerSrwAF…` — the full
   address, not the truncated one from the screenshot) into the wallet
   box and tap **"Check my wallet"**. The page is served by the
   SlipTrace server, so this runs a real live wallet report via the
   CoinGecko Analyst API (through the registered connection — no key
   is in the browser, the URL, or this file).
2. **"Try a live pool (BONK)"** — one tap, live pool report from
   GeckoTerminal, no key, no server.
3. The market ticker at the top (SOL / BTC / ETH / BONK) refreshes
   every 60 seconds from live CoinGecko prices.

## Verified live (curl, 2026-12-06 ~06:15 UTC)

- `GET /` → HTTP 200, 21,805 bytes, SlipTrace app HTML (with the new
  "Check my wallet" button).
- `GET /api/health` → HTTP 200 `{"ok":true,"server":"sliptrace"}`.
- `GET /api/report?wallet=A8A9GoxfmcjY2QAQ8tYS98SqDBF6hUFDmxAKBsLw29sL&max_trades=10`
  → HTTP 200 in ~11s, 10 live trades, 10 pools with candles, window
  2026-12-06T06:18:02Z → 2026-12-06T06:18:16Z (fresh — not the
  Dec 5 bundled sample). This proves the server + CoinGecko path
  works end to end.
- Ticker path (what the browser calls): CoinGecko simple price live —
  SOL $58.67 (+1.57%), BTC $43,927 (−1.86%), ETH $1,389.19 (−1.30%),
  BONK $0.00000175 (−1.73%).
- BONK pool live path: GeckoTerminal pool trades HTTP 200 (300
  trades, newest 2026-12-06T06:17:02Z), minute OHLCV HTTP 200.

## How this runs (so it can be restarted)

- SlipTrace server: `node scripts/server.mjs` on `localhost:8080`
  (nohup, log `.server.log`, gitignored). It has NO
  `COINGECKO_API_KEY` in its environment; `/api/report` builds the
  sample through `scripts/capture-sample.py`, which reads CoinGecko
  via the registered `custom.coingecko` connection. The key value is
  never read, printed, or stored anywhere.
- Tunnel: Pinggy free (`ssh -p 443 -R0:localhost:8080 a.pinggy.io`,
  nohup, log `.tunnel.log`, gitignored). SSH reaches Pinggy through
  the VM's HTTP egress proxy via a small ProxyCommand script
  (`/tmp/proxy_ssh.py`, reads the proxy URL from the environment at
  runtime, prints nothing, saves nothing).
- Why not Cloudflare quick tunnel (the original plan): `cloudflared`
  is installed (v2026.12.0) but Cloudflare's quick-tunnel API
  (`api.trycloudflare.com/tunnel`) answers HTTP 403 from this VM's
  shared egress — tried 3 times, same failure. `localhost.run` SSH
  is reset by the egress proxy, and `localtunnel.me` never answers.
  Pinggy was the service that worked.
- To restart after expiry: start the server (if it stopped), then
  re-run the same ssh command, read the new URL from `.tunnel.log`,
  and update this file.

## Honest limits

- The Pinggy URL dies after 60 minutes (free, unauthenticated) and
  the address changes on every restart. Vercel is the permanent link.
- The file preview (`dist/sliptrace-preview.html` opened in an app)
  still blocks live calls — that is a property of the preview, not
  of the site. On this public link the live calls work.
- RR's own wallet (`4SXb…`) could not be pre-tested from here: the
  screenshots only show the address truncated, so the full address
  was never available to this VM. He must paste the full address on
  the live link.
