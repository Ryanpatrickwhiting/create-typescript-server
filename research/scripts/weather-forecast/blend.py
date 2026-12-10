"""Inspect NBM archive metadata. Store only station/field presence and timestamps."""

import csv
from datetime import date, datetime, time, timedelta
from io import StringIO
from pathlib import Path
from urllib.parse import urlencode
import json

from wf_http import get


OUT = Path(__file__).resolve().parents[4] / 'research-ideas-data' / 'weather-forecast'
DATES = [date.fromisoformat('2026-' + d) for d in
         '09-01 09-12 09-23 10-04 10-15 10-26 11-06 11-17 11-28 12-09'.split()]
STATIONS = 'KLAX KDEN KMDW KMIA KNYC'.split()
IEM = 'https://mesonet.agron.iastate.edu/cgi-bin/request/mos.py'


def decoded(station, model):
    # IEM supports one model and one station over a run-time interval.
    url = IEM + '?' + urlencode(dict(station=station, model=model, year1=2026, month1=8,
                                     day1=31, hour1=0, year2=2026, month2=12, day2=9, hour2=23))
    response = get(url, timeout=140)
    response.raise_for_status()
    reader = csv.DictReader(StringIO(response.text))
    if 'runtime' not in (reader.fieldnames or []):
        raise ValueError('Unexpected CSV response in ' + response.url)
    cycles, valid = set(), set()
    for row in reader:
        if row['station'] != station or row['model'] != model:
            raise ValueError('Mismatched model or station')
        cycle = datetime.fromisoformat(row['runtime'])
        cycles.add(cycle)
        if row.get('txn', '').strip() not in ('', '-99', '-999', 'M', 'null'):
            valid.add((cycle, datetime.fromisoformat(row['ftime'])))
    result = {'url': response.url, 'fields': reader.fieldnames, 'sample': {},
              'issue_hours': sorted({cycle.hour for cycle in cycles})}
    for day in DATES:
        target = datetime.combine(day + timedelta(days=1), time(0))
        for label, shift, hour in [('previous_18', -1, 18), ('previous_12', -1, 12),
                                   ('same_00', 0, 0), ('same_06', 0, 6)]:
            cycle = datetime.combine(day + timedelta(days=shift), time(hour))
            result['sample'].setdefault(day.isoformat(), {})[label] = {
                'cycle': cycle in cycles, 'target_TXN': (cycle, target) in valid}
    return result


def write(name, data):
    (OUT / ('blend-' + name + '.json')).write_text(json.dumps(data, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    evidence = {}
    for model in ['NBS', 'NBE']:
        evidence[model] = {}
        for station in STATIONS:
            evidence[model][station] = decoded(station, model)
            print(model, station, evidence[model][station]['issue_hours'], flush=True)
            write('iem', evidence)
