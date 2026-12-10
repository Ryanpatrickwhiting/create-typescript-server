"""Download the full Test W minute-candle windows. Resume from complete gzip responses."""

import argparse
from collections import Counter, defaultdict
from datetime import date, datetime, time, timezone
import gzip
import json
from time import monotonic, sleep

import requests

from w_transport import DATA, check_disk, get, progress


API = "https://api.elections.kalshi.com/trade-api/v2"
RAW = DATA / "kalshi-candles"
CUTOFF = DATA / "kalshi-cutoff.json"
FIRST = date(2026, 10, 1)
LAST = date(2026, 12, 9)
LIVE_BATCH = 15  # 660 one-minute periods times 15 tickers = 9,900 (limit 10,000).


def request(path, params=None):
    for attempt in range(3):
        check_disk()
        try:
            response = get(API + path, params=params, timeout=90)
            if response.status_code not in {429, 500, 502, 503, 504} or attempt == 2:
                response.raise_for_status()
                return response
            delay = max(3 ** attempt, int(response.headers.get("Retry-After", 0)))
        except (requests.Timeout, requests.ConnectionError):
            if attempt == 2:
                raise
            delay = 3 ** attempt
        sleep(delay)
    raise RuntimeError("Unreachable")


def cutoff_time():
    if not CUTOFF.exists():
        response = request("/historical/cutoff")
        data = response.json()
        datetime.fromisoformat(data["market_settled_ts"])
        CUTOFF.write_bytes(response.content)
    return datetime.fromisoformat(json.loads(CUTOFF.read_bytes())["market_settled_ts"])


def jobs(cutoff):
    groups = defaultdict(list)
    for file in sorted(DATA.parent.glob("candle-index-KX*.json")):
        for event, rows in json.loads(file.read_bytes())["events"].items():
            day = datetime.strptime(event.rsplit("-", 1)[1], "%y%b%d").date()
            if FIRST <= day <= LAST:
                for row in rows:
                    historic = datetime.fromisoformat(row["settled"]) < cutoff
                    groups[day, historic].append(row["ticker"])
    for (day, historic), tickers in sorted(groups.items()):
        step = 1 if historic else LIVE_BATCH
        ordered = sorted(tickers)
        if len(ordered) != len(set(ordered)):
            raise ValueError(f"Duplicate inventory for {day}")
        for i in range(0, len(ordered), step):
            yield day, historic, ordered[i:i + step]


def utc_start(day):
    return int(datetime.combine(day, time.min, tzinfo=timezone.utc).timestamp())


def raw_path(day, historic, tickers):
    filename = tickers[0] if historic else "batch-" + tickers[0] + "--" + tickers[-1]
    return RAW / day.isoformat() / (filename + ".json.gz")


def download(day, historic, tickers):
    target = raw_path(day, historic, tickers)
    if target.exists():
        return
    anchor = utc_start(day)
    params = {"period_interval": 1, "start_ts": anchor - 3600, "end_ts": anchor + 36000}
    if historic:
        route = f"/historical/markets/{tickers[0]}/candlesticks"
    else:
        route = "/markets/candlesticks"
        params["market_tickers"] = ",".join(tickers)
    response = request(route, params)
    payload = response.json()
    # Validate before checkpointing. Only an actual response proves its coverage.
    unpack(payload, historic, tickers)
    target.parent.mkdir(exist_ok=True, parents=True)
    partial = target.with_suffix(".tmp")
    with gzip.open(partial, "wb", compresslevel=4) as out:
        out.write(response.content)
    partial.replace(target)


def unpack(payload, historic, tickers):
    if historic:
        if payload["ticker"] != tickers[0] or not isinstance(payload["candlesticks"], list):
            raise ValueError(f"Unidentified historical candle response for {tickers}")
        return {tickers[0]: payload["candlesticks"]}
    rows = payload["markets"]
    candles = {market["market_ticker"]: market["candlesticks"] for market in rows}
    if len(candles) != len(rows) or candles.keys() - set(tickers):
        raise ValueError(f"Unexpected live batch identity for {tickers}")
    if any(not isinstance(value, list) for value in candles.values()):
        raise ValueError(f"Missing live candlestick list for {tickers}")
    return candles


def omitted_market(day, ticker, allow_network):
    """Reconcile a ticker absent from its successful batch using the individual live route."""
    path = RAW / day.isoformat() / ("single-" + ticker + ".json.gz")
    if not path.exists():
        if not allow_network:
            raise ValueError(f"Missing single-market reconciliation for {ticker}")
        anchor = utc_start(day)
        route = f"/series/{ticker.split('-')[0]}/markets/{ticker}/candlesticks"
        response = request(route, {"period_interval": 1, "start_ts": anchor - 3600,
                                   "end_ts": anchor + 36000})
        payload = response.json()
        if payload["ticker"] != ticker or not isinstance(payload["candlesticks"], list):
            raise ValueError(f"Unexpected single-market reconciliation for {ticker}")
        partial = path.with_suffix(".tmp")
        with gzip.open(partial, "wb", compresslevel=4) as out:
            out.write(response.content)
        partial.replace(path)
    with gzip.open(path, "rb") as src:
        payload = json.load(src)
    if payload["ticker"] != ticker:
        raise ValueError(f"Mismatched single-market reconciliation for {ticker}")
    return payload["candlesticks"]


def quote_row(day, ticker, candles, historic):
    anchor = utc_start(day)
    quotes = {"date": day.isoformat(), "ticker": ticker, "midnight": None, "morning": None}
    seen = set()
    key = "close" if historic else "close_dollars"  # Both schemas document these in dollars.
    for candle in candles:
        end = candle["end_period_ts"]
        if end in seen or end % 60:
            raise ValueError(f"Duplicate or unaligned candle {ticker} {end}")
        seen.add(end)
        if anchor - 3600 < end <= anchor:
            window = "midnight"
        elif anchor + 32400 < end <= anchor + 36000:
            window = "morning"
        else:
            continue
        closes = [(candle.get(side) or {}).get(key) for side in ("yes_bid", "yes_ask")]
        if None in closes:
            continue
        bid, ask = map(float, closes)
        if not (0 <= bid <= 1 and 0 <= ask <= 1):
            raise ValueError(f"Non-dollar price for {ticker}: {closes}")
        previous = quotes[window]
        if previous is None or end > previous["end_ts"]:
            quotes[window] = {"end_ts": end, "bid": bid, "ask": ask}
    return quotes


def extract(plan, allow_network=False):
    totals = Counter()
    counts_by_route = defaultdict(Counter)
    partial = DATA / "kalshi-quotes.tmp"
    with partial.open("w", encoding="utf-8", newline="\n") as out:
        for day, historic, tickers in plan:
            path = raw_path(day, historic, tickers)
            with gzip.open(path, "rb") as src:
                dataset = unpack(json.load(src), historic, tickers)
            for ticker in tickers:
                candles = (dataset[ticker] if ticker in dataset else
                           omitted_market(day, ticker, allow_network))
                row = quote_row(day, ticker, candles, historic)
                out.write(json.dumps(row, separators=(",", ":")) + "\n")
                route = counts_by_route["archive" if historic else "live"]
                route["omitted_from_batch"] += ticker not in dataset
                route["markets"] += 1
                route["bars"] += len(candles)
                route["markets_with_bars"] += bool(candles)
                for window in ("midnight", "morning"):
                    route[window] += row[window] is not None
                route["exact_10"] += bool(row["morning"] and
                                         row["morning"]["end_ts"] == utc_start(day) + 36000)
    partial.replace(DATA / "quotes.jsonl")
    for route in counts_by_route.values():
        totals.update(route)
    summary = {"requests_planned": len(plan), "routes": counts_by_route, "total": totals}
    (DATA / "kalshi-candle-coverage.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


def run(action):
    if action == "extract" and not CUTOFF.is_file():
        raise FileNotFoundError(f"Offline extraction requires the saved cutoff at {CUTOFF}")
    check_disk()
    plan = list(jobs(cutoff_time()))
    if action == "fetch":
        completed = 0
        start = monotonic()
        for day, historic, tickers in plan:
            download(day, historic, tickers)
            completed += 1
            if completed == 1 or completed % 40 == 0 or monotonic() - start > 180:
                progress(f"Kalshi candle responses {completed}/{len(plan)}, through {day}")
                start = monotonic()
    print(json.dumps(extract(plan, allow_network=action in {"fetch", "reconcile"}), indent=2))
    progress("Kalshi candle quote extraction complete")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("action", choices=("fetch", "reconcile", "extract"))
    run(cli.parse_args().action)
