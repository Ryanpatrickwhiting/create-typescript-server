"""Main agent's check of the round-5 edge-search screens, written separately from the round's code.

The two general checkers rebuild costs, splits, later means and the information measure from each
saved bet table. This one rebuilds what they do not reach:

  E069  the price-band correction for word contracts: per band, the mean over earlier events of the
        event's mean (outcome - midpoint), times n/(n+10); the later band table; each bet's band and side
  E071  the residual of the group whose player scored 30 in the previous game against the rest
  E075  which S&P 15-minute windows count as the first or last session hour, and the residual of
        those windows against the others
  E076, E077, E078  the linear metals positions: entry and exit one basis point through the quote and
        rounded outward to the tick, fee, cash charge, net per position, later mean, SE and t

Usage: python -I scripts/checks/edge-search-r5-check.py <edge-search data dir>
Reads files only. No network.
"""
import json
import math
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

D = Path(sys.argv[1])
bad = 0


def rows(name):
    return [json.loads(s) for s in (D / name).read_text(encoding="utf-8").splitlines() if s.strip()]


def summ(name):
    return json.loads((D / name).read_text(encoding="utf-8"))


def note(tag, text, ok):
    global bad
    if not ok:
        bad += 1
    print(f"{tag:5s} {text}  {'OK' if ok else 'MISMATCH'}")


def mid(r):
    return (r["a"] + r["b"]) / 2


def stats(v):
    n = len(v)
    m = sum(v) / n
    se = (sum((x - m) ** 2 for x in v) / (n - 1)) ** .5 / n ** .5 if n > 1 else float("nan")
    return n, m, se


def epoch(day):
    return datetime.strptime(day, "%Y-%m-%d").replace(tzinfo=timezone.utc).timestamp()


# ---------------- E069
j = summ("E069.json")
cut = j["cut"]
panel = rows("E069-panel.ndjson")


def bands(sample):
    per = defaultdict(lambda: defaultdict(list))
    for r in sample:
        b = min(4, int(mid(r) / .2 + 1e-9))
        per[b][r["event"]].append(r["y"] - mid(r))
    out = {}
    for b, ev in per.items():
        v = [sum(x) / len(x) for x in ev.values()]
        n, m, se = stats(v)
        out[b] = (n, m, se, sum(len(x) for x in ev.values()))
    return out


early = bands([r for r in panel if r["date"] < cut and r["paid"] < epoch(cut)])
late = bands([r for r in panel if r["date"] >= cut])
fitx = {}
w = 0.0
for f in j["audit"]["calibration"]["fit"]:
    n, m, se, lines = early[f["band"]]
    x = m * n / (n + 10)
    fitx[f["band"]] = x
    w = max(w, abs(x - f["x"]), abs(n - f["events"]), abs(lines - f["lines"]))
note("E069", f"earlier band corrections rebuilt from {sum(v[3] for v in early.values())} words, largest difference {w:.2e}", w < 1e-9)
w = 0.0
for f in j["audit"]["calibration"]["later"]:
    n, m, se, lines = late[f["band"]]
    w = max(w, abs(m - f["residual"]["mean"]), abs(se - f["residual"]["se"]), abs(n - f["events"]), abs(lines - f["lines"]))
note("E069", f"later band table rebuilt from {sum(v[3] for v in late.values())} words in {len({r['event'] for r in panel if r['date'] >= cut})} events, largest difference {w:.2e}", w < 1e-9)
for b in sorted(late):
    n, m, se, lines = late[b]
    print(f"        band {b}: earlier correction {100 * fitx[b]:+6.2f}c   later residual {100 * m:+6.2f}c (SE {100 * se:.2f}c, {n} events)")
bets = rows("E069.jsonl")
wrong = 0
for r in bets:
    b = min(4, int(mid(r) / .2 + 1e-9))
    x = fitx[b]
    side = "YES" if x >= .02 else "NO" if x <= -.02 else None
    if side != r["side"]:
        wrong += 1
per_event = defaultdict(int)
for r in bets:
    per_event[r["event"]] += 1
note("E069", f"{len(bets)} bets: side follows the earlier correction of the bet's own band in all but {wrong}; most bets in one event {max(per_event.values())}", wrong == 0 and max(per_event.values()) == 1)

# ---------------- E071
j = summ("E071.json")
sig = rows("E071-signals.ndjson")
cut = j["cut"]
for label, sample in (("early", [r for r in sig if r["date"] < cut and r["paid"] < epoch(cut)]), ("late", [r for r in sig if r["date"] >= cut])):
    a = [r["y"] - mid(r) for r in sample if r["signal"]["prev"] == 1]
    c = [r["y"] - mid(r) for r in sample if r["signal"]["prev"] != 1]
    ref = j["checks"][label]
    ok = len(a) == ref["active"]["n"] and len(c) == ref["control"]["n"] and abs(sum(a) / len(a) - ref["active"]["mean"]) < 1e-9 and abs(sum(c) / len(c) - ref["control"]["mean"]) < 1e-9
    note("E071", f"{label}: after a 30-point game {len(a)} quotes, residual {100 * sum(a) / len(a):+.2f}c; others {len(c)}, {100 * sum(c) / len(c):+.2f}c", ok)
mism = sum(1 for r in sig if r["signal"]["player"] != r["signal"]["priorLabel"] or r["signal"]["paid"] >= r["at"])
note("E071", f"prior game is the same player and was paid before the decision in all but {mism} rows", mism == 0)

# ---------------- E075
j = summ("E075.json")
sig = rows("E075-signals.ndjson")
EDGE = {570, 585, 600, 615, 900, 915, 930, 945}  # 09:30 to 10:15 and 15:00 to 15:45 New York starts
wrong = 0
for r in sig:
    # every row is on or after 2026-11-05, after daylight time ended on 2026-11-01: New York is UTC-5
    if r["date"] < "2026-11-02" or r["date"] > "2027-03-13":
        raise SystemExit("E075 row outside the standard-time span this check assumes")
    t = datetime.fromtimestamp(r["open"] - 5 * 3600, tz=timezone.utc)
    minute = t.hour * 60 + t.minute
    if minute != r["signal"]["minute"] or (minute in EDGE) != r["signal"]["boundary"] or r["close"] - r["open"] != 900 or r["at"] != r["open"] + 180:
        wrong += 1
note("E075", f"{len(sig)} quotes: New York start minute, first-or-last-hour flag, 15-minute length and minute-three clock wrong in {wrong}", wrong == 0)
cut = j["cut"]
lat = [r for r in sig if r["date"] >= cut]
a = [r["y"] - mid(r) for r in lat if r["signal"]["boundary"]]
c = [r["y"] - mid(r) for r in lat if not r["signal"]["boundary"]]
ref = j["checks"]["late"]
ok = len(a) == ref["active"]["n"] and len(c) == ref["control"]["n"] and abs(sum(a) / len(a) - ref["active"]["mean"]) < 1e-9 and abs(sum(c) / len(c) - ref["control"]["mean"]) < 1e-9
na, ma, sa = stats(a)
note("E075", f"later: session-edge windows {len(a)} quotes on {len({r['date'] for r in lat if r['signal']['boundary']})} dates, YES residual {100 * ma:+.2f}c (SE {100 * sa:.2f}c); other windows {len(c)}, {100 * sum(c) / len(c):+.2f}c", ok)
out = [r for r in sig if not (.20 - 1e-9 <= mid(r) <= .45 + 1e-9)]
note("E075", f"quotes outside the 20 to 45 cent midpoint range: {len(out)}", len(out) == 0)

# ---------------- E076 to E078
TICK = 1e-4
for tag in ("E076", "E077", "E078"):
    j = summ(tag + ".json")
    bets = rows(tag + "-bets.ndjson")
    w = 0.0
    wf = 0.0
    for r in bets:
        total = 0.0
        for leg, f in zip(r["legs"], r["fills"]):
            q, z, n = leg["q"], leg["z"], f["n"]
            if f["long"]:
                entry = math.ceil(q["a"] * 1.0001 / TICK - 1e-7) * TICK
                exit_ = math.floor(z["b"] * .9999 / TICK + 1e-7) * TICK
                gross = n * (exit_ - entry)
            else:
                entry = math.floor(q["b"] * .9999 / TICK + 1e-7) * TICK
                exit_ = math.ceil(z["a"] * 1.0001 / TICK - 1e-7) * TICK
                gross = n * (entry - exit_)
            cash = n * entry * .05 * (r["until"] - r["at"]) / (365 * 86400)
            fee = n * (entry + exit_) * .000072
            w = max(w, abs(entry - f["entry"]), abs(exit_ - f["exit"]), abs(gross - f["gross"]), abs(cash - f["cash"]), abs(gross - f["fee"] - cash - f["net"]))
            wf = max(wf, abs(math.ceil(fee * 100 - 1e-7) / 100 - f["fee"]))
            total += f["net"]
        w = max(w, abs(total - r["net"]))
    lat = [r["net"] for r in bets if r["date"] >= j["cut"]]
    n, m, se = stats(lat)
    ref = j["late"]
    ok = w < 1e-6 and wf < .011 and n == ref["n"] and abs(m - ref["mean"]) < 1e-9 and abs(se - ref["se"]) < 1e-9
    note(tag, f"{len(bets)} positions: prices, cash and net differ by at most {w:.1e}, fee by at most {wf:.3f} dollars; later {n} positions, {m:+.3f} dollars each (SE {se:.3f}, t {m / se:+.2f})", ok)

print("problems:", bad)
