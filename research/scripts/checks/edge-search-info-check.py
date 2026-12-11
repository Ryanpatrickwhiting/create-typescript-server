"""Main agent's check of the edge search's "information beyond the price" numbers (round 2 on).

Usage: python -I scripts/checks/edge-search-info-check.py <edge-search data dir>

For each E0NN-signals.ndjson (one row per quoted contract: date, at, paid, y, x, b, a) and its
E0NN.json summary (cut, info), this rebuilds, with code that shares nothing with the screens:
  weight = clip(sum x(y-m) / sum x^2, 0, 1) on rows dated before the cut and paid before the first
           later decision (m is the quote midpoint);
  gain   = mean over later rows of (y-m)^2 - (y-clip(m + weight x))^2, with its paired SE.
It also checks that no fitted row's payoff was known after the first later decision.
"""
import json, math, sys, glob, os, datetime


def clip(v):
    return min(1.0, max(0.0, v))


def main(folder):
    bad = 0
    for path in sorted(glob.glob(os.path.join(folder, "E*-signals.ndjson"))):
        ident = os.path.basename(path).split("-")[0]
        summary = json.load(open(os.path.join(folder, ident + ".json"), encoding="utf-8"))
        cut, info = summary["cut"], summary.get("info") or {}
        rows = [json.loads(line) for line in open(path, encoding="utf-8") if line.strip()]
        cut_sec = datetime.datetime.fromisoformat(cut + "T00:00:00+00:00").timestamp()
        late = [r for r in rows if r["date"] >= cut]
        first = min([r["at"] for r in late] + [cut_sec])
        early = [r for r in rows if r["date"] < cut and r["paid"] < first]
        leak = sum(1 for r in early if r["paid"] >= first)
        mid = lambda r: (r["b"] + r["a"]) / 2
        den = sum(r["x"] ** 2 for r in early)
        weight = clip(sum(r["x"] * (r["y"] - mid(r)) for r in early) / den) if den else 0.0
        diffs = [(r["y"] - mid(r)) ** 2 - (r["y"] - clip(mid(r) + weight * r["x"])) ** 2 for r in late]
        n = len(diffs)
        mean = sum(diffs) / n if n else float("nan")
        se = math.sqrt(sum((d - mean) ** 2 for d in diffs) / (n - 1) / n) if n > 1 else float("nan")
        gain = info.get("gain") or {}

        def same(mine, theirs):
            if theirs is None or (isinstance(theirs, float) and math.isnan(theirs)):
                return mine != mine or n == 0
            return abs(mine - theirs) < 1e-9

        ok = (len(early) == info.get("fit", 0) and abs(weight - (info.get("weight") or 0.0)) < 1e-9
              and (n == 0 or (gain.get("n") == n and same(mean, gain.get("mean")) and (n < 2 or same(se, gain.get("se"))))))
        bad += 0 if ok and not leak else 1
        print("%s cut %s  fit n=%3d weight=%.4f  later n=%3d gain=%+.6f se=%.6f  matches summary %s  leaked fit rows %d"
              % (ident, cut, len(early), weight, n, mean, se, ok, leak))
    print("screens with a mismatch or a leak: %d" % bad)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
