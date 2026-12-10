"""Audit station IDs and named sources in the two saved Kalshi metadata files."""

import json
import re
from collections import Counter
from datetime import date, timedelta
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3].parent / "research-ideas-data"
RULE_STATION = re.compile(r"recorded at (.*?) \((CLI[A-Z]{3})\)")
RULE_SOURCE = re.compile(r"according to (.*?), then")
CAUTION = "Use caution when interpreting preliminary Weather Company readings."
SOURCE_EXCERPT = "according to The Weather Company, then the market resolves to Yes."


def extract():
    cached = ROOT / "weather-lag"
    series = json.loads((cached / "series.json").read_bytes())
    events = json.loads((cached / "events.json").read_bytes())
    by_series = {}
    for item in series:
        primary = item.get("rules_primary", "")
        station = RULE_STATION.search(primary)
        if not station or not item["ticker"].startswith("KXHIGH"):
            continue
        city, cli = station.groups()
        by_series[item["ticker"]] = {
            "city": city,
            "cli_in_series": cli,
            "icao_in_prior_weather_study": "K" + cli[3:],
            "series_sample_market": item["markets"][0]["ticker"],
            "series_source": item["sources"],
            "series_contract_url": item["contract_url"],
            "short_secondary_sentence_present": CAUTION in item["rules_secondary"],
            "primary_excerpt_present": SOURCE_EXCERPT in primary,
            "event_dates": set(),
            "event_cli_counts": Counter(),
            "event_rule_source_counts": Counter(),
        }

    for event in events["events"]:
        row = by_series[event["series"]]
        row["event_dates"].add(event["date"])
        for market in event["markets"]:
            # Of market payload fields only the rule is accessed.
            rule = market["rules"]
            station = RULE_STATION.search(rule)
            source = RULE_SOURCE.search(rule)
            row["event_cli_counts"][station[2] if station else "unparsed"] += 1
            row["event_rule_source_counts"][source[1] if source else "unparsed"] += 1

    first, last = (date.fromisoformat(events[k]) for k in ("first", "last"))
    days = {(first + timedelta(days=i)).isoformat() for i in range((last - first).days + 1)}
    for row in by_series.values():
        dates = row.pop("event_dates")
        row["event_count"] = len(dates)
        row["missing_event_dates"] = sorted(days - dates)

    return {
        "cached_event_dates_inclusive": [first.isoformat(), last.isoformat()],
        "series_short_secondary_sentence": CAUTION,
        "series_primary_excerpt": SOURCE_EXCERPT,
        "series": by_series,
    }


if __name__ == "__main__":
    result = extract()
    target = ROOT / "weather-forecast" / "stations.json"
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    for ticker, row in result["series"].items():
        print(ticker, row["city"], row["cli_in_series"], row["event_cli_counts"],
              row["missing_event_dates"])
