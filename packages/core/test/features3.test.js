// Tests for the three new features: execution receipt (buildReceiptText),
// best time to trade (hourlyBreakdown / bestHourSummary) and pool health
// scores (poolHealthScores / poolHealthBand). Uses the real bundled sample
// for the receipt/health checks on real data and small synthetic trades
// for the hour math, so no data is invented about a real wallet.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  bestHourSummary,
  buildReceiptText,
  buildReport,
  hourlyBreakdown,
  poolHealthBand,
  poolHealthScores,
} from "../src/index.js";

const root = resolve(fileURLToPath(new URL("../../..", import.meta.url)));
const sample = JSON.parse(readFileSync(resolve(root, "docs/live-sample-2026-12-05.json"), "utf8"));
const sampleReport = buildReport({
  wallet: sample.wallet,
  trades: sample.trades,
  candlesByPool: sample.ohlcv_minute_by_pool,
});

function trade(overrides = {}) {
  return {
    tx_hash: "tx1",
    tx_from_address: "Wallet11111111111111111111111111111111",
    pool_address: "Pool11111111111111111111111111111111",
    pool_dex: "raydium",
    kind: "buy",
    block_timestamp: "2026-12-05T20:37:51Z",
    volume_in_usd: "100",
    price_from_in_usd: "1.002",
    price_to_in_usd: "100",
    ...overrides,
  };
}

// One candle, close 100, for every pool used by a synthetic test. A trade
// outside the candle range still prices from the nearest candle (edge).
function candlesForPools(pools) {
  const out = {};
  for (const pool of pools) out[pool] = [[1796505400, 1, 1, 1, 100, 1]];
  return out;
}

const POOL_A = "Pool11111111111111111111111111111111";
const POOL_B = "Pool22222222222222222222222222222222";

test("receipt text: every line restates the real bundled report", () => {
  const text = buildReceiptText(sampleReport, `wallet ${sample.wallet}`);
  assert.match(text, /SlipTrace — Solana execution-quality report/);
  assert.match(text, new RegExp(`^wallet ${sample.wallet}$`, "m"));
  assert.match(text, /Swaps: 10 priced of 10/);
  assert.match(text, /Total volume: \$5,592\.30/);
  assert.match(text, /Total hidden cost: \$20\.50/);
  assert.match(text, /Weighted slippage: 36\.66 bps/);
  assert.match(text, /Grade: C/);
  assert.match(text, /Worst fill: 50\.46 bps \(\$20\.91\)/);
  assert.match(text, /Report window: 5 Dec 2026, 20:51 UTC to 5 Dec 2026, 20:52 UTC/);
  assert.match(text, /Data: CoinGecko API\. Not trading advice\./);
});

test("receipt text: no grade and no worst fill are shown honestly, not guessed", () => {
  const empty = buildReport({
    wallet: "Wallet11111111111111111111111111111111",
    trades: [trade({ pool_address: "NoCandlesPool111111111111111111111" })],
    candlesByPool: {},
  });
  const text = buildReceiptText(empty);
  assert.match(text, /Swaps: 0 priced of 1/);
  assert.match(text, /Grade: —/);
  assert.match(text, /Worst fill: —/);
});

test("hour grouping: best and worst hour named, line states it is report-only", () => {
  const report = buildReport({
    wallet: "Wallet11111111111111111111111111111111",
    trades: [
      // Hour 09: fill 101 vs market 100 => +100 bps (expensive).
      trade({ tx_hash: "tx09a", block_timestamp: "2026-12-05T09:15:00Z", price_to_in_usd: "101" }),
      trade({ tx_hash: "tx09b", block_timestamp: "2026-12-05T09:45:00Z", price_to_in_usd: "101" }),
      // Hour 20: fill 99 vs market 100 => -100 bps (beat the market).
      trade({ tx_hash: "tx20a", block_timestamp: "2026-12-05T20:15:00Z", price_to_in_usd: "99" }),
      trade({ tx_hash: "tx20b", block_timestamp: "2026-12-05T20:45:00Z", price_to_in_usd: "99" }),
    ],
    candlesByPool: candlesForPools([POOL_A]),
  });
  const hours = hourlyBreakdown(report.trades.filter((t) => t.status === "ok"));
  assert.equal(hours.length, 2);
  assert.equal(hours[0].hour, 9);
  assert.equal(hours[0].weightedSlippageBps, 100);
  assert.equal(hours[1].hour, 20);
  assert.equal(hours[1].weightedSlippageBps, -100);
  const summary = bestHourSummary(report.trades.filter((t) => t.status === "ok"));
  assert.equal(summary.status, "ok");
  assert.equal(summary.best.hour, 20);
  assert.equal(summary.worst.hour, 9);
  assert.match(summary.line, /cheapest around 20:00 UTC/);
  assert.match(summary.line, /most expensive around 09:00 UTC/);
  assert.match(summary.line, /only what happened in this report/);
});

test("hour summary: too small under 3 priced swaps; single hour claims no pattern", () => {
  const two = buildReport({
    wallet: "Wallet11111111111111111111111111111111",
    trades: [
      trade({ tx_hash: "t1", block_timestamp: "2026-12-05T09:15:00Z" }),
      trade({ tx_hash: "t2", block_timestamp: "2026-12-05T20:15:00Z" }),
    ],
    candlesByPool: candlesForPools([POOL_A]),
  });
  const tooSmall = bestHourSummary(two.trades.filter((t) => t.status === "ok"));
  assert.equal(tooSmall.status, "too-small");
  assert.match(tooSmall.line, /too small a sample/);

  const oneHour = buildReport({
    wallet: "Wallet11111111111111111111111111111111",
    trades: [
      trade({ tx_hash: "t1", block_timestamp: "2026-12-05T20:10:00Z" }),
      trade({ tx_hash: "t2", block_timestamp: "2026-12-05T20:20:00Z" }),
      trade({ tx_hash: "t3", block_timestamp: "2026-12-05T20:30:00Z" }),
    ],
    candlesByPool: candlesForPools([POOL_A]),
  });
  const single = bestHourSummary(oneHour.trades.filter((t) => t.status === "ok"));
  assert.equal(single.status, "single-hour");
  assert.match(single.line, /All 3 priced swaps happened around 20:00 UTC/);
  assert.match(single.line, /no time pattern can be claimed/);
});

test("hour summary on the real bundled sample: all swaps in one hour, no pattern", () => {
  const summary = sampleReport.bestHour;
  assert.equal(summary.status, "single-hour");
  assert.equal(summary.hours.length, 1);
  assert.equal(summary.hours[0].hour, 20);
  assert.equal(summary.hours[0].tradeCount, 10);
  assert.match(summary.line, /no time pattern can be claimed/);
});

test("pool health bands: 80+ Healthy, 50-79 Watch, below 50 Risky", () => {
  assert.equal(poolHealthBand(100), "Healthy");
  assert.equal(poolHealthBand(80), "Healthy");
  assert.equal(poolHealthBand(79.9), "Watch");
  assert.equal(poolHealthBand(50), "Watch");
  assert.equal(poolHealthBand(49.9), "Risky");
  assert.equal(poolHealthBand(0), "Risky");
  assert.equal(poolHealthBand(null), null);
});

test("pool health on the real bundled sample: byreal is Risky, tight pools Healthy", () => {
  const health = sampleReport.poolHealth;
  assert.equal(health.length, 9);
  const byreal = health.find((p) => p.dex === "byreal");
  assert.equal(byreal.score, 49.5);
  assert.equal(byreal.band, "Risky");
  const meteora = health.find((p) => p.poolAddress.startsWith("3F1iF879"));
  assert.equal(meteora.score, 96.6);
  assert.equal(meteora.band, "Healthy");
  const humidifi = health.find((p) => p.dex === "humidifi");
  assert.equal(humidifi.score, 100);
  assert.equal(humidifi.band, "Healthy");
  // Worst first: the Risky byreal pool is last when sorted by score desc.
  assert.equal(health[health.length - 1].poolAddress, byreal.poolAddress);
});

test("pool health formula: 1 point per bps (capped at 90) plus 5 per unpriced swap", () => {
  // buildReport can never give one pool both priced and unpriced trades
  // (candles are per pool), so the mixed case is checked by calling
  // poolHealthScores directly with a hand-built report object.
  const health = poolHealthScores({
    trades: [
      { poolAddress: POOL_A, status: "ok" },
      { poolAddress: POOL_B, status: "ok" },
      { poolAddress: POOL_B, status: "no-market-price" },
    ],
    poolBreakdown: [
      {
        poolAddress: POOL_A,
        dex: "raydium",
        tradeCount: 1,
        totalVolumeUsd: 100,
        totalHiddenCostUsd: 600,
        weightedSlippageBps: 6000,
      },
      {
        poolAddress: POOL_B,
        dex: "meteora",
        tradeCount: 1,
        totalVolumeUsd: 100,
        totalHiddenCostUsd: 5,
        weightedSlippageBps: 50,
      },
    ],
  });
  const poolA = health.find((p) => p.poolAddress === POOL_A);
  assert.equal(poolA.score, 10); // 100 - 90 (slippage deduction capped at 90).
  assert.equal(poolA.band, "Risky");
  const poolB = health.find((p) => p.poolAddress === POOL_B);
  assert.equal(poolB.score, 45); // 100 - 50 (slippage) - 5 (1 unpriced swap).
  assert.equal(poolB.band, "Risky");
  assert.equal(poolB.unpricedCount, 1);
});

test("pool health: a pool with only unpriced swaps gets no score", () => {
  const report = buildReport({
    wallet: "Wallet11111111111111111111111111111111",
    trades: [
      trade({ tx_hash: "txA", price_to_in_usd: "101" }),
      trade({ tx_hash: "txU", pool_address: POOL_B, block_timestamp: "2026-12-05T20:38:00Z" }),
    ],
    candlesByPool: candlesForPools([POOL_A]),
  });
  const unpriced = report.poolHealth.find((p) => p.poolAddress === POOL_B);
  assert.equal(unpriced.pricedCount, 0);
  assert.equal(unpriced.unpricedCount, 1);
  assert.equal(unpriced.score, null);
  assert.equal(unpriced.band, null);
  const priced = report.poolHealth.find((p) => p.poolAddress === POOL_A);
  assert.equal(priced.score, 10); // 100 bps slippage, deduction capped at 90.
  assert.equal(priced.band, "Risky");
});
