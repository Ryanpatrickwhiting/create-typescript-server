"""Summarize the saved identifiers, timestamps, and quote-presence flags offline."""

from collections import Counter, defaultdict
from datetime import datetime, timedelta
from math import ceil
import json

from candle_probe import DATA, INDEX, RESULT, FIRST, DAYS


def main():
    index = json.loads(INDEX.read_bytes())
    sample = json.loads(RESULT.read_bytes())["sample"] if RESULT.exists() else []
    listing = index["events"]
    series = index["series"]
    routes = Counter()
    statuses = Counter()
    daily_live = Counter()
    missing = defaultdict(list)
    counts = Counter()
    source_station = defaultdict(lambda: defaultdict(list))
    blank_market_events = []
    bad_settled_route = []
    observations = []
    cutoff = datetime.fromisoformat(index["cutoff_utc"])
    for i in range(DAYS):
        day = FIRST + timedelta(days=i)
        for s in series:
            event = s + "-" + day.strftime("%y%b%d").upper()
            items = listing.get(event) or []
            if not items:
                missing[s].append(str(day))
                if event in listing:
                    blank_market_events.append(event)
                continue
            counts[len(items)] += 1
            signature = " | ".join(sorted({m["source"] + " " + (",".join(m["cli"]) or "(unidentified CLI)")
                                           for m in items}))
            source_station[s][signature].append(str(day))
            for m in items:
                routes[m["route"]] += 1
                statuses[m["status"]] += 1
                if m["route"] == "live":
                    daily_live[day] += 1
                if m["settled"]:
                    settled = datetime.fromisoformat(m["settled"])
                    expected_route = "archive" if settled < cutoff else "live"
                    if expected_route != m["route"]:
                        bad_settled_route.append(m["ticker"])
    for row in sample:
        observations.append([row["date"], row["ticker"], row["route"], row.get("any"), row.get("00"), row.get("10")])
    summary = {"window_days": DAYS, "routes": routes, "statuses": statuses, "market_counts_per_event": counts,
               "city_days": sum(counts.values()), "missing": missing, "events_with_zero_markets": blank_market_events,
               "unexpected_route_for_settlement_time": bad_settled_route,
               "source_station_dates": source_station, "cutoff_utc": index["cutoff_utc"],
               "cost_1_window_per_market": sum(routes.values()),
               "cost_live_batches_2_snapshots": 2 * sum(ceil(n / 100) for n in daily_live.values()),
               "cost_archive_1_window_per_market": routes["archive"],
               "sample": observations}
    (DATA / "candle-summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps({k: v for k, v in summary.items() if k not in ("source_station_dates", "missing", "sample")},
                     indent=2))
    for s, signatures in source_station.items():
        print(s, {key: (len(days), days[0], days[-1]) for key, days in signatures.items()})


if __name__ == "__main__":
    main()
