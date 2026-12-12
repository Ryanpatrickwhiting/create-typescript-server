"""Main agent's recomputation of E043 (declared in reports/TEST-LEDGER.md on 2026-12-11).

Usage: python -I scripts/checks/e043-check.py <research-ideas-data dir> [--spot N]

Shares no code with the screen. From the one-minute candles in funding-carry/<COIN>-USD it rebuilds
the burst signal for every bet, checks the contract is one the declaration allows, that the side is
against the signal, the entry, fee, cash charge and net, and then the declared pass test (mean above
zero in both periods; t on daily sums of 2 or more over 50 or more days). With --spot N it re-fetches
N settlements per coin from Kalshi's public API.
"""
import gzip, json, math, os, sys, time, datetime, random, urllib.request

CUT = "2026-07-01"


def candles(root, coin, day, cache={}):
    key = (coin, day)
    if key not in cache:
        path = os.path.join(root, "funding-carry", coin + "-USD", day + ".jsonl.gz")
        rows = {}
        if os.path.exists(path):
            with gzip.open(path, "rt") as f:
                for line in f:
                    if line.strip():
                        r = json.loads(line)
                        rows[r[0]] = r
        cache[key] = rows
    return cache[key]


def burst(root, coin, end):
    rows = []
    for t in range(end - 65 * 60, end, 60):
        day = datetime.datetime.fromtimestamp(t, datetime.timezone.utc).strftime("%Y-%m-%d")
        r = candles(root, coin, day).get(t)
        if r is None:
            return None
        rows.append(r)
    blocks = [sum(r[5] for r in rows[i * 5:i * 5 + 5]) for i in range(13)]
    last_vol = blocks.pop()
    blocks.sort()
    median = (blocks[5] + blocks[6]) / 2
    lo = min(r[3] for r in rows[-5:])
    hi = max(r[2] for r in rows[-5:])
    last = rows[-1][4]
    if median <= 0 or last_vol < 2.5 * median or hi <= lo:
        return None
    return 0.08 * (2 * (last - lo) / (hi - lo) - 1)


def fee(p):
    return math.ceil(700 * p * (1 - p) - 1e-9) / 10000


def stats(v):
    n = len(v)
    if n < 2:
        return n, float("nan"), float("nan"), float("nan")
    m = sum(v) / n
    se = math.sqrt(sum((x - m) ** 2 for x in v) / (n - 1) / n)
    return n, m, se, m / se if se else float("nan")


def main(root, spot):
    path = os.path.join(root, "edge-search", "E043-bets.ndjson")
    bets = [json.loads(line) for line in open(path, encoding="utf-8") if line.strip()]
    summary = json.load(open(os.path.join(root, "edge-search", "E043.json"), encoding="utf-8"))
    bad = 0
    for coin, prefix in (("BTC", "KXBTC15M-"), ("ETH", "KXETH15M-")):
        rows = [b for b in bets if b["ticker"].startswith(prefix)]
        problems = {"contract": 0, "signal": 0, "side": 0, "arith": 0, "dup": 0}
        seen = set()
        for b in rows:
            open_t = b["at"] - 120
            day = datetime.datetime.fromtimestamp(open_t, datetime.timezone.utc).strftime("%Y-%m-%d")
            ok = open_t % 3600 == 1800 and "2025-10-01" <= day <= "2026-12-08" and b["signal"]["close"] - open_t == 900
            if coin == "BTC" and open_t % 21600 == 5400:
                ok = False
            problems["contract"] += 0 if ok else 1
            problems["dup"] += 1 if b["event"] in seen else 0
            seen.add(b["event"])
            x = burst(root, coin, open_t - 60)
            if x is None or abs(x) < 0.02 - 1e-12 or abs(x - b["signal"]["burstX"]) > 1e-9:
                problems["signal"] += 1
                continue
            side = "NO" if x > 0 else "YES"
            problems["side"] += 0 if side == b["side"] else 1
            entry = (b["a"] + 0.01) if side == "YES" else (1 - b["b"] + 0.01)
            f = fee(entry)
            cash = (entry + f) * 0.05 * max(86400, b["paid"] - b["at"]) / (365 * 86400)
            won = b["outcome"]
            net = won - entry - f - cash
            if abs(net - b["net"]) > 1e-9 or abs(entry - b["entry"]) > 1e-9:
                problems["arith"] += 1
        early = [b for b in rows if b["date"] < CUT]
        late = [b for b in rows if b["date"] >= CUT]
        daily = {}
        for b in rows:
            daily[b["date"]] = daily.get(b["date"], 0.0) + b["net"]
        ne, me, _, _ = stats([b["net"] for b in early])
        nl, ml, _, _ = stats([b["net"] for b in late])
        na, ma, _, _ = stats([b["net"] for b in rows])
        nd, md, sd, td = stats(list(daily.values()))
        passes = me > 0 and ml > 0 and td >= 2 and nd >= 50
        s = summary[coin]
        agree = (s["early"]["n"] == ne and s["late"]["n"] == nl and abs(s["early"]["mean"] - 100 * me) < 1e-6
                 and abs(s["late"]["mean"] - 100 * ml) < 1e-6 and abs(s["days"]["t"] - td) < 1e-6 and s["qualifies"] == passes)
        bad += sum(problems.values()) + (0 if agree else 1)
        print("%s bets %d  problems %s" % (coin, len(rows), problems))
        print("   before %s: n %d mean %+.3fc | from: n %d mean %+.3fc | all: n %d mean %+.3fc | daily sums: %d days t %+.3f | passes %s | matches summary %s"
              % (CUT, ne, 100 * me, nl, 100 * ml, na, 100 * ma, nd, td, passes, agree))
        if spot:
            random.seed(43)
            for b in random.sample(rows, min(spot, len(rows))):
                url = "https://api.elections.kalshi.com/trade-api/v2/markets/" + b["ticker"]
                data = None
                for u in (url, url.replace("/markets/", "/historical/markets/")):
                    try:
                        req = urllib.request.Request(u, headers={"User-Agent": "research-readonly/1.0"})
                        data = json.load(urllib.request.urlopen(req, timeout=30))["market"]
                        break
                    except Exception:
                        time.sleep(1.4)
                time.sleep(1.4)
                if data is None:
                    print("   spot %s not fetched" % b["ticker"]); bad += 1; continue
                expect = b["side"].lower() if b["outcome"] == 1 else ("no" if b["side"] == "YES" else "yes")
                good = data.get("result") == expect
                bad += 0 if good else 1
                print("   spot %s side %s outcome %d expects %s, Kalshi says %s %s" % (b["ticker"], b["side"], b["outcome"], expect, data.get("result"), "OK" if good else "MISMATCH"))
    print("problems in all: %d" % bad)
    return 1 if bad else 0


if __name__ == "__main__":
    n = int(sys.argv[sys.argv.index("--spot") + 1]) if "--spot" in sys.argv else 0
    sys.exit(main(sys.argv[1], n))
