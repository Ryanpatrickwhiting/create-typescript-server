"""Public, restartable survey requests. One shared request journal and host lock."""
import argparse
import contextlib
from datetime import datetime, timezone
import gzip
import hashlib
import json
import msvcrt
from pathlib import Path
import re
import shutil
import time
import urllib.error
import urllib.parse
import urllib.request


ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT.parent / "research-ideas-data" / "rule-reading"
PROGRESS = ROOT / ".holding" / "rule-reading-progress.log"
BASE = "https://api.elections.kalshi.com/trade-api/v2"
LOG = OUT / "requests.jsonl"
FREE = 10 * 1024**3


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def journal(row):
    with LOG.open("a", encoding="utf-8") as stream:
        stream.write(json.dumps(row, separators=(",", ":")) + "\n")


def progress(message):
    with PROGRESS.open("a", encoding="utf-8") as stream:
        stream.write(datetime.now().strftime("%H:%M:%S ") + message + "\n")


def check_space():
    while shutil.disk_usage(OUT).free < FREE + 80 * 1024**2:
        # Other processes also use C:. Resume the same cursor when headroom returns.
        time.sleep(10)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


@contextlib.contextmanager
def serialized():
    with (OUT / "client.lock").open("a+b") as lock:
        if lock.tell() == 0:
            lock.write(b"0")
            lock.flush()
        while True:
            lock.seek(0)
            try:
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
                break
            except OSError:
                time.sleep(0.2)
        try:
            yield
        finally:
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)


def cache_key(url, snapshot=""):
    identity = url + ("\0" + snapshot if snapshot else "")
    return hashlib.sha256(identity.encode()).hexdigest()[:24]


def fetch(url, pdf_links=(), compact=None, snapshot=""):
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != "https" or parsed.username or parsed.password:
        raise ValueError("Public HTTPS required")
    if not re.fullmatch(re.escape(BASE) + r"/(?:events|markets|historical/markets|series|multivariate_event_collections)(?:/[\w.-]+){0,2}(?:\?[^#]*)?", url) and url not in pdf_links:
        raise ValueError("Source outside survey limits")
    # A new named snapshot requests the same URL again and preserves both responses.
    key = cache_key(url, snapshot)
    path = OUT / "responses" / (key + ".gz")
    meta = OUT / "responses" / (key + ".json")
    path.parent.mkdir(parents=True, exist_ok=True)
    with serialized():
        if meta.exists():
            with gzip.open(path, "rb") as f:
                return f.read(), json.loads(meta.read_text())
        for attempt in range(3):
            check_space()
            history = [json.loads(x) for x in LOG.read_text().splitlines()] if LOG.exists() else []
            starts = [x for x in history if x["action"] == "request"]
            if len(starts) >= 4000:
                raise RuntimeError("4000-request limit reached")
            last = next((x for x in reversed(history) if x["host"] == parsed.hostname), None)
            if last:
                age = time.time() - datetime.fromisoformat(last["at"]).timestamp()
                time.sleep(max(0, 1.4 - age))
            row = {"id": len(starts) + 1, "url": url, "host": parsed.hostname}
            if snapshot:
                row["snapshot"] = snapshot
            journal(dict(row, action="request", at=now()))
            req = urllib.request.Request(url, headers={"User-Agent": "research-readonly/1.0", "Accept-Encoding": "gzip"})
            try:
                with urllib.request.build_opener(NoRedirect()).open(req, timeout=75) as resp:
                    body = resp.read()
                    if resp.headers.get("Content-Encoding") == "gzip":
                        body = gzip.decompress(body)
                    result = dict(row, action="response", at=now(), code=resp.status,
                                  date_header=resp.headers.get("Date"), bytes=len(body))
                journal(result)
                if url in pdf_links and not body.startswith(b"%PDF-"):
                    raise ValueError("Linked response is not a PDF")
                if compact:
                    body = compact(body)
                with gzip.open(path, "wb", compresslevel=3) as f:
                    f.write(body)
                meta.write_text(json.dumps(result), encoding="utf-8")
                return body, result
            except (urllib.error.URLError, TimeoutError, ConnectionError) as exc:
                code = getattr(exc, "code", None)
                journal(dict(row, action="error", code=code, at=now(), detail=str(exc)))
                if code in (401, 403) or code and code != 429 and code < 500 or attempt == 2:
                    raise
                time.sleep(4 * (attempt + 1))


def api(endpoint, params=None, compact=None, snapshot=""):
    query = "?" + urllib.parse.urlencode(params) if params else ""
    body, source = fetch(BASE + "/" + endpoint + query, compact=compact, snapshot=snapshot)
    return json.loads(body), source


def pages(endpoint, params, field, compact=None, cursor=""):
    seen = set()
    while True:
        data, source = api(endpoint, dict(params, **({"cursor": cursor} if cursor else {})), compact)
        yield data[field], source
        cursor = data.get("cursor")
        if not cursor:
            return
        if cursor in seen:
            raise RuntimeError("Repeated pagination cursor: " + endpoint)
        seen.add(cursor)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("endpoint")
    p.add_argument("params", nargs="*", help="key=value")
    args = p.parse_args()
    data, source = api(args.endpoint, dict(x.split("=", 1) for x in args.params))
    print(source)
    for k, v in data.items():
        print(k, len(v) if isinstance(v, list) else str(v)[:80])
        if isinstance(v, list) and v:
            print(str(v[0])[:4500])
