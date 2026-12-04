// Audit "Different things, not only different prices":
// Compare ALL event families on ForecastEx (655 product codes, 117 active Dec 3 summary),
// Gemini Titan (1,245 active events), PredictIt (159 active markets), IEM, and Manifold/Metaculus
// against the complete Kalshi (19,483 events) and Polymarket US (4,361 events) universes on disk.
import fs from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UNIVERSE_DIR = 'C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe';

const kEvents = (await fs.readFile(path.join(UNIVERSE_DIR, 'kalshi.jsonl'), 'utf8'))
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l));
const pEvents = (await fs.readFile(path.join(UNIVERSE_DIR, 'pmus.jsonl'), 'utf8'))
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l));

const kCorpus = kEvents.map((e) => `${e.series_ticker} ${e.event_ticker} ${e.title}`).join('\n').toLowerCase();
const pCorpus = pEvents.map((e) => `${e.slug ?? ''} ${e.ticker ?? ''} ${e.title ?? ''}`).join('\n').toLowerCase();

function checkPresence(label, rx) {
  const kCount = kEvents.filter((e) => rx.test(`${e.series_ticker} ${e.event_ticker} ${e.title}`)).length;
  const pCount = pEvents.filter((e) => rx.test(`${e.slug ?? ''} ${e.ticker ?? ''} ${e.title ?? ''}`)).length;
  return { label, kalshiEvents: kCount, pmusEvents: pCount };
}

// 1. Inspect ALL 117 ForecastEx products from Dec 3 summary + OI from prices
const fxSum = (await fs.readFile(path.join(DATA_DIR, 'forecastex-summary-20261203.csv'), 'utf8'))
  .trim()
  .split('\n')
  .slice(1)
  .map((l) => {
    const parts = l.split(',');
    return { id: parts[0], name: parts.slice(1, -2).join(','), cat: parts[parts.length - 2], pairs: Number(parts[parts.length - 1] || 0) };
  });

const fxPrices = (await fs.readFile(path.join(DATA_DIR, 'forecastex-prices-20261203.csv'), 'utf8'))
  .trim()
  .split('\n')
  .slice(1);
const oiByProd = new Map();
const volByProd = new Map();
for (const l of fxPrices) {
  const [ec, sub, , , , , , , , pq, oi] = l.split(',');
  if (sub !== 'YES') continue;
  const id = ec.split('_')[0];
  oiByProd.set(id, (oiByProd.get(id) ?? 0) + Number(oi || 0));
  volByProd.set(id, (volByProd.get(id) ?? 0) + Number(pq || 0));
}

console.log(`=== ALL FORECASTEX CATEGORIES (${fxSum.length} products in summary, ${oiByProd.size} in prices) ===`);
const fxByCat = new Map();
for (const p of fxSum) {
  const arr = fxByCat.get(p.cat) ?? [];
  arr.push({ ...p, oi: oiByProd.get(p.id) ?? 0 });
  fxByCat.set(p.cat, arr);
}
for (const [cat, arr] of fxByCat) {
  console.log(`\n[ForecastEx ${cat}] (${arr.length} active products):`);
  for (const p of arr.sort((a, b) => b.pairs - a.pairs).slice(0, 25)) {
    console.log(`  ${p.id.padEnd(10)} | pairs=${String(p.pairs).padStart(7)} | oi=${String(p.oi).padStart(8)} | ${p.name}`);
  }
}

// 2. Check specific candidate unique event families across Kalshi & Polymarket US!
console.log('\n=== PRESENCE CHECK ON KALSHI (19,483) & POLYMARKET US (4,361) ===');
const checks = [
  ['Hourly temperature (city hourly highs)', /hourly.*temp|temp.*hourly|KXTEMP.*H/i],
  ['Atmospheric CO2 (Mauna Loa ppm)', /carbon dioxide|co2.*ppm|mauna loa|atmospheric carbon/i],
  ['Global temp / climate anomalies (NASA GISTEMP / NOAA)', /global temp|gistemp|anomaly|climate.*celsius/i],
  ['Copper futures/price daily/weekly', /\bcopper\b|comcp|kxcopper/i],
  ['FX daily/weekly pairs (USD/JPY, EUR/USD, GBP/USD)', /usdjpy|usd\/jpy|eurusd|eur\/usd|gbpusd|yen|euro.*dollar|kxforex|kxfx/i],
  ['International city daily highs (Helsinki/Tel Aviv/Munich/Amsterdam/Warsaw/Madrid/Buenos Aires/Sao Paulo)', /helsinki|tel aviv|munich|amsterdam|warsaw|madrid|buenos aires|sao paulo/i],
  ['Hyperliquid (HYPE) price strikes', /\bhype\b.*price|hyperliquid.*price|kxhype/i],
  ['Zcash (ZEC) price/protocol strikes', /\bzcash\b|\bzec\b.*price|kxzec|orchard pool/i],
  ['Natural gas / Crude oil / Gold / Silver daily strikes', /crude oil|wti|natural gas|\bgold\b.*price|\bsilver\b.*price/i],
  ['US National Debt / Federal Deficit / Treasury Auctions', /national debt|federal deficit|budget deficit|treasury.*auction/i],
  ['Foreign central banks (ECB / BoE / BoJ / BoC / RBA)', /\becb\b|bank of england|bank of japan|bank of canada|\brba\b|kxeur|kxboe|kxboj/i],
  ['Non-US macro (Eurozone CPI, UK CPI, Japan CPI, China GDP, Canada CPI)', /eurozone|uk cpi|japan cpi|china gdp|canada cpi|german/i],
  ['US state-level / local politics (LA-06 runoff, KY/MS/LA Gov, Chicago Mayor, NJ/VA, Wisconsin SC)', /louisiana.*6|kentucky.*governor|mississippi.*governor|wisconsin.*supreme|chicago.*mayor/i],
  ['Granular Congressional/Executive process (Vance tie-breakers, Trump vetoes, RCP Dec 9 approval, cabinet next out)', /tie-break|veto|realclearpolitics|rcp.*approval|press secretary/i],
  ['Conditional macro-climate contracts (Global Temp x World GDP)', /temperature.*gdp|gdp.*temperature/i],
  ['E-mini S&P / Nasdaq / Dow / Russell / Treasuries daily strikes (FES/FNQ/CME)', /e-mini|s&p 500|nasdaq-100|kxinx|kxnasdaq/i],
];

const presenceResults = [];
for (const [label, rx] of checks) {
  const res = checkPresence(label, rx);
  presenceResults.push(res);
  console.log(`  K=${String(res.kalshiEvents).padStart(4)} | PMUS=${String(res.pmusEvents).padStart(4)} | ${label}`);
}

// 3. Also check Gemini Titan Weather cities vs Kalshi & PMUS
const gemUni = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'gemini-full-universe.json'), 'utf8'));
const gemWxCities = [...new Set(gemUni.events.filter((e) => e.category === 'Weather').map((e) => {
  const m = e.title.match(/Highest temperature in ([^o]+?) on /i);
  return m ? m[1].trim() : e.title;
}))].sort();
console.log(`\n=== GEMINI TITAN WEATHER CITIES (${gemWxCities.length}) ===`);
console.log(gemWxCities.join(', '));

// Check Kalshi weather cities
const kWxCities = [...new Set(kEvents.filter((e) => /^KXHIGH/.test(e.series_ticker)).map((e) => e.series_ticker))].sort();
console.log(`\n=== KALSHI KXHIGH SERIES (${kWxCities.length}) ===`);
console.log(kWxCities.join(', '));

// Check Gemini Titan Crypto assets
const gemCryptoPrefixes = [...new Set(gemUni.events.filter((e) => e.category === 'Crypto').map((e) => e.ticker.replace(/\d.*/, '')))].sort();
console.log('\n=== GEMINI TITAN CRYPTO PREFIXES ===', gemCryptoPrefixes.join(', '));

// Check Gemini Titan Commodities events
const gemComm = gemUni.events.filter((e) => e.category === 'Commodities').map((e) => `${e.ticker}: ${e.title}`);
console.log(`\n=== GEMINI TITAN COMMODITIES (${gemComm.length}) ===`);
console.log(gemComm.slice(0, 20).join('\n'));

// Check ForecastEx unique product codes with high OI (not in Dec 3 summary)
const topOiNotInSummary = [...oiByProd.entries()]
  .filter(([id]) => !fxSum.some((p) => p.id === id) && oiByProd.get(id) >= 5000)
  .sort((a, b) => b[1] - a[1]);
console.log('\nForecastEx high-OI codes not in Dec 3 daily volume summary:', topOiNotInSummary.slice(0, 25));

await fs.writeFile(path.join(DATA_DIR, 'unique-events-audit.json'), JSON.stringify({
  ranAt: new Date().toISOString(),
  presenceResults,
  gemWxCities,
  kWxCities,
  gemCryptoPrefixes,
  gemComm,
  fxProductCountSummary: fxSum.length,
  fxProductCountPrices: oiByProd.size,
}, null, 2));
