"""Compare retained multivariate titles with Kalshi's leg selections and source rules, offline."""
import argparse
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from decimal import Decimal, ROUND_CEILING
import gzip
from itertools import combinations
import json
from pathlib import Path
import re
from urllib.parse import parse_qs, urlsplit

from collect import BASE, OUT, check_space, cache_key


def rows(path):
    with path.open(encoding="utf-8") as stream:
        for line in stream:
            if line.strip():
                yield json.loads(line)


def saved(url, snapshot=""):
    key = cache_key(url, snapshot)
    with gzip.open(OUT / "responses" / (key + ".gz"), "rt", encoding="utf-8") as stream:
        return json.load(stream)


def write_rows(path, items):
    tmp = path.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8") as stream:
        for item in items:
            stream.write(json.dumps(item, ensure_ascii=False, separators=(",", ":")) + "\n")
    tmp.replace(path)


def provisional(floor):
    """Review active rolling candidates while short-dated constituent books are still open."""
    manifest = OUT / "mve-pages.jsonl"
    if not manifest.exists():
        manifest = manifest.with_suffix(".pending")
    with (OUT / "requests.jsonl").open(encoding="utf-8") as journal:
        start = datetime.fromisoformat(json.loads(next(journal))["at"])
    finish = start + timedelta(days=90)
    result = {}
    for page in rows(manifest):
        src = page["source"]
        for m in saved(src["url"])["markets"]:
            if not m.get("mve_selected_legs"):
                continue
            if max(Decimal(m.get(k) or "0") for k in ("volume_24h_fp","open_interest_fp")) <= floor:
                continue
            if m["status"] != "active" or not start <= datetime.fromisoformat(m["close_time"]) <= finish:
                continue
            result[m["ticker"]] = dict(m, source_url=src["url"], source_request_id=src["id"], fetched_at=src["at"])
    return list(result.values())


def final_value(m):
    """Dollar payout of the YES leg. A preliminary determination is insufficient."""
    if m.get("status") not in ("finalized", "settled"):
        return None
    value = m.get("settlement_value_dollars")
    if value is None:
        value = {"yes": "1", "no": "0"}.get(m.get("result"))
    return Decimal(str(value)) if value is not None else None


def needed_legs(wanted):
    """Look through native event pages, then explicit market lookups for past legs."""
    if not wanted:
        return {}
    result = {}
    earliest_final = {}

    def remember(m, src, event=None):
        # The parallel native market census stores compact selection fields for
        # many records. Its lack of a rule field is not evidence of a blank rule.
        if "title" not in m and "rules_primary" not in m:
            return
        ticker = m["ticker"]
        previous = result.get(ticker, {})
        value = final_value(m)
        if value is not None:
            key = (ticker, value)
            observed = (datetime.fromisoformat(src["at"]), src["at"], src["id"], src["url"])
            earliest_final[key] = min(earliest_final.get(key, observed), observed)
        # Preserve only event-level fields across separate market observations.
        # Fields absent from a later market response cannot date a later payout.
        event = event or previous
        if previous and datetime.fromisoformat(previous["fetched_at"]) > datetime.fromisoformat(src["at"]):
            return
        result[ticker] = dict(m, source_request_id=src["id"], fetched_at=src["at"], source_url=src["url"],
                              source_snapshot=src.get("snapshot"),
                              mutually_exclusive=event.get("mutually_exclusive"), series_ticker=event.get("series_ticker"))

    manifest = OUT / "regular-pages.jsonl"
    if not manifest.exists():
        manifest = manifest.with_suffix(".pending")
    for page in rows(manifest):
        src = page["source"]
        for event in saved(src["url"])["events"]:
            for m in event.get("markets", []):
                if m["ticker"] in wanted:
                    remember(m, src, event)
    for src in rows(OUT / "requests.jsonl"):
        if src["action"] != "response":
            continue
        endpoint = next((p for p in (BASE + "/markets", BASE + "/historical/markets")
                         if src["url"].startswith(p)), None)
        if not endpoint:
            continue
        route = urlsplit(src["url"][len(endpoint):])
        if route.path and route.path.lstrip("/") not in wanted:
            continue
        query = parse_qs(route.query)
        if "only" in query.get("mve_filter", []):
            continue
        # A receipt is journaled before its compressed body is committed. A
        # concurrently running refresh can still be writing this particular page.
        if not (OUT / "responses" / (cache_key(src["url"], src.get("snapshot","")) + ".json")).exists():
            continue
        obj = saved(src["url"], src.get("snapshot",""))
        for m in [obj["market"]] if "market" in obj else obj.get("markets", []):
            if m["ticker"] in wanted:
                remember(m, src)
    for t, m in result.items():
        observed = earliest_final.get((t, final_value(m)))
        if observed:
            m["first_final_observed_at"] = observed[1]
            m["first_final_request_id"] = observed[2]
            m["first_final_source_url"] = observed[3]
    return result


def sized(r, side):
    size = Decimal(r.get("yes_" + side + "_size_fp") or "0")
    raw = r.get("yes_" + side + "_dollars")
    if size <= 0 or raw is None:
        return False
    price = Decimal(raw)
    return 0 <= price <= 1 if r.get("verified_book") else 0 < price < 1


def refreshed_markets(originals, refreshed):
    """Use exact refreshed definitions and final active order books. Keep provenance for both."""
    originals = {m["ticker"]: m for m in originals}
    observations = {}
    for r in refreshed:
        t = r["ticker"]
        if t in originals:
            if t in observations:
                raise ValueError("Duplicate refreshed row: " + t)
            observations[t] = r
    if originals.keys() != observations.keys():
        raise ValueError("Refreshed observations missing for retained combinations")
    priced = []
    coverage = {}
    batches = defaultdict(list)
    for t,r in observations.items():
        state, top = r["classification"], r["final_active_top"]
        disposition = state
        if state == "active_with_book":
            if top is None:
                raise ValueError("Active book lacks a final top: " + t)
            disposition = "active_priced_book" if top else "active_empty_book"
        coverage[t] = dict(ticker=t, disposition=disposition, market_source=r["market_source"],
            book_source=r["book_source"], final_active_top=top, market_issue=r.get("market_issue"),
            book_issue=r.get("book_issue"), changed_fields=list(r["changes"]), refresh_reasons=r["review_reasons"])
        if disposition == "active_priced_book":
            if r["refreshed_status"] != "active":
                raise ValueError("Priced book on a non-active refreshed market: " + t)
            src = r["market_source"]
            batches[(src["url"], src.get("snapshot",""))].append(r)
    for (url, snap), group in batches.items():
        data = saved(url, snap)
        definitions = {m["ticker"]:m for m in ([data["market"]] if "market" in data else data["markets"])}
        for r in group:
            t = r["ticker"]
            definition = definitions[t]
            src = r["book_source"]
            m = dict(definition, source_url=src["url"], source_request_id=src["id"], fetched_at=src["at"],
                     verified_book=True, series_ticker=originals[t].get("series_ticker"))
            m["mve_selected_legs"] = definition.get("mve_selected_legs") or []
            for side in ("yes_bid","yes_ask"):
                quote = r["final_active_top"].get(side)
                if quote and (Decimal(quote["size"]) <= 0 or not 0 <= Decimal(quote["price"]) <= 1):
                    raise ValueError("Invalid refreshed book top: " + t)
                m[side + "_dollars"] = quote["price"] if quote else None
                m[side + "_size_fp"] = quote["size"] if quote else None
            priced.append(m)
    return priced, coverage


def normalize(label):
    return " ".join(label.casefold().split())


def quote_bounds(m, review, records):
    """Screen for a fresh-book check under the all-binary, all-legs-must-win reading.

    The sources may have different timestamps. A fractional payout can also call
    for exchange fair price, so a flag alone cannot establish a price violation.
    """
    if not m.get("mve_selected_legs") or review["allowed_misses"] != 0 or not (review["sized_bid"] or review["sized_ask"]):
        return []
    settled = {e["ticker"]: Decimal(e["selected_payout"]) for e in review["settlement_evidence"]
               if e["timing"] == "by_quote"}
    if any(v not in (0, 1) for v in settled.values()):
        return []
    lower = Decimal(1)
    leads = []
    for l in m["mve_selected_legs"]:
        ticker, side = l["market_ticker"], l["side"]
        if ticker in settled:
            bid = ask = settled[ticker]
        else:
            leg = records.get(ticker, {})
            if leg.get("status") != "active":
                lower = None
                continue
            size_side = "bid" if side == "yes" else "ask"
            bid = Decimal(leg[side + "_bid_dollars"]) if sized(leg, size_side) else None
            size_side = "ask" if side == "yes" else "bid"
            ask = Decimal(leg[side + "_ask_dollars"]) if sized(leg, size_side) else None
        if review["sized_bid"] and ask is not None and Decimal(m["yes_bid_dollars"]) > ask:
            leads.append(dict(reason="combo bid above required leg ask or known binary payout",
                leg=ticker, leg_source_request_id=records[ticker]["source_request_id"], leg_ask=str(ask)))
        if lower is not None:
            lower = None if bid is None else lower - (1 - bid)
    if review["sized_ask"] and lower is not None and lower > Decimal(m["yes_ask_dollars"]):
        leads.append(dict(reason="combo ask below all-legs binary lower bound from sized leg bids", bound=str(lower)))
    return leads


THRESHOLD = re.compile(r"(?i)(?<=at least )\d+(?:\.\d+)?|(?<=over )\d+(?:\.\d+)?|\d+(?=\+)")


def numeric_bounds(native):
    result = {}
    for t, rec in native.items():
        if rec.get("strike_type") not in ("greater", "greater_or_equal") or rec.get("floor_strike") is None:
            continue
        # Keep dates, event IDs and subjects. Generalize only a number in the outcome predicate.
        template, count = THRESHOLD.subn("#", rec.get("rules_primary", ""), count=1)
        if count:
            key = (rec["event_ticker"], rec.get("strike_type"), json.dumps(rec.get("custom_strike"), sort_keys=True),
                   template, rec.get("rules_secondary",""), rec.get("early_close_condition",""))
            result[t] = (key, Decimal(str(rec["floor_strike"])))
    return result


def numeric_conflicts(legs, intervals):
    bounds = defaultdict(lambda: {"yes": [], "no": []})
    for l in legs:
        t = l["market_ticker"]
        if t in intervals:
            key, bound = intervals[t]
            bounds[key][l["side"]].append((bound,t))
    conflicts = []
    for v in bounds.values():
        for y, yt in v["yes"]:
            for n, nt in v["no"]:
                if y >= n and yt != nt:
                    conflicts.append([yt, nt])
    return conflicts


def audit(m, leg_records, series_names, intervals):
    legs = m.get("mve_selected_legs") or []
    title_parts = re.split(r",\s*(?=(?:yes|no)\s)", m.get("title") or "", flags=re.I)
    selected = [(l["market_ticker"], l["side"]) for l in legs]
    strikes = m.get("custom_strike") or {}
    tuple_mismatch = any((strikes.get(field) or "").split(",") != [l[key] for l in legs] for field,key in
                          [("Associated Markets", "market_ticker"), ("Associated Events", "event_ticker"),
                           ("Associated Market Sides", "side")])
    flags = []
    label_problems = []
    leg_flags = defaultdict(list)
    term_flags = defaultdict(list)
    evidence = []
    snapshot = datetime.fromisoformat(m["fetched_at"])
    if not legs:
        flags.append("published definition lacks a component selection")
    if tuple_mismatch:
        flags.append("selected legs differ from custom strike or custom strike missing")
    if len(title_parts) != len(legs):
        flags.append("title part count differs")
    if m.get("allowed_leg_misses", 0):
        flags.append("loss allowance")
    if (m.get("rules_primary") or "").strip():
        flags.append("listing has primary rule")
    if (m.get("rules_secondary") or "").strip() and "trademarks" not in m["rules_secondary"].lower():
        flags.append("supplemental rule beyond trademark notice")
    if (m.get("early_close_condition") or "").strip():
        flags.append("listed early close condition")
    selected_sides = defaultdict(set)
    exclusive_yes = defaultdict(list)
    matched_labels = 0
    counts = Counter()
    for i, l in enumerate(legs):
        t, side = l["market_ticker"], l["side"]
        selected_sides[t].add(side)
        part = title_parts[i] if i < len(title_parts) else ""
        prefix = re.match(r"^(yes|no)\s+(.+)$", part, re.I)
        if not prefix or prefix.group(1).lower() != side:
            label_problems.append([i, "direction or alignment", part, side])
        rec = leg_records.get(t)
        if rec is None:
            counts["missing"] += 1
            continue
        if l["event_ticker"] != rec["event_ticker"]:
            leg_flags["mismatched underlying event"].append(t)
        if rec.get("mutually_exclusive") and side == "yes":
            exclusive_yes[rec["event_ticker"]].append(t)
        secondary = (rec.get("rules_secondary") or "").lower()
        if "designated as protected" in secondary and "protect" not in part.lower():
            term_flags["protected leg, title omits protection"].append(t)
        if "90 minutes plus stoppage" in (rec.get("rules_primary") or "").lower() and "stoppage" not in part.lower():
            term_flags["regulation soccer leg, title omits time scope"].append(t)
        if re.search(r"clarification|amendment|rules were updated|has been (?:postponed|cancel(?:l)?ed)", secondary):
            term_flags["clarification or exception language in fetched rule"].append(t)
        if prefix:
            # A negation in the combo quantifies the named YES outcome, even if
            # the market's NO button has a different label.
            labels = {normalize(rec.get(k) or "") for k in ("yes_sub_title","title","subtitle")}
            if normalize(prefix.group(2)) in labels:
                matched_labels += 1
            else:
                label_problems.append([i, "label differs", part, rec.get("yes_sub_title"), rec.get("title")])
        if rec.get("status") in ("finalized","settled"):
            scalar = final_value(rec)
            if scalar is None:
                leg_flags["final payout unestablished"].append(t)
            else:
                value = 1 - scalar if side == "no" else scalar
                name = "loss" if value == 0 else "win" if value == 1 else "fractional"
                ts = rec.get("settlement_ts")
                observed = rec.get("first_final_observed_at") or rec["fetched_at"]
                as_of = datetime.fromisoformat(ts or observed) <= snapshot
                timing = "by_quote" if as_of else ("settled_later" if ts else "first_verified_later")
                evidence.append(dict(ticker=t, side=side, selected_payout=str(value), timing=timing,
                    settlement_ts=ts, first_final_observed_at=observed,
                    source_request_id=rec["source_request_id"] if ts else rec.get("first_final_request_id",rec["source_request_id"]),
                    source_url=rec["source_url"] if ts else rec.get("first_final_source_url",rec["source_url"]),
                    first_final_request_id=rec.get("first_final_request_id",rec["source_request_id"])))
                leg_flags[("settled_" if as_of else timing + "_") + name].append(t)
                counts[name if as_of else "later_" + name] += 1
        elif rec.get("status") not in ("active", "initialized"):
            label = "status_" if datetime.fromisoformat(rec["fetched_at"]) <= snapshot else "later_observed_status_"
            leg_flags[label + str(rec.get("status"))].append(t)
        if not (rec.get("rules_primary") or "").strip():
            term_flags["empty leg primary rule"].append(t)
    if any(len(sides) > 1 for sides in selected_sides.values()):
        flags.append("opposite sides of one leg")
    if any(len(set(ts)) > 1 for ts in exclusive_yes.values()):
        flags.append("multiple YES in event marked exclusive")
    if len(set(selected)) != len(selected):
        flags.append("same leg and side repeated")
    conflicting_bounds = numeric_conflicts(legs, intervals)
    if conflicting_bounds:
        flags.append("opposing numeric bounds on identical rule predicate")
    series_matches = [s for s in series_names if m["event_ticker"].startswith(s + "-")]
    series = max(series_matches, key=len, default=m.get("series_ticker"))
    return dict(ticker=m["ticker"], source_request_id=m["source_request_id"], source_url=m["source_url"],
        fetched_at=m["fetched_at"],
        series=series, collection=m.get("mve_collection_ticker"), legs=len(legs), missing_legs=counts["missing"],
        leg_labels_matched=matched_labels, title_checks=label_problems, allowed_misses=m.get("allowed_leg_misses"),
        flags=flags, leg_flags=dict(leg_flags), leg_term_flags=dict(term_flags), settlement_evidence=evidence,
        conflicting_bounds=conflicting_bounds,
        confirmed_wins=counts["win"], confirmed_losses=counts["loss"],
        confirmed_fractional=counts["fractional"], later_wins=counts["later_win"], later_losses=counts["later_loss"],
        later_fractional=counts["later_fractional"], sized_bid=sized(m,"bid"), sized_ask=sized(m,"ask"))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", default="retained.jsonl", help="A JSONL filename in the survey output directory")
    parser.add_argument("--preview", action="store_true")
    parser.add_argument("--refresh", action="store_true",
                        help="Use final active books in refreshed.jsonl and write only combinations-refresh-* outputs.")
    parser.add_argument("--checkpoint-floor", type=Decimal,
                        help="Use current MVE pages at this provisional activity floor and write preview files.")
    args = parser.parse_args()
    if args.refresh and (args.preview or args.checkpoint_floor is not None):
        parser.error("--refresh uses the frozen selection and has separate outputs")
    if args.checkpoint_floor is None:
        ms = [m for m in rows(OUT / args.input) if m.get("mve_collection_ticker") or m.get("mve_selected_legs")]
    else:
        ms = provisional(args.checkpoint_floor)
        args.preview = True
    coverage = {}
    if args.refresh:
        ms, coverage = refreshed_markets(ms, rows(OUT / "refreshed.jsonl"))
    wanted = {leg["market_ticker"] for m in ms for leg in (m.get("mve_selected_legs") or [])}
    native = needed_legs(wanted)
    catalog = {s["ticker"]:s for s in saved(BASE + "/series")["series"]}
    names = {name for name in catalog if "MVE" in name}
    intervals = numeric_bounds(native)
    results = [audit(m, native, names, intervals) for m in ms]
    term_index = OUT / "terms-index.jsonl"
    terms = {d["series_ticker"]: d for d in rows(term_index)} if term_index.exists() else {}
    doc_index = OUT / "terms-docs.jsonl"
    docs = {d["url"]: d for d in rows(doc_index) if d.get("text_path")} if doc_index.exists() else {}
    constituent_docs = defaultdict(set)
    for m in native.values():
        series = m.get("series_ticker") or m["event_ticker"].split("-")[0]
        reference = catalog.get(series,{}).get("contract_terms_url")
        constituent_docs[reference].add(series)
        doc = docs.get(reference, {})
        m.update(incorporated_terms_url=reference, incorporated_terms_text_path=doc.get("text_path"),
                 incorporated_terms_fetched_at=doc.get("fetched_at"))
    collections_meta = {}
    for name in {r["collection"] for r in results if r["collection"]}:
        path = OUT / ("detail-collections-" + name + ".json")
        if path.exists():
            data = json.loads(path.read_text(encoding="utf-8"))
            collections_meta[name] = data
    for r in results:
        doc = terms.get(r["series"], {})
        r["terms_source"] = doc.get("url")
        r["terms_fetched_at"] = doc.get("fetched_at")
        collection = collections_meta.get(r["collection"], {})
        r["collection_source_request_id"] = collection.get("source",{}).get("id")
        contract = collection.get("data",{}).get("multivariate_contract",{})
        if contract and contract.get("allowed_leg_misses") != r["allowed_misses"]:
            r["flags"].append("market and collection differ on allowed misses")
        r["reasons"] = []
        if not r["sized_bid"] and not r["sized_ask"]:
            r["reasons"].append("Neither non-endpoint YES quote shows positive depth.")
        if r["missing_legs"]:
            r["reasons"].append("A linked leg record is missing from the survey files.")
        if r["leg_term_flags"].get("protected leg, title omits protection"):
            r["reasons"].append("The combination label omits injury protection. Its trigger requires evidence specific to the player and game.")
        if r["leg_term_flags"].get("regulation soccer leg, title omits time scope"):
            r["reasons"].append("The leg counts regulation and stoppage time. An outcome that changes in extra time requires separate evidence.")
        if not r["flags"] and not r["title_checks"] and not r["missing_legs"]:
            r["reasons"].append("The leg selection and every underlying outcome label agree with the headline.")
        if r["title_checks"] and all(c[1]=="label differs" and "target price: tbd" in c[2].lower() for c in r["title_checks"]):
            r["reasons"].append("The title retains an unset target label. The listed fixing rule and the later numerical target can support the same quote.")
    unresolved = defaultdict(Counter)
    for m, r in zip(ms,results):
        for leg in m["mve_selected_legs"]:
            t = leg["market_ticker"]
            if t not in native:
                unresolved[t]["occurrences"] += 1
                unresolved[t]["sized_combinations"] += int(r["sized_ask"] or r["sized_bid"])
    check_space()
    prefix = "combinations-refresh-" if args.refresh else "combinations-preview-" if args.preview else "combinations-"
    target = prefix + "review.jsonl" if args.preview or args.refresh else "review-combinations.jsonl"
    if args.refresh:
        write_rows(OUT / (prefix + "priced-legs.jsonl"), (dict(ticker=t) for t in sorted(wanted)))
        write_rows(OUT / (prefix + "coverage.jsonl"), (coverage[t] for t in sorted(coverage)))
    write_rows(OUT / (prefix + "constituents.jsonl"), (native[t] for t in sorted(native)))
    book_checks = []
    quote_leads = []
    for m, r in zip(ms, results):
        possible = quote_bounds(m, r, native)
        if possible:
            quote_leads.append(dict(ticker=r["ticker"], quote_at=r["fetched_at"],
                                    source_request_id=r["source_request_id"], leads=possible))
        any_quote = r["sized_bid"] or r["sized_ask"]
        wins_needed = (r["legs"] - r["allowed_misses"]) if r["allowed_misses"] is not None else None
        enough_wins = wins_needed is not None and wins_needed > 0 and r["confirmed_wins"] + r["later_wins"] >= wins_needed
        defeats_allowance = (r["allowed_misses"] is not None
                             and r["confirmed_losses"] + r["later_losses"] > r["allowed_misses"])
        reasons = []
        if args.refresh:
            r.update(coverage[r["ticker"]])
            checked = {l["market_ticker"] for l in m.get("mve_selected_legs",[])
                       if native.get(l["market_ticker"],{}).get("source_snapshot") == "final-legs"}
            r["distinct_legs_checked_in_final_legs_snapshot"] = len(checked)
            r["distinct_legs"] = len({l["market_ticker"] for l in m.get("mve_selected_legs",[])})
            if r["missing_legs"]:
                r["reasons"].append("A complete check of selected leg payouts requires the missing component records.")
            if (r["allowed_misses"] is not None and r["confirmed_losses"] > r["allowed_misses"]
                    and r["sized_bid"] and Decimal(m["yes_bid_dollars"]) > 0):
                reasons.append("Selected losses confirmed by the book timestamp exceeded the allowance while a positive YES bid was displayed.")
            if r["confirmed_fractional"] and any_quote:
                reasons.append("A confirmed fractional component invokes the exchange's fair-price provision; the precise payout is undetermined.")
            if (wins_needed is not None and wins_needed > 0 and r["confirmed_wins"] >= wins_needed
                    and r["sized_ask"] and Decimal(m["yes_ask_dollars"]) < 1):
                reasons.append("The required count of selected legs had confirmed winning payouts by the book timestamp, with a displayed YES ask below one dollar.")
        if r["later_losses"] and defeats_allowance and r["sized_bid"]:
            reasons.append("Later selected losses exceeded the allowance; the earlier YES bid had positive size.")
        if r["later_fractional"] and any_quote:
            reasons.append("A later fractional settlement activates the fair-price provision.")
        if r["later_wins"] and enough_wins and r["confirmed_wins"] < wins_needed and r["sized_ask"]:
            reasons.append("Later settlements completed the required number of winning legs; the earlier YES ask had positive size.")
        if reasons:
            book_checks.append(dict(ticker=r["ticker"], source_request_id=r["source_request_id"],
                                    quote_at=r["fetched_at"], reasons=reasons, leg_evidence=r["settlement_evidence"]))
        if args.refresh:
            r["pricing_leads"] = possible
            r["outcome_leads"] = reasons
            if possible or reasons:
                r["reasons"].append("Review the identified leg outcomes and published terms against the timestamped book.")
            else:
                r["reasons"].append("Available leg settlements and sized quotes supply no opposing price evidence.")
    write_rows(OUT / target, results)
    write_rows(OUT / (prefix + "book-requests.jsonl"), book_checks)
    write_rows(OUT / (prefix + "quote-leads.jsonl"), quote_leads)
    write_rows(OUT / (prefix + "missing.jsonl"), (dict(ticker=t, **c) for t,c in
        sorted(unresolved.items(), key=lambda p:(-p[1]["sized_combinations"], -p[1]["occurrences"], p[0]))))
    s = dict(combinations=len(ms), collections=dict(Counter(r["collection"] for r in results)),
             distinct_legs=len(wanted), leg_records=len(native), unresolved_legs=len(unresolved),
             occurrences=sum(r["legs"] for r in results), matched_labels=sum(r["leg_labels_matched"] for r in results),
             missing_occurrences=sum(r["missing_legs"] for r in results),
             all_legs_cached=sum(r["legs"] > 0 and r["missing_legs"] == 0 for r in results),
             label_or_direction_check=sum(bool(r["title_checks"]) for r in results),
             flagged=dict(Counter(f for r in results for f in r["flags"])),
             leg_flags=dict(Counter(f for r in results for f in r["leg_flags"])),
             leg_term_flags=dict(Counter(f for r in results for f in r["leg_term_flags"])),
             later_facts_requiring_book=len(book_checks),
             binary_quote_bounds_requiring_book=len(quote_leads),
             bid_sized=sum(r["sized_bid"] for r in results), ask_sized=sum(r["sized_ask"] for r in results),
             any_sized=sum(r["sized_bid"] or r["sized_ask"] for r in results))
    groups = defaultdict(list)
    for m in ms:
        groups[m["event_ticker"]].append(m)
    sibling_shapes = Counter()
    implications = []
    def implies(a, b):
        """Binary outcomes only. An available fractional/fair-price path can break price dominance."""
        if a == b:
            return True
        at, aside = a
        bt, bside = b
        ma, mb = native.get(at), native.get(bt)
        if not ma or not mb or ma["event_ticker"] != mb["event_ticker"]:
            return False
        if aside == "yes" and bside == "no" and at != bt and ma.get("mutually_exclusive") and mb.get("mutually_exclusive"):
            return True
        if aside != bside or at not in intervals or bt not in intervals:
            return False
        ak, av = intervals[at]
        bk, bv = intervals[bt]
        return ak == bk and (av >= bv if aside == "yes" else av <= bv)

    for group in groups.values():
        for a,b in combinations(group, 2):
            legs_a = {(l["market_ticker"],l["side"]) for l in a["mve_selected_legs"]}
            legs_b = {(l["market_ticker"],l["side"]) for l in b["mve_selected_legs"]}
            if a.get("allowed_leg_misses") != 0 or b.get("allowed_leg_misses") != 0:
                shape = "loss allowance or missing metadata"
            elif legs_a == legs_b:
                shape = "same selected sides"
            elif legs_a < legs_b or legs_b < legs_a:
                shape = "containment of selected sides under binary outcomes"
            elif {t for t,_ in legs_a} == {t for t,_ in legs_b}:
                shape = "different sign vectors over same components"
            else:
                shape = "different component sets"
            sibling_shapes[shape] += 1
            if a.get("allowed_leg_misses") != 0 or b.get("allowed_leg_misses") != 0:
                continue
            for narrow,wide,ls,ws in ((a,b,legs_a,legs_b),(b,a,legs_b,legs_a)):
                if not ws or not all(any(implies(i,j) for i in ls) for j in ws):
                    continue
                both_sized = sized(narrow, "bid") and sized(wide,"ask")
                out = dict(narrow=narrow["ticker"], wide=wide["ticker"], both_sized=both_sized)
                if both_sized:
                    sell = Decimal(narrow["yes_bid_dollars"])
                    buy = Decimal(wide["yes_ask_dollars"])
                    fees = sum((7*p*(1-p)).quantize(Decimal(".01"), rounding=ROUND_CEILING) for p in (sell,buy))
                    out.update(net_per_100=str(100 * (sell-buy) - fees),
                        narrow_size=narrow["yes_bid_size_fp"],wide_size=wide["yes_ask_size_fp"])
                implications.append(out)
    s["multi_market_events"] = sum(len(g) > 1 for g in groups.values())
    s["sibling_pairs"] = dict(sibling_shapes)
    s["binary_only_implications"] = len(implications)
    if args.refresh:
        s["refresh_coverage"] = dict(Counter(x["disposition"] for x in coverage.values()))
        s["legs_checked_in_final_legs_snapshot"] = sum(v.get("source_snapshot") == "final-legs" for v in native.values())
        s["legs_without_final_legs_snapshot"] = len(wanted) - s["legs_checked_in_final_legs_snapshot"]
    s["incorporated_term_forms"] = len({u for u in constituent_docs if u})
    s["incorporated_forms_extracted"] = len(set(constituent_docs) & set(docs))
    write_rows(OUT / (prefix + "incorporated-forms.jsonl"),
        (dict(url=u, series=sorted(names), document=docs.get(u)) for u,names in constituent_docs.items()))
    write_rows(OUT / (prefix + "sibling-implications.jsonl"), implications)
    print(json.dumps(s, indent=2))
    (OUT / (prefix + "summary.json")).write_text(json.dumps(s, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
