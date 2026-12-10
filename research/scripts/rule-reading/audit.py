"""Recount selection membership from source pages; check reviews, sources and request pacing."""
from collections import Counter, defaultdict
from datetime import datetime
from decimal import Decimal
import gzip
import hashlib
import json
from collect import OUT


def read(name):
    with (OUT / name).open(encoding="utf-8-sig") as f:
        return [json.loads(x) for x in f if x.strip()]


def cached(src):
    key = hashlib.sha256(src["url"].encode()).hexdigest()[:24]
    with gzip.open(OUT / "responses" / (key + ".gz"), "rt", encoding="utf-8") as f:
        return json.load(f)


def main():
    rows = read("retained.jsonl")
    selected = {m["ticker"] for m in rows}
    summary = json.loads((OUT / "retained-summary.json").read_text())
    floor = Decimal(summary["floor"])
    begin, end = (datetime.fromisoformat(summary[k]) for k in ("start","end"))
    independent = set()
    first_seen = {}
    first_page = {}
    last_page = {}
    counts = {}
    leg_events = {leg["event_ticker"] for m in rows for leg in m.get("mve_selected_legs", [])}
    component_sources = {}
    def qualifies(m, as_of):
        return (m["status"] == "active" and max(begin, as_of) < datetime.fromisoformat(m["close_time"]) <= end
                and (Decimal(m["volume_24h_fp"]) > floor or Decimal(m["open_interest_fp"]) > floor))
    for name in summary["pages_by_kind"]:
        filename = OUT / (name + "-pages.jsonl")
        if not filename.exists():
            filename = filename.with_suffix(".pending")
        pages = read(filename.name)[:summary["pages_by_kind"][name]]
        first_page[name] = pages[0]["source"]
        last_page[name] = pages[-1]["source"]
        counter = Counter()
        event_ids = set()
        oldest = newest = None
        for p in pages:
            data = cached(p["source"])
            as_of = datetime.fromisoformat(p["source"]["at"])
            if name != "regular":
                blocks = [data["markets"]]
            else:
                counter["events"] += len(data["events"])
                for e in data["events"]:
                    event_ids.add(e["event_ticker"])
                    if e["event_ticker"] in leg_events:
                        component_sources[e["event_ticker"]] = dict(event_ticker=e["event_ticker"],
                            series_ticker=e["series_ticker"], source_level="event",
                            settlement_sources=e.get("settlement_sources", []), source_url=p["source"]["url"],
                            fetched_at=p["source"]["at"], source_request_id=p["source"]["id"])
                blocks = (e.get("markets", []) for e in data["events"])
            for markets in blocks:
                for m in markets:
                    counter["rows"] += 1
                    key = m["ticker"]
                    source_id = p["source"]["id"]
                    if source_id < first_seen.get(key, float("inf")):
                        first_seen[key] = source_id
                        if qualifies(m, as_of):
                            independent.add(key)
                        else:
                            independent.discard(key)
                    if m["status"] != "active":
                        continue
                    if name != "regular":
                        event_ids.add(m["event_ticker"])
                        if m.get("created_time"):
                            created = datetime.fromisoformat(m["created_time"])
                            oldest = min(oldest, created) if oldest else created
                            newest = max(newest, created) if newest else created
                    counter["active_rows"] += 1
                    if qualifies(m, as_of):
                        counter["qualified_rows"] += 1
        counts[name] = dict(counter, pages=len(pages), distinct_events=len(event_ids), terminal=not data.get("cursor"),
                            oldest_observed_creation=oldest.isoformat() if oldest else None,
                            newest_observed_creation=newest.isoformat() if newest else None)
    for m in read("native-direct-only.jsonl"):
        if qualifies(m,datetime.fromisoformat(m["fetched_at"])):
            independent.add(m["ticker"])
    assert independent == selected and len(rows) == len(selected) == summary["retained"]
    screened = read("screen-markets.jsonl")
    assert len(screened) == len(selected) and {m["ticker"] for m in screened} == selected
    docs = read("terms-index.jsonl")
    docs_by_series = {m["series_ticker"]:m for m in docs}
    assert all(m["series_ticker"] in docs_by_series for m in rows)
    review = {}
    for owner in ("civic","culture","economy","team","props","screen","combinations"):
        for m in read("review-" + owner + ".jsonl"):
            if m["ticker"] in selected:
                assert m["ticker"] not in review
                review[m["ticker"]] = (owner, m)
    assert selected == review.keys(), (len(selected - review.keys()), sorted(selected - review.keys())[:5])
    prices = {r["ticker"]:r for r in read("refreshed.jsonl")}
    assert prices.keys() == selected
    flags = {r["ticker"]:r for r in screened}
    with (OUT / "review-retained.jsonl").open("w", encoding="utf-8") as f:
        for ticker in sorted(selected):
            family, original = review[ticker]
            r = prices[ticker]
            joined = dict(ticker=ticker, group=family, flagged=flags[ticker]["flagged"],
                rule_review=original, latest_book_classification=r["classification"],
                latest_book_top=r["final_active_top"], fresh_market_request=r["market_source"].get("id"),
                fresh_book_request=r["book_source"].get("id"), price_review_flags=r["review_reasons"])
            f.write(json.dumps(joined,ensure_ascii=False) + "\n")
    journal = read("requests.jsonl")
    catalog_source = next(r for r in journal if r["action"] == "response" and r["url"].endswith("/series"))
    catalog = {s["ticker"]:s for s in cached(catalog_source)["series"]}
    for event in sorted(leg_events - component_sources.keys()):
        parts = event.split("-")
        series = next(("-".join(parts[:i]) for i in range(len(parts)-1,0,-1)
                       if "-".join(parts[:i]) in catalog), None)
        component_sources[event] = dict(event_ticker=event, series_ticker=series, source_level="series only",
            settlement_sources=catalog.get(series,{}).get("settlement_sources",[]), source_url=catalog_source["url"],
            fetched_at=catalog_source["at"], source_request_id=catalog_source["id"])
    with (OUT / "component-sources.jsonl").open("w", encoding="utf-8") as f:
        for event in sorted(component_sources):
            f.write(json.dumps(component_sources[event],ensure_ascii=False) + "\n")
    starts = [r for r in journal if r["action"] == "request"]
    assert len(starts) <= 4000 and [r["id"] for r in starts] == list(range(1,len(starts)+1))
    paid = defaultdict(list)
    for r in starts:
        paid[r["host"]].append(datetime.fromisoformat(r["at"]))
    spacing = {h:min((b-a).total_seconds() for a,b in zip(t,t[1:])) for h,t in paid.items() if len(t)>1}
    assert all(gap >= 1.3 for gap in spacing.values())
    statuses = Counter(str(r.get("code")) for r in journal if r["action"] != "request")
    endpoint_depth = [(m["ticker"],side) for m in rows for side in ("bid","ask")
                      if Decimal(m.get("yes_" + side + "_size_fp") or 0) > 0
                      and Decimal(m["yes_" + side + "_dollars"]) in (0,1)]
    report = dict(census=counts, first_pages=first_page, last_pages=last_page, independent_retained=len(independent),
        selected_by_category=dict(Counter(m["category"] for m in rows)), source_flagged=sum(m["flagged"] for m in screened),
        unique_human_review_rows=len(review), distinct_pdfs=len({m["url"] for m in docs if m.get("text_path")}),
        series_with_extracted_pdf=sum(bool(m.get("text_path")) for m in docs),
        current_source_requests=len(starts), requests_by_host={h:len(v) for h,v in paid.items()},
        min_start_spacing_seconds=spacing, http_status_counts=dict(statuses))
    report["positive_size_at_endpoint_price"] = endpoint_depth
    (OUT / "audit.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({k:v for k,v in report.items() if k not in ("first_pages","last_pages")},indent=2))


if __name__ == "__main__":
    main()
