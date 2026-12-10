"""Record MOS field availability. All forecast numbers are discarded in memory."""
import csv
from datetime import date, datetime, timedelta
import io
import json
import time

from wf_http import DATA, get

ENDPOINT = "https://mesonet.agron.iastate.edu/cgi-bin/request/mos.py"
STATIONS = ("KLAX", "KDEN", "KMDW", "KMIA", "KNYC")
EVENTS = [date(2026, 9, 1) + timedelta(days=11 * day) for day in range(10)]
MODELS = {"GFS": "MAV", "NAM": "MET", "MEX": "MEX"}
OUT = DATA / "mos-coverage.json"


def probe(station, model):
    response = get(ENDPOINT, params={
        "station": station, "model": model, "sts": "2026-08-31T12:00Z",
        "ets": "2026-12-09T00:00Z", "format": "csv",
    })
    observation = {"station": station, "model": model, "url": response.url,
                   "status": response.status_code, "retry_after": response.headers.get("Retry-After")}
    if not response.ok:
        return observation
    reader = csv.DictReader(io.StringIO(response.text))
    if not {"runtime", "ftime", "n_x", "station"} <= set(reader.fieldnames or ()):
        observation["csv_header_recognized"] = False
        return observation
    targets = {}
    for day in EVENTS:
        evening = 18 if model == "GFS" else 12
        for label, runtime in (("00", datetime.combine(day - timedelta(days=1), datetime.min.time()).replace(hour=evening)),
                               ("10", datetime.combine(day, datetime.min.time()))):
            # The 00 UTC valid column labels the preceding local day's maximum.
            ftime = datetime.combine(day + timedelta(days=1), datetime.min.time())
            targets[(str(runtime), str(ftime))] = (day.isoformat(), label)
    present = {day.isoformat(): {"00": False, "10": False} for day in EVENTS}
    run_dates = set()
    run_hours = set()
    for row in reader:
        if row["station"] != station:
            raise ValueError("Unexpected station")
        run_dates.add(row["runtime"][:10])
        run_hours.add(row["runtime"][11:13])
        target = targets.get((row["runtime"], row["ftime"]))
        if target and row["n_x"].strip().lower() not in {"", "m", "none", "null", "nan", "999", "-999"}:
            day, label = target
            present[day][label] = True
    observation.update({"fields": reader.fieldnames, "cycle_hours": sorted(run_hours),
                        "last_run_date": max(run_dates, default=None), "coverage": present})
    return observation


if __name__ == "__main__":
    previous = json.loads(OUT.read_text()) if OUT.is_file() else []
    results = {(r["station"], r["model"]): r for r in previous}
    for model in MODELS:
        for station in STATIONS:
            key = (station, model)
            if "coverage" in results.get(key, {}):
                continue
            result = probe(station, model)
            results[key] = result
            OUT.write_text(json.dumps(list(results.values()), indent=2))
            print(model, station, result["status"], "matrix" if "coverage" in result else "unconfirmed", flush=True)
            time.sleep(max(10, int(result.get("retry_after") or 0)))
