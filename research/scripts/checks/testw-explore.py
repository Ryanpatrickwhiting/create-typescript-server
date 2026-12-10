"""Exploratory, after Test W failed (not part of the declared test): why did the market beat the model?
   python -I scripts/checks/testw-explore.py <test-w data dir>
For each city-day with a full set of 10:00 UTC prices: does the outcome land in the bucket the market
prices highest, or in the bucket holding NOAA's median? And how often does the market's 90%+ call hold?"""
import gzip, json, os, sys
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

data = sys.argv[1]
cards = {}
for line in open(os.path.join(data, "cards.jsonl")):
    r = json.loads(line)
    if r["cycle"] == "07" and r.get("p50") is not None and r["status"] == "ok":
        cards[(r["station"], r["date"])] = r
events = defaultdict(list)
for line in open(os.path.join(data, "markets.jsonl")):
    m = json.loads(line)
    events[(m["station"], m["date"])].append(m)

def sat(v, m):
    t = m["strike_type"]
    return (m["floor_strike"] <= v <= m["cap_strike"]) if t == "between" else (v > m["floor_strike"]) if t == "greater" else (v < m["cap_strike"])

def load_day(day):
    idx = {}
    folder = os.path.join(data, "kalshi-candles", day)
    for name in os.listdir(folder):
        j = json.loads(gzip.open(os.path.join(folder, name)).read())
        for mk in (j["markets"] if "markets" in j else [dict(market_ticker=j.get("ticker") or name[:-8], candlesticks=j.get("candlesticks", []))]):
            idx.setdefault(mk["market_ticker"], []).extend(mk.get("candlesticks", []))
    return idx

n = mkt_hit = nbp_hit = same = 0
conf = [0, 0]  # market mid >= 0.6 on its top bucket: count, hits
sum_top = 0.0
by_day = defaultdict(list)
for key in events: by_day[key[1]].append(key)
for day in sorted(by_day):
    idx = load_day(day)
    y, mo, d = map(int, day.split("-"))
    end = int(datetime(y, mo, d, 10, tzinfo=timezone.utc).timestamp())
    for key in by_day[day]:
        if key not in cards: continue
        ms = events[key]
        mids = {}
        for m in ms:
            best = None
            for c in idx.get(m["ticker"], []):
                b = c.get("yes_bid") or {}; a = c.get("yes_ask") or {}
                bc = b.get("close", b.get("close_dollars")); ac = a.get("close", a.get("close_dollars"))
                if bc is None or ac is None or not (end - 3600 < c["end_period_ts"] <= end): continue
                if best is None or c["end_period_ts"] > best[0]: best = (c["end_period_ts"], (float(bc) + float(ac)) / 2)
            if best: mids[m["ticker"]] = best[1]
        winners = [m for m in ms if m.get("result") == "yes"]
        if len(mids) != len(ms) or len(winners) != 1: continue
        top = max(ms, key=lambda m: mids[m["ticker"]])
        nbp = next(m for m in ms if sat(cards[key]["p50"], m))
        n += 1
        mkt_hit += top is winners[0]; nbp_hit += nbp is winners[0]; same += top is nbp
        sum_top += mids[top["ticker"]]
        if mids[top["ticker"]] >= 0.6:
            conf[0] += 1; conf[1] += top is winners[0]
print(f"city-days with all markets priced and one winner: {n}")
print(f"outcome in the market's highest-priced bucket: {mkt_hit} ({mkt_hit / n:.1%}); mean price of that bucket {sum_top / n:.3f}")
print(f"outcome in the bucket holding NOAA's median: {nbp_hit} ({nbp_hit / n:.1%})")
print(f"the two buckets are the same on {same} ({same / n:.1%}) of city-days")
print(f"market's top bucket priced 0.60 or more: {conf[0]} city-days, right on {conf[1]} ({conf[1] / max(conf[0], 1):.1%})")
