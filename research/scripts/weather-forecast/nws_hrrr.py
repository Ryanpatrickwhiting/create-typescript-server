"""List HRRR BUFKIT filenames only for ten prior-evening cycles."""
import json
import re
from datetime import date, timedelta
from pathlib import Path

from wf_http import DATA, get


DATES = [date(2026, 9, 1) + timedelta(days=11 * n) for n in range(10)]
SAMPLE = ["KLAX", "KDEN", "KMDW", "KMIA", "KNYC"]


def main():
    rules = Path(__file__).resolve().parents[2] / "src/weather/rules.ts"
    stations = sorted(set(re.findall(r"(K[A-Z]{3}): -[5-8]", rules.read_text())))
    if len(stations) != 24:
        raise ValueError("Recheck the weather-lag standard-time offsets station list")
    rows = []
    for event in DATES:
        run = event - timedelta(days=1)
        url = f"https://mtarchive.geol.iastate.edu/{run:%Y/%m/%d}/bufkit/18/hrrr/"
        response = get(url)
        ids = set(re.findall(r'href="hrrr_(\w+)\.buf"', response.text, re.I))
        ids = {s.upper() for s in ids}
        rows.append({
            "event": event.isoformat(), "run_utc": f"{run}T18:00:00Z",
            "url": url, "status": response.status_code,
            "listed": {s: s in ids for s in stations} if response.ok and ids else None,
        })
    (DATA / "nws_hrrr_files.json").write_text(json.dumps(rows, indent=2))
    for row in rows:
        present = row["listed"]
        print(row["event"], [present[s] for s in SAMPLE] if present else "unverified")


if __name__ == "__main__":
    main()
