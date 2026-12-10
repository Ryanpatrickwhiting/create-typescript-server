import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, ensureDir, logProgress, pacedFetch } from './http.mjs';

const BASE = 'https://external-api.kalshi.com/trade-api/v2/margin';
const TICKERS = ['KXGOLDPERP', 'KXSILVERPERP', 'KXBTCPERP', 'KXETHPERP'];
const INTERVAL_MS = 60_000;
const NUM_SAMPLES = 31; // t=0..30 min inclusive -> 30-minute span

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const outDir = path.join(DATA_DIR, 'samples');
  ensureDir(outDir);

  const startWall = Date.now();
  const startIso = new Date(startWall).toISOString();
  const startTs = Math.floor(startWall / 1000);
  logProgress('sample-books', `started (${NUM_SAMPLES} samples, 60s interval)`);

  const manifest = {
    tickers: TICKERS,
    interval_ms: INTERVAL_MS,
    num_samples: NUM_SAMPLES,
    start_utc: startIso,
    start_ts: startTs,
    end_utc: null,
    end_ts: null,
    samples: [],
    trades_pages: {},
    candles: {},
  };

  for (let i = 0; i < NUM_SAMPLES; i++) {
    const targetMs = startWall + i * INTERVAL_MS;
    const waitMs = targetMs - Date.now();
    if (waitMs > 0) {
      await sleep(waitMs);
    }

    const idx = String(i).padStart(2, '0');
    const obUrl = `${BASE}/markets/orderbooks?tickers=${TICKERS.join(',')}`;
    const obRes = await pacedFetch(obUrl);
    const obFile = `sample-${idx}-orderbooks.json`;
    fs.writeFileSync(path.join(outDir, obFile), obRes.text, 'utf8');

    const mktUrl = `${BASE}/markets?tickers=${TICKERS.join(',')}`;
    const mktRes = await pacedFetch(mktUrl);
    const mktFile = `sample-${idx}-markets.json`;
    fs.writeFileSync(path.join(outDir, mktFile), mktRes.text, 'utf8');

    manifest.samples.push({
      index: i,
      orderbooks_file: obFile,
      orderbooks_status: obRes.status,
      orderbooks_utc: obRes.timeUtc,
      markets_file: mktFile,
      markets_status: mktRes.status,
      markets_utc: mktRes.timeUtc,
    });

    console.log(`[${idx}/${NUM_SAMPLES - 1}] ob=${obRes.status} (${obRes.text.length}B) mkt=${mktRes.status} (${mktRes.text.length}B) at ${obRes.timeUtc}`);

    if (i === 15) {
      logProgress('sample-books', 'halfway (16/31)');
    }
    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  }

  const endWall = Date.now();
  const endIso = new Date(endWall).toISOString();
  const endTs = Math.ceil(endWall / 1000);
  manifest.end_utc = endIso;
  manifest.end_ts = endTs;

  logProgress('sample-trades', 'started');
  for (const ticker of TICKERS) {
    let cursor = '';
    let page = 0;
    const pages = [];
    while (page < 200) {
      const params = new URLSearchParams({
        ticker,
        min_ts: String(startTs),
        max_ts: String(endTs),
        limit: '1000',
      });
      if (cursor) params.set('cursor', cursor);
      const url = `${BASE}/trades?${params.toString()}`;
      const res = await pacedFetch(url);
      const file = `trades-${ticker}-page-${String(page).padStart(3, '0')}.json`;
      fs.writeFileSync(path.join(outDir, file), res.text, 'utf8');
      let count = 0;
      let nextCursor = '';
      if (res.ok) {
        try {
          const parsed = JSON.parse(res.text);
          count = Array.isArray(parsed.trades) ? parsed.trades.length : 0;
          nextCursor = typeof parsed.cursor === 'string' ? parsed.cursor : '';
        } catch {
          nextCursor = '';
        }
      }
      pages.push({ page, file, status: res.status, utc: res.timeUtc, count });
      console.log(`trades ${ticker} p${page}: status=${res.status} count=${count} cursor=${nextCursor ? 'yes' : 'no'}`);
      if (!res.ok || !nextCursor || count === 0) break;
      cursor = nextCursor;
      page++;
    }
    manifest.trades_pages[ticker] = pages;
  }
  logProgress('sample-trades', 'done');

  logProgress('sample-candles', 'started');
  for (const ticker of TICKERS) {
    const params = new URLSearchParams({
      start_ts: String(startTs),
      end_ts: String(endTs),
      period_interval: '1',
    });
    const url = `${BASE}/markets/${ticker}/candlesticks?${params.toString()}`;
    const res = await pacedFetch(url);
    const file = `candles-${ticker}.json`;
    fs.writeFileSync(path.join(outDir, file), res.text, 'utf8');
    manifest.candles[ticker] = { file, status: res.status, utc: res.timeUtc, bytes: res.text.length };
    console.log(`candles ${ticker}: status=${res.status} bytes=${res.text.length}`);
  }
  logProgress('sample-candles', 'done');

  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  logProgress('sample-books', 'done');
}

main().catch((err) => {
  console.error(err);
  logProgress('sample-books', `failed: ${err.message}`);
  process.exit(1);
});
