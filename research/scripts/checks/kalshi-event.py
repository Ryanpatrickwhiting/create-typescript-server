# Print a Kalshi event's markets (rules once, then one line per market with the top of book).
#   python -I scripts/checks/kalshi-event.py <event ticker> [<event ticker> ...]
# Public unauthenticated endpoints only; 1.3 seconds between requests.
import json
import sys
import time
import urllib.request

BASE = "https://api.elections.kalshi.com/trade-api/v2"


def get(path):
    time.sleep(1.3)
    req = urllib.request.Request(BASE + path, headers={"User-Agent": "research-readonly/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


for ev in sys.argv[1:]:
    e = get(f"/events/{ev}?with_nested_markets=true")["event"]
    ms = e.get("markets") or []
    print("=" * 8, ev, "|", e.get("title"), "|", e.get("sub_title"), "| mutually_exclusive", e.get("mutually_exclusive"), "| fetched", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
    seen = set()
    for m in sorted(ms, key=lambda m: m["ticker"]):
        key = (m.get("rules_primary") or "")[:60]
        if m.get("status") != "active":
            print(f"  {m['ticker']:<34} {m.get('status')} result={m.get('result')}")
            continue
        print(f"  {m['ticker']:<34} bid {m.get('yes_bid_dollars')} x{m.get('yes_bid_size_fp')}  ask {m.get('yes_ask_dollars')} x{m.get('yes_ask_size_fp')}  last {m.get('last_price_dollars')}  OI {m.get('open_interest_fp')}  close {str(m.get('close_time'))[:16]}")
        if key not in seen:
            seen.add(key)
            print("     title:", m.get("title"))
            print("     rule :", (m.get("rules_primary") or "").replace("\n", " "))
            if m.get("rules_secondary"):
                print("     also :", m["rules_secondary"].replace("\n", " ")[:1800])
