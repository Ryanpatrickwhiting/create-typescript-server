"""Project local Kalshi event metadata and tape timestamps onto UTC hours. No network."""

import argparse
import json
import re
from collections import Counter, defaultdict
from datetime import UTC, date, datetime, timedelta
from pathlib import Path


def summarize_schedule(events):
    schedule = defaultdict(Counter)
    open_at_decision = Counter()
    for event in events:
        day = date.fromisoformat(event["date"])
        midnight = datetime.combine(day, datetime.min.time(), UTC)
        for market in event["markets"]:
            start = datetime.fromisoformat(market["open"])
            end = datetime.fromisoformat(market["close"])
            for field, instant in (("open", start), ("close", end)):
                offset = (instant.date() - day).days
                when = f"D{offset:+} {instant:%H:%M:%S} UTC"
                schedule[event["series"]][f"{field} {when}"] += 1
            for hour in (0, 10):
                if start <= midnight + timedelta(hours=hour) < end:
                    open_at_decision[f"{hour:02}:00 UTC"] += 1
    return {
        "first_event_day": min(e["date"] for e in events),
        "last_event_day": max(e["date"] for e in events),
        "city_days": len(events),
        "markets": sum(len(e["markets"]) for e in events),
        "open_at_decision": open_at_decision,
        "by_series": schedule,
    }


def summarize_tapes(directory, event_days, *, full_history=False):
    # Pick out only the numeric timestamp properties. Do not decode trade records.
    trade_timestamp = re.compile(rb'"ts"\s*:\s*(\d+)')
    min_timestamp = re.compile(rb'"minTs"\s*:\s*(\d+)')
    all_hours = Counter()
    day_hours = Counter()
    covered_at_decision = {"00:00 UTC": 0, "10:00 UTC": 0}
    before_cutoff = Counter()
    active_at_hour = Counter()
    dates = set()
    series = set()
    files = empty = 0
    for filename in sorted(directory.glob("*.json")):
        event = filename.stem.rsplit("-", 1)[0]
        event_midnight = datetime.fromisoformat(event_days[event]).replace(tzinfo=UTC)
        dates.add(event_days[event])
        series.add(event.rsplit("-", 1)[0])
        data = filename.read_bytes()
        if not full_history:
            earliest_requested = int(min_timestamp.search(data).group(1))
        for hour in (0, 10):
            cutoff = event_midnight + timedelta(hours=hour)
            if full_history or earliest_requested <= cutoff.timestamp():
                covered_at_decision[f"{hour:02}:00 UTC"] += 1
        observations = 0
        active_hours = set()
        cutoff_10 = event_midnight + timedelta(hours=10)
        for match in trade_timestamp.finditer(data):
            timestamp = datetime.fromtimestamp(int(match.group(1)) / 1000, UTC)
            all_hours[timestamp.hour] += 1
            if timestamp < event_midnight:
                before_cutoff[0] += 1
            if timestamp < cutoff_10:
                before_cutoff[10] += 1
            if timestamp.date() == event_midnight.date():
                day_hours[timestamp.hour] += 1
                active_hours.add(timestamp.hour)
            observations += 1
        active_at_hour.update(active_hours)
        empty += observations == 0
        files += 1
    return {
        "files": files,
        "empty_files": empty,
        "first_event_day": min(dates),
        "last_event_day": max(dates),
        "series_count": len(series),
        "requested_history_includes_decision": covered_at_decision,
        "trades_before_decision": {f"{h:02}:00 UTC": before_cutoff[h] for h in (0, 10)},
        "files_with_trade_within_hour_beginning_at_decision": {
            f"{h:02}:00 UTC": active_at_hour[h] for h in (0, 10)
        },
        "trades": sum(all_hours.values()),
        "all_utc_dates_hours_00_to_23": [all_hours[i] for i in range(24)],
        "event_utc_date_hours_00_to_23": [day_hours[i] for i in range(24)],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("weather_lag", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    events = json.loads((args.weather_lag / "events.json").read_bytes())["events"]
    event_days = {e["event"]: e["date"] for e in events}
    result = {
        "schedule": summarize_schedule(events),
        "trade_prints": summarize_tapes(args.weather_lag / "tapes", event_days),
        "full_tape_trade_prints": summarize_tapes(
            args.weather_lag / "tapes-full", event_days, full_history=True
        ),
    }
    args.output.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
