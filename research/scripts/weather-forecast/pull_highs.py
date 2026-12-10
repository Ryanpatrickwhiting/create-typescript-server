"""Download IEM's decoded NWS Daily Climate Reports and extract Test W highs."""

from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
import gzip
import json
import re
from zipfile import ZipFile

from w_transport import DATA, check_disk, get, progress


ENDPOINT = "https://mesonet.agron.iastate.edu/json/cli.py"
TEXT_ARCHIVE = "https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py"
FIRST = date(2026, 9, 1)
LAST = date(2026, 12, 9)


def raw_year(station, directory):
    # The documented service takes a year, not a date range.
    path = directory / f"{station}.json.gz"
    if not path.exists():
        with get(ENDPOINT, {"station": station, "year": FIRST.year}) as response:
            response.raise_for_status()
            content = response.content
        payload = json.loads(content)
        if not isinstance(payload["results"], list):
            raise ValueError(f"{station}: expected results array")
        temp = path.with_suffix(".part")
        temp.write_bytes(gzip.compress(content))
        temp.replace(path)
    return json.loads(gzip.decompress(path.read_bytes()))["results"]


def bulletin_index(station_cli):
    path = DATA / "highs-raw-bulletins.zip"
    if not path.exists():
        params = {"pil": ",".join(sorted(station_cli.values())), "sdate": f"{FIRST}T00:00Z",
                  "edate": f"{LAST + timedelta(days=2)}T00:00Z", "fmt": "zip", "limit": 9999}
        with get(TEXT_ARCHIVE, params, timeout=180) as response:
            response.raise_for_status()
            temp = path.with_suffix(".part")
            temp.write_bytes(response.content)
            with ZipFile(temp) as archive:
                if archive.testzip() is not None:
                    raise ValueError("Corrupt CLI archive")
            temp.replace(path)
            (DATA / "highs-raw-bulletins-url.txt").write_text(response.url, encoding="utf-8")
    station_for = {cli: station for station, cli in station_cli.items()}
    by_day = defaultdict(list)
    with ZipFile(path) as archive:
        if len(archive.infolist()) >= 9999:
            raise ValueError("Truncated CLI archive")
        # The ZIP can contain two editions with exactly the same filename.
        for item in archive.infolist():
            cli, archive_stamp = item.filename.removesuffix(".txt").split("_")
            text = archive.read(item).decode("latin1").replace("\r", "").upper()
            label = re.search(r"SUMMARY FOR\s+([A-Z]+)\s+(\d\d?),?\s+(\d{4})", text)
            header = re.search(r"^([A-Z]{4}\d{2}) ([A-Z]{4}) (\d{6})(?: ([A-Z]{3}))? *$", text, re.M)
            field = re.search(r"^\s*MAXIMUM\s+(M+|-?\d+R?)(?=\s)", text, re.M)
            if not (label and header and field):
                raise ValueError(f"Unrecognized CLI text in {item.filename}")
            day = datetime.strptime(" ".join(label.groups()), "%B %d %Y").date()
            if not FIRST <= day <= LAST:
                continue
            high = None if field[1].startswith("M") else int(field[1].removesuffix("R"))
            product = f"{archive_stamp}-{header[2]}-{header[1]}-{cli}"
            if header[4]:
                product += "-" + header[4]
            archive_time = datetime.strptime(archive_stamp, "%Y%m%d%H%M").replace(tzinfo=timezone.utc)
            # WMO's DDHHMM can differ from the archived filename, especially on re-issuance.
            # Resolve the WMO month against the full archive timestamp at month boundaries.
            first_of_month = archive_time.replace(day=1)
            months = [first_of_month - timedelta(days=1), first_of_month, first_of_month + timedelta(days=32)]
            candidates = []
            for month in months:
                try:
                    candidates.append(month.replace(day=int(header[3][:2]), hour=int(header[3][2:4]),
                                                    minute=int(header[3][4:])))
                except ValueError:  # Day 29, 30 or 31 may be invalid in an adjacent month.
                    continue
            issued = min(candidates, key=lambda ts: abs(ts - archive_time))
            partial = re.search(r"AS OF\s+[^\n]*LOCAL TIME", text.split("WEATHER ITEM", 1)[0])
            by_day[station_for[cli], day].append({
                "station": station_for[cli], "date": day.isoformat(), "high": high,
                "product": product, "issued": issued.isoformat(),
                "partial": partial[0].strip() if partial else None,
            })
    return by_day


def write_rows(filename, records):
    staging = DATA / (filename + ".part")
    with staging.open("w", encoding="utf-8", newline="\n") as output:
        for row in sorted(records, key=lambda r: (r["date"], r["station"], r["issued"])):
            output.write(json.dumps(row, separators=(",", ":")) + "\n")
    staging.replace(DATA / filename)


def main():
    check_disk()
    stations = json.loads((DATA.parent / "stations.json").read_bytes())["series"]
    station_cli = {record["icao_in_prior_weather_study"]: record["cli_in_series"]
                   for record in stations.values()}
    if len(station_cli) != 24:
        raise ValueError("Expected 24 distinct stations")
    raw = DATA / "highs-raw"
    raw.mkdir(exist_ok=True)
    help_path = DATA / "highs-cli-help.html.gz"
    if not help_path.exists():
        with get(ENDPOINT + "?help") as response:
            response.raise_for_status()
            help_path.write_bytes(gzip.compress(response.content))
    days = {FIRST + timedelta(days=i) for i in range((LAST - FIRST).days + 1)}
    observations = []
    earlier = []
    numeric_archive = []
    coverage = {}
    source_notes = {"partial": [], "missing_high": [], "same_product_different_observed_high": []}
    timing = {"at_or_after_D_plus_2_00Z": [], "at_or_after_D_plus_2_10Z": []}
    progress("IEM verifying decoded daily highs, full-day status and publication editions")
    raw_text = bulletin_index(station_cli)
    for station, cli in sorted(station_cli.items()):
        found = set()
        seen = set()
        for row in raw_year(station, raw):
            day = date.fromisoformat(row["valid"])
            if day not in days:
                continue
            # Corrected products have a fifth component such as "-CCA".
            if row["station"] != station or row["product"].split("-")[3] != cli:
                raise ValueError(f"Station or CLI mismatch for {station}: {row['product']}")
            if day in seen:
                raise ValueError(f"Duplicate archived daily row: {station} {day}")
            seen.add(day)
            high = row["high"]
            if high in (None, "M"):
                high = None
            elif type(high) is not int:
                raise ValueError(f"Unexpected Fahrenheit high for {station} on {day}: {high!r}")
            versions = raw_text[station, day]
            keyed = [r for r in versions if r["product"] == row["product"]]
            current = max((r for r in keyed if r["high"] == high), key=lambda r: r["issued"])
            if len({r["high"] for r in keyed}) > 1:
                source_notes["same_product_different_observed_high"].append(keyed)
            if high is not None:
                numeric_archive.append(current)
            if high is None or current["partial"]:
                # Explicit partial-day readings or a full-day "MM" do not supply a daily maximum.
                source_notes["missing_high" if high is None else "partial"].append(current)
                if any(r["high"] is not None and not r["partial"] for r in versions):
                    raise ValueError(f"Requires as-of review of earlier full-day high: {station} {day}")
                continue
            observations.append(current)
            issued = datetime.fromisoformat(current["issued"])
            eligible = datetime.combine(day + timedelta(days=2), time.min, tzinfo=timezone.utc)
            if issued >= eligible:
                # Earlier full-day editions can matter only if the current edition was late
                # for the station-day's first possible calibration cutoff.
                previous = {r["issued"]: r for r in versions if not r["partial"] and r["issued"] < current["issued"]}
                for edition in previous.values():
                    same_time = [r for r in versions if not r["partial"] and r["issued"] == edition["issued"]]
                    if edition["high"] is None or len({r["high"] for r in same_time}) != 1:
                        raise ValueError(f"Conflicting or missing historical edition: {station} {day}")
                earlier.extend(previous.values())
            for hour in (0, 10):
                cutoff = datetime.combine(day + timedelta(days=2), time(hour), tzinfo=timezone.utc)
                if issued >= cutoff:
                    timing[f"at_or_after_D_plus_2_{hour:02}Z"].append(observations[-1])
            found.add(day)
        coverage[station] = {
            "cli": cli, "url": f"{ENDPOINT}?station={station}&year={FIRST.year}",
            "observed": len(found), "missing_dates": sorted(d.isoformat() for d in days - found),
        }
    write_rows("highs.jsonl", observations)
    write_rows("highs-earlier.jsonl", earlier)
    write_rows("highs-archive-numeric.jsonl", numeric_archive)
    (DATA / "highs-coverage.json").write_text(json.dumps(coverage, indent=2) + "\n", encoding="utf-8")
    (DATA / "highs-publication.json").write_text(json.dumps(timing, indent=2) + "\n", encoding="utf-8")
    (DATA / "highs-source-audit.json").write_text(json.dumps(source_notes, indent=2) + "\n", encoding="utf-8")
    message = f"IEM CLI complete: {len(observations)}/{len(days) * len(station_cli)} station-day highs"
    progress(message)
    print(message)


if __name__ == "__main__":
    main()
