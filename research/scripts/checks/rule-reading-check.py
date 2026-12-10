# Main agent's check of Codex's rule-reading survey (reports/rule-reading-codex.md).
#   python -I scripts/checks/rule-reading-check.py <rule-reading data dir> [summary|shape|ladders|cheap]
# summary: recount the retained sample and the review dispositions.
# shape:   print the keys of one record from each main file.
# ladders: my own monotonicity check on numeric threshold ladders, from the refreshed books.
# cheap:   list retained standard markets with a side offered under 15c, largest open interest first.
import collections
import json
import math
import os
import sys

d = sys.argv[1]
mode = sys.argv[2] if len(sys.argv) > 2 else "summary"


def rows(name):
    with open(os.path.join(d, name), encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                yield json.loads(line)


def short(v, n=160):
    s = json.dumps(v, ensure_ascii=True) if not isinstance(v, str) else v
    return s if len(s) <= n else s[:n] + "..."


if mode == "shape":
    for name in ("retained.jsonl", "review-retained.jsonl", "refreshed.jsonl"):
        r = next(rows(name))
        print("==", name)
        for k, v in r.items():
            print("  ", k, "=", short(v))
    sys.exit(0)

if mode == "summary":
    ret = list(rows("retained.jsonl"))
    print("retained", len(ret), "distinct tickers", len({r.get("ticker") for r in ret}))
    rev = list(rows("review-retained.jsonl"))
    print("review rows", len(rev))
    for key in rev[0].keys():
        vals = [r.get(key) for r in rev]
        if all(isinstance(v, (str, bool, int, type(None))) for v in vals):
            c = collections.Counter(vals)
            if 1 < len(c) <= 25:
                print(" ", key, dict(c.most_common(25)))
    sys.exit(0)

ret = {r["ticker"]: r for r in rows("retained.jsonl")}
rev = {r["ticker"]: r for r in rows("review-retained.jsonl")}
ref = {r["ticker"]: r for r in rows("refreshed.jsonl")}


def top(t):
    """Final (yes bid, bid size, yes ask, ask size) from the refreshed book, None where no size."""
    b = (ref.get(t) or {}).get("final_active_top") or {}
    yb, ya = b.get("yes_bid"), b.get("yes_ask")
    f = lambda x: (float(x["price"]), float(x["size"])) if x and float(x.get("size") or 0) > 0 else (None, 0.0)
    return f(yb) + f(ya)


def fee100(p):
    return math.ceil(7 * p * (1 - p) * 100 - 1e-9) / 100  # dollars on 100 contracts


if mode == "reviews":
    c = collections.Counter()
    reasons = collections.Counter()
    for r in rev.values():
        rr = r.get("rule_review") or {}
        c[(rr.get("title_rule_read"), rr.get("verdict"), rr.get("survives"))] += 1
        reasons[(rr.get("reason") or "")[:110]] += 1
    for k, v in c.most_common():
        print(v, k)
    print("distinct reasons (first 110 chars):", len(reasons))
    for k, v in reasons.most_common(12):
        print(" ", v, "|", k)
    print("standard", sum(1 for r in ret.values() if not r["ticker"].startswith("KXMVE")), "combinations", sum(1 for r in ret.values() if r["ticker"].startswith("KXMVE")))
    sys.exit(0)

if mode == "differs":
    n = 0
    for t, r in rev.items():
        rr = r.get("rule_review") or {}
        if rr.get("title_rule_read") not in ("same", None) and not t.startswith("KXMVE"):
            n += 1
            yb, ybs, ya, yas = top(t)
            m = ret[t]
            print(f"{t} | read={rr.get('title_rule_read')} | bid {yb} ask {ya} | OI {m.get('open_interest_fp')} | {m.get('title','')[:90]}")
            print("    ", (rr.get("reason") or "")[:300])
    print(n, "standard markets whose review says the title and rule differ")
    sys.exit(0)

if mode == "ladders":
    # Numeric ladders: within one event, "greater" strikes must be priced non-increasing in the floor,
    # "less" strikes non-decreasing in the cap. A violation that pays: buy YES on the broader market at
    # its ask and NO on the narrower at (1 - its bid); payout at least $1 a pair in every state.
    ev = collections.defaultdict(list)
    for t, m in ret.items():
        if m.get("strike_type") in ("greater", "greater_or_equal", "less", "less_or_equal") and not t.startswith("KXMVE"):
            ev[(m["event_ticker"], m["strike_type"])].append(m)
    pairs = priced = 0
    hits = []
    for (e, st), ms in ev.items():
        key = "floor_strike" if st.startswith("greater") else "cap_strike"
        ms = [m for m in ms if m.get(key) is not None]
        for a in ms:
            for b in ms:
                # a is the broader market (lower floor for "greater", higher cap for "less")
                if (st.startswith("greater") and a[key] < b[key]) or (st.startswith("less") and a[key] > b[key]):
                    pairs += 1
                    _, _, a_ask, a_sz = top(a["ticker"])
                    b_bid, b_sz, _, _ = top(b["ticker"])
                    if a_ask is None or b_bid is None:
                        continue
                    priced += 1
                    cost = 100 * a_ask + 100 * (1 - b_bid) + fee100(a_ask) + fee100(b_bid)
                    if cost < 100:
                        hits.append((100 - cost, a["ticker"], a_ask, a_sz, b["ticker"], b_bid, b_sz))
    print("events with ladders", len(ev), "ordered pairs", pairs, "priced on both needed sides", priced, "paying after fees", len(hits))
    for h in sorted(hits, reverse=True)[:20]:
        print("  $%.2f per 100 pairs: buy YES %s at %.3f (%.0f) and NO %s against bid %.3f (%.0f)" % h)
    sys.exit(0)

if mode == "cheap":
    out = []
    for t, m in ret.items():
        if t.startswith("KXMVE"):
            continue
        yb, ybs, ya, yas = top(t)
        side = None
        if ya is not None and ya < 0.15:
            side = ("YES", ya, yas)
        if yb is not None and yb > 0.85:
            side = ("NO", round(1 - yb, 4), ybs)
        if side:
            out.append((float(m.get("open_interest_fp") or 0), t, side, m))
    out.sort(key=lambda x: -x[0])
    print(len(out), "standard markets with a side offered under 15c in the final refresh")
    cats = collections.Counter(m.get("category") for _, _, _, m in out)
    print(dict(cats))
    want = set(sys.argv[3].split(",")) if len(sys.argv) > 3 else None
    for oi, t, side, m in out:
        if want and m.get("category") not in want:
            continue
        rr = (rev.get(t) or {}).get("rule_review") or {}
        print(f"{t} | {side[0]} at {side[1]} ({side[2]:.0f}) | OI {oi:.0f} | closes {m.get('close_time','')[:10]} | {m.get('title','')[:100]}")
        print("     rule:", (m.get("rules_primary") or "")[:260].replace("\n", " "))
        if m.get("rules_secondary"):
            print("     also:", m["rules_secondary"][:200].replace("\n", " "))
    sys.exit(0)
