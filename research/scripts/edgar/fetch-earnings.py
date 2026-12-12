"""Fetch the written earnings releases behind Kalshi's earnings-call word contracts from SEC EDGAR.

For each dated call in the round-4 list of KXEARNINGSMENTION events, find the issuer's filings made on
the call date or the day before that carry a press release (8-K with item 2.02, or 6-K for foreign
issuers), read the time EDGAR accepted each filing, and save the text of its EX-99 exhibits. The
acceptance time is the latest moment the text became public: a wire release can precede it, so a
decision clock built on it is late, never early.

The SEC asks automated readers to name a contact in the User-Agent. The owner approved sending theirs
on 2026-12-12. It is read from the environment variable SEC_CONTACT_EMAIL, which the owner sets; it is
sent only to www.sec.gov and data.sec.gov, and is never printed, logged or written to a file. Without
the variable the script makes no request.

Usage (from research/):
  python -I scripts/edgar/fetch-earnings.py <edge-search data dir> --plan          # no network
  python -I scripts/edgar/fetch-earnings.py <edge-search data dir> [--limit N] [--only SYM,SYM]

Reads   <dir>/R4-calls.ndjson            [series, event ticker, subtitle] from round 4
Writes  <dir>/inputs/edgar/filings.ndjson one row per call (with every candidate filing found)
        <dir>/inputs/edgar/text/<event>/<accession>-<exhibit>.txt.gz
        <dir>/inputs/edgar/http.jsonl     every request: url, start, status, bytes (no headers)
        <dir>/inputs/edgar/unmatched.json symbols with no SEC registrant
Resumes: calls already in filings.ndjson are skipped.
"""
import gzip
import hashlib
import html
import io
import json
import os
import re
import shutil
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path

HOSTS = ("www.sec.gov", "data.sec.gov")
PACE = 0.35            # seconds between requests; the SEC's limit is ten a second
MAX_REQUESTS = 4000
MIN_FREE = 6 * 2 ** 30  # stop below 6 GiB free
MAX_DOC = 3_000_000     # skip exhibits larger than this
ALIAS = {"ADOBE": "ADBE", "ALIBABA": "BABA", "COINBASE": "COIN", "DOCUSIGN": "DOCU",
         "DOLLARGENERAL": "DG", "LUCID": "LCID", "TSMC": "TSM"}
MONTHS = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}

args = sys.argv[1:]
if not args:
    raise SystemExit(__doc__)
D = Path(args[0])
OUT = D / "inputs" / "edgar"
plan_only = "--plan" in args
limit = int(args[args.index("--limit") + 1]) if "--limit" in args else None
only = set(args[args.index("--only") + 1].split(",")) if "--only" in args else None


def call_date(subtitle):
    m = re.search(r"([A-Z][a-z]{2})[a-z]* (\d{1,2}), (\d{4})", subtitle or "")
    if not m or m.group(1) not in MONTHS:
        return None
    return date(int(m.group(3)), MONTHS[m.group(1)], int(m.group(2)))


calls = []
for line in (D / "R4-calls.ndjson").read_text(encoding="utf-8").splitlines():
    if not line.strip():
        continue
    series, event, subtitle = json.loads(line)
    if not series.startswith("KXEARNINGSMENTION"):
        continue
    d = call_date(subtitle)
    sym = series[len("KXEARNINGSMENTION"):]
    if d and d < datetime.now(timezone.utc).date() and (only is None or sym in only):
        calls.append({"series": series, "event": event, "subtitle": subtitle, "sym": sym, "callDate": d.isoformat()})
calls.sort(key=lambda c: (c["sym"], c["callDate"]))
print(f"dated calls {len(calls)} across {len({c['sym'] for c in calls})} symbols, {min(c['callDate'] for c in calls)} to {max(c['callDate'] for c in calls)}")
if plan_only:
    raise SystemExit(0)

CONTACT = os.environ.get("SEC_CONTACT_EMAIL", "").strip()
if not CONTACT and sys.platform == "win32":
    # A user variable set after this shell started is not in os.environ yet; read it where Windows keeps it.
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as k:
            CONTACT = str(winreg.QueryValueEx(k, "SEC_CONTACT_EMAIL")[0]).strip()
    except OSError:
        CONTACT = ""
if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", CONTACT):
    raise SystemExit("SEC_CONTACT_EMAIL is not set (the owner sets it); no request made")
UA = "research-readonly/1.0 " + CONTACT

OUT.mkdir(parents=True, exist_ok=True)
(OUT / "text").mkdir(exist_ok=True)
LOG = OUT / "http.jsonl"
made = sum(1 for _ in LOG.open(encoding="utf-8")) if LOG.exists() else 0
last = 0.0


def get(url):
    """One paced request to an SEC host. Returns bytes, or None on 403/404. Never logs headers."""
    global made, last
    host = url.split("/")[2]
    if not url.startswith("https://") or host not in HOSTS:
        raise SystemExit("refusing a non-SEC URL: " + url)
    if made >= MAX_REQUESTS:
        raise SystemExit("request cap reached")
    if shutil.disk_usage(str(D)).free < MIN_FREE:
        raise SystemExit("free disk below the stop level")
    wait = PACE - (time.time() - last)
    if wait > 0:
        time.sleep(wait)
    last = time.time()
    made += 1
    rec = {"id": made, "url": url, "start": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "gzip", "Host": host})
    body = None
    try:
        with urllib.request.urlopen(req, timeout=40) as r:
            raw = r.read()
            body = gzip.decompress(raw) if r.headers.get("Content-Encoding") == "gzip" else raw
            rec.update(status=r.status, bytes=len(body))
    except urllib.error.HTTPError as e:
        rec.update(status=e.code, bytes=0)
        if e.code == 429:
            with LOG.open("a", encoding="utf-8") as f:
                f.write(json.dumps(rec) + "\n")
            raise SystemExit("HTTP 429 from the SEC: stopping, do not retry for ten minutes")
    except Exception as e:  # timeout, connection reset
        rec.update(status=0, bytes=0, error=type(e).__name__)
    with LOG.open("a", encoding="utf-8") as f:
        f.write(json.dumps(rec) + "\n")
    return body


class Text(HTMLParser):
    BLOCK = {"p", "div", "br", "tr", "li", "table", "h1", "h2", "h3", "h4", "h5", "h6", "title"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.skip = [], 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.skip += 1
        elif tag in self.BLOCK:
            self.out.append("\n")
        elif tag == "td" or tag == "th":
            self.out.append(" ")

    def handle_endtag(self, tag):
        if tag in ("script", "style") and self.skip:
            self.skip -= 1
        elif tag in self.BLOCK:
            self.out.append("\n")

    def handle_data(self, data):
        if not self.skip:
            self.out.append(data)


def to_text(raw, name):
    s = raw.decode("utf-8", errors="replace")
    if name.lower().endswith((".htm", ".html")):
        p = Text()
        p.feed(s)
        s = "".join(p.out)
    s = s.replace("\xa0", " ")
    s = re.sub(r"[ \t\r\f\v]+", " ", s)
    s = re.sub(r" ?\n ?", "\n", s)
    return re.sub(r"\n{3,}", "\n\n", s).strip()


def eastern_epoch(stamp):
    """'YYYY-MM-DD HH:MM:SS' New York wall time -> Unix seconds (US daylight rule since 2007)."""
    t = datetime.strptime(stamp, "%Y-%m-%d %H:%M:%S")
    mar = date(t.year, 3, 8) + timedelta(days=(6 - date(t.year, 3, 8).weekday()) % 7)   # second Sunday
    nov = date(t.year, 11, 1) + timedelta(days=(6 - date(t.year, 11, 1).weekday()) % 7)  # first Sunday
    dst = datetime(mar.year, mar.month, mar.day, 2) <= t < datetime(nov.year, nov.month, nov.day, 2)
    return int(t.replace(tzinfo=timezone.utc).timestamp()) + (4 if dst else 5) * 3600


def rows_of(block):
    n = len(block.get("accessionNumber", []))
    keys = ("accessionNumber", "filingDate", "acceptanceDateTime", "form", "items", "primaryDocument")
    return [{k: block[k][i] if k in block and i < len(block[k]) else "" for k in keys} for i in range(n)]


# ---- symbol -> registrant
raw = get("https://www.sec.gov/files/company_tickers.json")
if raw is None:
    raise SystemExit("could not read the SEC ticker list")
tick = {v["ticker"].upper(): (int(v["cik_str"]), v["title"]) for v in json.loads(raw).values()}
unmatched = sorted({c["sym"] for c in calls if ALIAS.get(c["sym"], c["sym"]) not in tick})
(OUT / "unmatched.json").write_text(json.dumps({"symbols": unmatched}, indent=1), encoding="utf-8")
print(f"symbols with no SEC registrant under that ticker: {len(unmatched)}  {' '.join(unmatched)}")

done = set()
FIL = OUT / "filings.ndjson"
if FIL.exists():
    done = {json.loads(s)["event"] for s in FIL.read_text(encoding="utf-8").splitlines() if s.strip()}

todo = [c for c in calls if c["event"] not in done and ALIAS.get(c["sym"], c["sym"]) in tick]
if limit:
    todo = todo[:limit]
print(f"calls to fetch now {len(todo)} (already saved {len(done)})")

cache = {}


def filings_for(cik, days):
    """All filings of the registrant whose filing date is in `days`, from the recent block and older chunks."""
    if cik not in cache:
        raw = get(f"https://data.sec.gov/submissions/CIK{cik:010d}.json")
        cache[cik] = json.loads(raw) if raw else None
    sub = cache[cik]
    if not sub:
        return None, []
    rows = rows_of(sub["filings"]["recent"])
    oldest = min((r["filingDate"] for r in rows), default="9999")
    if min(days) < oldest:
        for ch in sub["filings"].get("files", []):
            if ch.get("filingFrom", "") <= max(days) and ch.get("filingTo", "9999") >= min(days):
                key = (cik, ch["name"])
                if key not in cache:
                    raw = get("https://data.sec.gov/submissions/" + ch["name"])
                    cache[key] = rows_of(json.loads(raw)) if raw else []
                rows = rows + cache[key]
    return sub.get("name", ""), [r for r in rows if r["filingDate"] in days]


saved = found = 0
for c in todo:
    cik, title = tick[ALIAS.get(c["sym"], c["sym"])]
    d = date.fromisoformat(c["callDate"])
    days = {d.isoformat(), (d - timedelta(days=1)).isoformat()}
    name, rows = filings_for(cik, days)
    if name is None:
        print("no submissions file for", c["sym"])
        continue
    cands = [r for r in rows if (r["form"] == "8-K" and "2.02" in r["items"]) or r["form"] == "6-K"]
    cands.sort(key=lambda r: r["acceptanceDateTime"])
    out = {**c, "cik": cik, "registrant": name or title, "filings": []}
    for r in cands[:4]:
        acc = r["accessionNumber"]
        base = f"https://www.sec.gov/Archives/edgar/data/{cik}/{acc.replace('-', '')}/"
        page = get(base + acc + "-index.htm")
        if page is None:
            continue
        page = page.decode("utf-8", errors="replace")
        m = re.search(r"Accepted</div>\s*<div class=\"info\">([\d\- :]+)</div>", page)
        accepted = m.group(1).strip() if m else ""
        exhibits = []
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", page, flags=re.S | re.I):
            tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, flags=re.S | re.I)
            if len(tds) < 5:
                continue
            kind = re.sub(r"<[^>]+>", "", tds[3]).strip()
            href = re.search(r'href="([^"]+)"', tds[2])
            if not href or not kind.upper().startswith("EX-99"):
                continue
            link = href.group(1).replace("/ix?doc=", "")
            fname = link.rsplit("/", 1)[-1]
            if not fname.lower().endswith((".htm", ".html", ".txt")):
                continue
            body = get("https://www.sec.gov" + link)
            if body is None or len(body) > MAX_DOC:
                exhibits.append({"type": kind, "name": fname, "url": "https://www.sec.gov" + link, "bytes": len(body or b""), "text": None})
                continue
            text = to_text(body, fname)
            rel = f"text/{c['event']}/{acc}-{fname}.txt.gz"
            (OUT / rel).parent.mkdir(parents=True, exist_ok=True)
            with gzip.open(OUT / rel, "wt", encoding="utf-8") as f:
                f.write(text)
            exhibits.append({"type": kind, "name": fname, "url": "https://www.sec.gov" + link, "bytes": len(body),
                             "sha256": hashlib.sha256(body).hexdigest(), "chars": len(text), "text": rel})
        out["filings"].append({"form": r["form"], "items": r["items"], "accession": acc, "filingDate": r["filingDate"],
                               "acceptedEastern": accepted, "acceptedEpoch": eastern_epoch(accepted) if accepted else None,
                               "acceptedApi": r["acceptanceDateTime"], "exhibits": exhibits})
    with FIL.open("a", encoding="utf-8") as f:
        f.write(json.dumps(out) + "\n")
    saved += 1
    found += bool(out["filings"])
    if saved % 25 == 0:
        print(f"{saved}/{len(todo)} calls, {found} with a filing, requests {made}", flush=True)

print(f"done: {saved} calls saved this run, {found} with at least one candidate filing, requests so far {made}")
