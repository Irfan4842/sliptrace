// SlipTrace server: serves the static app AND a wallet-level live lookup.
//
//   GET /                    -> app/index.html
//   GET /app/*, /packages/core/src/* -> static files (the app's imports)
//   GET /api/health         -> { ok: true }
//   GET /api/report?wallet=<address>&max_trades=N
//                            -> a SlipTrace sample JSON for that wallet,
//                               built from the CoinGecko Pro API.
//
// The CoinGecko key comes ONLY from the COINGECKO_API_KEY environment
// variable. It is never sent to the browser, never logged, and never
// committed. When the variable is NOT set (e.g. the temporary demo
// tunnel in this VM), /api/report instead shells out to
// scripts/capture-sample.py, which reads CoinGecko through the
// registered custom.coingecko connection (dynamic-credential surrogate)
// — the key value is never read, printed, or stored anywhere by this
// server. The keyless pool/token live check in the browser still works.
//
// Usage:
//   COINGECKO_API_KEY=... node scripts/server.mjs        # port 8080
//   COINGECKO_API_KEY=... PORT=3000 node scripts/server.mjs
//
// Deploy notes (Vercel / Render / Fly): run this file as a long-lived
// Node process (it is not a serverless function). Set COINGECKO_API_KEY
// in the host's secret/environment settings, never in the repo. The
// Analyst plan is 500 RPM; the server makes 1 wallet-trades call plus
// one OHLCV call per distinct pool (usually < 10), so one report costs
// a handful of calls. If CoinGecko answers 429, /api/report answers
// 429 too and the UI tells the user to wait a minute.

import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { readFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { resolve, normalize, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PORT = Number(process.env.PORT || 8080);
const ADDR_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const CG_BASE = "https://pro-api.coingecko.com/api/v3";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "content-type": type });
  res.end(body);
}

function sendJson(res, status, obj) {
  send(res, status, JSON.stringify(obj), "application/json; charset=utf-8");
}

async function cgFetch(path) {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) {
    const error = new Error("COINGECKO_API_KEY is not set on the server");
    error.status = 503;
    throw error;
  }
  const response = await fetch(`${CG_BASE}${path}`, {
    headers: { Accept: "application/json", "x-cg-pro-api-key": key },
    redirect: "manual",
  });
  if (response.status === 429) {
    const error = new Error("CoinGecko rate limit (429)");
    error.status = 429;
    throw error;
  }
  if (!response.ok) {
    const error = new Error(`CoinGecko returned HTTP ${response.status}`);
    error.status = 502;
    throw error;
  }
  return response.json();
}

async function buildWalletSample(wallet, maxTrades) {
  const tradesPayload = await cgFetch(
    `/onchain/networks/solana/wallets/${encodeURIComponent(wallet)}/trades?limit=100`,
  );
  const all = Array.isArray(tradesPayload.data) ? tradesPayload.data : [];
  const trades = all
    .slice(0, maxTrades)
    .map((item) => item?.attributes || {})
    .filter((t) => t.block_timestamp && t.kind);
  if (trades.length === 0) {
    const error = new Error("No trades returned for this wallet");
    error.status = 404;
    throw error;
  }
  const pools = [...new Set(trades.map((t) => t.pool_address).filter(Boolean))];
  const candlesByPool = {};
  for (const pool of pools) {
    try {
      const payload = await cgFetch(
        `/onchain/networks/solana/pools/${encodeURIComponent(pool)}/ohlcv/minute?aggregate=1&limit=1000&currency=usd`,
      );
      const candles = payload?.data?.attributes?.ohlcv_list || [];
      const times = trades
        .filter((t) => t.pool_address === pool && t.block_timestamp)
        .map((t) => Date.parse(t.block_timestamp) / 1000);
      if (times.length === 0 || candles.length === 0) continue;
      const start = Math.min(...times) - 2 * 3600;
      const end = Math.max(...times) + 60;
      const kept = candles
        .filter((c) => c[0] >= start && c[0] <= end)
        .sort((a, b) => a[0] - b[0]);
      if (kept.length > 0) candlesByPool[pool] = kept;
    } catch {
      // One pool's OHLCV failing must not kill the whole report: its
      // trades are reported unpriced, never guessed.
    }
  }
  return {
    captured_at_utc: new Date().toISOString(),
    fetched_at_utc: new Date().toISOString(),
    source: "CoinGecko Onchain API (pro-api.coingecko.com), via SlipTrace server",
    wallet,
    wallet_trades_examined: all.length,
    trades,
    ohlcv_minute_by_pool: candlesByPool,
    candle_note: "Each candle is [timestampSeconds, open, high, low, close, volumeUsd] in USD.",
    trade_note: "Each trade is the verbatim attributes object from the wallet-trades endpoint.",
  };
}

// No env key? Build the sample through the registered CoinGecko
// connection instead: scripts/capture-sample.py calls pro-api with the
// dynamic-credential surrogate, so the key value never passes through
// this process at all. The helper writes one temp JSON file (deleted
// afterwards) and prints only a bounded summary to stdout. execFile
// with an argv array — no shell, no string interpolation — so a wallet
// address can never inject a command.
function runHelper(wallet, maxTrades) {
  const out = join(tmpdir(), `sliptrace-sample-${randomUUID()}.json`);
  const helper = resolve(root, "scripts/capture-sample.py");
  return new Promise((resolvePromise, reject) => {
    execFile(
      "python3",
      [helper, "--wallet", wallet, "--max-trades", String(maxTrades), "--out", out],
      { timeout: 120000, maxBuffer: 1024 * 1024 },
      async (error, stdout, stderr) => {
        if (error) {
          const detail = (stderr || error.message || "").split("\n")[0].slice(0, 200);
          await unlink(out).catch(() => {});
          const failure = new Error(`Live wallet lookup failed on the server${detail ? `: ${detail}` : ""}`);
          failure.status = 502;
          reject(failure);
          return;
        }
        try {
          const sample = JSON.parse(await readFile(out, "utf8"));
          await unlink(out).catch(() => {});
          resolvePromise(sample);
        } catch (parseError) {
          await unlink(out).catch(() => {});
          const failure = new Error("Live wallet lookup failed on the server: unreadable sample");
          failure.status = 502;
          reject(failure);
        }
      },
    );
  });
}

async function serveStatic(req, res) {
  const url = new URL(req.url, "http://localhost");
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === "/") pathname = "/app/index.html";
  const allowed =
    pathname.startsWith("/app/") || pathname.startsWith("/packages/core/src/");
  if (!allowed) {
    sendJson(res, 404, { error: "not found" });
    return;
  }
  const file = normalize(resolve(root, `.${pathname}`));
  if (!file.startsWith(root) || file.includes("/.git/") || file.includes("/node_modules/")) {
    sendJson(res, 403, { error: "forbidden" });
    return;
  }
  try {
    const body = await readFile(file);
    send(res, 200, body, MIME[extname(file)] || "application/octet-stream");
  } catch {
    sendJson(res, 404, { error: "not found" });
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/api/health") {
      sendJson(res, 200, { ok: true, server: "sliptrace" });
      return;
    }
    if (url.pathname === "/api/report") {
      const wallet = url.searchParams.get("wallet") || "";
      const maxTrades = Math.max(
        1,
        Math.min(50, Number(url.searchParams.get("max_trades") || 10) || 10),
      );
      if (!ADDR_RE.test(wallet)) {
        sendJson(res, 400, { error: "wallet must be a Solana base58 address" });
        return;
      }
      // Env key set: direct Pro API calls. Otherwise: the registered
      // CoinGecko connection via capture-sample.py (no key value anywhere).
      const sample = process.env.COINGECKO_API_KEY
        ? await buildWalletSample(wallet, maxTrades)
        : await runHelper(wallet, maxTrades);
      sendJson(res, 200, sample);
      return;
    }
    await serveStatic(req, res);
  } catch (error) {
    sendJson(res, error.status || 500, { error: error.message });
  }
});

server.listen(PORT, () => {
  console.log(`SlipTrace server on http://localhost:${PORT}`);
  console.log(
    process.env.COINGECKO_API_KEY
      ? "CoinGecko key: set (never logged)"
      : "CoinGecko key: NOT SET — /api/report uses capture-sample.py via the registered CoinGecko connection",
  );
});
