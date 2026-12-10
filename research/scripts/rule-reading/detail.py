"""Fetch specific evidence requested by readers, with timestamps and book depth."""
import argparse
import json
from collect import OUT, api


def evidence(endpoint, params, tag, snapshot=""):
    data, source = api(endpoint, params, snapshot=snapshot)
    save = OUT / ("detail-" + tag + ".json")
    save.write_text(json.dumps({"source":source,"data":data}, ensure_ascii=False), encoding="utf-8")
    print(tag, source["at"], source["id"], flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("kind", choices=["books", "markets", "events", "collections", "legs"])
    p.add_argument("tickers", nargs="+")
    p.add_argument("--tag", default="")
    p.add_argument("--snapshot", default="", help="A unique local label obtains a fresh observation of the same URL")
    a = p.parse_args()
    if a.kind == "legs":
        # Short chunks keep the query URL within the API gateway's size limit.
        for i in range(0,len(a.tickers),45):
            batch = a.tickers[i:i+45]
            evidence("markets", {"tickers":",".join(batch), "limit":1000}, a.tag + "legs-" + str(i), a.snapshot)
    else:
        for t in a.tickers:
            path = {"books":"markets/"+t+"/orderbook", "markets":"markets/"+t,
                    "events":"events/"+t, "collections":"multivariate_event_collections/"+t}[a.kind]
            params = {"depth":5} if a.kind == "books" else None
            evidence(path, params, a.tag + a.kind + "-" + t, a.snapshot)
