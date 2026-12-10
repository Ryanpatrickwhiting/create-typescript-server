"""Read station and cycle metadata and discard the NBM forecast field values."""

from datetime import datetime, time, timedelta
from io import BytesIO
import re
from zipfile import ZipFile

from blend import DATES, STATIONS, write
from wf_http import get


PRODUCTS = ('NBH', 'NBS', 'NBE', 'NBX', 'NBP')
CYCLES = {'NBH': (18, 6), 'NBS': (18, 6), 'NBE': (12, 0),
          'NBX': (12, 0), 'NBP': (19, 7)}
HEADER = re.compile(r'^[ \t]*(\w{4})[ \t]+NBM(?:[ \t]+V[\d.]+)?[ \t]+'
                    r'(NB.) GUIDANCE[ \t]+(\d+/\d+/\d+)[ \t]+(\d{4}) UTC', re.M)
ARCHIVE = 'https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py'


def has_percentiles(text, lead):
    # NBP columns after the 5-character label are 4 characters wide.
    # IEM cards are left-aligned. If an archive preserves a leading pad on
    # every row, remove it from all rows without touching column spacing.
    rows = {}
    for line in text.splitlines():
        line = line.lstrip(' ')
        rows[line[:5].strip()] = line[5:].replace('|', ' ')
    fhr = rows.get('FHR', '')
    for start in range(0, len(fhr), 4):
        if fhr[start:start + 4].strip() != str(lead):
            continue
        return all(re.fullmatch(r'-?\d+', field) and field != '-99'
                   for label in ['TXNP1', 'TXNP2', 'TXNP5', 'TXNP7', 'TXNP9']
                   for field in [rows.get(label, '')[start:start + 4].strip()])
    return False


def sample(day):
    midnight = datetime.combine(day, time())
    target = midnight + timedelta(days=1)
    previous = midnight - timedelta(days=1)
    params = {'pil': ','.join(model + station[1:] for model in PRODUCTS for station in STATIONS),
              'center': 'KWNO', 'sdate': previous.strftime('%Y-%m-%dT12:00Z'),
              'edate': midnight.strftime('%Y-%m-%dT10:00Z'), 'fmt': 'zip', 'limit': 9999}
    response = get(ARCHIVE, params=params, timeout=120)
    response.raise_for_status()
    records = {}
    seen = {product: set() for product in PRODUCTS}
    with ZipFile(BytesIO(response.content)) as archive:
        if len(archive.infolist()) >= params['limit']:
            raise ValueError('Response reached its product limit')
        for item in archive.infolist():
            text = archive.read(item).decode('ascii', errors='replace')
            match = HEADER.search(text)
            if not match:
                raise ValueError('Unrecognized card header in ' + item.filename)
            station, model, daystamp, hourstamp = match.groups()
            if station not in STATIONS or model not in PRODUCTS:
                continue
            cycle = datetime.strptime(daystamp + hourstamp, '%m/%d/%Y%H%M')
            seen[model].add(cycle.hour)
            lead = (target - cycle) // timedelta(hours=1)
            if model == 'NBP':
                present = bool(has_percentiles(text, lead))
            else:
                label = {'NBH': 'TMP', 'NBE': 'TXN', 'NBS': 'TXN', 'NBX': 'TXN'}[model]
                present = any(line.split() and line.split()[0] == label for line in text.splitlines())
            records[(station, model, cycle)] = present
    results = {}
    for model, (evening, morning) in CYCLES.items():
        results[model] = {}
        for station in STATIONS:
            results[model][station] = []
            for cycle in (previous.replace(hour=evening), midnight.replace(hour=morning)):
                record = records.get((station, model, cycle))
                results[model][station].append({'card': record is not None, 'field': bool(record)})
    return {'url': response.url, 'hours_in_requested_window': {k: sorted(v) for k, v in seen.items()},
            'samples': results}


if __name__ == '__main__':
    evidence = {}
    for day in DATES:
        evidence[str(day)] = sample(day)
        write('text', evidence)
        print(day, 'metadata extracted', flush=True)
