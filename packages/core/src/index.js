// SlipTrace core: deterministic execution-quality math.
//
// Pure functions only. No network, no dates from the environment, no
// randomness. All money math uses plain numbers because the inputs are
// already decimal USD prices / volumes from CoinGecko; results are rounded
// only at presentation time by the caller.
//
// A "trade" as produced by CoinGecko
//   /onchain/networks/solana/wallets/{address}/trades
// (and the pool-trades endpoint, same shape) carries:
//   kind: "buy" | "sell"          (buy = from-token spent, to-token received)
//   block_timestamp: ISO string
//   volume_in_usd: string|number  (executed notional)
//   price_from_in_usd / price_to_in_usd: string|number
//   pool_address, tx_hash, tx_from_address
//
// Fill price is the price of the token being acquired on a buy
// (price_to_in_usd) and the price of the token being sold on a sell
// (price_from_in_usd).
//
// Market price at trade time comes from the pool's OHLCV candles:
//   [timestampSeconds, open, high, low, close, volumeUsd]
// The close is interpolated linearly between the two candles bracketing
// the trade. A trade outside the candle range uses the nearest candle's
// close and is flagged `marketPriceEdge: true` (lower confidence).
//
// Slippage is signed so a positive number is always a cost to the trader:
//   buy:  (fill - market) / market
//   sell: (market - fill) / market
// Hidden cost = volumeUsd * slippage. A negative hidden cost means the
// trader got a better fill than the interpolated market price ("saved").

export function toFiniteNumber(value, field) {
  const number = typeof value === "string" ? Number(value) : value;
  if (typeof number !== "number" || !Number.isFinite(number)) {
    throw new Error(`${field} must be a finite number`);
  }
  return number;
}

export function parseTrade(raw) {
  if (!raw || typeof raw !== "object") throw new Error("trade must be an object");
  const kind = raw.kind;
  if (kind !== "buy" && kind !== "sell") {
    throw new Error("trade.kind must be 'buy' or 'sell'");
  }
  const timestampMs = Date.parse(raw.block_timestamp);
  if (!Number.isFinite(timestampMs)) {
    throw new Error("trade.block_timestamp must be an ISO timestamp");
  }
  const volumeUsd = toFiniteNumber(raw.volume_in_usd, "trade.volume_in_usd");
  if (volumeUsd < 0) throw new Error("trade.volume_in_usd must not be negative");
  const priceFromUsd = toFiniteNumber(raw.price_from_in_usd, "trade.price_from_in_usd");
  const priceToUsd = toFiniteNumber(raw.price_to_in_usd, "trade.price_to_in_usd");
  if (priceFromUsd <= 0 || priceToUsd <= 0) {
    throw new Error("trade prices must be positive");
  }
  return {
    txHash: typeof raw.tx_hash === "string" ? raw.tx_hash : null,
    wallet: typeof raw.tx_from_address === "string" ? raw.tx_from_address : null,
    poolAddress: typeof raw.pool_address === "string" ? raw.pool_address : null,
    poolDex: typeof raw.pool_dex === "string" && raw.pool_dex.length > 0 ? raw.pool_dex : null,
    kind,
    timestampMs,
    blockTimestamp: raw.block_timestamp,
    volumeUsd,
    fillPriceUsd: kind === "buy" ? priceToUsd : priceFromUsd,
    priceFromUsd,
    priceToUsd,
  };
}

export function normalizeCandles(ohlcvList) {
  if (!Array.isArray(ohlcvList) || ohlcvList.length === 0) {
    throw new Error("ohlcv_list must be a non-empty array");
  }
  const candles = ohlcvList.map((row, index) => {
    if (!Array.isArray(row) || row.length < 5) {
      throw new Error(`candle ${index} must have at least [timestamp, open, high, low, close]`);
    }
    const timestampMs = toFiniteNumber(row[0], `candle ${index} timestamp`) * 1000;
    const close = toFiniteNumber(row[4], `candle ${index} close`);
    if (close <= 0) throw new Error(`candle ${index} close must be positive`);
    return { timestampMs, close };
  });
  candles.sort((a, b) => a.timestampMs - b.timestampMs);
  for (let i = 1; i < candles.length; i += 1) {
    if (candles[i].timestampMs === candles[i - 1].timestampMs) {
      throw new Error("candle timestamps must be unique");
    }
  }
  return candles;
}

// Linear interpolation of the candle close at `timestampMs`.
// Returns { price, edge } where edge is true when the trade falls outside
// the candle range and the nearest candle's close was used instead.
export function marketPriceAt(candles, timestampMs) {
  if (!Array.isArray(candles) || candles.length === 0) return null;
  if (!Number.isFinite(timestampMs)) throw new Error("timestampMs must be finite");
  if (timestampMs <= candles[0].timestampMs) {
    return { price: candles[0].close, edge: timestampMs < candles[0].timestampMs };
  }
  const last = candles[candles.length - 1];
  if (timestampMs >= last.timestampMs) {
    return { price: last.close, edge: timestampMs > last.timestampMs };
  }
  for (let i = 1; i < candles.length; i += 1) {
    if (timestampMs <= candles[i].timestampMs) {
      const before = candles[i - 1];
      const after = candles[i];
      const fraction =
        (timestampMs - before.timestampMs) / (after.timestampMs - before.timestampMs);
      return { price: before.close + fraction * (after.close - before.close), edge: false };
    }
  }
  return { price: last.close, edge: true };
}

export function analyzeTrade(trade, candles) {
  const market = candles ? marketPriceAt(candles, trade.timestampMs) : null;
  if (!market || !(market.price > 0)) {
    return { ...trade, marketPriceUsd: null, marketPriceEdge: false, slippageBps: null, hiddenCostUsd: null, status: "no-market-price" };
  }
  const ratio =
    trade.kind === "buy"
      ? (trade.fillPriceUsd - market.price) / market.price
      : (market.price - trade.fillPriceUsd) / market.price;
  const slippageBps = ratio * 10000;
  return {
    ...trade,
    marketPriceUsd: market.price,
    marketPriceEdge: market.edge,
    slippageBps,
    hiddenCostUsd: trade.volumeUsd * ratio,
    status: "ok",
  };
}

// ---- Keyless GeckoTerminal (api.geckoterminal.com) mapping ----
// The browser live-check fetches pool trades + minute OHLCV directly from
// GeckoTerminal with no key. Its trade attributes carry the same price /
// volume fields as the CoinGecko Pro wallet-trades endpoint, but no
// pool_address or pool_dex (the pool is the URL path), so the caller
// supplies the pool address. Token-level trades are NOT available keyless
// (401); the token route resolves a mint to its top pools first and then
// fetches those pools' trades.

// Map one GeckoTerminal trade attributes object to the raw trade shape
// parseTrade() expects. Throws on a bad kind / timestamp / price, like
// parseTrade does — bad rows fail the whole live check, never silently
// become a made-up fill.
export function mapGeckoTerminalTrade(attrs, poolAddress, poolDex = null) {
  if (!attrs || typeof attrs !== "object") {
    throw new Error("trade attributes must be an object");
  }
  return {
    tx_hash: typeof attrs.tx_hash === "string" ? attrs.tx_hash : null,
    tx_from_address:
      typeof attrs.tx_from_address === "string" ? attrs.tx_from_address : null,
    pool_address: typeof poolAddress === "string" ? poolAddress : null,
    pool_dex: typeof poolDex === "string" && poolDex.length > 0 ? poolDex : null,
    kind: attrs.kind,
    block_timestamp: attrs.block_timestamp,
    volume_in_usd: attrs.volume_in_usd,
    price_from_in_usd: attrs.price_from_in_usd,
    price_to_in_usd: attrs.price_to_in_usd,
    // GeckoTerminal flags some trades anomalous; the live UI leaves those
    // out of reports. parseTrade() ignores this field.
    is_anomalous: attrs.is_anomalous === true,
  };
}

// Map a whole GeckoTerminal trades response ({ data: [{ attributes }] })
// to raw trades for one pool. Throws when the response has no data array.
export function mapGeckoTerminalTrades(payload, poolAddress, poolDex = null) {
  const data = payload && Array.isArray(payload.data) ? payload.data : null;
  if (!data) throw new Error("GeckoTerminal trades response must have a data array");
  return data.map((item) =>
    mapGeckoTerminalTrade(item?.attributes || {}, poolAddress, poolDex),
  );
}

// Pull the ohlcv_list out of a GeckoTerminal OHLCV response
// ({ data: { attributes: { ohlcv_list } } }). Throws when absent.
export function extractOhlcvList(payload) {
  const list = payload?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) {
    throw new Error("GeckoTerminal OHLCV response must have an ohlcv_list array");
  }
  return list;
}

// Build the candles-by-pool map buildReport() wants, dropping pools with
// no candles. Trades for a dropped pool are reported "no-market-price"
// and excluded from totals — never priced from another pool's candles.
export function candlesByPoolFromLists(listsByPool) {
  const out = {};
  for (const [pool, list] of Object.entries(listsByPool || {})) {
    if (Array.isArray(list) && list.length > 0) out[pool] = list;
  }
  return out;
}

// Top pool addresses for a token, from a
// GET /networks/solana/tokens/{mint}?include=top_pools response.
// The `included` pool items carry the address in attributes.address
// (falling back to the `solana_<address>` id). Capped at maxPools.
export function topPoolsFromTokenResponse(payload, maxPools = 5) {
  const included = Array.isArray(payload?.included) ? payload.included : [];
  const pools = [];
  for (const item of included) {
    if (item?.type !== "pool") continue;
    const address =
      item?.attributes?.address ||
      (typeof item.id === "string" ? item.id.replace(/^solana_/, "") : null);
    if (address && !pools.includes(address)) pools.push(address);
    if (pools.length >= maxPools) break;
  }
  return pools;
}

// `trades` are raw CoinGecko trade objects; `candlesByPool` maps a pool
// address to that pool's raw ohlcv_list. Trades whose pool has no candles
// are reported with status "no-market-price" and excluded from totals.
export function buildReport({ wallet, trades, candlesByPool }) {
  if (typeof wallet !== "string" || wallet.length === 0) {
    throw new Error("wallet address is required");
  }
  if (!Array.isArray(trades)) throw new Error("trades must be an array");
  const normalizedCandles = {};
  for (const [pool, list] of Object.entries(candlesByPool || {})) {
    normalizedCandles[pool] = normalizeCandles(list);
  }
  const analyzed = trades.map((raw) => {
    const trade = parseTrade(raw);
    const candles = trade.poolAddress ? normalizedCandles[trade.poolAddress] : undefined;
    return analyzeTrade(trade, candles);
  });

  const priced = analyzed.filter((t) => t.status === "ok");
  const unpriced = analyzed.filter((t) => t.status !== "ok");
  const totalVolumeUsd = priced.reduce((sum, t) => sum + t.volumeUsd, 0);
  const totalHiddenCostUsd = priced.reduce((sum, t) => sum + t.hiddenCostUsd, 0);
  const weightedSlippageBps =
    totalVolumeUsd > 0 ? (totalHiddenCostUsd / totalVolumeUsd) * 10000 : null;
  const worst = [...priced].sort((a, b) => b.slippageBps - a.slippageBps).slice(0, 5);
  const best = [...priced].sort((a, b) => a.slippageBps - b.slippageBps).slice(0, 3);

  return {
    wallet,
    tradeCount: analyzed.length,
    pricedCount: priced.length,
    unpricedCount: unpriced.length,
    totalVolumeUsd,
    totalHiddenCostUsd,
    weightedSlippageBps,
    grade: gradeFor(weightedSlippageBps, priced.length),
    verdict: verdictFor(gradeFor(weightedSlippageBps, priced.length), weightedSlippageBps),
    worstFills: worst,
    bestFills: best,
    trades: analyzed,
    distribution: slippageDistribution(priced),
    slippageDistribution: slippageDistribution(priced),
    dexBreakdown: breakdownByDex(priced),
    sideBreakdown: breakdownBySide(priced),
    costByDex: costByDex(priced),
    cappedSavings10: cappedSavings(priced, 10),
    cappedSavings25: cappedSavings(priced, 25),
    sizeInsight: sizeInsight(priced),
  };
}

// Counts of priced trades in slippage buckets. "Beat market" is slippage
// < 0; the other buckets are upper-bound inclusive (0–10 means 0 <= x <= 10).
export const SLIPPAGE_BUCKETS = Object.freeze([
  { key: "beat", label: "Beat market", maxBps: 0, exclusiveMax: true },
  { key: "0-10", label: "0–10 bps", maxBps: 10 },
  { key: "10-25", label: "10–25 bps", maxBps: 25 },
  { key: "25-50", label: "25–50 bps", maxBps: 50 },
  { key: "50-100", label: "50–100 bps", maxBps: 100 },
  { key: "100+", label: "100+ bps", maxBps: Infinity },
]);

export function slippageDistribution(pricedTrades) {
  if (!Array.isArray(pricedTrades)) throw new Error("pricedTrades must be an array");
  const priced = pricedTrades.filter(
    (t) => t.status !== "no-market-price" && Number.isFinite(t.slippageBps),
  );
  const buckets = SLIPPAGE_BUCKETS.map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    count: 0,
    hiddenCostUsd: 0,
  }));
  for (const trade of priced) {
    let index;
    if (trade.slippageBps < 0) index = 0;
    else if (trade.slippageBps <= 10) index = 1;
    else if (trade.slippageBps <= 25) index = 2;
    else if (trade.slippageBps <= 50) index = 3;
    else if (trade.slippageBps <= 100) index = 4;
    else index = 5;
    buckets[index].count += 1;
    buckets[index].hiddenCostUsd += trade.hiddenCostUsd;
  }
  return buckets.map((bucket) => ({
    ...bucket,
    share: priced.length > 0 ? bucket.count / priced.length : 0,
  }));
}

// Hidden cost grouped by DEX (pool_dex from CoinGecko; "unknown" when the
// response carries none). Sorted by hidden cost, highest first, so the
// costliest venue is on top.
export function costByDex(pricedTrades) {
  if (!Array.isArray(pricedTrades)) throw new Error("pricedTrades must be an array");
  const byDex = new Map();
  for (const trade of pricedTrades) {
    if (trade.status === "no-market-price" || !Number.isFinite(trade.slippageBps)) continue;
    const dex = typeof trade.poolDex === "string" && trade.poolDex.length > 0 ? trade.poolDex : "unknown";
    const entry = byDex.get(dex) || {
      dex,
      tradeCount: 0,
      poolCount: 0,
      totalVolumeUsd: 0,
      totalHiddenCostUsd: 0,
      worstSlippageBps: null,
      pools: new Set(),
    };
    entry.tradeCount += 1;
    entry.totalVolumeUsd += trade.volumeUsd;
    entry.totalHiddenCostUsd += trade.hiddenCostUsd;
    entry.worstSlippageBps =
      entry.worstSlippageBps === null ? trade.slippageBps : Math.max(entry.worstSlippageBps, trade.slippageBps);
    if (trade.poolAddress) entry.pools.add(trade.poolAddress);
    entry.poolCount = entry.pools.size;
    byDex.set(dex, entry);
  }
  return [...byDex.values()]
    .map(({ pools, ...entry }) => ({
      ...entry,
      weightedSlippageBps:
        entry.totalVolumeUsd > 0 ? (entry.totalHiddenCostUsd / entry.totalVolumeUsd) * 10000 : null,
    }))
    .sort((a, b) => b.totalHiddenCostUsd - a.totalHiddenCostUsd);
}

// What the hidden cost would have been if every fill had been capped at
// `capBps` (a per-trade cap on positive slippage; fills that beat the
// market keep their saving). Savings are total minus capped total.
export function cappedSavings(pricedTrades, capBps) {
  if (!Array.isArray(pricedTrades)) throw new Error("pricedTrades must be an array");
  if (!Number.isFinite(capBps) || capBps < 0) {
    throw new Error("capBps must be a finite number >= 0");
  }
  const priced = pricedTrades.filter(
    (t) => t.status !== "no-market-price" && Number.isFinite(t.slippageBps),
  );
  const totalVolumeUsd = priced.reduce((sum, t) => sum + t.volumeUsd, 0);
  const totalHiddenCostUsd = priced.reduce((sum, t) => sum + t.hiddenCostUsd, 0);
  const cappedTotalHiddenCostUsd = priced.reduce(
    (sum, t) => sum + t.volumeUsd * (Math.min(t.slippageBps, capBps) / 10000),
    0,
  );
  const savingsUsd = totalHiddenCostUsd - cappedTotalHiddenCostUsd;
  return {
    capBps,
    cappedTotalHiddenCostUsd,
    cappedWeightedSlippageBps:
      totalVolumeUsd > 0 ? (cappedTotalHiddenCostUsd / totalVolumeUsd) * 10000 : null,
    savingsUsd,
    savingsShare: totalHiddenCostUsd > 0 ? savingsUsd / totalHiddenCostUsd : null,
  };
}

// Largest-volume trade vs highest-slippage trade, with a plain-language
// verdict. Null when nothing was priced.
export function sizeInsight(pricedTrades) {
  if (!Array.isArray(pricedTrades)) throw new Error("pricedTrades must be an array");
  const priced = pricedTrades.filter(
    (t) => t.status !== "no-market-price" && Number.isFinite(t.slippageBps),
  );
  if (priced.length === 0) return null;
  const largestVolume = [...priced].sort((a, b) => b.volumeUsd - a.volumeUsd)[0];
  const highestSlippage = [...priced].sort((a, b) => b.slippageBps - a.slippageBps)[0];
  const sameTrade = largestVolume.txHash !== null && largestVolume.txHash === highestSlippage.txHash;
  const verdict = sameTrade
    ? `Your largest swap was also your worst fill: ${formatUsd(largestVolume.volumeUsd)} of volume at ${formatBps(largestVolume.slippageBps)}, costing ${formatUsd(largestVolume.hiddenCostUsd)}. Size and slippage hit together here.`
    : `Your biggest swap was not your costliest one: the largest swap (${formatUsd(largestVolume.volumeUsd)}) cost ${formatUsd(largestVolume.hiddenCostUsd)}, while the worst fill was a smaller ${formatUsd(highestSlippage.volumeUsd)} swap at ${formatBps(highestSlippage.slippageBps)}, costing ${formatUsd(highestSlippage.hiddenCostUsd)}.`;
  return { largestVolume, highestSlippage, sameTrade, verdict };
}

function groupTotals(rows) {
  const volume = rows.reduce((sum, t) => sum + t.volumeUsd, 0);
  const hiddenCost = rows.reduce((sum, t) => sum + t.hiddenCostUsd, 0);
  return {
    tradeCount: rows.length,
    totalVolumeUsd: volume,
    totalHiddenCostUsd: hiddenCost,
    weightedSlippageBps: volume > 0 ? (hiddenCost / volume) * 10000 : null,
  };
}

// Volume, hidden cost and weighted slippage per DEX (pool_dex from
// CoinGecko; trades without one are grouped under "unknown DEX").
// Sorted by volume, largest first.
export function breakdownByDex(pricedTrades) {
  const groups = new Map();
  for (const trade of pricedTrades || []) {
    const dex = trade.poolDex || "unknown DEX";
    if (!groups.has(dex)) groups.set(dex, []);
    groups.get(dex).push(trade);
  }
  return [...groups.entries()]
    .map(([dex, rows]) => ({ dex, ...groupTotals(rows) }))
    .sort((a, b) => b.totalVolumeUsd - a.totalVolumeUsd);
}

// Same totals split by side. Both rows are always present so the UI can
// show a buy row of zero when a sample has no buys (and vice versa).
export function breakdownBySide(pricedTrades) {
  return ["buy", "sell"].map((kind) => ({
    kind,
    ...groupTotals((pricedTrades || []).filter((t) => t.kind === kind)),
  }));
}

// What the hidden cost would have been if every priced swap had executed
// at `targetBps` slippage instead of the actual weighted average.
// `savedUsd` is positive when the target would have cost less.
export function savingsAtTarget(totalVolumeUsd, totalHiddenCostUsd, targetBps) {
  const volume = toFiniteNumber(totalVolumeUsd, "totalVolumeUsd");
  const actual = toFiniteNumber(totalHiddenCostUsd, "totalHiddenCostUsd");
  const target = toFiniteNumber(targetBps, "targetBps");
  if (volume < 0) throw new Error("totalVolumeUsd must not be negative");
  if (target < 0) throw new Error("targetBps must not be negative");
  const targetCostUsd = (volume * target) / 10000;
  const savedUsd = actual - targetCostUsd;
  return {
    targetBps: target,
    totalVolumeUsd: volume,
    actualHiddenCostUsd: actual,
    targetCostUsd,
    savedUsd,
    savedPctOfActual: actual > 0 ? (savedUsd / actual) * 100 : null,
  };
}

// Plain-language verdict from the grade only — no outside benchmarks.
// Returns null when no grade can be given.
export function verdictFor(grade, weightedSlippageBps) {
  if (!grade) return null;
  const bps = Number.isFinite(weightedSlippageBps)
    ? weightedSlippageBps.toFixed(2)
    : "—";
  switch (grade) {
    case "A":
      return `Fills tracked the market closely, averaging ${bps} bps from the market price.`;
    case "B":
      return `Fills were mostly tight, averaging ${bps} bps from the market price.`;
    case "C":
      return `Execution cost is noticeable but not extreme, averaging ${bps} bps from the market price.`;
    case "D":
      return `Execution cost is high, averaging ${bps} bps from the market price.`;
    case "F":
      return `Execution cost is very high, averaging ${bps} bps from the market price.`;
    default:
      return null;
  }
}

// Grade on volume-weighted average slippage. Null when nothing could be
// priced: no grade can be honestly given.
export function gradeFor(weightedSlippageBps, pricedCount) {
  if (!pricedCount || weightedSlippageBps === null || !Number.isFinite(weightedSlippageBps)) {
    return null;
  }
  if (weightedSlippageBps <= 10) return "A";
  if (weightedSlippageBps <= 25) return "B";
  if (weightedSlippageBps <= 50) return "C";
  if (weightedSlippageBps <= 100) return "D";
  return "F";
}

export function formatUsd(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const digits = abs >= 1 ? 2 : abs >= 0.01 ? 4 : 6;
  const [int, frac] = abs.toFixed(digits).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${value < 0 ? "-" : ""}$${grouped}${frac ? `.${frac}` : ""}`;
}

export function formatBps(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value.toFixed(2)} bps`;
}
