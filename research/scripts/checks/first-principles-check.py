# Main agent's independent check of three claims in reports/first-principles-codex.md.
# Usage: python -I scripts/checks/first-principles-check.py <research-ideas-data dir>
# Reads kalshi-perps/, funding-carry/ and maker-taker/score.json only. Offline.
import calendar, glob, gzip, json, os, sys

root = sys.argv[1]


def j(*parts):
    with open(os.path.join(root, *parts), encoding="utf-8") as fh:
        return json.load(fh)


def ts(s):  # '2026-09-15T16:00:00Z' -> epoch seconds
    d, t = s.replace("Z", "").split("T")
    y, m, dd = (int(x) for x in d.split("-"))
    hh, mm, ss = (int(float(x)) for x in t.split(":"))
    return calendar.timegm((y, m, dd, hh, mm, ss))


def iso(t):
    import time
    return time.strftime("%Y-%m-%d %H:%M", time.gmtime(t))


# ---------- K3: does the futures leg outrun the cash set aside for it? ----------
print("== K3 gold: futures leg against the $2,000 set aside")
res = j("kalshi-perps", "hedge-GCG27.CMX.json")["reply"]["chart"]["result"][0]
q = res["indicators"]["quote"][0]
bars = [(t, o, h, l, c) for t, o, h, l, c in zip(res["timestamp"], q["open"], q["high"], q["low"], q["close"]) if c is not None and l is not None]
fund = [r for r in j("kalshi-perps", "kalshi-funding.json")["funding_rates"] if r["market_ticker"] == "KXGOLDPERP"]
fund.sort(key=lambda r: r["funding_time"])
first = next(r for r in fund if r["funding_time"] >= "2026-09-15")
last = [r for r in fund if r["funding_time"] <= "2026-12-08T23:59:59Z"][-1]
t0, t1 = ts(first["funding_time"]), ts(last["funding_time"])
print(" perp marks: first", first["funding_time"], first["mark_price"], "last", last["funding_time"], last["mark_price"])
entry_bar = min(bars, key=lambda b: abs(b[0] - t0))
exit_bar = min(bars, key=lambda b: abs(b[0] - t1))
entry = entry_bar[1]
print(" futures entry bar", iso(entry_bar[0]), "open", entry, "| exit bar", iso(exit_bar[0]), "open", exit_bar[1])
held = [b for b in bars if t0 <= b[0] <= t1]
eq = lambda f: 2000 + 10000 * (f / entry - 1)
low_bar = min(held, key=lambda b: b[3])
close_bar = min(held, key=lambda b: b[4])
print(" bars held", len(held), "| lowest low", low_bar[3], "at", iso(low_bar[0]), "equity %.2f" % eq(low_bar[3]))
print(" lowest close", close_bar[4], "at", iso(close_bar[0]), "equity %.2f" % eq(close_bar[4]))
print(" closes with equity below zero:", sum(1 for b in held if eq(b[4]) < 0), "| lows below zero:", sum(1 for b in held if eq(b[3]) < 0))
mark = float(first["mark_price"])
print(" ounces: perp %.5f (at $%.4f a contract of 0.001 oz), futures %.5f" % (10000 / mark * 0.001, mark, 10000 / entry))

# ---------- K2: how much of the price result is the two venues' different clocks? ----------
print("== K2: coin move between the two venues' mark times")


def minute_close(coin, t):
    day = iso(t)[:10]
    path = os.path.join(root, "funding-carry", coin + "-USD", day + ".jsonl.gz")
    best = None
    with gzip.open(path, "rt") as fh:
        for line in fh:
            row = json.loads(line)
            if row[0] <= t and (best is None or row[0] > best[0]):
                best = row
    return best[4], best[0]


for coin, kal, bit, quoted in (("BTC", "KXBTCPERP", "bitnomial-6687.json", -290.64), ("ETH", "KXETHPERP", "bitnomial-6682.json", -83.97)):
    k = sorted(r["funding_time"] for r in j("kalshi-perps", "kalshi-funding.json")["funding_rates"] if r["market_ticker"] == kal)
    end = "2026-12-05T00:00:00Z"
    k0 = next(x for x in k if x >= "2026-09-05T00:00:00Z")
    k1 = [x for x in k if x <= end][-1]
    bt = sorted(r["interval_end"] for r in j("kalshi-perps", bit)["data"])
    b0 = next(x for x in bt if x >= "2026-09-05T00:00:00Z")
    b1 = [x for x in bt if x <= end][-1]
    out = []
    for offset in (3600, 0):  # Bitnomial's index read one hour early (the report's diagnostic), then not
        ka, _ = minute_close(coin, ts(k0) - 60)
        kb, _ = minute_close(coin, ts(k1) - 60)
        ba, _ = minute_close(coin, ts(b0) - offset - 60)
        bb, _ = minute_close(coin, ts(b1) - offset - 60)
        out.append(10000 * ((kb / ka - 1) - (bb / ba - 1)))
    print(" %s Kalshi %s -> %s | Bitnomial %s -> %s | long Kalshi, short Bitnomial: $%.2f with the hour offset, $%.2f without (report: %.2f)"
          % (coin, k0, k1, b0, b1, out[0], out[1], quoted))

# ---------- M: fills larger than the print that triggered them; one pair's share ----------
print("== M: modeled fills")
fills = [f for f in j("maker-taker", "score.json")["fills"] if f.get("scenario") == "primary"]
tot = lambda fs: (len(fs), sum(f["size"] for f in fs), sum(f["net"] for f in fs))
print(" primary fills %d, units %.2f, net $%.4f" % tot(fills))
print(" larger than the triggering print: %d, units %.2f, net $%.4f" % tot([f for f in fills if f["size"] > f["tradeSize"] + 1e-9]))
by = {}
for f in fills:
    by.setdefault(f["pair"], []).append(f)
for pair, fs in sorted(by.items(), key=lambda kv: -sum(f["net"] for f in kv[1])):
    sides = sorted({(f["side"], f["hedgeSide"], f["strategy"]) for f in fs})
    print("  %-40s %3d fills %9.2f units $%8.4f %s" % ((pair,) + tot(fs) + (sides,)))
