// Audit exact settlement timestamps & rules for Kalshi KXBTCMINY-27JAN01-50000.00, KXBTCMINY-27JAN01-45000.00,
// KXETHMINY-27JAN01-1250, KXBTCD-26DEC0413-T50399.99, AND fetch ForecastEx product pages / CFTC FEX filings!
import fs from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UA = 'research-readonly/1.0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const fxRes = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'live-test-forecastex.json'), 'utf8'));
for (const r of fxRes.results) {
  console.log(`\n=== ${r.label} (${r.fxEc} vs ${r.kTicker}) ===`);
  console.log('  K rules_primary:', r.kRulesPrimary);
  console.log('  K rules_secondary:', r.kRulesSecondary);
}

// Fetch exact Kalshi settlement_ts & close_time for KXBTCMINY-27JAN01-50000.00 and KXBTCD-26DEC0413-T50399.99
for (const tk of ['KXBTCMINY-27JAN01-50000.00', 'KXBTCD-26DEC0413-T50399.99']) {
  await sleep(600);
  const m = (await (await fetch(`https://api.elections.kalshi.com/trade-api/v2/markets/${tk}`, { headers: { 'User-Agent': UA } })).json()).market;
  console.log(`\nKalshi ${tk}: status=${m.status}, result=${m.result}, close_time=${m.close_time}, settlement_ts=${m.settlement_ts}, exp_val=${m.expiration_value}`);
}

// Fetch CFTC FEX filings for YXLBT / Bitcoin Lowest Price / CFBTC / FFDEC (directly from cftc.gov!)
await sleep(1100);
const fexHtml = await (await fetch('https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizationProducts?Organization=FEX', { headers: { 'User-Agent': UA } })).text();
const rows = [...fexHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
console.log('\n=== CFTC FEX PRODUCT FILINGS (page 0) ===');
for (const row of rows) {
  const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  const href = row[1].match(/href="(\/IndustryOversight\/IndustryFilings\/TradingOrganizationProducts\/\d+)"/)?.[1];
  if (cells.length >= 6 && /Bitcoin|Ethereum|Crypto|Fed|Temperature|YXLBT|CFBTC|FFDEC|Lowest/i.test(cells[1])) {
    console.log(`  ${cells[4]} | ${cells[1]} | https://www.cftc.gov${href ?? ''}`);
  }
}

// Also check forecastex.com/markets/YXLBT or forecastex.com API for product rules
for (const url of [
  'https://www.forecastex.com/markets/YXLBT',
  'https://www.forecastex.com/markets/CFBTC',
  'https://www.forecastex.com/markets/FFDEC',
  'https://www.forecastex.com/api/markets',
]) {
  await sleep(1100);
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  const text = await res.text();
  console.log(`[${res.status}] ${url} (${Buffer.byteLength(text)} B)`);
  if (res.ok && text.length < 500000) {
    const clean = text.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const hit = clean.match(/.{0,100}(?:lowest|trimmed|CF Benchmarks|BRTI|BRR|NY|settlement|source|FOMC|average|minute|second|hour|daily).{0,260}/i);
    if (hit) console.log('   snippet:', hit[0]);
  }
}
