"""Independent, offline verification of the deciding Test W result, using the saved candles.

Run 'python -B research/scripts/weather-forecast/recheck.py [test-w directory]'.
There are no project imports. Money, model probabilities, boundaries and pool errors
remain rational numbers until the published summary is formatted.
"""

import argparse
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from fractions import Fraction
import gzip
import json
import math
from pathlib import Path
from statistics import stdev


DATA = Path("C:/Users/Ryanp/Projects/research-ideas-data/weather-forecast/test-w")
START = date(2026, 9, 1)
FIRST_TRADE = date(2026, 10, 1)
LAST_TRADE = date(2026, 12, 9)
SECOND_HALF = date(2026, 11, 5)
ONE_DAY = timedelta(days=1)


def rows(path):
    with path.open(encoding="utf-8-sig") as handle:
        for line in handle:
            yield json.loads(line, parse_float=Fraction)


def utc_clock(day, hour):
    return datetime(day.year, day.month, day.day, hour, tzinfo=timezone.utc)


def instant(value):
    if not value:
        return None
    stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if stamp.utcoffset() is None:
        raise ValueError(f"Availability time lacks a time zone: {value}")
    return stamp


def station_inputs(data):
    forecasts = {}
    card_slots = set()
    for card in rows(data / "cards.jsonl"):
        if card["cycle"] != "07":
            continue
        day = date.fromisoformat(card["date"])
        key = (day, card["station"])
        if key in card_slots:
            raise ValueError(f"Duplicate 07Z card slot: {key}")
        card_slots.add(key)
        if not START <= day <= LAST_TRADE:
            raise ValueError(f"Card outside declared period: {key}")
        percentiles = [card[k] for k in ("p10", "p50", "p90")]
        published = instant(card["last_modified"])
        eligible = (all(p is not None for p in percentiles)
                    and instant(card["run"]) == utc_clock(day, 7)
                    and published is not None and published < utc_clock(day, 10))
        if eligible != (card["status"] == "ok"):
            raise ValueError(f"07Z eligibility differs from card projection: {key}")
        if eligible:
            low, median, high = map(Fraction, percentiles)
            forecasts[key] = (median, max(Fraction(1), (high - low) / Fraction("2.563")))

    station_ids = {station for _, station in card_slots}
    expected_slots = {
        (START + i * ONE_DAY, station)
        for i in range((LAST_TRADE - START).days + 1)
        for station in station_ids
    }
    if len(station_ids) != 24 or card_slots != expected_slots:
        raise ValueError("The 100-date, 24-station 07Z card manifest is incomplete")

    errors = defaultdict(dict)
    for filename in ("highs.jsonl", "highs-earlier.jsonl"):
        for row in rows(data / filename):
            key = (date.fromisoformat(row["date"]), row["station"])
            if row["high"] is None or key not in forecasts:
                continue
            issued = instant(row["issued"])
            if issued is None:
                raise ValueError(f"Full-day high lacks an issue timestamp: {key}")
            median, spread = forecasts[key]
            z = (Fraction(row["high"]) - median) / spread
            if issued in errors[key] and errors[key][issued] != z:
                raise ValueError(f"Conflicting full-day highs at the same issue time: {key}")
            errors[key][issued] = z
    return forecasts, errors


def pool_at(day, errors):
    cutoff = utc_clock(day, 10)
    last_climate_day = day - 2 * ONE_DAY
    pool = Counter()
    for (climate_day, _), editions in errors.items():
        if climate_day <= last_climate_day:
            latest = max((stamp for stamp in editions if stamp <= cutoff), default=None)
            if latest is not None:
                pool[editions[latest]] += 1
    return pool


def candles(data, markets):
    """Independently select both closes from the actual same-minute API row."""
    latest = {}
    seen = set()
    archives = sorted((data / "kalshi-candles").glob("*/*.json.gz"))
    if not archives:
        raise ValueError("No saved Kalshi response bodies")
    for path in archives:
        day = date.fromisoformat(path.parent.name)
        end = int(utc_clock(day, 10).timestamp())
        with gzip.open(path, "rt", encoding="utf-8") as handle:
            response = json.load(handle, parse_float=Fraction)
        if "markets" in response:
            books = ((group["market_ticker"], group["candlesticks"])
                     for group in response["markets"])
        else:
            ticker = path.name.removesuffix(".json.gz").removeprefix("single-")
            if response.get("ticker") != ticker:
                raise ValueError(f"Single-market candle response misidentifies its market: {path}")
            books = [(ticker, response["candlesticks"])]
        for ticker, bars in books:
            if ticker not in markets or markets[ticker]["date"] != day.isoformat():
                raise ValueError(f"Unmapped archived market: {ticker} ({path})")
            seen.add(ticker)
            for bar in bars:
                stamp = bar["end_period_ts"]
                if not end - 3600 < stamp <= end:
                    continue
                sides = [bar.get(name) or {} for name in ("yes_bid", "yes_ask")]
                closes = [side.get("close_dollars", side.get("close")) for side in sides]
                if any(value is None for value in closes):
                    continue
                bid, ask = map(Fraction, closes)
                if not (0 <= bid <= 1 and 0 <= ask <= 1):
                    raise ValueError(f"Unexpected dollar quote for {ticker} at {stamp}")
                quote = (stamp, bid, ask)
                previous = latest.get(ticker)
                if previous and previous[0] == stamp and previous != quote:
                    raise ValueError(f"Conflicting close at {stamp} for {ticker}")
                if previous is None or previous[0] < stamp:
                    latest[ticker] = quote

    if seen != markets.keys():
        missing = sorted(markets.keys() - seen)
        raise ValueError(f"No raw candle response names {len(missing)} markets: {missing[:8]}")

    # This integrity check does not supply inputs to the independent statistic.
    projected = set()
    for row in rows(data / "quotes.jsonl"):
        ticker = row["ticker"]
        if ticker in projected or ticker not in markets or row["date"] != markets[ticker]["date"]:
            raise ValueError(f"Quote index does not match market inventory for {ticker}")
        projected.add(ticker)
        quote = row["morning"]
        expected = (quote["end_ts"], Fraction(quote["bid"]), Fraction(quote["ask"])) if quote else None
        if latest.get(ticker) != expected:
            raise ValueError(f"Raw candles and selected quote differ for {ticker}")
    if projected != markets.keys():
        raise ValueError("Incomplete quote index")
    return latest, len(archives), len(seen)


def hit(high, market):
    kind = market["strike_type"]
    if kind == "greater":
        return high > Fraction(market["floor_strike"])
    if kind == "less":
        return high < Fraction(market["cap_strike"])
    if kind == "between":
        return Fraction(market["floor_strike"]) <= high <= Fraction(market["cap_strike"])
    raise ValueError(f"Unknown strike type: {kind}")


def yes_payout(market):
    result = market["result"]
    if result == "yes":
        return Fraction(1)
    if result == "no":
        return Fraction(0)
    if result == "scalar" and market.get("settlement_value_dollars") is not None:
        payout = Fraction(market["settlement_value_dollars"])
        if not 0 <= payout <= 1:
            raise ValueError(f"Scalar payout outside [0, 1] for {market['ticker']}")
        return payout
    return None


def net_if_signaled(chance, price, payoff):
    fee = Fraction(math.ceil(700 * price * (1 - price)), 10_000)
    if chance - price - fee < Fraction(3, 100):
        return None
    return payoff - price - fee


def headline(data):
    forecasts, errors = station_inputs(data)
    markets = {}
    by_date_station = defaultdict(list)
    for market in rows(data / "markets.jsonl"):
        ticker = market["ticker"]
        day = date.fromisoformat(market["date"])
        if ticker in markets or not FIRST_TRADE <= day <= LAST_TRADE:
            raise ValueError(f"Duplicate or out-of-period market: {ticker}")
        markets[ticker] = market
        by_date_station[day, market["station"]].append(market)
    quotes, archives, archived_markets = candles(data, markets)
    sums = {}
    counts = Counter()
    pool_sizes = {}
    day = FIRST_TRADE
    while day <= LAST_TRADE:
        sums[day] = Fraction(0)
        pool = pool_at(day, errors)
        size = pool.total()
        pool_sizes[day] = size
        for (market_day, station), group in by_date_station.items():
            if market_day != day or size < 500 or (day, station) not in forecasts:
                continue
            median, spread = forecasts[day, station]
            counts_by_high = Counter()
            for z, multiplicity in pool.items():
                integer_high = math.floor(median + spread * z + Fraction(1, 2))
                counts_by_high[integer_high] += multiplicity
            for market in group:
                quote = quotes.get(market["ticker"])
                payout = yes_payout(market)
                if quote is None or payout is None:
                    continue
                satisfied = sum(n for h, n in counts_by_high.items() if hit(h, market))
                chance = Fraction(satisfied, size)
                _, bid, ask = quote
                yes = net_if_signaled(chance, ask, payout)
                no = net_if_signaled(1 - chance, 1 - bid, 1 - payout)
                for amount in (yes, no):
                    if amount is not None:
                        counts[day] += 1
                        sums[day] += amount
        day += ONE_DAY

    n = len(sums)
    trades = counts.total()
    total = sum(sums.values())
    deviation = stdev(sums.values())
    t_value = float(total / n) * math.sqrt(n) / deviation if deviation else None
    mean = total / trades if trades else None
    first = sum(value for d, value in sums.items() if d < SECOND_HALF)
    second = total - first
    return {
        "trades": trades,
        "mean_net_dollars": float(mean) if mean is not None else None,
        "mean_net_cents": float(100 * mean) if mean is not None else None,
        "daily_t": t_value,
        "first_half_dollars": float(first),
        "second_half_dollars": float(second),
        "total_net_dollars": float(total),
        "pass": (trades >= 300 and mean is not None and mean >= Fraction(2, 100)
                 and t_value is not None and t_value >= 2.5 and first > 0 and second > 0),
        "raw_candle_responses": archives,
        "markets_returned_in_raw_candles": archived_markets,
        "markets_with_morning_close": len(quotes),
        "dates": [{"date": d.isoformat(), "trades": counts[d], "net_dollars": float(value),
                   "pool_size": pool_sizes[d]} for d, value in sums.items()],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, nargs="?", default=DATA)
    data = parser.parse_args().directory
    result = headline(data)
    (data / "recheck.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in result.items() if k != "dates"}, indent=2))
