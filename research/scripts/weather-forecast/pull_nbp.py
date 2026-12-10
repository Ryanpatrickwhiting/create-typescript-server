"""Stream the 200 declared national NBP objects, retaining settlement stations only."""
from collections import Counter
from datetime import date, datetime, time, timedelta, timezone
from email.utils import parsedate_to_datetime
import gzip
import json
import re
from time import monotonic

from requests import RequestException

from blend_cloud import BASE, HEADER, STATIONS
from w_transport import DATA, check_disk, get, progress


START = date(2026, 9, 1)
END = date(2026, 12, 9)
RAW = DATA / "noaa"
FIELDS = ("TXNP1", "TXNP5", "TXNP9")


def station_cards(response):
    """A line iterator holds only a chunk of national data and the 24 retained cards."""
    cards = {}
    active = None
    for line in response.iter_lines(chunk_size=256 * 1024):
        if b" GUIDANCE " in line:
            active = None
            match = HEADER.match(line)
            if match and match[3] == b"NBP":
                station = match[1].decode("ascii")
                if station in STATIONS:
                    if station in cards:
                        raise ValueError(f"Duplicate {station} card at {response.url}")
                    active = cards[station] = []
        if active is not None:
            active.append(line.decode("ascii"))
    return {station: "\n".join(lines) for station, lines in cards.items()}


def pull(issue):
    url = f"{BASE}/blend.{issue:%Y%m%d}/{issue:%H}/text/blend_nbptx.t{issue:%H}z"
    record = {"url": url, "last_modified": None, "cards": {}}
    for attempt in range(3):
        try:
            with get(url, stream=True, timeout=(20, 60)) as response:
                record["http_status"] = response.status_code
                if response.status_code in (403, 404):
                    return record
                response.raise_for_status()
                stamp = response.headers.get("Last-Modified")
                if stamp is not None:
                    record["last_modified"] = parsedate_to_datetime(stamp).isoformat()
                record["cards"] = station_cards(response)
                return record
        except RequestException as exc:
            progress(f"NOAA {issue.isoformat()} attempt {attempt + 1} failed: {exc}")
            if attempt == 2:
                record["error"] = str(exc)
                return record


def station_row(day, issue, station, record):
    text = record["cards"].get(station)
    row = {"date": day.isoformat(), "station": station, "cycle": issue.strftime("%H"),
           "p10": None, "p50": None, "p90": None, "run": None,
           "last_modified": record["last_modified"], "url": record["url"], "status": "missing"}
    if text is None:
        return row
    lines = text.splitlines()
    match = HEADER.match(lines[0].encode("ascii"))
    run = datetime.strptime((match[4] + b" " + match[5]).decode("ascii"), "%m/%d/%Y %H%M")
    run = run.replace(tzinfo=timezone.utc)
    row["run"] = run.isoformat()
    if run != issue:
        row["reason"] = "wrong printed issue"
        return row
    valid = datetime.combine(day + timedelta(days=1), time(), timezone.utc)
    lead = (valid - run) // timedelta(hours=1)
    rows = {line.lstrip().partition(" ")[0]: line for line in lines[1:]}
    # FHR and all forecast rows are right-aligned to the same four-character columns.
    column = next((m.end() for m in re.finditer(r"\d+", rows.get("FHR", "")) if int(m[0]) == lead), None)
    if column is None:
        row["reason"] = "valid column absent"
        return row
    for dest, field in zip(("p10", "p50", "p90"), FIELDS):
        value = rows.get(field, "")[column-3:column].strip(" |")
        if re.fullmatch(r"-?\d+", value) and value not in {"999", "-99"}:
            row[dest] = int(value)
    if None in (row["p10"], row["p50"], row["p90"], row["last_modified"]):
        row["reason"] = "missing percentile or publication timestamp"
        return row
    decision = datetime.combine(day, time(10 if issue.hour == 7 else 0), timezone.utc)
    row["status"] = "ok" if datetime.fromisoformat(row["last_modified"]) < decision else "late"
    return row


def main():
    check_disk()
    RAW.mkdir(parents=True, exist_ok=True)
    tmp_output = DATA / "cards.jsonl.tmp"
    statuses = Counter()
    last_progress = monotonic()
    completed = 0
    progress("NOAA NBP starting 200 streamed objects")
    with tmp_output.open("w", encoding="utf-8", newline="\n") as out:
        for offset in range((END - START).days + 1):
            day = START + timedelta(days=offset)
            for hour in (7, 19):
                run_day = day if hour == 7 else day - timedelta(days=1)
                issue = datetime.combine(run_day, time(hour), timezone.utc)
                path = RAW / f"{issue:%Y%m%d-%H}.json.gz"
                if path.exists():
                    with gzip.open(path, "rt", encoding="utf-8") as saved:
                        record = json.load(saved)
                else:
                    record = pull(issue)
                    partial = path.with_suffix(".tmp")
                    with gzip.open(partial, "wt", encoding="utf-8") as saved:
                        json.dump(record, saved, separators=(",", ":"))
                    partial.replace(path)
                for station in sorted(STATIONS):
                    row = station_row(day, issue, station, record)
                    out.write(json.dumps(row, separators=(",", ":")) + "\n")
                    statuses[(row["cycle"], row["status"])] += 1
                completed += 1
                if completed % 20 == 0:
                    check_disk()
                if completed == 1 or completed % 20 == 0 or monotonic() - last_progress >= 180:
                    progress(f"NOAA NBP {completed}/200 objects processed, latest {issue.isoformat()}")
                    last_progress = monotonic()
    tmp_output.replace(DATA / "cards.jsonl")
    progress(f"NOAA NBP complete: {dict(statuses)}")


if __name__ == "__main__":
    main()
