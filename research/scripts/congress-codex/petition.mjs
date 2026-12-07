// Replay the single-petition feasibility test using only public records.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const [dir] = process.argv.slice(2);
if (!dir) throw new Error('Usage: node petition.mjs external-directory');
mkdirSync(dir, { recursive: true });
const base = 'https://api.elections.kalshi.com/trade-api/v2/';
const ticker = 'KXEFTA2SIGS-27JAN03-AL218';
async function get(file, url) {
  const path = join(dir, file);
  if (existsSync(path)) return readFileSync(path, 'utf8');
  for (let attempt = 0; attempt < 3; attempt++) {
    if (url.startsWith(base)) await delay(750);
    const res = await fetch(url, { headers: { 'User-Agent': 'research-readonly/1.0' }, signal: AbortSignal.timeout(30000) });
    if (res.status === 429) { await delay(6000); continue; }
    if (!res.ok) throw new Error(url + ' returned ' + res.status);
    const body = await res.text();
    writeFileSync(path, body);
    return body;
  }
  throw new Error('Source rate limit: ' + url);
}
const petition = await get('petition27.html', 'https://clerk.house.gov/DischargePetition/2026083127');
const table = petition.split('id="member-signatures"')[1].split('</tbody>')[0];
const counts = new Map();
for (const [, date] of table.matchAll(/data-label="Signed Date">\s*<span[^>]*>([\d/]+)/g)) {
  const [m, d, y] = date.split('/');
  const iso = [y, m, d].join('-');
  counts.set(iso, (counts.get(iso) ?? 0) + 1);
}
let cumulative = 0;
let signal;
for (const [date, count] of [...counts].sort(([a], [b]) => a.localeCompare(b))) {
  cumulative += count;
  if (!signal && cumulative >= 200 && cumulative < 218) signal = { date, cumulative };
}
assert.equal(signal.date, '2026-09-16'); // Next Eastern midnight is 04:00Z during EDT.
const start = Date.parse(signal.date + 'T04:00:00Z') + 86400000;
const stop = start + 86400000;
const records = new Map();
for (const endpoint of ['historical/trades', 'markets/trades']) {
  let cursor = '';
  let page = 0;
  do {
    const params = new URLSearchParams({ ticker, limit: '1000' });
    if (cursor) params.set('cursor', cursor);
    const file = endpoint.replace('/', '-') + (page ? '-' + page : '') + '.json';
    const response = JSON.parse(await get(file, base + endpoint + '?' + params));
    for (const item of response.trades) {
      assert.equal(item.ticker, ticker);
      records.set(item.trade_id, item);
    }
    cursor = response.cursor;
    page++;
  } while (cursor);
}
const marketList = JSON.parse(await get('KXEFTA2SIGS.json', base + 'markets?series_ticker=KXEFTA2SIGS&limit=100'));
// Some exchanges move settled markets to a historical endpoint. Both are public.
const market = marketList.markets.find(x => x.ticker === ticker)
  ?? JSON.parse(await get('historical-market.json', base + 'historical/markets/' + ticker)).market;
const tape = [...records.values()].sort((a, b) => a.created_time.localeCompare(b.created_time));
const volume = tape.reduce((s, r) => s + Math.round(Number(r.count_fp) * 100), 0) / 100;
assert.equal(volume, Number(market.volume_fp));
const inWindow = tape.filter(x => Date.parse(x.created_time) >= start && Date.parse(x.created_time) < stop);
console.log({ signal, uniqueTrades: tape.length, volume, result: market.result, printsInWindow: inWindow.length,
  prior: tape.filter(x => Date.parse(x.created_time) < start).at(-1),
  next: tape.find(x => Date.parse(x.created_time) >= start) });
