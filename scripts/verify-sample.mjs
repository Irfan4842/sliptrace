// Smoke-check the core math against the real captured CoinGecko sample.
// Usage: node scripts/verify-sample.mjs [path-to-sample-json]
import { readFileSync } from "node:fs";
import { buildReport } from "../packages/core/src/index.js";

const path = process.argv[2] || "docs/live-sample-2026-12-05.json";
const sample = JSON.parse(readFileSync(path, "utf8"));
const report = buildReport({
  wallet: sample.wallet,
  trades: sample.trades,
  candlesByPool: sample.ohlcv_minute_by_pool,
});
console.log(
  JSON.stringify(
    {
      wallet: report.wallet,
      capturedAtUtc: sample.captured_at_utc,
      tradeCount: report.tradeCount,
      pricedCount: report.pricedCount,
      unpricedCount: report.unpricedCount,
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
    },
    null,
    2,
  ),
);
