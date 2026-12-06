// SlipTrace serverless wallet lookup for Vercel.
//
//   GET /api/report?wallet=<address>&max_trades=N
//     -> a SlipTrace sample JSON for that wallet, built from the
//        CoinGecko Pro API (same logic as scripts/server.mjs).
//
// The CoinGecko key comes ONLY from the COINGECKO_API_KEY environment
// variable, set in the Vercel dashboard (Project Settings -> Environment
// Variables). It is never logged, never sent to the browser, and never
// committed. Without it, /api/report answers 503; the keyless pool/token
// live check in the browser still works.
const ADDR_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const CG_BASE = "https://pro-api.coingecko.com/api/v3";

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

export default async function handler(req, res) {
  try {
    const url = new URL(req.url, "http://localhost");
    const wallet = url.searchParams.get("wallet") || "";
    const maxTrades = Math.max(
      1,
      Math.min(50, Number(url.searchParams.get("max_trades") || 10) || 10),
    );
    if (!ADDR_RE.test(wallet)) {
      res.status(400).json({ error: "wallet must be a Solana base58 address" });
      return;
    }
    const sample = await buildWalletSample(wallet, maxTrades);
    res.status(200).json(sample);
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message });
  }
}
