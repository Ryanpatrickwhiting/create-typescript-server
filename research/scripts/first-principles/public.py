"""Serial, unauthenticated public GETs. Run one instance at a time. No automatic redirects."""
import datetime as dt
import hashlib
import json
import pathlib
import re
import shutil
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

base = pathlib.Path(r"C:\Users\Ryanp\Projects\research-ideas-data\first-principles")
log = base / "requests.jsonl"
progress = pathlib.Path(__file__).resolve().parents[3] / ".holding/codex-first-principles-progress.log"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def get(name, url):
    base.mkdir(exist_ok=True, parents=True)
    assert re.fullmatch(r"[A-Za-z0-9_.-]+", name) and name[0] != "."
    path = base / name
    parts = urllib.parse.urlsplit(url)
    assert parts.scheme == "https" and not parts.username and not parts.password
    rows = [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []
    if path.exists():
        assert any(r.get("name") == name and r["url"] == url for r in rows)
        print(name, "cached")
        return
    n = 1 + sum("start" in r for r in rows)
    if n > 3000:
        raise SystemExit("request limit")
    previous = [r.get("end",r.get("start")) for r in rows if r["host"] == parts.hostname]
    if previous:
        time.sleep(max(0, previous[-1]+1.5-time.time()))
    free = shutil.disk_usage(base).free
    if free < 10*2**30 or sum(p.stat().st_size for p in base.rglob("*") if p.is_file()) > 260_000_000:
        raise SystemExit("storage limit")
    common = {"id":n,"name":name,"url":url,"host":parts.hostname}
    def record(**data):
        with log.open("a") as f:
            print(json.dumps({**common, **data}), file=f)
    req = urllib.request.Request(url, headers={"User-Agent":"research-readonly/1.0","Accept-Encoding":"identity"})
    record(start=time.time(), free=free)
    result = {}
    try:
        with urllib.request.build_opener(NoRedirect).open(req,timeout=22) as f:
            body = f.read(12_000_001)
            result.update(status=f.status, server=f.headers.get("Date"), bytes=len(body))
            if len(body) <= 12_000_000:
                path.write_bytes(body)
                result["sha256"] = hashlib.sha256(body).hexdigest()
    except urllib.error.HTTPError as e:
        result.update(status=e.code, location=e.headers.get("Location","").split("?")[0])
    except Exception as e:
        result["error"]=str(e)
    result["utc"]=dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    record(end=time.time(), **result)
    print(n, name, result, flush=True)
    with progress.open("a") as f:
        print(time.strftime("%H:%M:%S"), "public GET",name,result.get("status","error"),"HTTP",n,file=f)


if __name__ == "__main__":
    for pair in sys.argv[1:]:
        get(*pair.split("=",1))
