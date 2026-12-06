import assert from "node:assert/strict";
import test from "node:test";
import {
  SLIPPAGE_BUCKETS,
  analyzeTrade,
  breakdownByDex,
  breakdownBySide,
  buildReport,
  cappedSavings,
  costByDex,
  gradeFor,
  marketPriceAt,
  normalizeCandles,
  parseTrade,
  savingsAtTarget,
  sizeInsight,
  slippageDistribution,
  verdictFor,
} from "../src/index.js";

const T0 = Date.parse("2026-12-05T20:37:51Z");

function trade(overrides = {}) {
  return {
    tx_hash: "tx1",
    tx_from_address: "Wallet11111111111111111111111111111111",
    pool_address: "Pool11111111111111111111111111111111",
    kind: "buy",
    block_timestamp: "2026-12-05T20:37:51Z",
    volume_in_usd: "100",
    price_from_in_usd: "1.002",
    price_to_in_usd: "0.00000175",
    ...overrides,
  };
}

test("buy fill price is the to-token price, sell fill price is the from-token price", () => {
  assert.equal(parseTrade(trade()).fillPriceUsd, 0.00000175);
  assert.equal(parseTrade(trade({ kind: "sell" })).fillPriceUsd, 1.002);
});

test("market price interpolates linearly between candle closes", () => {
  const candles = normalizeCandles([
    [1000, 10, 10, 10, 10, 1],
    [1060, 20, 20, 20, 20, 1],
  ]);
  assert.equal(marketPriceAt(candles, 1000 * 1000).price, 10);
  assert.equal(marketPriceAt(candles, 1060 * 1000).price, 20);
  assert.equal(marketPriceAt(candles, 1030 * 1000).price, 15);
  assert.equal(marketPriceAt(candles, 1030 * 1000).edge, false);
});

test("market price outside the candle range uses the nearest close and flags edge", () => {
  const candles = normalizeCandles([
    [1000, 10, 10, 10, 10, 1],
    [1060, 20, 20, 20, 20, 1],
  ]);
  assert.deepEqual(marketPriceAt(candles, 900 * 1000), { price: 10, edge: true });
  assert.deepEqual(marketPriceAt(candles, 1200 * 1000), { price: 20, edge: true });
  assert.deepEqual(marketPriceAt(candles, 1000 * 1000), { price: 10, edge: false });
});

test("buy slippage is positive when the fill is above market; sell slippage mirrors it", () => {
  const candles = normalizeCandles([[1000, 1, 1, 1, 100, 1]]);
  const buy = analyzeTrade(parseTrade(trade({ price_to_in_usd: "110" })), candles);
  assert.equal(buy.marketPriceUsd, 100);
  assert.equal(buy.slippageBps, 1000);
  assert.equal(buy.hiddenCostUsd, 10); // $100 volume * 10%
  const sell = analyzeTrade(
    parseTrade(trade({ kind: "sell", price_from_in_usd: "90" })),
    candles,
  );
  assert.equal(sell.slippageBps, 1000);
  assert.equal(sell.hiddenCostUsd, 10);
});

test("a fill better than market is a negative cost (saved), not a hidden cost", () => {
  const candles = normalizeCandles([[1000, 1, 1, 1, 100, 1]]);
  const buy = analyzeTrade(parseTrade(trade({ price_to_in_usd: "95" })), candles);
  assert.equal(buy.slippageBps, -500);
  assert.equal(buy.hiddenCostUsd, -5);
});

test("a trade with no candles for its pool is unpriced, not invented", () => {
  const result = analyzeTrade(parseTrade(trade()), null);
  assert.equal(result.status, "no-market-price");
  assert.equal(result.slippageBps, null);
  assert.equal(result.hiddenCostUsd, null);
});

test("report totals, weighted slippage, worst fills and grade", () => {
  const pool = "Pool11111111111111111111111111111111";
  const candles = { [pool]: [[1796503020, 1, 1, 1, 100, 1]] };
  const report = buildReport({
    wallet: "Wallet11111111111111111111111111111111",
    trades: [
      trade({ tx_hash: "a", block_timestamp: "2026-12-05T20:37:51Z", volume_in_usd: "100", price_to_in_usd: "110" }),
      trade({ tx_hash: "b", block_timestamp: "2026-12-05T20:37:51Z", volume_in_usd: "300", price_to_in_usd: "101" }),
      trade({ tx_hash: "c", block_timestamp: "2026-12-05T20:37:51Z", volume_in_usd: "100", price_to_in_usd: "95", pool_address: "OtherPool111111111111111111111111111" }),
    ],
    candlesByPool: candles,
  });
  assert.equal(report.tradeCount, 3);
  assert.equal(report.pricedCount, 2);
  assert.equal(report.unpricedCount, 1);
  assert.equal(report.totalVolumeUsd, 400);
  assert.equal(report.totalHiddenCostUsd, 13); // 10 + 3
  assert.equal(report.weightedSlippageBps, 325);
  assert.equal(report.grade, "F");
  assert.equal(report.worstFills[0].txHash, "a");
  assert.equal(report.worstFills[1].txHash, "b");
});

test("grade thresholds and the no-priced-trades case", () => {
  assert.equal(gradeFor(10, 1), "A");
  assert.equal(gradeFor(10.01, 1), "B");
  assert.equal(gradeFor(25, 1), "B");
  assert.equal(gradeFor(50, 1), "C");
  assert.equal(gradeFor(100, 1), "D");
  assert.equal(gradeFor(100.01, 1), "F");
  assert.equal(gradeFor(-5, 1), "A");
  assert.equal(gradeFor(null, 0), null);
  assert.equal(gradeFor(5, 0), null);
});

test("slippage distribution buckets priced trades", () => {
  const priced = [
    { slippageBps: -5, hiddenCostUsd: -1 },
    { slippageBps: 5, hiddenCostUsd: 1 },
    { slippageBps: 10, hiddenCostUsd: 1 },
    { slippageBps: 30, hiddenCostUsd: 3 },
    { slippageBps: 50, hiddenCostUsd: 5 },
    { slippageBps: 80, hiddenCostUsd: 8 },
    { slippageBps: 150, hiddenCostUsd: 15 },
    { slippageBps: null, hiddenCostUsd: null },
  ];
  const buckets = slippageDistribution(priced);
  assert.deepEqual(
    buckets.map((b) => b.count),
    [1, 2, 0, 2, 1, 1],
  );
  assert.deepEqual(
    buckets.map((b) => b.label),
    ["Beat market", "0–10 bps", "10–25 bps", "25–50 bps", "50–100 bps", "100+ bps"],
  );
  assert.equal(buckets[0].hiddenCostUsd, -1);
  assert.equal(buckets[5].hiddenCostUsd, 15);
  assert.equal(buckets[1].share, 2 / 7);
  assert.deepEqual(slippageDistribution([]), SLIPPAGE_BUCKETS.map((b) => ({
    key: b.key,
    label: b.label,
    count: 0,
    hiddenCostUsd: 0,
    share: 0,
  })));
});

test("hidden cost by DEX is sorted by cost, highest first", () => {
  const priced = [
    { kind: "buy", poolDex: "raydium-clmm", poolAddress: "P1", volumeUsd: 100, hiddenCostUsd: 1, slippageBps: 100 },
    { kind: "sell", poolDex: "raydium-clmm", poolAddress: "P1", volumeUsd: 300, hiddenCostUsd: 3, slippageBps: 100 },
    { kind: "buy", poolDex: "meteora", poolAddress: "P2", volumeUsd: 200, hiddenCostUsd: 8, slippageBps: 400 },
    { kind: "sell", poolDex: null, poolAddress: "P3", volumeUsd: 50, hiddenCostUsd: 0.5, slippageBps: 100 },
  ];
  const byDex = costByDex(priced);
  assert.equal(byDex[0].dex, "meteora");
  assert.equal(byDex[0].totalHiddenCostUsd, 8);
  assert.equal(byDex[0].weightedSlippageBps, 400);
  assert.equal(byDex.find((d) => d.dex === "raydium-clmm").poolCount, 1);
  assert.equal(byDex.find((d) => d.dex === "raydium-clmm").tradeCount, 2);
  assert.equal(byDex.find((d) => d.dex === "unknown").tradeCount, 1);
  assert.deepEqual(costByDex([]), []);
  assert.throws(() => costByDex(null), /array/);
});

test("capped slippage savings cap each fill, keeping market-beating fills", () => {
  const priced = [
    { volumeUsd: 1000, hiddenCostUsd: 5, slippageBps: 50 },
    { volumeUsd: 1000, hiddenCostUsd: 1, slippageBps: 10 },
    { volumeUsd: 1000, hiddenCostUsd: -2, slippageBps: -20 },
  ];
  const at10 = cappedSavings(priced, 10);
  assert.equal(at10.cappedTotalHiddenCostUsd, 0); // 1 + 1 - 2
  assert.equal(at10.savingsUsd, 4);
  assert.equal(at10.cappedWeightedSlippageBps, 0);
  const at25 = cappedSavings(priced, 25);
  assert.equal(at25.cappedTotalHiddenCostUsd, 1.5); // 2.5 + 1 - 2
  assert.equal(at25.savingsUsd, 2.5);
  assert.equal(cappedSavings([], 10).savingsUsd, 0);
  assert.throws(() => cappedSavings(priced, -1), /finite/);
  assert.throws(() => cappedSavings(priced, "ten"), /finite/);
});

test("size insight compares the largest trade with the worst fill", () => {
  const priced = [
    { txHash: "big", volumeUsd: 5000, hiddenCostUsd: 5, slippageBps: 10 },
    { txHash: "bad", volumeUsd: 100, hiddenCostUsd: 5, slippageBps: 500 },
  ];
  const insight = sizeInsight(priced);
  assert.equal(insight.largestVolume.txHash, "big");
  assert.equal(insight.highestSlippage.txHash, "bad");
  assert.equal(insight.sameTrade, false);
  assert.match(insight.verdict, /not your costliest/);
  const same = sizeInsight([
    { txHash: "only", volumeUsd: 5000, hiddenCostUsd: 25, slippageBps: 50 },
  ]);
  assert.equal(same.sameTrade, true);
  assert.match(same.verdict, /also your worst fill/);
  assert.equal(sizeInsight([]), null);
});

test("DEX and side breakdowns total volume, cost and weighted slippage", () => {
  const priced = [
    { kind: "buy", poolDex: "raydium-clmm", volumeUsd: 100, hiddenCostUsd: 1, slippageBps: 100 },
    { kind: "sell", poolDex: "raydium-clmm", volumeUsd: 300, hiddenCostUsd: 3, slippageBps: 100 },
    { kind: "buy", poolDex: "meteora", volumeUsd: 200, hiddenCostUsd: -1, slippageBps: -50 },
    { kind: "sell", poolDex: null, volumeUsd: 50, hiddenCostUsd: 0.5, slippageBps: 100 },
  ];
  const dex = breakdownByDex(priced);
  assert.equal(dex[0].dex, "raydium-clmm");
  assert.equal(dex[0].totalVolumeUsd, 400);
  assert.equal(dex[0].weightedSlippageBps, 100);
  assert.equal(dex.find((d) => d.dex === "unknown DEX").tradeCount, 1);
  const sides = breakdownBySide(priced);
  assert.equal(sides.find((s) => s.kind === "buy").totalVolumeUsd, 300);
  assert.equal(sides.find((s) => s.kind === "sell").totalVolumeUsd, 350);
  assert.equal(sides.find((s) => s.kind === "sell").weightedSlippageBps, 100);
});

test("savings calculator compares a target slippage with the actual cost", () => {
  const result = savingsAtTarget(5592.3, 20.5, 10);
  assert.equal(result.targetCostUsd.toFixed(2), "5.59");
  assert.equal(result.savedUsd.toFixed(2), "14.91");
  assert.equal(result.savedPctOfActual.toFixed(1), "72.7");
  assert.equal(savingsAtTarget(1000, 5, 100).savedUsd, -5);
  assert.throws(() => savingsAtTarget(1000, 5, -1), /negative/);
  assert.throws(() => savingsAtTarget(1000, 5, "ten"), /finite/);
});

test("verdict is plain language from the grade only", () => {
  assert.match(verdictFor("C", 36.66), /noticeable but not extreme/);
  assert.match(verdictFor("A", 5), /tracked the market closely/);
  assert.match(verdictFor("F", 150), /very high/);
  assert.equal(verdictFor(null, null), null);
});

test("invalid trades and candles fail closed", () => {
  assert.throws(() => parseTrade(trade({ kind: "hold" })), /kind/);
  assert.throws(() => parseTrade(trade({ block_timestamp: "not-a-date" })), /timestamp/);
  assert.throws(() => parseTrade(trade({ volume_in_usd: "-1" })), /negative/);
  assert.throws(() => parseTrade(trade({ price_to_in_usd: "0" })), /positive/);
  assert.throws(() => normalizeCandles([]), /non-empty/);
  assert.throws(
    () => normalizeCandles([[1000, 1, 1, 1, 0, 1]]),
    /positive/,
  );
  assert.throws(() => buildReport({ wallet: "", trades: [] }), /wallet/);
  assert.equal(marketPriceAt([], T0), null);
});
