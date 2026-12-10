"""Check issue times, section identifiers and high-field presence in ZFP/PFM text."""
from datetime import date, datetime, timedelta, timezone
from io import BytesIO
import json
import re
from zipfile import ZipFile

from wf_http import DATA, get


BASE = "https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py"
DATES = [date(2026, 9, 1) + timedelta(days=11*i) for i in range(10)]
# Names actually printed in PFM segments. Miami is a city point near KMIA.
SITES = {
    "KLAX": ("LOX", "CAZ366", "Los Angeles Airport CA"),
    "KDEN": ("BOU", "COZ040", "Denver Int'l Airport-Denver CO"),
    "KMDW": ("LOT", "ILZ104", "Chicago Midway Airport-Cook IL"),
    "KMIA": ("MFL", "FLZ074", "Miami-Miami Dade FL"),
    "KNYC": ("OKX", "NYZ072", "Central Park-New York NY"),
}


def has_zone(section, zone):
    """UGC headers can compress a range or continue a list over multiple lines."""
    header = re.search(r"(?m)^([A-Z]{2}Z[0-9A-Z>\-]+(?:\n[0-9A-Z>\-]+)*)", section)
    if not header:
        return False
    prefix = None
    for token in header[1].replace("\n", "").split("-"):
        match = re.fullmatch(r"([A-Z]{2}Z)?(\d{3})(?:>(\d{3}))?", token)
        if not match:
            continue
        prefix = match[1] or prefix
        if prefix == zone[:3] and int(match[2]) <= int(zone[3:]) <= int(match[3] or match[2]):
            return True
    return False


def select(section, kind, zone, place):
    if kind == "PFM":
        if place not in section.splitlines():
            return None
        field = re.search(r"(?im)^\s*(Min/Max|Max/Min)\s+[^\n]*\d", section)
        coords = re.search(r"(?m)^\s*(\d+\.\d+[NS])\s+(\d+\.\d+[WE])\s+Elev", section)
        return {"high_field": bool(field), "location": place,
                "lat_lon": " ".join(coords.groups()) if coords else None}
    if has_zone(section, zone):
        return {"high_field": bool(re.search(r"\bhighs?\b", section, re.I)), "zone": zone}
    return None


def main():
    results = []
    for day in DATES:
        midnight = datetime.combine(day, datetime.min.time(), tzinfo=timezone.utc)
        start = midnight - timedelta(days=1)
        end = midnight + timedelta(hours=10)
        params = {
            "pil": ",".join(kind+row[0] for row in SITES.values() for kind in ("PFM", "ZFP")),
            "sdate": start.isoformat(), "edate": end.isoformat(), "fmt": "zip", "limit": 9999,
        }
        res = get(BASE, params)
        res.raise_for_status()
        records = []
        with ZipFile(BytesIO(res.content)) as archive:
            if len(archive.infolist()) >= params["limit"]:
                raise ValueError("Incomplete product list")
            for info in archive.infolist():
                pil, raw_time = info.filename[:-4].split("_")
                issue = datetime.strptime(raw_time, "%Y%m%d%H%M").replace(tzinfo=timezone.utc)
                product = archive.read(info).decode("latin1").replace("\r", "")
                site, (_, zone, place) = next((key, val) for key, val in SITES.items()
                                               if val[0] == pil[3:])
                for section in product.split("$$"):
                    fields = select(section, pil[:3], zone, place)
                    if fields is not None:
                        records.append((site, pil, issue, fields))
                        break
        for cutoff in (midnight, end):
            for station, (office, _, _) in SITES.items():
                for kind in ("ZFP", "PFM"):
                    options = [r for r in records if r[0] == station and r[1] == kind+office
                               and r[2] < cutoff and cutoff-r[2] <= timedelta(hours=24)]
                    choice = max(options, key=lambda row: row[2]) if options else None
                    results.append({"date": day.isoformat(), "cutoff": cutoff.hour, "site": station,
                                    "product": kind+office, "issue": choice[2].isoformat() if choice else None,
                                    "section": choice[3] if choice else None})
        print(day, "completed", flush=True)
    (DATA / "nws_presence.json").write_text(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
