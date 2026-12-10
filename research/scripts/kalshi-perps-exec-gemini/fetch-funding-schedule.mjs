import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, logProgress, pacedFetch } from './http.mjs';

const BASE = 'https://external-api.kalshi.com/trade-api/v2/margin';
const TICKERS = ['KXGOLDPERP', 'KXSILVERPERP', 'KXBTCPERP', 'KXETHPERP'];

async function main() {
  logProgress('fetch-funding-times', 'started');
  const out = {};
  for (const t of TICKERS) {
    const res = await pacedFetch(`${BASE}/funding_rates/estimate?ticker=${t}`);
    fs.writeFileSync(path.join(DATA_DIR, 'probe', `funding-est-${t}.json`), res.text, 'utf8');
    if (res.ok) {
      const j = JSON.parse(res.text);
      out[t] = {
        next_funding_time: j.next_funding_time,
        computed_time: j.computed_time,
        fetch_utc: res.timeUtc,
      };
    }
  }
  console.log('Next funding times:', JSON.stringify(out, null, 2));
  logProgress('fetch-funding-times', 'done');
}

main();
