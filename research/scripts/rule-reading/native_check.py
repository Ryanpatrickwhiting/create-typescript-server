"""Independent census via /markets and a ticker-by-ticker comparison to nested events."""
import argparse
from collections import Counter
from datetime import datetime, timedelta
from decimal import Decimal
import gzip
import hashlib
import json
import time

from collect import BASE, LOG, OUT, api, check_space


PARAMS = {"status": "open", "limit": 1000, "mve_filter": "exclude"}
PREFIX = BASE + "/markets?status=open&limit=1000&mve_filter=exclude"
MANIFEST = OUT / "native-pages.jsonl"
PENDING = MANIFEST.with_suffix(".pending")


def activity(m):
    return max(Decimal(m.get(k) or "0") for k in ("volume_24h_fp", "open_interest_fp"))


def read_lines(path):
    with path.open(encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def cached(source):
    key = hashlib.sha256(source["url"].encode()).hexdigest()[:24]
    with gzip.open(OUT / "responses" / (key + ".gz"), "rt", encoding="utf-8") as f:
        return json.load(f)


def compact(body):
    data = json.loads(body)
    for i, m in enumerate(data["markets"]):
        if not activity(m):
            data["markets"][i] = {k: m.get(k) for k in ("ticker", "event_ticker", "close_time", "open_time",
                                  "created_time", "status", "open_interest_fp", "volume_24h_fp")}
    return json.dumps(data, separators=(",", ":")).encode()


def crawl():
    if MANIFEST.exists():
        return
    rows = read_lines(PENDING) if PENDING.exists() else []
    cursor = rows[-1]["next_cursor"] if rows else ""
    seen = {r["next_cursor"] for r in rows} - {""}
    if rows and not cursor:
        PENDING.replace(MANIFEST)
        return
    with PENDING.open("a", encoding="utf-8") as out:
        while True:
            check_space()
            requests = sum(1 for x in read_lines(LOG) if x["action"] == "request" and x["url"].startswith(PREFIX))
            # The shared client can make three attempts per page.
            if requests + 3 > 200:
                print("Request budget reached with an outstanding cursor", flush=True)
                return
            params = dict(PARAMS, **({"cursor": cursor} if cursor else {}))
            data, src = api("markets", params, compact=compact)
            cursor = data.get("cursor", "")
            if cursor and cursor in seen:
                raise RuntimeError("Repeated native cursor")
            row = {"page": len(rows) + 1, "count": len(data["markets"]), "next_cursor": cursor,
                   "source": src}
            rows.append(row)
            out.write(json.dumps(row) + "\n")
            out.flush()
            if not cursor:
                break
            seen.add(cursor)
            time.sleep(0.35)
    PENDING.replace(MANIFEST)


def compare():
    native = read_lines(MANIFEST if MANIFEST.exists() else PENDING)
    regular = OUT / "regular-pages.jsonl"
    regular_complete = regular.exists()
    regular_pages = read_lines(regular if regular_complete else regular.with_suffix(".pending"))
    start = datetime.fromisoformat(read_lines(LOG)[0]["at"])
    end = start + timedelta(days=90)
    event_lookup = {}
    rows = {}
    nested = {}
    duplicates = Counter()
    for p in regular_pages:
        for event in cached(p["source"])["events"]:
            event_lookup[event["event_ticker"]] = {k:v for k,v in event.items() if k != "markets"}
            for m in event.get("markets", []):
                duplicates["nested"] += int(m["ticker"] in nested)
                nested[m["ticker"]] = (m["status"], m["close_time"], m.get("open_time"), m.get("event_ticker"))
    for p in native:
        for m in cached(p["source"])["markets"]:
            duplicates["native"] += int(m["ticker"] in rows)
            rows[m["ticker"]] = (m, p["source"])
    only = rows.keys() - nested.keys()
    nested_active = {t for t, m in nested.items() if m[0] == "active"}
    missing = []
    direct_only = []
    for t in sorted(rows.keys() - nested_active):
        m, src = rows[t]
        if m["status"] != "active":
            continue
        e = event_lookup.get(m["event_ticker"], {})
        record = dict(m, series_ticker=e.get("series_ticker", m["event_ticker"].split("-")[0]),
                      event_title=e.get("title"), event_sub_title=e.get("sub_title"),
                      category=e.get("category"), mutually_exclusive=e.get("mutually_exclusive"),
                      settlement_sources=e.get("settlement_sources", []),
                      source_url=src["url"], fetched_at=src["at"], source_request_id=src["id"],
                      native_difference="absent" if t in only else "nested_" + nested[t][0])
        if t in only:
            direct_only.append(record)
        if start <= datetime.fromisoformat(m["close_time"]) <= end and activity(m) > 0:
            missing.append(record)
    with (OUT / "native-direct-only.jsonl").open("w", encoding="utf-8") as f:
        for m in direct_only:
            f.write(json.dumps(m, ensure_ascii=False) + "\n")
    with (OUT / "native-missing-positive.jsonl").open("w", encoding="utf-8") as f:
        for m in sorted(missing,key=activity, reverse=True):
            f.write(json.dumps(m, ensure_ascii=False) + "\n")
    native_end = datetime.fromisoformat(native[-1]["source"]["at"])
    native_begin = datetime.fromisoformat(native[0]["source"]["at"])
    nested_begin = datetime.fromisoformat(regular_pages[0]["source"]["at"])
    nested_end = datetime.fromisoformat(regular_pages[-1]["source"]["at"])
    only_active_nested = nested_active - rows.keys()
    shared = rows.keys() & nested_active
    summary = dict(native_pages=len(native), regular_pages=len(regular_pages), native_complete=MANIFEST.exists(),
                   regular_complete=regular_complete, native_begin=native_begin.isoformat(), native_end=native_end.isoformat(),
                   nested_begin=nested_begin.isoformat(), nested_end=nested_end.isoformat(),
                   native_unique=len(rows), native_statuses=dict(Counter(m["status"] for m,_ in rows.values())),
                   nested_unique=len(nested), nested_active=len(nested_active),
                   shared_active=len(shared), native_only=len(only), supplemental_positive_90d=len(missing),
                   missing_highest_activity=str(max((activity(x) for x in missing), default=Decimal(0))),
                   native_only_new_since_nested_start=sum(datetime.fromisoformat(rows[t][0]["created_time"]) >= nested_begin for t in only if rows[t][0].get("created_time")),
                   nested_active_only=len(only_active_nested),
                   nested_active_only_close_before_native_end=sum(datetime.fromisoformat(nested[t][1]) <= native_end for t in only_active_nested),
                   native_with_nested_nonactive=len(rows.keys() & nested.keys())-len(shared), duplicates=dict(duplicates))
    (OUT / "native-comparison.json").write_text(json.dumps(summary, indent=2))
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("job", choices=("crawl", "compare", "both"), default="both", nargs="?")
    job = p.parse_args().job
    if job in ("crawl", "both"):
        crawl()
    if job in ("compare", "both"):
        compare()
