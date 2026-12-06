// Tests for the two new features: worst-pool warning (poolBreakdown /
// poolWarningLine) and wallet compare (compareReports). Uses the real
// bundled sample for the warning check and small synthetic reports for
// the compare math, so no data is invented about a real wallet.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildReport,
  compareReports,
  poolBreakdown,
  poolWarningLine,
} from "../src/index.js";

const root = resolve(fileURLToPath(new URL("../../..", import.meta.url)));
const sample = JSON.parse(readFileSync(resolve(root, "docs/live-sample-2026-12-05.json"), "utf8"));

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
    price_to_in_usd: "0.00000175",
    ...overrides,
  };
}

function candlesFor(close) {
  return { Pool11111111111111111111111111111111: [[1796505400, 1, 1, 1, close, 1]] };
}

test("pool grouping: totals per pool, worst first, warning above 50 bps", () => {
  // Market price 100. Fill 110 => +1000 bps on pool A; fill 101 => +100 bps on pool B.
  const report = buildReport({
    wallet: "Wallet11111111111111111111111111111111",
    trades: [
      trade({ tx_hash: "txA", price_to_in_usd: "110" }),
      trade({ tx_hash: "txB", pool_address: "Pool22222222222222222222222222222222", price_to_in_usd: "101" }),
    ],
    candlesByPool: {
      Pool11111111111111111111111111111111: [[1796505400, 1, 1, 1, 100, 1]],
      Pool22222222222222222222222222222222: [[1796505400, 1, 1, 1, 100, 1]],
    },
  });
  const pools = report.poolBreakdown;
  assert.equal(pools.length, 2);
  // Worst first: pool A at 1000 bps.
  assert.equal(pools[0].poolAddress, "Pool11111111111111111111111111111111");
  assert.equal(pools[0].weightedSlippageBps, 1000);
  assert.equal(pools[0].warning, true);
  assert.deepEqual(pools[0].warningReasons, ["slippage", "cost-share"]);
  assert.match(poolWarningLine(pools[0]), /over the 50 bps warning line/);
  assert.match(poolWarningLine(pools[0]), /Watch this pool before trading it again/);
  // Pool B at 100 bps is also over the line.
  assert.equal(pools[1].weightedSlippageBps, 100);
  assert.equal(pools[1].warning, true);
});

test("pool warning: exactly 50 bps is not over the line — only cost-share flags it", () => {
  const report = buildReport({
    wallet: "Wallet11111111111111111111111111111111",
    trades: [trade({ price_to_in_usd: "100.5" })], // +50 bps exactly: not above 50
    candlesByPool: candlesFor(100),
  });
  const pools = report.poolBreakdown;
  assert.equal(pools.length, 1);
  assert.equal(pools[0].weightedSlippageBps, 50);
  // 50 bps is not ABOVE 50, but its cost is 100% of the total (> half),
  // so the cost-share reason still flags it — check the reason, not just the flag.
  assert.deepEqual(pools[0].warningReasons, ["cost-share"]);
  assert.equal(poolWarningLine(pools[0]).includes("50 bps warning line"), false);
  assert.equal(poolWarningLine({ warning: false, warningReasons: [] }), null);
});

test("pool warning: cost-share flags a pool under 50 bps when it dominates the total", () => {
  // Two pools: A costs $0.50 at 5 bps, B costs $0.10 at 1 bps. Total $0.60;
  // A holds 83% of the cost, so it is flagged on cost-share alone.
  const report = buildReport({
    wallet: "Wallet11111111111111111111111111111111",
    trades: [
      trade({ tx_hash: "txA", volume_in_usd: "1000", price_to_in_usd: "100.05" }),
      trade({ tx_hash: "txB", pool_address: "Pool22222222222222222222222222222222", volume_in_usd: "1000", price_to_in_usd: "100.01" }),
    ],
    candlesByPool: {
      Pool11111111111111111111111111111111: [[1796505400, 1, 1, 1, 100, 1]],
      Pool22222222222222222222222222222222: [[1796505400, 1, 1, 1, 100, 1]],
    },
  });
  const pools = report.poolBreakdown;
  assert.equal(pools[0].poolAddress, "Pool11111111111111111111111111111111");
  assert.ok(Math.abs(pools[0].weightedSlippageBps - 5) < 1e-9);
  assert.equal(pools[0].warning, true);
  assert.deepEqual(pools[0].warningReasons, ["cost-share"]);
  assert.match(poolWarningLine(pools[0]), /% of the report's hidden cost/);
  assert.equal(pools[1].warning, false);
});

test("bundled sample: the byreal pool swap triggers the warning", () => {
  const report = buildReport({
    wallet: sample.wallet,
    trades: sample.trades,
    candlesByPool: sample.ohlcv_minute_by_pool,
  });
  // Bundled totals must not move.
  assert.equal(report.tradeCount, 10);
  assert.equal(report.totalVolumeUsd.toFixed(2), "5592.30");
  assert.equal(report.totalHiddenCostUsd.toFixed(2), "20.50");
  assert.equal(report.weightedSlippageBps.toFixed(2), "36.66");
  assert.equal(report.grade, "C");
  const flagged = report.poolBreakdown.filter((p) => p.warning);
  assert.ok(flagged.length >= 1, "at least one pool must be flagged on the bundled sample");
  const byreal = report.poolBreakdown.find((p) => p.dex === "byreal");
  assert.ok(byreal, "bundled sample must have a byreal pool");
  assert.equal(byreal.tradeCount, 1);
  assert.equal(byreal.weightedSlippageBps.toFixed(2), "50.46");
  assert.equal(byreal.totalHiddenCostUsd.toFixed(2), "20.91");
  assert.equal(byreal.warning, true);
  assert.ok(byreal.warningReasons.includes("slippage"));
  assert.ok(byreal.warningReasons.includes("cost-share"));
  assert.match(poolWarningLine(byreal), /Watch this pool before trading it again/);
});

test("compare: cheaper wallet wins and the verdict names the bps gap", () => {
  const reportA = buildReport({
    wallet: "WalletAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    trades: [trade({ tx_hash: "txA", price_to_in_usd: "110" })], // 1000 bps
    candlesByPool: candlesFor(100),
  });
  const reportB = buildReport({
    wallet: "WalletBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
    trades: [trade({ tx_hash: "txB", price_to_in_usd: "101" })], // 100 bps
    candlesByPool: candlesFor(100),
  });
  const result = compareReports(reportA, reportB);
  assert.equal(result.better, "B");
  assert.equal(result.bpsDifference, 900);
  assert.equal(result.a.weightedSlippageBps, 1000);
  assert.equal(result.b.weightedSlippageBps, 100);
  assert.match(result.verdict, /executed better by 900\.00 bps/);
  assert.match(result.verdict, /100\.00 bps vs 1000\.00 bps/);
});

test("compare: equal slippage is a tie, and an unpriced wallet has no winner", () => {
  const reportA = buildReport({
    wallet: "WalletAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    trades: [trade({ tx_hash: "txA", price_to_in_usd: "101" })],
    candlesByPool: candlesFor(100),
  });
  const reportB = buildReport({
    wallet: "WalletBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
    trades: [trade({ tx_hash: "txB", price_to_in_usd: "101" })],
    candlesByPool: candlesFor(100),
  });
  const tie = compareReports(reportA, reportB);
  assert.equal(tie.better, "tie");
  assert.equal(tie.bpsDifference, 0);
  assert.match(tie.verdict, /same weighted slippage/);

  const unpriced = buildReport({
    wallet: "WalletCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC",
    trades: [trade({ tx_hash: "txC", price_to_in_usd: "101" })],
    candlesByPool: {}, // no candles: nothing priced
  });
  assert.equal(unpriced.weightedSlippageBps, null);
  const noWinner = compareReports(reportA, unpriced);
  assert.equal(noWinner.better, null);
  assert.match(noWinner.verdict, /No winner can be named/);
});

test("compare: same wallet is refused plainly", () => {
  const report = buildReport({
    wallet: "WalletAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    trades: [trade({ price_to_in_usd: "101" })],
    candlesByPool: candlesFor(100),
  });
  assert.throws(
    () => compareReports(report, report),
    /same wallet.*load a different wallet to compare/,
  );
});
