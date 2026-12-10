"""Refresh the documented Test W market fields, checkpointing public listings per series."""
from collections import Counter
from datetime import date
import gzip
import json
import re

from candle_probe import API, decode_day, midnight
from w_transport import DATA, check_disk, get, progress


FIRST = date(2026, 10, 1)
LAST = date(2026, 12, 9)
RAW = DATA / 'kalshi-market-listings'
FIELDS = ('strike_type', 'floor_strike', 'cap_strike', 'result')


def pages(series, route):
    if route == 'live':
        endpoint = '/events'
        # Markets close the day after the event, including DST and local-zone differences.
        params = dict(series_ticker=series, status='settled', with_nested_markets='true',
                      min_close_ts=midnight(FIRST), limit=200)
    else:
        endpoint = '/historical/markets'
        params = dict(series_ticker=series, limit=1000)
    page = 1
    while True:
        dest = RAW / f'{series}-{route}-{page}.json.gz'
        if not dest.exists():
            with get(API + endpoint, params=params) as response:
                response.raise_for_status()
                payload = response.json()
                url = response.url
            if route == 'live':
                markets = [m for event in payload['events'] for m in event.get('markets') or []]
            else:
                markets = payload['markets']
            dated = [(decode_day(m['event_ticker']), m) for m in markets]
            if any(day is None for day, _ in dated):
                raise ValueError(f'Unknown event date on {url}')
            # The historical listing is returned newest to oldest. Validate complete
            # coverage separately against the earlier ticker index before exporting.
            keep = [m for day, m in dated if FIRST <= day <= LAST]
            cursor = payload.get('cursor')
            if route == 'historical' and any(day < FIRST for day, _ in dated):
                cursor = None
            saved = dict(url=url, next_cursor=cursor, markets=keep)
            tmp = dest.with_suffix('.tmp')
            with gzip.open(tmp, 'wt', encoding='utf-8', compresslevel=6) as stream:
                json.dump(saved, stream, separators=(',', ':'))
            tmp.replace(dest)
        else:
            with gzip.open(dest, 'rt', encoding='utf-8') as stream:
                saved = json.load(stream)
        yield from saved['markets']
        if not saved['next_cursor']:
            return
        params['cursor'] = saved['next_cursor']
        page += 1
        if page > 5:
            raise RuntimeError(f'Unexpected pagination for {series} {route}')


def rules_match(row):
    strike, low, high = (row.get(k) for k in FIELDS[:3])
    if strike == 'less':
        wording = f'less than {high:g}°'
        label = f'{high - 1:g}° or below'
    elif strike == 'greater':
        wording = f'greater than {low:g}°'
        label = f'{low + 1:g}° or above'
    elif strike == 'between':
        wording = f'between {low:g}-{high:g}°'
        label = f'{low:g}° to {high:g}°'
    else:
        return False
    return wording in row['rules_primary'].lower() and label == row.get('yes_sub_title')


def main():
    check_disk()
    RAW.mkdir(parents=True, exist_ok=True)
    stations = json.loads((DATA.parent / 'stations.json').read_bytes())['series']
    all_rows = []
    evidence = {}
    rule_exceptions = []
    overlap = 0
    for series, mapping in sorted(stations.items()):
        checkpoint = DATA.parent / f'candle-index-{series}.json'
        inventory = json.loads(checkpoint.read_bytes())['events']
        expected = {m['ticker'] for event, group in inventory.items()
                    if FIRST <= decode_day(event) <= LAST for m in group}
        found = {}
        for route in ('live', 'historical'):
            for m in pages(series, route):
                ticker = m['ticker']
                if not ticker.startswith(series + '-'):
                    raise ValueError(f'Unexpected series on {ticker}')
                event = m['event_ticker']
                row = dict(date=decode_day(event).isoformat(), station=mapping['icao_in_prior_weather_study'],
                           series=series, ticker=ticker, event_ticker=event,
                           **{field: m.get(field) for field in (*FIELDS, 'settlement_value_dollars')})
                if ticker in found:
                    if row != found[ticker]:
                        raise ValueError(f'Conflicting exchange metadata for {ticker}: {row}, {found[ticker]}')
                    overlap += 1
                    continue
                if not rules_match(m) or re.findall(r'\bCLI[A-Z]{3}\b', m['rules_primary']) != [mapping['cli_in_series']]:
                    rule_exceptions.append(ticker)
                evidence.setdefault(row['strike_type'], {**row, 'rules_primary': m['rules_primary'],
                                                          'yes_sub_title': m.get('yes_sub_title')})
                found[ticker] = row
        if expected != found.keys():
            raise RuntimeError(f'{series} inventory mismatch: missing {sorted(expected - found.keys())}, '
                               f'extra {sorted(found.keys() - expected)}')
        all_rows.extend(found.values())
        progress(f'kalshi market metadata {series} matched {len(found)} indexed tickers')
    rows = sorted(all_rows, key=lambda row: (row['date'], row['ticker']))
    output = DATA / 'markets.jsonl'
    tmp = output.with_suffix('.tmp')
    with tmp.open('w', encoding='utf-8', newline='\n') as out:
        for row in rows:
            out.write(json.dumps(row, separators=(',', ':')) + '\n')
    tmp.replace(output)
    summary = dict(markets=len(rows), events=len({r['event_ticker'] for r in rows}),
                   overlap=overlap, result_counts=Counter(r['result'] for r in rows),
                   strike_counts=Counter(r['strike_type'] for r in rows),
                   rule_exceptions=rule_exceptions, rule_examples=evidence,
                   settlement_value_definition='Settlement value in dollars of the YES/LONG side',
                   definition_url='https://docs.kalshi.com/api-reference/market/get-market.md')
    (RAW / 'audit.json').write_text(json.dumps(summary, indent=2), encoding='utf-8')
    progress(f"kalshi metadata complete {summary['events']} events, {len(rows)} markets, "
             f'{len(rule_exceptions)} rule text exceptions')
    print(json.dumps(summary, indent=2))


if __name__ == '__main__':
    main()
