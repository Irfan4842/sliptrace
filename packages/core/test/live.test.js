import assert from "node:assert/strict";
import test from "node:test";
import {
  buildReport,
  candlesByPoolFromLists,
  extractOhlcvList,
  mapGeckoTerminalTrade,
  mapGeckoTerminalTrades,
  parseTrade,
  topPoolsFromTokenResponse,
} from "../src/index.js";

const GT_TRADE = {
  block_number: 477925535,
  block_timestamp: "2026-12-05T21:17:24Z",
  tx_hash: "txhash11111111111111111111111111111111111111111111111111",
  tx_from_address: "DrjniB6U7Ugi1rZZ1b5Xs9pffJ1EfhGijhC6Ms8ujgLe",
  kind: "buy",
  from_token_address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  to_token_address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  from_token_amount: "249.166442",
  to_token_amount: "142512073.92646",
  price_from_in_usd: "1.0022402845720820278",
  price_to_in_usd: "0.0000017523051826805756",
  volume_in_usd: "249.72464573589317",
  is_anomalous: false,
};

const POOL = "31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777";

test("GeckoTerminal trade maps to the report trade shape", () => {
  const mapped = mapGeckoTerminalTrade(GT_TRADE, POOL);
  assert.equal(mapped.pool_address, POOL);
  assert.equal(mapped.pool_dex, null);
  assert.equal(mapped.kind, "buy");
  assert.equal(mapped.block_timestamp, "2026-12-05T21:17:24Z");
  // The mapped shape must parse exactly like a CoinGecko Pro trade.
  assert.equal(mapped.is_anomalous, false);
  assert.equal(mapGeckoTerminalTrade({ ...GT_TRADE, is_anomalous: true }, POOL).is_anomalous, true);
  const parsed = parseTrade(mapped);
  assert.equal(parsed.fillPriceUsd, 0.0000017523051826805756);
  assert.equal(parsed.poolAddress, POOL);
  assert.equal(parsed.txHash, GT_TRADE.tx_hash);
  // A named DEX passes through when the caller knows it.
  assert.equal(mapGeckoTerminalTrade(GT_TRADE, POOL, "raydium").pool_dex, "raydium");
});

test("GeckoTerminal trade mapping fails closed on bad rows", () => {
  assert.throws(() => mapGeckoTerminalTrade(null, POOL), /object/);
  // The mapper copies fields; parseTrade is what rejects a bad kind.
  assert.throws(
    () => parseTrade(mapGeckoTerminalTrade({ ...GT_TRADE, kind: "hold" }, POOL)),
    /kind/,
  );
  assert.throws(
    () => parseTrade(mapGeckoTerminalTrade({ ...GT_TRADE, price_to_in_usd: "0" }, POOL)),
    /positive/,
  );
  assert.throws(() => mapGeckoTerminalTrades({}, POOL), /data array/);
  assert.throws(() => mapGeckoTerminalTrades({ data: "nope" }, POOL), /data array/);
});

test("GeckoTerminal trades response maps a whole page", () => {
  const payload = { data: [{ attributes: GT_TRADE }, { attributes: { ...GT_TRADE, kind: "sell", tx_hash: "other" } }] };
  const trades = mapGeckoTerminalTrades(payload, POOL);
  assert.equal(trades.length, 2);
  assert.equal(trades[1].kind, "sell");
  assert.deepEqual(mapGeckoTerminalTrades({ data: [] }, POOL), []);
});

test("OHLCV list extraction requires the ohlcv_list array", () => {
  const payload = { data: { attributes: { ohlcv_list: [[1000, 1, 1, 1, 2, 3]] } } };
  assert.deepEqual(extractOhlcvList(payload), [[1000, 1, 1, 1, 2, 3]]);
  assert.throws(() => extractOhlcvList({ data: { attributes: {} } }), /ohlcv_list/);
  assert.throws(() => extractOhlcvList(null), /ohlcv_list/);
});

test("candles-by-pool map drops empty pools so their trades stay unpriced", () => {
  const map = candlesByPoolFromLists({
    [POOL]: [[1796505420, 1, 2, 1, 2, 100]],
    EmptyPool: [],
  });
  assert.deepEqual(Object.keys(map), [POOL]);
  assert.deepEqual(candlesByPoolFromLists(null), {});
  const report = buildReport({
    wallet: POOL,
    trades: [
      mapGeckoTerminalTrade(GT_TRADE, POOL),
      mapGeckoTerminalTrade({ ...GT_TRADE, tx_hash: "other" }, "EmptyPool"),
    ],
    candlesByPool: map,
  });
  assert.equal(report.pricedCount, 1);
  assert.equal(report.unpricedCount, 1);
});

test("top pools are extracted from a token response, capped at 5", () => {
  const payload = {
    included: [
      { type: "pool", id: "solana_PoolA", attributes: { address: "PoolA", name: "A / SOL" } },
      { type: "pool", id: "solana_PoolB", attributes: { address: "PoolB" } },
      { type: "token", id: "solana_Tok", attributes: { address: "Tok" } },
      { type: "pool", id: "solana_PoolC", attributes: {} },
      { type: "pool", id: "solana_PoolA", attributes: { address: "PoolA" } },
    ],
  };
  assert.deepEqual(topPoolsFromTokenResponse(payload), ["PoolA", "PoolB", "PoolC"]);
  assert.deepEqual(topPoolsFromTokenResponse(payload, 2), ["PoolA", "PoolB"]);
  assert.deepEqual(topPoolsFromTokenResponse({ included: [] }), []);
  assert.deepEqual(topPoolsFromTokenResponse(null), []);
  // Fallback to the id when attributes.address is missing.
  assert.deepEqual(
    topPoolsFromTokenResponse({ included: [{ type: "pool", id: "solana_OnlyId" }] }),
    ["OnlyId"],
  );
});
