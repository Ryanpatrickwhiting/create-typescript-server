// 1) Find exact ForecastEx CFTC filing for "Bitcoin Lowest Price" (YXLBT) and inspect CFBTC_12042612_50400 vs Kalshi sample prints.
import fs from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UA = 'research-readonly/1.0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Check ForecastEx /markets/YXLBT raw HTML (Next.js RSC / flight payload contains exact product rules!)
const html = await (await fetch('https://www.forecastex.com/markets/YXLBT', { headers: { 'User-Agent': UA } })).text();
await fs.writeFile(path.join(DATA_DIR, 'fx-yxlbt.html'), html, 'utf8');
console.log('fx-yxlbt.html bytes:', html.length);
const hits = [...html.matchAll(/.{0,80}(?:YXLBT|Bitcoin Lowest|BRTI|BRR|trimmed|CME|CF Benchmarks|resolution|settlement|source|lowest|daily|minute).{0,160}/gi)].map((m) => m[0]);
console.log('fx-yxlbt hits:', hits.slice(0, 12).join('\n  ---\n'));

// Search CFTC FEX filings across pages 4..10 for "Bitcoin Lowest" or "Lowest Price"
for (let p = 4; p < 10; p++) {
  await sleep(1100);
  const h = await (await fetch(`https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizationProducts?Organization=FEX&page=${p}`, { headers: { 'User-Agent': UA } })).text();
  const rows = [...h.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  for (const r of rows) {
    const cells = [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    const href = r[1].match(/href="(\/IndustryOversight\/IndustryFilings\/TradingOrganizationProducts\/\d+)"/)?.[1];
    if (cells.length >= 6 && /Lowest|Highest|Bitcoin|Crypto|Fed Decision/i.test(cells[1])) {
      console.log(`CFTC FEX p${p}: ${cells[4]} | ${cells[1]} | https://www.cftc.gov${href ?? ''}`);
    }
  }
}

// Inspect exact ForecastEx vs Kalshi timestamped pairs for YXLBT_123126_45000 and CFBTC_12042612_50400
const fxRes = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'live-test-forecastex.json'), 'utf8'));
for (const label of ['BTC 2026 Low <= $45,000', 'BTC 2026 Low <= $50,000', 'ETH 2026 Low <= $1,250', 'BTC Dec 4 1pm ET >= $50,400']) {
  const r = fxRes.results.find((x) => x.label === label);
  console.log(`\nSummary ${label}:`, {
    matched60: r.matched60,
    absMed: r.absGapCents.median,
    signedMed: r.signedGapMedianCents,
    bestStrict: r.bestStrictSample,
    lastFx: r.lastFxPrint,
    liveK: r.liveKalshiBBO,
  });
}
