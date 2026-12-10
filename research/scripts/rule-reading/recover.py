"""Recover named market records in URL-length-bounded public batches."""
import argparse
import hashlib
import json
from urllib.parse import urlencode
from collect import OUT, api, check_space


def batches(tickers):
    batch = []
    for ticker in tickers:
        candidate = batch + [ticker]
        if batch and (len(candidate) > 90 or len(urlencode({"tickers":",".join(candidate)})) > 6000):
            yield batch
            batch = []
        batch.append(ticker)
    if batch:
        yield batch


def recover(filename, prefix, snapshot=""):
    rows = [json.loads(s) for s in (OUT / filename).read_text(encoding="utf-8").splitlines()]
    wanted = {r["ticker"] for r in rows}
    covered = set()
    for path in (OUT.glob("detail-*.json") if not snapshot else []):
        obj = json.loads(path.read_text(encoding="utf-8"))
        for m in obj["data"].get("markets", []):
            covered.add(m["ticker"])
    used = 0
    for group in batches(sorted(wanted - covered)):
        check_space()
        data, src = api("markets", {"tickers":",".join(group), "limit":1000}, snapshot=snapshot)
        if any(m["ticker"] not in group for m in data["markets"]) or data.get("cursor"):
            raise ValueError("Market lookup returned unrelated or truncated records")
        key = hashlib.sha256(",".join(group).encode()).hexdigest()[:12]
        file = OUT / ("detail-" + prefix + "-" + key + ".json")
        file.write_text(json.dumps({"source":src,"data":data},ensure_ascii=False), encoding="utf-8")
        covered.update(m["ticker"] for m in data["markets"])
        used += 1
    print(json.dumps(dict(request_groups=used, wanted=len(wanted), unresolved=sorted(wanted-covered))))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("filename")
    p.add_argument("prefix")
    p.add_argument("--snapshot", default="", help="Refresh every named market instead of filling missing records")
    a = p.parse_args()
    recover(a.filename, a.prefix, a.snapshot)
