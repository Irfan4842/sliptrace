// Live-verify the keyless path end to end, from this machine:
// fetch real pool trades + minute OHLCV from GeckoTerminal (no key),
// map them with the core functions, and run the core report on them.
// Usage: node scripts/verify-live-keyless.mjs [pool] [maxTrades]
import {
  buildReport,
  candlesByPoolFromLists,
  extractOhlcvList,
  mapGeckoTerminalTrades,
  topPoolsFromTokenResponse,
} from "../packages/core/src/index.js";

const GT = "https://api.geckoterminal.com/api/v2";
const pool = process.argv[2] || "31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777";
const maxTrades = Number(process.argv[3] || 10);

async function gt(path) {
  const res = await fetch(`${GT}${path}`, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`GeckoTerminal ${path} -> HTTP ${res.status}`);
  return res.json();
}

const tradesPayload = await gt(`/networks/solana/pools/${pool}/trades`);
const all = mapGeckoTerminalTrades(tradesPayload, pool);
const usable = all.filter((t) => !t.is_anomalous);
const trades = [...usable]
  .sort((a, b) => Date.parse(b.block_timestamp) - Date.parse(a.block_timestamp))
  .slice(0, maxTrades);
const ohlcvPayload = await gt(
  `/networks/solana/pools/${pool}/ohlcv/minute?aggregate=1&limit=120`,
);
const candles = extractOhlcvList(ohlcvPayload);

// Token route check: BONK mint -> top pools (token trades are 401 keyless).
const tokenPayload = await gt(
  "/networks/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263?include=top_pools",
);
const topPools = topPoolsFromTokenResponse(tokenPayload, 5);

const report = buildReport({
  wallet: pool,
  trades,
  candlesByPool: candlesByPoolFromLists({ [pool]: candles }),
});

console.log(
  JSON.stringify(
    {
      verifiedAtUtc: new Date().toISOString(),
      source: "GeckoTerminal keyless (api.geckoterminal.com), no key",
      pool,
      poolTradesReturned: all.length,
      anomalousExcluded: all.length - usable.length,
      tradesChecked: report.tradeCount,
      pricedCount: report.pricedCount,
      unpricedCount: report.unpricedCount,
      candlesFetched: candles.length,
      totalVolumeUsd: report.totalVolumeUsd,
      totalHiddenCostUsd: report.totalHiddenCostUsd,
      weightedSlippageBps: report.weightedSlippageBps,
      grade: report.grade,
      worstFills: report.worstFills.map((t) => ({
        tx: t.txHash?.slice(0, 8),
        kind: t.kind,
        slippageBps: t.slippageBps,
        hiddenCostUsd: t.hiddenCostUsd,
      })),
      tokenTopPoolsCheck: { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", topPools },
      tradeWindow: [
        trades[trades.length - 1]?.block_timestamp,
        trades[0]?.block_timestamp,
      ],
    },
    null,
    2,
  ),
);
