"""Independent re-computation of the order-book figures in reports/kalshi-perps-execution-gemini.md.
   python -I scripts/checks/perps-exec-check.py <kalshi-perps-exec data dir> [ticker]
Reads the raw order-book samples Gemini saved and recomputes, for one market: median spread,
median bid depth within 5 and 10 basis points of the mid, and the fill of a $10,000 and a
$100,000 market sell (average price and worst price against the mid)."""
import glob, json, os, statistics, sys

data = sys.argv[1]
ticker = sys.argv[2] if len(sys.argv) > 2 else "KXGOLDPERP"
spreads, d5, d10 = [], [], []
fills = {10_000: [], 100_000: []}
n = 0
for f in sorted(glob.glob(os.path.join(data, "samples", "*.json"))):
    try:
        j = json.load(open(f))
    except Exception:
        continue
    if not isinstance(j, dict) or "orderbooks" not in j:
        continue
    ob = next((o["orderbook"] for o in j["orderbooks"] if o.get("ticker") == ticker), None)
    if not ob:
        continue
    bids = sorted(((float(p), float(q)) for p, q in ob["bids"]), reverse=True)
    asks = sorted((float(p), float(q)) for p, q in ob["asks"])
    if not bids or not asks:
        continue
    n += 1
    mid = (bids[0][0] + asks[0][0]) / 2
    spreads.append((asks[0][0] - bids[0][0]) / mid * 1e4)
    d5.append(sum(p * q for p, q in bids if p >= mid * (1 - 5e-4)))
    d10.append(sum(p * q for p, q in bids if p >= mid * (1 - 10e-4)))
    for size in fills:
        left, got, qty, worst = size, 0.0, 0.0, None
        for p, q in bids:
            take = min(left, p * q)
            got += take; qty += take / p; left -= take; worst = p
            if left <= 1e-9:
                break
        if left > 1e-6:
            fills[size].append(None)
        else:
            vwap = got / qty
            fills[size].append(((mid - vwap) / mid * 1e4, (mid - worst) / mid * 1e4))
print(ticker, "samples", n)
print("median spread bps %.2f" % statistics.median(spreads))
print("median bid depth within 5 bps $%.0f, within 10 bps $%.0f (min $%.0f, max $%.0f)" % (statistics.median(d5), statistics.median(d10), min(d10), max(d10)))
for size, v in fills.items():
    ok = [x for x in v if x]
    print("$%d sell: filled in %d of %d; median average-price slippage %.2f bps; median worst %.2f, max worst %.2f bps" % (size, len(ok), len(v), statistics.median(x[0] for x in ok), statistics.median(x[1] for x in ok), max(x[1] for x in ok)))
