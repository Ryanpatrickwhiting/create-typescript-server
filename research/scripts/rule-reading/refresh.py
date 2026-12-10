"""Refresh a frozen selection. Pass --offline-check to verify parsing without any requests."""
import argparse
from collections import Counter, defaultdict
from datetime import datetime
from decimal import Decimal
import hashlib
from itertools import groupby
import json
import re
from urllib.error import URLError, HTTPError
from urllib.parse import urlencode

from collect import BASE, LOG, OUT, api, check_space


D = Decimal
SIDES = ("yes_bid", "yes_ask")
FIELDS = ("title", "subtitle", "yes_sub_title", "no_sub_title", "rules_primary", "rules_secondary",
          "early_close_condition", "can_close_early", "strike_type", "floor_strike", "cap_strike",
          "custom_strike", "mve_selected_legs", "allowed_leg_misses", "close_time", "open_time",
          "expected_expiration_time", "expiration_time", "latest_expiration_time", "market_type",
          "settlement_bounds_type", "settlement_timer_seconds", "notional_value_dollars", "status")


def read_lines(path):
    with path.open(encoding="utf-8-sig") as f:
        return [json.loads(line) for line in f if line.strip()]


def write_file(path, content):
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(content, encoding="utf-8")
    tmp.replace(path)


def jsonl(path, rows):
    write_file(path, "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows))


def batches(markets, limit):
    ordered = sorted(markets, key=lambda m: (m["event_ticker"], m["ticker"]))
    current = []
    for _, group in groupby(ordered, key=lambda m: m["event_ticker"]):
        siblings = list(group)
        if current and len(current) + len(siblings) > limit:
            yield current
            current = []
        for i in range(0, len(siblings), limit):
            current.extend(siblings[i:i + limit])
            if len(current) == limit:
                yield current
                current = []
    if current:
        yield current


def best_levels(levels, depth):
    sizes = defaultdict(Decimal)
    for price, size in levels:
        p, q = D(str(price)), D(str(size))
        if not 0 <= p <= 1 or q < 0:
            raise ValueError("Invalid order-book price or size")
        if q > 0:
            sizes[p] += q
    return [[str(p), str(sizes[p])] for p in sorted(sizes, reverse=True)[:depth]]


def compact_books(body, depth):
    payload = json.loads(body)
    for row in payload.get("orderbooks", []):
        book = row.get("orderbook_fp") or {}
        for side in ("yes_dollars", "no_dollars"):
            if isinstance(book.get(side), list):
                book[side] = best_levels(book[side], depth)
    return json.dumps(payload, separators=(",", ":")).encode()


def market_top(m):
    out = {}
    for side in SIDES:
        price, size = m.get(side + "_dollars"), m.get(side + "_size_fp")
        if price is not None and size is not None and D(str(size)) > 0:
            if not 0 <= D(str(price)) <= 1:
                raise ValueError("Invalid market-listing quote")
            out[side] = {"price": str(price), "size": str(size)}
    return out


def book_top(row):
    book = row.get("orderbook_fp") or {}
    if not all(isinstance(book.get(side), list) for side in ("yes_dollars", "no_dollars")):
        return None
    out = {}
    for side, field in (("yes_bid", "yes_dollars"), ("yes_ask", "no_dollars")):
        levels = best_levels(book[field], 1)
        if levels:
            price, size = levels[0]
            out[side] = {"price": price if side == "yes_bid" else str(1 - D(price)), "size": size}
    return out


def cheap_sides(top):
    out = set()
    if "yes_ask" in top and D(top["yes_ask"]["price"]) < D(".15"):
        out.add("yes_under_15c")
    if "yes_bid" in top and D(top["yes_bid"]["price"]) > D(".85"):
        out.add("no_under_15c")
    return out


def band(price):
    if price < D(".15"):
        return "under_15c"
    if price == D(".15"):
        return "equal_15c"
    if price < D(".85"):
        return "between_15c_and_85c"
    return "equal_85c" if price == D(".85") else "over_85c"


def lookup(kind, tickers, depth, snapshot):
    if kind == "market":
        endpoint, field = "markets", "markets"
        params = [("tickers", ",".join(tickers)), ("limit", "1000")]
        compact = None
    else:
        endpoint, field = "markets/orderbooks", "orderbooks"
        params = [("tickers", t) for t in tickers] + [("depth", str(depth))]
        compact = lambda body: compact_books(body, depth)
    url = BASE + "/" + endpoint + "?" + urlencode(params)
    try:
        payload, src = api(endpoint, params, compact=compact, snapshot=snapshot)
    except (URLError, TimeoutError, ConnectionError) as exc:
        if isinstance(exc, HTTPError) and exc.code in (401, 403):
            raise
        if isinstance(exc, HTTPError) and exc.code in (400, 413, 414) and len(tickers) > 40:
            mid = len(tickers) // 2
            return lookup(kind, tickers[:mid], depth, snapshot) | lookup(kind, tickers[mid:], depth, snapshot)
        errors = [r for r in read_lines(LOG) if r.get("snapshot") == snapshot and r["url"] == url and r["action"] == "error"]
        src = errors[-1] if errors else {"url": url, "snapshot": snapshot}
        return {t: (None, src, str(exc)) for t in tickers}
    if not isinstance(payload.get(field), list):
        return {t: (None, src, "Response lacks the expected " + field + " list") for t in tickers}
    if payload.get("cursor"):
        raise RuntimeError("Ticker-filtered response unexpectedly has another page: " + url)
    wanted = set(tickers)
    index = {}
    for row in payload[field]:
        t = row.get("ticker")
        if t not in wanted or t in index:
            raise RuntimeError("Unexpected or duplicate ticker in filtered response: " + str(t))
        index[t] = row
    return {t: (index[t], src, None) if t in index else (None, src, "Ticker omitted from successful response")
            for t in tickers}


def observation(old, market_item, book_item, move):
    m, market_src, market_issue = market_item
    b, book_src, book_issue = book_item
    book = book_top(b) if b is not None else None
    if b is not None and book is None:
        book_issue = "Missing or malformed orderbook_fp side arrays"
    old_top = market_top(old)
    listing = market_top(m) if m is not None else None
    changes = {k: {"before": old.get(k), "after": m.get(k)} for k in FIELDS if old.get(k) != m.get(k)} if m else {}
    status = m.get("status") if m else None
    if m is None or not status:
        state = "market_status_unavailable"
    elif status != "active":
        state = "inactive"
    elif book is None:
        state = "active_book_unavailable"
    elif m.get("close_time") and datetime.fromisoformat(m["close_time"]) <= datetime.fromisoformat(book_src["at"]):
        state = "listed_active_scheduled_close_passed_at_book"
    else:
        state = "active_with_book"
    final_top = book if state == "active_with_book" else None
    new_extreme = sorted(cheap_sides(final_top) - cheap_sides(old_top)) if final_top is not None else []
    moves = {}
    for side in SIDES:
        if final_top is not None and side in old_top and side in final_top:
            moves[side] = D(final_top[side]["price"]) - D(old_top[side]["price"])
    reasons = []
    if changes.keys() - {"status"}:
        reasons.append("rule_title_or_timing_change")
    if new_extreme:
        reasons.append("newly_priced_under_15c_side")
    if any(abs(x) >= move for x in moves.values()):
        reasons.append("top_price_change_at_least_" + str(move) + "_dollars")
    if final_top is not None and any(side in final_top and side not in old_top for side in SIDES):
        reasons.append("new_positive_size_side")
    return dict(ticker=old["ticker"], series_ticker=old.get("series_ticker"), event_ticker=old["event_ticker"],
                original_source={"url": old["source_url"], "at": old["fetched_at"], "id": old["source_request_id"]},
                market_source=market_src, book_source=book_src, market_issue=market_issue, book_issue=book_issue,
                initial_status=old.get("status"), refreshed_status=status, classification=state, changes=changes,
                initial_top=old_top, refreshed_listing_top=listing, observed_book_top=book, final_active_top=final_top,
                initial_cheapest_sides=sorted(cheap_sides(old_top)),
                final_cheapest_sides=sorted(cheap_sides(final_top)) if final_top is not None else None,
                newly_extreme=new_extreme, price_changes_dollars={s:str(v) for s,v in moves.items()},
                review_reasons=reasons)


def counts(rows, field):
    bands = {side: Counter() for side in SIDES}
    units = {side: D(0) for side in SIDES}
    positive_sides = Counter()
    for r in rows:
        top = r[field]
        if top is None:
            positive_sides["unavailable_or_inactive"] += 1
            continue
        positive_sides[str(len(top)) + "_priced_sides"] += 1
        for side, quote in top.items():
            bands[side][band(D(quote["price"]))] += 1
            units[side] += D(quote["size"])
    for counter in bands.values():
        for name in ("under_15c", "equal_15c", "between_15c_and_85c", "equal_85c", "over_85c"):
            counter.setdefault(name, 0)
    return {"market_counts_by_positive_sides": dict(positive_sides), "market_counts_by_price_band": bands,
            "displayed_contract_units_at_best": {k:str(v) for k,v in units.items()}}


def run(args):
    check_space()
    selection_path = OUT / "retained.jsonl"
    selected = read_lines(selection_path)
    if len({r["ticker"] for r in selected}) != len(selected) or not selected:
        raise ValueError("Retained list must be nonempty with distinct tickers")
    result, manifest = [], []
    stem = "refresh-" + args.snapshot
    run_config = {"selection_sha256": hashlib.sha256(selection_path.read_bytes()).hexdigest(),
                  "batch_size": args.batch_size, "depth": args.depth, "move": str(args.move)}
    config_path = OUT / (stem + "-inputs.json")
    if config_path.exists() and json.loads(config_path.read_text(encoding="utf-8")) != run_config:
        raise ValueError("This snapshot was started with different inputs; use a new snapshot label")
    write_file(config_path, json.dumps(run_config, indent=2) + "\n")
    for group in batches(selected, args.batch_size):
        ts = [r["ticker"] for r in group]
        markets = lookup("market", ts, args.depth, args.snapshot)
        books = lookup("book", ts, args.depth, args.snapshot)
        result.extend(observation(r, markets[r["ticker"]], books[r["ticker"]], args.move) for r in group)
        manifest.append({"tickers": ts, "market_request_ids": sorted({v[1]["id"] for v in markets.values() if "id" in v[1]}),
                        "book_request_ids": sorted({v[1]["id"] for v in books.values() if "id" in v[1]})})
        jsonl(OUT / (stem + "-batches.jsonl"), manifest)
    reread = [r for r in result if r["review_reasons"]]
    check_space()
    jsonl(OUT / "refreshed.jsonl", result)
    jsonl(OUT / (stem + "-review.jsonl"), reread)
    summary = dict(snapshot=args.snapshot, market_count=len(result), batches=len(manifest), move_threshold=str(args.move),
        classification=Counter(r["classification"] for r in result), market_issues=Counter(r["market_issue"] for r in result if r["market_issue"]),
        book_issues=Counter(r["book_issue"] for r in result if r["book_issue"]), changed_fields=Counter(k for r in result for k in r["changes"]),
        original=counts(result, "initial_top"), refreshed=counts(result, "final_active_top"), review_rows=len(reread),
        review_reasons=Counter(why for r in reread for why in r["review_reasons"]),
        newly_extreme_markets=sum(bool(r["newly_extreme"]) for r in result))
    for field in ("market_source", "book_source"):
        observed = [r[field]["at"] for r in result if r[field].get("action") == "response"]
        summary[field + "_fetch_range_utc"] = [min(observed), max(observed)] if observed else []
    write_file(OUT / (stem + "-summary.json"), json.dumps(summary, indent=2) + "\n")
    print(json.dumps(summary, indent=2))


def offline_check():
    def sample(name):
        return json.loads((OUT / name).read_text(encoding="utf-8"))
    batch = sample("detail-venezuela-books.json")
    verified = sample("consistency-venezuela-books.json")
    expected = {x["ticker"]: x for x in verified["at_100"]["legs"]}
    packed = json.loads(compact_books(json.dumps(batch["data"]).encode(), 3))
    assert len(packed["orderbooks"]) == len(expected)
    for rec in packed["orderbooks"]:
        q = book_top(rec)["yes_bid"]
        v = expected[rec["ticker"]]
        assert 1-D(q["price"]) == D(v["best_no_ask"]) and D(q["size"]) == D(v["top_depth"])
        assert all(len(levels) <= 3 for levels in rec["orderbook_fp"].values())
    markets = sample("detail-workinglegs-0.json")
    closed = markets["data"]["markets"]
    assert all(m["status"] == "finalized" for m in closed)
    # These historical rows verify that an inactive market cannot supply a live quote.
    for m in closed:
        src = markets["source"]
        old = dict(m, source_request_id=src["id"], source_url=src["url"], fetched_at=src["at"])
        r = observation(old, (m,src,None), (None,{}, "No matching book in offline sample"), D(".10"))
        assert r["classification"] == "inactive" and r["final_active_top"] is None
    selected = read_lines(OUT / "working.jsonl")
    lookup_old = {r["ticker"]:r for r in read_lines(OUT / "native-preview.jsonl")}
    usable = 0
    for t in ("KXNBAFRANCHISECOST-31DEC26LV-B8", "KXNBAFRANCHISECOST-31DEC26LV-B12", "KXNBAFRANCHISECOST-31DEC26LV-B15"):
        market, book = sample("detail-markets-" + t + ".json"), sample("detail-books-" + t + ".json")
        if t not in lookup_old:
            continue
        r = observation(lookup_old[t], (market["data"]["market"], market["source"], None),
                        (book["data"], book["source"], None), D(".10"))
        assert r["classification"] == "active_with_book" and r["final_active_top"]
        assert ("yes_bid" in r["final_active_top"]) == bool(book["data"]["orderbook_fp"]["yes_dollars"])
        assert ("yes_ask" in r["final_active_top"]) == bool(book["data"]["orderbook_fp"]["no_dollars"])
        usable += 1
    assert usable
    for side, value, flag in (("yes_ask", D(".15"), "yes_under_15c"), ("yes_bid", D(".85"), "no_under_15c")):
        matches = [m for m in selected if side in market_top(m) and D(m[side + "_dollars"]) == value]
        assert matches and all(flag not in cheap_sides(market_top(m)) for m in matches)
    print(f"Offline checks passed for {len(expected)} batch books, {len(closed)} finalized records, "
          f"{usable} active observations, and both strict price boundaries.")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--offline-check", action="store_true", help="Read saved real samples, without fetching or writing")
    p.add_argument("--snapshot", help="Required unique local label for the live refresh; reuse it only to resume")
    p.add_argument("--batch-size", type=int, default=85)
    p.add_argument("--depth", type=int, choices=(1, 2, 3), default=3)
    p.add_argument("--move", type=Decimal, default=D(".10"), help="Absolute same-side change, in dollars")
    a = p.parse_args()
    if a.offline_check:
        offline_check()
    else:
        if not a.snapshot or not re.fullmatch(r"[\w.-]{1,60}", a.snapshot):
            p.error("Pass a named --snapshot")
        if not 1 <= a.batch_size <= 100 or not D(0) < a.move <= 1:
            p.error("Specify a batch size of 1–100 and a positive move no larger than 1")
        run(a)
