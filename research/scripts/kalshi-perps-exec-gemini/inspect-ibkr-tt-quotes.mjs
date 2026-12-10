import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './http.mjs';

const d = path.join(DATA_DIR, 'part3');

// 1. Yahoo single current quotes (meta only)
for (const fname of ['yahoo-quote-gcg27.json', 'yahoo-quote-gcj27.json']) {
  const j = JSON.parse(fs.readFileSync(path.join(d, fname), 'utf8'));
  const m = j?.chart?.result?.[0]?.meta;
  console.log(fname, {
    symbol: m?.symbol,
    regularMarketPrice: m?.regularMarketPrice,
    previousClose: m?.previousClose,
    chartPreviousClose: m?.chartPreviousClose,
    regularMarketTime: m?.regularMarketTime ? new Date(m.regularMarketTime * 1000).toISOString() : null,
    currency: m?.currency,
    exchangeName: m?.exchangeName,
  });
}

// 2. IBKR margin table rows for MGC, 1OZ, GC
const ib = fs.readFileSync(path.join(d, 'ibkr-comex-mgc-margin.html'), 'utf8');
// Find table rows containing >MGC< or >1OZ< or >GC<
const rows = [...ib.matchAll(/<tr[^>]*>[\s\S]*?<\/tr>/gi)].map((m) => m[0]);
console.log('IBKR total rows:', rows.length);
for (const r of rows) {
  const clean = r.replace(/<[^>]+>/g, ' | ').replace(/\s+/g, ' ').trim();
  if (/\b(MGC|1OZ|1-Ounce|Micro Gold)\b/i.test(clean)) {
    console.log('IBKR ROW:', clean);
  }
}
// Also print header row near COMEX
const comexIdx = ib.indexOf('COMEX');
if (comexIdx !== -1) {
  console.log('IBKR COMEX header context:', ib.slice(comexIdx, comexIdx + 1200).replace(/<[^>]+>/g, ' | ').replace(/\s+/g, ' ').trim().slice(0, 600));
}

// 3. tastytrade available futures products for MGC and 1OZ
const tt = fs.readFileSync(path.join(d, 'tt-mgc-page.html'), 'utf8');
const ttClean = tt.replace(/<script[\s\S]*?<\/script>/gi, '\n').replace(/<style[\s\S]*?<\/style>/gi, '\n').replace(/<[^>]+>/g, ' | ').replace(/\s+/g, ' ');
for (const sym of ['/MGC', '/1OZ', '1-Ounce', 'Micro Gold']) {
  const idx = ttClean.indexOf(sym);
  if (idx !== -1) {
    console.log(`TT ${sym}:`, ttClean.slice(Math.max(0, idx - 120), idx + 300));
  }
}
