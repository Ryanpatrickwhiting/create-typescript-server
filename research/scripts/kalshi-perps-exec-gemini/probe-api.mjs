import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, ensureDir, logProgress, pacedFetch } from './http.mjs';

const BASE = 'https://external-api.kalshi.com/trade-api/v2/margin';
const TICKERS = ['KXGOLDPERP', 'KXSILVERPERP', 'KXBTCPERP', 'KXETHPERP'];

async function main() {
  const outDir = path.join(DATA_DIR, 'probe');
  ensureDir(outDir);
  logProgress('probe-api', 'started');

  const urls = [
    ['orderbooks-batch.json', `${BASE}/markets/orderbooks?tickers=${TICKERS.join(',')}`],
    ['orderbook-gold-depth0.json', `${BASE}/markets/KXGOLDPERP/orderbook?depth=0`],
    ['market-gold.json', `${BASE}/markets/KXGOLDPERP`],
    ['market-silver.json', `${BASE}/markets/KXSILVERPERP`],
    ['market-btc.json', `${BASE}/markets/KXBTCPERP`],
    ['market-eth.json', `${BASE}/markets/KXETHPERP`],
    ['schedules.json', `${BASE}/markets/schedules?tickers=${TICKERS.join(',')}`],
    ['risk-parameters.json', `${BASE}/risk_parameters`],
    ['trades-gold-sample.json', `${BASE}/trades?ticker=KXGOLDPERP&limit=5`],
  ];

  for (const [name, url] of urls) {
    const res = await pacedFetch(url);
    console.log(`${res.status} ${name} (${res.text.length} chars) ${res.error ?? ''}`);
    fs.writeFileSync(path.join(outDir, name), res.text, 'utf8');
  }

  // Summarize depth counts
  try {
    const batch = JSON.parse(fs.readFileSync(path.join(outDir, 'orderbooks-batch.json'), 'utf8'));
    const single = JSON.parse(fs.readFileSync(path.join(outDir, 'orderbook-gold-depth0.json'), 'utf8'));
    console.log('Batch books:', batch.orderbooks?.map((o) => `${o.ticker}: ${o.orderbook.bids.length}b/${o.orderbook.asks.length}a`));
    console.log('Single gold depth=0:', `${single.orderbook?.bids?.length}b/${single.orderbook?.asks?.length}a`);
  } catch (e) {
    console.log('Parse error:', e.message);
  }
  logProgress('probe-api', 'done');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
