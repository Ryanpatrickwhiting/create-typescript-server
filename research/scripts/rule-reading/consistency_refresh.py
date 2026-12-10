"""Replay retained-to-retained implications using only the final, sized book tops."""

import argparse
from collections import Counter
from datetime import datetime
from decimal import Decimal
from functools import lru_cache
import gzip
import hashlib
import json
from pathlib import Path

from consistency import cached_members, inspect, read_rows
from refresh import FIELDS


START = {"open_time", "created_time"}
SETTLEMENT = {"close_time", "expiration_time", "expected_expiration_time", "latest_expiration_time",
              "result", "settlement_ts", "settlement_value_dollars", "expiration_value", "settlement_timer_seconds",
              "settlement_bounds_type", "market_type", "notional_value_dollars", "rules_primary", "rules_secondary",
              "early_close_condition", "can_close_early", "custom_strike", "floor_strike", "cap_strike", "strike_type",
              "mve_selected_legs", "allowed_leg_misses"}
METADATA = ("series_ticker", "settlement_sources", "mutually_exclusive", "contract_terms_url")


@lru_cache(maxsize=3)
def listing_batch(folder, url, snapshot):
    identity = url + ("\0" + snapshot if snapshot else "")
    key = hashlib.sha256(identity.encode()).hexdigest()[:24]
    with gzip.open(folder / "responses" / (key + ".gz"), "rt", encoding="utf-8") as f:
        obj = json.load(f)
    rows = [obj["market"]] if "market" in obj else obj["markets"]
    return {m["ticker"]:m for m in rows}


def replay(selection_file, retained, refreshed, reviewed=None):
    folder = selection_file.parent
    old = {m["ticker"]:m for m in retained}
    if (len(old) != len(retained) or len(refreshed) != len(old)
            or {r["ticker"] for r in refreshed} != old.keys()):
        raise ValueError("Refresh and retained inputs must cover identical, unique tickers")
    original_members, _ = cached_members(selection_file, retained)
    full = {}
    current = []
    listings = {}
    changes = {}
    skipped = {}
    batches = set()
    top_counts = Counter()
    for r in refreshed:
        t = r["ticker"]
        initial = old[t]
        if (r["original_source"]["id"], r["original_source"]["at"]) != (
                initial["source_request_id"], initial["fetched_at"]):
            raise ValueError(f"Retained source mismatch: {t}")
        src = r["market_source"]
        if r.get("market_issue") or src.get("action") != "response":
            skipped[t] = r["classification"]
            continue
        m = listing_batch(folder, src["url"], src.get("snapshot", ""))[t]
        diff = {k:{"before":initial.get(k), "after":m.get(k)} for k in set(FIELDS) | START | SETTLEMENT | {"event_ticker"}
                if initial.get(k) != m.get(k)}
        if diff:
            changes[t] = {"fields": diff, "start_changes": sorted(START & diff.keys()),
                          "settlement_or_timing_changes": sorted(SETTLEMENT & diff.keys()),
                          "market_request_id":src["id"], "market_fetched_at":src["at"], "market_url":src["url"]}
        # Event/series metadata came from inventory. Market-level fields, including
        # every payout and timing term, come from the actual refreshed response.
        meta = {k:initial[k] for k in METADATA if initial["event_ticker"] == m["event_ticker"] and k in initial}
        listings[t] = meta | m
        book = r["book_source"]
        if r["classification"] != "active_with_book" or m.get("status") != "active":
            skipped[t] = r["classification"]
            continue
        if r.get("book_issue") or book.get("action") != "response" or r["final_active_top"] is None:
            skipped[t] = "book_unavailable"
            continue
        at = datetime.fromisoformat(book["at"])
        if not m.get("close_time") or datetime.fromisoformat(m["close_time"]) <= at:
            skipped[t] = "close_unknown_or_passed_at_book"
            continue
        if m.get("open_time") and datetime.fromisoformat(m["open_time"]) > at:
            skipped[t] = "open_time_after_book"
            continue
        entry = dict(listings[t], fetched_at=book["at"], source_url=book["url"], source_request_id=book["id"],
                     quote_origin="refreshed_orderbook", rules_fetched_at=src["at"], rules_request_id=src["id"])
        for side in ["yes_bid", "yes_ask"]:
            # Explicitly discard both fresh listing quotes and any missing side.
            quote = r["final_active_top"].get(side)
            entry[side + "_dollars"] = None
            entry[side + "_size_fp"] = None
            if quote and Decimal(quote["size"]) > 0:
                entry[side + "_dollars"] = quote["price"]
                entry[side + "_size_fp"] = quote["size"]
        n_sides = sum(entry[s + "_dollars"] is not None for s in ("yes_bid","yes_ask"))
        top_counts[n_sides] += 1
        batches.add(book["id"])
        current.append(entry)
        original_key = (initial["source_url"], entry["event_ticker"])
        if original_key in original_members:
            full[(book["url"], entry["event_ticker"])] = original_members[original_key]

    # Only constituent predicates are used here; their historical prices supply no legs.
    native = {}
    constituent_cache = folder / "combinations-constituents.jsonl"
    if constituent_cache.exists():
        native = {m["ticker"]:m for m in read_rows(constituent_cache)}
    native.update({t:m for t,m in listings.items() if not m.get("mve_selected_legs")})
    result = inspect(current, full, set(old), native)
    if reviewed:
        notes = {(r["potential_sub"],r["potential_sup"],r["sub_fetched_at"],r["sup_fetched_at"]):r["readback"]
                 for r in read_rows(reviewed)}
        for r in result["unclassified_price_inversions"]:
            a, b = r["potential_sub"], r["potential_sup"]
            note = notes.get((a,b,old[a]["fetched_at"],old[b]["fetched_at"]))
            # A previous rejection addresses the same alleged implication only
            # when it had the same direction and both full listing definitions.
            r["readback"] = note if note and a not in changes and b not in changes else "requires review"
        result["readback_counts"] = Counter(r["readback"] for r in result["unclassified_price_inversions"])
    times = sorted(m["fetched_at"] for m in current)
    result["scope"] = {"retained":len(old), "eligible_active_with_book":len(current),
                       "positive_sides_per_book":top_counts, "different_book_request_ids":len(batches),
                       "eligible_book_fetch_range_utc":[times[0], times[-1]] if times else [],
                       "excluded":dict(Counter(skipped.values())), "changed_listings":len(changes),
                       "start_changed":sum(bool(v["start_changes"]) for v in changes.values()),
                       "settlement_or_timing_changed":sum(bool(v["settlement_or_timing_changes"]) for v in changes.values()),
                       "constituent_rule_cache":constituent_cache.name if constituent_cache.exists() else None,
                       "membership_basis":"Original complete event membership and original event exclusivity, subject to rule review."}
    result["changes"] = changes
    result["excluded_tickers"] = skipped
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--markets", required=True, type=Path)
    parser.add_argument("--refresh", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--reviewed", type=Path, help="Earlier exact-direction rule readbacks for unchanged listings")
    args = parser.parse_args()
    result = replay(args.markets, list(read_rows(args.markets)), list(read_rows(args.refresh)), args.reviewed)
    args.output.write_text(json.dumps(result, default=str, indent=2), encoding="utf-8")
    print(json.dumps({"scope":result["scope"], "price_screens_positive":len(result["hits"]),
                      "unclassified_orientations":len(result["unclassified_price_inversions"])}, default=str))


if __name__ == "__main__":
    main()
