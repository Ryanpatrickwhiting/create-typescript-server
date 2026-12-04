// Inspect kalshi.jsonl schema, PredictIt short-dated markets, and ForecastEx contract specs on forecastex.com
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UNIVERSE_DIR = 'C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe';

const kLines = fs.readFileSync(path.join(UNIVERSE_DIR, 'kalshi.jsonl'), 'utf8').trim().split('\n');
const k0 = JSON.parse(kLines[0]);
console.log('kalshi.jsonl line 0 keys:', Object.keys(k0));
if (k0.markets?.[0]) console.log('kalshi market keys:', Object.keys(k0.markets[0]));

const kalshiEvents = kLines.map((l) => JSON.parse(l));
for (const q of ['KXFEDDECISION', 'KXPRESNOMR', 'KXPRESNOMD', 'KXPRESPERSON', 'KXNBAGAME', 'KXNCAAFGAME', 'KXBTCMINY', 'KXBTCY', 'KXBTCD', 'KXHIGHLAX', 'KXHIGHNY', 'KXPRESFRANCE', 'KXINX']) {
  const hits = kalshiEvents.filter((e) => (e.series_ticker || '').includes(q) || (e.event_ticker || '').includes(q));
  console.log(`Kalshi ${q}: ${hits.length} events -> ${hits.slice(0, 3).map((e) => `${e.event_ticker} (${e.markets?.length ?? 0} mkts)`).join(', ')}`);
}

// Check ALL 159 PredictIt markets — especially short-dated (2026 / Jan 2027 / 2027) and high-overlap politics
const pi = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'predictit-all.json'), 'utf8'));
console.log(`\n=== ALL PREDICTIT MARKETS (${pi.markets.length}) WITH TWO-SIDED QUOTES ===`);
let twoSidedCts = 0;
let totalCts = 0;
const piSpreads = [];
for (const m of pi.markets) {
  let hasQuote = false;
  for (const c of m.contracts || []) {
    totalCts++;
    if (c.bestBuyYesCost != null && c.bestSellYesCost != null) {
      twoSidedCts++;
      hasQuote = true;
      piSpreads.push(c.bestBuyYesCost - c.bestSellYesCost);
    }
  }
  if (hasQuote && /2026|2027|2028|Fed|Trump|Senate|House|President|Speaker|tariff|shutdown|Israel|France|UK|Greenland|cabinet|recession|impeach|SCOTUS|pardon|primary|governor|mayor|CPI|inflation|rate/i.test(m.name)) {
    console.log(`  [${m.id}] (${m.contracts.length} cts) ${m.name}`);
  }
}
piSpreads.sort((a, b) => a - b);
console.log(`\nPredictIt summary: ${pi.markets.length} markets, ${totalCts} contracts, ${twoSidedCts} two-sided quoted; spread p25=${(piSpreads[Math.floor(piSpreads.length*0.25)]*100).toFixed(1)}c, med=${(piSpreads[Math.floor(piSpreads.length*0.5)]*100).toFixed(1)}c, p75=${(piSpreads[Math.floor(piSpreads.length*0.75)]*100).toFixed(1)}c`);
