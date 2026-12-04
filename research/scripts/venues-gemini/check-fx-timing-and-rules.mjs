// Inspect exact timestamp alignment of ForecastEx YXLBT_123126_50000, YXLBT_123126_45000, YXLET_123126_1250,
// and CFBTC_12042612_50400 vs Kalshi trades, AND find ForecastEx's exact CFTC YXLBT / CFBTC filing PDF!
import fs from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UA = 'research-readonly/1.0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const fxCsv = await fs.readFile(path.join(DATA_DIR, 'forecastex-pairs-20261204-fresh.csv'), 'utf8');
const lines = fxCsv.trim().split('\n').slice(1).map((l) => {
  const [pid, ec, exp, qty, yp, np, pt] = l.split(',');
  return { ec, exp, qty: Number(qty), yp: Number(yp), pt, ms: Date.parse(pt.replace(/(\.\d{3})\d+/, '$1')) };
});

// 1. Inspect YXLBT_123126_50000 trajectory around 12:00 CST (18:00 UTC) and 14:33 CST (20:33 UTC)
const y50 = lines.filter((x) => x.ec === 'YXLBT_123126_50000').sort((a, b) => a.ms - b.ms);
console.log(`=== YXLBT_123126_50000 (${y50.length} trades) ===`);
for (const i of [0, 20, 40, 60, 80, 100, 120, 140, 160, 180, y50.length - 5, y50.length - 1]) {
  const t = y50[i];
  if (t) console.log(`  [${i}] ${new Date(t.ms).toISOString()} (raw ${t.pt.slice(0, 26)}) | Y=${t.yp} x ${t.qty}`);
}

// 2. Compare CFBTC_12042612_50400 vs Kalshi KXBTCD-26DEC0413-T50399.99 minute-by-minute (check if timezone or 1h offset!)
const cf = lines.filter((x) => x.ec === 'CFBTC_12042612_50400').sort((a, b) => a.ms - b.ms);
const kCf = (await (await fetch('https://api.elections.kalshi.com/trade-api/v2/markets/trades?ticker=KXBTCD-26DEC0413-T50399.99&limit=1000', { headers: { 'User-Agent': UA } })).json()).trades;
console.log(`\n=== CFBTC_12042612_50400 (${cf.length} tr) vs KXBTCD-26DEC0413-T50399.99 (${kCf.length} tr) ===`);
console.log('FX first/mid/last:', [cf[0], cf[Math.floor(cf.length / 2)], cf[cf.length - 1]].map((x) => `${new Date(x.ms).toISOString()} Y=${x.yp}`));
const kSorted = [...kCf].sort((a, b) => Date.parse(a.created_time) - Date.parse(b.created_time));
console.log('K first/mid/last:', [kSorted[0], kSorted[Math.floor(kSorted.length / 2)], kSorted[kSorted.length - 1]].map((x) => `${x.created_time} Y=${x.yes_price_dollars}`));

// Check correlation/MAE of CFBTC vs Kalshi at 0s offset vs +3600s vs -3600s (to check if ForecastEx CSV timestamps have a DST/UTC-6 bug!)
for (const shiftMin of [-60, 0, 60]) {
  const diffs = [];
  for (const ft of cf) {
    const target = ft.ms + shiftMin * 60_000;
    const near = kSorted.filter((kt) => Math.abs(Date.parse(kt.created_time) - target) <= 30_000);
    if (near.length) {
      const avg = near.reduce((s, t) => s + Number(t.yes_price_dollars), 0) / near.length;
      diffs.push(Math.abs(ft.yp - avg));
    }
  }
  const mae = diffs.length ? (diffs.reduce((a, b) => a + b, 0) / diffs.length) * 100 : null;
  console.log(`  CFBTC time shift ${shiftMin} min: matched=${diffs.length}, MAE=${mae?.toFixed(2) ?? '-'}c`);
}

// Also check YXLBT_123126_45000 vs KXBTCMINY-27JAN01-45000.00 time shift AND check Kalshi BTC-min trades around 17:45-18:10 UTC!
await sleep(600);
const k50 = (await (await fetch('https://api.elections.kalshi.com/trade-api/v2/markets/trades?ticker=KXBTCMINY-27JAN01-50000.00&limit=1000', { headers: { 'User-Agent': UA } })).json()).trades;
const k50s = [...k50].sort((a, b) => Date.parse(a.created_time) - Date.parse(b.created_time));
console.log('\nKalshi KXBTCMINY-50000 last 5 trades:', k50s.slice(-5).map((t) => `${t.created_time} Y=${t.yes_price_dollars} x ${t.count_fp}`));

await sleep(600);
const k45 = (await (await fetch('https://api.elections.kalshi.com/trade-api/v2/markets/trades?ticker=KXBTCMINY-27JAN01-45000.00&limit=1000', { headers: { 'User-Agent': UA } })).json()).trades;
const k45s = [...k45].sort((a, b) => Date.parse(a.created_time) - Date.parse(b.created_time));
const y45 = lines.filter((x) => x.ec === 'YXLBT_123126_45000').sort((a, b) => a.ms - b.ms);
for (const shiftMin of [-60, 0, 60]) {
  const diffs = [];
  const signed = [];
  for (const ft of y45) {
    const target = ft.ms + shiftMin * 60_000;
    const near = k45s.filter((kt) => Math.abs(Date.parse(kt.created_time) - target) <= 60_000);
    if (near.length) {
      const avg = near.reduce((s, t) => s + Number(t.yes_price_dollars), 0) / near.length;
      diffs.push(Math.abs(ft.yp - avg));
      signed.push(ft.yp - avg);
    }
  }
  const mae = diffs.length ? (diffs.reduce((a, b) => a + b, 0) / diffs.length) * 100 : null;
  const meanS = signed.length ? (signed.reduce((a, b) => a + b, 0) / signed.length) * 100 : null;
  console.log(`  YXLBT_45000 time shift ${shiftMin} min: matched=${diffs.length}, MAE=${mae?.toFixed(2) ?? '-'}c, mean(FX-K)=${meanS?.toFixed(2) ?? '-'}c`);
}

// Fetch ForecastEx CFTC product filings page 1..3 to find YXLBT filing link!
for (let p = 0; p < 4; p++) {
  await sleep(1100);
  const h = await (await fetch(`https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizationProducts?Organization=FEX&page=${p}`, { headers: { 'User-Agent': UA } })).text();
  const rows = [...h.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  for (const r of rows) {
    const cells = [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    const href = r[1].match(/href="(\/IndustryOversight\/IndustryFilings\/TradingOrganizationProducts\/\d+)"/)?.[1];
    if (cells.length >= 6 && /Lowest|Bitcoin|Crypto|Fed Decision|CFBTC|YXLBT|Extreme/i.test(cells[1])) {
      console.log(`  CFTC FEX p${p}: ${cells[4]} | ${cells[1]} | https://www.cftc.gov${href ?? ''}`);
    }
  }
}
