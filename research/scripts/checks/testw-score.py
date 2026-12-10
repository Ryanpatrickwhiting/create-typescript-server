"""Independent scorer for Test W (rules: reports/predeclared-2026-12-08-makers.md, "Test W").
   python -I scripts/checks/testw-score.py <test-w data dir> [--cycle 07|19] [--threshold 0.03] [--exact]
Written by the main agent from the declaration, before reading Codex's result. Shares no code with
Codex's scorer; it reads only the raw files Codex saved (cards, highs, markets, candles)."""
import gzip, json, math, os, sys
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

args = sys.argv[1:]
data = args[0]
cycle = args[args.index("--cycle") + 1] if "--cycle" in args else "07"
threshold = float(args[args.index("--threshold") + 1]) if "--threshold" in args else 0.03
exact = "--exact" in args
quiet = "--quiet" in args
FIRST, LAST = date(2026, 10, 1), date(2026, 12, 9)
SPLIT = date(2026, 11, 5)  # second half starts here
EPS = 1e-9

def d(s): return date.fromisoformat(s)
def utc(day, hour): return datetime(day.year, day.month, day.day, tzinfo=timezone.utc) + timedelta(hours=hour)

# decision time: 10:00 UTC on D for the 07 run; 00:00 UTC on D for the 19 run of D-1
dec_hour = 10 if cycle == "07" else 0

cards = {}
late = 0
for line in open(os.path.join(data, "cards.jsonl")):
    r = json.loads(line)
    if r["cycle"] != cycle or r.get("p10") is None or r.get("p50") is None or r.get("p90") is None:
        continue
    day = d(r["date"])
    stamp = datetime.fromisoformat(r["last_modified"]) if r.get("last_modified") else None
    if stamp is None or not stamp < utc(day, dec_hour):
        late += 1
        continue
    cards[(r["station"], day)] = (float(r["p50"]), max((float(r["p90"]) - float(r["p10"])) / 2.563, 1.0))

highs = {}
for line in open(os.path.join(data, "highs.jsonl")):
    r = json.loads(line)
    if r.get("high") is not None:
        highs[(r["station"], d(r["date"]))] = float(r["high"])

# standardized errors by date
z_by_day = defaultdict(list)
for (st, day), (med, spread) in cards.items():
    if (st, day) in highs:
        z_by_day[day].append((highs[(st, day)] - med) / spread)

def pool_for(day):
    out = []
    x = date(2026, 9, 1)
    while x <= day - timedelta(days=2):
        out.extend(z_by_day.get(x, []))
        x += timedelta(days=1)
    return out

def half_up(x): return math.floor(x + 0.5)

def satisfies(v, m):
    t = m["strike_type"]
    if t == "between": return m["floor_strike"] <= v <= m["cap_strike"]
    if t == "greater": return v > m["floor_strike"]
    if t == "less": return v < m["cap_strike"]
    raise ValueError(t)

def fee(p):  # per contract, on a 100-contract order
    return math.ceil(7 * p * (1 - p) * 100 - 1e-9) / 100 / 100

_day_cache = {}
def candles_for(ticker, day):
    """Candles are saved one file per market (historical route) or in batch files of several markets (live route)."""
    if day not in _day_cache:
        idx = {}
        folder = os.path.join(data, "kalshi-candles", day.isoformat())
        if os.path.isdir(folder):
            for name in os.listdir(folder):
                j = json.loads(gzip.open(os.path.join(folder, name)).read())
                if "markets" in j:
                    for mk in j["markets"]:
                        idx.setdefault(mk["market_ticker"], []).extend(mk.get("candlesticks", []))
                else:
                    idx.setdefault(j.get("ticker") or name[:-len(".json.gz")], []).extend(j.get("candlesticks", []))
        _day_cache.clear()
        _day_cache[day] = idx
    return _day_cache[day].get(ticker)

def price_at(m, day):
    cs = candles_for(m["ticker"], day)
    if cs is None:
        return None
    end = int(utc(day, dec_hour).timestamp())
    best = None
    for c in cs:
        t = c["end_period_ts"]
        b = (c.get("yes_bid") or {}); a = (c.get("yes_ask") or {})
        bc = b.get("close", b.get("close_dollars")); ac = a.get("close", a.get("close_dollars"))
        if bc is None or ac is None:
            continue
        if (t == end if exact else end - 3600 < t <= end) and (best is None or t > best[0]):
            best = (t, float(bc), float(ac))
    return best

markets = defaultdict(list)
for line in open(os.path.join(data, "markets.jsonl")):
    m = json.loads(line)
    markets[d(m["date"])].append(m)

# partition check: each event's markets must cover every integer exactly once
bad_partition = 0
for day, ms in markets.items():
    by_event = defaultdict(list)
    for m in ms: by_event[m["event_ticker"]].append(m)
    for ev, group in by_event.items():
        for v in range(-40, 140):
            if sum(1 for m in group if satisfies(v, m)) != 1:
                bad_partition += 1
                break

trades = []
daily = {}
counts = defaultdict(int)
brier_model = brier_mid = 0.0
nb = 0
day = FIRST
while day <= LAST:
    daily[day] = 0.0
    pool = pool_for(day)
    for m in markets.get(day, []):
        counts["markets"] += 1
        key = (m["station"], day)
        if key not in cards: counts["no card"] += 1; continue
        if len(pool) < 500: counts["pool under 500"] += 1; continue
        px = price_at(m, day)
        if px is None: counts["no candle"] += 1; continue
        res = m.get("result")
        if res not in ("yes", "no"): counts["no result"] += 1; continue
        med, spread = cards[key]
        prob = sum(1 for z in pool if satisfies(half_up(med + spread * z), m)) / len(pool)
        _, bid, ask = px
        y = 1.0 if res == "yes" else 0.0
        counts["priced"] += 1
        mid = (bid + ask) / 2
        brier_model += (prob - y) ** 2; brier_mid += (mid - y) ** 2; nb += 1
        side = None
        if prob - ask - fee(ask) >= threshold - EPS:
            side, price, win = "yes", ask, y
        elif (1 - prob) - (1 - bid) - fee(1 - bid) >= threshold - EPS:
            side, price, win = "no", 1 - bid, 1 - y
        if side:
            r = win - price - fee(price)
            trades.append(dict(day=day, ticker=m["ticker"], side=side, prob=prob, bid=bid, ask=ask, price=price, fee=fee(price), result=r, pool=len(pool), med=med, spread=spread))
            daily[day] += r
    day += timedelta(days=1)

sums = [daily[k] for k in sorted(daily)]
n = len(sums)
mean = sum(sums) / n
sd = math.sqrt(sum((x - mean) ** 2 for x in sums) / (n - 1)) if n > 1 else float("nan")
t = mean / (sd / math.sqrt(n)) if sd > 0 else float("nan")
h1 = sum(v for k, v in daily.items() if k < SPLIT)
h2 = sum(v for k, v in daily.items() if k >= SPLIT)
per = sum(x["result"] for x in trades) / len(trades) if trades else float("nan")
print(f"cycle {cycle}, threshold {threshold}, {'exact minute' if exact else 'last candle in the hour'}")
print(f"cards usable {len(cards)} (late or missing stamp {late}); highs {len(highs)}; events not partitioning the integers {bad_partition}")
print("coverage:", dict(counts))
print(f"trades {len(trades)}; mean net result {per * 100:.2f} cents a contract; total ${sum(sums):.2f}; t {t:.2f} on {n} daily sums; halves ${h1:.2f} / ${h2:.2f}")
ok = len(trades) >= 300 and per >= 0.02 - EPS and t >= 2.5 and h1 > 0 and h2 > 0
print("VERDICT:", "PASS" if ok else "FAIL", "| conditions: trades>=300", len(trades) >= 300, "| mean>=2c", per >= 0.02 - EPS, "| t>=2.5", t >= 2.5, "| both halves positive", h1 > 0 and h2 > 0)
if nb: print(f"Brier on {nb} priced markets: model {brier_model / nb:.4f}, market mid {brier_mid / nb:.4f}")
if not quiet:
    for label, sel in (("YES buys", lambda x: x["side"] == "yes"), ("NO buys", lambda x: x["side"] == "no"), ("price under 0.15", lambda x: x["price"] < 0.15), ("price 0.15 to 0.85", lambda x: 0.15 <= x["price"] <= 0.85), ("price over 0.85", lambda x: x["price"] > 0.85)):
        g = [x for x in trades if sel(x)]
        if g: print(f"  {label}: {len(g)} trades, mean {100 * sum(x['result'] for x in g) / len(g):.2f} cents, win rate {sum(1 for x in g if x['result'] > 0) / len(g):.1%}, mean price {sum(x['price'] for x in g) / len(g):.3f}, mean model probability of the side bought {sum((x['prob'] if x['side'] == 'yes' else 1 - x['prob']) for x in g) / len(g):.3f}")
    for x in trades[:5]:
        print("  example:", x["day"], x["ticker"], x["side"], f"median {x['med']:.0f} spread {x['spread']:.2f} pool {x['pool']} prob {x['prob']:.3f} bid {x['bid']:.2f} ask {x['ask']:.2f} fee {x['fee']:.4f} result {x['result']:+.4f}")
