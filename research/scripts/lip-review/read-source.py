"""Inspect public source excerpts without caching pages or following uncounted redirects."""
import html
import re
import subprocess
import sys
import time
from urllib.parse import urljoin, urlparse

import requests

pattern = re.compile(sys.argv[1], re.I)
session = requests.Session()
session.trust_env = False
session.headers.update({"User-Agent": "research-readonly/1.0"})
requests_sent = 0
for address in sys.argv[2:]:
    for attempt in range(4):
        host = urlparse(address).hostname or ""
        assert host in {"kalshi.com", "cftc.gov"} or host.endswith((".kalshi.com", ".cftc.gov"))
        assert address.startswith("https://") and requests_sent < 16
        time.sleep(1.25)
        requests_sent += 1
        try:
            response = session.get(address, allow_redirects=False, timeout=18)
        except requests.RequestException as error:
            print(address, type(error).__name__, str(error)[:180])
            break
        print(response.status_code, address)
        if response.status_code == 429:
            time.sleep(6)
            continue
        if response.is_redirect:
            address = urljoin(address, response.headers["Location"])
            continue
        if response.content.startswith(b"%PDF"):
            result = subprocess.run(["pdftotext", "-layout", "-", "-"], input=response.content, capture_output=True, check=True)
            data = result.stdout.decode("utf8", errors="replace")
        else:
            data = html.unescape(response.text)
        data = re.sub(r"\s+", " ", data)
        for i, match in enumerate(pattern.finditer(data)):
            print(ascii(data[max(0,match.start()-100):match.end()+160]))
            if i >= 30:
                break
        break
print("requests", requests_sent)
