"""Check the Test W forecast extraction against printed calendar columns, and the HTTP ledger."""
from collections import Counter, defaultdict
from contextlib import closing
from datetime import date, datetime, time, timedelta, timezone
import gzip
import json
import re
import sqlite3
from urllib.parse import urlsplit

from w_transport import DATA


def check_cards():
    """Select by printed weekday/date and UTC, independent of the collector's FHR slicing."""
    rows = [json.loads(line) for line in (DATA / "cards.jsonl").read_bytes().splitlines()]
    by_run = defaultdict(dict)
    coverage = Counter()
    lags = defaultdict(list)
    for row in rows:
        batch = by_run[(row["date"], row["cycle"])]
        if row["station"] in batch:
            raise ValueError("Duplicate station in a cycle")
        batch[row["station"]] = row
        coverage[f"{row['cycle']}_{row['status']}"] += 1
    if len(by_run) != 200 or len(rows) != 4800:
        raise ValueError("Incomplete card manifest")

    for (day, cycle), batch in sorted(by_run.items()):
        event = date.fromisoformat(day)
        issued = datetime.combine(event - timedelta(days=cycle == "19"), time(int(cycle)), timezone.utc)
        cutoff = datetime.combine(event, time(10 if cycle == "07" else 0), timezone.utc)
        target = (event + timedelta(days=1)).strftime("%a %d").upper()
        with gzip.open(DATA / "noaa" / f"{issued:%Y%m%d-%H}.json.gz") as source:
            raw = json.load(source)
        if "last_modified" in raw and raw["last_modified"]:
            stamp = datetime.fromisoformat(raw["last_modified"])
            lags[cycle].append((stamp - issued).total_seconds() / 60)
        if len(batch) != 24 or raw["cards"].keys() - batch.keys():
            raise ValueError(f"Unexpected stations for {issued}")
        for station, row in batch.items():
            if (row["url"], row["last_modified"]) != (raw["url"], raw["last_modified"]):
                raise ValueError(f"Object metadata differs at {issued} {station}")
            card = raw["cards"].get(station)
            if card is None:
                if row["status"] != "missing":
                    raise ValueError(f"Absent card used at {issued} {station}")
                continue
            lines = card.splitlines()
            header = re.search(r"(\S+)\s+(\d{4}) UTC$", lines[0].strip())
            printed = datetime.strptime(" ".join(header.groups()), "%m/%d/%Y %H%M").replace(tzinfo=timezone.utc)
            if printed.isoformat() != row["run"] or lines[0].split()[0] != station:
                raise ValueError(f"Card identity differs at {issued} {station}")
            groups = [label.strip() for label in lines[1].split("|")]
            values = [None, None, None]
            if printed == issued and target in groups:
                day_col = groups.index(target)
                fields = {line[:6].strip(): line[7:].split("|") for line in lines[2:]}
                times = fields["UTC"][day_col].split()
                for i, field in enumerate(("TXNP1", "TXNP5", "TXNP9")):
                    if field in fields and "00" in times:
                        group = fields[field][day_col]
                        # Columns are three characters wide, with one separating space.
                        pos = times.index("00") * 4
                        value = group[pos:pos + 3].strip()
                        if value and value not in ("999", "-99"):
                            values[i] = int(value)
            actual = [row["p10"], row["p50"], row["p90"]]
            if values != actual:
                raise ValueError(f"Printed {target} 00Z values {values} differ from {actual}: {issued} {station}")
            eligible = None not in values and raw["last_modified"] is not None
            status = ("ok" if stamp < cutoff else "late") if eligible else "missing"
            if row["status"] != status:
                raise ValueError(f"Wrong forecast eligibility at {issued} {station}")
    return {"coverage": dict(coverage), "min_max_object_minutes_after_run": {
        cycle: [min(arr), max(arr)] for cycle, arr in lags.items()}}


def check_requests():
    counts = defaultdict(Counter)
    last = {}
    gaps = {}
    with closing(sqlite3.connect((DATA / "requests.sqlite").as_uri() + "?mode=ro", uri=True)) as audit:
        for stamp, url, status in audit.execute("SELECT utc, url, status FROM calls ORDER BY rowid"):
            host = urlsplit(url).hostname
            when = datetime.fromisoformat(stamp)
            counts[host][status] += 1
            if host in last:
                delta = (when - last[host]).total_seconds()
                gaps[host] = min(gaps.get(host, delta), delta)
            last[host] = when
    total = sum(c.total() for c in counts.values())
    if not gaps or min(gaps.values()) < 1.3 or total > 12000:
        raise ValueError(f"HTTP budget or spacing violation: {total}, {gaps}")
    return {"total": total, "host_status": dict(counts), "min_gap_seconds": gaps}


if __name__ == "__main__":
    print(json.dumps({"forecasts": check_cards(), "requests": check_requests()}, indent=2))
