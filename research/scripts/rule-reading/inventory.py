"""Enumerate native events with nested markets and the separate open multivariate feed."""
from collect import OUT, pages, progress, check_space, now, api
from datetime import datetime, timedelta
from decimal import Decimal
import argparse
import collections
import gzip
import hashlib
import json
import time


# The market API lists combinations newest first. Separate creation windows let us
# reach older open contracts even when the newest cursor exceeds the request budget.
OLDER_WINDOWS = {"mve-week": (None, 168), "mve-fourday": (168, 96), "mve-twoday": (168, 48),
                 "mve-day": (168, 24), "mve-sixhour": (24, 6)}


def activity(m):
    return max(Decimal(m.get(k) or "0") for k in ("volume_24h_fp", "open_interest_fp"))


def compact_mve(body):
    data = json.loads(body)
    for i, m in enumerate(data["markets"]):
        has_depth = any(Decimal(m.get(key) or "0") > 0 for key in ("yes_bid_size_fp", "yes_ask_size_fp"))
        if activity(m) == 0 and not has_depth:
            # Keep priced siblings even if they have never traded. For other ineligible
            # rows preserve the explicit zero-depth observation alongside census inputs.
            data["markets"][i] = {k: m.get(k) for k in ("ticker", "event_ticker", "close_time", "status",
                "volume_24h_fp", "open_interest_fp", "yes_bid_size_fp", "yes_ask_size_fp",
                "yes_bid_dollars", "yes_ask_dollars")}
    return json.dumps(data, separators=(",", ":")).encode()


def collect(kind):
    OUT.mkdir(parents=True, exist_ok=True)
    pending = OUT / (kind + "-pages.pending")
    done = OUT / (kind + "-pages.jsonl")
    if done.exists():
        return
    previous = [json.loads(x) for x in pending.read_text().splitlines()] if pending.exists() else []
    cursor = ""
    if previous:
        key = hashlib.sha256(previous[-1]["source"]["url"].encode()).hexdigest()[:24]
        with gzip.open(OUT / "responses" / (key + ".gz"), "rt", encoding="utf-8") as f:
            cursor = json.load(f)["cursor"]
        if not cursor:
            pending.replace(done)
            return
    if kind == "regular":
        stream = pages("events", {"status": "open", "limit": 200, "with_nested_markets": "true"}, "events", cursor=cursor)
    else:
        params = {"status": "open", "limit": 1000, "mve_filter": "only"}
        if kind in OLDER_WINDOWS:
            start = datetime.fromisoformat(json.loads((OUT / "requests.jsonl").read_text().splitlines()[0])["at"])
            earliest, latest = OLDER_WINDOWS[kind]
            if earliest is not None:
                params["min_created_ts"] = int((start - timedelta(hours=earliest)).timestamp())
            params["max_created_ts"] = int((start - timedelta(hours=latest)).timestamp())
        stream = pages("markets", params, "markets", compact_mve, cursor)
    records = sum(p["count"] for p in previous)
    # Keep every consumer of the shared client moving between cursor pages.
    with pending.open("a") as manifest:
        for page, (items, src) in enumerate(stream, 1 + len(previous)):
            check_space()
            records += len(items)
            manifest.write(json.dumps(dict(page=page, count=len(items), source=src)) + "\n")
            manifest.flush()
            if page == 1 or page % 25 == 0:
                progress(f"inventory {kind} page {page}, {records} records")
            stop = OUT / (kind + "-stop-at.txt")
            if stop.exists() and page >= int(stop.read_text()) and len(items) >= 1000:
                progress(f"inventory {kind} paused at page {page} with cursor outstanding")
                return
            time.sleep(0.30)
    pending.replace(done)
    progress(f"inventory {kind} cursor exhausted, {page} pages, {records} records")


def manifest_snapshot(kinds):
    entries = []
    for kind in kinds:
        file = OUT / (kind + "-pages.jsonl")
        if not file.exists():
            file = file.with_suffix(".pending")
        for line in file.read_text().splitlines():
            entries.append((kind, json.loads(line)["source"]))
    return sorted(entries, key=lambda item:item[1]["id"])


def groups(entries):
    for kind, src in entries:
        key = hashlib.sha256(src["url"].encode()).hexdigest()[:24]
        with gzip.open(OUT / "responses" / (key + ".gz"), "rt", encoding="utf-8") as f:
            obj = json.load(f)
        if kind == "regular":
            for e in obj["events"]:
                yield e, e.get("markets", []), src
        else:
            yield {}, obj["markets"], src


def selection(kinds, dest):
    # The first pass stores census IDs and positive activity only. Full JSON records for
    # millions of unselected combinations would use several gigabytes of memory.
    scores = {}
    events, tickers = set(), set()
    duplicates = active = within = 0
    first = json.loads((OUT / "requests.jsonl").read_text().splitlines()[0])["at"]
    start = datetime.fromisoformat(first)
    end = start + timedelta(days=90)
    entries = manifest_snapshot(kinds)
    supplement = OUT / "native-direct-only.jsonl"
    direct = [json.loads(l) for l in supplement.read_text(encoding="utf-8").splitlines()] if supplement.exists() and "regular" in kinds else []
    for e, markets, src in groups(entries):
        as_of = max(start, datetime.fromisoformat(src["at"]))
        if e:
            events.add(e["event_ticker"])
        for m in markets:
            ticker = m["ticker"]
            if ticker in tickers:
                duplicates += 1
                continue
            tickers.add(ticker)
            if m["status"] == "active":
                active += 1
                events.add(m["event_ticker"])
                if as_of < datetime.fromisoformat(m["close_time"]) <= end:
                    within += 1
                    score = activity(m)
                    if score > 0:
                        scores[ticker] = score
    for m in direct:
        if m["ticker"] in tickers:
            continue
        tickers.add(m["ticker"])
        if m["status"] != "active":
            continue
        active += 1
        events.add(m["event_ticker"])
        if max(start,datetime.fromisoformat(m["fetched_at"])) < datetime.fromisoformat(m["close_time"]) <= end:
            within += 1
            if activity(m) > 0:
                scores[m["ticker"]] = activity(m)
    # Nearest round floor producing ~2,300, without selecting on wording or price.
    floors = [Decimal(x) * 10**p for p in range(0,8) for x in (1, 2, 3, 5, 7)]
    counts = collections.Counter(scores.values())
    n_for = {f: sum(n for x,n in counts.items() if x > f) for f in floors}
    suitable = [f for f in floors if 1500 <= n_for[f] <= 3000]
    floor = min(suitable or floors, key=lambda f: abs(n_for[f] - 2300))
    wanted = {t for t, score in scores.items() if score > floor}
    selected_by_ticker = {m["ticker"]:m for m in direct if m["ticker"] in wanted}
    catalog, catalog_src = api("series")
    by_series = {r["ticker"]:r for r in catalog["series"]}
    for e, markets, src in groups(entries):
        for m in markets:
            if m["ticker"] not in wanted or m["ticker"] in selected_by_ticker:
                continue
            parts = m["event_ticker"].split("-")
            series = e.get("series_ticker") or next(("-".join(parts[:i]) for i in range(len(parts)-1,0,-1)
                           if "-".join(parts[:i]) in by_series), parts[0])
            metadata = by_series.get(series, {})
            selected_by_ticker[m["ticker"]] = dict(m, series_ticker=series,
                  category=e.get("category") or ("Unspecified" if e else "Multivariate"), event_title=e.get("title"),
                  event_sub_title=e.get("sub_title"), mutually_exclusive=e.get("mutually_exclusive"),
                  settlement_sources=e.get("settlement_sources", []), source_url=src["url"],
                  series_settlement_sources=metadata.get("settlement_sources", []),
                  contract_terms_url=metadata.get("contract_terms_url"), contract_url=metadata.get("contract_url"),
                  series_source_request_id=catalog_src["id"],
                  fetched_at=src["at"], source_request_id=src["id"])
    selected = list(selected_by_ticker.values())
    for m in selected:
        # Preserve the difference between an absent listing field and a published zero.
        for key in ("title", "subtitle", "yes_sub_title", "no_sub_title", "rules_primary", "rules_secondary",
                    "early_close_condition", "strike_type", "floor_strike", "cap_strike", "custom_strike",
                    "close_time", "expiration_time", "expected_expiration_time", "latest_expiration_time",
                    "yes_bid_dollars", "yes_ask_dollars", "yes_bid_size_fp", "yes_ask_size_fp", "last_price_dollars",
                    "volume_fp", "volume_24h_fp", "open_interest_fp"):
            m.setdefault(key, None)
    with (OUT / (dest + ".jsonl")).open("w", encoding="utf-8") as f:
        for m in sorted(selected, key=lambda m:m["ticker"]):
            f.write(json.dumps(m, ensure_ascii=False) + "\n")
    summary = dict(start=first, end=end.isoformat(), events=len(events), all_nested_or_direct=len(tickers),
                   active=active, close_in_window=within, positive=len(scores), duplicates=duplicates,
                   floor=str(floor), retained=len(selected), series=len({m["series_ticker"] for m in selected}),
                   events_kept=len({m["event_ticker"] for m in selected}), floor_counts={str(k):v for k,v in n_for.items()},
                   pages_by_kind=dict(collections.Counter(kind for kind,_ in entries)),
                   last_request_by_kind={kind:next(src["id"] for k,src in reversed(entries) if k==kind) for kind in kinds},
                   finished=now())
    (OUT / (dest + "-summary.json")).write_text(json.dumps(summary, indent=2))
    print(summary)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("job", choices=["regular", "mve", *OLDER_WINDOWS, "select"])
    p.add_argument("--kinds", nargs="+")
    p.add_argument("--dest", default="retained")
    args = p.parse_args()
    kinds = args.kinds or [k for k in ("regular","mve",*OLDER_WINDOWS) if any(OUT.glob(k + "-pages.*"))]
    selection(kinds,args.dest) if args.job == "select" else collect(args.job)
