"""Main agent's check of the round-4 edge-search signals, written separately from the round's code.

The two general checkers (edge-search-check.py, edge-search-info-check.py) rebuild costs, splits,
later means and the information measure from each saved bet table. This one rebuilds the SIGNAL of
the round-4 screens whose inputs are stored beside the signal, and the resting-order summaries:

  E052  x = .04 * (ln(1 + count) - .5)
  E058  x = (1 + peer hits) / (2 + peers) - mid, peers paid before the decision, at least three issuers
  E060  x = clip(.01 * (gold bp - silver bp / 2), -.10, .10), log returns from the stored gold books and
        silver targets (simple returns differ by up to .0065 in x on the largest moves)
  E062  x = max(0, points mid + rebounds mid - 1 - double-double mid)
  E063  x = s - mid where 3s^2 - 2s^3 = match mid
  E068  p = P(all four rivals fall short), centered normal with the stored factor, by seeded sampling
  E060, E068, E052  resting-order summaries from the per-bid rows

Usage: python -I scripts/checks/edge-search-r4-check.py <edge-search data dir>
Reads files only. No network.
"""
import json
import math
import random
import sys
from pathlib import Path

D = Path(sys.argv[1])
bad = 0


def rows(name):
    p = D / name
    return [json.loads(s) for s in p.read_text(encoding="utf-8").splitlines() if s.strip()]


def report(tag, n, worst, tol):
    global bad
    ok = worst <= tol
    if not ok:
        bad += 1
    print(f"{tag:6s} rows {n:5d}  largest difference {worst:.2e}  tolerance {tol:.0e}  {'OK' if ok else 'MISMATCH'}")


def mid(r):
    return (r["a"] + r["b"]) / 2


# E052
rs = rows("E052.jsonl")
w = max(abs(r["signal"]["x"] - .04 * (math.log(1 + r["signal"]["n"]) - .5)) for r in rs)
report("E052", len(rs), w, 1e-12)

# E058
rs = rows("E058-signals.ndjson")
w = 0.0
viol = 0
for r in rs:
    panel = r["signal"]["panel"]
    issuers = {p["ticker"].split("-")[0] for p in panel}
    own = r["ticker"].split("-")[0]
    if len(issuers) < 3 or own in issuers or len(issuers) != len(panel):
        viol += 1
    if any(p["paid"] >= r["at"] or p["paid"] < r["at"] - 60 * 86400 for p in panel):
        viol += 1
    p = (1 + sum(q["y"] for q in panel)) / (2 + len(panel))
    w = max(w, abs(p - r["signal"]["p"]), abs(p - mid(r) - r["x"]))
report("E058", len(rs), w, 1e-9)
print(f"       panel rule violations (fewer than three issuers, own issuer, repeat issuer, paid outside 60 days before): {viol}")
bad += viol > 0

# E060
rs = rows("E060-signals.ndjson")
w = 0.0
for r in rs:
    s = r["signal"]
    g0 = (s["g0"]["a"] + s["g0"]["b"]) / 2
    g1 = (s["g1"]["a"] + s["g1"]["b"]) / 2
    gold = math.log(g1 / g0) * 1e4  # log returns, as the round's code defines them
    silver = math.log(s["s1"] / s["s0"]) * 1e4
    x = max(-.10, min(.10, .01 * (gold - silver / 2)))
    w = max(w, abs(x - r["x"]))
report("E060", len(rs), w, 1e-9)

# E062
rs = rows("E062-signals.ndjson")
w = 0.0
for r in rs:
    s = r["signal"]
    x = max(0.0, (s["q"]["a"] + s["q"]["b"]) / 2 + (s["r"]["a"] + s["r"]["b"]) / 2 - 1 - mid(r))
    w = max(w, abs(x - r["x"]))
report("E062", len(rs), w, 1e-9)
print(f"       rows where the bound exceeds the double-double mid: {sum(1 for r in rs if r['x'] > 0)}")

# E063
rs = rows("E063-signals.ndjson")
w = 0.0
for r in rs:
    m = (r["signal"]["q"]["a"] + r["signal"]["q"]["b"]) / 2
    lo, hi = 0.0, 1.0
    for _ in range(80):
        s = (lo + hi) / 2
        if 3 * s * s - 2 * s ** 3 < m:
            lo = s
        else:
            hi = s
    w = max(w, abs(s - r["signal"]["p"]), abs(s - mid(r) - r["x"]))
report("E063", len(rs), w, 1e-9)

# E068: orthant probability by sampling, a seeded subsample of rows
rs = rows("E068-signals.ndjson")
rng = random.Random(68)
pick = rng.sample(rs, min(120, len(rs)))
N = 40000
w = 0.0
w2 = 0.0
for r in pick:
    L = r["signal"]["l"]
    th = r["signal"]["threshold"]
    hit = [0, 0]
    for _ in range(N):
        z = [rng.gauss(0, 1) for _ in range(4)]
        v = [sum(L[i][j] * z[j] for j in range(i + 1)) for i in range(4)]
        if all(v[i] <= th[i] for i in range(4)):
            hit[0] += 1
        if all(v[i] * math.sqrt(2) <= th[i] for i in range(4)):
            hit[1] += 1
    w = max(w, abs(hit[0] / N - r["signal"]["p"]))
    w2 = max(w2, abs(hit[1] / N - r["signal"]["p"]))
    if abs(r["signal"]["p"] - mid(r) - r["x"]) > 1e-9:
        bad += 1
        print("E068 x is not p minus mid", r["ticker"])
print(f"E068   sampled rows {len(pick)}, {N} draws each. Largest gap with the stored factor as given {w:.4f}; with the factor scaled by root two {w2:.4f}")
best = min(w, w2)
report("E068", len(pick), best, 1.5e-2)

# Resting-order summaries
for tag in ("E052", "E060", "E068"):
    try:
        mk = rows(tag + "-maker.ndjson")
        summ = json.loads((D / (tag + "-maker.json")).read_text(encoding="utf-8"))
    except FileNotFoundError:
        continue
    n = len(mk)
    filled = [m for m in mk if m["size"] > 0]
    dollars = sum(m["dollars"] for m in mk)
    per = [m["dollars"] for m in mk]  # dollars on an intended 100-lot = cents per intended contract
    mean = sum(per) / n
    se = (sum((v - mean) ** 2 for v in per) / (n - 1)) ** .5 / n ** .5 if n > 1 else float("nan")
    diffs = [abs(len(filled) / n - summ["rate"]), abs(dollars - summ["dollars"]), abs(mean - summ["all"]["mean"]),
             abs(sum(m["size"] for m in mk) - summ["contracts"])]
    if n > 1 and summ["all"].get("se") is not None:
        diffs.append(abs(se - summ["all"]["se"]))
    report(tag + "m", n, max(diffs), 1e-6)
    print(f"       bids {n}, reached {len(filled)}, contracts {sum(m['size'] for m in mk)}, dollars {dollars:+.2f}, cents per intended contract {mean:+.3f} (SE {se:.3f})")

print("problems:", bad)
