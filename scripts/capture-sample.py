#!/usr/bin/env python3
"""Capture a real SlipTrace sample from CoinGecko (server-side only).

Takes one wallet's recent trades, keeps the most recent ones, fetches each
distinct pool's minute candles covering those trades, and writes the bounded
sample to docs/live-sample-2026-12-05.json. Nothing is invented: every trade
and candle is a verbatim CoinGecko response value.

Usage:
  python3 scripts/capture-sample.py --wallet <address> [--max-trades 10]
"""

import argparse
import json
import sys
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from coingecko_live import get_json, validate  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description="Capture a real SlipTrace sample")
    parser.add_argument("--wallet", required=True)
    parser.add_argument("--max-trades", type=int, default=10)
    parser.add_argument("--out", default="docs/live-sample-2026-12-05.json")
    args = parser.parse_args()
    wallet = validate(args.wallet)

    status, payload = get_json(
        "/onchain/networks/solana/wallets/"
        + urllib.parse.quote(wallet, safe="")
        + "/trades?limit=100"
    )
    if status != 200:
        raise SystemExit(f"wallet trades failed with HTTP {status}")
    all_trades = payload.get("data") or []
    if not all_trades:
        raise SystemExit("no trades returned for this wallet")
    trades = [(item.get("attributes") or {}) for item in all_trades[: max(1, args.max_trades)]]

    pools = []
    for trade in trades:
        pool = trade.get("pool_address")
        if pool and pool not in pools:
            pools.append(pool)

    candles_by_pool = {}
    for pool in pools:
        status, payload = get_json(
            "/onchain/networks/solana/pools/"
            + urllib.parse.quote(pool, safe="")
            + "/ohlcv/minute?aggregate=1&limit=1000&currency=usd"
        )
        if status != 200:
            print(f"warning: OHLCV for pool {pool} failed with HTTP {status}", file=sys.stderr)
            continue
        candles = (payload.get("data") or {}).get("attributes", {}).get("ohlcv_list") or []
        pool_trades = [t for t in trades if t.get("pool_address") == pool]
        times = [
            datetime.fromisoformat(t["block_timestamp"].replace("Z", "+00:00"))
            for t in pool_trades
            if t.get("block_timestamp")
        ]
        if not times:
            continue
        start = int(min(times).timestamp()) - 2 * 3600
        end = int(max(times).timestamp()) + 60
        kept = sorted([c for c in candles if start <= c[0] <= end], key=lambda c: c[0])
        if kept:
            candles_by_pool[pool] = kept

    sample = {
        "captured_at_utc": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "source": "CoinGecko Onchain API (pro-api.coingecko.com), Analyst plan",
        "wallet": wallet,
        "wallet_trades_examined": len(all_trades),
        "trades": trades,
        "ohlcv_minute_by_pool": candles_by_pool,
        "candle_note": "Each candle is [timestampSeconds, open, high, low, close, volumeUsd] in USD.",
        "trade_note": "Each trade is the verbatim attributes object from the wallet-trades endpoint.",
    }
    out = Path(__file__).resolve().parent.parent / args.out
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(sample, indent=2, sort_keys=True))
    print(
        json.dumps(
            {
                "out": str(out),
                "wallet": wallet,
                "trades_kept": len(trades),
                "pools": pools,
                "pools_with_candles": list(candles_by_pool),
                "candles_kept": {p: len(c) for p, c in candles_by_pool.items()},
                "trade_window": [
                    min(t["block_timestamp"] for t in trades),
                    max(t["block_timestamp"] for t in trades),
                ],
            },
            indent=2,
            sort_keys=True,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
