import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, ensureDir, logProgress, pacedFetch } from './http.mjs';

const DOCS = [
  ['get-market-orderbook.md', 'https://docs.kalshi.com/margin-rest/market/get-market-orderbook.md'],
  ['get-multiple-market-orderbooks.md', 'https://docs.kalshi.com/margin-rest/market/get-multiple-market-orderbooks.md'],
  ['get-market.md', 'https://docs.kalshi.com/margin-rest/market/get-market.md'],
  ['get-market-schedules.md', 'https://docs.kalshi.com/margin-rest/market/get-market-schedules.md'],
  ['get-trades.md', 'https://docs.kalshi.com/margin-rest/market/get-trades.md'],
  ['get-market-candlesticks.md', 'https://docs.kalshi.com/margin-rest/market/get-market-candlesticks.md'],
  ['get-funding-rate-estimate.md', 'https://docs.kalshi.com/margin-rest/funding/get-funding-rate-estimate.md'],
];

async function main() {
  const outDir = path.join(DATA_DIR, 'docs');
  ensureDir(outDir);
  logProgress('fetch-docs', 'started');
  for (const [name, url] of DOCS) {
    const res = await pacedFetch(url);
    console.log(`${res.status} ${name} (${res.text.length} chars) ${res.error ?? ''}`);
    if (res.ok) {
      fs.writeFileSync(path.join(outDir, name), res.text, 'utf8');
    }
  }
  logProgress('fetch-docs', 'done');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
