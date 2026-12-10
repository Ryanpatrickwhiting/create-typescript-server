"""Shared, unauthenticated GET transport for the weather feasibility probes."""
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
import sqlite3
import time
from urllib.parse import urljoin, urlsplit

import requests


DATA = Path("C:/Users/Ryanp/Projects/research-ideas-data/weather-forecast")
UA = "research-readonly/1.0"
LIMIT = 400
GAP = 1.30


def get(url, params=None, headers=None, timeout=45, *, stream=False, data=DATA, limit=LIMIT):
    session = requests.Session()
    session.trust_env = False  # In particular, never look up credentials in netrc.
    with session:
        for _ in range(6):
            parts = urlsplit(url)
            if parts.scheme not in {"http", "https"} or parts.username or parts.password:
                raise ValueError("Only public HTTP URLs without credentials are allowed")
            host = parts.hostname
            if any(char not in "abcdefghijklmnopqrstuvwxyz0123456789-." for char in host):
                raise ValueError("Unexpected host")
            hdr = dict(headers or {})
            if {key.lower() for key in hdr} - {"range", "accept", "accept-encoding"}:
                raise ValueError("Unsupported header")
            hdr["User-Agent"] = UA
            request = requests.Request("GET", url, params=params, headers=hdr).prepare()
            with closing(sqlite3.connect(data / f"pace-{host}.sqlite", timeout=300)) as pace:
                pace.execute("CREATE TABLE IF NOT EXISTS pace (finished REAL)")
                pace.execute("BEGIN IMMEDIATE")
                prev = pace.execute("SELECT finished FROM pace").fetchone()
                if prev:
                    time.sleep(max(0, prev[0] + GAP - time.time()))
                with closing(sqlite3.connect(data / "requests.sqlite", timeout=300)) as audit:
                    audit.execute("CREATE TABLE IF NOT EXISTS calls (utc TEXT, url TEXT, status TEXT)")
                    audit.execute("BEGIN IMMEDIATE")
                    if audit.execute("SELECT COUNT(*) FROM calls").fetchone()[0] >= limit:
                        raise RuntimeError("HTTP budget exhausted")
                    row = audit.execute("INSERT INTO calls VALUES (?, ?, ?)",
                                        (datetime.now(timezone.utc).isoformat(), request.url, "started"))
                    audit.commit()
                    status = "transport error"
                    try:
                        response = session.send(request, timeout=timeout, allow_redirects=False,
                                                stream=stream)
                        status = str(response.status_code)
                    finally:
                        pace.execute("DELETE FROM pace")
                        pace.execute("INSERT INTO pace VALUES (?)", (time.time(),))
                        pace.commit()
                        audit.execute("UPDATE calls SET status=? WHERE rowid=?", (status, row.lastrowid))
                        audit.commit()
            if not response.is_redirect:
                return response
            url = urljoin(request.url, response.headers["Location"])
            response.close()
            params = None
    raise RuntimeError("Too many redirects")
