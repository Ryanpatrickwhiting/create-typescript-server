"""Independent check of Test K (scripts/kalshi-perps/score.mjs), written separately in Python.
   python -I scripts/checks/testk-handcheck.py <kalshi-perps data dir> <Coinbase candle dir> <effr json>
Totals over the whole period (no weekly buckets), so it checks the dollar sums and the yearly
figure but not the t-statistic."""
import gzip, json, os, sys
from datetime import datetime, timezone

data, candles, effr_file = sys.argv[1:4]
N = 10_000.0
YEAR = 365.25 * 86400

def ts(s):
    return int(datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp())

rates = sorted((r["effectiveDate"], r["percentRate"]) for r in json.load(open(effr_file))["refRates"])
def effr(t):
    day = datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%d")
    out = rates[0][1]
    for d, p in rates:
        if d < day: out = p
        else: break
    return out / 100

_days = {}
def spot(product, t):
    for back in range(1, 11):
        m = t - 60 * back
        day = datetime.fromtimestamp(m, timezone.utc).strftime("%Y-%m-%d")
        key = (product, day)
        if key not in _days:
            f = os.path.join(candles, product, day + ".jsonl.gz")
            d = {}
            if os.path.exists(f):
                for line in gzip.open(f, "rt"):
                    if line.strip():
                        r = json.loads(line); d[r[0]] = r[4]
            _days[key] = d
        if m in _days[key]: return _days[key][m]
    return None

allrows = json.load(open(os.path.join(data, "kalshi-funding.json")))["funding_rates"]
def kalshi(tk):
    return sorted(((ts(r["funding_time"]), float(r["funding_rate"]), float(r["mark_price"])) for r in allrows if r["market_ticker"] == tk))

def k1(tk, product, cost_bps=66, interest=0.07):
    rows = [(t, fr, m, spot(product, t)) for t, fr, m in kalshi(tk)]
    rows = [r for r in rows if r[3] is not None]
    t0 = rows[0][0]
    weeks = (rows[-1][0] - t0) // (7 * 86400)
    end = t0 + weeks * 7 * 86400
    rows = [r for r in rows if r[0] <= end]
    cash = N * (1 + 1 / 1.5)
    funding = price = interest_d = funds = 0.0
    trips = 1.0
    qf, qc, entry = N / rows[0][2], N / rows[0][3], rows[0][2]
    holding = True
    for prev, cur in zip(rows, rows[1:]):
        dt = cur[0] - prev[0]
        funds += effr(cur[0]) * cash * dt / YEAR
        if holding:
            funding += cur[1] * qf * cur[2]
            price += qc * (cur[3] - prev[3]) - qf * (cur[2] - prev[2])
            interest_d += interest * (N / 1.5) * dt / YEAR
            if cur[2] > entry * 1.4:
                holding = False; trips += 1.0
        else:
            qf, qc, entry = N / cur[2], N / cur[3], cur[2]; holding = True
    total = funding + price + interest_d - funds - trips * N * cost_bps / 1e4
    yrs = (end - t0) / YEAR
    return dict(weeks=weeks, funding=round(funding, 2), price=round(price, 2), interest=round(interest_d, 2), funds_rate_cost=round(funds, 2), round_trips=trips, total=round(total, 2), yearly_pct=round(100 * total / cash / yrs, 2))

def k2_funding(tk, bn_id):
    bn = sorted(((ts(r["interval_end"]), float(r["funding_rate"]), float(r["price_index"])) for r in json.load(open(os.path.join(data, f"bitnomial-{bn_id}.json")))["data"]))
    kr = kalshi(tk)
    t0 = bn[0][0]
    last = min(bn[-1][0], kr[-1][0])
    weeks = (last - t0) // (7 * 86400)
    end = t0 + weeks * 7 * 86400
    qb = N / bn[0][2]
    k0 = next(r for r in kr if r[0] >= t0)
    qk = N / k0[2]
    bn_f = sum(fr * qb * idx for t, fr, idx in bn[1:] if t <= end)
    k_rows = [r for r in kr if k0[0] < r[0] <= end]
    k_f = -sum(fr * qk * m for t, fr, m in k_rows)
    bn_rows = [r for r in bn if r[0] <= end]
    price = qk * (k_rows[-1][2] - k0[2]) - qb * (bn_rows[-1][2] - bn[0][2])
    return dict(weeks=weeks, bitnomial_funding=round(bn_f, 2), kalshi_funding=round(k_f, 2), price=round(price, 2), bn_rates=sorted(set(fr for _, fr, _ in bn)))

for name, tk, product, bn_id in (("bitcoin", "KXBTCPERP", "BTC-USD", 6687), ("ether", "KXETHPERP", "ETH-USD", 6682)):
    rows = kalshi(tk)
    n = len(rows)
    print(name, "periods", n, "zero", sum(1 for r in rows if r[1] == 0), "positive", sum(1 for r in rows if r[1] > 0), "negative", sum(1 for r in rows if r[1] < 0), "simple mean x1095.75 = %.2f%%" % (100 * 1095.75 * sum(r[1] for r in rows) / n))
    print("  K1", k1(tk, product))
    print("  K2", k2_funding(tk, bn_id))
