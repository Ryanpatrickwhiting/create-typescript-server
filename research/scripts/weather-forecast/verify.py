"""Print feasibility counts from the saved projections. Uses no network."""
from collections import Counter
from contextlib import closing
from datetime import datetime
import json
from pathlib import Path
import sqlite3
from urllib.parse import urlsplit

DATA = Path(__file__).resolve().parents[4] / "research-ideas-data" / "weather-forecast"


def read(name):
    return json.loads((DATA / name).read_bytes())


def forecast_counts():
    for product in ("p", "s"):
        records = read(f"blend_cloud_{product}.json")
        for hour in sorted({r["issue"][11:13] for r in records}):
            runs = [r for r in records if r["issue"][11:13] == hour]
            lag = [r["lag_seconds"] for r in runs]
            timely = sum(datetime.fromisoformat(r["public_object_stamp"]) <
                         datetime.fromisoformat(r["decision"]) for r in runs)
            fields = sum(sum(r["stations"].values()) for r in runs)
            print(f"NB{product.upper()} {hour}Z: {timely}/{len(runs)} objects before decision, "
                  f"{fields} populated station columns, lag {min(lag)}..{max(lag)} seconds")


def market_counts():
    index = read("candle-index.json")
    markets = {m["ticker"]: m for event in index["events"].values() for m in event}
    print("Markets:", len(markets), "events:", len({t.rsplit("-", 1)[0] for t in markets}),
          "routes:", Counter(m["route"] for m in markets.values()))
    sample = read("candle-sample.json")["sample"]
    populated = {hour: {r["ticker"] for r in sample if r[hour]["yes_bid"] and r[hour]["yes_ask"]}
                 for hour in ("00", "10")}
    print("Candle windows:", sum(r["any"] for r in sample), "with closes at 00Z / 10Z / both:",
          len(populated["00"]), len(populated["10"]), len(populated["00"] & populated["10"]))
    for label, counts in read("hours.json").items():
        if "all_utc_dates_hours_00_to_23" in counts:
            hours = counts["all_utc_dates_hours_00_to_23"]
            print(label, "trades:", sum(hours), "busiest UTC hour:", hours.index(max(hours)))


def request_counts():
    with closing(sqlite3.connect((DATA / "requests.sqlite").as_uri() + "?mode=ro", uri=True)) as db:
        calls = db.execute("SELECT url, utc FROM calls ORDER BY utc").fetchall()
    previous = {}
    gaps = []
    for url, utc in calls:
        host = urlsplit(url).hostname
        now = datetime.fromisoformat(utc)
        if host in previous:
            gaps.append((now - previous[host]).total_seconds())
        previous[host] = now
    print(f"HTTP attempts: {len(calls)}, hosts: {len(previous)}, shortest same-host gap: {min(gaps):.6f}s")


if __name__ == "__main__":
    forecast_counts()
    market_counts()
    request_counts()
