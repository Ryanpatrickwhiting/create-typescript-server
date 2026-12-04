// Screen exact contract overlaps between Gemini Titan, PredictIt, ForecastEx, and local Kalshi/PMUS catalogs.
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = 'C:/Users/Ryanp/Projects/research-ideas-data/gemini-venues';
const UNIVERSE_DIR = 'C:/Users/Ryanp/Projects/create-typescript-server/research/data/universe';

// Load Kalshi open events from kalshi.jsonl
const kalshiLines = fs.readFileSync(path.join(UNIVERSE_DIR, 'kalshi.jsonl'), 'utf8').trim().split('\n');
const kalshiEvents = kalshiLines.map((l) => JSON.parse(l));
console.log(`Loaded ${kalshiEvents.length} Kalshi events.`);

function searchKalshi(rx) {
  return kalshiEvents.filter((e) => rx.test(`${e.series_ticker} ${e.event_ticker} ${e.title || ''}`));
}

// 1. GEMINI TITAN OVERLAPS
const gem = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'gemini-full-universe.json'), 'utf8'));
console.log('\n=== 1. GEMINI TITAN KEY EVENTS & CANDIDATE KALSHI MATCHES ===');
const gemKeys = ['FED261211', 'PRES2028', 'DEMNOM2028', 'REPNOM2028', 'FRA2027', 'BUYGREEN', 'SPXEND26', 'NASDAQ2026', 'GDP2026', 'BTC2612312200', 'BTC2612052200', 'BTC15M2612042145', 'AVENGERSDOOMSDAYRT', 'DUNEPART3RT'];
for (const tk of gemKeys) {
  const e = gem.events.find((x) => x.ticker === tk);
  if (!e) continue;
  console.log(`\nGEM [${e.ticker}] ${e.title} (cat=${e.category}, cts=${e.contracts.length})`);
  for (const c of e.contracts.filter((x) => Number(x.prices?.bestBid) > 0 || Number(x.prices?.bestAsk) > 0).slice(0, 6)) {
    console.log(`   ${c.instrumentSymbol} | ${c.label.padEnd(28)} | bid=${c.prices?.bestBid ?? '-'} ask=${c.prices?.bestAsk ?? '-'} vol=${c.volume}`);
  }
}

// Also find tonight's top-volume Gemini NBA/NFL/CFB games
const gemGames = gem.events
  .filter((e) => e.category === 'Sports' && /NBA|NFL|NCAAF|NHL/i.test(e.ticker) && /-M$/.test(e.ticker))
  .map((e) => ({ ...e, totalVol: (e.contracts || []).reduce((a, c) => a + Number(c.volume || 0), 0) }))
  .sort((a, b) => b.totalVol - a.totalVol);
console.log('\nGEM Top Moneyline Sports Games (vol):');
for (const g of gemGames.slice(0, 12)) {
  const c0 = g.contracts[0];
  const c1 = g.contracts[1];
  console.log(`  [${g.ticker}] ${g.title} | vol=${g.totalVol.toFixed(0)} | ${c0?.label}: ${c0?.prices?.bestBid}/${c0?.prices?.bestAsk} | ${c1?.label}: ${c1?.prices?.bestBid}/${c1?.prices?.bestAsk}`);
}

// Find matching Kalshi series for macro/politics/sports
console.log('\nKalshi matching series checks:');
for (const [lbl, rx] of [
  ['Dec FOMC', /^KXFEDDECISION-26DEC/],
  ['2028 Pres', /KXPRESPERSON-28|KXPRESNOMD-28|KXPRESNOMR-28/],
  ['France 2027', /KXPRESFRANCE|KXFRANCEPRES/],
  ['Greenland', /GREENLAND/i],
  ['SPX end 2026', /KXINX.*26DEC31|KXINXY/i],
  ['BTC Dec 31', /KXBTCY|KXBTCD-26DEC31/i],
  ['NBA PHI/ATL', /KXNBAGAME.*26DEC04/i],
  ['Weather NYC/CHI/MIA/LAX/ATL', /^KXHIGH(?:NY|CHI|MIA|LAX|ATL|AUS|DEN)-26DEC04/i],
]) {
  const hits = searchKalshi(rx);
  console.log(`  ${lbl}: ${hits.length} events -> ${hits.slice(0, 4).map((h) => `${h.event_ticker}(${h.title?.slice(0, 40)})`).join('; ')}`);
}

// 2. PREDICTIT ACTIVE MARKETS
const pi = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'predictit-all.json'), 'utf8'));
console.log(`\n=== 2. PREDICTIT ACTIVE MARKETS (${pi.markets.length}) ===`);
for (const m of pi.markets.slice(0, 35)) {
  const topC = [...(m.contracts || [])].sort((a, b) => (b.lastTradePrice || 0) - (a.lastTradePrice || 0))[0];
  console.log(`  [${m.id}] (${m.contracts.length} cts) ${m.shortName} | top: ${topC?.shortName} last=${topC?.lastTradePrice} buyY=${topC?.bestBuyYesCost} buyN=${topC?.bestBuyNoCost}`);
}

// 3. FORECASTEX PRODUCTS & TODAY'S PAIRS
const fxSumLines = fs.readFileSync(path.join(DATA_DIR, 'forecastex-summary-20261203.csv'), 'utf8').trim().split('\n').slice(1);
const fxProds = fxSumLines.map((l) => {
  const [id, name, cat, pairs] = l.split(',');
  return { id, name, cat, pairs: Number(pairs || 0) };
}).sort((a, b) => b.pairs - a.pairs);
console.log(`\n=== 3. FORECASTEX PRODUCTS (${fxProds.length} in Dec 3 summary, top 30 by pairs) ===`);
for (const p of fxProds.slice(0, 30)) {
  console.log(`  ${p.id.padEnd(10)} | ${p.cat.padEnd(20)} | pairs=${String(p.pairs).padStart(8)} | ${p.name}`);
}

const fxPairsLines = fs.readFileSync(path.join(DATA_DIR, 'forecastex-pairs-20261204.csv'), 'utf8').trim().split('\n').slice(1);
const fxByPrefix = new Map();
const fxByContract = new Map();
for (const l of fxPairsLines) {
  const [pid, ec, exp, qty, yp, np, pt] = l.split(',');
  const pref = ec.split('_')[0];
  const q = Number(qty || 0);
  fxByPrefix.set(pref, (fxByPrefix.get(pref) ?? 0) + q);
  const c = fxByContract.get(ec) ?? { ec, exp, trades: 0, qty: 0, lastYp: 0, lastTime: '' };
  c.trades++;
  c.qty += q;
  c.lastYp = Number(yp);
  c.lastTime = pt;
  fxByContract.set(ec, c);
}
console.log(`\n=== FORECASTEX TODAY (2026-12-04) PAIRS BY PRODUCT PREFIX (total lines=${fxPairsLines.length}) ===`);
for (const [pref, q] of [...fxByPrefix.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25)) {
  console.log(`  ${pref.padEnd(10)} | qty=${q}`);
}
console.log('\nTop individual ForecastEx contracts traded today (by qty):');
for (const c of [...fxByContract.values()].sort((a, b) => b.qty - a.qty).slice(0, 20)) {
  console.log(`  ${c.ec.padEnd(24)} | trades=${String(c.trades).padStart(4)} | qty=${String(c.qty).padStart(7)} | lastY=${c.lastYp.toFixed(2)} | lastT=${c.lastTime}`);
}
