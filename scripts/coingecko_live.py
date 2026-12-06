#!/usr/bin/env python3
"""SlipTrace live CoinGecko reads (server-side only).

Uses the registered custom.coingecko connection via the dynamic-credential
surrogate, exactly like the Absorb helper. This script never reads, prints,
stores, or accepts the real API key. It only calls pro-api.coingecko.com,
with redirects disabled, and prints bounded JSON summaries of public
market-data responses.

Commands:
  wallet-trades --address <wallet> [--limit N]
  pool-trades   --address <pool>   [--limit N]
  pool-ohlcv    --address <pool> --timeframe minute|hour [--limit N]
  pool          --address <pool>
"""

import argparse
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request, read_json_response

BASE_URL = "https://pro-api.coingecko.com/api/v3"
ALLOWED_HOSTS = ["pro-api.coingecko.com"]
ADDR_RE = re.compile(r"^[1-9A-HJ-NP-Za-km-z]{32,44}$")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise RuntimeError("redirect refused, verify the endpoint")


class HelperError(RuntimeError):
    def __init__(self, message, status=None, body=None):
        super().__init__(message)
        self.status = status
        self.body = body


def get_json(path):
    request = urllib.request.Request(
        BASE_URL + path,
        headers={"Accept": "application/json"},
        method="GET",
    )
    add_surrogate_to_request(request, "custom.coingecko", allowed_hosts=ALLOWED_HOSTS)
    opener = urllib.request.build_opener(NoRedirect())
    try:
        with opener.open(request, timeout=30) as response:
            return response.status, read_json_response(response)
    except urllib.error.HTTPError as exc:
        raw = exc.read(2000)
        body = raw.decode("utf-8", errors="replace").strip()
        raise HelperError(
            f"CoinGecko request failed with HTTP {exc.code}",
            status=exc.code,
            body=body[:1000],
        ) from None
    except Exception as exc:
        raise HelperError(f"CoinGecko request failed: {exc}") from None


def validate(address):
    if not ADDR_RE.fullmatch(address or ""):
        raise HelperError("address must be a Solana base58 address")
    return address


def present(value):
    return value is not None and value != ""


def trade_summary(trade):
    attrs = trade.get("attributes") if isinstance(trade, dict) else None
    attrs = attrs if isinstance(attrs, dict) else {}
    return {
        "tx_hash": attrs.get("tx_hash"),
        "tx_from_address": attrs.get("tx_from_address"),
        "kind": attrs.get("kind"),
        "block_timestamp": attrs.get("block_timestamp"),
        "volume_in_usd": attrs.get("volume_in_usd"),
        "price_from_in_usd": attrs.get("price_from_in_usd"),
        "price_to_in_usd": attrs.get("price_to_in_usd"),
        "from_token_amount": attrs.get("from_token_amount"),
        "to_token_amount": attrs.get("to_token_amount"),
        "fields_present": {
            "tx_hash": present(attrs.get("tx_hash")),
            "tx_from_address": present(attrs.get("tx_from_address")),
            "kind": present(attrs.get("kind")),
            "block_timestamp": present(attrs.get("block_timestamp")),
            "volume_in_usd": present(attrs.get("volume_in_usd")),
            "price_from_in_usd": present(attrs.get("price_from_in_usd")),
            "price_to_in_usd": present(attrs.get("price_to_in_usd")),
            "from_token_amount": present(attrs.get("from_token_amount")),
            "to_token_amount": present(attrs.get("to_token_amount")),
        },
        "attribute_keys": sorted(attrs.keys()),
    }


def trades_summary(status, payload, label):
    data = payload.get("data") if isinstance(payload, dict) else None
    trades = data if isinstance(data, list) else []
    return {
        "http_status": status,
        "trade_count": len(trades),
        "trades_returned_in_summary": min(len(trades), 5),
        "trades": [trade_summary(t) for t in trades[:5]],
    }


def main():
    parser = argparse.ArgumentParser(description="SlipTrace live CoinGecko reads")
    sub = parser.add_subparsers(dest="command", required=True)

    wt = sub.add_parser("wallet-trades")
    wt.add_argument("--address", required=True)
    wt.add_argument("--limit", type=int, default=10)

    pt = sub.add_parser("pool-trades")
    pt.add_argument("--address", required=True)
    pt.add_argument("--limit", type=int, default=10)

    oh = sub.add_parser("pool-ohlcv")
    oh.add_argument("--address", required=True)
    oh.add_argument("--timeframe", choices=("minute", "hour"), required=True)
    oh.add_argument("--limit", type=int, default=10)

    pl = sub.add_parser("pool")
    pl.add_argument("--address", required=True)

    args = parser.parse_args()
    address = validate(args.address)

    if args.command == "wallet-trades":
        path = (
            "/onchain/networks/solana/wallets/"
            + urllib.parse.quote(address, safe="")
            + "/trades?limit="
            + str(max(1, min(args.limit, 100)))
        )
        status, payload = get_json(path)
        result = trades_summary(status, payload, "wallet")
        result["wallet"] = address
    elif args.command == "pool-trades":
        path = (
            "/onchain/networks/solana/pools/"
            + urllib.parse.quote(address, safe="")
            + "/trades?limit="
            + str(max(1, min(args.limit, 100)))
        )
        status, payload = get_json(path)
        result = trades_summary(status, payload, "pool")
        result["pool"] = address
    elif args.command == "pool-ohlcv":
        path = (
            "/onchain/networks/solana/pools/"
            + urllib.parse.quote(address, safe="")
            + "/ohlcv/"
            + args.timeframe
            + "?aggregate=1&limit="
            + str(max(1, min(args.limit, 1000)))
            + "&currency=usd"
        )
        status, payload = get_json(path)
        data = payload.get("data") if isinstance(payload, dict) else None
        attrs = data.get("attributes") if isinstance(data, dict) else None
        attrs = attrs if isinstance(attrs, dict) else {}
        ohlcv = attrs.get("ohlcv_list") if isinstance(attrs.get("ohlcv_list"), list) else []
        result = {
            "http_status": status,
            "pool": address,
            "timeframe": args.timeframe,
            "candle_count": len(ohlcv),
            "attribute_keys": sorted(attrs.keys()),
            "first_candle": ohlcv[0] if ohlcv else None,
            "last_candle": ohlcv[-1] if ohlcv else None,
        }
    else:  # pool
        path = "/onchain/networks/solana/pools/" + urllib.parse.quote(address, safe="")
        status, payload = get_json(path)
        data = payload.get("data") if isinstance(payload, dict) else None
        attrs = data.get("attributes") if isinstance(data, dict) else None
        attrs = attrs if isinstance(attrs, dict) else {}
        result = {
            "http_status": status,
            "pool": address,
            "name": attrs.get("name"),
            "base_token_price_usd": attrs.get("base_token_price_usd"),
            "quote_token_price_usd": attrs.get("quote_token_price_usd"),
            "reserve_in_usd": attrs.get("reserve_in_usd"),
            "attribute_keys": sorted(attrs.keys()),
        }

    print(json.dumps(result, indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except HelperError as exc:
        error = {"error": str(exc)}
        if exc.status is not None:
            error["http_status"] = exc.status
        if exc.body:
            error["body_summary"] = exc.body
        print(json.dumps(error, indent=2, sort_keys=True), file=sys.stderr)
        raise SystemExit(1)
