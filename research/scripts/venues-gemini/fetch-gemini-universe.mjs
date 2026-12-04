// Fetch complete active Gemini Titan prediction-markets universe (sequential, >= 1.1s spacing)
// plus inspect Rothera & CDNA recent CFTC product filings (all categories) and OG.com economics/politics JSON.
import fs from 'node:fs/promises';
import path from 'node:path';

const OUT_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UA = 'research-readonly/1.0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 1. Paginate Gemini Titan active events
const events = [];
let offset = 0;
const limit = 100;
let total = Infinity;
let page = 0;
while (offset < total && page < 25) {
  if (page > 0) await sleep(1100);
  const url = `https://api.gemini.com/v1/prediction-markets/events?status=active&limit=${limit}&offset=${offset}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': UA } });
  if (!res.ok) {
    console.log(`[ERR] gemini page ${page}: HTTP ${res.status}`);
    break;
  }
  const j = await res.json();
  total = j.pagination?.total ?? 0;
  const batch = j.data ?? [];
  events.push(...batch);
  console.log(`Gemini page ${page}: got ${batch.length} (total=${total}, accumulated=${events.length})`);
  if (batch.length === 0) break;
  offset += batch.length;
  page++;
}

const byCat = new Map();
let totalContracts = 0;
let totalVol = 0;
let quotedContracts = 0;
for (const e of events) {
  const cat = e.category ?? 'Unknown';
  const entry = byCat.get(cat) ?? { events: 0, contracts: 0, quoted: 0, vol: 0 };
  entry.events++;
  for (const c of e.contracts ?? []) {
    totalContracts++;
    entry.contracts++;
    const v = Number(c.volume || 0);
    totalVol += v;
    entry.vol += v;
    if (c.prices?.bestBid && c.prices?.bestAsk) {
      quotedContracts++;
      entry.quoted++;
    }
  }
  byCat.set(cat, entry);
}

await fs.writeFile(path.join(OUT_DIR, 'gemini-universe.json'), JSON.stringify({
  fetchedAt: new Date().toISOString(),
  sourceUrl: 'https://api.gemini.com/v1/prediction-markets/events?status=active',
  totalEvents: events.length,
  totalContracts,
  quotedContracts,
  totalVolume: totalVol,
  byCategory: Object.fromEntries(byCat),
  events,
}, null, 2));

console.log(`\n=== GEMINI TITAN UNIVERSE SUMMARY ===`);
console.log(`Events: ${events.length}, Contracts: ${totalContracts}, Two-sided quoted: ${quotedContracts}, Total contract volume: ${totalVol.toFixed(0)}`);
for (const [cat, s] of [...byCat.entries()].sort((a, b) => b[1].vol - a[1].vol)) {
  console.log(`  ${cat.padEnd(18)} | events=${String(s.events).padStart(4)} | cts=${String(s.contracts).padStart(5)} | quoted=${String(s.quoted).padStart(4)} | vol=${s.vol.toFixed(0)}`);
}

// 2. Also check CFTC TradingOrganizationProducts for ROTHDCM and CDNA (all categories, not just Event)
for (const code of ['ROTHDCM', 'CDNA', 'GMNI']) {
  await sleep(1100);
  const url = `https://www.cftc.gov/IndustryOversight/IndustryFilings/TradingOrganizationProducts?Organization=${code}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': UA } });
  const text = await res.text();
  const rows = [...text.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map((r) => [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()))
    .filter((c) => c.length >= 6);
  console.log(`\nCFTC ALL-CATEGORY filings for ${code}: ${rows.length} rows on page 0; latest:`, rows.slice(0, 3).map((r) => `${r[4]} | ${r[2]} | ${r[5]}/${r[6]} | ${r[1].slice(0, 60)}`));
}
