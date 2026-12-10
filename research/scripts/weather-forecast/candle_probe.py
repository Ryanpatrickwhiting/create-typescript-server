"""Public market metadata and time-specific candle existence. Run with python -B.

    python -B candle_probe.py index
    python -B candle_probe.py sample

Index checks both listing routes and checkpoints one predetermined sample per
selected series. Sample assembles those checkpoints and tests opposite routes
for one ticker on each side of the cutoff. The index retains only calendar
dates, identifiers, time fields, market status and named rule sources. Candle
checkpoints retain only response metadata and whether each close was non-null.
"""

import argparse
import json
import re
from datetime import date, datetime, time, timedelta, timezone

from wf_http import DATA, get


API = "https://api.elections.kalshi.com/trade-api/v2"
FIRST = date(2026, 9, 1)
LAST = date(2026, 12, 9)
DAYS = (LAST - FIRST).days + 1
SERIES_FILE = DATA.parent / "weather-lag" / "series.json"
INDEX = DATA / "candle-index.json"
RESULT = DATA / "candle-sample.json"


def midnight(day):
    return int(datetime.combine(day, time.min, tzinfo=timezone.utc).timestamp())


def decode_day(event):
    try:
        return datetime.strptime(event.rsplit("-", 1)[1], "%y%b%d").date()
    except (IndexError, ValueError):
        return None


def named_source(text):
    if "The Weather Company" in text:
        return "The Weather Company"
    if "National Weather Service" in text or "NWS" in text:
        return "National Weather Service"
    return "unidentified"


def fetch(path, params=None):
    response = get(API + path, params=params)
    response.raise_for_status()
    return response.json()


def project_market(market, route):
    rules = market.get("rules_primary") or ""
    return {
        "ticker": market["ticker"],
        "route": route,
        "status": market.get("status"),
        "settled": market.get("settlement_ts"),
        "open": market.get("open_time"),
        "close": market.get("close_time"),
        "source": named_source(rules),
        "cli": sorted(set(re.findall(r"\bCLI[A-Z]{3}\b", rules))),
    }


def build_index(cutoff=None):
    cutoff = cutoff or fetch("/historical/cutoff")["market_settled_ts"]
    series = sorted(row["ticker"] for row in json.loads(SERIES_FILE.read_bytes())
                    if row.get("event") and re.search(r"\(CLI[A-Z]{3}\)", row.get("rules_primary") or ""))
    events = {}
    pages = {}
    oldest_archived = {}
    overlapping = {}
    for symbol in series:
        checkpoint = DATA / f"candle-index-{symbol}.json"
        if checkpoint.exists():
            saved = json.loads(checkpoint.read_bytes())
            if saved["cutoff_utc"] != cutoff:
                raise RuntimeError("A saved listing was collected under another archive cutoff")
            events.update(saved["events"])
            oldest_archived[symbol] = saved["oldest_archive_date"]
            overlapping[symbol] = saved["overlap"]
            pages[symbol] = {"live_events": 1, "historical_markets": 1}
            continue
        series_events = {}
        live = fetch("/events", {"series_ticker": symbol, "status": "settled",
                                 "with_nested_markets": "true", "limit": 200,
                                 "min_close_ts": midnight(FIRST) - 86400})
        if live.get("cursor"):
            raise RuntimeError(f"{symbol} live listing needs pagination")
        for item in live["events"]:
            day = decode_day(item["event_ticker"])
            if day is None or not FIRST <= day <= LAST:
                continue
            series_events[item["event_ticker"]] = [project_market(m, "live") for m in item.get("markets") or []]
        archive = fetch("/historical/markets", {"series_ticker": symbol, "limit": 1000})
        archive_days = []
        for market in archive.get("markets") or []:
            event = market["event_ticker"]
            day = decode_day(event)
            if day is None:
                continue
            archive_days.append(day)
            if FIRST <= day <= LAST:
                series_events.setdefault(event, []).append(project_market(market, "archive"))
        oldest = min(archive_days, default=None)
        if archive.get("cursor") and (oldest is None or oldest >= FIRST):
            raise RuntimeError(f"{symbol} historical listing needs pagination")
        oldest_archived[symbol] = oldest.isoformat() if oldest else None
        pages[symbol] = {"live_events": 1, "historical_markets": 1}
        overlap = []
        for event, items in series_events.items():
            unique = {}
            for market in items:
                ticker = market["ticker"]
                if ticker in unique:
                    overlap.append(ticker)
                    if market["settled"] and datetime.fromisoformat(market["settled"]) < datetime.fromisoformat(cutoff):
                        unique[ticker] = market
                else:
                    unique[ticker] = market
            series_events[event] = list(unique.values())
        overlapping[symbol] = overlap
        checkpoint.write_text(json.dumps({"cutoff_utc": cutoff, "events": series_events, "overlap": overlap,
                                          "oldest_archive_date": oldest_archived[symbol]}, separators=(",", ":")),
                              encoding="utf-8")
        events.update(series_events)
        print(symbol, sum(map(len, series_events.values())), "overlap", len(overlap), flush=True)
        i = series.index(symbol)
        if i < 20:
            day = FIRST + timedelta(days=round(i * (DAYS - 1) / 19))
            event = symbol + "-" + day.strftime("%y%b%d").upper()
            settled = sorted((m for m in series_events.get(event, []) if m["status"] == "finalized"),
                             key=lambda m: m["ticker"])
            if settled:
                check_sample(i, day, settled[i % len(settled)])
    index = {"cutoff_utc": cutoff, "series": series, "events": events, "listing_pages": pages,
             "oldest_historical_event_returned": oldest_archived, "overlap": overlapping}
    INDEX.write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")


def presence(candles, target):
    rows = [c for c in candles if c.get("end_period_ts") == target]
    if len(rows) > 1:
        raise RuntimeError("Ambiguous duplicate end time")
    fields = {}
    for side in ("yes_bid", "yes_ask"):
        offer = (rows[0].get(side) or {}) if rows else {}
        fields[side] = any(offer.get(key) is not None for key in ("close_dollars", "close"))
    return {"candle": bool(rows), **fields}


def endpoint(ticker, route):
    if route == "archive":
        return f"/historical/markets/{ticker}/candlesticks"
    return f"/series/{ticker.split('-')[0]}/markets/{ticker}/candlesticks"


def request_window(ticker, route, day):
    start = midnight(day)
    params = {"period_interval": 1, "start_ts": start - 60, "end_ts": start + 36000}
    response = get(API + endpoint(ticker, route), params=params)
    if response.status_code != 200:
        return {"http": response.status_code, "url": response.url}
    candles = response.json().get("candlesticks") or []
    return {"http": 200, "url": response.url, "any": bool(candles), "bars": len(candles),
            "quote_field_names": {side: sorted({key for c in candles for key in (c.get(side) or {})})
                                  for side in ("yes_bid", "yes_ask")},
            "00": presence(candles, start), "10": presence(candles, start + 36000)}


def check_sample(i, day, market):
    checkpoint = DATA / f"candle-sample-{i:02d}.json"
    if checkpoint.exists():
        previous = json.loads(checkpoint.read_bytes())
        if previous["ticker"] != market["ticker"]:
            raise RuntimeError("Selected ticker differs from previous check")
        return previous
    row = {"date": day.isoformat(), "ticker": market["ticker"], "route": market["route"],
           **request_window(market["ticker"], market["route"], day)}
    checkpoint.write_text(json.dumps(row, indent=2), encoding="utf-8")
    return row


def sample():
    index = json.loads(INDEX.read_bytes())
    series, events = index["series"], index["events"]
    samples = []
    for i in range(20):
        day = FIRST + timedelta(days=round(i * (DAYS - 1) / 19))
        for offset in range(len(series)):
            symbol = series[(i + offset) % len(series)]
            event = symbol + "-" + day.strftime("%y%b%d").upper()
            settled = sorted((m for m in events.get(event, []) if m["status"] == "finalized"),
                             key=lambda m: m["ticker"])
            if settled:
                break
        if not settled:
            raise RuntimeError(f"No finalized market found for {day}")
        market = settled[i % len(settled)]
        samples.append(check_sample(i, day, market))
    controls = []
    for route in ("archive", "live"):
        row = next(row for row in samples if row["route"] == route)
        other = "live" if route == "archive" else "archive"
        controls.append({"date": row["date"], "ticker": row["ticker"], "route": other,
                         **request_window(row["ticker"], other, date.fromisoformat(row["date"]))})
    RESULT.write_text(json.dumps({"sample": samples, "opposite_route_controls": controls}, indent=2),
                      encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["index", "sample"])
    parser.add_argument("--cutoff", help="Reuse an already fetched market_settled_ts without another HTTP request")
    args = parser.parse_args()
    if args.action == "index":
        build_index(args.cutoff)
    else:
        sample()
