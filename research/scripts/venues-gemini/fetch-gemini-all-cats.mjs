// Fetch all remaining Gemini Titan categories so we have 100% of active Gemini Titan events,
// then merge with gemini-universe.json and inspect overlap with local Kalshi & Polymarket US catalogs.
import fs from 'node:fs/promises';
import path from 'node:path';

const OUT_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UA = 'research-readonly/1.0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const base = JSON.parse(await fs.readFile(path.join(OUT_DIR, 'gemini-universe.json'), 'utf8'));
const byId = new Map();
for (const e of base.events) byId.set(String(e.id), e);

const extraCats = [
  'Economics', 'Economy', 'Politics', 'Tech', 'Business',
  'Culture', 'Fun/Culture', 'Media', 'Finance', 'Other',
  'College Football', 'Pro Football', 'Live',
];

for (const cat of extraCats) {
  let offset = 0;
  let total = Infinity;
  let page = 0;
  while (offset < total && page < 10) {
    await sleep(1050);
    const url = `https://api.gemini.com/v1/prediction-markets/events?status=active&category=${encodeURIComponent(cat)}&limit=100&offset=${offset}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': UA } });
    if (!res.ok) {
      console.log(`[ERR] cat=${cat} HTTP ${res.status}`);
      break;
    }
    const j = await res.json();
    total = j.pagination?.total ?? 0;
    const batch = j.data ?? [];
    let added = 0;
    for (const e of batch) {
      if (!byId.has(String(e.id))) {
        byId.set(String(e.id), e);
        added++;
      }
    }
    console.log(`cat=${cat.padEnd(16)} p=${page}: got ${batch.length}/${total}, new=${added}`);
    if (batch.length === 0 || offset + batch.length >= total) break;
    offset += batch.length;
    page++;
  }
}

const allEvents = [...byId.values()];
const catStats = new Map();
let totalCts = 0;
let quotedCts = 0;
let totalVol = 0;
const spreads = [];

for (const e of allEvents) {
  const cat = e.category ?? 'Unknown';
  const st = catStats.get(cat) ?? { events: 0, contracts: 0, quoted: 0, vol: 0 };
  st.events++;
  for (const c of e.contracts ?? []) {
    totalCts++;
    st.contracts++;
    const v = Number(c.volume || 0);
    totalVol += v;
    st.vol += v;
    const bid = Number(c.prices?.bestBid);
    const ask = Number(c.prices?.bestAsk);
    if (bid > 0 && ask > 0 && ask >= bid) {
      quotedCts++;
      st.quoted++;
      spreads.push(ask - bid);
    }
  }
  catStats.set(cat, st);
}
spreads.sort((a, b) => a - b);
const medSpread = spreads.length ? spreads[Math.floor(spreads.length / 2)] : null;
const p25Spread = spreads.length ? spreads[Math.floor(spreads.length * 0.25)] : null;
const p75Spread = spreads.length ? spreads[Math.floor(spreads.length * 0.75)] : null;

const out = {
  fetchedAt: new Date().toISOString(),
  totalEvents: allEvents.length,
  totalContracts: totalCts,
  quotedContracts: quotedCts,
  totalContractVolume: totalVol,
  quotedSpreadStats: { count: spreads.length, p25: p25Spread, median: medSpread, p75: p75Spread },
  byCategory: Object.fromEntries(catStats),
  events: allEvents,
};
await fs.writeFile(path.join(OUT_DIR, 'gemini-full-universe.json'), JSON.stringify(out, null, 2));

console.log(`\n=== GEMINI TITAN FULL UNIVERSE ===`);
console.log(`Events=${allEvents.length}, Contracts=${totalCts}, Quoted=${quotedCts}, TotalVol=${totalVol.toFixed(0)}`);
console.log(`Spread (quoted): p25=${(p25Spread*100).toFixed(1)}c, median=${(medSpread*100).toFixed(1)}c, p75=${(p75Spread*100).toFixed(1)}c`);
for (const [cat, s] of [...catStats.entries()].sort((a, b) => b[1].vol - a[1].vol)) {
  console.log(`  ${cat.padEnd(18)} | events=${String(s.events).padStart(4)} | cts=${String(s.contracts).padStart(5)} | quoted=${String(s.quoted).padStart(4)} | vol=${s.vol.toFixed(0)}`);
}

// Print all Economics, Politics, Finance, Tech, Business, Culture, Weather-sample events with highest volume
console.log('\n=== TOP NON-SPORTS GEMINI EVENTS BY VOLUME ===');
const nonSports = allEvents
  .filter((e) => !['Sports', 'College Football', 'Pro Football'].includes(e.category))
  .map((e) => ({
    cat: e.category,
    ticker: e.ticker,
    title: e.title,
    cts: e.contracts?.length ?? 0,
    vol: (e.contracts ?? []).reduce((a, c) => a + Number(c.volume || 0), 0),
    quoted: (e.contracts ?? []).filter((c) => Number(c.prices?.bestBid) > 0 && Number(c.prices?.bestAsk) > 0).length,
  }))
  .sort((a, b) => b.vol - a.vol);

for (const e of nonSports.slice(0, 45)) {
  console.log(`  [${e.cat.padEnd(11)}] ${e.ticker.padEnd(20)} | vol=${String(Math.round(e.vol)).padStart(8)} | q=${e.quoted}/${e.cts} | ${e.title}`);
}
