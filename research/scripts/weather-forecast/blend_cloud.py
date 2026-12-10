"""Check public NBP or NBS station headers, target columns and archive timestamps."""
import argparse
from datetime import date, datetime, time, timedelta, timezone
from email.utils import parsedate_to_datetime
import json
import re

from wf_http import DATA, get

BASE = "https://noaa-nbm-grib2-pds.s3.amazonaws.com"
SAMPLE = [date(2026, 9, 1) + timedelta(days=11 * i) for i in range(10)]
STATIONS = set("KAUS KMDW KDEN KLAX KMIA KNYC KPHL KATL KBOS KDFW KDCA KEWR KHOU KLAS KMSP KMSY KOKC KPHX KSAN KSAT KSDF KSEA KSFO KTTN".split())
HEADER = re.compile(rb"^ ([A-Z0-9]+) +NBM +(.*?)\b(NBP|NBS) GUIDANCE +([0-9/]+) +(\d{4}) UTC", re.M)
FIELDS = {"p": [b"TXNP1", b"TXNP2", b"TXNP5", b"TXNP7", b"TXNP9"], "s": [b"TXN", b"XND"]}


def has_target(card, lead, product):
    rows = {line.lstrip().partition(b" ")[0]: line for line in card.splitlines()[1:]}
    column = next((m.end() for m in re.finditer(rb"\d+", rows.get(b"FHR", b""))
                   if int(m[0]) == lead), None)
    if column is None:
        return False
    for field in FIELDS[product]:
        cell = rows.get(field, b"")[column-3:column].strip(b" |")
        if not re.fullmatch(rb"-?\d+", cell) or cell in {b"999", b"-99"}:
            return False
    return True


def probe(day, hour, product):
    issue_day = day - timedelta(days=int(hour >= 12))
    issue = datetime.combine(issue_day, time(hour), timezone.utc)
    decision = datetime.combine(day, time(0 if hour >= 12 else 10), timezone.utc)
    valid = datetime.combine(day + timedelta(days=1), time(), timezone.utc)
    url = f"{BASE}/blend.{issue:%Y%m%d}/{hour:02}/text/blend_nb{product}tx.t{hour:02}z"
    resp = get(url)
    result = {"date": str(day), "issue": issue.isoformat(), "decision": decision.isoformat(),
              "url": url, "status": resp.status_code}
    if not resp.ok:
        return result
    published = parsedate_to_datetime(resp.headers["Last-Modified"])
    result.update(public_object_stamp=published.isoformat(), by_decision=published < decision,
                  lag_seconds=int((published - issue).total_seconds()), stations={})
    cards = list(HEADER.finditer(resp.content))
    if not cards:
        raise ValueError(f"Missing headers at {url}")
    for n, header in enumerate(cards):
        station = header[1].decode()
        if station not in STATIONS:
            continue
        stamp = datetime.strptime((header[4]+b" "+header[5]).decode(), "%m/%d/%Y %H%M")
        if stamp != issue.replace(tzinfo=None) or header[3].decode() != "NB"+product.upper():
            raise ValueError(f"Wrong issue header at {url}")
        card = resp.content[header.start():cards[n+1].start() if n+1 < len(cards) else None]
        result["stations"][station] = has_target(card, int((valid-issue).total_seconds() // 3600), product)
    result["header_version"] = cards[0][2].strip().decode()
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("product", choices=["p", "s"], default="p", nargs="?")
    product = parser.parse_args().product
    path = DATA / f"blend_cloud_{product}.json"
    records = json.loads(path.read_text()) if path.exists() else []
    for day in SAMPLE:
        for hour in ((19, 7) if product == "p" else (18, 6)):
            if any(r["date"] == str(day) and datetime.fromisoformat(r["issue"]).hour == hour for r in records):
                continue
            rec = probe(day, hour, product)
            records.append(rec)
            path.write_text(json.dumps(records, indent=2))
            print(day, hour, rec["status"], sum(rec.get("stations", {}).values()), rec.get("by_decision"), flush=True)
