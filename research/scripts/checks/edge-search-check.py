# Main agent's independent recomputation of the edge-search screens (reports/edge-search-codex.md).
# Usage: python -I scripts/checks/edge-search-check.py <edge-search data dir> [--spot N]
# For every E###.jsonl: rebuilds entry, fee, cash charge and net for each bet from the quote and outcome,
# compares with the stored net, then recomputes the later-period mean, standard error and t and compares
# them with the E###.json summary. --spot N re-fetches N settled markets per screen from Kalshi's public
# API (1.4 s apart) and compares the settlement with the stored outcome.
import glob, json, math, os, sys, time, urllib.request
from decimal import Decimal, ROUND_CEILING

d = sys.argv[1]
spot = int(sys.argv[sys.argv.index("--spot") + 1]) if "--spot" in sys.argv else 0
API = "https://api.elections.kalshi.com/trade-api/v2"


def get(path):
    req = urllib.request.Request(API + path, headers={"User-Agent": "research-readonly/1.0"})
    time.sleep(1.4)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.load(r)
    except Exception as e:  # noqa: BLE001
        return {"error": str(e)}


def stats(xs):
    n = len(xs)
    if n < 2:
        return n, float("nan"), float("nan"), float("nan")
    m = sum(xs) / n
    se = math.sqrt(sum((x - m) ** 2 for x in xs) / (n - 1) / n)
    return n, m, se, (m / se if se else float("nan"))


total = survivors = 0
for path in sorted(glob.glob(os.path.join(d, "E[0-9][0-9][0-9].jsonl"))):
    eid = os.path.basename(path)[:4]
    rows = [json.loads(l) for l in open(path, encoding="utf-8") if l.strip()]
    summ = json.load(open(path[:-1], encoding="utf-8"))
    bad = 0
    nets = []
    for r in rows:
        entry = Decimal(str(r["a"])) + Decimal("0.01") if r["side"] == "YES" else Decimal(1) - Decimal(str(r["b"])) + Decimal("0.01")
        fee = (Decimal(700) * entry * (1 - entry)).to_integral_value(rounding=ROUND_CEILING) / Decimal(10000)
        cash = float(entry + fee) * 0.05 * max(86400, r["paid"] - r["at"]) / (365 * 86400)
        net = r["outcome"] - float(entry) - float(fee) - cash
        if abs(net - r["net"]) > 1e-9:
            bad += 1
        nets.append((r["date"], net))
    nets.sort(key=lambda x: x[0])
    n_late = summ["late"]["n"]
    late = nets[len(nets) - n_late:] if n_late else []
    early = nets[:len(nets) - n_late]
    clean = (not late or not early) or early[-1][0] < late[0][0]
    n, m, se, t = stats([x[1] * 100 for x in late])
    same = n_late == 0 or (abs(m - summ["late"]["mean"]) < 1e-6 and abs(t - summ["late"]["t"]) < 1e-6)
    alive = n >= 50 and m > 0 and t >= 2
    total += 1
    survivors += alive
    print("%s bets %4d  net mismatches %d  split clean %s  later n=%3d mean=%7.2fc se=%5.2f t=%6.2f  matches summary %s  %s  later from %s"
          % (eid, len(rows), bad, clean, n, m, se, t, same, "SURVIVES" if alive else "dead", late[0][0] if late else "-"))
    if spot:
        step = max(1, len(rows) // spot)
        for r in rows[::step][:spot]:
            m1 = get("/markets/" + r["ticker"])
            res = (m1.get("market") or {}).get("result")
            if res is None:
                m2 = get("/historical/markets/" + r["ticker"])
                res = (m2.get("market") or {}).get("result") or m2.get("error") or m1.get("error")
            want = ("yes" if r["outcome"] == 1 else "no") if r["side"] == "YES" else ("no" if r["outcome"] == 1 else "yes")
            print("    spot %-34s stored side %s outcome %s -> expects result %-3s  Kalshi says %s  %s"
                  % (r["ticker"], r["side"], r["outcome"], want, res, "OK" if res == want else "CHECK"))
print("screens %d, survivors by the brief's bar %d" % (total, survivors))
