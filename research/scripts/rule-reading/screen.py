"""Screen saved Kalshi market records. No HTTP requests or third-party dependencies.

Usage: python screen.py PATH/TO/retained.jsonl
Results are saved beside the input. A flag is a request to read the text. Neither a
flag nor a quoted extreme price establishes a disagreement with settlement value.
"""

import argparse
from collections import Counter, defaultdict
from datetime import date
from decimal import Decimal, InvalidOperation
import json
from pathlib import Path
import re
import shutil
import unicodedata


RULE_FIELDS = ("rules_primary", "rules_secondary", "early_close_condition")
TITLE_FIELDS = ("title", "subtitle", "yes_sub_title", "no_sub_title")
MONTH = r"(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
DATE = re.compile(rf"\b({MONTH})\.?\s+(\d{{1,2}})(?:st|nd|rd|th)?\b(?:,?\s+(20\d{{2}})\b)?", re.I)
DEADLINE = re.compile(rf"\b(before|by|on or before|prior to|through)\s+(?:the (?:end|start) of\s+)?({DATE.pattern})", re.I)
TIME = re.compile(r"(?<![\d:])(\d{1,2})(?::(\d\d))?\s*([AP])\.?M\.?\b", re.I)
ZONE = re.compile(r"\b(?:ET|EST|EDT|PT|PST|PDT|CT|CST|CDT|MT|MST|MDT|UTC|GMT|Eastern Time|Pacific Time|Central Time|Mountain Time)\b")
RULE_PATTERNS = {
    "cutoff": r"\b(?:before|by|prior to|through|no later than|as of|up to and including)\s+(?:(?:the |a |an )?(?:end|start|close|open|deadline|effective|date|publication|release|conclusion|scheduled|official|first|last)|\d|" + MONTH + r")\b",
    "effective_or_announced": r"\b(?:effective date|effective as of|takes? effect|comes? into force|announc\w*|publicly (?:confirm\w*|declar\w*)|takes? office|sworn in|assum\w* (?:the )?office)\b",
    "narrow_source": r"\b(?:as (?:reported|published|listed|recorded|displayed|determined|designated|specified|calculated|certified) (?:by|on|in)|according to|official (?:report|website|site|release|transcript|record|result|announcement|box score|scorecard|data|statement)|source agenc(?:y|ies)|exchange rate|settlement (?:source|price)|index provider|benchmark|station|weather service|bureau of labor statistics|coinbase|pyth|cf benchmarks|cfb rti|box office mojo|rotten tomatoes|billboard|spotify|pro football reference|box score|has published)\b|https?://",
    "vintage_rounding_or_fixing": r"\b(?:preliminar\w*|revis(?:ed|ion|ions|es)|unrevised|as first (?:published|reported|released)|first (?:print|release|estimate)|initial(?:ly)? (?:release\w*|report\w*|publish\w*|estimate)|advance estimate|round(?:ed|ing)? (?:up|down|to|off)|decimal places?|truncat\w*|to the nearest|arithmetic (?:mean|average)|(?:volume|time)[- ]weighted|average of|median of|averaged over)\b",
    "scope_or_definition": r"\b(?:only if|provided (?:that|the)|limited to|exclud\w*|includ\w*|specifically|shall mean|defined as|for (?:the )?purposes of|does not count|do not count|will not count|will count|does not (?:apply|include|qualify)|qualif(?:y|ies)|must (?:be|have)|at least one|counts? (?:as|towards?)|shall not|sign(?:ed|s) into law|becomes? law|enacted|act(?:ing|s as) (?:president|secretary|director|officer)|interim)\b",
    "threshold": r"\b(?:at least|at most|greater than|less than|more than|fewer than|higher than|lower than|exceeds?|reach(?:es)?(?=\s+\$?\d)|between|inclusive|exclusive|or (?:more|above|higher|greater|less|below|lower|fewer)|equal to)\b|[<>≤≥]",
    "exception": r"\b(?:ties?|tied|draw|overtime|extra time|penalty (?:kicks?|shootout)|shootout|forfeit\w*|suspend\w*|postpon\w*|reschedul\w*|cancel\w*|abandon\w*|withdraw\w*|void\w*|disqualif\w*|tiebreak\w*|tie[- ]break\w*|unable to|does not (?:play|participate|start|finish|occur|take place)|not (?:played|held|completed)|no[- ]contest|did not (?:play|start))\b",
    "price_fallback": r"\b(?:last (?:traded|trade|trading|available|recorded|market) price|fair (?:market )?(?:value|price)|volume[- ]weighted average (?:market |trade )?price|settle\w* (?:at|to) (?:the )?(?:last|midpoint))\b",
    "fractional": r"\b(?:scalar|fractional|payout (?:will be|of|is) (?:equal|proportional|based)|pro[- ]?rat[ae]\w*|proportion(?:al(?:ly)?)?|divid(?:ed|ing) (?:by|among|between)|split (?:payout|equally)|cash settlement value|(?:resolv\w*|settle\w*|pays?)(?: (?:to|at|out|each|of|a|value|payout|settlement))* (?:a percentage|a fraction|\d+\s*cents?|\$0?\.\d+)|50\s*cents?)\b",
    "clarification_language": r"\b(?:clarif(?:y|ying|ies|ied|ication|ications)|amend(?:s|ed|ment|ments)?|rule(?:s)? (?:change|update|correct)\w*|correct(?:ion|ed) to|updated (?:on|rule|terms)|previous(?:ly)? (?:stated|indicated|specified)|(?:notice|notification) to (?:members|traders))\b",
}
PATTERNS = {tag: re.compile(pattern, re.I) for tag, pattern in RULE_PATTERNS.items()}
GENERIC_EARLY = re.compile(
    r"^(?:this market will close and expire (?:early if|after) the event occurs|"
    r"if an event described in the payout criterion occurs, expiration will be moved to an earlier date and time in accordance with rule 7\.2|"
    r"if (?:the )?outcome (?:is|becomes) (?:known|clear|certain|determined)(?:,? (?:the|this) market (?:can|may|will) close early)?|"
    r"(?:this|the|these) (?:market|event|contract)s? (?:may|will|can) (?:close|expire) "
    r"(?:early|prior to expiration) (?:if|once|when) (?:the |its )?(?:outcome|result) "
    r"(?:is|becomes) (?:known|clear|certain|determined)(?: early)?)[. ]*$", re.I)
AFFILIATION = re.compile(
    r"Kalshi is not affiliated, associated, authorized, endorsed by, or in any way officially connected with [^.]+\.\s*"
    r"All trademarks, logos, and brand names are the property of their respective owners\.", re.I)
# Direction and boundary are compared only at the same quoted strike.
NUMBER = r"[+-]?\d[\d,]*(?:\.\d+)?"
BEFORE_OP = re.compile(rf"\b(at least|at most|more than|greater than|less than|fewer than|higher than|lower than|above|below|over|under|exceeds?|reach(?:es)?|greater than or equal to|less than or equal to)\s*\$?({NUMBER})", re.I)
AFTER_OP = re.compile(rf"(?<!\w)\$?({NUMBER})\s*(\+|or (?:more|above|higher|greater|less|below|lower|fewer))", re.I)
OPS = {
    "at least": ">=", "or more": ">=", "or above": ">=", "or higher": ">=", "or greater": ">=", "+": ">=", "greater than or equal to": ">=", "reach": ">=", "reaches": ">=",
    "at most": "<=", "or less": "<=", "or below": "<=", "or lower": "<=", "or fewer": "<=", "less than or equal to": "<=",
    "more than": ">", "greater than": ">", "higher than": ">", "above": ">", "over": ">", "exceed": ">", "exceeds": ">",
    "less than": "<", "fewer than": "<", "lower than": "<", "below": "<", "under": "<",
}


def plain(value):
    return " ".join(unicodedata.normalize("NFKC", str(value or "")).split())


def threshold_terms(value):
    terms = defaultdict(set)
    for match in BEFORE_OP.finditer(value):
        op, number = match.groups()
        terms[Decimal(number.replace(",", ""))].add(OPS[op.lower()])
    for match in AFTER_OP.finditer(value):
        number, op = match.groups()
        terms[Decimal(number.replace(",", ""))].add(OPS[op.lower()])
    return terms


def deadline_terms(value):
    terms = defaultdict(set)
    for match in DEADLINE.finditer(value):
        op, _, month, day, year = match.groups()
        # Retain missing year explicitly when comparing annual recurring events.
        date = (month[:3].lower(), int(day), year)
        terms[date].add("before" if op.lower() in {"before", "prior to"} else "through")
    return terms


def same_day_difference(left, right):
    return any(ld[:2] == rd[:2] and (ld[2] == rd[2] or not ld[2] or not rd[2])
               and ls.isdisjoint(rs) for ld, ls in left.items() for rd, rs in right.items())


def clock_minutes(text):
    return {(int(h) % 12 + 12 * (part.lower() == "p")) * 60 + int(m or 0)
            for h, m, part in TIME.findall(text)}


def cutoff_before_observation(terms, fetched_at):
    if not fetched_at or not terms or any(year is None for _, _, year in terms):
        return False
    months = "jan feb mar apr may jun jul aug sep oct nov dec".split()
    try:
        cutoff = max(date(int(year), months.index(month) + 1, day) for month, day, year in terms)
        return (date.fromisoformat(fetched_at[:10]) - cutoff).days > 1
    except ValueError:
        return False


def cent_price(row, side):
    dollars = row.get(f"yes_{side}_dollars")
    try:
        return Decimal(str(dollars)) * 100 if dollars is not None else Decimal(str(row[f"yes_{side}"]))
    except (TypeError, KeyError, ValueError, InvalidOperation):
        return None


def examine(row):
    titles = [plain(row.get(key)) for key in TITLE_FIELDS]
    headline = " | ".join(t for t in titles if t)
    rules = {key: plain(row.get(key)) for key in RULE_FIELDS}
    primary = rules["rules_primary"]
    evidence = {}
    wording_on_face = {}
    review = set()
    # Each value is a literal matched phrase by field. Full context stays in the input.
    for name, pattern in PATTERNS.items():
        matches = {}
        for key, value in rules.items():
            terms = list(dict.fromkeys(match.group() for match in pattern.finditer(value)))
            if terms:
                matches[key] = terms
        if matches:
            evidence[name] = matches
            matched_phrases = {p.casefold() for terms in matches.values() for p in terms}
            shared = {}
            for key, text in zip(TITLE_FIELDS, titles):
                # Match a phrase as a unit, so "tie" does not match "parties".
                on_face = {m.group().casefold() for m in pattern.finditer(text)}
                if on_face & matched_phrases:
                    shared[key] = sorted(on_face & matched_phrases)
            if shared:
                wording_on_face[name] = shared
            # A strike repeated on the face of a range market is routine by itself.
            # Exceptions, joins, source restrictions, vintage and timing merit a read
            # even if one cue also appears somewhere in the headline.
            if name != "threshold":
                review.add(name)
            elif not pattern.search(headline) and not AFTER_OP.search(headline):
                review.add("threshold_in_rule")

    if rules["rules_secondary"]:
        if AFFILIATION.fullmatch(rules["rules_secondary"]):
            evidence["secondary_affiliation_disclaimer_only"] = True
        else:
            evidence["secondary_present"] = True
            review.add("secondary_present")
    early = rules["early_close_condition"]
    if early:
        if GENERIC_EARLY.fullmatch(early):
            evidence["early_close_standard"] = True
        else:
            evidence["early_close_specific"] = True
            review.add("early_close_specific")
    elif row.get("can_close_early"):
        evidence["early_close_enabled_without_condition"] = True
    # Trading fractional units alone says nothing about fractional settlement.
    if row.get("market_type") == "scalar":
        review.add("scalar_market_type")
        evidence["scalar_market_type"] = True
    sources = row.get("settlement_sources") or []
    if len(sources) == 1 and isinstance(sources[0], dict):
        source = sources[0]
        if source.get("name") or source.get("url"):
            evidence["single_listed_settlement_source"] = source
            review.add("single_listed_settlement_source")

    checks = set()
    r_terms = threshold_terms(primary)
    for field, face in zip(TITLE_FIELDS, titles):
        h_terms = threshold_terms(face)
        for strike in h_terms.keys() & r_terms.keys():
            if h_terms[strike].isdisjoint(r_terms[strike]):
                evidence.setdefault("threshold_comparison_fields", {}).setdefault(field, []).append(str(strike))
                checks.add("different_operator_at_same_number")
    h_deadlines, r_deadlines = deadline_terms(headline), deadline_terms(primary)
    if same_day_difference(h_deadlines, r_deadlines):
        checks.add("by_before_at_same_date")
    if cutoff_before_observation(r_deadlines, row.get("fetched_at")):
        checks.add("quoted_after_explicit_rule_deadline")
    if h_deadlines and r_deadlines and not any(
        left[:2] == right[:2] and (left[2] == right[2] or not left[2] or not right[2])
        for left in h_deadlines for right in r_deadlines
    ):
        checks.add("different_explicit_cutoff_dates")
    head_clocks, rule_clocks = clock_minutes(headline), clock_minutes(primary)
    if head_clocks and rule_clocks and head_clocks.isdisjoint(rule_clocks):
        checks.add("different_clock_times")
    if ZONE.search(primary):
        evidence["rule_time_zone"] = sorted(set(ZONE.findall(primary)))
        head_zones = set(ZONE.findall(headline))
        if head_zones and head_zones.isdisjoint(evidence["rule_time_zone"]):
            checks.add("time_zone_wording_differs")
        elif not head_zones:
            review.add("time_zone_only_in_rule")
    if re.search(r"\b(?:pass(?:es|ed)?|approve\w*)\b", headline, re.I) and re.search(r"\b(?:enacted|becomes? law|sign\w* into law)\b", primary, re.I):
        checks.add("passage_vs_enactment")
    if not primary:
        checks.add("missing_primary")
    if row.get("mve_selected_legs"):
        evidence["combination_leg_count"] = len(row["mve_selected_legs"])
        allowed_misses = row.get("allowed_leg_misses")
        if allowed_misses is not None and int(allowed_misses) > 0:
            evidence["allowed_leg_misses"] = int(allowed_misses)
            checks.add("combination_allows_misses")
    review.update(checks)
    bid, ask = (cent_price(row, side) for side in ("bid", "ask"))
    extreme = []
    if ask is not None and 0 < ask < 15:
        extreme.append("yes_under_15")
    if bid is not None and 85 < bid < 100:
        extreme.append("no_under_15_from_yes_bid")
    return {
        "ticker": row["ticker"], "series_ticker": row.get("series_ticker") or row["ticker"].split("-")[0],
        "flagged": bool(review), "review_reasons": sorted(review), "comparisons_to_check": sorted(checks),
        "extreme_displayed_asks": extreme, "clause_evidence": evidence,
        "rule_phrases_repeated_on_face": wording_on_face,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    args = parser.parse_args()
    directory = args.input.parent
    if shutil.disk_usage(directory).free < 10 * 1024**3 + 60 * 1024**2:
        raise RuntimeError("Insufficient free space to keep 10 GiB free")
    groups = {}
    seen = set()
    clause_counts, reason_counts, comparison_counts = Counter(), Counter(), Counter()
    totals = Counter()
    with args.input.open(encoding="utf-8-sig") as source, (directory / "screen-markets.jsonl").open("w", encoding="utf8") as output:
        for line in source:
            if not line.strip():
                continue
            row = json.loads(line)
            item = examine(row)
            ticker = item["ticker"]
            if ticker in seen:
                raise ValueError(f"Duplicate ticker in selection: {ticker}")
            seen.add(ticker)
            output.write(json.dumps(item, ensure_ascii=False) + "\n")
            totals["markets"] += 1
            totals["flagged"] += item["flagged"]
            totals["extreme"] += bool(item["extreme_displayed_asks"])
            totals["flagged_extreme"] += bool(item["extreme_displayed_asks"]) and item["flagged"]
            totals["comparisons_to_check"] += bool(item["comparisons_to_check"])
            clause_counts.update(item["clause_evidence"].keys())
            reason_counts.update(item["review_reasons"])
            comparison_counts.update(item["comparisons_to_check"])
            series = item["series_ticker"]
            if series not in groups:
                groups[series] = {"counts": Counter(), "reasons": Counter(), "exact": set(), "examples": {}, "checks": []}
            group = groups[series]
            group["counts"]["markets"] += 1
            group["counts"]["flagged"] += item["flagged"]
            group["reasons"].update(item["review_reasons"])
            group["exact"].add(tuple(row.get(key) for key in RULE_FIELDS))
            for name in item["clause_evidence"]:
                group["examples"].setdefault(name, ticker)
            if item["comparisons_to_check"]:
                group["checks"].append(ticker)
    with (directory / "screen-series.jsonl").open("w", encoding="utf8") as output:
        for series, group in sorted(groups.items()):
            item = {"series_ticker": series, **group["counts"], "exact_rule_variants": len(group["exact"]),
                    "review_reason_counts": group["reasons"], "example_by_clause": group["examples"],
                    "comparison_tickers": group["checks"]}
            output.write(json.dumps(item, ensure_ascii=False) + "\n")
    summary = {**totals, "series": len(groups), "clause_counts": clause_counts, "review_reason_counts": reason_counts,
               "comparison_counts": comparison_counts}
    (directory / "screen-counts.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
