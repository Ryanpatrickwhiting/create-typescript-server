"""Index the retained series' linked terms and find provisions absent from API summaries.

Use --input with the retained markets JSONL. Run again after the final selection.
The index distinguishes a fetched document from a successful text extraction.
Clause hits are leads for reading the complete document, not settlement findings.
"""
from argparse import ArgumentParser
from collections import Counter, defaultdict
import gzip
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory
import urllib.error
from urllib.parse import urlsplit

from collect import BASE, LOG, OUT, check_space, fetch


def digest(url):
    return hashlib.sha256(url.encode()).hexdigest()[:24]


def lines(path):
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]


def write_rows(path, rows):
    temp = path.with_suffix(path.suffix + ".tmp")
    with temp.open("w", encoding="utf-8") as f:
        for row in rows:
            print(json.dumps(row, ensure_ascii=False), file=f)
    temp.replace(path)


def catalog():
    path = OUT / "responses" / digest(BASE + "/series")
    source = json.loads(path.with_suffix(".json").read_text(encoding="utf-8"))
    with gzip.open(path.with_suffix(".gz"), "rt", encoding="utf-8") as f:
        return {s["ticker"]: s for s in json.load(f)["series"]}, source


def linked(url):
    if not url:
        return False
    parsed = urlsplit(url)
    return parsed.scheme == "https" and not parsed.username and not parsed.password and parsed.path.lower().endswith(".pdf")


CLAUSES = {
    "nonbinary-settlement": r"\b(?:scalar|fractional (?:payout|settlement)|(?:value )?other than zero or one|"
                             r"settle(?:d|ment)? (?:at |to )?(?:an? )?(?:average|fraction|midpoint|pro rata)|"
                             r"split payout|50 (?:cents|cent payout)|divided by (?:the )?(?:number|total))\b|"
                             r"\$0?\.50\b|\$1(?:\.00)?\s*/\s*\[?",
    "price-based-fallback": r"\b(?:last (?:trade(?:d)?|transact(?:ed|ion)|market) price|fair (?:market )?value|"
                            r"fair price|last (?:available|trading|published) price|volume.weighted average (?:trade )?price)\b",
    "cancellation": r"\b(?:postpon(?:ed|ement)|cancel(?:l?ed|l?ation)|void(?:ed)?|forfeit(?:ed|ure)?|"
                    r"withdraw(?:al|s|n)?|abandon(?:ed|ment)|does not (?:start|participate|finish)|did not (?:start|participate|finish))\b",
    "tie": r"\b(?:tie(?:s|d)?|dead heat|tie.?breaker|tie.breaking|draw(?:n)?|split decision)\b",
    "publication-vintage": r"\b(?:preliminary|subsequent revisions?|first (?:report(?:ed)?|publish(?:ed)?|release(?:d)?)|"
                           r"initial(?:ly)? (?:report(?:ed)?|publish(?:ed)?|release(?:d)?)|revis(?:ed|ions?))\b",
    "rounding": r"\b(?:round(?:ed|ing) (?:up|down|to|will)|truncate(?:d)?|nearest (?:integer|whole|tenth|hundredth))\b",
    "official-capacity": r"\b(?:acting capacity|acting (?:or|as|appointment|official|role)|"
                         r"interim (?:capacity|or|appointment)|sworn (?:in|into)|formal(?:ly)? (?:appoint(?:ment|ed)|take(?:s)? office))\b",
    "clarification-language": r"\b(?:clarification\s*[:(]|(?:terms|rules|settlement criteria) (?:were|have been|are) "
               r"(?:amended|updated|clarified)|(?:amendment|clarification) to (?:the |these )?(?:terms|rules)|"
               r"supersedes (?:the )?(?:previous|prior) (?:terms|rules)|updated to (?:reflect|clarify))\b",
}
PATTERNS = {key: re.compile(value, re.I) for key, value in CLAUSES.items()}


def find_clauses(text):
    """Record only page-local word snippets; always retain the full PDF text."""
    hits = defaultdict(list)
    for number, page in enumerate(text.split("\f"), 1):
        normal = " ".join(page.split())
        for category, pattern in PATTERNS.items():
            for match in pattern.finditer(normal):
                start = max(0, match.start() - 85)
                end = min(len(normal), match.end() + 125)
                if len(hits[category]) < 12:
                    hits[category].append({"page": number, "wording": normal[start:end]})
    return hits


def get_document(url, docs, allowed, tool):
    if url in docs and (docs[url].get("text_path") or not docs[url].get("byte_count")):
        return docs[url]
    attempts = [r for r in lines(LOG) if r["action"] == "request" and urlsplit(r["url"]).path.lower().endswith(".pdf")]
    cache_present = (OUT / "responses" / (digest(url) + ".json")).exists()
    # The shared client may retry twice. Leave room for all three attempts.
    if not cache_present and len(attempts) + 3 > 800:
        return {"url": url, "error": "PDF request allowance reached"}
    row = {"url": url}
    try:
        data, source = fetch(url, pdf_links=allowed)
        row.update(source_request_id=source["id"], fetched_at=source["at"], byte_count=len(data))
        # Windows Xpdf needs actual filenames for input and output.
        with TemporaryDirectory(dir=OUT / "terms-text") as temp:
            pdf = Path(temp) / "input.pdf"
            txt = Path(temp) / "output.txt"
            pdf.write_bytes(data)
            subprocess.run([str(tool), "-enc", "UTF-8", str(pdf), str(txt)],
                           capture_output=True, timeout=45, check=True)
            text = txt.read_text(encoding="utf-8-sig")
        if not text.strip():
            raise ValueError("No extractable text")
        filename = Path("terms-text") / (digest(url) + ".txt")
        (OUT / filename).write_text(text, encoding="utf-8")
        row.update(text_path=filename.as_posix(), page_count=len(text.rstrip("\f\r\n").split("\f")))
    except (urllib.error.URLError, TimeoutError, ConnectionError, ValueError, subprocess.SubprocessError) as exc:
        row["error"] = str(exc)
        trailers = [entry for entry in lines(LOG) if entry["url"] == url]
        if trailers:
            row.setdefault("fetched_at", trailers[-1]["at"])
            row.setdefault("source_request_id", trailers[-1]["id"])
    with (OUT / "terms-docs.jsonl").open("a", encoding="utf-8") as f:
        print(json.dumps(row, ensure_ascii=False), file=f)
    docs[url] = row
    return row


def main():
    parser = ArgumentParser()
    parser.add_argument("--input", type=Path, default=OUT / "retained.jsonl")
    args = parser.parse_args()
    pdftotext = shutil.which("pdftotext") or "C:/Program Files/Git/mingw64/bin/pdftotext.exe"
    if not Path(pdftotext).is_file():
        raise SystemExit("pdftotext unavailable")
    check_space()
    (OUT / "terms-text").mkdir(exist_ok=True)
    rows = lines(args.input)
    if not rows:
        raise SystemExit("Retained selection is missing or empty")
    series, source = catalog()
    series_rows = defaultdict(list)
    components = defaultdict(set)
    for r in rows:
        series_rows[r["series_ticker"]].append(r)
        for leg in r.get("mve_selected_legs", []):
            event = leg.get("event_ticker", "")
            if event and leg.get("market_ticker"):
                components[event.split("-", 1)[0]].add(leg["market_ticker"])
    options = {}
    for name in set(series_rows) | set(components):
        record = series.get(name) or {}
        options[name] = list(dict.fromkeys(url for k in ("contract_terms_url", "contract_url")
                                           if linked(url := record.get(k))))
    allowed = {url for urls in options.values() for url in urls}
    docs = {r["url"]: r for r in lines(OUT / "terms-docs.jsonl")}
    index = []
    clause_rows = []
    by_doc = {}
    component_index = []
    for name in sorted(options, key=lambda s: (-len(series_rows.get(s, [])), s)):
        retained = series_rows.get(name, [])
        row = {"series_ticker": name, "markets": len(retained), "linked_pdfs": options[name],
               "series_metadata_url": source["url"], "series_metadata_at": source["at"]}
        for url in options[name]:
            doc = get_document(url, docs, allowed, pdftotext)
            row.update(doc)
            if doc.get("text_path"):
                row.pop("error", None)
                if url not in by_doc:
                    by_doc[url] = find_clauses((OUT / doc["text_path"]).read_text(encoding="utf-8"))
                for category, excerpts in by_doc[url].items():
                    if not excerpts or not retained:
                        continue
                    omitted = []
                    for market in retained:
                        summary = " ".join((market.get(k) or "") for k in ("rules_primary","rules_secondary","early_close_condition"))
                        if not PATTERNS[category].search(summary):
                            omitted.append(market["ticker"])
                    clause_rows.append(dict(series_ticker=name, url=url, fetched_at=doc["fetched_at"],
                                            category=category, api_text_without_pattern=omitted, excerpts=excerpts))
                break
        if not options[name]:
            row["error"] = "No linked PDF found in series record"
        if retained:
            index.append(row)
            write_rows(OUT / "terms-index.jsonl", index)
        if name in components:
            component_index.append(dict(row, leg_tickers=sorted(components[name])))
    write_rows(OUT / "terms-component-index.jsonl", component_index)
    write_rows(OUT / "terms-clauses.jsonl", clause_rows)
    print(json.dumps({"series": len(index), "markets": len(rows),
                      "retained_distinct_pdfs_extracted": len({r["url"] for r in index if r.get("text_path")}),
                      "component_series": len(component_index),
                      "component_series_extracted": sum("text_path" in r for r in component_index),
                      "including_component_distinct_pdfs_extracted": len(by_doc),
                      "series_extracted": sum("text_path" in r for r in index),
                      "markets_with_extracted_terms": sum(r["markets"] for r in index if r.get("text_path")),
                      "clause_series_counts": dict(Counter(r["category"] for r in clause_rows))}))


if __name__ == "__main__":
    main()
