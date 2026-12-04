// 1) Print exact post-Kalshi-close trades on ForecastEx YXLBT_123126_50000 (after 2026-12-04T18:04:37Z)
// 2) Verify K=0 / PMUS=0 for additional unique event families (Harvard tuition, Corn/Soybeans, PredictIt micro-politics, Canada unemployment, etc.)
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UNIVERSE_DIR = 'C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe';

// 1. ForecastEx YXLBT_123126_50000 trades after Kalshi closed (18:04:37Z) and after Kalshi settled (19:05:39Z)
const fxCsv = fs.readFileSync(path.join(DATA_DIR, 'forecastex-pairs-20261204-fresh.csv'), 'utf8').trim().split('\n').slice(1);
const kCloseMs = Date.parse('2026-12-04T18:04:37Z');
const kSettleMs = Date.parse('2026-12-04T19:05:39Z');

const y50AfterClose = [];
const y50AfterSettle = [];
for (const l of fxCsv) {
  const [pid, ec, exp, qtyS, ypS, npS, pt] = l.split(',');
  if (ec !== 'YXLBT_123126_50000') continue;
  const ms = Date.parse(pt.replace(/(\.\d{3})\d+/, '$1'));
  const rec = { tsUtc: new Date(ms).toISOString(), qty: Number(qtyS), yp: Number(ypS), exp };
  if (ms > kCloseMs) y50AfterClose.push(rec);
  if (ms > kSettleMs) y50AfterSettle.push(rec);
}
const sumStats = (arr) => ({
  trades: arr.length,
  qty: arr.reduce((s, r) => s + r.qty, 0),
  vwap: arr.length ? arr.reduce((s, r) => s + r.yp * r.qty, 0) / arr.reduce((s, r) => s + r.qty, 0) : 0,
  minPx: arr.length ? Math.min(...arr.map((r) => r.yp)) : 0,
  maxPx: arr.length ? Math.max(...arr.map((r) => r.yp)) : 0,
  // Net profit if buying YES and holding to $1.00 resolution after $0.01 ForecastEx fee:
  netIfYes: arr.reduce((s, r) => s + r.qty * (1 - r.yp - 0.01), 0),
});
console.log('=== FORECASTEX YXLBT_123126_50000 POST-KALSHI-CLOSE (after 18:04:37Z) ===');
console.log('After Kalshi close (18:04:37Z):', sumStats(y50AfterClose));
console.log('After Kalshi settlement (19:05:39Z):', sumStats(y50AfterSettle));
console.log('Sample trades after Kalshi settlement:', y50AfterSettle.slice(0, 12));

// 2. Extra unique-family presence checks on Kalshi & PMUS
const kEvents = fs.readFileSync(path.join(UNIVERSE_DIR, 'kalshi.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const pEvents = fs.readFileSync(path.join(UNIVERSE_DIR, 'pmus.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

const extraChecks = [
  ['Harvard Tuition (UTHVT, 101.8k OI on ForecastEx)', (e) => /harvard.*tuition/i.test(e.title)],
  ['Canada Unemployment Rate (CAUNR, 6.3k OI on ForecastEx)', (e) => /canada.*unemployment/i.test(e.title)],
  ['US Industrial Production (USIP, 6.8k OI on ForecastEx)', (e) => /industrial production/i.test(e.title)],
  ['Agricultural futures binaries (Corn/Soybeans/Wheat/Live Cattle on CME)', (e) => /\b(corn|soybean|wheat|live cattle)\b/i.test(e.title) && /price|futures|bushel|above|below/i.test(e.title)],
  ['Trump pardon Elon Musk / Maduro (PredictIt [8549]/[8559])', (e) => /pardon/i.test(e.title) && /(musk|maduro)/i.test(e.title)],
  ['Next White House Press Secretary (PredictIt [9029])', (e) => /press secretary/i.test(e.title)],
  ['2028 State Senate Primaries (NY/PA Dem/Rep, PredictIt [9135/9138/9140])', (e) => /(new york|pennsylvania).*senate.*primary/i.test(e.title)],
  ['First Dem 2028 POTUS Announcement (PredictIt [8656])', (e) => /first.*announce|announce.*first/i.test(e.title) && /2028|president|dem/i.test(e.title)],
  ['Zcash Orchard Pool Exploit (Gemini ZECEXPLOIT26)', (e) => /orchard pool|zcash.*exploit/i.test(e.title)],
  ['Cardano (ADA) 15-min Crypto Contracts (ForecastEx CFTC 10/19/2026)', (e) => /cardano|\bada\b/i.test(e.title) && /15|minute|up or down/i.test(e.title)],
];

console.log('\n=== EXTRA UNIQUE FAMILY CHECKS (K | PMUS) ===');
for (const [lbl, fn] of extraChecks) {
  const kc = kEvents.filter(fn).length;
  const pc = pEvents.filter(fn).length;
  console.log(`  K=${String(kc).padStart(2)} | PMUS=${String(pc).padStart(2)} | ${lbl}`);
}
