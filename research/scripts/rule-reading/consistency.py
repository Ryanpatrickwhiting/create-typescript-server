"""Offline within-event rule and price screen. Use the market-selection JSONL as input.

A relation is a screen from the published rule text. A positive price difference
requires manual review of exceptional settlements and fresh books on both legs.
All monetary calculations are in USD for 100 contracts on each leg.
"""

import argparse
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal, ROUND_CEILING
from functools import lru_cache
import gzip
import hashlib
from itertools import combinations
import json
from pathlib import Path
import re
from urllib.parse import parse_qs, urlsplit


D = Decimal
N = D(100)
CENT = D("0.01")
NUMBER = r"-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?"
QUALIFIER = (
    r"(?:at least|at or above|greater than or equal to|equal to or above|"
    r"higher than or equal to|greater than|more than|higher than|above|over|"
    r"at most|at or below|less than or equal to|equal to or below|"
    r"less than|fewer than|lower than|below|under|exceeds?|top)"
)
QUANTIFIED = re.compile(rf"\b(?P<op>{QUALIFIER})\s+\$?\s*(?P<x>{NUMBER})(?!\d|[.,]\d)", re.I)
POSTFIX = re.compile(
    rf"(?<![\w.])\$?(?P<x>{NUMBER})(?:\s*%|\s+percent)?\s*"
    r"(?P<op>\+(?!\d)|or (?:more|fewer|less|greater|lower|higher|above|below)\b)", re.I
)
LOWER = {"at least", "at or above", "greater than or equal to", "equal to or above",
         "higher than or equal to", "greater than", "more than", "higher than", "above", "over",
         "exceed", "exceeds", "+", "or more", "or greater", "or higher", "or above"}
DATE = re.compile(
    r"\b(?P<op>before|by|on or before|prior to) (?P<date>(?:Jan(?:uary)?|Feb(?:ruary)?|"
    r"Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|"
    r"Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.? \d{1,2}(?:st|nd|rd|th)?[,]? \d{4})",
    re.I,
)
EXCEPTION = re.compile(
    r"fair (?:market )?(?:price|value)|last trad(?:e|ed|ing) price|last.{0,15}midpoint|"
    r"last.{0,15}(?:yes|market) price|50[- ]?50|50 cents|fractional|pro[- ]?rata|"
    r"proportionally|payout.{0,40}divided",
    re.I,
)
MARGIN = re.compile(rf"^if (.+?) wins by (?:over|more than|at least) ({NUMBER}) (.+?)"
                    r", then the market resolves to yes", re.I)


def read_rows(path):
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", encoding="utf-8-sig") as source:
        for line in source:
            if line.strip():
                yield json.loads(line)


def fee(price):
    return (D("0.07") * N * price * (1 - price)).quantize(CENT, rounding=ROUND_CEILING)


def dollars(market, side):
    value = market.get(f"yes_{side}_dollars")
    if value in (None, ""):
        return None
    value = D(str(value))
    # A sized endpoint in an actual order-book array is an observation. Listing
    # snapshots otherwise use endpoint values for missing sides.
    if not 0 < value < 1 and not (market.get("quote_origin") == "refreshed_orderbook" and value in (0,1)):
        return None
    size = market.get(f"yes_{side}_size_fp")
    if size not in (None, "") and D(str(size)) <= 0:
        return None
    return value


def leg(market, side):
    book_side = "ask" if side == "YES" else "bid"
    quote = dollars(market, book_side)
    if quote is None:
        return None
    price = quote if side == "YES" else 1 - quote
    entry = {"ticker": market["ticker"], "side": side, "price": price, "fee": fee(price),
            "listed_size": market.get(f"yes_{book_side}_size_fp"), "fetched_at": market.get("fetched_at"),
            "source_url": market.get("source_url"), "source_request_id": market.get("source_request_id"),
            "quote_origin": market.get("quote_origin", "inventory")}
    if entry["quote_origin"] == "refreshed_orderbook":
        entry.update(close_time=market["close_time"], rules_request_id=market["rules_request_id"],
                     rules_fetched_at=market["rules_fetched_at"])
    return entry


def norm(text):
    return " ".join((text or "").casefold().split())


def number(text):
    return D(text.replace(",", ""))


def date_number(text):
    text = re.sub(r"(\d)(?:st|nd|rd|th)\b", r"\1", text, flags=re.I)
    month, day, year = text.replace(",", "").split()
    return datetime.strptime(f"{month[:3]} {day} {year}", "%b %d %Y").date().toordinal()


@dataclass(frozen=True)
class Predicate:
    signature: tuple
    rank: Decimal | int
    clause: str
    start: str


def predicates(market):
    """Vary one rule parameter at a time, holding other wording and conditions fixed."""
    text = norm(market.get("rules_primary"))
    extra_rules = (norm(market.get("rules_secondary")), norm(market.get("early_close_condition")))
    other = (json.dumps(market.get("settlement_sources"), sort_keys=True),)
    starts_at_issuance = bool(re.search(r"\b(?:issuance|listing date|time of listing)\b",
                                        " ".join((text, *extra_rules))))
    other += (starts_at_issuance,)
    start = market.get("open_time", "") if starts_at_issuance else ""
    for match in (*QUANTIFIED.finditer(text), *POSTFIX.finditer(text)):
        # Reverse rank for a lower bound. Rank increases as the qualifying set grows.
        x = number(match["x"])
        rank = -x if match["op"] in LOWER else x
        repeated = re.compile(re.escape(match[0]) + r"(?!\d|[.,]\d)")
        for extra in {extra_rules, tuple(repeated.sub("@strike", t) for t in extra_rules)}:
            signature = ("threshold", text[:match.start("x")], text[match.end("x"):],
                         market.get("close_time"), *extra, *other)
            yield Predicate(signature, rank, match[0], start)
    for match in DATE.finditer(text):
        # The caller reviews date hits for whether the outcome accumulates by the deadline.
        for extra in {extra_rules, tuple(t.replace(match[0], match["op"] + " @deadline") for t in extra_rules)}:
            signature = ("deadline", text[:match.start("date")], text[match.end("date"):], *extra, *other)
            yield Predicate(signature, date_number(match["date"]), match[0], start)


def cached_members(market_file, markets, expand=False):
    """Count *all* siblings in the exact nested event response used for a selection."""
    complete = {}
    expanded = {}
    fetched = {m.get("source_url"): m.get("fetched_at") for m in markets}
    target_events = {m["event_ticker"] for m in markets if not m.get("mve_selected_legs")}
    references = {m.get("source_url") for m in markets
                  if not m.get("mve_selected_legs") and (expand or m.get("mutually_exclusive"))}
    for url in sorted(filter(None, references)):
        key = hashlib.sha256(url.encode()).hexdigest()[:24]
        path = market_file.parent / "responses" / (key + ".gz")
        if not path.exists():
            continue
        with gzip.open(path, "rt", encoding="utf-8") as f:
            for event in json.load(f).get("events", []):
                if event["event_ticker"] in target_events and "markets" in event:
                    complete[(url, event["event_ticker"])] = {m["ticker"] for m in event["markets"]}
                    if expand:
                        for m in event["markets"]:
                            if m["status"] == "active":
                                expanded[m["ticker"]] = dict(m, mutually_exclusive=event.get("mutually_exclusive"),
                                                             settlement_sources=event.get("settlement_sources"),
                                                             series_ticker=event.get("series_ticker"), source_url=url,
                                                             fetched_at=fetched[url])
    return complete, expanded


def mve_pages(folder):
    """Snapshot the base crawl and every creation-time stratum once."""
    names = {p.stem for p in folder.glob("mve-*-pages.*") if p.suffix in {".pending", ".jsonl"}}
    names.add("mve-pages")
    pages = {}
    for name in sorted(names):
        finished = folder / (name + ".jsonl")
        path = finished if finished.exists() else finished.with_suffix(".pending")
        try:
            rows = list(read_rows(path))
        except FileNotFoundError:
            # A live cursor can finish and rename its manifest during discovery.
            rows = list(read_rows(finished))
        for row in rows:
            pages[row["source"]["id"]] = row
    # mve_siblings keeps one observation per active ticker, earliest receipt first.
    return [pages[request_id] for request_id in sorted(pages)]


def mve_siblings(market_file, selected):
    """Read the frozen manifest prefixes; rehydrate only compact, unidentified quotes."""
    folder = market_file.parent
    selected = [m for m in selected if m.get("mve_selected_legs") or m.get("mve_collection_ticker") or m.get("collection")]
    chosen = {m["ticker"] for m in selected}
    targets = {m.get("event_ticker") or m["ticker"].rsplit("-", 1)[0] for m in selected}
    pages = mve_pages(folder)
    active = {}
    missing = {}
    observed = set()
    counts = Counter()

    def remember(m, src, origin="inventory"):
        active[m["ticker"]] = dict(m, fetched_at=src["at"], source_url=src["url"],
                                   source_request_id=src["id"], quote_origin=origin)

    for page in pages:
        src = page["source"]
        key = hashlib.sha256(src["url"].encode()).hexdigest()[:24]
        with gzip.open(folder / "responses" / (key + ".gz"), "rt", encoding="utf-8") as stream:
            for m in json.load(stream)["markets"]:
                t = m["ticker"]
                if m["event_ticker"] not in targets or t in observed or m["status"] != "active":
                    continue
                observed.add(t)
                if m.get("mve_selected_legs"):
                    remember(m, src)
                elif all(m.get(k) is not None and D(m[k]) == 0
                         for k in ("yes_bid_size_fp", "yes_ask_size_fp")):
                    counts["compacted_explicit_no_depth"] += 1
                else:
                    missing[t] = {"ticker": t, "event_ticker": m["event_ticker"],
                                  "original_request_id": src["id"], "original_fetched_at": src["at"],
                                  "original_close_time": m.get("close_time")}
    counts["earlier_missing_quotes_or_legs"] = len(missing)
    latest = {}
    for path in sorted(folder.glob("detail-*.json")):
        if not missing:
            break
        # These files are written externally while the survey runs. A later
        # invocation can pick up an incomplete response after its writer finishes.
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            continue
        src = doc.get("source", {})
        body = doc.get("data", {})
        if not src.get("at") or not isinstance(body, dict):
            continue
        items = [body["market"]] if "market" in body else body.get("markets", [])
        for m in items:
            ticker = m["ticker"]
            if ticker not in missing or not m.get("mve_selected_legs"):
                continue
            if src["at"] < missing[ticker]["original_fetched_at"]:
                continue
            if ticker not in latest or src["at"] > latest[ticker][1]["at"]:
                latest[ticker] = (m, src)
    for ticker, (m, src) in latest.items():
        if m["status"] == "active":
            remember(m, src, "later_market_response")
            counts["recovered_active"] += 1
        else:
            counts["recovered_no_longer_active"] += 1
        del missing[ticker]
    pending = folder / "consistency-mve-missing.pending"
    with pending.open("w", encoding="utf-8") as f:
        for t in sorted(missing):
            f.write(json.dumps(missing[t], separators=(",", ":")) + "\n")
    pending.replace(folder / "consistency-mve-missing.jsonl")
    sized = [m for m in active.values() if any(dollars(m,side) is not None for side in ("bid","ask"))]
    counts.update({"retained_combinations": len(chosen), "represented_events": len(targets),
                   "manifest_pages": len(pages), "last_manifest_request_id": pages[-1]["source"]["id"],
                   "active_listings_observed": len(observed), "unrecovered": len(missing),
                   "full_active_rows": len(active),
                   "retained_found": len(chosen & observed),
                   "sized_full_rows": len(sized), "sized_from_later_response":
                       sum(m["quote_origin"] == "later_market_response" for m in sized)})
    return list(active.values()), chosen, dict(counts)


def combo_sides(market):
    components = market.get("mve_selected_legs") or []
    sides = frozenset((x.get("market_ticker"), x.get("side")) for x in components)
    misses = market.get("allowed_leg_misses")
    if (not isinstance(misses, int) or not 0 <= misses < len(sides)
            or len({t for t, side in sides}) != len(components)
            or any(not t or side not in {"yes", "no"} for t, side in sides)):
        return frozenset()
    return sides


def opposite(side):
    return "no" if side == "yes" else "yes"


def component_implication(native):
    parsed = {t: list(predicates(m)) for t, m in native.items()}

    @lru_cache(maxsize=100_000)
    def implies(x, y):
        tx, sx = x
        ty, sy = y
        if tx == ty:
            return sx == sy
        a = native.get(tx, {})
        b = native.get(ty, {})
        if not a or not b or a["event_ticker"] != b["event_ticker"]:
            return False
        if sx == "yes" and sy == "no" and a.get("mutually_exclusive") and b.get("mutually_exclusive"):
            return True
        if sx != sy:
            return False
        narrow, wide = (tx, ty) if sx == "yes" else (ty, tx)
        return any(p.signature == q.signature and p.rank < q.rank and
                   (p.start == q.start or (p.signature[0] == "deadline" and p.start > q.start))
                   for p in parsed[narrow] for q in parsed[wide])
    return implies


def best_conflict_basket(priced, disjoint, retained):
    """Find the strongest positive subset of pairwise incompatible priced NO outcomes."""
    contributions = {m["ticker"]: N * (1 - m["price"]) - m["fee"] for m in priced}
    ids = sorted((t for t in contributions if contributions[t] > 0), key=contributions.get, reverse=True)
    best_sum, best_ids = N, []

    def visit(chosen, total, candidates):
        nonlocal best_sum, best_ids
        if total > best_sum and len(chosen) > 2:
            best_sum, best_ids = total, chosen
        remaining = sum(contributions[t] for t in candidates)
        for i, t in enumerate(candidates):
            if total + remaining <= best_sum:
                break
            remaining -= contributions[t]
            neighbors = [u for u in candidates[i+1:] if frozenset([t, u]) in disjoint]
            visit(chosen + [t], total + contributions[t], neighbors)

    for t in retained.intersection(ids):
        neighbors = [u for u in ids if u != t and frozenset([t, u]) in disjoint]
        visit([t], contributions[t], neighbors)
    return [l for l in priced if l["ticker"] in best_ids]


def combo_relations(siblings, score, detail, retained, implies):
    """Conditional on ordinary binary legs. Fractional/cancelled legs need terms review."""
    sides = [(m, combo_sides(m)) for m in siblings]
    sides = [(m, v) for m, v in sides if v]
    disjoint = set()
    resolved = set()
    for (a, av), (b, bv) in combinations(sides, 2):
        key = frozenset([a["ticker"], b["ticker"]])
        kept = bool(key & retained)
        # Non-retained pairs can support a basket proof but are never scored alone.
        if not kept and not (dollars(a, "bid") and dollars(b, "bid")):
            continue
        ma, mb = a["allowed_leg_misses"], b["allowed_leg_misses"]
        agreement = len(av & bv)
        conflicts = sum((t, opposite(s)) in bv for t, s in av)
        incompatible = conflicts > ma + mb
        if not incompatible and ma == mb == 0:
            incompatible = any(implies(x, (y[0], opposite(y[1]))) or implies(y, (x[0], opposite(x[1])))
                               for x in av for y in bv)
        if incompatible:
            disjoint.add(key)
            if kept:
                score("combo_disjoint", [leg(a, "NO"), leg(b, "NO")], 1,
                      "joint all-binary win excluded by conflicting components or miss budget")
            resolved.add(key)
            continue
        if not kept:
            continue
        # Worst possible misses on B given a win on A: every B leg other than
        # the common identical ones may fail, plus up to A's miss allowance.
        for sub, sup, sv, uv, sm, um in [(a,b,av,bv,ma,mb), (b,a,bv,av,mb,ma)]:
            sufficient = len(uv) - agreement + min(sm, agreement) <= um
            if not sufficient and sm == um == 0:
                sufficient = all(any(implies(x, y) for x in sv) for y in uv)
            if sufficient:
                score("combo_implication", [leg(sup, "YES"), leg(sub, "NO")], 1,
                      "all-binary win implies the other combination wins")
                resolved.add(key)
    # When all priced combinations conflict pairwise, test their joint upper bound.
    priced = [leg(m, "NO") for m, _ in sides]
    priced = [m for m in priced if m is not None]
    if len(priced) > 2:
        if all(frozenset([a["ticker"], b["ticker"]]) in disjoint for a, b in combinations(priced, 2)):
            score("combo_disjoint_set", priced, len(priced) - 1, "every priced pair has a conflicting leg")
        else:
            detail["combo_partial_conflict_groups"] += 1
            best = best_conflict_basket(priced, disjoint, retained)
            if best:
                score("combo_disjoint_subset", best, len(best)-1,
                      "strongest priced subset with mutually incompatible binary component conditions")
    # Complete signed assignments span every ordinary binary settlement state,
    # even if the exchange's feed omitted other event siblings.
    cubes = defaultdict(dict)
    for m, sv in sides:
        yes = leg(m, "YES")
        if yes is None:
            continue
        cube = cubes[frozenset(t for t, s in sv)]
        if sv not in cube or yes["price"] < cube[sv]["price"]:
            cube[sv] = yes
    for components, assignments in cubes.items():
        if len(assignments) == 2 ** len(components):
            score("combo_binary_complete", list(assignments.values()), 1,
                  "all side assignments for the identical binary components are offered")
    return resolved


def across_outcomes(siblings, score, retained):
    """Single-event outcomes whose rule wording can bound combined YES payouts."""
    spreads = defaultdict(list)
    for m in siblings:
        match = MARGIN.match(norm(m.get("rules_primary")))
        if match and number(match[2]) > 0:
            spreads[match[3]].append((match[1], m))
    for group in spreads.values():
        for (team_a, a), (team_b, b) in combinations(group, 2):
            if team_a != team_b and (a["ticker"] in retained or b["ticker"] in retained):
                score("opposing_spreads", [leg(a, "NO"), leg(b, "NO")], 1,
                      "different winners of the same game/period with strictly positive victory margins")
    series = siblings[0].get("series_ticker")
    if series not in {"KXNFLFIRSTTD", "KXVENEZUELALEADER", "KXTSAXMASPEAKDAY"}:
        return
    # The first two are deliberately overinclusive screens. Independent fair
    # payouts, team defense credits or conflicting official recognition may
    # invalidate exclusivity. TSA's tie division expressly preserves its upper bound.
    no_legs = [leg(m, "NO") for m in siblings]
    priced = [l for l in no_legs if l]
    if len(priced) >= 2:
        score("named_single_outcome", priced, len(priced) - 1, "ordinary single winner; inspect fallback")
    if series == "KXTSAXMASPEAKDAY":
        days = {int(m["yes_sub_title"].split()[-1]) for m in siblings}
        if days == set(range(18, 29)) and len(days) == len(siblings):
            # Payout per YES winning leg is truncated to whole cents in a tie.
            floor = min(D(k * (100 // k)) / 100 for k in range(1, len(days) + 1))
            score("tsa_complete_yes", [leg(m, "YES") for m in siblings], floor,
                  "all 11 dates; tie payout rounds down per winning leg")


def inspect(markets, full_members, retained, native=None):
    counts = Counter()
    by_series = defaultdict(Counter)
    hits = []
    closest = {}
    event_details = []
    unclassified = []
    grouped = defaultdict(list)
    implies = component_implication(native or {})
    for market in markets:
        grouped[market["event_ticker"]].append(market)
    for ticker, siblings in grouped.items():
        if len(siblings) < 2:
            continue
        series = siblings[0].get("series_ticker") or ticker.split("-")[0]
        detail = Counter(markets=len(siblings))
        counts["multi_market_events"] += 1
        counts["markets_in_multi_market_events"] += len(siblings)
        seen = set()
        resolved = set()
        indexed = defaultdict(list)
        for market in siblings:
            for pred in predicates(market):
                indexed[pred.signature].append((pred, market))

        def score(kind, members, min_payout, conditions):
            detail[kind + "_relations"] += 1
            if any(member is None for member in members):
                return
            ids = {m["ticker"] for m in members}
            if not ids & retained:
                return
            refreshed = all(m["quote_origin"] == "refreshed_orderbook" for m in members)
            if refreshed and min(datetime.fromisoformat(m["close_time"]) for m in members) <= max(
                    datetime.fromisoformat(m["fetched_at"]) for m in members):
                detail[kind + "_already_closed_by_last_book"] += 1
                return
            detail[kind + "_priced"] += 1
            includes_sibling = bool(ids - retained)
            if includes_sibling:
                detail[kind + "_priced_with_unselected_sibling"] += 1
            cost = sum(m["price"] * N + m["fee"] for m in members)
            margin = min_payout * N - cost
            record = {"event": ticker, "kind": kind, "legs": members, "clause": conditions,
                      "net_at_100": margin, "conditional_min_payout_per_set": min_payout,
                      "includes_unselected_sibling": includes_sibling}
            if refreshed:
                same = len({m["source_request_id"] for m in members}) == 1
                detail[kind + ("_same_batch" if same else "_different_batches")] += 1
                depth = min(D(str(m["listed_size"])) for m in members)
                if depth >= N:
                    detail[kind + "_tops_cover_100"] += 1
                q = min(N, D(int(depth)))
                record.update(same_book_response=same, minimum_top_size=depth, tops_cover_100=depth >= N,
                              whole_sets_at_top_up_to_100=q,
                              conditional_net_at_that_size=(q*min_payout - sum(
                                  q*m["price"] + (D(".07")*q*m["price"]*(1-m["price"])).quantize(CENT, rounding=ROUND_CEILING)
                                  for m in members)) if q else None)
            if kind not in closest or margin > closest[kind]["net_at_100"]:
                closest[kind] = record
            if margin <= 0:
                return
            hits.append(record)
            detail[kind + "_hits"] += 1

        if any(m.get("mve_selected_legs") for m in siblings):
            resolved.update(combo_relations(siblings, score, detail, retained, implies))
        if siblings[0].get("mutually_exclusive") is not True:
            across_outcomes(siblings, score, retained)

        for signature, entries in indexed.items():
            for (left, first), (right, second) in combinations(entries, 2):
                if first["ticker"] not in retained and second["ticker"] not in retained:
                    continue
                if left.rank == right.rank or first["ticker"] == second["ticker"]:
                    continue
                if left.rank < right.rank:
                    narrower, wider, sub, sup = left, right, first, second
                else:
                    narrower, wider, sub, sup = right, left, second, first
                # If two "after issuance" windows start at different times, only
                # their containment direction can support a deadline implication.
                # For a strike on a stock/minimum/maximum the effect of shortening
                # the observation window can reverse; require identical starts.
                if signature[0] == "deadline" and wider.start > narrower.start:
                    continue
                if signature[0] == "threshold" and wider.start != narrower.start:
                    continue
                clauses = [narrower.clause, wider.clause]
                key = (sub["ticker"], sup["ticker"])
                if key in seen:
                    continue
                seen.add(key)
                resolved.add(frozenset(key))
                kind = signature[0]
                if any(EXCEPTION.search(norm(m.get(field))) for m in [sub, sup]
                       for field in ["rules_primary", "rules_secondary", "early_close_condition"]):
                    kind += "_exception"
                score(kind, [leg(sup, "YES"), leg(sub, "NO")], 1, clauses)

        if siblings[0].get("mutually_exclusive") is True:
            detail["exchange_exclusive_events"] += 1
            # One NO per selected outcome pays at least k-1 if total YES payouts <= 1.
            # Missing selected siblings need not win; the upper bound still applies.
            legs = [leg(m, "NO") for m in siblings]
            priced = [entry for entry in legs if entry is not None]
            if len(priced) >= 2:
                score("exclusive", priced, len(priced) - 1, "event.mutually_exclusive")
            # An offer on all listed names is a *screen*; a missing possible winner,
            # ties, cancellations or fair-value rules can invalidate a $1 floor.
            selected = {m["ticker"] for m in siblings}
            observed = {m.get("source_url") for m in siblings}
            if all(full_members.get((url, ticker)) == selected for url in observed):
                score("all_listed_yes", [leg(m, "YES") for m in siblings], 1,
                      "all nested siblings selected; exhaustiveness subject to rule review")
        else:
            # Survey every leftover pair: even without a recognized template, no
            # strict inclusion can violate prices unless the stricter bid exceeds
            # the broader offer and both rounded fees. Read all residual inversions.
            for first, second in combinations(siblings, 2):
                if first["ticker"] not in retained and second["ticker"] not in retained:
                    continue
                if frozenset([first["ticker"], second["ticker"]]) in resolved:
                    continue
                for sub, sup in [(first, second), (second, first)]:
                    a, b = leg(sup, "YES"), leg(sub, "NO")
                    if a is None or b is None:
                        continue
                    if a["quote_origin"] == b["quote_origin"] == "refreshed_orderbook":
                        if min(datetime.fromisoformat(x["close_time"]) for x in (a,b)) <= max(
                                datetime.fromisoformat(x["fetched_at"]) for x in (a,b)):
                            detail["unclassified_already_closed_by_last_book"] += 1
                            continue
                    detail["unclassified_orientations_priced"] += 1
                    net = N * (1 - a["price"] - b["price"]) - a["fee"] - b["fee"]
                    if net > 0:
                        orientation = {"event": ticker, "potential_sub": sub["ticker"],
                                             "potential_sup": sup["ticker"], "net_at_100": net,
                                             "sub_fetched_at": sub["fetched_at"], "sup_fetched_at": sup["fetched_at"]}
                        if a["quote_origin"] == b["quote_origin"] == "refreshed_orderbook":
                            orientation.update(sub_bid_book_id=b["source_request_id"], sup_ask_book_id=a["source_request_id"],
                                               sub_bid_size=b["listed_size"], sup_ask_size=a["listed_size"],
                                               same_book_response=a["source_request_id"] == b["source_request_id"])
                        unclassified.append(orientation)
                        detail["unclassified_positive_orientations"] += 1
        by_series[series].update(detail)
        counts.update(detail)
        event_details.append({"event": ticker, "series": series, **detail})
    return {"counts": counts, "by_series": by_series, "hits": hits, "closest": closest,
            "events": event_details, "unclassified_price_inversions": unclassified}


def reprice_combo_hits(folder, hits):
    """Only one later API orderbook response can confirm the displayed basket prices."""
    if not hits:
        return []
    batches = []
    for path in folder.glob("detail-*.json"):
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            continue
        data = raw.get("data", {})
        if not isinstance(data, dict) or "orderbooks" not in data:
            continue
        books = {m["ticker"]: m["orderbook_fp"] for m in data["orderbooks"]}
        batches.append((raw["source"], books))
    batches.sort(key=lambda entry: entry[0]["at"], reverse=True)
    pending = []
    for hit in hits:
        tickers = {leg["ticker"] for leg in hit["legs"]}
        last = max(leg["fetched_at"] for leg in hit["legs"])
        found = next(((s,b) for s,b in batches if s["at"] >= last and tickers <= b.keys()), None)
        if found is None:
            hit["synchronized_books"] = "not established"
            pending.append({"event": hit["event"], "kind": hit["kind"], "tickers": sorted(tickers),
                            "must_postdate": last, "conditional_net_at_list_quotes": hit["net_at_100"]})
            continue
        src, books = found
        total = D(0)
        details = []
        for order in hit["legs"]:
            t = order["ticker"]
            # Buying YES meets bids on NO and buying NO meets bids on YES.
            side_bids = "no_dollars" if order["side"] == "YES" else "yes_dollars"
            levels = sorted((1-D(p),D(q)) for p,q in books[t][side_bids] if D(q) > 0)
            left, spend, raw_fee = N, D(0), D(0)
            for p,q in levels:
                used = min(left,q)
                spend += used * p
                raw_fee += D(".07") * used * p * (1-p)
                left -= used
                if not left:
                    break
            cost = spend + raw_fee.quantize(CENT, rounding=ROUND_CEILING)
            details.append({"ticker": t, "side": order["side"], "best_ask_and_depth": levels[:1],
                            "quantity_available_of_100": N-left, "cost_for_available_depth": cost})
            total += cost
        hit["synchronized_books"] = {"source": src, "legs": details, "conditional_net_at_100":
            N * hit["conditional_min_payout_per_set"] - total
            if all(l["quantity_available_of_100"] == N for l in details) else None}
    return pending


def verify_no_basket(path):
    """Price every selected NO in a saved batch response; the one-YES limit is conditional."""
    raw = json.loads(path.read_text(encoding="utf-8"))
    books = {}
    for market in raw["data"]["orderbooks"]:
        # Bids on YES are the matching offers to buy NO, including sub-cent prices.
        books[market["ticker"]] = sorted((1-D(price), D(size)) for price, size
                                          in market["orderbook_fp"]["yes_dollars"] if D(size) > 0)
    requested = parse_qs(urlsplit(raw["source"]["url"]).query)["tickers"]
    if set(books) != set(requested) or any(not levels for levels in books.values()):
        raise ValueError("A requested leg or a NO offer is missing")
    max_top = min(levels[0][1] for levels in books.values())

    def cost_at(quantity):
        total_cost = D(0)
        legs = []
        for ticker, levels in books.items():
            cost = raw_fee = D(0)
            left = quantity
            for price, size in levels:
                contracts = min(size, left)
                cost += price * contracts
                raw_fee += D("0.07") * contracts * price * (1 - price)
                left -= contracts
                if not left:
                    break
            if left:
                return {"quantity": quantity, "insufficient_depth": ticker}
            order_fee = raw_fee.quantize(CENT, rounding=ROUND_CEILING)
            total_cost += cost + order_fee
            legs.append({"ticker": ticker, "best_no_ask": levels[0][0], "top_depth": levels[0][1],
                         "cost_before_fee": cost, "fee": order_fee})
        return {"quantity": quantity, "legs": legs, "cost": total_cost,
                "condition_at_most_one_yes_return": (len(legs)-1)*quantity - total_cost}

    return {"source": raw["source"], "max_at_best": max_top, "at_100": cost_at(N),
            "at_whole_top_depth": cost_at(D(int(max_top)))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--markets", type=Path)
    source.add_argument("--verify-no-basket", type=Path, help="replay a saved batch of order books")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--expand", action="store_true",
                        help="inspect all active native siblings of every selected native market")
    parser.add_argument("--reviewed", type=Path,
                        help="exact ticker-pair readbacks from the same cached inventory")
    parser.add_argument("--expand-mve", action="store_true",
                        help="include observed MVE siblings; market file may also be the combination review JSONL")
    args = parser.parse_args()
    if args.verify_no_basket:
        result = verify_no_basket(args.verify_no_basket)
        args.output.write_text(json.dumps(result, indent=2, default=str), encoding="utf-8")
        print(f"Minimum top depth {result['max_at_best']}; 100-set cost {result['at_100'].get('cost')}")
        return
    markets = list(read_rows(args.markets))
    if args.expand_mve:
        markets, retained, scope = mve_siblings(args.markets, markets)
        from combinations import needed_legs
        wanted = {x["market_ticker"] for m in markets for x in m.get("mve_selected_legs", [])}
        native = needed_legs(wanted)
        result = inspect(markets, {}, retained, native)
        kept = inspect([m for m in markets if m["ticker"] in retained], {}, retained, native)
        result["retained_only"] = {"counts": kept["counts"], "hits": kept["hits"],
                                   "unclassified_price_inversions": kept["unclassified_price_inversions"]}
        scope.update(component_tickers=len(wanted), component_records=len(native),
                     missing_component_tickers=sorted(wanted - native.keys()))
        result["scope"] = scope
        pending = reprice_combo_hits(args.markets.parent, result["hits"] + kept["hits"])
        with (args.markets.parent / "consistency-mve-book-requests.jsonl").open("w", encoding="utf-8") as f:
            for row in pending:
                f.write(json.dumps(row, default=str) + "\n")
        args.output.write_text(json.dumps(result, indent=2, default=str), encoding="utf-8")
        print(json.dumps({"scope": scope, "counts": result["counts"]}, sort_keys=True))
        return
    retained = {m["ticker"] for m in markets}
    complete, expanded = cached_members(args.markets, markets, args.expand)
    if args.expand:
        markets = list(expanded.values())
    result = inspect(markets, complete, retained)
    result["scope"] = {"expanded_native": args.expand, "markets_loaded": len(markets),
                       "selected_among_loaded": sum(m["ticker"] in retained for m in markets)}
    if args.reviewed:
        # Reuse a human readback only for the same cached relationship and prices.
        def key(r):
            return (r["potential_sub"], r["potential_sup"], D(r["net_at_100"]),
                    r["sub_fetched_at"], r["sup_fetched_at"])
        notes = {key(r): r["readback"] for r in read_rows(args.reviewed)}
        for row in result["unclassified_price_inversions"]:
            row["readback"] = notes.get(key(row), "requires review")
        result["readback_counts"] = Counter(r["readback"] for r in result["unclassified_price_inversions"])
    args.output.write_text(json.dumps(result, indent=2, default=str), encoding="utf-8")
    print(json.dumps(result["counts"], sort_keys=True))


if __name__ == "__main__":
    main()
