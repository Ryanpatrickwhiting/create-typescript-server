// 1) Inspect ForecastEx exact contract symbols traded today (2026-12-04) & Dec 3 prices/OI for Kalshi matching
// 2) Re-check clean short-dated PredictIt matches (Chicago Mayor 1R [9114], Greenland [8491], France 1R [9159], 2028 Party [8181] exact tickers)
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UNIVERSE_DIR = 'C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe';

const kLines = fs.readFileSync(path.join(UNIVERSE_DIR, 'kalshi.jsonl'), 'utf8').trim().split('\n');
const kEvents = kLines.map((l) => JSON.parse(l));

// Check exact Kalshi events for Chicago 1R, France, 2028 Party, Greenland, BTC lowest/year-low, Daily Weather LAX/MIA/NYC/CHI, Hourly BTC
console.log('=== KALSHI EXACT EVENTS ===');
for (const [lbl, fn] of [
  ['Chicago 1R 2027', (e) => e.event_ticker === 'KXCHICAGOMAYOR1R-27'],
  ['2028 Pres Party', (e) => /KXPRESPARTY-28|KXPRESPARTY-2028/.test(e.event_ticker) || (/which party.*2028.*presiden/i.test(e.title) && !/combo/i.test(e.event_ticker))],
  ['France Pres 2027', (e) => /FRENCHPRES|PRESFRANCE/i.test(e.event_ticker)],
  ['BTC 2026 Min (KXBTCMINY)', (e) => e.event_ticker === 'KXBTCMINY-27JAN01'],
  ['ETH 2026 Min (KXETHMINY)', (e) => /ETHMINY/i.test(e.event_ticker)],
  ['LAX Dec 4 High', (e) => e.event_ticker === 'KXHIGHLAX-26DEC04'],
  ['MIA Dec 4 High', (e) => e.event_ticker === 'KXHIGHMIA-26DEC04'],
  ['NYC Dec 4 High', (e) => e.event_ticker === 'KXHIGHNY-26DEC04'],
  ['CHI Dec 4 High', (e) => e.event_ticker === 'KXHIGHCHI-26DEC04'],
  ['AUS Dec 4 High', (e) => e.event_ticker === 'KXHIGHAUS-26DEC04'],
]) {
  const hits = kEvents.filter(fn);
  console.log(`  ${lbl}: ${hits.length} ->`, hits.slice(0, 2).map((h) => `${h.event_ticker} (${h.title}): [${h.markets.slice(0, 6).map((m) => m.ticker).join(', ')}]`));
}

// Inspect ForecastEx FFDEC, YXLBT, YXLET, CFBTC, UHLAX, UHMIA, UHLGA, UHMDW, UHAUS contracts traded today (2026-12-04)
const fxPairs = fs.readFileSync(path.join(DATA_DIR, 'forecastex-pairs-20261204.csv'), 'utf8').trim().split('\n').slice(1);
const byEc = new Map();
for (const l of fxPairs) {
  const [pid, ec, exp, qty, yp, np, pt] = l.split(',');
  const r = byEc.get(ec) ?? { ec, exp, trades: 0, qty: 0, minT: pt, maxT: pt, lastYp: Number(yp) };
  r.trades++;
  r.qty += Number(qty);
  if (pt < r.minT) r.minT = pt;
  if (pt > r.maxT) { r.maxT = pt; r.lastYp = Number(yp); }
  byEc.set(ec, r);
}
console.log('\n=== FORECASTEX OVERLAPPING CONTRACTS TRADED TODAY (2026-12-04) ===');
for (const pref of ['FFDEC', 'YXLBT', 'YXLET', 'CFBTC_120426', 'UHLAX_120426', 'UHMIA_120426', 'UHLGA_120426', 'UHMDW_120426', 'UHAUS_120426']) {
  const matches = [...byEc.values()].filter((x) => x.ec.startsWith(pref)).sort((a, b) => b.qty - a.qty).slice(0, 6);
  console.log(`  Prefix ${pref}:`);
  for (const m of matches) {
    console.log(`    ${m.ec.padEnd(26)} | trades=${String(m.trades).padStart(4)} | qty=${String(m.qty).padStart(6)} | lastY=${m.lastYp.toFixed(2)} | exp=${m.exp} | lastT=${m.maxT}`);
  }
}

// Also list ALL 117 ForecastEx product IDs & names from Dec 3 summary + Dec 3 prices (for Step 5: Different Things!)
const fxPrices = fs.readFileSync(path.join(DATA_DIR, 'forecastex-prices-20261203.csv'), 'utf8').trim().split('\n').slice(1);
let totalOi = 0;
let totalVol = 0;
const oiByProd = new Map();
for (const l of fxPrices) {
  const [ec, sub, exp, dt, sp, hp, lp, ep, setp, pq, oi, vwap] = l.split(',');
  if (sub !== 'YES') continue; // avoid double counting YES+NO pair
  const pref = ec.split('_')[0];
  totalOi += Number(oi || 0);
  totalVol += Number(pq || 0);
  oiByProd.set(pref, (oiByProd.get(pref) ?? 0) + Number(oi || 0));
}
console.log(`\nForecastEx Dec 3 totals (YES side = pairs): volume=${totalVol.toLocaleString()} pairs, open_interest=${totalOi.toLocaleString()} pairs across ${oiByProd.size} product codes`);
console.log('Top 15 products by Open Interest:', [...oiByProd.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15));
