// Case study. The ten distinct form/instrument/direction cells below are the
// 14 rows on all eight of Mark Green's P forms in the 2025 Clerk index.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [outDir] = process.argv.slice(2);
if (!outDir) throw new Error('Usage: node post-filing.mjs external-directory');
mkdirSync(outDir, { recursive: true });
const forms = [
  ['20026538', '2025-01-13', [['NGL', -1]]],
  ['20026701', '2025-02-06', [['NGL', -1], ['OUNZ', 1]]],
  ['20027845', '2025-02-28', [['NGL', -1], ['OUNZ', 1]]],
  ['20027900', '2025-03-05', [['NGL', -1]]],
  ['20029097', '2025-04-08', [['OUNZ', -1]]],
  ['20030331', '2025-05-12', [['OUNZ', -1]]],
  ['20030441', '2025-06-06', [['OUNZ', -1]]],
  ['20030579', '2025-07-16', [['OUNZ', -1]]],
];
const prices = new Map();
for (const ticker of ['NGL', 'AMLP', 'OUNZ', 'GLD']) {
  const path = join(outDir, ticker + '.json');
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?period1=1735689600&period2=1767225600&interval=1d`;
  if (!existsSync(path)) {
    const response = await fetch(url, { headers: { 'User-Agent': 'research-readonly/1.0' } });
    if (!response.ok) throw new Error(url + ' ' + response.status);
    const payload = await response.json();
    if (payload.chart.result?.[0]?.meta.symbol !== ticker) throw new Error('Missing ' + ticker);
    writeFileSync(path, JSON.stringify(payload));
  }
  const data = JSON.parse(readFileSync(path, 'utf8')).chart.result[0];
  prices.set(ticker, new Map(data.timestamp.map((t, i) =>
    [new Date(t * 1000).toISOString().slice(0, 10), data.indicators.adjclose[0].adjclose[i]])));
}
const results = [];
for (const [id, filed, signals] of forms) {
  for (const [ticker, sign] of signals) {
    const peer = ticker === 'NGL' ? 'AMLP' : 'GLD';
    const series = prices.get(ticker);
    const calendar = [...series.keys()].sort();
    for (const lag of [0, 30]) {
      const cutoff = new Date(Date.parse(filed) + lag * 86400000).toISOString().slice(0, 10);
      const i = calendar.findIndex(date => date > cutoff);
      const entry = calendar[i];
      const exit = calendar[i + 21];
      function cumulativeReturn(values) {
        if (!(values.get(entry) > 0 && values.get(exit) > 0)) throw new Error('Missing price');
        return values.get(exit) / values.get(entry) - 1;
      }
      const assetReturn = cumulativeReturn(series);
      const benchmark = cumulativeReturn(prices.get(peer));
      results.push({ id, filed, ticker, peer, sign, lag, entry, exit, assetReturn, benchmark,
        excess: sign * (assetReturn - benchmark) });
    }
  }
}
writeFileSync(join(outDir, 'signals.json'), JSON.stringify(results, null, 2));
for (const lag of [0, 30]) {
  for (const group of ['all', 'OUNZ', 'NGL']) {
    const sample = results.filter(x => x.lag === lag && (group === 'all' || x.ticker === group));
    const mean = sample.reduce((s, x) => s + x.excess, 0) / sample.length;
    console.log({ lag, group, signals: sample.length, meanSignedExcessPct: 100 * mean });
  }
}
